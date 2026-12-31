-- Candidate additive OAuth storage for the directory MCP only.
-- STAGING ONLY until migration/rollback and security review are completed.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
CREATE TABLE public.nc_mcp_oauth_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  redirect_uri text NOT NULL,
  resource text NOT NULL,
  scopes text[] NOT NULL CHECK (cardinality(scopes) BETWEEN 1 AND 3 AND scopes <@ ARRAY['classrooms:read','assessments:read','drafts:write']::text[]),
  code_hash text UNIQUE NOT NULL CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  code_challenge text NOT NULL CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  code_expires_at timestamptz NOT NULL,
  code_consumed_at timestamptz,
  access_hash text UNIQUE CHECK (access_hash ~ '^[a-f0-9]{64}$'),
  access_expires_at timestamptz,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.nc_mcp_oauth_refresh_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  grant_id uuid NOT NULL REFERENCES public.nc_mcp_oauth_grants(id) ON DELETE CASCADE,
  used_at timestamptz
);
CREATE INDEX nc_mcp_oauth_grants_owner_idx ON public.nc_mcp_oauth_grants(user_id, created_at DESC);
CREATE INDEX nc_mcp_oauth_refresh_grant_idx ON public.nc_mcp_oauth_refresh_tokens(grant_id);
ALTER TABLE public.nc_mcp_oauth_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nc_mcp_oauth_refresh_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nc_mcp_oauth_grants, public.nc_mcp_oauth_refresh_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nc_mcp_oauth_grants, public.nc_mcp_oauth_refresh_tokens TO service_role;

-- One update claims the code, so parallel exchanges cannot mint two grants.
CREATE FUNCTION public.nc_mcp_oauth_exchange(
 p_code_hash text, p_client_id text, p_redirect_uri text, p_resource text,
 p_challenge text, p_access_hash text, p_refresh_hash text
) RETURNS text[] LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE claimed_id uuid; granted_scopes text[];
BEGIN
 UPDATE public.nc_mcp_oauth_grants
 SET code_consumed_at = now(), access_hash = p_access_hash,
     access_expires_at = least(expires_at,now()+interval '1 hour')
 WHERE code_hash=p_code_hash AND client_id=p_client_id AND redirect_uri=p_redirect_uri
   AND resource=p_resource AND code_challenge=p_challenge AND code_consumed_at IS NULL
   AND code_expires_at>now() AND expires_at>now() AND revoked_at IS NULL
 RETURNING id, scopes INTO claimed_id, granted_scopes;
 IF claimed_id IS NULL THEN RETURN NULL; END IF;
 INSERT INTO public.nc_mcp_oauth_refresh_tokens(token_hash,grant_id) VALUES(p_refresh_hash,claimed_id);
 RETURN granted_scopes;
END $$;

-- Serialize refreshes per grant. A reused refresh token revokes its entire family.
CREATE FUNCTION public.nc_mcp_oauth_refresh(
 p_refresh_hash text,p_client_id text,p_resource text,p_access_hash text,p_next_refresh_hash text
) RETURNS text[] LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE target_id uuid; seen_at timestamptz; granted_scopes text[]; g public.nc_mcp_oauth_grants%ROWTYPE;
BEGIN
 SELECT grant_id INTO target_id FROM public.nc_mcp_oauth_refresh_tokens WHERE token_hash=p_refresh_hash;
 IF target_id IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO g FROM public.nc_mcp_oauth_grants WHERE id=target_id FOR UPDATE;
 IF NOT FOUND OR g.client_id<>p_client_id OR g.resource<>p_resource OR g.revoked_at IS NOT NULL OR g.expires_at<=now() THEN RETURN NULL; END IF;
 SELECT used_at INTO seen_at FROM public.nc_mcp_oauth_refresh_tokens WHERE token_hash=p_refresh_hash FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF seen_at IS NOT NULL THEN
   UPDATE public.nc_mcp_oauth_grants SET revoked_at=now() WHERE id=target_id;
   RETURN NULL;
 END IF;
 UPDATE public.nc_mcp_oauth_refresh_tokens SET used_at=now() WHERE token_hash=p_refresh_hash;
 UPDATE public.nc_mcp_oauth_grants SET access_hash=p_access_hash, access_expires_at=least(expires_at,now()+interval '1 hour') WHERE id=target_id RETURNING scopes INTO granted_scopes;
 INSERT INTO public.nc_mcp_oauth_refresh_tokens(token_hash,grant_id) VALUES(p_next_refresh_hash,target_id);
 RETURN granted_scopes;
END $$;
REVOKE ALL ON FUNCTION public.nc_mcp_oauth_exchange(text,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nc_mcp_oauth_refresh(text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nc_mcp_oauth_exchange(text,text,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.nc_mcp_oauth_refresh(text,text,text,text,text) TO service_role;
COMMIT;

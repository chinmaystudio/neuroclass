-- Teacher permission expansion: existing grants remain unchanged. Do not run without production approval.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
ALTER TABLE public.nc_mcp_oauth_grants
 DROP CONSTRAINT nc_mcp_oauth_grants_scopes_check,
 ADD CONSTRAINT nc_mcp_oauth_grants_scopes_check CHECK (
 cardinality(scopes) BETWEEN 1 AND 5 AND scopes <@ ARRAY['classrooms:read','assessments:read','drafts:write','teacher:manage','teacher:records']::text[]);
-- Existing draft questions and their cases are changed atomically. Only the backend service role can call this.
CREATE FUNCTION public.nc_mcp_replace_draft_questions(p_actor text,p_test_id uuid,p_questions jsonb)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE target record; q jsonb; c jsonb; qid uuid; n integer:=0; total numeric:=0;
BEGIN
 IF jsonb_typeof(p_questions) IS DISTINCT FROM 'array' OR jsonb_array_length(p_questions) NOT BETWEEN 1 AND 50 THEN
  RAISE EXCEPTION 'Invalid question count';
 END IF;
 SELECT t.id,t.exam_mode,t.status INTO target FROM public.tests t
 JOIN public.classrooms cl ON cl.id=t.classroom_id
 WHERE t.id=p_test_id AND cl.user_id=p_actor
 AND EXISTS(SELECT 1 FROM public.users u WHERE u.uid=p_actor AND u.role='teacher')
 FOR UPDATE OF t;
 IF NOT FOUND OR target.status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Test is not an editable draft'; END IF;
 IF EXISTS(SELECT 1 FROM public.attempts a WHERE a.test_id=p_test_id) THEN RAISE EXCEPTION 'Test already has attempts'; END IF;
 IF target.exam_mode='coding' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_questions) j WHERE j->>'type'='coding') THEN RAISE EXCEPTION 'Coding test needs coding questions'; END IF;
 DELETE FROM public.test_questions WHERE test_id=p_test_id;
 FOR q IN SELECT * FROM jsonb_array_elements(p_questions) LOOP
  INSERT INTO public.test_questions(test_id,position,type,prompt,options,answer_key,marks,negative_marks,explanation,coding)
  VALUES(p_test_id,n,q->>'type',q->>'prompt',q->'options',q->'answer_key',(q->>'marks')::numeric,(q->>'negative_marks')::numeric,q->>'explanation',NULLIF(q->'coding','null'::jsonb))
  RETURNING id INTO qid;
  IF q->>'type'='coding' THEN
   IF jsonb_typeof(q->'cases') IS DISTINCT FROM 'array' OR jsonb_array_length(q->'cases') NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Coding questions require cases'; END IF;
   FOR c IN SELECT * FROM jsonb_array_elements(q->'cases') LOOP
    INSERT INTO public.coding_test_cases(question_id,position,input,expected_output,is_hidden,weight)
    VALUES(qid,(c->>'position')::integer,c->>'input',c->>'expected_output',(c->>'is_hidden')::boolean,(c->>'weight')::numeric);
   END LOOP;
  END IF;
  total:=total+(q->>'marks')::numeric;n:=n+1;
 END LOOP;
 UPDATE public.tests SET total_marks=total,questions='[]'::jsonb,updated_at=now() WHERE id=p_test_id;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.nc_mcp_replace_draft_questions(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nc_mcp_replace_draft_questions(text,uuid,jsonb) TO service_role;
COMMIT;

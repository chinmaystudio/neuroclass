import type { DirectoryClient } from './directory-oauth-policy';

export const READ_SCOPES = ['classrooms:read', 'assessments:read'] as const;

/** Public clients only. An exact callback already identifies one deployment.
 * Registration is idempotent: no client secrets, arbitrary redirects, network
 * lookups or durable registration rows. PKCE + consent still gate every grant.
 */
export function registerConnector(input: unknown, clients: readonly DirectoryClient[]) {
  const invalid = (error: string) => ({ status: 400, body: { error } });
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid('invalid_client_metadata');
  const m = input as Record<string, unknown>;
  const uris = m.redirect_uris;
  if (!Array.isArray(uris) || uris.length !== 1 || typeof uris[0] !== 'string') return invalid('invalid_redirect_uri');
  const client = clients.find(c => c.redirectUri === uris[0]);
  if (!client) return invalid('invalid_redirect_uri');
  if (m.token_endpoint_auth_method !== undefined && m.token_endpoint_auth_method !== 'none') return invalid('invalid_client_metadata');
  if (['client_secret', 'jwks', 'jwks_uri', 'software_statement', 'request_uris'].some(k => Object.prototype.hasOwnProperty.call(m, k))) return invalid('invalid_client_metadata');
  const requested = m.grant_types === undefined ? ['authorization_code','refresh_token'] : m.grant_types;
  // Claude may advertise its optional JWT bearer grant alongside PKCE. Do
  // not issue that grant or echo support for it. Require authorization_code.
  const grants = Array.isArray(requested) && client.id === 'neuroclass-claude'
    ? requested.filter(type => type !== 'urn:ietf:params:oauth:grant-type:jwt-bearer')
    : requested;
  const responses = m.response_types === undefined ? ['code'] : m.response_types;
  if (!Array.isArray(grants) || !grants.includes('authorization_code') ||
      grants.some(g => g !== 'authorization_code' && g !== 'refresh_token') ||
      !Array.isArray(responses) || responses.length !== 1 || responses[0] !== 'code') return invalid('invalid_client_metadata');
  // A scope-less remote host must be offered the enabled capabilities at consent.
  // Registration is not authorization: explicit read-only requests remain exact.
  const requestedScope = m.scope === undefined || m.scope === '' ? client.scopes.join(' ') : m.scope;
  if (typeof requestedScope !== 'string' || new Set(requestedScope.split(' ')).size !== requestedScope.split(' ').length ||
      requestedScope.split(' ').some(s => !client.scopes.some(allowed => s === allowed))) return invalid('invalid_client_metadata');
  // Name, URLs and identity always come from server policy, not caller metadata.
  return { status: 201, body: {
    client_id: client.id, client_name: client.label, redirect_uris: [client.redirectUri],
    token_endpoint_auth_method: 'none', grant_types: grants, response_types: ['code'],
    scope: requestedScope,
  }};
}

/** Additional trusted hosted clients can be enabled without a new web build.
 * Each entry is read-only and must have a dedicated public callback. */
export function extraClients(raw: string | undefined, reserved: readonly DirectoryClient[]): DirectoryClient[] {
  if (!raw || raw.length > 8192) return [];
  try {
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > 16) return [];
    const result: DirectoryClient[] = [];
    for (const entry of entries) {
      if (!entry || typeof entry.id !== 'string' || !/^nc-web-[a-z0-9-]{1,48}$/.test(entry.id) ||
          typeof entry.redirectUri !== 'string' || entry.redirectUri.length > 1024) return [];
      const u = new URL(entry.redirectUri);
      if (u.protocol !== 'https:' || u.href !== entry.redirectUri || u.username || u.password ||
          u.search || u.hash || u.port || u.pathname === '/' || !u.hostname.includes('.') ||
          !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(u.hostname) || u.hostname.endsWith('.localhost') ||
          u.hostname.includes('..') ||
          /[?#]/.test(entry.redirectUri) ||
          [...reserved, ...result].some(c => c.id === entry.id || new URL(c.redirectUri).hostname === u.hostname)) return [];
      result.push({ id: entry.id, label: u.hostname, redirectUri: u.href, scopes: READ_SCOPES });
    }
    return result;
  } catch { return []; }
}

export function setupPrompt(url: string, clients: readonly DirectoryClient[], scopes: readonly string[] = READ_SCOPES) {
  const ids = clients.filter(c => scopes.every(s => c.scopes.some(item => item === s)))
    .map(c => c.label + ' ' + c.id).join(', ');
  return [
    'Connect NeuroClass using this app’s existing connector or its native Add MCP action if available.',
    'Use ' + url + ' (Streamable HTTP, OAuth with PKCE S256, automatic registration, no secret).',
    'Only if needed, use your own public client ID: ' + ids + '. Request only ' + scopes.join(' ') + '.',
    'Let me approve in NeuroClass. Call list_classrooms and show only names. Never ask for credentials or use my computer, terminal or GitHub.',
    ...(scopes.includes('teacher:manage') ? ['Verify create_test and create_assignment are present without calling them. If the existing connector is read-only, ask me to reconnect once and approve the teacher permissions.'] : []),
    'If setup is unavailable, give one link to your connector settings and the server URL. Do not retry or claim a connection without a tool result.'
  ].join(' ');
}

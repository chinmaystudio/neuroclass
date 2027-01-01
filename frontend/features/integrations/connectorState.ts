export function permissionScopes(mode: 'read' | 'manage' | 'records') {
  const scopes = ['classrooms:read', 'assessments:read'];
  if (mode === 'manage' || mode === 'records') scopes.push('teacher:manage');
  if (mode === 'records') scopes.push('teacher:records');
  return scopes;
}

type Grant = { client_id: string; scopes: string[]; expires_at: string };
export function hasClassroomGrant(grants: Grant[], selected: string, now = Date.now()) {
  return grants.some(g => g.client_id === selected && Date.parse(g.expires_at) > now &&
    Array.isArray(g.scopes) && g.scopes.includes('classrooms:read'));
}

// Enable the directory link only after publication. Keep custom setup available.
export function validListing(value?: string) {
  return value && /^https:\/\/chatgpt\.com\/(?:plugins?|apps?)\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(value)
    ? value : null;
}

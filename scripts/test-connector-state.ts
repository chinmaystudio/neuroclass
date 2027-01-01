import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guidedSetupPrompt, connectedPrompt, hasRequestedAccess, connectionPrompt, hasClassroomGrant, permissionScopes, validListing } from '../frontend/features/integrations/connectorState';

test('classroom verification requires an unexpired grant for the selected client', () => {
  const grant = { client_id: 'neuroclass-chatgpt', scopes: ['classrooms:read'], expires_at: '2030-01-01T00:00:00Z' };
  const now = Date.parse(grant.expires_at) - 1;
  assert.equal(hasClassroomGrant([grant], grant.client_id, now), true);
  assert.equal(hasClassroomGrant([grant], 'neuroclass-claude', now), false);
  assert.equal(hasClassroomGrant([grant], grant.client_id, now + 1), false);
  assert.equal(hasClassroomGrant([{ ...grant, scopes: [] }], grant.client_id, now), false);
  assert.equal(hasClassroomGrant([], grant.client_id, now), false);
});

test('only the records option requests classroom grading access', () => {
  const read = ['classrooms:read', 'assessments:read'];
  assert.deepEqual(permissionScopes('read'), read);
  assert.deepEqual(permissionScopes('manage'), [...read, 'teacher:manage']);
  assert.deepEqual(permissionScopes('records'), [...read, 'teacher:manage', 'teacher:records']);
});

test('only accept an explicit ChatGPT listing URL', () => {
  const valid = 'https://chatgpt.com/plugins/neuroclass/plugin_example';
  assert.equal(validListing(valid), valid);
  for (const url of [undefined, 'https://chatgpt.com/plugins', 'https://chatgpt.com.example.org/plugins/x', 'https://chatgpt.com/plugins/../x', 'javascript:alert(1)']) {
    assert.equal(validListing(url), null);
  }
});

test('the default prompt is portable and carries no credentials or grade request', () => {
  const endpoint = 'https://fixture.invalid/api/mcp/directory';
  const prompt = connectionPrompt(endpoint, permissionScopes('read'));
  for (const part of [endpoint, 'automatic registration','list_classrooms', 'neuroclass-claude', 'neuroclass-chatgpt']) {
    assert.equal(prompt.includes(part), true);
  }
  assert.equal(/teacher:|nc_live_|nc_access_|Bearer |\.zip|offline/i.test(prompt), false);
});

test('the optional offline fallback is a labeled JSON list, never an authorization', () => {
  const names = ['Class A', 'SQL "Basics"\nLab'];
  const prompt = connectionPrompt('https://fixture.invalid/api/mcp/directory', permissionScopes('read'), names);
  assert.equal(prompt.includes('Copied classroom names (offline)'), true);
  assert.equal(prompt.endsWith(JSON.stringify(names)), true);
  assert.equal(connectionPrompt('https://fixture.invalid/api/mcp/directory',permissionScopes('read')).includes(names[0]), false);
});

test('connected chats skip setup only when a single grant covers the request', () => {
  const client_id = 'neuroclass-claude';
  const expires_at = '2030-01-01T00:00:00Z';
  const read = { client_id, expires_at, scopes: permissionScopes('read') };
  const manage = { client_id, expires_at, scopes: ['teacher:manage'] };
  assert.equal(hasRequestedAccess([read, manage], client_id, permissionScopes('manage'), 0), false);
  assert.equal(hasRequestedAccess([read], client_id, permissionScopes('read'), 0), true);
  assert.equal(hasRequestedAccess([read], 'neuroclass-chatgpt', permissionScopes('read'), 0), false);
  assert.equal(hasRequestedAccess([read], client_id, permissionScopes('read'), Date.parse(expires_at)), false);
  assert.equal(connectedPrompt().includes('list_classrooms'), true);
  assert.equal(connectedPrompt().includes('https://'), false);
});

test('guided setup stays on the selected provider and restricts consent', () => {
  for (const app of ['ChatGPT', 'Claude'] as const) {
    for (const mode of ['read', 'manage', 'records'] as const) {
      const prompt = guidedSetupPrompt(app, mode);
      assert.ok(prompt.includes('Request only ' + permissionScopes(mode).join(' ') + '.'));
      assert.ok(prompt.includes('https://neuroclass-swart.vercel.app/api/mcp/directory'));
      assert.ok(prompt.includes('Leave risk acknowledgments, login and approval to me'));
      assert.ok(prompt.includes('list_classrooms'));
      assert.equal(prompt.includes('teacher:manage'), mode !== 'read');
      assert.equal(prompt.includes('teacher:records'), mode === 'records');
      assert.equal(prompt.includes('neuroclass-chatgpt'), app === 'ChatGPT');
      assert.equal(prompt.includes('neuroclass-claude'), app === 'Claude');
      assert.equal(prompt.includes('chatgpt.com/plugins'), app === 'ChatGPT');
      assert.equal(prompt.includes('claude.ai/customize/connectors'), app === 'Claude');
      assert.doesNotMatch(prompt, /nc_live_|Bearer |\.zip|offline/i);
    }
  }
});

test('a write-scope setup does not mistake successful classroom listing for teacher access', () => {
  const endpoint='https://fixture.invalid/api/mcp/directory';
  const manage=connectionPrompt(endpoint,permissionScopes('manage'));
  assert.ok(manage.includes('create_test')&&manage.includes('create_assignment')&&manage.includes('reconnect'));
  assert.ok(connectedPrompt('records').includes('grading tools'));
  assert.ok(guidedSetupPrompt('Claude','manage').includes('read-only grant'));
  assert.ok(!connectedPrompt('read').includes('create_test'));
});

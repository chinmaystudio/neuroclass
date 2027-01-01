// Node 22+. Rebuild the static downloads or verify them with --check.
// The archives contain data only. No executable files, cookies or credentials.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { strict as assert } from 'node:assert';

const api = 'https://neuroclass-swart.vercel.app';
const site = 'https://neuroclass.pages.dev';
const resource = api + '/api/mcp/directory';
const modes = ['read', 'manage', 'records'];

function manifests(mode) {
  const scopes = ['classrooms:read', 'assessments:read'];
  if (mode !== 'read') scopes.push('teacher:manage');
  if (mode === 'records') scopes.push('teacher:records');
  const description = 'List your NeuroClass classrooms and check test schedules and assignment due dates.' +
    (mode === 'read' ? '' : ' Teachers can also authorize classroom and assessment management.') +
    (mode === 'records' ? ' Reviewing submissions and grading require separate teacher consent.' : '');
  const plugin = {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: 'neuroclass', version: '1.0.1', description, homepage: site,
    extensions: { 'com.openai': { interface: {
      displayName: 'NeuroClass', shortDescription: 'Classrooms and assessments',
      longDescription: description, developerName: 'NeuroClass', category: 'Education',
      capabilities: mode === 'read' ? ['Read'] : ['Read','Write'],
      websiteURL: site, supportURL: site + '/contact', privacyPolicyURL: site + '/privacy', termsOfServiceURL: site + '/terms',
      logo: './assets/logo.svg', composerIcon: './assets/logo.svg',
      defaultPrompt: ['Show only my NeuroClass classroom names.', 'Which assignments are due this week?'],
    } } },
  };
  const mcp = {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
    mcpServers: { neuroclass: {
      type: 'streamable-http', url: resource,
      extensions: { 'com.openai': { auth: {
        type: 'oauth', resource, authorizationServerBase: api,
        authorizationUrl: api + '/api/mcp/oauth/authorize',
        tokenUrl: api + '/api/mcp/oauth/token',
        registrationUrl: api + '/api/mcp/oauth/register',
        client: { mode: 'dcr' }, defaultScopes: scopes, oidcEnabled: false,
      } } },
    } },
  };
  return { 'plugin.json': plugin, 'mcp.json': mcp };
}

// Deterministic ZIP (stored entries, fixed DOS epoch).
function archive(files) {
  const entries = [], directory = [];
  let offset = 0;
  for (const [path, bytes] of Object.entries(files)) {
    const name = Buffer.from(path);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc32(bytes), 14);
    header.writeUInt32LE(bytes.length, 18);
    header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(name.length, 26);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0);
    index.writeUInt16LE(20, 4);
    header.copy(index, 6, 4, 30);
    index.writeUInt32LE(offset, 42);
    entries.push(header, name, bytes);
    directory.push(index, name);
    offset += 30 + name.length + bytes.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...entries, central, end]);
}

const root = new URL('../public/', import.meta.url);
const logo = readFileSync(new URL('./assets/neuroclass-plugin.svg', import.meta.url));
const check = process.argv.includes('--check');
if (!check) mkdirSync(new URL('plugins/', root), { recursive: true });
for (const mode of modes) {
  const files = {};
  for (const [name, data] of Object.entries(manifests(mode))) {
    files[name] = Buffer.from(JSON.stringify(data, null, 2) + '\n');
  }
  const listing = JSON.parse(files['plugin.json'].toString()).extensions['com.openai'].interface;
  assert.ok(listing.shortDescription.length <= 30);
  for (const key of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) {
    assert.equal(new URL(listing[key]).origin, site);
  }
  assert.match(logo.toString(), /viewBox="0 0 128 128"/);
  files['assets/logo.svg'] = logo;
  const zip = archive(files);
  const path = new URL('plugins/neuroclass-' + mode + '.zip', root);
  if (check) assert.deepEqual(readFileSync(path), zip, 'Stale plugin: ' + mode);
  else writeFileSync(path, zip);
}

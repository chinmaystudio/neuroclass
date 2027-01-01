// Node 22+. Rebuild the static downloads or verify them with --check.
// The archives contain data only. No executable files, cookies or credentials.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { strict as assert } from 'node:assert';

const api = 'https://neuroclass-swart.vercel.app';
const site = 'https://neuroclass.pages.dev';
const resource = api + '/api/mcp/directory';
const modes = ['read', 'manage', 'records'];

function manifests(mode, publicationMetadata) {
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
  if (publicationMetadata) {
    // Public submission is separate from the three private import presets.
    assert.equal(mode, 'records');
    const ext = plugin.extensions['com.openai'];
    plugin.version = '1.1.0';
    ext.interface.developerName = 'Chinmay Joshi';
    ext.interface.category = 'Education & Research';
    ext.interface.logo = ext.interface.composerIcon = './assets/logo.png';
    ext.interface.longDescription = description + ' Students have read-only access. A NeuroClass account and approval are required. Teachers review changes before publishing or releasing results.';
    ext.review = publicationMetadata.review;
    ext.publication = publicationMetadata.publication;
    assert.equal(ext.review.test_cases.positive.length, 5);
    assert.equal(ext.review.test_cases.negative.length, 3);
    for (const item of ext.review.test_cases.positive) {
      assert.ok(item.prompt && item.description && item.tools_triggered && item.expected_behavior);
    }
    for (const item of ext.review.test_cases.negative) assert.ok(item.prompt && item.description);
    assert.ok(ext.interface.shortDescription.length <= 30 && ext.interface.displayName.length <= 30);
  }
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

// Draft only. Domain verification, live test account, demo and approval are separate.
const reviewRoot = new URL('../docs/openai/', import.meta.url);
const metadata = JSON.parse(readFileSync(new URL('review.json', reviewRoot), 'utf8'));
const icon = readFileSync(new URL('./assets/neuroclass-plugin.png', import.meta.url));
assert.equal(icon.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
assert.equal(icon.readUInt32BE(16), icon.readUInt32BE(20));
assert.ok(icon.readUInt32BE(16) >= 256 && icon.readUInt32BE(16) <= 4096 && icon.length <= 5 * 1024 * 1024);
const submission = {};
for (const [name, data] of Object.entries(manifests('records', metadata))) {
  submission[name] = Buffer.from(JSON.stringify(data, null, 2) + '\n');
}
submission['assets/logo.png'] = icon;
const draft = archive(submission);
const draftPath = new URL('NeuroClass.zip', reviewRoot);
if (check) assert.deepEqual(readFileSync(draftPath), draft, 'Stale directory draft');
else writeFileSync(draftPath, draft);

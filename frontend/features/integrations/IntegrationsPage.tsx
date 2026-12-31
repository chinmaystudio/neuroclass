import React from 'react';
import { api } from '../lms/api';
import { getBackendBaseUrl } from '../../config/apiConfig';
import { ClaudeOAuthSetup } from './ClaudeOAuthSetup';
import { PageBody } from '../shell/RoleShell';
import { usePageMeta } from '../public/usePageMeta';
import { useAuth } from '../../context/AuthContext';
import { Badge, Button, Card, CardFooter, CardHeader, DataTable, EmptyState, ErrorState, Field, IconButton, InfoCard, Input, Modal, PageHeader, Skeleton, Tabs, TabPanel, useConfirm, useToast } from '../../components/ui';
import { Copy, ExternalLink, Plus } from '../../components/ui/icons-compat';

type Token = { id: string; name: string; prefix: string; lastUsedAt: string | null; expiresAt: string | null; createdAt: string };

const MCP_ENDPOINT = (getBackendBaseUrl() || 'https://neuroclass-swart.vercel.app') + '/api/mcp';
const TOKEN_PLACEHOLDER = 'nc_live_YOUR_TOKEN';
const CURSOR_CONFIG = () => JSON.stringify({ mcpServers: { neuroclass: { url: MCP_ENDPOINT, headers: { Authorization: 'Bearer ' + TOKEN_PLACEHOLDER } } } }, null, 2);
const SETUP_PROMPT = (client: 'cursor' | 'generic', reference?: string) => 'Use my already configured NeuroClass MCP connection in '+client+' only. Endpoint: '+MCP_ENDPOINT+'. '+(reference?'Connection reference: '+reference+' (not a credential). ':'')+'The token must be entered only in the secure client configuration. Call whoami. If it is not connected, stop and explain the one-time connector setup. Never ask for or paste credentials in chat, open GitHub, access my PC, or use a terminal.';

const CodeBlock: React.FC<{ code: string; language?: string; label?: string }> = ({ code, language = 'json', label }) => {
  const toast = useToast();
  const copy = async () => { try { await navigator.clipboard.writeText(code); toast.success('Copied to clipboard.'); } catch { toast.error('Couldn’t copy. Select the text and copy it manually.'); } };
  return (
    <div className="relative">
      {label && <p className="mb-1.5 text-support text-ink-2">{label}</p>}
      <pre className="overflow-x-auto rounded-control border border-line bg-surface-2 p-3 text-support leading-6 text-ink" data-language={language}><code>{code}</code></pre>
      <div className="mt-2 flex justify-end"><Button size="sm" variant="outline" iconLeft={<Copy size={14} />} onClick={() => void copy()}>Copy</Button></div>
    </div>
  );
};

// Shows a one-paste prompt the user drops into Claude/ChatGPT/Cursor to get
// the agent to walk them through (or do) the MCP setup on their end.
const PromptBlock: React.FC<{ prompt: string }> = ({ prompt }) => {
  const toast = useToast();
  const copy = async () => { try { await navigator.clipboard.writeText(prompt); toast.success('Prompt copied. Paste it into your AI client.'); } catch { toast.error('Couldn’t copy. Select the text and copy it manually.'); } };
  return (
    <div className="rounded-control border border-dashed border-primary/50 bg-primary/5 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-support font-medium text-ink">MCP-only chat prompt</p>
        <Button size="sm" variant="primary" iconLeft={<Copy size={14} />} onClick={() => void copy()}>Copy prompt</Button>
      </div>
      <p className="mb-2 text-support text-ink-2">
        Use only after configuring the client’s private header. This prompt contains no secret credential.
      </p>
      <pre className="max-h-48 overflow-auto rounded border border-line bg-surface-2 p-2 text-support leading-5 text-ink-2 whitespace-pre-wrap break-words">{prompt}</pre>
    </div>
  );
};

export const IntegrationsPage: React.FC = () => {
  const { userRole } = useAuth();
  usePageMeta({ title: 'Integrations', noindex: true });
  const toast = useToast();
  const confirm = useConfirm();
  const [tokens, setTokens] = React.useState<Token[] | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [newName, setNewName] = React.useState('');
  const [issued, setIssued] = React.useState<{ token: string; name: string; id: string } | null>(null);
  const [tab, setTab] = React.useState('cursor');

  const load = React.useCallback(async () => {
    setLoadError(null);
    try {
      const data = await api.get<{ tokens: Token[] }>('me/tokens');
      setTokens(data.tokens);
    } catch (e) { setLoadError((e as Error).message); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const create = async () => {
    if (!newName.trim()) return;
    try {
      const data = await api.post<Token & { token: string }>('me/tokens', { name: newName.trim() });
      setIssued({ token: data.token, name: data.name, id: data.id });
      setCreating(false); setNewName('');
      await load();
    } catch (e) { toast.error((e as Error).message); }
  };
  const revoke = async (t: Token) => {
    if (!(await confirm({ title: `Revoke "${t.name}"?`, body: 'Any AI client using this token will lose access to your NeuroClass account right away. This can’t be undone, but you can create a new token any time.', confirmLabel: 'Revoke token', tone: 'danger' }))) return;
    try {
      await api.del<void>(`me/tokens/${t.id}`);
      toast.success('Token revoked.');
      await load();
    } catch (e) { toast.error((e as Error).message); }
  };

  const tokenValue = TOKEN_PLACEHOLDER;
  const tabs = [
    { id: 'cursor', label: 'Cursor' },
    { id: 'other', label: 'Anything else' },
  ];

  return (
    <PageBody className="max-w-5xl">
      <PageHeader title="Integrations" description="Connect a remote AI agent and control its access to your NeuroClass account." />

      <ClaudeOAuthSetup />
      <details className="mt-6">
        <summary className="cursor-pointer text-body font-medium">Advanced: clients that require a personal token</summary>

      <Card as="section" className="mt-6" aria-labelledby="mcp-overview">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="mcp-overview" className="text-card text-ink">Personal token endpoint</h2>
            <p className="mt-1 text-support text-ink-2">This legacy endpoint is for clients that explicitly support private Bearer authorization headers. For ChatGPT and Claude, use the OAuth connection above instead. Tokens are credentials; never put them in chat. <a className="text-primary hover:underline" href="/help/mcp-integration" onClick={(e) => { e.preventDefault(); window.open('/help/mcp-integration', '_blank', 'noopener'); }}>See the setup guide</a>.</p>
          </div>
          <Badge tone="primary">Role: {userRole ?? 'none'}</Badge>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-[auto_1fr]">
          <dt className="text-support text-ink-2">Endpoint</dt>
          <dd className="text-body font-mono text-ink">{MCP_ENDPOINT}</dd>
          <dt className="text-support text-ink-2">Transport</dt>
          <dd className="text-body text-ink">Streamable HTTP (JSON-RPC 2.0)</dd>
          <dt className="text-support text-ink-2">Authentication</dt>
          <dd className="text-body text-ink">Bearer token (<code className="font-mono">nc_live_…</code>)</dd>
        </dl>
      </Card>

      <Card as="section" padding="none" className="mt-4" aria-labelledby="tokens">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-2 px-5 py-4">
          <div><h2 id="tokens" className="text-card text-ink">Access tokens</h2><p className="text-support text-ink-2">Optional for legacy clients only. No token is needed for OAuth. Give one token per compatible client and revoke unused tokens.</p></div>
          <Button iconLeft={<Plus size={16} />} onClick={() => setCreating(true)}>Create token</Button>
        </div>
        {loadError ? <div className="p-4"><ErrorState message={loadError} onRetry={() => void load()} /></div>
          : tokens === null ? <div className="space-y-3 p-4"><Skeleton className="h-10" rounded="control" /><Skeleton className="h-10" rounded="control" /></div>
          : tokens.length === 0 ? <div className="p-4"><EmptyState title="No tokens yet" body="Create a token and enter it only in a compatible client’s private credentials field." action={<Button onClick={() => setCreating(true)}>Create your first token</Button>} /></div>
          : <DataTable
              caption="Your personal access tokens"
              rows={tokens}
              rowKey={(t) => t.id}
              primaryColumn="name"
              columns={[
                { key: 'name', header: 'Name', cell: (t) => <span className="font-medium text-ink">{t.name}</span> },
                { key: 'prefix', header: 'Token', cell: (t) => <code className="font-mono text-support text-ink-2">{t.prefix}</code> },
                { key: 'created', header: 'Created', cell: (t) => new Date(t.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), hideOnMobile: true },
                { key: 'used', header: 'Last used', cell: (t) => t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : <span className="text-ink-3">Never</span> },
                { key: 'actions', header: '', align: 'right', cell: (t) => <Button variant="text" size="sm" className="text-danger-ink hover:bg-danger-bg" onClick={() => void revoke(t)}>Revoke</Button> },
              ]}
            />
        }
      </Card>

      <Card as="section" padding="none" className="mt-4" aria-labelledby="setup">
        <div className="border-b border-line-2 px-5 py-4"><h2 id="setup" className="text-card text-ink">Legacy clients only</h2><p className="text-support text-ink-2">In a trusted private credentials field, replace <code className="font-mono">nc_live_YOUR_TOKEN</code> with a token you created above. Do not paste a real token in chat.</p></div>
        <div className="p-5">
          <Tabs items={tabs} value={tab} onChange={setTab} label="Client" idPrefix="mcp-client" />
          <TabPanel tabId={tab} idPrefix="mcp-client" className="pt-4">
            {tab === 'cursor' && (
              <div className="flex flex-col gap-3">
                <PromptBlock prompt={SETUP_PROMPT('cursor')} />
                <p className="text-support text-ink-3">Or set it up by hand:</p>
                <ol className="list-decimal space-y-1 pl-6 text-body text-ink-2">
                  <li>In Cursor, open <strong className="text-ink">Settings → MCP → Add new MCP server</strong>.</li>
                  <li>Paste the configuration below.</li>
                  <li>Save. The NeuroClass tools appear in the Composer agent.</li>
                </ol>
                <CodeBlock code={CURSOR_CONFIG()} label="Cursor MCP configuration" />
              </div>
            )}
            {tab === 'other' && (
              <div className="flex flex-col gap-3">
                <PromptBlock prompt={SETUP_PROMPT('generic')} />
                <p className="text-support text-ink-3">Or set it up by hand:</p>
                <p className="text-body text-ink-2">Any MCP-compatible client works. Point it at the NeuroClass MCP endpoint with a Bearer token in the Authorization header.</p>
                <dl className="grid gap-2 sm:grid-cols-[auto_1fr] text-body">
                  <dt className="font-medium text-ink">URL</dt><dd className="font-mono text-ink-2">{MCP_ENDPOINT}</dd>
                  <dt className="font-medium text-ink">Auth header</dt><dd className="font-mono text-ink-2">Authorization: Bearer {tokenValue}</dd>
                  <dt className="font-medium text-ink">Transport</dt><dd className="text-ink-2">Streamable HTTP (POST with JSON-RPC 2.0 requests)</dd>
                  <dt className="font-medium text-ink">Protocol version</dt><dd className="font-mono text-ink-2">2025-06-18</dd>
                </dl>
                <CodeBlock language="bash" code={`curl -s -X POST ${MCP_ENDPOINT} \\\n  -H "Authorization: Bearer ${tokenValue}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`} label="Quick test from the command line" />
              </div>
            )}
          </TabPanel>
        </div>
      </Card>

      </details>
      <Card as="section" className="mt-4">
        <CardHeader title="What your AI can do" subtitle="OAuth scopes and account roles limit the tools exposed. Legacy token tools differ." />
        <div className="mt-3 grid gap-5 sm:grid-cols-2 text-body text-ink-2">
          <div>
            <p className="font-medium text-ink">If you’re a teacher</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>list and create classrooms, read their roster and class code;</li>
              <li>create, fill and publish standard or coding tests with teacher approval;</li>
              <li>read test results, grade attempts and release results;</li>
              <li>create and publish assignments, review submissions and grade them.</li>
            </ul>
          </div>
          <div>
            <p className="font-medium text-ink">If you’re a student</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>join a classroom with a code;</li>
              <li>list the classes you’re in and the tests waiting for you;</li>
              <li>read assignments and your own draft submissions;</li>
              <li>get your released results.</li>
            </ul>
          </div>
        </div>
        <CardFooter>
          <a href="/help/mcp-integration" className="text-primary hover:underline inline-flex items-center gap-1" target="_blank" rel="noopener">Setup guide and tool list <ExternalLink size={14} /></a>
        </CardFooter>
      </Card>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        size="sm"
        title="Create an access token"
        description="Name the client so you’ll recognise it later (for example: “My laptop — Claude Desktop”)."
        footer={<><Button variant="text" onClick={() => setCreating(false)}>Cancel</Button><Button onClick={() => void create()} disabled={!newName.trim()}>Create token</Button></>}
      >
        <Field label="Name" required><Input value={newName} data-autofocus onChange={(e) => setNewName(e.target.value)} maxLength={80} onKeyDown={(e) => { if (e.key === 'Enter' && newName.trim()) void create(); }} /></Field>
      </Modal>

      <Modal
        open={Boolean(issued)}
        onClose={() => setIssued(null)}
        size="md"
        title="Copy your private access token for a compatible legacy client"
        description={<>This is the only time you’ll see <strong className="font-semibold text-ink">{issued?.name}</strong> in full. If you lose it, revoke it and create a new one.</>}
        footer={<Button onClick={() => setIssued(null)}>I’ve saved it</Button>}
      >
        {issued && <>
          <CodeBlock code={issued.token} language="text" label="Secret token — private credentials field only" />
          <CodeBlock code={issued.id} language="text" label="Token ID (reference only; cannot authenticate)" />
          <div className="mt-4">
            <PromptBlock prompt={SETUP_PROMPT(tab === 'cursor' ? 'cursor' : 'generic', issued.id)} />
          </div>
          <p className="mt-3 text-support text-ink-2">The token acts as your NeuroClass account. Treat it like a password: don’t commit it to source control or paste it into any AI chat.</p>
        </>}
      </Modal>
    </PageBody>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lms/api';
import { getApiUrl } from '../../config/apiConfig';
import { useAuth } from '../../context/AuthContext';
import { Card, Button, useConfirm, useToast } from '../../components/ui';
import { hasClassroomGrant, permissionScopes, validListing } from './connectorState';

type Connection = { id: string; client_id: string; scopes: string[]; expires_at: string };
type Client = { client_id: string; scopes: string[] };
const CHATGPT = 'neuroclass-chatgpt';
const PRODUCTION = 'https://neuroclass-swart.vercel.app/api/mcp/directory';
const clients = [
  { id: CHATGPT, name: 'ChatGPT', page: 'https://chatgpt.com/plugins',
    help: 'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt' },
  { id: 'neuroclass-claude', name: 'Claude', page: 'https://claude.ai/customize/connectors',
    help: 'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp' },
];
const verifyPrompt = 'Use only the NeuroClass plugin in this chat. Call list_classrooms and show only classroom names. If the tool is missing, stop and tell me to enable NeuroClass in this workspace. Never ask for credentials, access my computer or GitHub, make changes or guess results.';

export function ClaudeOAuthSetup() {
  const endpoint = new URL(getApiUrl('/api/mcp/directory'), window.location.origin).href;
  const { user, userRole } = useAuth();
  const toast = useToast(), confirm = useConfirm();
  const [providers, setProviders] = useState<Client[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(CHATGPT);
  const [permission, setPermission] = useState<'read' | 'manage' | 'records'>('read');
  const [connections, setConnections] = useState<Connection[]>([]);
  const [accessOwner, setAccessOwner] = useState<string>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const generation = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    let active = true;
    setProviders(null);
    async function discover() {
      const response = await fetch(getApiUrl('/.well-known/neuroclass-mcp.json'), {
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      const registered: Client[] = data?.oauth?.registered_clients;
      if (data?.url !== endpoint || data?.oauth?.pkce_method !== 'S256' ||
          !Array.isArray(registered)) throw Error();
      const supported = registered.filter(c => clients.some(p => p.id === c?.client_id) &&
        Array.isArray(c.scopes) && c.scopes.includes('classrooms:read') && c.scopes.includes('assessments:read'));
      if (!active) return;
      setProviders(supported);
      setSelected(current => supported.some(c => c.client_id === current) ? current : supported[0]?.client_id ?? '');
    }
    void discover().catch(() => { if (active) setProviders([]); }).finally(() => window.clearTimeout(timeout));
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [endpoint, retry]);

  const refresh = useCallback(async () => {
    const version = ++generation.current;
    setStatus('loading');
    try {
      const result = await api.getLegacy<{ connections: Connection[] }>('/api/mcp/oauth/connections');
      if (!Array.isArray(result.connections)) throw Error();
      if (version === generation.current) {
        setConnections(result.connections);
        setAccessOwner(user?.id);
        setStatus('ready');
      }
    } catch {
      if (version === generation.current) { setConnections([]); setStatus('error'); }
    }
  }, [user?.id]);
  useEffect(() => {
    if (!providers?.length || !user?.id) return;
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => { generation.current++; window.removeEventListener('focus', onFocus); };
  }, [providers, user?.id, refresh]);

  const client = clients.find(c => c.id === selected);
  const supported = providers?.find(c => c.client_id === selected)?.scopes ?? [];
  const canManage = userRole === 'teacher' && supported.includes('teacher:manage');
  const canGrade = canManage && supported.includes('teacher:records');
  const mode = canGrade && permission === 'records' ? 'records' : canManage && permission !== 'read' ? 'manage' : 'read';
  const scopes = permissionScopes(mode);
  const isChatGPT = selected === CHATGPT;
  const listing = isChatGPT && endpoint === PRODUCTION
    ? validListing((import.meta as { env?: { VITE_NEUROCLASS_CHATGPT_LISTING?: string } }).env?.VITE_NEUROCLASS_CHATGPT_LISTING)
    : null;
  const current = accessOwner && accessOwner === user?.id ? connections : [];
  const authorized = status === 'ready' && hasClassroomGrant(current, selected);
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); toast.success('Copied.'); }
    catch { toast.error('Could not copy. Select the text manually.'); }
  };
  async function revoke(id: string) {
    if (!(await confirm({ title: 'Disconnect this AI client?', body: 'This stops access through this authorization. Your classroom data will stay in NeuroClass.', confirmLabel: 'Disconnect', tone: 'danger' }))) return;
    try {
      await api.postLegacy('/api/mcp/oauth/connections', { id });
      await refresh();
      toast.success('Disconnected.');
    } catch { toast.error('Unable to disconnect. Try again.'); }
  }

  return <Card as="section" className="mt-4" aria-labelledby="direct-oauth">
    <h2 id="direct-oauth" className="text-card text-ink">Connect your AI app</h2>
    <p className="mt-2 text-support text-ink-2">Add NeuroClass once in your AI app and approve access here. Never paste a password or token into chat.</p>
    {!providers ? <p role="status">Checking supported apps…</p> : !providers.length || !client ?
      <p role="alert" className="mt-3 text-support">OAuth setup is unavailable. <Button variant="outline" size="sm" onClick={() => setRetry(n => n + 1)}>Try again</Button></p> :
      <>
        <div className="mt-4 flex flex-wrap gap-2">
          {clients.filter(c => providers.some(p => p.client_id === c.id)).map(c =>
            <Button key={c.id} variant={selected === c.id ? 'primary' : 'outline'}
              onClick={() => { setSelected(c.id); setPermission('read'); }}>{c.name}</Button>)}
        </div>
        {!providers.some(p => p.client_id === CHATGPT) && <p className="mt-2 text-support">ChatGPT is disabled on this server.</p>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-support">{status === 'loading' ? 'Checking authorizations…' :
            status === 'error' ? 'Could not check authorization. Refresh to try again.' :
            authorized ? 'NeuroClass has issued classroom access for ' + client.name + '. Enable it in the workspace you are using.' :
            'No active classroom authorization for ' + client.name + '.'}</p>
          <Button variant="outline" size="sm" onClick={() => void refresh()}>Refresh access</Button>
        </div>
        {authorized && <div className="mt-3 space-y-2">
          <p className="text-support">Start a chat with NeuroClass enabled. A classroom lookup confirms this workspace can use your connection.</p>
          <Button onClick={() => void copy(verifyPrompt)}>Copy classroom check</Button>
          <details><summary className="cursor-pointer text-support">View prompt</summary><p className="text-support">{verifyPrompt}</p></details>
        </div>}
        <details key={selected + String(authorized)} open={!authorized} className="mt-4">
          <summary className="cursor-pointer text-support font-medium">{authorized ? 'Set up another workspace or change access' : 'Set up ' + client.name}</summary>
          {canManage && <fieldset className="mt-3 space-y-2">
            <legend className="text-support font-medium">Permissions to request</legend>
            <label className="flex gap-2 text-support"><input type="radio" name="nc-scope" checked={mode === 'read'} onChange={() => setPermission('read')} />Read classrooms and assessment summaries</label>
            <label className="flex gap-2 text-support"><input type="radio" name="nc-scope" checked={mode === 'manage'} onChange={() => setPermission('manage')} />Also manage classrooms and publish assessments</label>
            {canGrade && <label className="flex gap-2 text-support"><input type="radio" name="nc-scope" checked={mode === 'records'} onChange={() => setPermission('records')} />Also share student submissions and grades with this provider for grading</label>}
          </fieldset>}
          <div className="mt-4 space-y-3 text-support">
            {listing && <p><a href={listing} target="_blank" rel="noopener noreferrer" className="text-primary underline">Open NeuroClass in ChatGPT</a> and review the permissions on the approval screen.</p>}
            {isChatGPT && endpoint === PRODUCTION && <p>
              <a className="text-primary underline" href={'/plugins/neuroclass-' + mode + '.zip'} download>Download NeuroClass plugin ZIP</a>
              {' '}for the selected permissions. If available, choose Plugins → Add ZIP file in ChatGPT on the web. Importing a ZIP still requires authorization.
            </p>}
            <p>{isChatGPT ? 'For manual setup, open Plugins → + → Add custom MCP server. If neither option appears, check with the workspace owner. A chat prompt cannot install a plugin.' :
              'Open Connectors and add a custom connector. Select OAuth.'}</p>
            <p>Enter NeuroClass as the name and use automatic OAuth registration. Use the public ID below only if required. Leave the secret blank.</p>
            <div className="rounded-control border border-line bg-surface-2 p-3">
              <code className="block break-all">{endpoint}</code>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => void copy(endpoint)}>Copy server URL</Button>
                <a className="self-center text-primary underline" href={client.page} target="_blank" rel="noopener noreferrer">Open {isChatGPT ? 'ChatGPT Plugins' : 'Claude Connectors'}</a>
              </div>
              <p className="mt-3">Streamable HTTP · OAuth with PKCE S256</p>
              <p>Public client ID <code>{selected}</code></p>
              <p className="break-words">Scopes if supported <code>{scopes.join(' ')}</code></p>
            </div>
            <p>Review the permissions in NeuroClass. Approve only those you need, then return here and refresh access. <a href={client.help} className="text-primary underline" target="_blank" rel="noopener noreferrer">Official setup help</a></p>
          </div>
        </details>
        {status === 'ready' && current.length > 0 && <div className="mt-5">
          <h3 className="font-medium">Your authorizations</h3>
          <ul className="mt-2 space-y-2">{current.map(c =>
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line p-3">
              <div className="min-w-0"><p>{clients.find(x => x.id === c.client_id)?.name ?? c.client_id}</p>
                <p className="text-support break-words">{c.scopes.join(', ') || 'Access disabled'} · expires {new Date(c.expires_at).toLocaleDateString()}</p>
                <p className="text-support break-all">Reference {c.id}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void revoke(c.id)}>Disconnect</Button>
            </li>)}</ul>
        </div>}
      </>}
  </Card>;
}

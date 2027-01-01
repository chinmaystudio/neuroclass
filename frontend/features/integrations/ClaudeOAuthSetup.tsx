import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../database/supabase';
import { api } from '../lms/api';
import { getApiUrl } from '../../config/apiConfig';
import { useAuth } from '../../context/AuthContext';
import { Card, Button, useConfirm, useToast } from '../../components/ui';
import { guidedSetupPrompt, connectedPrompt, connectionPrompt, hasRequestedAccess, hasClassroomGrant, permissionScopes, validListing } from './connectorState';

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

export function ClaudeOAuthSetup() {
  const endpoint = new URL(getApiUrl('/api/mcp/directory'), window.location.origin).href;
  const { user, userRole } = useAuth();
  const toast = useToast(), confirm = useConfirm();
  const [providers, setProviders] = useState<Client[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(() => {
    try {
      const previous = window.sessionStorage.getItem('neuroclass:connector');
      if (previous && clients.some(c => c.id === previous)) return previous;
    } catch { /* Storage is optional. */ }
    return CHATGPT as string;
  });
  const [copyFailed, setCopyFailed] = useState(false);
  const [includeNames, setIncludeNames] = useState(false);
  const [preview, setPreview] = useState<{ owner: string; names: string[] } | null>(null);
  const [previewError, setPreviewError] = useState(false);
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
    window.addEventListener('pageshow', onFocus);
    return () => { generation.current++; window.removeEventListener('focus', onFocus); window.removeEventListener('pageshow', onFocus); };
  }, [providers, user?.id, refresh]);

  useEffect(() => {
    setIncludeNames(false);
    setPreview(null);
    setPreviewError(false);
    setPermission('read');
  }, [user?.id, userRole]);
  useEffect(() => {
    if (!includeNames || !user?.id || userRole !== 'teacher') return;
    const owner = user.id;
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    async function readNames() {
      const { data, error } = await supabase.from('classrooms').select('name')
        .eq('user_id', owner).order('created_at', { ascending: false }).limit(201).abortSignal(controller.signal);
      if (!active) return;
      if (error || !Array.isArray(data) || data.length > 200 ||
          data.some(row => typeof row.name !== 'string' || row.name.length > 300)) throw Error();
      setPreview({ owner, names: data.map(row => row.name) });
    }
    void readNames().catch(() => { if (active) setPreviewError(true); })
      .finally(() => window.clearTimeout(timer));
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, [includeNames, user?.id, userRole]);

  const client = clients.find(c => c.id === selected);
  const supported = providers?.find(p => p.client_id === selected)?.scopes ?? [];
  const canManage = userRole === 'teacher' && supported.includes('teacher:manage');
  const canGrade = canManage && supported.includes('teacher:records');
  const mode = canGrade && permission === 'records' ? 'records' : canManage && permission !== 'read' ? 'manage' : 'read';
  const scopes = permissionScopes(mode);
  const isChatGPT = selected === CHATGPT;
  const listing = endpoint === PRODUCTION
    ? validListing((import.meta as { env?: { VITE_NEUROCLASS_CHATGPT_LISTING?: string } }).env?.VITE_NEUROCLASS_CHATGPT_LISTING)
    : null;
  const current = accessOwner && accessOwner === user?.id ? connections : [];
  const authorized = status === 'ready' && hasClassroomGrant(current, selected);
  const share = includeNames && userRole === 'teacher';
  const names = share && preview && preview.owner === user?.id ? preview.names : null;
  const hasAccess = status === 'ready' && hasRequestedAccess(current, selected, scopes);
  const prompt = hasAccess && !share ? connectedPrompt(mode) : connectionPrompt(endpoint, scopes, names, listing);
  const canSetUp = !!providers?.some(p => p.client_id === selected);
  const guide = endpoint === PRODUCTION && canSetUp && !share && !hasAccess && !(isChatGPT && listing)
    ? guidedSetupPrompt(isChatGPT ? 'ChatGPT' : 'Claude', mode) : null;
  const directory = isChatGPT ? listing : null;
  const quickSetup = async () => {
    if (!client || !canSetUp) return;
    setCopyFailed(false);
    // Initiate clipboard access in the click handler, before focus moves.
    // Only the public endpoint is copied. The AI host owns registration.
    if (!directory) {
      try { await navigator.clipboard.writeText(endpoint); }
      catch { setCopyFailed(true); return; }
    }
    try { window.sessionStorage.setItem('neuroclass:connector', selected); } catch { /* Optional UI preference only. */ }
    window.location.assign(directory || client.page);
  };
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
    <h2 id="direct-oauth" className="text-card text-ink">Connect NeuroClass to AI</h2>
    <div className="mt-3 flex flex-wrap gap-2" aria-label="AI app">
      {clients.map(c => <Button key={c.id} variant={selected === c.id ? 'primary' : 'outline'} size="sm"
        onClick={() => { setSelected(c.id); setCopyFailed(false); setPermission('read'); }}>{c.name}</Button>)}
    </div>
    <p className="mt-3 text-support text-ink-2">
      {hasAccess ? 'Access approved in NeuroClass. Paste the prompt in a chat with NeuroClass enabled.' :
        guide ? 'Paste the guided prompt in ' + client?.name + ' to let it fill in its connector settings using its in-app browser, if supported. You review warnings, sign in and approve access yourself.' :
        'Paste the prompt in your AI chat. If the app asks you to add NeuroClass, use the setup option below.'}
    </p>
    {canManage && <label className="mt-4 flex flex-wrap items-center gap-2 text-support">
      Access
      <select className="max-w-full rounded-control border border-line bg-surface p-2 text-ink" value={mode}
        onChange={event => setPermission(event.target.value as 'read' | 'manage' | 'records')}>
        <option value="read">View classrooms and assessments</option>
        <option value="manage">Also manage and publish assessments</option>
        {canGrade && <option value="records">Also review submissions and grade</option>}
      </select>
    </label>}
    {mode !== 'read' && <p className="mt-2 text-support" role="status">{hasAccess ? 'Selected teacher permissions are approved on a NeuroClass connection. Verify the same connector in your AI app.' : authorized ? 'Your existing connection is read-only or missing the selected permissions. Disconnect and reconnect it in the AI app, then select the teacher permissions on the NeuroClass consent screen. Changing this dropdown alone does not upgrade access.' : 'Select the teacher permissions on the NeuroClass consent screen when connecting. This dropdown does not grant access by itself.'}</p>}
    {mode === 'records' && <p className="mt-2 text-support">Approving grading access shares student work and grades with your AI provider.</p>}
    {userRole === 'teacher' && <label className="mt-3 flex items-start gap-2 text-support">
      <input type="checkbox" className="mt-1" checked={includeNames} onChange={e => {
        setPreview(null); setPreviewError(false); setIncludeNames(e.target.checked);
      }} />
      Include a copy of my classroom names for offline use
    </label>}
    {share && <div className="mt-2 text-support text-ink-2" aria-live="polite">
      {previewError ? 'Could not load the names. Uncheck the option to copy without them.' :
        names === null ? 'Loading classroom names…' :
        <><p>Pasting will share this list with the AI app, even if it connects. The list grants no account access.</p>
          <ul className="mt-1 max-h-36 list-inside list-disc overflow-auto break-words">
            {names.map((name,i) => <li key={i}>{name}</li>)}
          </ul>{!names.length && <p>No classrooms found.</p>}</>}
    </div>}
    <div className="mt-4 flex flex-wrap items-center gap-3">
      {guide && <Button onClick={() => void copy(guide)}>Copy guided setup prompt</Button>}
      <Button variant={guide ? 'outline' : 'primary'} disabled={share && names === null} onClick={() => void copy(prompt)}>
        {guide ? 'Copy without browser access' : 'Copy prompt'}
      </Button>
      {client && <a href={isChatGPT ? 'https://chatgpt.com/' : 'https://claude.ai/new'} target="_blank" rel="noopener noreferrer" className="text-primary underline text-support">Open {client.name}</a>}
    </div>
    {guide && <details className="mt-3 text-support">
      <summary className="cursor-pointer">Preview guided setup prompt</summary>
      <p className="mt-2 select-all break-words text-ink-2">{guide}</p>
    </details>}
    <details className="mt-3 text-support">
      <summary className="cursor-pointer">{guide ? 'Preview prompt without browser access' : 'Preview prompt'}</summary>
      <p className="mt-2 select-all break-words text-ink-2">{prompt}</p>
    </details>
    {providers && !providers.length && <p className="mt-3 text-support" role="status">
      Live setup could not be verified. <Button variant="outline" size="sm" onClick={() => setRetry(n => n + 1)}>Retry</Button>
    </p>}
    {providers && providers.length > 0 && !canSetUp && <p className="mt-3 text-support" role="alert">{client?.name} is disabled on this server.</p>}
    {client && canSetUp && <details key={selected + String(hasAccess)} open={!hasAccess && !guide} className="mt-4 text-support">
      <summary className="cursor-pointer font-medium">{hasAccess ? 'Set up another workspace' : authorized && mode !== 'read' ? 'Reconnect ' + client.name + ' for teacher access' : 'Set up ' + client.name + ' manually'}</summary>
      <p className="my-2 text-ink-2">
        {directory ? 'Open the listing, install NeuroClass and approve access.' :
          isChatGPT ? 'Choose + → Add custom MCP server and name it NeuroClass Web. Paste the URL and select OAuth. Under Advanced OAuth settings choose automatic registration (DCR) and keep only the permissions below. Review the warning, create the plugin and install it.' :
          'Choose Add custom connector, paste the copied URL and continue with OAuth. Claude Free allows one custom connector.'}
        {' '}{authorized && mode !== 'read' && !hasAccess ? 'Disconnect the old read-only connector in the AI app and reconnect once. Select the desired teacher permissions on the consent screen. ' : ''}Return here after approval.
      </p>
      <Button size="sm" variant="outline" onClick={() => void quickSetup()}>
        {directory ? 'Install NeuroClass' : authorized && mode !== 'read' && !hasAccess ? 'Copy URL and reconnect ' + client.name : 'Copy URL and open ' + client.name + ' settings'}
      </Button>
      {copyFailed && <p className="mt-2" role="alert">Copy the URL below, then <a className="text-primary underline" href={client.page}>open {client.name} settings</a>.</p>}
      <details key={String(copyFailed)} open={copyFailed} className="mt-3">
        <summary className="cursor-pointer">Advanced settings</summary>
        <code className="my-2 block select-all break-all">{endpoint}</code>
        <p>Use the app’s published identity or automatic registration. If needed, use public ID <code>{client.id}</code> with no secret. Never paste a token into chat.</p>
        <p>Streamable HTTP · PKCE S256 · <code className="break-words">{scopes.join(' ')}</code></p>
        <a href={client.help} className="text-primary underline" target="_blank" rel="noopener noreferrer">Official help</a>
      </details>
    </details>}
    <details className="mt-4 text-support">
      <summary className="cursor-pointer font-medium">Manage connections</summary>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p role="status">{!providers ? 'Checking supported apps…' : !providers.length ? 'Could not verify live setup.' :
          status === 'loading' ? 'Checking access…' : status === 'error' ? 'Could not check access.' :
          authorized ? client?.name + ' has classroom access. Enable it in your chat.' :
          current.length ? 'Your authorizations' : 'No active authorizations.'}</p>
        <Button variant="outline" size="sm" onClick={() => providers?.length ? void refresh() : setRetry(n => n + 1)}>Refresh</Button>
      </div>
      {status === 'ready' && current.length > 0 && <ul className="mt-2 space-y-2">{current.map(c =>
        <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line p-3">
          <div className="min-w-0"><p>{clients.find(x => x.id === c.client_id)?.name ?? c.client_id}</p>
            <p className="break-words">{c.scopes.join(', ') || 'Access disabled'} · expires {new Date(c.expires_at).toLocaleDateString()}</p>
            <p className="break-all">Reference {c.id}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void revoke(c.id)}>Disconnect</Button>
        </li>)}</ul>}
    </details>
  </Card>;
}

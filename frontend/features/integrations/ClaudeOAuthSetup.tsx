import React,{useEffect,useState} from 'react';
import { api } from '../lms/api';
import { getApiUrl } from '../../config/apiConfig';
import { useAuth } from '../../context/AuthContext';
import { Card, Button, useConfirm,useToast } from '../../components/ui';

type Connection={id:string;client_id:string;scopes:string[];created_at:string;expires_at:string};
const READ=['classrooms:read','assessments:read'];
const CHAT_PROMPT='Use only my connected NeuroClass MCP tools. List my classrooms. If not connected, tell me to connect NeuroClass once in this AI app. Do not search GitHub, open my computer, use a terminal, or browse other websites. Never ask for a token or password in chat.';
const CLIENTS=[
 {id:'neuroclass-chatgpt',name:'ChatGPT',page:'https://chatgpt.com/plugins',help:'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt',steps:'Open Plugins, choose the plus (+) button, then Add custom MCP server. Enter the details below. Connect and permit access, then @mention NeuroClass in a new chat.'},
 {id:'neuroclass-claude',name:'Claude',page:'https://claude.ai/customize/connectors',help:'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',steps:'Open Connectors and add a custom connector. Choose OAuth and your own OAuth client, enter the public Client ID below, leave the secret blank, and select Connect.'}
] as const;

export function ClaudeOAuthSetup(){
  const endpoint=getApiUrl('/api/mcp/directory');
  const {userRole}=useAuth();
  const toast=useToast(),confirm=useConfirm();
  const [connections,setConnections]=useState<Connection[]>([]);
  const [error,setError]=useState('');
  const [available,setAvailable]=useState<{clients:string[];scopes:string[]}|null>(null);
  const [status,setStatus]=useState<'loading'|'ready'|'unavailable'>('loading');
  const [permission,setPermission]=useState<'read'|'manage'|'records'>('read');
  const [selected,setSelected]=useState('neuroclass-chatgpt');
  async function load(){try{setConnections((await api.getLegacy<{connections:Connection[]}>('/api/mcp/oauth/connections')).connections);setError('')}catch{setError('Connection status is temporarily unavailable.');}}
  useEffect(()=>{let mounted=true;const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),8000);void fetch(getApiUrl('/.well-known/oauth-protected-resource/api/mcp/directory'),{cache:'no-store',signal:controller.signal}).then(async r=>{if(!r.ok)throw Error('Unavailable');const x=await r.json();if(x.resource!==endpoint||!Array.isArray(x.neuroclass_clients_supported)||!Array.isArray(x.scopes_supported))throw Error('Invalid connector metadata');if(mounted){setAvailable({clients:x.neuroclass_clients_supported,scopes:x.scopes_supported});setStatus('ready');if(!x.neuroclass_clients_supported.includes('neuroclass-chatgpt'))setSelected('neuroclass-claude');void load();}}).catch(()=>{if(mounted)setStatus('unavailable')}).finally(()=>window.clearTimeout(timeout));return()=>{mounted=false;controller.abort();window.clearTimeout(timeout)}},[endpoint]);
  const canManage=userRole==='teacher'&&!!available?.scopes.includes('teacher:manage');
  const canGrade=canManage&&!!available?.scopes.includes('teacher:records');
  const scopes=[...READ,...(canManage&&permission!=='read'?['teacher:manage']:[]),...(canGrade&&permission==='records'?['teacher:records']:[])];
  const client=CLIENTS.find(c=>c.id===selected&&available?.clients.includes(c.id));
  const info=client?['Name: NeuroClass','Server URL: '+endpoint,'Transport: Streamable HTTP','Authentication: OAuth (authorization code + PKCE S256)','Client ID: '+client.id,'Client secret: leave blank','Scopes (if configurable): '+scopes.join(' ')].join('\n'):'';
  const setupPrompt=client?'Connect NeuroClass only if this app has a native connector-setup action. '+info.replaceAll('\n','; ')+'. Open its OAuth consent screen and wait for me to approve. If native setup is unavailable, stop and tell me to open the app’s connector settings once. Do not browse GitHub, control my computer, use a terminal, request a secret token, or retry repeatedly. After connection, use only NeuroClass MCP and list my classrooms.':'';
  const copy=async(text:string)=>{try{await navigator.clipboard.writeText(text);toast.success('Copied.')}catch{toast.error('Could not copy. Select the text manually.')}};
  const revoke=async(id:string)=>{if(!(await confirm({title:'Disconnect this AI client?',body:'This connection will stop working. Your classroom data will not change.',confirmLabel:'Disconnect',tone:'danger'})))return;try{await api.postLegacy('/api/mcp/oauth/connections',{id});await load();toast.success('Connection disconnected.')}catch{toast.error('Unable to disconnect. Try again.')}};
  return <Card as="section" className="mt-4" aria-labelledby="direct-oauth">
    <h2 id="direct-oauth" className="text-card text-ink">Connect ChatGPT or Claude</h2>
    <p className="mt-2 text-support text-ink-2">Recommended: connect once using secure OAuth. This remote connection works from supported web and desktop AI apps, without using your computer or creating a personal access token. An ordinary chat prompt cannot install a connector unless the AI app provides that capability.</p>
    {status==='loading'?<p className="mt-3 text-support" role="status">Checking available remote clients…</p>:status==='unavailable'?<p className="mt-3 text-support" role="alert">Unable to load OAuth setup right now. Refresh this page to retry. Do not paste an access token into chat.</p>:<>
    <div className="mt-4 flex flex-wrap gap-2" aria-label="AI client">{CLIENTS.filter(c=>available?.clients.includes(c.id)).map(c=><Button key={c.id} variant={selected===c.id?'primary':'outline'} onClick={()=>setSelected(c.id)}>{c.name}</Button>)}</div>
    {canManage&&<fieldset className="mt-4 space-y-2"><legend className="text-support font-medium">Choose which permissions to request</legend>
      <label className="flex gap-2 text-support"><input type="radio" name="nc-oauth-scope" checked={permission==='read'} onChange={()=>setPermission('read')}/>Read-only classroom and assessment summaries</label>
      <label className="flex gap-2 text-support"><input type="radio" name="nc-oauth-scope" checked={permission==='manage'} onChange={()=>setPermission('manage')}/>Teacher management (create, edit and publish assessments)</label>
      {canGrade&&<label className="flex gap-2 text-support"><input type="radio" name="nc-oauth-scope" checked={permission==='records'} onChange={()=>setPermission('records')}/>Teacher management + student submissions and grading (shares educational records with the AI provider)</label>}
    </fieldset>}
    {client&&<div className="mt-4 rounded-control border border-line p-4">
      <h3 className="font-medium">1. Add the connector once</h3>
      <p className="mt-2 text-support text-ink-2">{client.steps} If your plan or workspace does not allow custom connectors, use an eligible account; a prompt cannot bypass that restriction.</p>
      <pre className="my-3 whitespace-pre-wrap break-words rounded-control border border-line bg-surface-2 p-3 text-support">{info}</pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={()=>void copy(info)}>Copy connection details</Button>
        <Button variant="outline" onClick={()=>void copy(endpoint)}>Copy server URL</Button>
        <a href={client.page} target="_blank" rel="noopener noreferrer" className="text-primary underline text-support">Open {client.name}</a>
        <a href={client.help} target="_blank" rel="noopener noreferrer" className="text-primary underline text-support">Official setup help</a>
      </div>
      <p className="mt-3 text-support text-ink-2">If your AI app supports native setup from chat, try this prompt instead. It stops immediately if automatic setup is unavailable.</p>
      <Button variant="outline" size="sm" onClick={()=>void copy(setupPrompt)}>Copy short setup prompt</Button>
    </div>}
    <div className="mt-4 rounded-control border border-line p-4">
      <h3 className="font-medium">2. Use NeuroClass in chat</h3><p className="mt-2 text-support text-ink-2">After connecting, select NeuroClass in the AI chat and paste this request. No GitHub, browser automation, or computer access is needed.</p>
      <pre className="my-3 whitespace-pre-wrap break-words rounded-control border border-line bg-surface-2 p-3 text-support">{CHAT_PROMPT}</pre><Button onClick={()=>void copy(CHAT_PROMPT)}>Copy chat prompt</Button>
    </div>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">Your OAuth connections</h3><Button variant="outline" size="sm" onClick={()=>void load()}>Refresh connections</Button></div>
    {error?<p role="alert">{error}</p>:connections.length===0?<p className="text-support text-ink-2">No active OAuth connections. Complete step 1 in the AI app.</p>:<ul className="mt-2 space-y-2">{connections.map(c=><li key={c.id} className="flex flex-wrap justify-between gap-3 rounded-control border border-line p-3"><div className="min-w-0"><p>{c.client_id==='neuroclass-chatgpt'?'ChatGPT':'Claude'}</p><p className="text-support">{c.scopes.join(', ')} · expires {new Date(c.expires_at).toLocaleDateString()}</p><p className="text-support break-all">Connection reference: {c.id} (not a credential)</p></div><Button variant="outline" size="sm" onClick={()=>void revoke(c.id)}>Disconnect</Button></li>)}</ul>}
    </>}
  </Card>
}

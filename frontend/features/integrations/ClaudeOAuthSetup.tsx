import React,{useEffect,useState} from 'react';
import { api } from '../lms/api';
import { getApiUrl } from '../../config/apiConfig';
import { useAuth } from '../../context/AuthContext';
import { Card, Button, useConfirm,useToast } from '../../components/ui';

type Connection={id:string;client_id:string;scopes:string[];created_at:string;expires_at:string};
const READ=['classrooms:read','assessments:read'];
const CLIENTS=[
 {id:'neuroclass-chatgpt',name:'ChatGPT',page:'https://chatgpt.com/plugins',help:'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt',steps:'Open Plugins, choose the plus (+) button, then Add custom MCP server. Enter the details below. Connect and permit access, then @mention NeuroClass in a new chat.'},
 {id:'neuroclass-claude',name:'Claude',page:'https://claude.ai/customize/connectors',help:'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',steps:'Open Connectors and add a custom connector. Choose OAuth and your own OAuth client, enter the public Client ID below, leave the secret blank, and select Connect.'}
] as const;
export function ClaudeOAuthSetup(){
  const endpoint=new URL(getApiUrl('/api/mcp/directory'),window.location.origin).href;
  const {userRole}=useAuth();
  const toast=useToast(),confirm=useConfirm();
  const [connections,setConnections]=useState<Connection[]>([]);
  const [error,setError]=useState('');
  const [available,setAvailable]=useState<{prompts:Record<string,string>;clients:string[];scopes:string[]}|null>(null);
  const [status,setStatus]=useState<'loading'|'ready'|'unavailable'>('loading');
  const [permission,setPermission]=useState<'read'|'manage'|'records'>('read');
  const [selected,setSelected]=useState('neuroclass-chatgpt');
  const [retry,setRetry]=useState(0);
  async function load(){
    try{setConnections((await api.getLegacy<{connections:Connection[]}>('/api/mcp/oauth/connections')).connections);setError('')}catch{setError('Connection status is temporarily unavailable.');}}
  useEffect(()=>{setStatus('loading');let mounted=true;const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),8000);void fetch(getApiUrl('/.well-known/neuroclass-mcp.json'),{cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal}).then(async r=>{if(!r.ok)throw Error('Unavailable');const x=await r.json();const clients=x?.oauth?.registered_clients;if(x?.url!==new URL(endpoint,window.location.origin).href||typeof x.setup_prompt!=='string'||x.setup_prompt.length>4000||!x.setup_prompt.includes(x.url)||!Array.isArray(clients)||!clients.length||!clients.every((c:{client_id:string;scopes:unknown})=>typeof c?.client_id==='string'&&Array.isArray(c.scopes)))throw Error('Invalid connector metadata');const ids=clients.map((c:{client_id:string})=>c.client_id);if(mounted){setAvailable({prompts:{read:x.setup_prompt,manage:x.setup_prompts?.manage,records:x.setup_prompts?.records},clients:ids,scopes:clients[0].scopes});setStatus('ready');if(!ids.includes('neuroclass-chatgpt'))setSelected('neuroclass-claude');void load();}}).catch(()=>{if(mounted)setStatus('unavailable')}).finally(()=>window.clearTimeout(timeout));return()=>{mounted=false;controller.abort();window.clearTimeout(timeout)}},[endpoint,retry]);
  const canManage=!!available?.prompts.manage&&userRole==='teacher'&&!!available?.scopes.includes('teacher:manage');
  const canGrade=!!available?.prompts.records&&canManage&&!!available?.scopes.includes('teacher:records');
  const scopes=[...READ,...(canManage&&permission!=='read'?['teacher:manage']:[]),...(canGrade&&permission==='records'?['teacher:records']:[])];
  const client=CLIENTS.find(c=>c.id===selected&&available?.clients.includes(c.id));
  const info=client?['Name: NeuroClass','Server URL: '+endpoint,'Transport: Streamable HTTP','Authentication: OAuth (authorization code + PKCE S256)','Client ID: '+client.id,'Client secret: leave blank','Scopes (if configurable): '+scopes.join(' ')].join('\n'):'';
  const chosenPrompt=canGrade&&permission==='records'?'records':canManage&&permission!=='read'?'manage':'read';
  const setupPrompt=available?.prompts[chosenPrompt]??available?.prompts.read??'';
  const copy=async(text:string)=>{try{await navigator.clipboard.writeText(text);toast.success('Copied.')}catch{toast.error('Could not copy. Select the text manually.')}};
  const revoke=async(id:string)=>{if(!(await confirm({title:'Disconnect this AI client?',body:'This connection will stop working. Your classroom data will not change.',confirmLabel:'Disconnect',tone:'danger'})))return;try{await api.postLegacy('/api/mcp/oauth/connections',{id});await load();toast.success('Connection disconnected.')}catch{toast.error('Unable to disconnect. Try again.')}};
  return <Card as="section" className="mt-4" aria-labelledby="direct-oauth">
    <h2 id="direct-oauth" className="text-card text-ink">Connect your AI agent</h2>
    <p className="mt-2 text-support text-ink-2">Paste one prompt into your AI chat. Approve the connection in NeuroClass when asked. No personal token or local software is needed.</p>
    {status==='loading'?<p className="mt-3 text-support" role="status">Checking available remote clients…</p>:status==='unavailable'?<p className="mt-3 text-support" role="alert">Unable to load OAuth setup right now. Do not paste an access token into chat. <Button variant="outline" size="sm" onClick={()=>setRetry(n=>n+1)}>Try again</Button></p>:<>
    {canManage&&<fieldset className="mt-4 space-y-2"><legend className="text-support font-medium">Choose which permissions to request</legend>
      <label className="flex gap-2 text-support"><input type="radio" name="nc-oauth-scope" checked={permission==='read'} onChange={()=>setPermission('read')}/>Read-only classroom and assessment summaries</label>
      <label className="flex gap-2 text-support"><input type="radio" name="nc-oauth-scope" checked={permission==='manage'} onChange={()=>setPermission('manage')}/>Teacher management (create, edit and publish assessments)</label>
      {canGrade&&<label className="flex gap-2 text-support"><input type="radio" name="nc-oauth-scope" checked={permission==='records'} onChange={()=>setPermission('records')}/>Teacher management + student submissions and grading (shares educational records with the AI provider)</label>}
    </fieldset>}
    <div className="mt-4 space-y-3">
      <Button onClick={()=>void copy(setupPrompt)}>Copy connection prompt</Button>
      <details><summary className="cursor-pointer text-support font-medium">View prompt</summary>
        <pre className="my-3 whitespace-pre-wrap break-words rounded-control border border-line bg-surface-2 p-3 text-support">{setupPrompt}</pre>
      </details>
    </div>
    <details className="mt-4">
      <summary className="cursor-pointer text-support font-medium">My AI app requires one-time connector setup</summary>
      <p className="mt-2 text-support text-ink-2">Some apps cannot add servers from chat. Use the server URL with OAuth and automatic registration. Only approved callbacks work. If the app needs a public ID, choose it below. Never paste a secret into chat.</p>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="AI client">{CLIENTS.filter(c=>available?.clients.includes(c.id)).map(c=><Button key={c.id} variant={selected===c.id?'primary':'outline'} onClick={()=>setSelected(c.id)}>{c.name}</Button>)}</div>
      {client&&<div className="mt-4">
      <p className="mt-2 text-support text-ink-2">{client.steps} If your plan or workspace does not allow custom connectors, use an eligible account; a prompt cannot bypass that restriction.</p>
      <pre className="my-3 whitespace-pre-wrap break-words rounded-control border border-line bg-surface-2 p-3 text-support">{info}</pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={()=>void copy(info)}>Copy connection details</Button>
        <Button variant="outline" onClick={()=>void copy(endpoint)}>Copy server URL</Button>
        <a href={client.page} target="_blank" rel="noopener noreferrer" className="text-primary underline text-support">Open {client.name}</a>
        <a href={client.help} target="_blank" rel="noopener noreferrer" className="text-primary underline text-support">Official setup help</a>
      </div>
      </div>}
    </details>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">Your OAuth connections</h3><Button variant="outline" size="sm" onClick={()=>void load()}>Refresh connections</Button></div>
    {error?<p role="alert">{error}</p>:connections.length===0?<p className="text-support text-ink-2">No active OAuth connections. Connect in your AI app.</p>:<ul className="mt-2 space-y-2">{connections.map(c=><li key={c.id} className="flex flex-wrap justify-between gap-3 rounded-control border border-line p-3"><div className="min-w-0"><p>{CLIENTS.find(x=>x.id===c.client_id)?.name??c.client_id}</p><p className="text-support">{c.scopes.join(', ')} · expires {new Date(c.expires_at).toLocaleDateString()}</p><p className="text-support break-all">Connection reference: {c.id} (not a credential)</p></div><Button variant="outline" size="sm" onClick={()=>void revoke(c.id)}>Disconnect</Button></li>)}</ul>}
    </>}
  </Card>
}

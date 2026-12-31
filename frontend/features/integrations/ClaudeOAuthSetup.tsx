import React,{useEffect,useState} from 'react';
import { api } from '../lms/api';
import { getApiUrl } from '../../config/apiConfig';
import { Card, Button, useConfirm,useToast } from '../../components/ui';

type Connection={id:string;client_id:string;scopes:string[];created_at:string;expires_at:string};
export function ClaudeOAuthSetup(){
  const endpoint=getApiUrl('/api/mcp/directory');
  const toast=useToast(),confirm=useConfirm();
  const [connections,setConnections]=useState<Connection[]>([]);
  const [error,setError]=useState('');
  async function load(){try{setConnections((await api.getLegacy<{connections:Connection[]}>('/api/mcp/oauth/connections')).connections);setError('')}catch{setError('Connection status is temporarily unavailable.');}}
  useEffect(()=>{void load()},[]);
  const prompt='Connect NeuroClass as a custom remote MCP connector using OAuth. Name: NeuroClass. Server URL: '+endpoint+'. Authentication: OAuth (sign in now). Choose your own OAuth client, enter neuroclass-claude as the public client ID and leave the client secret blank. Open the NeuroClass consent screen for me to sign in and approve. Never ask me for my password or personal access token in chat. Once connected, call list_classrooms. If you cannot create the connector from chat, guide me to Claude Connectors > Add Custom.';
  const copy=async()=>{try{await navigator.clipboard.writeText(prompt);toast.success('Safe setup prompt copied.')}catch{toast.error('Could not copy. Select the instructions manually.')}};
  const revoke=async(id:string)=>{if(!(await confirm({title:'Disconnect Claude?',body:'This connection will stop working. Your classroom data will not change.',confirmLabel:'Disconnect',tone:'danger'})))return;try{await api.postLegacy('/api/mcp/oauth/connections',{id});await load();toast.success('Connection disconnected.')}catch{toast.error('Unable to disconnect. Try again.')}};
  return <Card as="section" className="mt-4">
    <h2 className="text-card text-ink">Connect Claude with OAuth</h2>
    <p className="mt-2 text-support text-ink-2">Copy the safe setup request into Claude. If your Claude client cannot create custom connectors from chat, add it once in Connectors. Sign in to NeuroClass and approve access yourself; no token is pasted into a conversation.</p>
    <pre className="my-3 whitespace-pre-wrap break-words rounded-control border border-line bg-surface-2 p-3 text-support">{prompt}</pre>
    <Button onClick={()=>void copy()}>Copy Claude setup request</Button>
    <h3 className="mt-5 font-medium">Your OAuth connections</h3>
    {error?<p role="alert">{error}</p>:connections.length===0?<p className="text-support text-ink-2">No active OAuth connections.</p>:<ul className="mt-2 space-y-2">{connections.map(c=><li key={c.id} className="flex justify-between gap-3 rounded-control border border-line p-3"><div><p>Claude</p><p className="text-support">{c.scopes.join(', ')} · expires {new Date(c.expires_at).toLocaleDateString()}</p></div><Button variant="outline" size="sm" onClick={()=>void revoke(c.id)}>Disconnect</Button></li>)}</ul>}
  </Card>
}

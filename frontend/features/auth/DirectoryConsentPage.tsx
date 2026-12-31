import React,{useState} from 'react';
import { useAuth } from '../../context/AuthContext';
import { Button,InfoCard,Spinner } from '../../components/ui';
import { usePageMeta } from '../public/usePageMeta';
import { api } from '../lms/api';
import { getApiUrl } from '../../config/apiConfig';
const CLIENTS: Record<string,{label:string;callback:string}>={ 'neuroclass-claude':{label:'Claude',callback:'https://claude.ai/api/mcp/auth_callback'}, 'neuroclass-chatgpt':{label:'ChatGPT',callback:'https://chatgpt.com/connector_platform_oauth_redirect'} };
const descriptions:Record<string,string>={
  'classrooms:read':'See classroom names and subjects you can access (no rosters or join codes).',
  'assessments:read':'See test and assignment titles, schedules and statuses (no marks, answers or submissions).',
  'drafts:write':'Create unpublished test and assignment drafts for your review (teacher accounts only).',
  'teacher:manage':'Manage your own classrooms and assessments, including questions, answer keys, coding test cases, publishing, closing and archiving. Publishing may email students.',
  'teacher:records':'View names, roll numbers, submitted answers, scores and feedback for your students; grade and release results. This shares education records with the selected AI provider. No biometric data or private draft student work is shared.',
};
export default function DirectoryConsentPage(){
  usePageMeta({title:'Connect NeuroClass AI tools',noindex:true});
  const {user,userRole,loading}=useAuth();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [optional,setOptional]=useState<string[]>([]);
  const search=new URLSearchParams(window.location.search);
  const query=Object.fromEntries(search.entries());
  const scopes=(query.scope??'').split(' ').filter(Boolean);
  const teacherScope=(s:string)=>s==='drafts:write'||s.startsWith('teacher:');
  const approvedScopes=scopes.filter(s=>!teacherScope(s)||(userRole==='teacher'&&optional.includes(s)));
  const client=Object.prototype.hasOwnProperty.call(CLIENTS,query.client_id)?CLIENTS[query.client_id]:undefined;
  const valid=Boolean(client)&&query.redirect_uri===client?.callback&&query.response_type==='code'&&query.code_challenge_method==='S256'&&scopes.length>0&&scopes.every(s=>descriptions[s]&&Object.prototype.hasOwnProperty.call(descriptions,s))&&new Set(search.keys()).size===Array.from(search.keys()).length;
  const consent=async(approved:boolean)=>{
    if(!valid||busy||!user)return;
    setBusy(true);setError('');
    try{
      const r=await api.postLegacy<{redirect:string}>('/api/mcp/oauth/consent',{approved,query,...(approved?{approvedScopes}:{})});
      const redirect=new URL(r.redirect);
      if(!client||redirect.origin+redirect.pathname!==client.callback||redirect.username||redirect.password||redirect.hash||redirect.searchParams.get('state')!==query.state||redirect.searchParams.get('iss')!==new URL(getApiUrl('/api/mcp/directory'),window.location.origin).origin)throw Error('Unexpected connection callback. Try again.');
      window.location.replace(redirect.href);
    }catch(e){setError(e instanceof Error?e.message:'Connection could not be completed.');setBusy(false)}
  };
  return <main className="mx-auto min-h-[70vh] max-w-xl px-4 py-16">
    <div className="rounded-card border border-line bg-surface p-6">
      <h1 className="text-page font-semibold">Connect {client?.label ?? "AI client"} to NeuroClass</h1>
      <p className="mt-3 text-body text-ink-2">You are authorizing {client?.label ?? "the AI client"} to use specific NeuroClass tools through your account. Your password and personal API token are never shared with it.</p>
      {!valid?<InfoCard tone="info" title="Invalid connection request">Start again from your AI client's custom connectors page.</InfoCard>:loading?<Spinner label="Checking your NeuroClass session."/>:!user?<div className="mt-5 space-y-3">
         <p>Sign in to NeuroClass in a separate tab, then return here. No need to paste a token into chat.</p>
         <a className="text-primary underline" href="/" target="_blank" rel="noopener noreferrer">Open NeuroClass sign-in</a>
         <Button onClick={()=>window.location.reload()}>Check sign-in</Button>
      </div>:<div className="mt-5 space-y-4">
        <p>Signed in as <strong>{user.email}</strong>.</p>
        <h2 className="font-semibold">{client?.label ?? "AI client"} is requesting</h2>
        <ul className="list-disc space-y-2 pl-6">{scopes.filter(s=>!teacherScope(s)).map(s=><li key={s}>{descriptions[s]}</li>)}</ul>
        {userRole==='teacher'&&scopes.some(teacherScope)&&<fieldset className="space-y-3 rounded-control border border-line p-3"><legend className="font-semibold">Optional teacher permissions</legend>{scopes.filter(teacherScope).map(s=><label key={s} className="flex gap-2 text-support"><input type="checkbox" checked={optional.includes(s)} onChange={e=>setOptional(prev=>e.target.checked?[...prev,s]:prev.filter(x=>x!==s))}/><span>{descriptions[s]}</span></label>)}</fieldset>}
        <p className="text-support text-ink-2">You can revoke access later. Only the permissions listed above are granted. The AI cannot access other teachers’ classrooms or biometric data; review its proposed changes before approving them.</p>
        {userRole!=='teacher'&&scopes.some(s=>s==='drafts:write'||s.startsWith('teacher:'))&&<InfoCard tone="info" title="Teacher permission requested">Student accounts cannot grant teacher permissions. Only the requested read-only permissions are included when you allow this connection.</InfoCard>}
        {error&&<p role="alert" className="text-danger-ink">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>void consent(false)}>Decline</Button><Button loading={busy} disabled={!userRole||approvedScopes.length===0} onClick={()=>void consent(true)}>Allow connection</Button></div>
      </div>}
    </div>
  </main>
}

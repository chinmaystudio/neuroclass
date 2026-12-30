/** Narrow one-use handoff from the reviewed native shell. A separate one-use receiver; no session authority is granted by the marker. Previous
 * published builds had the gate disabled. The owner-approved redirect is now configured;
 * signed native qualification remains a separate release gate. This marker is
 * not a privileged attestation; the Supabase SDK's original PKCE verifier is.
 */
export const DESKTOP_OAUTH_RECEIVER_ENABLED = true; // Candidate; deploy only after OAuth review.
const EVENT = 'neuroclass-desktop-oauth-code-v1';
const CODE = /^[A-Za-z0-9_-]{16,256}$/;

export function registerDesktopOAuthReceiver(
  env: {enabled:boolean; url:string; target:EventTarget; dataset:DOMStringMap},
  exchange: (code:string)=>Promise<boolean>,
  onOutcome: (ok:boolean)=>void,
): ()=>void {
  if (!env.enabled || env.url !== 'https://neuroclass.pages.dev/auth/callback?desktop=1') return () => {};
  let closed=false;
  let consumed=false;
  const remove=()=>env.target.removeEventListener(EVENT,receive);
  const receive=(event:Event)=>{
    if(closed||consumed)return;
    const code=(event as CustomEvent<unknown>).detail;
    if(typeof code!=='string'||!CODE.test(code))return;
    consumed=true;
    remove();
    env.dataset.neuroclassDesktopOAuth='consumed-v1';
    // Main receives the consumed marker before the asynchronous SDK result.
    // This event alone never establishes user identity or classroom role.
    void (async()=>{
      let ok=false;
      try {ok=await exchange(code);} catch { /* no code/errors logged */ }
      if(!closed)onOutcome(ok===true);
    })();
  };
  env.target.addEventListener(EVENT,receive);
  env.dataset.neuroclassDesktopOAuth='ready-v1';
  return ()=>{
    closed=true;remove();
    delete env.dataset.neuroclassDesktopOAuth;
  };
}

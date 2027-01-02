import { setTimeout as sleep } from 'node:timers/promises';
const secret=process.env.CRON_SECRET;
const port=Number(process.env.PORT||3000);
if (!secret || !Number.isInteger(port) || port<1 || port>65535) throw Error('Enter a local test port and secret');
for (;;) {
  try {
    const res=await fetch('http://127.0.0.1:'+port+'/api/workers/exams',{
      headers:{Authorization:'Bearer '+secret},redirect:'error',signal:AbortSignal.timeout(55000)
    });
    if(!res.ok) throw Error('Worker returned '+res.status);
    const {expired,complete,retry,attention}=await res.json();
    console.log({expired,complete,retry,attention});
  } catch(e) {console.warn('Worker unavailable',e.message)}
  await sleep(15000);
}

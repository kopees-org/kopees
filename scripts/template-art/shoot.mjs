// Opens each page of a job list in headless Chromium and saves its picture. node shoot.mjs jobs.json [how many at once]
import {spawn} from 'node:child_process';import {writeFileSync,readFileSync,mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {homedir} from 'node:os';
const jobs=JSON.parse(readFileSync(process.argv[2])),PORT=9400+Math.floor(Math.random()*400),at=+(process.argv[3]??1);
const c=spawn(homedir()+'/Library/Caches/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-mac-arm64/chrome-headless-shell',[`--remote-debugging-port=${PORT}`,`--user-data-dir=${mkdtempSync(tmpdir()+'/k-')}`,'--hide-scrollbars','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--ignore-certificate-errors'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<40;i++)if(await fetch(`http://localhost:${PORT}/json/version`).then(()=>1,()=>sleep(150)))break;
async function one(j){const t=await(await fetch(`http://localhost:${PORT}/json/new?about:blank`,{method:'PUT'})).json(),s=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>s.onopen=r);let id=0,bad=0;const w=new Map();s.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.exceptionThrown'){bad=1;console.log(j.out,m.params.exceptionDetails.exception?.description?.slice(0,300))};const reply=w.get(m.id);if(typeof reply==='function')reply(m.result)};
const send=(method,params={})=>new Promise(r=>{w.set(++id,r);s.send(JSON.stringify({id,method,params}))});
const ev=async e=>(await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true}))?.result?.value;
await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:j.w??800,height:j.h??800,deviceScaleFactor:j.dpr??1,mobile:false});await send('Page.navigate',{url:j.url});
const t0=Date.now();
if(j.png){for(;;){await sleep(250);const v=await ev('document.title');if(bad||v==='DONE'||v?.startsWith('ERR')||Date.now()-t0>60000){if(v!=='DONE')console.log(j.out,v);break}}const d=await ev('window.PNG');if(d)writeFileSync(j.out,Buffer.from(d.split(',')[1],'base64'))}
else{await sleep(j.wait??4000);const r=await send('Page.captureScreenshot',{format:'png'});writeFileSync(j.out,Buffer.from(r.data,'base64'))}
console.log(j.out,((Date.now()-t0)/1000).toFixed(1)+'s');s.close();}
try{const q=[...jobs];await Promise.all(Array.from({length:at},async()=>{while(q.length)await one(q.shift())}))}finally{c.kill()}

// Start the local app first. Run with Node 22+: node tools/browser-smoke.mjs [port] [artifact-directory]
// CHROME_PATH may point to an installed Chromium/Chrome/Edge executable.
// Uses a throwaway browser profile. Only local static assets go to the server; all API calls are intercepted.
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import {existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {once} from 'node:events';
const port=Number(process.argv[2] || 8765);
assert(Number.isInteger(port) && port>0 && port<65536,'Invalid local port');
const origin=`http://127.0.0.1:${port}`, alias=`http://booth.test:${port}`;
const out=process.argv[3]?path.resolve(process.argv[3]):await fs.mkdtemp(path.join(os.tmpdir(),'booth-shots-'));
await fs.mkdir(out,{recursive:true});
const chrome=[process.env.CHROME_PATH,...['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].flatMap(k=>['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'].map(p=>path.join(process.env[k]||'',p))),'/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>p && existsSync(p));
assert(chrome,'Set CHROME_PATH to an installed Chromium-family browser');
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'booth-profile-'));
const browser=spawn(chrome,['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--no-proxy-server','--mute-audio', '--host-resolver-rules=MAP booth.test 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',`--user-data-dir=${profile}`,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
const exited=once(browser,'exit');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,label,ms=4500){const end=Date.now()+ms; do{const result=await fn(); if(result)return result;await delay(60);}while(Date.now()<end);throw Error('Timeout: '+label);}
let ws,seq=0; const calls=new Map(),errors=[],posts=[],blocked=[];
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{calls.delete(id);reject(Error('CDP timeout: '+method));},7000);calls.set(id,msg=>{clearTimeout(timer);if(msg.error)reject(Error(method+': '+msg.error.message));else resolve(msg.result);});ws.send(JSON.stringify({id,method,params}));});}
async function route({requestId,request}){
  const url=new URL(request.url); const fail=()=>send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
  if(![origin,alias].includes(url.origin)){blocked.push(request.url);return fail();}
  if(url.pathname.startsWith('/api/')){
    let data={ai:false,provider:null,link_scan:false};
    if(request.method==='POST'){
      const body=JSON.parse(request.postData);posts.push({route:url.pathname,body});
      data=url.pathname.endsWith('/assistant')?{answer:'Offline smoke reply',analysis:{mode:'offline'}}:{level:'caution',score:42,summary:'Smoke fixture result',indicators:[],actions:['Check with the booth.'],limitation:'Local test fixture.',analysis:{mode:'offline'}};
    }
    return send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(data)).toString('base64')});
  }
  if(request.method!=='GET'){blocked.push(request.url);return fail();}
  return send('Fetch.continueRequest',{requestId});
}
async function js(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value;}
async function nav(url){await send('Page.navigate',{url});await wait(()=>js(`location.href===${JSON.stringify(url)} && document.readyState==='complete'`),'navigation '+url);}
async function shot(name){
  await js(`Promise.allSettled(document.getAnimations()
    .filter(animation => Number.isFinite(animation.effect.getComputedTiming().endTime))
    .map(animation => animation.finished))`);
  const {data}=await send('Page.captureScreenshot',{format:'png'});
  await fs.writeFile(path.join(out,name+'.png'),Buffer.from(data,'base64'));
}
async function tap(expr){const p=await js(`(()=>{const el=${expr};if(!el)return null;el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return r.width && r.height && (el===document.elementFromPoint(x,y)||el.contains(document.elementFromPoint(x,y)))?{x,y}:null;})()`);assert(p,'Missing/obscured control: '+expr);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1});}
const sel=s=>`document.querySelector(${JSON.stringify(s)})`;
const click=s=>tap(sel(s));
async function type(selector,text){await click(selector);await send('Input.insertText',{text});}
const overflow=()=>js('document.documentElement.scrollWidth>innerWidth');
async function run(width,height,mobile){
  const tag=mobile?`phone-${width}`:`desktop-${width}`;
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1});
  await nav(origin+'/');await shot(tag+'-home');assert(!await overflow(),tag+' horizontal overflow');
  if (!mobile) {
    const [heroWidth, pageWidth] = await js(`(() => {
      const hero = document.querySelector('#checker .hero').getBoundingClientRect();
      return [hero.width, document.documentElement.clientWidth];
    })()`);
    assert(heroWidth <= 1408, tag+' caps the dashboard on wide displays');
    assert(heroWidth >= Math.min(pageWidth - 104, 1320), tag+' keeps room for the two-column dashboard');
  }
  assert(await js(`(() => {
    const art = document.querySelector('.hero-art img');
    return !!art?.naturalWidth && art.getBoundingClientRect().width > 0;
  })()`), tag+' shows the checker illustration');
  await wait(()=>js('document.querySelectorAll("#nav button").length===3'),'three safety tools');
  const toolsBesideChecker = await js(`(() => {
    const checker = document.querySelector('#panel').getBoundingClientRect();
    const tools = document.querySelector('.tool-links').getBoundingClientRect();
    return tools.left >= checker.right && tools.bottom > checker.top && tools.top < checker.bottom;
  })()`);
  assert.equal(toolsBesideChecker, !mobile, tag+' checker and activity layout');
  if (mobile) assert(await js('document.querySelector(".tool-links").getBoundingClientRect().top >= document.querySelector("#submit").getBoundingClientRect().bottom'), 'Phone shows the check action before the activities');
  await click('.sample');
  assert(await js('document.querySelector("#entry").value.length > 0'), 'An example fills the checker');
  await click('#reset');
  await click('#language');assert.equal(await js('document.documentElement.lang'),'ko');await js('window.scrollTo(0,0)');await shot(tag+'-ko');await click('#language');assert.equal(await js('document.documentElement.lang'),'en');
  for(const [index,entry,endpoint] of [[0,'Made-up booth reminder','checks/message'],[1,'https://example.invalid/','checks/url'],[2,'Synthetic booth question','assistant']]){
    await click(`#nav button:nth-child(${index + 1})`);
    await type('#entry',entry);
    for(const online of [true,false]){
      if(!online)await click('#online');
      const n=posts.length;
      await click('#submit');
      await wait(()=>posts.length>n,'intercepted submission');
      const sent=posts.at(-1);
      assert.equal(sent.route,'/api/v1/'+endpoint);
      assert.equal(sent.body.online,online);
      assert.equal(sent.body.text,entry);
      await wait(()=>js('document.querySelector("#result").innerText.match(/Smoke fixture result|Offline smoke reply/i)!==null'),endpoint+' result (online='+online+')');
      assert(!await overflow(),tag+' result overflow');
      if (index === 0 && online) await shot(tag+'-result');
    }
  }
  await click('#reset');assert.equal(await js('document.querySelector("#entry").value'),'');
  await click('#password-link');
  await wait(()=>js('!document.querySelector("#password-checkup").hidden'),'password tools');
  assert(!await overflow(),tag+' password checkup overflow');
  await shot(tag+'-password');
  await click('#generate-password');
  assert.equal(await js('document.querySelector("#generated-password").textContent.length'),24);
  await click('#password-back-link');
  await wait(()=>js('location.pathname==="/" && !!document.querySelector("#entry")'),'back to checker');
  await click('#game-link');
  await wait(()=>js('!!document.querySelector("#difficulty")'),'game start');
  await shot(tag+'-game');
  await click('#stage .primary');
  await wait(()=>js('!!document.querySelector("#stage progress")'),'first practice question');
  assert(!await overflow(),tag+' game overflow');
  await nav(origin+'/join');assert.match(await js('document.body.innerText'),/start on this device/i);assert(!await overflow());await shot(tag+'-join-local');
  await nav(alias+'/join');await wait(()=>js('!!document.querySelector("#qr canvas,#qr img,#qr table,#qr svg")'),'QR rendering on loopback alias');assert(!await overflow());await shot(tag+'-join-qr');
  console.log(tag+' interactions passed');
}
try{
  const dbg=await wait(async()=>{try{return (await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];}catch{return null;}},'browser start',15000);
  const targets=await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await once(ws,'open');
  ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const cb=calls.get(m.id);calls.delete(m.id);if(cb)cb(m);return;}if(m.method==='Fetch.requestPaused')route(m.params).catch(e=>errors.push(String(e)));if(m.method==='Runtime.exceptionThrown'){const d=m.params.exceptionDetails;errors.push(d.exception?.description||d.text);}if(m.method==='Runtime.consoleAPICalled' && m.params.type==='error')errors.push(m.params.args.map(a=>a.value||a.description).join(' '));});
  console.log('Browser:',(await send('Browser.getVersion')).product,'Screenshots:',out);
  await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  for(const [w,h,m] of [[1280,900,false],[1920,1080,false],[390,844,true],[320,740,true]]){try{await run(w,h,m);}catch(e){console.error(`${w}px:`,e.message);process.exitCode=1;}}
  await nav(origin+'/');
  const artAnimation = 'getComputedStyle(document.querySelector(".hero-art img")).animationName';
  assert.notEqual(await js(artAnimation),'none','the illustration animates with motion enabled');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await wait(async()=>await js(artAnimation)==='none','reduced motion disables the illustration animation');
  console.log('Reduced motion passed');
  // Advance Chrome's clock only after the navigation and request checks finish.
  await nav(origin+'/?kiosk');await type('#entry','Synthetic visitor');
  await send('Emulation.setVirtualTimePolicy',{policy:'advance',budget:121000});
  await wait(()=>js('document.querySelector("#entry").value===""'),'kiosk idle clear');
  console.log('Kiosk idle reset passed');
  assert.equal(blocked.length,0,'Unexpected requests: '+blocked.join(', '));assert.equal(errors.length,0,'Browser errors: '+errors.join('\n'));
}finally{if(ws){try{await send('Browser.close');}catch{}ws.close();}if(browser.exitCode===null){await Promise.race([exited,delay(2000)]);if(browser.exitCode===null)browser.kill();}await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}

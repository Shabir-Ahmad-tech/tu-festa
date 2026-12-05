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
  if(url.pathname==='/favicon.ico')return send('Fetch.fulfillRequest',{requestId,responseCode:204,responseHeaders:[],body:''});
  if(url.pathname.startsWith('/api/')){
    let data={ai:false,provider:null,link_scan:false};
    if(request.method==='POST'){
      const body=JSON.parse(request.postData);posts.push({route:url.pathname,body});
      const analysis={mode:body.online?'ai':'offline'};
      data=url.pathname.endsWith('/assistant')?{answer:'Offline smoke reply',analysis}:{level:'caution',score:42,summary:'Smoke fixture result',indicators:[],actions:['Check with the booth.'],limitation:'Local test fixture.',analysis};
    }
    return send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(data)).toString('base64')});
  }
  if(request.method!=='GET'){blocked.push(request.url);return fail();}
  return send('Fetch.continueRequest',{requestId});
}
async function js(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value;}
async function nav(url){await send('Page.navigate',{url});await wait(()=>js(`location.href===${JSON.stringify(url)} && document.readyState==='complete'`),'navigation '+url);}
async function shot(name){const {data}=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(out,name+'.png'),Buffer.from(data,'base64'));}
async function tap(expr){const p=await js(`(()=>{const el=${expr};if(!el)return null;el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return r.width && r.height && (el===document.elementFromPoint(x,y)||el.contains(document.elementFromPoint(x,y)))?{x,y}:null;})()`);assert(p,'Missing/obscured control: '+expr);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1});}
const sel=s=>`document.querySelector(${JSON.stringify(s)})`;
const click=s=>tap(sel(s));
async function type(selector,text){await click(selector);await send('Input.insertText',{text});}
async function tab(){await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});}
const overflow=()=>js('document.documentElement.scrollWidth>innerWidth');
async function simulatorExercises(tag){
  await click('#nav .mode:nth-child(4)');
  await wait(()=>js('document.querySelectorAll(".scenario-option").length===12'),'twelve simulator scenarios');
  const postsBefore=posts.length;
  await click('.scenario-option:nth-child(1)');
  await click('#language');assert.equal(await js('document.documentElement.lang'),'ko');
  assert.match(await js('document.querySelector(".decision-prompt").textContent'),/답장하기 전에/);
  await click('#language');assert.equal(await js('document.documentElement.lang'),'en');
  assert.match(await js('document.querySelector(".decision-prompt").textContent'),/before responding/);
  assert.match(await js('document.querySelector(".decision-choices button:nth-child(3)").textContent'),/\+2 points/,'choice scores are visible before selection');
  const duplicate=await js(`(()=>{const stale=document.querySelectorAll('.decision-choices button')[2];stale.click();stale.click();return document.querySelector('.simulator-score').textContent;})()`);
  assert.match(duplicate,/\+2/,'repeated event must score only once');
  assert.match(await js('document.querySelector(".score-rationale").textContent'),/Strongly protective/,'decision feedback explains the score');
  assert.match(await js('document.querySelector(".message-bubble:last-child .message-copy").textContent'),/official tracking page/);
  await click('.simulator-continue');
  await click('.decision-choices button:nth-child(4)');
  await wait(()=>js('!!document.querySelector(".report-score")'),'simulator report');
  assert.match(await js('document.querySelector(".report-score").textContent'),/\+4/);
  assert.equal(posts.length,postsBefore,'simulator must not make API requests');
  assert(!await overflow(),tag+' simulator report overflow');

  await click('.simulator-report .primary');
  assert.match(await js('document.querySelector(".simulator-score").textContent'),/0/,'replay resets score');
  await click('#nav .mode:nth-child(1)');
  await click('#nav .mode:nth-child(4)');
  await wait(()=>js('!!document.querySelector(".scenario-option")'),'tool navigation clears simulator');
  for(let index=0;index<12;index++){
    await click(`.scenario-option:nth-child(${index+1})`);
    await wait(()=>js('document.querySelectorAll(".decision-choices button").length===4'),'scenario decision buttons');
    await click('.decision-choices button:nth-child(3)');
    await click('.simulator-continue');
    await click('.decision-choices button:nth-child(4)');
    await wait(()=>js('!!document.querySelector(".report-score")'),'scenario completion '+index);
    const expectedScores=[4,3,3,4,4,4,4,3,4,4,3,4];
    assert.match(await js('document.querySelector(".report-score").textContent'),new RegExp('Final score: \\+'+expectedScores[index]),'scenario score '+index);
    assert(!await overflow(),tag+' scenario '+index+' overflow');
    if(index<11)await click('.simulator-back');
  }
  assert.equal(posts.length,postsBefore,'offline scenarios must not make API requests');
  await click('.simulator-back');
  await click('.scenario-option:nth-child(2)');
  await click('#language');assert.equal(await js('document.documentElement.lang'),'ko');
  await click('.decision-choices button:nth-child(1)');
  await click('#reset');
  assert.equal(await js('document.documentElement.lang'),'en','New session restores English');
  assert.equal(await js('document.querySelector("#nav .mode[aria-pressed=true]").textContent.includes("Message check")'),true);
  assert.equal(await js('document.querySelector("#entry").value'),'');
  await click('#nav .mode:nth-child(4)');
  await wait(()=>js('!!document.querySelector(".scenario-option")'),'New session clears simulator state');
  assert(!await overflow(),tag+' simulator selection overflow');
}
async function run(width,height,mobile){
  const tag=mobile?'phone':'desktop';
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1});
  await nav(origin+'/');await shot(tag+'-home');assert(!await overflow(),tag+' horizontal overflow');
  await wait(()=>js('document.querySelectorAll("#nav button").length===4'),'four safety tools');
  await js('document.querySelector("#reset").focus()');await tab();
  assert.equal(await js('document.activeElement===document.querySelector("#nav button")'),true,'keyboard reaches the safety navigation');
  assert.equal(await js('document.activeElement.matches(":focus-visible")'),true,'keyboard focus is visible');
  await click('#language');assert.equal(await js('document.documentElement.lang'),'ko');await js('window.scrollTo(0,0)');await shot(tag+'-ko');await click('#language');assert.equal(await js('document.documentElement.lang'),'en');
  for(const [label,entry,endpoint] of [['Message check','Made-up booth reminder','checks/message'],['Link check','https://example.invalid/','checks/url'],['Ask for help','Synthetic booth question','assistant']]){
    await js(`Array.from(document.querySelectorAll('#nav button')).find(b=>b.textContent.includes(${JSON.stringify(label)})).click()`);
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
      try{
        await wait(()=>js('document.querySelector("#result").innerText.match(/Smoke fixture result|Offline smoke reply/i)!==null'),tag+' '+label+' '+(online?'online':'offline')+' mock result');
      }catch(error){
        const state=await js('({result:document.querySelector("#result").innerText,error:document.querySelector(".error")?.innerText,busy:document.querySelector("#result").getAttribute("aria-busy")})');
        throw Error(error.message+'; browser state='+JSON.stringify(state));
      }
      assert(!await overflow(),tag+' result overflow');
    }
  }
  await click('#reset');assert.equal(await js('document.querySelector("#entry").value'),'');
  await simulatorExercises(tag);
  await nav(origin+'/join');assert.match(await js('document.body.innerText'),/booth laptop/i);assert(!await overflow());await shot(tag+'-join-local');
  await nav(alias+'/join');await wait(()=>js('!!document.querySelector("#qr canvas,#qr img,#qr table,#qr svg")'),'QR rendering on loopback alias');assert(!await overflow());await shot(tag+'-join-qr');
  console.log(tag+' interactions passed');
}
try{
  const dbg=await wait(async()=>{try{return (await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];}catch{return null;}},'browser start',15000);
  const targets=await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await once(ws,'open');
  ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const cb=calls.get(m.id);calls.delete(m.id);if(cb)cb(m);return;}if(m.method==='Fetch.requestPaused')route(m.params).catch(e=>errors.push(String(e)));if(m.method==='Runtime.exceptionThrown'){const d=m.params.exceptionDetails;errors.push(d.exception?.description||d.text);}if(m.method==='Runtime.consoleAPICalled' && m.params.type==='error')errors.push(m.params.args.map(a=>a.value||a.description).join(' '));});
  console.log('Browser:',(await send('Browser.getVersion')).product,'Screenshots:',out);
  await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  for(const [w,h,m] of [[1280,900,false],[390,844,true]]){try{await run(w,h,m);}catch(e){console.error(m?'phone:':'desktop:',e.message);process.exitCode=1;}}
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,mobile:false,deviceScaleFactor:1});
  await nav(origin+'/?kiosk');
  await click('#nav .mode:nth-child(4)');
  await click('.scenario-option:nth-child(1)');
  await click('.decision-choices button:nth-child(3)');
  await click('.simulator-continue');
  await send('Emulation.setVirtualTimePolicy',{policy:'advance',budget:121000});
  await wait(()=>js('document.querySelector("#entry") && document.querySelector("#entry").value==="" && document.documentElement.lang==="en" && document.querySelector("#nav .mode[aria-pressed=true]").textContent.includes("Message check")'),'kiosk simulator idle clear');
  console.log('Kiosk simulator reset passed');
  assert.equal(blocked.length,0,'Unexpected requests: '+blocked.join(', '));assert.equal(errors.length,0,'Browser errors: '+errors.join('\n'));
}finally{if(ws){try{await send('Browser.close');}catch{}ws.close();}if(browser.exitCode===null){await Promise.race([exited,delay(2000)]);if(browser.exitCode===null)browser.kill();}await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}

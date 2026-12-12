import { execFileSync, spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); fs.mkdirSync('shots',{recursive:true});
const exe=path.join(process.env.LOCALAPPDATA,'Filmie','filmie.exe');
const install=d=>{execFileSync(path.resolve(d,'Filmie-Setup-x64.exe'),['/S'],{timeout:180000});console.log(d,'installed, version',execFileSync('powershell',['-c',`(Get-Item '${exe}').VersionInfo.ProductVersion`]).toString().trim(),'size',fs.statSync(exe).size)};
async function start(){
  const p=spawn(exe,[],{env:{...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=9222 --autoplay-policy=no-user-gesture-required'},detached:true,stdio:'ignore'});
  let t; for(let i=0;i<60&&!t;i++){await sleep(1000);try{t=(await(await fetch('http://127.0.0.1:9222/json')).json()).find(x=>x.type==='page'&&x.url.includes('tauri'))}catch{}}
  if(!t){const q=c=>{try{return execFileSync('powershell',['-c',c]).toString()}catch(e){return String(e.message).slice(0,500)}};
    console.log('DIAG json',await fetch('http://127.0.0.1:9222/json').then(r=>r.text(),e=>String(e.cause??e)));
    console.log('DIAG',q("Get-Process filmie,msedgewebview2 -EA SilentlyContinue | Format-Table Id,ProcessName,SessionId,MainWindowTitle -Auto | Out-String"));
    console.log('DIAG',q("Get-CimInstance Win32_Process -Filter \"name='msedgewebview2.exe'\" | Select -First 1 -Expand CommandLine"));
    console.log('DIAG',q("Get-WinEvent -LogName Application -MaxEvents 15 | ? {$_.LevelDisplayName -eq 'Error'} | Format-List TimeCreated,Message | Out-String"));
    console.log('DIAG',q("(Get-Item 'C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application\\*').Name"));
    throw Error('window never opened')}
  const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const w=new Map(),logs=[];
  ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){w.get(d.id)(d.result);w.delete(d.id)}else if(d.method==='Runtime.exceptionThrown')logs.push(d.params.exceptionDetails.exception?.description)};
  const send=(method,params={})=>new Promise(r=>{w.set(++n,r);ws.send(JSON.stringify({id:n,method,params}))});
  const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true,userGesture:true});return r.exceptionDetails?'ERR '+r.exceptionDetails.exception?.description:r.result.value};
  await send('Runtime.enable');await send('Page.enable');await sleep(6000);
  return {ev,logs,click:async(x,y)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})},shot:async f=>fs.writeFileSync(`shots/${f}.png`,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64')),
    stop:async()=>{await sleep(1500);ws.close();try{execFileSync('taskkill',['/PID',String(p.pid),'/T'])}catch{}await sleep(3000);try{execFileSync('taskkill',['/PID',String(p.pid),'/T','/F'],{stdio:'ignore'})}catch{}await sleep(2000)}};
}
const U='https://archive.org/embed/BigBuckBunny_124?tmdb={tmdb_id}';
execFileSync('reg',['add','HKLM\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments','/v','filmie.exe','/d','--remote-debugging-port=9222 --autoplay-policy=no-user-gesture-required','/f']);
install('old'); let a=await start();
console.log('seed',await a.ev(`localStorage.setItem('sources',JSON.stringify([{name:'Open film',movie:'${U}',tv:'${U}&s={season}&e={episode}',note:'Test'}]));localStorage.setItem('server-auto','off');localStorage.setItem('quality','720p');location.href`));
await a.ev(`location.hash='#/play/movie/10378'`);await sleep(9000);await a.shot('0-old-player');await a.stop();
install('new'); a=await start();
console.log('KEPT',JSON.stringify(await a.ev(`(async()=>({servers:getSources().map(x=>x.name),quality:localStorage.getItem('quality'),auto:localStorage.getItem('server-auto'),recent:(await __TAURI__.core.invoke('history_list',{limit:5})).map(x=>x.title)}))()`)));
for(const h of ['','discover','discover/trending','discover/vibes','search/dune','settings','title/tv/1396','title/movie/10378','person/17419']){
  a.logs.length=0;await a.ev(`location.hash='#/${h}'`);await sleep(6000);
  console.log('PAGE',h||'home',JSON.stringify(await a.ev(`({err:document.querySelector('#app .error')?.textContent??null,text:document.getElementById('app').innerText.length,img:document.querySelectorAll('#app [style*="image.tmdb"],#app img').length,over:document.documentElement.scrollWidth>innerWidth,phone:getComputedStyle(document.querySelector('.mobnav')).display,rail:getComputedStyle(document.querySelector('.rail')).display})`)),a.logs.join('|'));
  await a.shot(h.replace(/\W+/g,'_')||'home');}
await a.ev(`location.hash='#/play/movie/10378'`);await sleep(9000);await a.click(...await a.ev(`(()=>{const r=document.querySelector('iframe.player').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`));await sleep(20000);await a.shot('player');
console.log('PLAYER',JSON.stringify(await a.ev(`({entry:nowPlaying?.entry,bar:getComputedStyle(document.querySelector('.player-bar')).display,panel:getComputedStyle(document.querySelector('.player-panel')).display})`)));
console.log('FULLSCREEN',await a.ev(`(async()=>{document.querySelector('.player-bar .fs-btn').click();await new Promise(r=>setTimeout(r,2000));const on=await appWindow.isFullscreen();document.querySelector('.player-bar .fs-btn').click();await new Promise(r=>setTimeout(r,2000));return on+' then '+await appWindow.isFullscreen()})()`));
console.log('SIGNIN',await a.ev(`__TAURI__.core.invoke('device_start').then(c=>'code issued, length '+c.user_code.length,e=>'ERR '+e)`));
await a.stop();

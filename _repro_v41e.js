// 线上：开层 → 模拟左卡过关回选关 → 真实按键选右卡 → 看九龙能否起来
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9476;
const CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR&nosw=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

(async () => {
  const ch = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v41e'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try{ch.kill();}catch(e){} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i=0;i<160;i++){
    try{ const t=await gj('/json'); const pg=t.find(x=>x.type==='page'&&x.url.indexOf('hangzhou-dian3')>=0);
      if(pg){ ws=new WebSocket(pg.webSocketDebuggerUrl); let id=0; const pd=new Map();
        ws.on('message',m=>{const o=JSON.parse(m); if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);} else if(o.method==='Runtime.exceptionThrown'){const d=o.params.exceptionDetails||{};console.log('  [EXC] '+((d.exception&&d.exception.description)||d.text));}});
        await new Promise(r=>ws.on('open',r));
        send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
        ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true}); if(r.result&&r.result.exceptionDetails) return 'EXC:'+(((r.result.exceptionDetails.exception||{}).description)||''); return r.result&&r.result.result?r.result.result.value:null;};
        break; } }catch(e){}
    await sleep(400);
  }
  if(!ws){console.log('NO PAGE');process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await send('Runtime.enable');
  const shot=async n=>{try{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(DIR,n),Buffer.from(r.result.data,'base64'));}catch(e){}};
  const key=async()=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});await sleep(60);await send('Input.dispatchKeyEvent',{type:'keyUp',code:'Space',key:' ',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});};

  for(let i=0;i<80;i++){await sleep(400); if((await ev('typeof window.__d3OpenPick'))==='function') break;}
  console.log('开层 '+await ev("String(window.__d3OpenPick(''))"));
  for(let i=0;i<80;i++){await sleep(300); if((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)"))===true) break;}
  console.log('预加载状态 '+await ev("JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.preloadState())"));

  const S=`(function(){var W=document.getElementById('d3Frame').contentWindow;var s=W.__dian3.state();var D=W.document;
    return JSON.stringify({order:s.order,idx:s.idx,active:s.active,pick:(D.getElementById('pick')||{}).style.display,
      hint:(D.getElementById('hint')||{}).textContent, loading:!!(D.getElementById('loading')||{}).classList&&D.getElementById('loading').classList.contains('on'),
      l4:W.__dian3.l4Phase?W.__dian3.l4Phase():'', warp:W.__dian3.warpState?W.__dian3.warpState():null});})()`;
  const ss=async()=>JSON.parse(await ev(S));

  console.log('\n1. 模拟左卡过关 → 回选关层');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.forceDone('pre',3000,true);return 1;})()");
  for(let i=0;i<80;i++){await sleep(250);const s=await ss(); if(!s.active&&s.pick!=='none')break;}
  console.log('   '+JSON.stringify(await ss()));
  console.log('   预加载 '+await ev("JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.preloadState())"));
  await shot('v41e_pick.png');

  console.log('\n2. ★真实按键 → 应进九龙');
  await key(); await sleep(2500);
  let s2=await ss(); console.log('   '+JSON.stringify(s2));
  console.log('3. 观察 20 秒（穿越影片 10.9s）');
  for(let i=0;i<10;i++){ await sleep(2000); const s=await ss(); console.log('   t='+((i+1)*2)+'s '+JSON.stringify({order:s.order,active:s.active,loading:s.loading,l4:s.l4,warp:s.warp&&{active:s.warp.active,t:s.warp.t,muted:s.warp.muted,err:s.warp.err}})); if(s.l4==='intro') break; }
  await shot('v41e_l4.png');
  console.log('\n4. 九龙首页再按一次键 → 应进 cinema');
  await key(); await sleep(2000);
  console.log('   '+JSON.stringify(await ss()));
  await shot('v41e_after.png');
  console.log('DONE'); try{ch.kill();}catch(e){} process.exit(0);
})();

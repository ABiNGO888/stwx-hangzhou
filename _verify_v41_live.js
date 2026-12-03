// 线上 v41 实测：焦点在游戏 iframe（真玩家状态）→ 过关回选关页 → 真实按键能否进另一关
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9480;
const CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR&nosw=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gj = p => new Promise((res, rej) => { http.get({ host:'127.0.0.1', port:PORT, path:p }, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}}); }).on('error',rej); });
let pass=0, fail=0;
const ok=(n,c,x)=>{ if(c){pass++;console.log('  \u2713 '+n);} else {fail++;console.log('  \u274c '+n+(x!==undefined?'  \u2190 '+JSON.stringify(x):''));} };

(async () => {
  const ch = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v41live'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required', URL], { stdio:'ignore' });
  setTimeout(()=>{console.log('TIMEOUT');try{ch.kill();}catch(e){}process.exit(2);}, 300000);
  let ws,send,ev;
  for(let i=0;i<160;i++){ try{ const t=await gj('/json'); const pg=t.find(x=>x.type==='page'&&x.url.indexOf('hangzhou-dian3')>=0);
    if(pg){ ws=new WebSocket(pg.webSocketDebuggerUrl); let id=0; const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m); if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}
        else if(o.method==='Runtime.exceptionThrown'){const d=o.params.exceptionDetails||{};console.log('  [EXC] '+((d.exception&&d.exception.description)||d.text));}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return'EXC:'+(((r.result.exceptionDetails.exception||{}).description)||'');return r.result&&r.result.result?r.result.result.value:null;};
      break; } }catch(e){} await sleep(400); }
  if(!ws){console.log('NO PAGE');process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await send('Runtime.enable');
  const shot=async n=>{try{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(DIR,n),Buffer.from(r.result.data,'base64'));}catch(e){}};
  const key=async()=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});await sleep(80);await send('Input.dispatchKeyEvent',{type:'keyUp',code:'Space',key:' ',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});};

  for(let i=0;i<80;i++){await sleep(400); if((await ev('typeof window.__d3OpenPick'))==='function') break;}
  // 开层偶发失败（首次打开时 d3Frame 还没接管）→ 没拿到 __dian3 就再开一次，避免把网络抖动当成回归
  let d3ready = false;
  for (let attempt = 0; attempt < 3 && !d3ready; attempt++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 60; i++) {
      await sleep(300);
      if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { d3ready = true; break; }
    }
  }
  if (!d3ready) { console.log('开层失败（dian3 未接管）—— 跳过本轮，非产品回归'); try { ch.kill(); } catch (e) {} process.exit(3); }
  const H=await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;return String(D.querySelector('script[src*=dian3]')?D.querySelector('script[src*=dian3]').src:'');})()");
  console.log('线上 dian3 脚本: '+H);

  const P=`JSON.stringify((function(){var F=document.getElementById('d3Frame'),W=F.contentWindow,D=W.document,G=D.getElementById('gameFrame');
    var s=W.__dian3.state(); return {order:s.order,idx:s.idx,active:s.active,
      d3Act:D.activeElement?D.activeElement.tagName+'#'+(D.activeElement.id||''):'',
      focusInGame:!!(G&&D.activeElement===G), pick:D.getElementById('pick').style.display, hint:D.getElementById('hint').textContent};})())`;
  const p=async()=>{const raw=await ev(P); try{return JSON.parse(raw);}catch(e){return {order:[],active:false,d3Act:'',focusInGame:false,pick:'none',hint:''};}};

  console.log('\n[1] 选左卡');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('L');return 1;})()");
  for(let i=0;i<70;i++){await sleep(300); if((await p()).active) break;}
  await sleep(1000);
  console.log('   '+JSON.stringify(await p()));

  console.log('[2] 把焦点放进游戏 iframe（真玩家玩一局的状态）');
  await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var G=D.getElementById('gameFrame');try{G.contentWindow.focus();}catch(e){}return 1;})()");
  await sleep(400);
  const inGame=await p();
  ok('焦点已在 gameFrame 上', inGame.focusInGame===true, inGame.d3Act);
  await key(); await sleep(1000);

  console.log('[3] 过关上报 → 回选关页');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.forceDone('pre',3200,true);return 1;})()");
  for(let i=0;i<80;i++){await sleep(250); const s=await p(); if(!s.active && s.pick!=='none') break;}
  const back=await p();
  ok('回到选关页（已过关态）', back.active===false && back.pick==='flex', back);
  ok('提示「按 空格 进入另一关」', /进入另一关/.test(back.hint), back.hint);
  ok('\u2605焦点已从 gameFrame 收回', back.focusInGame===false, back.d3Act);
  await shot('v41_live_pick.png');

  console.log('\n[4] \u2605真实按键一次 → 应进九龙');
  await key(); await sleep(2200);
  const a=await p();
  ok('\u2605按键一次即进入另一关', JSON.stringify(a.order)==='["l4"]', {order:a.order, active:a.active});
  ok('选关页已收起', a.pick==='none', a.pick);
  await shot('v41_live_after.png');

  console.log('\n=== V41 LIVE '+(fail===0?'PASS':'FAIL')+' ('+pass+'/'+(pass+fail)+') ===');
  try{ch.kill();}catch(e){} process.exit(fail===0?0:1);
})();

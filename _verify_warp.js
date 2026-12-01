// v11 验收：①进九龙前先播穿越动画 ②播完/跳过后才进九龙 ③选卡后按键能到游戏
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9398;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8902/index.html?nosw=1&kiosk=hz01';
const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.wav':'audio/wav','.webp':'image/webp'};
const SRV=http.createServer((req,res)=>{try{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);if(!f.startsWith(DIR)){res.writeHead(403);res.end();return;}if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end('404');return;}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes'});fs.createReadStream(f).pipe(res);}catch(e){res.writeHead(500);res.end(String(e));}});
SRV.listen(8902,'127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host:'127.0.0.1', port:PORT, path:p }, r => {let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);
});
let pass=0,fail=0;
function ok(c,n,x){if(c){pass++;console.log('  PASS '+n+(x?' ['+x+']':''));}else{fail++;console.log('  FAIL '+n+(x?' ['+x+']':''));}}
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_warp'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();try{SRV.close();}catch(e){};process.exit(2);},120000);
  let ws,send,ev;
  for(let i=0;i<120;i++){
    try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8902')>=0);
      if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
        ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
        await new Promise(r=>ws.on('open',r));
        send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
        ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:false});if(r.result&&r.result.exceptionDetails)return 'EXC:'+(r.result.exceptionDetails.exception||{}).description||'EXC';return r.result&&r.result.result?r.result.result.value:null;};
        break;}}
    catch(e){}
    await new Promise(r=>setTimeout(r,300));
  }
  if(!ws){console.log('NO PAGE');ch.kill();try{SRV.close();}catch(e){};process.exit(1);}
  await new Promise(r=>setTimeout(r,9000));
  ok((await ev(`typeof window.__d3OpenPick`))==='function','业务脚本就绪');

  // 打开选关弹层
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v11_sid';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r=>setTimeout(r,4000));
  ok((await ev(`window.__d3LayerOpen()`))===true,'待机页浮出选关层');

  // === 需求2：选左卡(前三关) → 按键能到游戏 ===
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.__dian3.setAngle(-30);return 1;})()`);
  await ev(`window.__d3Press()`);
  await new Promise(r=>setTimeout(r,3500));
  let st=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(st.active&&st.order.join(',')==='pre,l4','选左卡→先前三关',st.order.join(','));
  // 在游戏 iframe 注入 keydown 计数探针
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;w.__v11KeyHits=0;w.addEventListener('keydown',function(e){if(e.code==='Space')w.__v11KeyHits++;});return 1;})()`);
  await ev(`window.__d3Press()`);   // 顶层发空格
  await new Promise(r=>setTimeout(r,1000));
  const keyHits=await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;return w.__v11KeyHits;})()`);
  ok(keyHits>0,'选卡后按键到达游戏(玩得了)','游戏收到Space×'+keyHits);

  // === 需求3：返回选关 → 选右卡(九龙) → 先播穿越动画 ===
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('exitBtn').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,1800));
  console.log('  [afterExit]',await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;return JSON.stringify({pickDisplay:getComputedStyle(D.getElementById('pick')).display,active:F.__dian3.state().active,angle:'?'});})()`));
  let sa=await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardR').click();return JSON.stringify({clicked:'cardR',pickDisplay:getComputedStyle(F.document.getElementById('pick')).display});})()`);
  console.log('  [clickCardR]',sa);
  await new Promise(r=>setTimeout(r,1800));
  console.log('  [stateAfterPick2]',await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  let warpInfo=await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;var w=D.getElementById('warp');var v=D.getElementById('warpVideo');return JSON.stringify({on:w.classList.contains('on'),warpZ:getComputedStyle(w).zIndex,gameZ:getComputedStyle(D.getElementById('game')).zIndex,videoSrc:v.getAttribute('src'),playing:!v.paused,curTime:v.currentTime});})()`);
  console.log('  [warpInfo]',warpInfo);
  let wi=JSON.parse(warpInfo);
  ok(wi.on===true,'选右卡→穿越动画层显示');
  ok(wi.videoSrc==='media/l4_transition.mp4','穿越动画源正确');
  ok(Number(wi.warpZ)>Number(wi.gameZ),'动画层盖住游戏层',wi.warpZ+'>'+wi.gameZ);
  let st2=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(st2.order.join(',')==='l4,pre','选右卡→先九龙',st2.order.join(','));

  // 跳过动画（空格）→ 动画收起 + 九龙 iframe 上台
  await ev(`window.__d3Press()`);
  await new Promise(r=>setTimeout(r,2500));
  let afterSkip=await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;var w=D.getElementById('warp');var pf=D.getElementById('preloadFrame');var d3=F.__dian3.preloadState();return JSON.stringify({warpOn:w.classList.contains('on'),pfShow:pf.classList.contains('show'),pre:d3.state});})()`);
  console.log('  [afterSkip]',afterSkip);
  let as=JSON.parse(afterSkip);
  ok(as.warpOn===false,'跳过→动画层收起');
  ok(as.pfShow===true,'跳过→九龙 iframe 切到台前',as.pre);

  ch.kill();try{SRV.close();}catch(e){}
  console.log('\n=== V11 VERIFY '+(fail===0?'PASS':'FAIL')+' ('+pass+'/'+(pass+fail)+') ===');
  process.exit(fail===0?0:1);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

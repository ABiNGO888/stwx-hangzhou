// v16 验收：本地起服务，模拟现场带 kiosk 注册 SW，验证 install 主动刷新导航缓存为横屏版
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9443;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8926/index.html?kiosk=hz01';
const M={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav','.webp':'image/webp','.mp3':'audio/mpeg'};
const SRV=http.createServer((q,r)=>{try{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':M[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes'});fs.createReadStream(f).pipe(r);}catch(e){r.writeHead(500);r.end();}});
SRV.listen(8926,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
let pass=0,fail=0;
function ok(c,n,x){if(c){pass++;console.log('  PASS '+n+(x?' ['+x+']':''));}else{fail++;console.log('  FAIL '+n+(x?' ['+x+']':''));}}
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v16'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();try{SRV.close();}catch(e){}process.exit(2);},120000);
  let ws,send,ev;
  for(let i=0;i<120;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8926')>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+((r.result.exceptionDetails.exception||{}).description||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await new Promise(r=>setTimeout(r,400));}
  if(!ws){console.log('NO PAGE');ch.kill();process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,14000));
  // ① SW 已注册并控制
  const sw=JSON.parse(await ev(`(async()=>{var rs=await navigator.serviceWorker.getRegistrations();return JSON.stringify({regs:rs.length,controlled:!!navigator.serviceWorker.controller});})()`));
  console.log('  [SW]',JSON.stringify(sw));
  ok(sw.regs>=1&&sw.controlled,'现场条件：SW 注册并控制页面',JSON.stringify(sw));
  // ② 缓存里的 index.html 必须是横屏版（install reload 生效）
  const cache=JSON.parse(await ev(`(async()=>{
    var c=await caches.open('stwx-hz-main');
    var r=await c.match('index.html');
    if(!r)return JSON.stringify({hit:false});
    var t=await r.text();
    return JSON.stringify({hit:true,landscape:t.indexOf('contentWidth(16 / 9)')>=0,portrait:t.indexOf('contentWidth(9 / 16)')>=0,hasV15:t.indexOf('v15')>=0||t.indexOf('D3-V15')>=0,len:t.length});
  })()`));
  console.log('  [CACHE index.html]',JSON.stringify(cache));
  ok(cache.hit,'导航缓存存在 index.html');
  ok(cache.landscape&&!cache.portrait,'缓存里的首页是 16:9 横屏版（不再是竖屏）');
  // ③ 缓存里的 dian3.html 存在
  const dc=JSON.parse(await ev(`(async()=>{var c=await caches.open('stwx-hz-main');var r=await c.match('dian3.html');return JSON.stringify({hit:!!r});})()`));
  ok(dc.hit,'导航缓存存在 dian3.html');
  // ④ 走选关→左卡，游戏 iframe 画布 16:9 铺满
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v16sid';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r=>setTimeout(r,4500));
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,3500));
  await ev(`window.__d3Press&&window.__d3Press()`);
  await new Promise(r=>setTimeout(r,4000));
  const HZ=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var gf=F.document.getElementById('gameFrame');if(!gf)return JSON.stringify({err:'no gf'});var G=gf.contentWindow;var r=gf.getBoundingClientRect();var c=G.document.getElementById('gameCanvas');return JSON.stringify({vw:innerWidth,vh:innerHeight,frW:Math.round(r.width),frH:Math.round(r.height),tf:getComputedStyle(gf).transform,cw:c&&c.width,ch:c&&c.height,sides:G.getComputedStyle(G.document.getElementById('bgSideStatic')).display});})()`));
  console.log('  [HZ]',JSON.stringify(HZ));
  ok(HZ.frW===HZ.vw&&HZ.frH===HZ.vh&&HZ.tf==='none','左卡 iframe 全屏铺满无变换');
  ok(Math.abs(HZ.vw/HZ.vh-16/9)<0.05,'16:9 横屏视口');
  ok(HZ.sides==='none','无左右侧栏');
  ch.kill();try{SRV.close();}catch(e){}
  console.log('\n=== V16 SW CACHE VERIFY '+(fail===0?'PASS':'FAIL')+' ('+pass+'/'+(pass+fail)+') ===');
  process.exit(fail===0?0:1);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

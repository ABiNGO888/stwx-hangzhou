// v16 决定性验收：旧SW(无reload)+竖屏污染缓存 → 换成新SW → 触发 update → 确认缓存自愈为横屏
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9453;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8927/index.html?kiosk=hz01';
const M={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav','.webp':'image/webp','.mp3':'audio/mpeg'};
let useOldSW = true;  // 一开始给旧 sw.js
const swNew = fs.readFileSync(path.join(DIR,'sw.js'),'utf8');
const swOld = fs.readFileSync(path.join(DIR,'_bak_v16_swcache/sw.js'),'utf8');
const SRV=http.createServer((q,r)=>{try{
  let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';
  if(p==='/sw.js'){r.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store'});r.end(useOldSW?swOld:swNew);return;}
  let f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
  r.writeHead(200,{'Content-Type':M[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes'});fs.createReadStream(f).pipe(r);
}catch(e){r.writeHead(500);r.end();}});
SRV.listen(8927,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
let pass=0,fail=0;
function ok(c,n,x){if(c){pass++;console.log('  PASS '+n+(x?' ['+x+']':''));}else{fail++;console.log('  FAIL '+n+(x?' ['+x+']':''));}}
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v16heal2'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();try{SRV.close();}catch(e){}process.exit(2);},120000);
  let ws,send,ev;
  for(let i=0;i<120;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8927')>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+((r.result.exceptionDetails.exception||{}).description||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await new Promise(r=>setTimeout(r,400));}
  if(!ws){console.log('NO PAGE');ch.kill();process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,13000));
  // ① 旧 SW 已控制；注入竖屏旧缓存副本
  const poison=await ev(`(async()=>{var c=await caches.open('stwx-hz-main');var old='<html>PORTRAIT_OLD contentWidth(9 / 16) VIEW_W540</html>';await c.put('index.html',new Response(old,{'Content-Type':'text/html'}));return true;})()`);
  console.log('  [poison injected]',poison);
  ok(poison===true,'模拟现场：竖屏旧缓存已注入');
  // ② 服务器端切到新 sw.js（字节变化）→ 触发 update → 新 SW install 跑 reload
  useOldSW = false;
  await new Promise(r=>setTimeout(r,500));
  await ev(`(async()=>{var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++){await rs[i].update();}return 1;})()`);
  await new Promise(r=>setTimeout(r,11000));
  // ③ 读缓存：应被新 SW install 的 reload 刷成横屏
  const heal=JSON.parse(await ev(`(async()=>{var c=await caches.open('stwx-hz-main');var r=await c.match('index.html');var t=await r.text();return JSON.stringify({portrait:t.indexOf('PORTRAIT_OLD')>=0,landscape:t.indexOf('contentWidth(16 / 9)')>=0,len:t.length});})()`));
  console.log('  [cache after new SW]',JSON.stringify(heal));
  ok(!heal.portrait,'竖屏旧副本已被新 SW 清除');
  ok(heal.landscape,'缓存已自愈为 16:9 横屏版');
  ch.kill();try{SRV.close();}catch(e){}
  console.log('\n=== V16 HEAL VERIFY '+(fail===0?'PASS':'FAIL')+' ('+pass+'/'+(pass+fail)+') ===');
  process.exit(fail===0?0:1);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

// v12 视口验收：现场16:9(1920x1080) 全铺；竖屏手机(390x844) 不旋转
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9413;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8913/index.html?nosw=1&kiosk=hz01';
const M={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav'};
const SRV=http.createServer((q,r)=>{try{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':M[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes'});fs.createReadStream(f).pipe(r);}catch(e){r.writeHead(500);r.end();}});
SRV.listen(8913,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
let pass=0,fail=0;
function ok(c,n,x){if(c){pass++;console.log('  PASS '+n+(x?' ['+x+']':''));}else{fail++;console.log('  FAIL '+n+(x?' ['+x+']':''));}}
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v12bvp'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();try{SRV.close();}catch(e){}process.exit(2);},140000);
  let ws,send,ev;
  for(let i=0;i<120;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8913')>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+((r.result.exceptionDetails.exception||{}).description||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await new Promise(r=>setTimeout(r,300));}
  if(!ws){console.log('NO PAGE');ch.kill();process.exit(1);}
  // 精确 1920×1080
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,9000));
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v12vp';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r=>setTimeout(r,3500));
  await ev(`(function(){document.getElementById('d3Frame').contentWindow.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,3200));
  let L=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var el=F.document.getElementById('gameFrame');var r=el.getBoundingClientRect();return JSON.stringify({vw:innerWidth,vh:innerHeight,w:Math.round(r.width),h:Math.round(r.height),l:Math.round(r.left),t:Math.round(r.top),iw:el.contentWindow.innerWidth,ih:el.contentWindow.innerHeight,tf:getComputedStyle(el).transform});})()`));
  console.log('  [16:9]',JSON.stringify(L));
  ok(L.vw===1920&&L.vh===1080,'视口=1920x1080',L.vw+'x'+L.vh);
  ok(Math.abs(L.w-1920)<=2&&Math.abs(L.h-1080)<=2&&Math.abs(L.l)<=2&&Math.abs(L.t)<=2,'现场16:9拉伸后完全铺满(无黑边)',L.w+'x'+L.h+'@'+L.l+','+L.t);
  ok(Math.abs(L.iw*16-L.ih*9)<=12&&L.ih===1080,'本体严格9:16(core零改动)',L.iw+'x'+L.ih);

  // 切竖屏手机 390×844 → 退出选关 → 再选左卡
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await new Promise(r=>setTimeout(r,1200));
  await ev(`(function(){document.getElementById('d3Frame').contentWindow.document.getElementById('exitBtn').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,1800));
  await ev(`(function(){document.getElementById('d3Frame').contentWindow.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,3000));
  let P=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var el=F.document.getElementById('gameFrame');var st=getComputedStyle(el);var r=el.getBoundingClientRect();return JSON.stringify({vw:innerWidth,vh:innerHeight,w:Math.round(r.width),h:Math.round(r.height),tf:st.transform,wCss:st.width,hCss:st.height,iw:el.contentWindow.innerWidth,ih:el.contentWindow.innerHeight});})()`));
  console.log('  [portrait]',JSON.stringify(P));
  ok(P.tf==='none'||P.tf.indexOf('matrix(1, 0, 0, 1')===0,'竖屏手机不拉伸(保持原竖屏游戏)',P.tf);
  ok(Math.abs(P.w-P.iw)<=2&&Math.abs(P.h-P.ih)<=2,'竖屏 iframe 尺寸=视口(无旋转)',P.w+'x'+P.h);

  ch.kill();try{SRV.close();}catch(e){}
  console.log('\n=== V12B VIEWPORTS VERIFY '+(fail===0?'PASS':'FAIL')+' ('+pass+'/'+(pass+fail)+') ===');
  process.exit(fail===0?0:1);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

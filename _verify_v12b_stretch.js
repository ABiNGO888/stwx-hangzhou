// v12 横屏验收：左卡前三关 iframe 旋转90°铺满横屏 + 按键可达；右卡穿越动画+九龙无回归
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9412;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8912/index.html?nosw=1&kiosk=hz01';
const M={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav'};
const SRV=http.createServer((q,r)=>{try{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':M[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes'});fs.createReadStream(f).pipe(r);}catch(e){r.writeHead(500);r.end();}});
SRV.listen(8912,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
let pass=0,fail=0;
function ok(c,n,x){if(c){pass++;console.log('  PASS '+n+(x?' ['+x+']':''));}else{fail++;console.log('  FAIL '+n+(x?' ['+x+']':''));}}
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v12bland'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();try{SRV.close();}catch(e){}process.exit(2);},150000);
  let ws,send,ev;
  for(let i=0;i<120;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8912')>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+((r.result.exceptionDetails.exception||{}).description||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await new Promise(r=>setTimeout(r,300));}
  if(!ws){console.log('NO PAGE');ch.kill();process.exit(1);}
  await new Promise(r=>setTimeout(r,9000));
  ok((await ev(`typeof window.__d3OpenPick`))==='function','业务脚本就绪');
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v12_sid';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r=>setTimeout(r,4000));
  ok((await ev(`window.__d3LayerOpen()`))===true,'待机→选关弹层');

  // ===== 右卡回归：穿越动画 + 九龙上台 =====
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardR').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,1200));
  let s1=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(s1.order.join(',')==='l4,pre','右卡→先九龙后前三关',s1.order.join(','));
  ok((await ev(`document.getElementById('d3Frame').contentWindow.document.getElementById('warp').classList.contains('on')`))===true,'九龙前播穿越动画');
  await ev(`window.__d3Press()`);
  await new Promise(r=>setTimeout(r,1800));
  let s2=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;return JSON.stringify({warpOn:D.getElementById('warp').classList.contains('on'),pfShow:D.getElementById('preloadFrame').classList.contains('show')});})()`));
  ok(s2.warpOn===false&&s2.pfShow===true,'跳过动画→九龙上台');
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.__dian3.forceDone('l4',900,true);return 1;})()`);
  await new Promise(r=>setTimeout(r,2000));
  let s3=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(s3.scores.l4===900&&s3.idx===1,'九龙900入账→进第2关','idx='+s3.idx);

  // 第二关是前三关：检查横屏旋转布局
  await new Promise(r=>setTimeout(r,1200));
  let lay=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var el=F.document.getElementById('gameFrame');var r=el.getBoundingClientRect();var st=getComputedStyle(el);return JSON.stringify({vw:innerWidth,vh:innerHeight,rectW:Math.round(r.width),rectH:Math.round(r.height),rectL:Math.round(r.left),rectT:Math.round(r.top),tf:st.transform,ow:st.transformOrigin,w:st.width,h:st.height,iw:el.contentWindow.innerWidth,ih:el.contentWindow.innerHeight});})()`));
  console.log('  [layout]',JSON.stringify(lay));
  // 拉伸版：matrix(kx,0,0,1,...) —— 无旋转分量（b=c=0），kx>1 横向拉伸
  var m=lay.tf.match(/matrix\(([-\d.]+),\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)/);
  var kx=m?parseFloat(m[1]):0, b=m?parseFloat(m[2]):9, c=m?parseFloat(m[3]):9, ky=m?parseFloat(m[4]):0;
  ok(kx>1 && Math.abs(b)<0.01 && Math.abs(c)<0.01 && Math.abs(ky-1)<0.01,'横向拉伸无旋转(画面正立)',lay.tf);
  ok(Math.abs(lay.rectW-lay.vw)<=3 && Math.abs(lay.rectH-lay.vh)<=3,'拉伸后铺满整屏(黑边消除)','rect='+lay.rectW+'x'+lay.rectH+' view='+lay.vw+'x'+lay.vh);
  ok(Math.abs(lay.rectL)<=3 && Math.abs(lay.rectT)<=3,'拉伸后左上角对齐视口',lay.rectL+','+lay.rectT);
  ok(Math.abs(lay.iw*16-lay.ih*9)<=12,'iframe 内部严格 9:16 本体(core 零改动)','inner='+lay.iw+'x'+lay.ih);
  // 按键到达游戏
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;w.__hits=0;w.addEventListener('keydown',function(e){if(e.code==='Space')w.__hits++;});return 1;})()`);
  await ev(`window.__d3Press()`);
  await new Promise(r=>setTimeout(r,900));
  const hits=await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return F.document.getElementById('gameFrame').contentWindow.__hits;})()`);
  ok(hits>0,'拉伸后空格仍到达游戏','×'+hits);
  // 截图看实际游戏画面（旋转后）
  try{const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    if(shot.result&&shot.result.data){fs.writeFileSync(path.join(DIR,'v12b_stretch_check.png'),Buffer.from(shot.result.data,'base64'));console.log('  [shot] v12b_stretch_check.png');}}catch(e){console.log('  [shot fail]',e.message);}

  ch.kill();try{SRV.close();}catch(e){}
  console.log('\n=== V12B STRETCH VERIFY '+(fail===0?'PASS':'FAIL')+' ('+pass+'/'+(pass+fail)+') ===');
  process.exit(fail===0?0:1);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

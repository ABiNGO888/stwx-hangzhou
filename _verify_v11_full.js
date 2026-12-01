// v11 全流程验收：选右→穿越动画→九龙→前三关→结算→再玩一次；选左→前三关→按键可达
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9400;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8904/index.html?nosw=1&kiosk=hz01';
const M={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav'};
const SRV=http.createServer((q,r)=>{try{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':M[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes'});fs.createReadStream(f).pipe(r);}catch(e){r.writeHead(500);r.end();}});
SRV.listen(8904,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
let pass=0,fail=0;
function ok(c,n,x){if(c){pass++;console.log('  PASS '+n+(x?' ['+x+']':''));}else{fail++;console.log('  FAIL '+n+(x?' ['+x+']':''));}}
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v11full'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();try{SRV.close();}catch(e){}process.exit(2);},150000);
  let ws,send,ev;
  for(let i=0;i<120;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8904')>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+((r.result.exceptionDetails.exception||{}).description||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await new Promise(r=>setTimeout(r,300));}
  if(!ws){console.log('NO PAGE');ch.kill();process.exit(1);}
  await new Promise(r=>setTimeout(r,9000));
  ok((await ev(`typeof window.__d3OpenPick`))==='function','业务脚本就绪');
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v11full_sid';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r=>setTimeout(r,4000));
  ok((await ev(`window.__d3LayerOpen()`))===true,'待机→选关弹层');

  // 选右卡
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardR').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,1200));
  let s1=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(s1.order.join(',')==='l4,pre','选右→先九龙后前三关',s1.order.join(','));
  ok((await ev(`document.getElementById('d3Frame').contentWindow.document.getElementById('warp').classList.contains('on')`))===true,'九龙前播穿越动画');
  // [v13 起口径] 穿越影片【不可快进】：影片期间按空格只吞不推进，必须播到片尾
  await ev(`window.__d3Press()`);
  await new Promise(r=>setTimeout(r,1800));
  let s2=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;var v=D.getElementById('warpVideo');return JSON.stringify({warpOn:D.getElementById('warp').classList.contains('on'),pfShow:D.getElementById('preloadFrame').classList.contains('show'),t:Math.round(v.currentTime*10)/10});})()`));
  ok(s2.warpOn===true&&s2.pfShow===false,'影片期间按键不快进（v13 口径：必须播完）','t='+s2.t);
  // 九龙结算 900 → 自动进前三关
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.__dian3.forceDone('l4',900,true);return 1;})()`);
  await new Promise(r=>setTimeout(r,2000));
  let s3=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(s3.scores.l4===900&&s3.idx===1,'九龙900分入账→进第2关','idx='+s3.idx);
  // 前三关结算 1001 → 结算页总分 1901
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.__dian3.forceDone('pre',1001,true);return 1;})()`);
  await new Promise(r=>setTimeout(r,3000));
  let res=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;var r=D.getElementById('result');return JSON.stringify({shown:getComputedStyle(r).display!=='none',total:D.getElementById('grandTotal').textContent,rows:D.getElementById('resultRows').innerText.replace(/\\s+/g,' ').trim()});})()`));
  ok(res.shown===true&&res.total==='1901','两关串联→结算总分1901',res.total);
  // 再玩一次 → 回选关
  await ev(`(function(){document.getElementById('d3Frame').contentWindow.document.getElementById('againBtn').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,1500));
  ok((await ev(`getComputedStyle(document.getElementById('d3Frame').contentWindow.document.getElementById('pick')).display`))==='flex','结算→再玩一次回选关');

  // 选左卡 → 前三关，按键到达游戏
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,3200));
  let s4=JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(s4.order.join(',')==='pre,l4','选左→先前三关',s4.order.join(','));
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;w.__hits=0;w.addEventListener('keydown',function(e){if(e.code==='Space')w.__hits++;});return 1;})()`);
  await ev(`window.__d3Press()`);
  await new Promise(r=>setTimeout(r,900));
  const hits=await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return F.document.getElementById('gameFrame').contentWindow.__hits;})()`);
  ok(hits>0,'选卡后空格到达游戏(玩得了)','×'+hits);

  ch.kill();try{SRV.close();}catch(e){}
  console.log('\n=== V11 FULL VERIFY '+(fail===0?'PASS':'FAIL')+' ('+pass+'/'+(pass+fail)+') ===');
  process.exit(fail===0?0:1);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

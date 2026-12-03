// 关键：模拟真玩家「焦点在游戏 iframe 里玩过一关」→ 过关回选关层 → 真实按键
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9478, WEB = 8978;
const CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav','.mp3':'audio/mpeg','.svg':'image/svg+xml' };
const SRV=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';const f=path.join(DIR,p);fs.readFile(f,(e,b)=>{if(e){res.writeHead(404);res.end('404');return;}res.writeHead(200,{'Content-Type':M[path.extname(f).toLowerCase()]||'application/octet-stream'});res.end(b);});});
SRV.listen(WEB,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio','--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_v41g'),'--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{console.log('TIMEOUT');try{ch.kill();}catch(e){}try{SRV.close();}catch(e){}process.exit(2);},300000);
  let ws,send,ev;
  for(let i=0;i<140;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf(String(WEB))>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return'EXC:'+(((r.result.exceptionDetails.exception||{}).description)||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await sleep(300);}
  if(!ws){console.log('NO PAGE');process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await send('Runtime.enable');
  const shot=async n=>{try{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(DIR,n),Buffer.from(r.result.data,'base64'));}catch(e){}};
  const key=async()=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});await sleep(80);await send('Input.dispatchKeyEvent',{type:'keyUp',code:'Space',key:' ',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});};
  for(let i=0;i<60;i++){await sleep(400);if((await ev('typeof window.__d3OpenPick'))==='function')break;}
  await ev("String(window.__d3OpenPick(''))");
  for(let i=0;i<60;i++){await sleep(300);if((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)"))===true)break;}
  const P=`JSON.stringify((function(){
    var F=document.getElementById('d3Frame'),W=F.contentWindow,D=W.document,G=D.getElementById('gameFrame');
    var s=W.__dian3.state();
    return {order:s.order,idx:s.idx,active:s.active,
      topAct:document.activeElement?document.activeElement.tagName+'#'+(document.activeElement.id||''):'',
      d3Act:D.activeElement?D.activeElement.tagName+'#'+(D.activeElement.id||''):'',
      gAct:(G&&G.contentDocument&&G.contentDocument.activeElement)?G.contentDocument.activeElement.tagName:'?',
      pick:D.getElementById('pick').style.display, hint:D.getElementById('hint').textContent};})())`;
  const p=async()=>JSON.parse(await ev(P));

  console.log('[1] 选左卡');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('L');return 1;})()");
  for(let i=0;i<60;i++){await sleep(300);const s=await p();if(s.active)break;}
  await sleep(1200);
  console.log('[2] 把真实焦点放进游戏 iframe（真玩家必须这样才玩得动）');
  console.log('   ' + await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var G=D.getElementById('gameFrame');try{G.contentWindow.focus();}catch(e){}return 'focused';})()"));
  await sleep(400);
  console.log('   ' + JSON.stringify(await p()));
  await key(); await sleep(1200);   // 真实按键应该在游戏里生效（gate 放行/跳跃）
  console.log('   游戏内按键后: ' + JSON.stringify(await p()));

  console.log('[3] 模拟通关上报 → 回选关层');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.forceDone('pre',3200,true);return 1;})()");
  for(let i=0;i<80;i++){await sleep(250);const s=await p();if(!s.active&&s.pick!=='none')break;}
  const back=await p();
  console.log('   ' + JSON.stringify(back));
  await shot('v41g_pick.png');

  console.log('\n[4] ★真实按键（焦点状态如上，等同真玩家过关后按按钮）');
  await key(); await sleep(2200);
  const a=await p();
  console.log('   ' + JSON.stringify(a));
  const noResp = JSON.stringify(a.order)!=='["l4"]';
  console.log('   => ' + (noResp?'★完全没反应 —— 复现成功':'进九龙 OK'));

  if(noResp){
    console.log('\n[5] 再按两次确认不是偶发');
    await key(); await sleep(1500); console.log('   ' + JSON.stringify(await p()));
    await key(); await sleep(1500); console.log('   ' + JSON.stringify(await p()));
    console.log('\n[6] blur gameFrame → 再按');
    await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var G=D.getElementById('gameFrame');try{G.blur();}catch(e){}try{D.body.setAttribute('tabindex','-1');D.body.focus({preventScroll:true});}catch(e){}return 'ok';})()");
    await sleep(400);
    console.log('   ' + JSON.stringify(await p()));
    await key(); await sleep(2200);
    const b=await p();
    console.log('   ' + JSON.stringify(b));
    console.log('   => ' + (JSON.stringify(b.order)==='["l4"]' ? 'OK-JINLONG-ROOTCAUSE-FOCUS' : 'STILL-NO-REACTION'));
  }
  await shot('v41g_after.png');
  console.log('DONE');try{ch.kill();}catch(e){}try{SRV.close();}catch(e){}process.exit(0);
})();

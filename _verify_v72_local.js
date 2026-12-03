// v72 本地验收：直接读正式 index.html（不注入 CSS），确认 F6 落地 + 按键提示
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs'); const os = require('os');
const WebSocket = require('ws');
const PORT = 9621, WEB = 9021;
const CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname, OUT = path.join(os.tmpdir(), 'v72local');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
const URL = 'http://127.0.0.1:' + WEB + '/index.html?screen=1&nosw=1&kiosk=hz01';
const M = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav','.mp3':'audio/mpeg','.svg':'image/svg+xml'};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRV = http.createServer((q,r)=>{try{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';const f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}const ct=M[path.extname(f)]||'application/octet-stream',size=fs.statSync(f).size;const rg=/bytes=(\d+)-(\d*)/.exec(q.headers.range||'');if(rg){const st=Number(rg[1]),en=rg[2]?Number(rg[2]):size-1;r.writeHead(206,{'Content-Type':ct,'Accept-Ranges':'bytes','Content-Range':'bytes '+st+'-'+en+'/'+size,'Content-Length':en-st+1});fs.createReadStream(f,{start:st,end:en}).pipe(r);return;}r.writeHead(200,{'Content-Type':ct,'Accept-Ranges':'bytes','Content-Length':size});fs.createReadStream(f).pipe(r);}catch(e){r.writeHead(500);r.end();}});
SRV.listen(WEB,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
(async()=>{
  const prof=path.join(os.tmpdir(),'cdp_v72');try{fs.rmSync(prof,{recursive:true,force:true});}catch(e){}
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--window-size=1707,960','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  const timer=setTimeout(()=>{console.log('TIMEOUT');try{ch.kill();}catch(e){}SRV.close();process.exit(2);},180000);
  let ws,send,ev;
  for(let i=0;i<140;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf(String(WEB))>=0);if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});await new Promise(r=>ws.on('open',r));send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+(((r.result.exceptionDetails.exception||{}).description)||'');return r.result&&r.result.result?r.result.result.value:null;};break;}}catch(e){await sleep(300);}}
  if(!ws){console.log('NO PAGE');SRV.close();process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1707,height:960,deviceScaleFactor:1,mobile:false});
  await send('Runtime.enable');await send('Page.enable');
  const shot=async n=>{const r=await send('Page.captureScreenshot',{format:'png'});const fp=path.join(OUT,n);fs.writeFileSync(fp,Buffer.from(r.result.data,'base64'));console.log('  [shot] '+fp);};
  for(let i=0;i<60;i++){await sleep(250);if((await ev('document.readyState'))==='complete')break;}
  await sleep(1500);
  // 显示 gate，塞占位码（正式文件从云端取码，这里不影响排版）
  await ev(`(function(){var gw=document.getElementById('gateWrap'),g=document.getElementById('gate');if(gw)gw.classList.remove('hidden');if(g)g.classList.remove('hidden');var qr=document.getElementById('gateQr');if(qr)qr.innerHTML='<img src="logo/qr_mini.png" alt="qr" style="width:100%;height:100%;object-fit:contain;border-radius:10px;background:#fff;">';var hd=document.getElementById('gateHead');if(hd)hd.classList.remove('show');return 'ok';})()`);
  await sleep(800);
  const state=await ev(`(function(){
    var g=document.getElementById('gate'),s=g.querySelector('.slogan'),qr=document.getElementById('gateQr'),hint=document.getElementById('gateHint'),hd=document.getElementById('gateHead');
    var cs=getComputedStyle(s),sr=s.getBoundingClientRect(),qrR=qr.getBoundingClientRect();
    return JSON.stringify({
      order:cs.order, fontFamily:cs.fontFamily, fontWeight:cs.fontWeight, fontSize:cs.fontSize, lineHeight:cs.lineHeight, letterSpacing:cs.letterSpacing,
      sloganTop:Math.round(sr.top), qrTop:Math.round(qrR.top), sloganBelowQr:sr.top>=qrR.bottom,
      hintDisplay:getComputedStyle(hint).display, headText:hd.textContent.trim(), headDisplay:getComputedStyle(hd).display,
      beforeShadow:getComputedStyle(s,'::before').textShadow.slice(0,120)
    });})()`);
  console.log('  STATE '+state);
  await shot('H_idle.png');
  // 按键态
  await ev(`(function(){var hd=document.getElementById('gateHead');if(hd){hd.classList.remove('show');void hd.offsetWidth;hd.classList.add('show');}return 'ok';})()`);
  await sleep(400);
  await shot('I_keypress.png');
  clearTimeout(timer);try{ws.close();}catch(e){}try{ch.kill();}catch(e){}SRV.close();process.exit(0);
})().catch(e=>{console.error('FATAL',e);try{SRV.close();}catch(x){}process.exit(1);});

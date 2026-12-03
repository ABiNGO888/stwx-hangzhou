// 预览：白描边噪点修复方案对比（不注入正式文件）
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs'); const os = require('os');
const WebSocket = require('ws');
const PORT = 9661, WEB = 9061;
const CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname, OUT = path.join(os.tmpdir(), 'edgefix3');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
const URL = 'http://127.0.0.1:'+WEB+'/index.html?screen=1&nosw=1&kiosk=hz01';
const M = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav','.mp3':'audio/mpeg','.svg':'image/svg+xml'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SRV=http.createServer((q,r)=>{try{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';const f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}const ct=M[path.extname(f)]||'application/octet-stream',size=fs.statSync(f).size;const rg=/bytes=(\d+)-(\d*)/.exec(q.headers.range||'');if(rg){const st=Number(rg[1]),en=rg[2]?Number(rg[2]):size-1;r.writeHead(206,{'Content-Type':ct,'Accept-Ranges':'bytes','Content-Range':'bytes '+st+'-'+en+'/'+size,'Content-Length':en-st+1});fs.createReadStream(f,{start:st,end:en}).pipe(r);return;}r.writeHead(200,{'Content-Type':ct,'Accept-Ranges':'bytes','Content-Length':size});fs.createReadStream(f).pipe(r);}catch(e){r.writeHead(500);r.end();}});
SRV.listen(WEB,'127.0.0.1');
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});

// text-shadow 生成器：nDir 方向，纯白框；可选深绿外框
function shadow(px,color,dirs){
  const arr=[];
  for(let dx=-px;dx<=px;dx+=px) for(let dy=-px;dy<=px;dy+=px){
    if(!dx&&!dy)continue;
    // dirs=8 取米字8向；dirs=16 再补 (1,2)(2,1) 半步长
    if(dirs===8 && Math.abs(dx)===px && Math.abs(dy)===px) arr.push(dx+'px '+dy+'px 0 '+color);
    else if(dirs===8 && (dx===0||dy===0)) arr.push(dx+'px '+dy+'px 0 '+color);
    else if(dirs===16) arr.push(dx+'px '+dy+'px 0 '+color);
  }
  return arr.join(',');
}
const sh8w=shadow(3,'#fff',8), sh8d=shadow(3,'#0d2a16',8);
const SCHEMES=[
 {key:'P0_current',name:'当前：8向 text-shadow 硬描边'},
 {key:'P1_stroke',name:'方案1：-webkit-text-stroke 矢量描边 2px（去白 text-shadow，保留深绿外框）'},
 {key:'P2_strokeonly',name:'方案2：-webkit-text-stroke 矢量描边 2px（不留深绿外框，最干净）'},
 {key:'P3_stroke_bold',name:'方案3：矢量描边 2px + 字重 600'},
 {key:'P4_shadow16',name:'方案4：16向 text-shadow（仍硬边，仅更密）'},
 {key:'P5_stroke_ds',name:'方案5：矢量描边2px + 柔和投影（无硬外框）'},
 {key:'P6_stroke_bold25',name:'方案6：矢量描边2.5px + 字重600'},
 {key:'P7_stroke_edge',name:'方案7：矢量描边2px + 右下深色硬边贴纸投影'},
];
function schemeCss(s){
  const base=`
    #gate .slogan{-webkit-font-smoothing:antialiased !important;}
    #lbWrap,#lbConfetti,#gate .fallback,#jieqiFrame{display:none !important;}
  `;
  if(s.key==='P0_current')return base;
  if(s.key==='P4_shadow16')return base+`
    #gate .slogan .ln::before{text-shadow:${shadow(3,'#fff',16)},${sh8d} !important;}
  `;
  if(s.key==='P5_stroke_ds')return base+`
    #gate .slogan .ln::before{text-shadow:0 2px 3px rgba(0,0,0,.85),0 0 6px rgba(0,0,0,.5) !important;-webkit-text-stroke:2px #fff !important;paint-order:stroke fill !important;color:#fff !important;}
  `;
  if(s.key==='P6_stroke_bold25')return base+`
    #gate .slogan{font-weight:600 !important;}
    #gate .slogan .ln::before{text-shadow:0 2px 3px rgba(0,0,0,.85) !important;-webkit-text-stroke:2.5px #fff !important;paint-order:stroke fill !important;color:#fff !important;}
  `;
  if(s.key==='P7_stroke_edge')return base+`
    #gate .slogan .ln::before{text-shadow:2px 2px 0 #0d2a16,3px 3px 0 #0d2a16 !important;-webkit-text-stroke:2px #fff !important;paint-order:stroke fill !important;color:#fff !important;}
  `;
  // 矢量描边方案：把 ::before 的白 text-shadow 去掉，改用 -webkit-text-stroke
  if(s.key==='P1_stroke')return base+`
    #gate .slogan .ln::before{text-shadow:${sh8d} !important;-webkit-text-stroke:2px #fff !important;paint-order:stroke fill !important;}
  `;
  if(s.key==='P2_strokeonly')return base+`
    #gate .slogan .ln::before{text-shadow:none !important;-webkit-text-stroke:2px #fff !important;paint-order:stroke fill !important;color:#fff !important;}
  `;
  if(s.key==='P3_stroke_bold')return base+`
    #gate .slogan{font-weight:600 !important;}
    #gate .slogan .ln::before{text-shadow:${sh8d} !important;-webkit-text-stroke:2px #fff !important;paint-order:stroke fill !important;}
  `;
  return base;
}
(async()=>{
  const prof=path.join(os.tmpdir(),'cdp_edgefix3');try{fs.rmSync(prof,{recursive:true,force:true});}catch(e){}
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--window-size=1707,960','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  const timer=setTimeout(()=>{console.log('TIMEOUT');try{ch.kill();}catch(e){}SRV.close();process.exit(2);},240000);
  let ws,send,ev;
  for(let i=0;i<140;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf(String(WEB))>=0);if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});await new Promise(r=>ws.on('open',r));send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+(((r.result.exceptionDetails.exception||{}).description)||'');return r.result&&r.result.result?r.result.result.value:null;};break;}}catch(e){await sleep(300);}}
  if(!ws){console.log('NO PAGE');SRV.close();process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1707,height:960,deviceScaleFactor:1,mobile:false});
  await send('Runtime.enable');await send('Page.enable');
  const shot=async(n,clip)=>{const pa={format:'png'};if(clip)pa.clip=clip;const r=await send('Page.captureScreenshot',pa);const fp=path.join(OUT,n);fs.writeFileSync(fp,Buffer.from(r.result.data,'base64'));console.log('  [shot] '+fp);};
  const addStyle=async(css,id)=>ev(`(function(){var o=document.getElementById('${id}');if(o)o.remove();var s=document.createElement('style');s.id='${id}';s.textContent=${JSON.stringify(css)};document.head.appendChild(s);return 'ok';})()`);
  for(let i=0;i<60;i++){await sleep(250);if((await ev('document.readyState'))==='complete')break;}
  await sleep(1500);
  await ev(`(function(){var gw=document.getElementById('gateWrap'),g=document.getElementById('gate');if(gw)gw.classList.remove('hidden');if(g)g.classList.remove('hidden');var qr=document.getElementById('gateQr');if(qr)qr.innerHTML='<img src="logo/qr_mini.png" alt="qr" style="width:100%;height:100%;object-fit:contain;border-radius:10px;background:#fff;">';var hd=document.getElementById('gateHead');if(hd)hd.classList.remove('show');return 'ok';})()`);
  await sleep(800);
  for(const s of SCHEMES){
    await addStyle(schemeCss(s),'edgefix3');await sleep(500);
    await shot(s.key+'_full.png');
    await shot(s.key+'_zoom.png',{x:440,y:520,width:280,height:80,scale:4});
    console.log('  scheme '+s.name);
  }
  clearTimeout(timer);try{ws.close();}catch(e){}try{ch.kill();}catch(e){}SRV.close();process.exit(0);
})().catch(e=>{console.error('FATAL',e);try{SRV.close();}catch(x){}process.exit(1);});

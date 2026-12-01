// v11 视觉截图：选关页树桩锚点 + 口中伸舌（横屏/竖屏）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9399;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.json':'application/json','.woff2':'font/woff2','.wav':'audio/wav'};
const SRV=http.createServer((req,res)=>{try{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(DIR,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end('404');return;}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes'});fs.createReadStream(f).pipe(res);}catch(e){res.writeHead(500);res.end(String(e));}});
SRV.listen(8903,'127.0.0.1');
const gj = p => new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
(async()=>{
  const shots=[{name:'v11_pick_landscape',w:1920,h:1080},{name:'v11_pick_portrait',w:480,h:900}];
  for(const s of shots){
    const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio',
      '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_shotv11_'+s.name),
      '--window-size='+s.w+','+s.h,'--hide-scrollbars','http://127.0.0.1:8903/dian3.html?nosw=1'],{stdio:'ignore'});
    let ws,send,ev;
    for(let i=0;i<120;i++){
      try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('8903')>=0);
        if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
          ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
          await new Promise(r=>ws.on('open',r));
          send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
          ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});return r.result&&r.result.result?r.result.result.value:null;};
          break;}}
      catch(e){}
      await new Promise(r=>setTimeout(r,300));
    }
    if(!ws){console.log('NO PAGE for',s.name);ch.kill();continue;}
    await new Promise(r=>setTimeout(r,3500));
    // 把阿蜥摆到中线稍偏左，舌头竖直向上最清楚
    await ev(`(function(){var w=window.__dian3;if(w)w.setAngle(-6);return 1;})()`);
    await new Promise(r=>setTimeout(r,300));
    const info=await ev(`(function(){var a=document.getElementById('anchor'),r=document.getElementById('rope'),h=document.getElementById('swingHero');return JSON.stringify({anchor:getComputedStyle(a).borderRadius+' '+getComputedStyle(a).width,ropeW:getComputedStyle(r).width+' h='+getComputedStyle(r).height,heroTop:getComputedStyle(h).top});})()`);
    console.log(s.name,info);
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    const out=path.join(DIR,s.name+'.png');
    fs.writeFileSync(out,Buffer.from(shot.result.data,'base64'));
    console.log('  wrote',out);
    ch.kill();
    await new Promise(r=>setTimeout(r,500));
  }
  try{SRV.close();}catch(e){}
  process.exit(0);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

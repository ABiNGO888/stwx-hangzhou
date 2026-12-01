// 线上诊断：直接打开线上链接，dump 游戏 iframe 画布真实尺寸，定位竖屏黑边根因
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9433;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
const gj=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});
(async()=>{
  const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox',
    '--remote-debugging-port='+PORT,'--user-data-dir='+path.join(DIR,'cdp_diag'),
    '--window-size=1920,1080','--autoplay-policy=no-user-gesture-required',URL],{stdio:'ignore'});
  setTimeout(()=>{ch.kill();process.exit(2);},120000);
  let ws,send,ev;
  for(let i=0;i<120;i++){try{const t=await gj('/json');const pg=t.find(x=>x.type==='page'&&x.url.indexOf('hangzhou-dian3')>=0);
    if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);let id=0;const pd=new Map();
      ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}});
      await new Promise(r=>ws.on('open',r));
      send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));});
      ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+((r.result.exceptionDetails.exception||{}).description||'');return r.result&&r.result.result?r.result.result.value:null;};
      break;}}catch(e){}await new Promise(r=>setTimeout(r,400));}
  if(!ws){console.log('NO PAGE');ch.kill();process.exit(1);}
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,12000));
  console.log('title:',await ev(`document.title`));
  // SW 状态
  const sw=await ev(`(async function(){var rs=await navigator.serviceWorker.getRegistrations();var c=navigator.serviceWorker.controller;return JSON.stringify({regs:rs.length,controlled:!!c,script:c&&c.scriptURL});})()`);
  console.log('SW:',sw);
  // 打开选关层
  const open=await ev(`(function(){if(typeof window.__d3OpenPick!=='function')return 'NO_API';window.__kioskSessionAuthorized=true;window.__kioskSessionId='diag_sid';window.__kioskAfterQrClosed(0);return 1;})()`);
  console.log('openPick:',open);
  await new Promise(r=>setTimeout(r,5000));
  console.log('layerOpen:',await ev(`window.__d3LayerOpen&&window.__d3LayerOpen()`));
  // 点左卡
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r=>setTimeout(r,4000));
  // 再按一次真正进游戏
  await ev(`window.__d3Press&&window.__d3Press()`);
  await new Promise(r=>setTimeout(r,4000));
  // dump 游戏 iframe 关键数据
  const D=await ev(`(function(){
    var F=document.getElementById('d3Frame').contentWindow;
    var gf=F.document.getElementById('gameFrame');
    if(!gf)return JSON.stringify({err:'no gameFrame'});
    var G=gf.contentWindow;
    var c=G.document.getElementById('gameCanvas');
    var r=gf.getBoundingClientRect();
    var cs=c?G.getComputedStyle(c):null;
    var st=G.document.getElementById('bgSideStatic');
    return JSON.stringify({
      topVW:innerWidth,topVH:innerHeight,
      gfW:Math.round(r.width),gfH:Math.round(r.height),
      gfTransform:getComputedStyle(gf).transform,
      gfSrc:gf.getAttribute('src'),
      gameVW:G.innerWidth,gameVH:G.innerHeight,
      canvasW:c&&c.width,canvasH:c&&c.height,
      canvasCSSW:cs&&cs.width,canvasCSSH:cs&&cs.height,
      sidesDisplay:st?G.getComputedStyle(st).display:'NO',
      hasHero:G.document.querySelector('canvas')?'canvas':'none',
      fitMode:G.__kioskFitMode,
      state:(function(){try{return G.__kioskGameState()}catch(e){return 'na'}})()
    });
  })()`);
  console.log('DUMP:',D);
  await send('Page.captureScreenshot',{format:'png'}).then(r=>{
    const fs=require('fs');fs.writeFileSync(path.join(DIR,'_diag_live.png'),Buffer.from(r.result.data,'base64'));
    console.log('screenshot saved');
  });
  ch.kill();process.exit(0);
})().catch(e=>{console.log('FATAL',e);process.exit(1);});

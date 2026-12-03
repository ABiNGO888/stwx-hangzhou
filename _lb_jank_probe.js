/* 榜单卡顿只读诊断探针 v3 —— 用 CDP DOMDebugger.getEventListeners 直接读 #lbList 的
   transitionend 监听器真实数量（不依赖页面注入/rAF，headless 下可靠）。
   对比两种场景：A 正常滚完(应归零) / B 滚动中途被 hide(验证 cancelRoll 是否残留)。
   纯只读：本地托管基线 index.html，不连线上、不改发版代码、不部署、不写云端。
   用法：node _lb_jank_probe.js             */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/hangzhou_web_deploy_20261101';
const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_lb_jank_probe_tmp';
const PORT = 8123, CDP = 9447;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'chrome_' + Date.now());
const URL = `http://127.0.0.1:${PORT}/?kiosk=a1check`;
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.mp4':'video/mp4', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png',
  '.webp':'image/webp', '.gif':'image/gif', '.mp3':'audio/mpeg', '.wav':'audio/wav', '.m4a':'audio/mp4', '.aac':'audio/aac', '.svg':'image/svg+xml' };
const server = http.createServer((req,res)=>{
  let rel; try{rel=decodeURIComponent(req.url.split('?')[0]);}catch(e){rel=req.url.split('?')[0];}
  if(rel==='/')rel='/index.html';
  const fp=path.join(ROOT,rel.replace(/^\/+/,''));
  if(!fp.startsWith(path.resolve(ROOT))||!fs.existsSync(fp)||!fs.statSync(fp).isFile()){res.writeHead(404);res.end('404');return;}
  const size=fs.statSync(fp).size, type=MIME[path.extname(fp).toLowerCase()]||'application/octet-stream', range=req.headers.range;
  if(range&&/bytes=/.test(range)){const m=/bytes=(\d*)-(\d*)/.exec(range),s=m[1]?parseInt(m[1],10):0,e=m[2]?parseInt(m[2],10):size-1;
    if(s>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return;}
    res.writeHead(206,{'Content-Type':type,'Accept-Ranges':'bytes','Content-Range':`bytes ${s}-${e}/${size}`,'Content-Length':e-s+1});
    fs.createReadStream(fp,{start:s,end:e}).pipe(res);
  }else{res.writeHead(200,{'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':size,'Cache-Control':'no-store'});fs.createReadStream(fp).pipe(res);}
});
let ws=null,msgId=1,sessionId=null; const pending=new Map();
function send(method,params={},sess=sessionId){const id=msgId++,p={id,method,params};if(sess)p.sessionId=sess;
  return new Promise((resolve,reject)=>{pending.set(id,resolve);ws.send(JSON.stringify(p));
    setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(new Error('timeout:'+method));}},15000);});}
function onMessage(d){let m;try{m=JSON.parse(typeof d==='string'?d:String(d));}catch(e){return;}
  if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}}
function ev(expr,t=12000){return send('Runtime.evaluate',{expression:`(function(){try{return JSON.stringify(${expr});}catch(e){return JSON.stringify({err:String(e).slice(0,200)});}})()`,returnByValue:true})
  .then(r=>{try{return JSON.parse(r.result.result.value);}catch(e){return {err:'parse',raw:r};}});}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function teCount(){
  const r=await send('Runtime.evaluate',{expression:'document.getElementById("lbList")',returnByValue:false});
  const objectId=r.result.result && r.result.result.objectId;
  if(!objectId) return -1;
  const l=await send('DOMDebugger.getEventListeners',{objectId});
  return (l.result.listeners||[]).filter(x=>x.type==='transitionend').length;
}

(async function(){
  fs.mkdirSync(OUTDIR,{recursive:true});
  await new Promise(r=>server.listen(PORT,'127.0.0.1',r));
  const chrome=spawn(CHROME,['--headless=new','--no-proxy-server','--no-first-run','--no-default-browser-check',
    `--remote-debugging-port=${CDP}`,`--user-data-dir=${PROFILE}`,'about:blank'],{stdio:'ignore'});
  try{
    let target=null;
    for(let i=0;i<40;i++){await sleep(250);try{const r=await fetch(`http://127.0.0.1:${CDP}/json/list`);const a=await r.json();target=a.find(t=>t.type==='page');if(target)break;}catch(e){}}
    if(!target)throw new Error('no CDP page');
    ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.on('open',r));ws.on('message',onMessage);
    await send('Page.enable');await send('Runtime.enable');await send('DOM.enable');
    await send('Page.navigate',{url:URL});
    let ready=false,lastDiag=null;
    for(let i=0;i<90;i++){await sleep(300);const r=await ev("({url:location.href,s:typeof window.__kioskShowLeaderboard,h:typeof window.__kioskHideLeaderboard,dom:document.querySelectorAll('*').length,lbWrap:!!document.getElementById('lbWrap'),lbList:!!document.getElementById('lbList')})");
      lastDiag=r;
      if(r&&r.s==='function'&&r.h==='function'&&r.lbList){ready=true;break;}}
    if(!ready){console.error('[diag] last state:',JSON.stringify(lastDiag));throw new Error('page not ready');}
    console.log('[probe] page ready. baseline te listeners =',await teCount(),'\n');
    await ev(`window.__top=(function(){var a=[];for(var i=1;i<=500;i++)a.push({rank:i,name:'P'+i,avatarUrl:'',total:6000-i*10,profileSource:'wechat'});return a;})(),'ok'`);

    // 场景 B：滚动中途 hide（cancelRoll 路径）—— 连做 6 轮，看监听是否 +1/轮
    const showEval = await ev(`(window.__kioskShowLeaderboard({top:window.__top,rank:5,total:5950,name:'P5',avatarUrl:'',best:5950}),'go')`);
    await sleep(700);
    const postShow = await ev(`({hidden:document.getElementById('lbWrap').hidden, rows:document.getElementById('lbList').children.length, transition:document.getElementById('lbList').style.transition})`);
    console.log('[diag] showEval=',JSON.stringify(showEval),' postShow=',JSON.stringify(postShow));
    await ev(`(window.__kioskHideLeaderboard(),'hid')`); await sleep(300);

    console.log('\n场景 B：show → 等 0.6s(roll进行中) → hide（打断）');
    for(let n=1;n<=6;n++){
      await ev(`(window.__kioskShowLeaderboard({top:window.__top,rank:5,total:5950,name:'P5',avatarUrl:'',best:5950}),'go')`);
      await sleep(600);
      const mid=await teCount();
      const midState=await ev(`({transition:document.getElementById('lbList').style.transition, hidden:document.getElementById('lbWrap').hidden})`);
      await ev(`(window.__kioskHideLeaderboard(),'hid')`);
      await sleep(250);
      const after=await teCount();
      console.log(`  B${n} | roll中 te=${mid} | hide后 te=${after} | ${JSON.stringify(midState)}`);
    }
    // 场景 A：正常滚完（finish 应 removeEventListener）
    console.log('\n场景 A：show → 等 3.4s(完整滚完) → hide');
    for(let n=1;n<=2;n++){
      await ev(`(window.__kioskShowLeaderboard({top:window.__top,rank:5,total:5950,name:'P5',avatarUrl:'',best:5950}),'go')`);
      await sleep(3400);
      const done=await teCount();
      await ev(`(window.__kioskHideLeaderboard(),'hid')`);
      await sleep(250);
      const after=await teCount();
      console.log(`  A${n} | 滚完 te=${done} | hide后 te=${after}`);
    }
    console.log('\n=== LB JANK PROBE v3 DONE ===');
  }catch(e){console.error('[probe] ERROR',e&&e.stack||e);process.exitCode=2;}
  finally{try{if(ws)ws.close();}catch(e){} try{server.close();}catch(e){} try{chrome.kill('SIGKILL');}catch(e){}}
})();

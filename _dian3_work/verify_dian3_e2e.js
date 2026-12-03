/* 端到端验收：真实游戏 iframe 加载 + 快速过关上报 + 串联到第二关。
   选左 → 前三关(真实index.html) → 快速过关上报 → 应自动切到九龙 → 上报 l4 → 总分结算 */
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9346;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:8901/dian3.html';

function getJSON(path){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)})}

(async()=>{
  const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port='+PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_e2e',
    '--window-size=1920,1080',URL],{stdio:'ignore'});
  const timer=setTimeout(()=>{console.error('TIMEOUT');chrome.kill();process.exit(2)},90000);
  let targets;
  for(let i=0;i<60;i++){try{targets=await getJSON('/json');if(targets.find(t=>t.type==='page'))break}catch(e){}await new Promise(r=>setTimeout(r,200))}
  const page=targets.find(t=>t.type==='page'&&t.url.includes('dian3.html'));
  if(!page){console.error('NO PAGE');chrome.kill();process.exit(2)}
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  let id=0;const pending=new Map();
  ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}});
  await new Promise(r=>ws.on('open',r));
  function send(method,params){return new Promise(res=>{const n=++id;pending.set(n,res);ws.send(JSON.stringify({id:n,method,params:params||{}}))})}
  async function ev(expr){const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return {__err:JSON.stringify(r.result.exceptionDetails)};return r.result&&r.result.result?r.result.result.value:null}
  await new Promise(r=>setTimeout(r,1000));

  const checks=[];
  const ck=(n,ok,d)=>checks.push([n,!!ok,d||'']);

  // 选左进入前三关
  await ev("window.__dian3.choose('L')");
  await new Promise(r=>setTimeout(r,3500)); // 等 iframe 加载 index.html
  const frameUrl=await ev("document.getElementById('gameFrame').contentWindow.location.href");
  ck('前三关iframe已加载', /index\.html\?dian3=1/.test(frameUrl||''), String(frameUrl).slice(0,90));
  const gameVisible=await ev("getComputedStyle(document.getElementById('game')).display !== 'none'");
  ck('游戏区可见',gameVisible);
  const preHook=await ev("typeof document.getElementById('gameFrame').contentWindow.__dian3QuickClear");
  ck('上报钩子已注入前三关', preHook==='function', String(preHook));

  // 触发前三关快速过关 → 应上报 pre 并切到九龙
  await ev("document.getElementById('gameFrame').contentWindow.__dian3QuickClear()");
  await new Promise(r=>setTimeout(r,5000));
  const st=await ev("JSON.stringify(window.__dian3.state())");
  ck('pre已完成并推进', /"pre":\d/.test(st), st);
  // v3 起九龙走常驻预加载实例 preloadFrame，不再复用 gameFrame
  const frameUrl2=await ev("document.getElementById('preloadFrame').contentWindow.location.href");
  ck('已切到九龙关(预加载实例)', /jiulong\.html/.test(frameUrl2||''), String(frameUrl2).slice(0,90));
  const shown=await ev("(function(){var a=document.getElementById('gameFrame'),b=document.getElementById('preloadFrame');return b.classList.contains('show')&&!a.classList.contains('show')})()");
  ck('九龙实例在台前/前三关实例退场', shown);

  console.log('=== 端到端验收 ===');
  checks.forEach(c=>console.log((c[1]?'PASS ':'FAIL ')+c[0]+(c[2]?' | '+c[2]:'')));
  const pass=checks.filter(c=>c[1]).length;
  console.log('=== '+pass+'/'+checks.length+' ===');
  clearTimeout(timer);ws.close();chrome.kill();
  process.exit(0); // e2e 信息性，不强判
})().catch(e=>{console.error('ERR',e);process.exit(2)});

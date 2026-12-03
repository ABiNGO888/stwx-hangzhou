/* 线上 v2 验收：确认尺寸(卡1/2/锚点阿蜥2x) + 共用榜单(真实云端数据)已上线。*/
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9349;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
function getJSON(path){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)})}
(async()=>{
  const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port='+PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_livev2',
    '--window-size=1920,1080',URL],{stdio:'ignore'});
  const timer=setTimeout(()=>{console.error('TIMEOUT');chrome.kill();process.exit(2)},70000);
  let targets;
  for(let i=0;i<80;i++){try{targets=await getJSON('/json');if(targets.find(t=>t.type==='page'&&t.url.includes('hangzhou-dian3')))break}catch(e){}await new Promise(r=>setTimeout(r,300))}
  const page=targets.find(t=>t.type==='page'&&t.url.includes('hangzhou-dian3'));
  if(!page){console.error('NO PAGE');chrome.kill();process.exit(2)}
  const ws=new WebSocket(page.webSocketDebuggerUrl);let id=0;const pending=new Map();
  ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}});
  await new Promise(r=>ws.on('open',r));
  function send(method,params){return new Promise(res=>{const n=++id;pending.set(n,res);ws.send(JSON.stringify({id:n,method,params:params||{}}))})}
  async function ev(expr){const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return {__err:JSON.stringify(r.result.exceptionDetails)};return r.result&&r.result.result?r.result.result.value:null}
  await new Promise(r=>setTimeout(r,4000));
  const checks=[];const ck=(n,ok,d)=>checks.push([n,!!ok,d||'']);
  const vh=await ev('window.innerHeight');
  const cardMax=await ev("parseFloat(getComputedStyle(document.getElementById('cardL')).maxWidth)");
  ck('线上卡max-width=310(1/2)',Math.abs(cardMax-310)<2,'cardMax='+cardMax);
  const cardsH=await ev("parseFloat(getComputedStyle(document.getElementById('cards')).maxHeight)");
  ck('线上卡区max-height=32vh(1/2)',Math.abs(cardsH-0.32*vh)<6,'cardsH='+cardsH+' vh='+vh);
  const anchorW=await ev("parseFloat(getComputedStyle(document.getElementById('anchor')).width)");
  const anchorExp=Math.max(68,Math.min(132,0.10*vh));
  ck('线上锚点=10vh(2x)',Math.abs(anchorW-anchorExp)<6,'anchorW='+anchorW);
  const heroW=await ev("parseFloat(getComputedStyle(document.getElementById('swingHero')).width)");
  const heroExp=Math.max(144,Math.min(280,0.22*vh));
  ck('线上阿蜥=22vh(2x)',Math.abs(heroW-heroExp)<6,'heroW='+heroW);
  ck('线上共用榜DOM存在',await ev("!!document.getElementById('lbWrap')"));
  ck('线上脚本dian3.js?v=3已生效',await ev("(function(){var s=document.querySelector('script[src*=dian3.js]');return !!s&&s.src.indexOf('v=3')>=0})()"));
  // 触发只读结算，拉真实云端榜
  await ev("window.__dian3.choose('L')");
  await new Promise(r=>setTimeout(r,2500));
  const repHook=await ev("(function(){try{var w=document.getElementById('gameFrame').contentWindow;var s=w.document.querySelector('script[src*=dian3-report]');return !!s&&s.src.indexOf('cbe028c3f1')>=0}catch(e){return false}})()");
  ck('线上iframe已加载新版上报钩子(v2 md5)',repHook);
  await ev("window.__dian3.forceDone('pre',888,true);window.__dian3.forceDone('l4',999,true)");
  await new Promise(r=>setTimeout(r,3000));
  const rows=await ev("document.querySelectorAll('#lbList .lbRow').length");
  ck('线上共用云端榜真实数据>5行',rows>5,'rows='+rows);
  console.log('=== 线上 v2 验收 ===');
  checks.forEach(c=>console.log((c[1]?'PASS ':'FAIL ')+c[0]+(c[2]?' | '+c[2]:'')));
  const pass=checks.filter(c=>c[1]).length;
  console.log('=== '+pass+'/'+checks.length+' ===');
  clearTimeout(timer);ws.close();chrome.kill();
  process.exit(pass===checks.length?0:1);
})().catch(e=>{console.error('ERR',e);process.exit(2)});

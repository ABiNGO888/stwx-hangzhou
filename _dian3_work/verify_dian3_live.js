/* 线上端到端验收：打开 3.0 独立链接，确认 JS 重定向到 dian3.html 选择页正常运行。*/
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9347;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';

function getJSON(path){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)})}
(async()=>{
  const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port='+PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_live',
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
  const href=await ev("location.href");
  ck('已重定向到dian3.html', /dian3\.html/.test(href||''), String(href).slice(0,100));
  const title=await ev("document.getElementById('title')?document.getElementById('title').textContent:''");
  ck('选择页标题正确', /请选择你要进入的关卡/.test(title||''), String(title));
  ck('左卡10帧', await ev("document.querySelectorAll('#frameL img').length")===10);
  ck('右卡10帧', await ev("document.querySelectorAll('#frameR img').length")===10);
  const imgsOK=await ev("(function(){var a=document.querySelectorAll('#frameR img');return a.length>0&&a[0].naturalWidth>0})()");
  ck('右卡帧图片真实加载',imgsOK);
  const heroOK=await ev("(function(){var i=document.getElementById('swingHero');return i&&i.naturalWidth>0})()");
  ck('摆动阿蜥真实加载',heroOK);
  const active=await ev("document.querySelectorAll('.card.active').length");
  ck('有且仅有一卡亮红',active===1,'active='+active);
  ck('控制器已就绪', await ev("typeof window.__dian3")==='object');

  // 截图
  await send('Page.captureScreenshot',{format:'png'}).then(r=>{
    if(r.result&&r.result.data)require('fs').writeFileSync('C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\live_check.png',Buffer.from(r.result.data,'base64'));
  });

  console.log('=== 线上端到端验收 ===');
  checks.forEach(c=>console.log((c[1]?'PASS ':'FAIL ')+c[0]+(c[2]?' | '+c[2]:'')));
  const pass=checks.filter(c=>c[1]).length;
  console.log('=== '+pass+'/'+checks.length+' ===');
  clearTimeout(timer);ws.close();chrome.kill();
  process.exit(pass===checks.length?0:1);
})().catch(e=>{console.error('ERR',e);process.exit(2)});

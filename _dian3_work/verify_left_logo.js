/* v4 左卡 Logo 封面验收 + 截图。 */
const http=require('http'),{spawn}=require('child_process'),WebSocket=require('ws'),fs=require('fs');
const PORT=9354,CHROME='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
function gj(p){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)})}
(async()=>{const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port='+PORT,'--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_logo','--window-size=1920,1080','http://127.0.0.1:8901/dian3.html'],{stdio:'ignore'});
const timer=setTimeout(()=>{ch.kill();process.exit(2)},60000);
for(let i=0;i<60;i++){try{const t=await gj('/json');const p=t.find(x=>x.type==='page'&&x.url.includes('dian3.html'));if(p){
const ws=new WebSocket(p.webSocketDebuggerUrl);let id=0;const pd=new Map();ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id)}});await new Promise(r=>ws.on('open',r));
const send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}))});
const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.result&&r.result.result?r.result.result.value:null};
await new Promise(r=>setTimeout(r,1500));
const checks=[],ck=(n,ok,d)=>checks.push([n,!!ok,d||'']);
const src=await ev("document.querySelector('#frameL img').src");
ck('左卡使用Logo封面',/dian3_assets\/left\/logo\.jpg/.test(src||''),String(src).slice(-45));
const loaded=await ev("(function(){var i=document.querySelector('#frameL img');return i.complete&&i.naturalWidth>0})()");
ck('Logo封面已加载',loaded);
const cnt=await ev("document.querySelectorAll('#frameL img').length");
ck('左卡只显示1张静态封面(不再10帧轮播)',cnt===1,'count='+cnt);
const rightCnt=await ev("document.querySelectorAll('#frameR img').length");
ck('右卡10帧轮播保留',rightCnt===10,'count='+rightCnt);
const fit=await ev("getComputedStyle(document.querySelector('#frameL img')).objectFit");
ck('封面完整显示(contain)',fit==='contain','fit='+fit);
const shot=await send('Page.captureScreenshot',{format:'png'});
fs.writeFileSync(__dirname+'\\v4_left_logo.png',Buffer.from(shot.result.data,'base64'));
console.log('=== v4 左卡封面验收 ===');checks.forEach(c=>console.log((c[1]?'PASS ':'FAIL ')+c[0]+(c[2]?' | '+c[2]:'')));
console.log('=== '+checks.filter(c=>c[1]).length+'/'+checks.length+' ===');
clearTimeout(timer);ws.close();ch.kill();process.exit(0)}}catch(e){}await new Promise(r=>setTimeout(r,250))}ch.kill();process.exit(1)})().catch(e=>{console.error(e);process.exit(2)});

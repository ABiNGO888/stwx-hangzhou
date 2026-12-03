const {spawn}=require('child_process'),http=require('http'),WebSocket=require('ws'),fs=require('fs');
const PORT=9361,CHROME='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
function gj(p){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)})}
(async()=>{const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port='+PORT,'--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_shot_slogan','--window-size=1600,900','http://127.0.0.1:8901/index.html'],{stdio:'ignore'});
const timer=setTimeout(()=>{ch.kill();process.exit(2)},60000);
for(let i=0;i<60;i++){try{const t=await gj('/json');const p=t.find(x=>x.type==='page'&&x.url.includes('8901'));if(p){
const ws=new WebSocket(p.webSocketDebuggerUrl);let id=0;const pd=new Map();ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id)}});await new Promise(r=>ws.on('open',r));
const send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}))});
const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});return r.result&&r.result.result?r.result.result.value:null};
await new Promise(r=>setTimeout(r,3000));
// 触发出码浮层
await ev("(function(){try{window.__kioskShowQr&&window.__kioskShowQr()}catch(e){}})()");
await new Promise(r=>setTimeout(r,2500));
const info=await ev(`(function(){
  var s=document.querySelector('#gate .slogan');
  if(!s) return JSON.stringify({err:'no slogan'});
  var cs=getComputedStyle(s), fill=s.querySelector('.fill'), fs=getComputedStyle(fill);
  return JSON.stringify({
    text:s.innerText.replace(/\\n/g,' | '),
    font:cs.fontFamily,
    fontSize:cs.fontSize,
    gradient:fs.backgroundImage,
    fillColor:fs.color,
    strokeShadow:getComputedStyle(s.querySelector('.ln'),'::before').textShadow.slice(0,80),
    fontLoaded:document.fonts.check('40px ZcoolQingKe QR'),
    visible:(function(){var r=s.getBoundingClientRect();return r.width+'x'+r.height+' top='+Math.round(r.top)})(),
    gateWrapClass:document.getElementById('gateWrap').className
  });
})()`);
console.log('SLOGAN_INFO='+info);
let s=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(__dirname+'\\v6_slogan_qr.png',Buffer.from(s.result.data,'base64'));
console.log('shot saved');
clearTimeout(timer);ws.close();ch.kill();process.exit(0)}}catch(e){}await new Promise(r=>setTimeout(r,250))}ch.kill();console.log('TIMEOUT');process.exit(1)})().catch(e=>{console.error(e);process.exit(2)});

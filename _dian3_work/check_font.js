const {spawn}=require('child_process'),http=require('http'),WebSocket=require('ws');
const PORT=9362,CHROME='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
function gj(p){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)})}
(async()=>{const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port='+PORT,'--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_font2','--window-size=1600,900','http://127.0.0.1:8901/index.html'],{stdio:'ignore'});
const timer=setTimeout(()=>{ch.kill();process.exit(2)},45000);
for(let i=0;i<50;i++){try{const t=await gj('/json');const p=t.find(x=>x.type==='page'&&x.url.includes('8901'));if(p){
const ws=new WebSocket(p.webSocketDebuggerUrl);let id=0;const pd=new Map();ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id)}});await new Promise(r=>ws.on('open',r));
const send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}))});
const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});return r.result&&r.result.result?r.result.result.value:null};
await new Promise(r=>setTimeout(r,2500));
await ev("document.fonts.ready");
const out=await ev(`(function(){
  var c=document.createElement('canvas').getContext('2d');
  function w(f){c.font='40px '+f;return c.measureText('微信爆款以小游戏').width}
  var a=w('ZcoolQingKe QR'), b=w('monospace'), d=w('sans-serif');
  var faces=[];document.fonts.forEach(function(f){faces.push(f.family+':'+f.status)});
  return JSON.stringify({zcool:a,mono:b,sans:d,differs:Math.abs(a-b)>3||Math.abs(a-d)>3,faces:faces});
})()`);
console.log('FONT_CHECK='+out);
clearTimeout(timer);ws.close();ch.kill();process.exit(0)}}catch(e){}await new Promise(r=>setTimeout(r,250))}ch.kill();process.exit(1)})().catch(e=>{console.error(e);process.exit(2)});

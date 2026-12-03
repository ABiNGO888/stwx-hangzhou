const http=require('http'),{spawn}=require('child_process'),WebSocket=require('ws');
const PORT=9353,CHROME='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
function gj(p){return new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d))}catch(e){rej(e)}})}).on('error',rej)})}
(async()=>{const ch=spawn(CHROME,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port='+PORT,'--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_dbg','--window-size=1920,1080','https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR'],{stdio:'ignore'});
for(let i=0;i<60;i++){try{const t=await gj('/json');const p=t.find(x=>x.type==='page'&&x.url.includes('dian3-20261128'));if(p){const ws=new WebSocket(p.webSocketDebuggerUrl);let id=0;const pd=new Map();ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id)}});await new Promise(r=>ws.on('open',r));const send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}))});const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true});return r.result&&r.result.result?r.result.result.value:null};
await new Promise(r=>setTimeout(r,2500));
console.log('url=',await ev('location.href'));
console.log('scripts=',await ev("JSON.stringify(Array.from(document.scripts).map(s=>s.src))"));
console.log('hook=',await ev("typeof window.__dian3"));
ws.close();ch.kill();process.exit(0)}}catch(e){}await new Promise(r=>setTimeout(r,300))}ch.kill();process.exit(1)})().catch(e=>{console.error(e);process.exit(2)});

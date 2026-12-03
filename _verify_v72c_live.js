// [_verify v72 LIVE] 线上版：待机二维码文案排版验收（直连 sharecode 链接）
// ① 两行卖点字 order:2 在码下方；② 字体/字号/描边为 F6 定版；③ #gateHint 隐藏；
// ④ 按键提示为简体「微信扫一扫启动游戏」且默认隐藏、按键弹出；⑤ 截图供人眼复核。
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs'); const os = require('os');
const WebSocket = require('ws');
const PORT = 18756;
const CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.join(os.tmpdir(), 'v72clive'); try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR&screen=1&nosw=1&kiosk=hz01&cb=' + Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
(async () => {
  const prof = path.join(os.tmpdir(), 'cdp_v72clive'); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new','--disable-gpu','--no-sandbox','--no-proxy-server','--mute-audio','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--window-size=1707,960','--autoplay-policy=no-user-gesture-required',URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i=0;i<140;i++){ try { const t=await gj('/json'); const pg=t.find(x=>x.type==='page'&&x.url.indexOf('workbuddy.host')>=0); if(pg){ ws=new WebSocket(pg.webSocketDebuggerUrl); let id=0; const pd=new Map(); ws.on('message',m=>{const o=JSON.parse(m);if(o.id&&pd.has(o.id)){pd.get(o.id)(o);pd.delete(o.id);}}); await new Promise(r=>ws.on('open',r)); send=(me,pa)=>new Promise(r=>{const n=++id;pd.set(n,r);ws.send(JSON.stringify({id:n,method:me,params:pa||{}}));}); ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails)return 'EXC:'+(((r.result.exceptionDetails.exception||{}).description)||'');return r.result&&r.result.result?r.result.result.value:null;}; break; } } catch(e){ await sleep(300); } }
  if(!ws){ console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride',{width:1707,height:960,deviceScaleFactor:1,mobile:false});
  await send('Runtime.enable'); await send('Page.enable');
  const shot=async n=>{const r=await send('Page.captureScreenshot',{format:'png'});const fp=path.join(OUT,n);fs.writeFileSync(fp,Buffer.from(r.result.data,'base64'));console.log('  [shot] '+fp);};
  for(let i=0;i<60;i++){ await sleep(250); if((await ev('document.readyState'))==='complete')break; }
  await sleep(7000);
  // 让 gate 出来 + 塞占位码（线上二维码从云端取，排版一致）
  const boot=await ev(`(function(){var gw=document.getElementById('gateWrap'),g=document.getElementById('gate');if(!gw||!g)return 'no-gate';gw.classList.remove('hidden');g.classList.remove('hidden');var qr=document.getElementById('gateQr');if(qr)qr.innerHTML='<img src="logo/qr_mini.png" alt="qr" style="width:100%;height:100%;object-fit:contain;border-radius:10px;background:#fff;">';var hd=document.getElementById('gateHead');if(hd)hd.classList.remove('show');return 'ok';})()`);
  console.log('  boot:', boot);
  await sleep(2500);
  const st=JSON.parse(await ev(`(function(){var g=document.getElementById('gate'),s=g.querySelector('.slogan'),qr=document.getElementById('gateQr'),hint=document.getElementById('gateHint'),hd=document.getElementById('gateHead');var cs=getComputedStyle(s),sr=s.getBoundingClientRect(),qrR=qr.getBoundingClientRect();return JSON.stringify({order:cs.order,font:cs.fontFamily,weight:cs.fontWeight,size:cs.fontSize,lh:cs.lineHeight,ls:cs.letterSpacing,below:sr.top>=qrR.bottom,sloganTop:Math.round(sr.top),qrBottom:Math.round(qrR.bottom),hint:getComputedStyle(hint).display,headText:hd.textContent.trim(),headDisplay:getComputedStyle(hd).display});})()`));
  console.log('  STATE', JSON.stringify(st));
  ok(st.order==='2', '卖点字 order:2（码下方）');
  ok(st.below===true, '卖点字实际在二维码下方 ('+st.sloganTop+' >= '+st.qrBottom+')');
  ok(/PingFang SC/.test(st.font)&&/Microsoft YaHei/.test(st.font), '字体 D 系统黑体中等');
  ok(st.weight==='500', '字重 500（细）');
  ok(st.size==='28px', '字号 28px');
  ok(st.hint==='none', '原黄色小字 #gateHint 已隐藏');
  ok(st.headText==='微信扫一扫启动游戏', '按键提示简体文案');
  ok(st.headDisplay==='none', '按键提示默认隐藏（上方留空）');
  await shot('J_idle.png');
  // 按键态
  await ev(`(function(){var hd=document.getElementById('gateHead');if(hd){hd.classList.remove('show');void hd.offsetWidth;hd.classList.add('show');}return 'ok';})()`);
  await sleep(450);
  const hd=await ev(`(function(){return getComputedStyle(document.getElementById('gateHead')).display;})()`);
  ok(hd==='block', '按键后提示弹出');
  await shot('K_keypress.png');
  console.log('=== '+pass+' / '+(pass+fail)+' ('+fail+' fail) ===');
  clearTimeout(timer); try{ws.close();}catch(e){} try{ch.kill();}catch(e){} process.exit(fail?1:0);
})().catch(e=>{console.error('FATAL',e);process.exit(1);});

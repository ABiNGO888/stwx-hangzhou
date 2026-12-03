// 诊断：完全按 dian3 真实路径（待机→选关→左卡→kiosk=dian3 iframe）看三轮实际地图
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9474, WEB = 8974;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_mapreal'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {} await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Runtime.enable');
  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  let ready = false;
  for (let a = 0; a < 3 && !ready; a++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 70; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { ready = true; break; } }
  }
  console.log('pick ready:', ready);
  await sleep(800);
  const iframeSrc = await ev("(function(){var f=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame');return f?f.src:'';})()");
  console.log('选择前 gameFrame:', iframeSrc);
  await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;w.__dian3.choose('L');return 1;})()");
  for (let i = 0; i < 100; i++) {
    await sleep(300);
    const ok = await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;return !!(w&&typeof w.__kioskRunState==='function'&&w.__kioskGameState&&w.__kioskGameState().scene==='playing');}catch(e){return false;}})()");
    if (ok === true) break;
  }
  const src = await ev("document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').src");
  console.log('真实 gameFrame.src:', src);
  const st = async () => { try { return JSON.parse(await ev("JSON.stringify((function(){var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;var s=w.__kioskRunState?w.__kioskRunState():{};var g=w.__kioskGameState?w.__kioskGameState():{};return {v:s.mapVariant,order:s.mapOrder,used:s.mapUsed,sig:s.mapSig,round:s.round,scene:g.scene,active:s.active};})())")); } catch (e) { return {}; } };
  await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;w.__showKioskGuide=null;w.__kioskOnTransformVideo=function(){};return 1;}catch(e){return String(e)}})()");
  console.log('\n===== 真实路径三轮 =====');
  for (let r = 1; r <= 3; r++) {
    const s = await st();
    console.log('  轮' + r + '  state.round=' + s.round + '  变体=' + s.v + '  sig=' + JSON.stringify(s.sig) + '  order=' + JSON.stringify(s.order) + '  used=' + JSON.stringify(s.used) + '  scene=' + s.scene);
    const dbg = await ev("(function(){var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;return JSON.stringify({enter:typeof w.__kioskDebugEnterTally,clear:typeof w.__kioskDebugClear,tally:typeof w.__kioskTallyAdvance,vf:typeof w.__kioskVideoFinished});})()");
    if (r === 1) console.log('    钩子:', dbg);
    if (r === 3) break;
    await ev("(function(){var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;w.__kioskDebugEnterTally&&w.__kioskDebugEnterTally(1000);return 1})()"); await sleep(150);
    await ev("(function(){var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;w.__kioskTallyAdvance&&w.__kioskTallyAdvance();return 1})()"); await sleep(150);
    await ev("(function(){var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;w.__kioskTallyAdvance&&w.__kioskTallyAdvance();return 1})()"); await sleep(150);
    await ev("(function(){var w=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;w.__kioskVideoFinished&&w.__kioskVideoFinished();return 1})()");
    for (let k = 0; k < 60; k++) { await sleep(220); const x = await st(); if (x.round === r + 1 && x.scene === 'playing') break; }
    await sleep(300);
  }
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

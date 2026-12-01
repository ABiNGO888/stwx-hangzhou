// 只抓九龙真正开打后的左上角（确认无外壳小字、品牌条干净）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9459, WEB = 8959;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL0 = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.JPG': 'image/jpeg', '.PNG': 'image/png' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = +rg[1], en = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 }); fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v21l4b'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL0], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + ((r.result.exceptionDetails.exception || {}).description || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break; } } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(9000);
  const shot = async (file, clip, scale) => {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: Object.assign({ scale: scale || 1 }, clip) });
    if (r.result && r.result.data) { fs.writeFileSync(path.join(DIR, file), Buffer.from(r.result.data, 'base64')); console.log('  saved', file); }
  };
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v21l4b';try{window.__kioskAfterQrClosed(0);}catch(e){}return 1;})()`);
  await sleep(3200);
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardR').click();return 1;})()`);
  await sleep(16000);
  for (let i = 0; i < 60; i++) {
    const r = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('preloadFrame').contentWindow;var b=w.document.querySelector('#action');var ph=(w.JiulongGame&&w.JiulongGame.getState)?w.JiulongGame.getState().phase:'?';if(b&&!b.disabled){b.click();}return JSON.stringify({phase:ph,dis:!!(b&&b.disabled)});})()`);
    let o = {}; try { o = JSON.parse(r); } catch (e) {}
    if (o.phase === 'cinema' || o.phase === 'playing' || o.phase === 'aim') { console.log('  started, phase=' + o.phase); break; }
    await sleep(1500);
  }
  // 强制露出 topbar（headless 里开场遮罩/asset 时序不稳，这里只验证「外壳小字不在、品牌条干净」）
  console.log('  force =', await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('preloadFrame').contentWindow;var g=w.document.querySelector('.game-root');if(g)g.classList.remove('cover-mode','cinematic','victory-mode');var ovs=w.document.querySelectorAll('.overlay');for(var i=0;i<ovs.length;i++){ovs[i].classList.remove('visible');ovs[i].style.display='none';}return 'ok';})()`));
  await sleep(1200);
  await shot('v21_l4_play_topleft.jpg', { x: 0, y: 0, width: 900, height: 210 }, 2);
  await shot('v21_l4_play_full.jpg', { x: 0, y: 0, width: 1920, height: 1080 }, 1);
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

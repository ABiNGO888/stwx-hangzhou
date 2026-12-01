// [D3-V18D] 非 kiosk 分支（带「再玩一次 / 下一关」按钮）的版面确认：面板竖直居中后按钮必须仍在面板内
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9426;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webp': 'image/webp' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    const st = fs.statSync(f);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8916, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

(async () => {
  const W = 1920, H = 1080;
  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v18d_btn'),
    '--window-size=' + W + ',' + H, '--hide-scrollbars',
    'http://127.0.0.1:8916/index.html?dian3=0&nosw=1&skipgate=1&tallydemo=1'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 6000));
  for (let i = 0; i < 16; i++) {
    const sc = await ev(`(window.__kioskGameState?window.__kioskGameState().scene:'')`);
    if (sc === 'playing') break;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await new Promise(r => setTimeout(r, 800));
  }
  console.log('scene =', await ev(`(window.__kioskGameState?window.__kioskGameState().scene:'')`));
  await ev(`window.__tallyDemo && window.__tallyDemo()`);
  await new Promise(r => setTimeout(r, 9000));
  const info = JSON.parse(await ev(`JSON.stringify({
    scene: (window.__kioskGameState?window.__kioskGameState().scene:''),
    geo: window.__tallyGeom || null,
    hotspots: (window.__kioskGameState?window.__kioskGameState().hotspots:null)
  })`));
  console.log('scene =', info.scene);
  console.log('geo   =', JSON.stringify(info.geo));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v18d_buttons_1920.png'), Buffer.from(shot.result.data, 'base64'));
  console.log('shot v18d_buttons_1920.png');
  ch.kill();
  try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

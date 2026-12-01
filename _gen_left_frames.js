// 从左卡前三关真横屏游戏截取 10 张真实游戏画面帧（用于选关卡片 active 时的 8fps 连续帧）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9426, WEB = 8926;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const OUT = path.join(DIR, '_raw_left_frames');
const URL = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': M[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_genleft'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 120000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + ((r.result.exceptionDetails.exception || {}).description || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 9000));
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='genleft';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r => setTimeout(r, 3500));
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r => setTimeout(r, 3200));
  await ev(`window.__d3Press()`);
  await new Promise(r => setTimeout(r, 2500));
  // 连续截 12 帧，每帧间隔 420ms，期间按空格让阿蜥动作产生不同画面
  for (let i = 1; i <= 12; i++) {
    try {
      const sh = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, 'g' + String(i).padStart(2, '0') + '.png'), Buffer.from(sh.result.data, 'base64'));
      console.log('  frame', i);
    } catch (e) { console.log('  shot err', i, e.message); }
    await ev(`window.__d3Press()`);
    await new Promise(r => setTimeout(r, 420));
  }
  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('DONE frames in', OUT);
  process.exit(0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

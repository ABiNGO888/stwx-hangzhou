// v50 视觉诊断：人物走向弹弓（mount）早/中/晚各截一帧，核对垫子是否始终在、且不遮人。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9515, WEB = 9015;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const s = +rg[1], e = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${s}-${e}/${size}`, 'Content-Length': e - s + 1 }); fs.createReadStream(f, { start: s, end: e }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size }); fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const prof = path.join(DIR, 'cdp_diag50');
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await gj('/json/version'); break; } catch (e) { await sleep(200); } }
  const tabs = await gj('/json/list');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.on('open', r));
  let id = 0; const waiters = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; waiters.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  const snap = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (r.result && r.result.data) { fs.writeFileSync(path.join(DIR, name), Buffer.from(r.result.data, 'base64')); console.log('  截图', name); }
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: 'http://127.0.0.1:' + WEB + '/jiulong.html?nosw=1&embed=1&l4fill=1&jv=50slingpad' });
  for (let i = 0; i < 600; i++) { await sleep(300); if (await ev('!!(window.JiulongGame&&window.JiulongGame.debugSling)') === true) break; }
  console.log('engine ready');

  // 快进到选人 → 钉选一位 → 确认，进入 mount
  await ev('window.JiulongGame.restart();1'); await sleep(700);
  for (let i = 0; i < 120; i++) {
    await ev('window.JiulongGame.advanceCinemaSkip();1'); await sleep(160);
    const ph = await ev("String((window.JiulongGame.debugDialogue()||{}).phase)");
    if (ph === 'select') break;
  }
  await ev('window.JiulongGame.debugForcePick(0);1'); await sleep(150);
  await ev('window.JiulongGame.down();1'); await sleep(180);
  await ev('window.JiulongGame.up();1');

  const marks = [];
  let last = -1;
  for (let i = 0; i < 90; i++) {
    await sleep(60);
    const o = JSON.parse(await ev("JSON.stringify({s:window.JiulongGame.debugSling(),d:window.JiulongGame.debugDialogue()})"));
    const el = o.s.elapsed || 0;
    if (o.s.phase === 'mount' && (last < 0 || el - last >= 0.35)) {
      last = el; marks.push(el);
      console.log('  mount t=' + el.toFixed(2) + ' pouch=(' + Math.round(o.s.pouchX) + ',' + Math.round(o.s.pouchY) + ') footY=' + Math.round(o.s.footY));
      await snap('_pad_mount_' + marks.length + '.png');
      if (marks.length >= 4) break;
    }
    if (o.s.phase !== 'mount' && marks.length) break;
  }
  console.log('marks=' + JSON.stringify(marks));
  ch.kill(); SRV.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

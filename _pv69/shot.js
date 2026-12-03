const { spawn } = require('child_process');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const WebSocket = require('ws');
const PORT = 9651, WEB = 9151, CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRV = http.createServer((q, r) => {
  const f = path.join(DIR, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); fs.createReadStream(f).pipe(r);
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
(async () => {
  const prof = path.join(DIR, 'cdp_pv');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=760,700',
    'http://127.0.0.1:' + WEB + '/slogan.html'], { stdio: 'ignore' });
  let send, ev, ws;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        break; }
    } catch (e) { await sleep(300); }
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 760, height: 700, deviceScaleFactor: 2, mobile: false });
  await send('Page.enable'); await sleep(1200);
  const h = await send('Runtime.evaluate', { expression: 'document.body.scrollHeight', returnByValue: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 760, height: h.result.result.value || 700, deviceScaleFactor: 2, mobile: false });
  await sleep(400);
  const cap = await send('Page.captureScreenshot', { format: 'png' });
  const fp = path.join(os.tmpdir(), 'v69_slogan_variants.png');
  fs.writeFileSync(fp, Buffer.from(cap.result.data, 'base64'));
  console.log('-> ' + fp);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close(); process.exit(0);
})();

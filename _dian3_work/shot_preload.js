const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const PORT = 9351;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USERDIR = 'C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_shot_pre';
function gj(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + USERDIR, '--window-size=1920,1080', 'http://127.0.0.1:8901/dian3.html'], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 45000);
  for (let i = 0; i < 60; i++) {
    try {
      const t = await gj('/json');
      const p = t.find(x => x.type === 'page' && x.url.includes('dian3.html'));
      if (p) {
        const ws = new WebSocket(p.webSocketDebuggerUrl);
        let id = 0; const pend = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pend.has(o.id)) { pend.get(o.id)(o); pend.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        const send = (me, pa) => new Promise(r => { const n = ++id; pend.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
        // 等预加载完成
        for (let k = 0; k < 60; k++) { if (await ev("window.__dian3.preloadState().state") === 'ready') break; await new Promise(r => setTimeout(r, 300)); }
        await ev("window.__dian3.choose('R')");
        await new Promise(r => setTimeout(r, 900));
        const t0 = Date.now();
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(__dirname + '\\v3_l4_preloaded.png', Buffer.from(shot.result.data, 'base64'));
        console.log('screenshot saved, shot cost ' + (Date.now() - t0) + 'ms');
        clearTimeout(timer); ws.close(); ch.kill(); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }
  ch.kill(); process.exit(1);
})().catch(e => { console.error(e); process.exit(2); });

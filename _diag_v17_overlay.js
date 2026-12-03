// 诊断：index.html 待机页 → 模拟扫码确认 → 选关弹层是否打开
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9417;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8909, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_diag17'),
    '--window-size=1920,1080', '--hide-scrollbars',
    'http://127.0.0.1:8909/index.html?dian3=1&nosw=1&kiosk=dian3'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('8909') >= 0);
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
  await send('Runtime.enable');
  await send('Log.enable');
  const logs = [];
  ws.on('message', m => {
    const o = JSON.parse(m);
    if (o.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(o.params.exceptionDetails.exception && o.params.exceptionDetails.exception.description || o.params.exceptionDetails.text).slice(0, 300));
    if (o.method === 'Runtime.consoleAPICalled' && o.params.type === 'error') logs.push('ERR ' + JSON.stringify(o.params.args.map(a => a.value || a.description)).slice(0, 300));
  });
  await new Promise(r => setTimeout(r, 12000));
  console.log('has __d3OpenPick =', await ev(`typeof window.__d3OpenPick`));
  console.log('has __kioskAfterQrClosed =', await ev(`typeof window.__kioskAfterQrClosed`));
  console.log('bigScreen =', await ev(`!!window.__kioskBigScreen`));
  console.log('call open directly =', await ev(`(function(){try{return String(window.__d3OpenPick('diag_sid'));}catch(e){return 'ERR '+e.message;}})()`));
  await new Promise(r => setTimeout(r, 4000));
  console.log('layer on =', await ev(`document.getElementById('d3Layer').classList.contains('on')`));
  console.log('frame src =', await ev(`(document.getElementById('d3Frame')||{}).src`));
  console.log('iframe errors =', await ev(`(function(){try{var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify({hero:typeof F.__d3Hero, d3:typeof F.__dian3, err:F.__d3Err||null});}catch(e){return 'X '+e.message}})()`));
  console.log('logs:', logs.slice(0, 8));
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

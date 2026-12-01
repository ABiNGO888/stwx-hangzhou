// 快速诊断：待机页二维码 + 弹层是否正常（顺带抓 console 错误）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9418;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8908, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_diag18'),
    '--window-size=1920,1080', '--hide-scrollbars',
    'http://127.0.0.1:8908/index.html'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          else if (o.method === 'Runtime.consoleAPICalled' && (o.params.type === 'error' || o.params.type === 'warning')) {
            try { console.log('CONSOLE[' + o.params.type + ']', (o.params.args || []).map(a => String(a.value || a.description || '')).join(' ').slice(0, 200)); } catch (e) {}
          } else if (o.method === 'Runtime.exceptionThrown') {
            try { console.log('EXCEPTION', JSON.stringify(o.params.exceptionDetails.exception && o.params.exceptionDetails.exception.description || o.params.exceptionDetails.text).slice(0, 300)); } catch (e) {}
          }
        });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : ('EXC ' + JSON.stringify(r.result && r.result.exceptionDetails && r.result.exceptionDetails.text)); };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 8000));
  console.log('gateWrap?', await ev(`!!document.getElementById('gateWrap')`));
  console.log('gateQr html =', String(await ev(`(function(){var q=document.getElementById('gateQr');return q?q.innerHTML.slice(0,140):'no-qr';})()`)));
  console.log('gate display =', await ev(`(function(){var g=document.getElementById('gate');return g?getComputedStyle(g).display:'no';})()`));
  console.log('fixedCode fn =', await ev(`typeof window.__kioskIdleFixedCode`));
  console.log('kioskShowQr fn =', await ev(`typeof window.__kioskShowQr`));
  console.log('sessionAuthorized =', await ev(`window.__kioskSessionAuthorized`));
  const r = await ev(`(function(){try{window.__kioskSessionAuthorized=true;window.__kioskSessionId='d3_test_sid';window.__kioskAfterQrClosed(0);return 'called';}catch(e){return 'ERR '+e.message;}})()`);
  console.log('afterQrClosed =', r);
  await new Promise(r => setTimeout(r, 5000));
  console.log('layer open =', await ev(`(function(){var L=document.getElementById('d3Layer');return L?L.classList.contains('on'):'no';})()`));
  console.log('frame src =', String(await ev(`(function(){var F=document.getElementById('d3Frame');return F?F.src:'';})()`)).slice(0, 100));
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

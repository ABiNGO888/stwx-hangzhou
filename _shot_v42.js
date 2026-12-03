// v42 默认时长实拍：不缩短 CELEBRATE_MS，走到庆祝中段截图 + 量全链路耗时
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9482, WEB = 8982;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(DIR, p); fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); res.end('404'); return; } res.writeHead(200, { 'Content-Type': M[path.extname(f).toLowerCase()] || 'application/octet-stream' }); res.end(b); }); });
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v42shot'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) { }
    await sleep(300);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) { } };
  for (let i = 0; i < 70; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  const RS = "JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.resultState())";
  const st = async () => { try { return JSON.parse(await ev(RS)); } catch (e) { return null; } };
  await ev("document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(1860,1240,'shot_v42')");
  let s = null;
  for (let i = 0; i < 140; i++) { await sleep(200); s = await st(); if (s && s.celebrating && s.confetti > 0) break; }
  const tLand = Date.now();
  console.log('落地: ' + JSON.stringify({ celebrating: s.celebrating, confetti: s.confetti, autoBackOn: s.autoBackOn, celebrateMs: s.celebrateMs }));
  await sleep(1200); await shot('v42_default_celebrate.png');
  console.log('1.2s 后: ' + JSON.stringify(await st()).slice(0, 160));
  await sleep(3000); await shot('v42_default_celebrate2.png');
  console.log('4.2s 后: ' + JSON.stringify((function (x) { return { celebrating: x.celebrating, confetti: x.confetti, autoBackOn: x.autoBackOn, left: x.celebrateLeft }; })(await st())));
  for (let i = 0; i < 60; i++) { await sleep(200); s = await st(); if (s.autoBackOn) break; }
  console.log('起倒计时: ' + ((Date.now() - tLand) + 'ms（期望 ≈ 6000+700）') + ' ' + JSON.stringify({ on: s.autoBackOn, left: s.autoBackLeft }));
  for (let i = 0; i < 40; i++) { await sleep(200); if ((await ev("window.__d3LayerOpen?window.__d3LayerOpen():null")) === false) break; }
  console.log('回待机: 全链路 ' + (Date.now() - tLand) + 'ms');
  ch.kill(); try { SRV.close(); } catch (e) {} process.exit(0);
})();

// 直开 jiulong.html（embed）抓 topbar 左上角
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9453, WEB = 8953;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL0 = 'http://127.0.0.1:' + WEB + '/jiulong.html?embed=1&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.json': 'application/json', '.woff2': 'font/woff2' };
const SRV = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  let f = path.join(DIR, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  const ct = M[path.extname(f)] || 'application/octet-stream';
  const size = fs.statSync(f).size;
  const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  if (rg) { const st = +rg[1], en = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 }); fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
  r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
  fs.createReadStream(f).pipe(r);
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v21l4'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL0], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 200000);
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
  await sleep(7000);
  const shot = async (file, clip, scale) => {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88, clip: Object.assign({ scale: scale || 2 }, clip) });
    if (r.result && r.result.data) { fs.writeFileSync(path.join(DIR, file), Buffer.from(r.result.data, 'base64')); console.log('  saved', file); } else console.log('  FAIL', file);
  };
  await shot('v21_l4_direct_cover_topleft.jpg', { x: 0, y: 0, width: 820, height: 200 }, 2);
  await shot('v21_l4_direct_cover_full.jpg', { x: 0, y: 0, width: 1920, height: 1080 }, 1);
  const info = await ev(`(function(){var b=document.querySelector('.brand');var s=b&&b.querySelector('small');var st=b&&b.querySelector('strong');var r=function(e){if(!e)return null;var t=e.getBoundingClientRect();return {x:Math.round(t.x),y:Math.round(t.y),w:Math.round(t.width),h:Math.round(t.height),txt:(e.textContent||'').slice(0,40)};};return JSON.stringify({brand:r(b),strong:r(st),small:r(s),smallCS:s?getComputedStyle(s).fontSize+'/'+(s.offsetHeight):''});})()`);
  console.log('  brand =', info);
  // 点开始，进游戏再抓一次
  await ev(`(function(){var b=document.querySelector('.start-button')||document.querySelector('#action');if(b)b.click();return 1;})()`);
  await sleep(4000);
  await shot('v21_l4_direct_play_topleft.jpg', { x: 0, y: 0, width: 820, height: 200 }, 2);
  await shot('v21_l4_direct_play_full.jpg', { x: 0, y: 0, width: 1920, height: 1080 }, 1);
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

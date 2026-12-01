// v21 诊断：抓「前三关 HUD 左上角」与「九龙救白蛇 topbar 左上角」的实拍图
// 用法: node _diag_v21_brand.js [pre|l4|both]
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9451;
const WEB = 8951;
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
    if (rg) {
      const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64 = (file, data) => fs.writeFileSync(path.join(DIR, file), Buffer.from(data, 'base64'));

(async () => {
  const mode = (process.argv[2] || 'both').toLowerCase();
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v21brand'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL0], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 420000);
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
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: false }); if (r.result && r.result.exceptionDetails) return 'EXC:' + ((r.result.exceptionDetails.exception || {}).description || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(9000);

  const shot = async (file, clip, scale) => {
    const r = await send('Page.captureScreenshot', { format: 'png', clip: Object.assign({ scale: scale || 2 }, clip) });
    if (r.result && r.result.data) { b64(file, r.result.data); console.log('  saved', file); }
    else console.log('  FAIL', file, JSON.stringify(r).slice(0, 200));
  };
  const openPick = async () => {
    await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v21diag';try{window.__kioskAfterQrClosed(0);}catch(e){}return 1;})()`);
    await sleep(3000);
  };
  const pickCard = async side => {
    await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('card${side}').click();return 1;})()`);
    await sleep(2600);
  };

  if (mode === 'pre' || mode === 'both') {
    console.log('\n===== 前三关 HUD 左上角 =====');
    await openPick();
    await pickCard('L');
    await sleep(6000);
    await shot('v21_pre_hud_topleft.png', { x: 0, y: 0, width: 760, height: 190 }, 2);
    await shot('v21_pre_hud_full.png', { x: 0, y: 0, width: 1920, height: 1080 }, 1);
  }

  if (mode === 'l4' || mode === 'both') {
    console.log('\n===== 九龙 topbar 左上角 =====');
    if (mode === 'l4') { await openPick(); await pickCard('R'); }
    else { await send('Page.navigate', { url: URL0 }); await sleep(11000); await openPick(); await pickCard('R'); }
    await sleep(14000);   // 穿越影片 + 进游戏
    await shot('v21_l4_topleft.png', { x: 0, y: 0, width: 760, height: 190 }, 2);
    await shot('v21_l4_full.png', { x: 0, y: 0, width: 1920, height: 1080 }, 1);
    // 再点掉开场遮罩（intro overlay 可能存在）
    const st = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('preloadFrame').contentWindow;var v=w.document.querySelector('.intro-card');return v?w.getComputedStyle(v.parentNode).display:'nointro';})()`);
    console.log('  intro display =', st);
    await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('preloadFrame').contentWindow;var b=w.document.querySelector('.start-button')||w.document.querySelector('.intro-card button');if(b){b.click();return 'clicked';}return 'no btn';})()`);
    await sleep(3500);
    await shot('v21_l4_playing_topleft.png', { x: 0, y: 0, width: 760, height: 190 }, 2);
    await shot('v21_l4_playing_full.png', { x: 0, y: 0, width: 1920, height: 1080 }, 1);
  }

  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

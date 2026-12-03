// v22 实拍：结算两段式（总分弹窗 → 分数飞入 500 强榜），1920x1080
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9463, WEB = 8963;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL0 = 'http://127.0.0.1:' + WEB + '/dian3.html?nosw=1&resdemo=1&kiosk=dian3';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.JPG': 'image/jpeg', '.PNG': 'image/png' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = +rg[1], en = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 }); fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v22res'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL0], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);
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
  await send('Page.reload');
  await sleep(4000);
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(1500);
  const shot = async (file, scale) => {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: 1920, height: 1080, scale: scale || 1 } });
    if (r.result && r.result.data) { fs.writeFileSync(path.join(DIR, file), Buffer.from(r.result.data, 'base64')); console.log('  saved', file); } else console.log('  FAIL', file);
  };
  console.log('  demo =', await ev(`(function(){return typeof (window.__dian3&&window.__dian3.resultDemo);})()`));
  // 取一个真实已入榜的 sessionId（第 12 名），用它模拟「本人」→ 验证滚到本人 + 金色高亮
  const evp = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const sid = await evp(`(function(){return fetch('https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leaderboard_top',sessionId:'',limit:500})}).then(function(r){return r.json();}).then(function(j){var t=((j&&j.top)||[]).filter(function(r){return String(r.name||'').indexOf('测试')<0;});var row=t[13]||t[t.length-1]||{};return String(row.lastSessionId||'');}).catch(function(){return '';});})()`);
  console.log('  mySid =', sid);
  console.log('  fire =', await ev(`(function(){try{return JSON.stringify(window.__dian3.resultDemo(3809,1900,${JSON.stringify(String(sid || ''))}));}catch(e){return 'ERR '+e.message;}})()`));
  await sleep(700);  await shot('v22_res_1_modal.jpg');  console.log('  t700  =', await ev(`JSON.stringify(window.__dian3.resultState())`));
  await sleep(700);  await shot('v22_res_2_fly.jpg');    console.log('  t1400 =', await ev(`JSON.stringify(window.__dian3.resultState())`));
  await sleep(900);  await shot('v22_res_3_land.jpg');   console.log('  t2300 =', await ev(`JSON.stringify(window.__dian3.resultState())`));
  await sleep(1400); await shot('v22_res_4_board.jpg');  console.log('  t3700 =', await ev(`JSON.stringify(window.__dian3.resultState())`));
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

// v43 复现：只打九龙（右卡）→ 结算 → 回选关页，看右卡到底有没有变灰/绿勾
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9486, WEB = 8986;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.stat(f, (e, stt) => {
    if (e || !stt.isFile()) { res.writeHead(404); res.end('404'); return; }
    const ct = M[path.extname(f).toLowerCase()] || 'application/octet-stream';
    const rg = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (rg) {
      const st = +rg[1], en = rg[2] ? +rg[2] : stt.size - 1;
      res.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + stt.size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(res); return;
    }
    res.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': stt.size });
    fs.createReadStream(f).pipe(res);
  });
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v43repro'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } else if (o.method === 'Runtime.exceptionThrown') { const d = o.params.exceptionDetails || {}; console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text)); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {} await sleep(300);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(s.result.data, 'base64')); };

  for (let i = 0; i < 70; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }

  const PG = "(function(){var W=document.getElementById('d3Frame').contentWindow;var pg=W.__dian3.progress();var st=W.__dian3.state();return JSON.stringify({order:st.order,idx:st.idx,active:st.active,pick:pg.pickShown,title:pg.title,hint:pg.hint,sess:pg.sess,all:pg.all,cR:pg.cardR,cL:pg.cardL});})()";
  const p = async () => JSON.parse(await ev(PG));

  console.log('[1] 选右卡（九龙）');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('R');return 1;})()");
  for (let i = 0; i < 80; i++) { await sleep(400); const s = await p(); if (s.active) break; }
  console.log('   ' + JSON.stringify((await p()).order));
  console.log('[2] 等九龙实例就绪（首页 intro）');
  for (let i = 0; i < 60; i++) {
    const ph = await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow.document.getElementById('preloadFrame').contentWindow;return (w.JiulongGame&&w.JiulongGame.getState)?w.JiulongGame.getState().phase:'none';}catch(e){return 'ERR';}})()");
    if (ph === 'intro') break; await sleep(500);
  }
  console.log('[2.5] 等穿越影片播完、九龙真正上台（模拟真人时间线）');
  for (let i = 0; i < 60; i++) {
    const pf = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var p=D.getElementById('preloadFrame');return p.className;})()");
    if (/show/.test(String(pf))) break;
    await sleep(500);
  }
  await sleep(2500);
  console.log('   preloadFrame=' + await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;return D.getElementById('preloadFrame').className;})()"));
  console.log('[3] 触发九龙通关');
  console.log('   ' + await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow.document.getElementById('preloadFrame').contentWindow;w.JiulongGame.finish(true);return 'finish';}catch(e){return 'ERR:'+e.message;}})()"));
  for (let i = 0; i < 60; i++) { await sleep(400); const s = await p(); if (s.pick !== 'none' && !s.active) break; }
  const s1 = await p();
  console.log('[4] 回选关页后状态：');
  console.log('   title=' + JSON.stringify(s1.title) + ' hint=' + JSON.stringify(s1.hint));
  console.log('   sess=' + JSON.stringify(s1.sess));
  console.log('   cR=' + JSON.stringify(s1.cR));
  console.log('   cL=' + JSON.stringify(s1.cL));
  await shot('v43_repro_pick.png');
  console.log('DONE');
  try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(0);
})();

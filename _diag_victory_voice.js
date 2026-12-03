// [_diag v63b] 第四关通关 victory 阶段：白娘子「白素贞感谢恩公的大恩大德」到底播不播、有没有被快进掐掉
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9495, WEB = 8995;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/jiulong.html?embed=1&nosw=1&carry=0';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const prof = path.join(DIR, 'cdp_v63victory');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); return; }
          if (o.method === 'Runtime.exceptionThrown') { const d = (o.params.exceptionDetails || {}); console.log('  [EXC] ' + (d.text || '') + ' ' + ((d.exception && d.exception.description || '').split('\n')[0])); }
          if (o.method === 'Log.entryAdded') { const e = o.params.entry || {}; if (e.level === 'error') console.log('  [LOG] ' + String(e.text || '').slice(0, 200)); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {} await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); clearTimeout(timer); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Runtime.enable');
  for (let i = 0; i < 300; i++) {
    await sleep(400);
    if ((await ev('typeof window.JiulongGame')) === 'object') { console.log('JiulongGame ready at ' + (i * 0.4).toFixed(1) + 's'); break; }
    if (i % 8 === 0) console.log('  wait ' + (i * 0.4).toFixed(1) + 's rs=' + await ev('document.readyState') + ' bodyLen=' + await ev('document.body?document.body.innerHTML.length:0'));
  }
  console.log('JiulongGame ready:', await ev('typeof window.JiulongGame'));

  console.log('start:', await ev("String((function(){try{window.JiulongGame.start();return 'ok';}catch(e){return 'EXC:'+e.message;}})())"));
  await sleep(900);
  console.log('skipIntro:', await ev("String((function(){try{window.JiulongGame.skipIntro();return 'ok';}catch(e){return 'EXC:'+e.message;}})())"));
  await sleep(1600);

  console.log('finish(true):', await ev("String((function(){try{window.JiulongGame.finish(true);return 'ok';}catch(e){return 'EXC:'+e.message;}})())"));

  const probe = `JSON.stringify((function(){
    var v = window.JiulongGame.debugVoice ? window.JiulongGame.debugVoice() : {};
    var aus = []; document.querySelectorAll('audio').forEach(function(a){ aus.push({s:String(a.src||'').slice(-24),paused:a.paused,muted:a.muted,t:+(a.currentTime||0).toFixed(2),dur:+(a.duration||0).toFixed(2)}); });
    return {voice:v, audio:aus};
  })())`;
  for (let i = 0; i < 22; i++) {
    console.log('t+' + (i * 500) + 'ms  ' + await ev(probe));
    await sleep(500);
  }
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

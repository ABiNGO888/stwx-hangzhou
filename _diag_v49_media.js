// 诊断 v49：从按空格开选关层 → 选左卡进前三关，50ms 采样所有「未静音且在播」的媒体。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9523, WEB = 9023;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((q, r) => {
  try { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const s = +rg[1], e = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${s}-${e}/${size}`, 'Content-Length': e - s + 1 }); fs.createReadStream(f, { start: s, end: e }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size }); fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const prof = path.join(DIR, 'cdp_diag49media');
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await gj('/json/version'); break; } catch (e) { await sleep(200); } }
  const tabs = await gj('/json/list');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.on('open', r));
  let id = 0; const waiters = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; waiters.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  const key = async (type, k = ' ', code = 'Space', vk = 32) => send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  const press = async () => { await key('keyDown'); await sleep(60); await key('keyUp'); };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1' });
  await sleep(4000);
  await ev(`(function(){
    window.__medialog=[];window.__mark='init';
    var t0=performance.now();
    setInterval(function(){
      var rows=[];
      function scan(w,label){try{if(!w||!w.document)return;w.document.querySelectorAll('video,audio').forEach(function(m){
        if(!m.paused&&!m.muted&&m.volume>0)rows.push(label+'|'+m.tagName+'|'+String(m.currentSrc||m.src||'').split('/').pop().slice(0,44)+'|'+Number(m.currentTime||0).toFixed(2));
      });}catch(e){}}
      scan(window,'top');
      Array.prototype.forEach.call(document.querySelectorAll('iframe'),function(f,i){scan(f.contentWindow,'f'+i+'#'+(f.id||''));});
      if(rows.length)window.__medialog.push({t:Math.round(performance.now()-t0),m:window.__mark,rows:rows});
    },50);
    return 1;})()`);
  console.log('sampler on');
  const openedAt = await ev('(function(){var t=performance.now();var r=window.__d3OpenPick("");return JSON.stringify({r:r,t:Math.round(t)});})()');
  console.log('openPick=' + openedAt);
  await sleep(800);
  const layerOpen = await ev('!!window.__d3LayerOpen&&window.__d3LayerOpen()');
  console.log('layerOpen=' + layerOpen);
  await ev("window.__mark='after-pick-open';1");
  await sleep(2500);
  // 进左卡：dian3 暴露 choose 接口则直调，否则按空格
  const api = await ev("JSON.stringify(Object.keys(window).filter(k=>/dian3|__d3/i.test(k)).slice(0,40))");
  console.log('d3 api=' + api);
  await ev("(function(){var F=document.getElementById('d3Frame');try{if(F&&F.contentWindow&&F.contentWindow.__dian3ChooseLeft)F.contentWindow.__dian3ChooseLeft();}catch(e){}return 1;})()");
  await press();
  await ev("window.__mark='after-left';1");
  await sleep(4000);
  const raw = await ev('JSON.stringify(window.__medialog)');
  let log = []; try { log = JSON.parse(raw); } catch (e) { }
  console.log('有声采样共 ' + log.length + ' 拍');
  const byMark = {};
  log.forEach(x => { (byMark[x.m] = byMark[x.m] || []).push(x); });
  Object.keys(byMark).forEach(m => {
    const a = byMark[m];
    console.log('\n--- ' + m + ': ' + a.length + ' 拍 ---');
    console.log('  首: ' + JSON.stringify(a[0]));
    console.log('  末: ' + JSON.stringify(a[a.length - 1]));
    const uniq = {}; a.forEach(x => x.rows.forEach(r => { uniq[r] = (uniq[r] || 0) + 1; }));
    console.log('  元素: ' + JSON.stringify(Object.keys(uniq).map(function(x){return x.split('|').slice(0,3).join('|');}).filter(function(x,i,a){return a.indexOf(x)===i;})));
  });
  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(0);
})().catch(e => { console.error('EXC', e); process.exit(1); });

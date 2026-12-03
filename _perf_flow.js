// v18 流程内性能实测：选左卡进前三关，对比「九龙预加载帧在后台渲染」前后帧率
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9412;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const W = Number(process.argv[2] || 1920);
const H = Number(process.argv[3] || 1080);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    const st = fs.statSync(f);
    let start = 0, end = st.size - 1;
    const range = req.headers.range;
    if (range) { const m = /bytes=(\d*)-(\d*)/.exec(range); if (m) { if (m[1]) start = parseInt(m[1], 10); if (m[2]) end = parseInt(m[2], 10); } }
    if (range) {
      res.writeHead(206, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size, 'Content-Length': end - start + 1 });
      fs.createReadStream(f, { start, end }).pipe(res); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8901, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

const MEASURE = `(function(){
  var w = document.getElementById('gameFrame') && document.getElementById('gameFrame').contentWindow;
  if (!w) return 'no frame';
  if (w.__fpsLog) return 'already';
  w.__fpsLog = [];
  var last = 0;
  function tick(t){ if(last) w.__fpsLog.push(t-last); last=t;
    if (w.__fpsLog.length < 500) w.requestAnimationFrame(tick); }
  w.requestAnimationFrame(tick);
  return 'ok';
})()`;
const STATS = `(function(){
  var w = document.getElementById('gameFrame') && document.getElementById('gameFrame').contentWindow;
  if (!w || !w.__fpsLog) return 'none';
  var a = w.__fpsLog.slice(2); w.__fpsLog = null;
  if (!a.length) return 'no frames';
  var s = a.slice().sort(function(x,y){return x-y;});
  var sum=0; for (var i=0;i<a.length;i++) sum+=a[i];
  var avg = sum/a.length;
  return JSON.stringify({n:a.length,avgMs:+avg.toFixed(2),fps:+(1000/avg).toFixed(1),
    p50:+s[Math.floor(s.length*0.5)].toFixed(1),p90:+s[Math.floor(s.length*0.9)].toFixed(1),
    p99:+s[Math.floor(s.length*0.99)].toFixed(1),max:+s[s.length-1].toFixed(1),
    over20:a.filter(function(v){return v>20;}).length, over33:a.filter(function(v){return v>33;}).length});
})()`;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_flow_' + W + 'x' + H),
    '--window-size=' + W + ',' + H, '--hide-scrollbars',
    'http://127.0.0.1:8901/dian3.html?nosw=1'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, allowUnsafeEvalBlockedByCSP: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 5000));

  console.log('preload state =', await ev(`JSON.stringify(window.__dian3.preloadState())`));
  // 选左卡
  await ev(`window.__dian3.setAngle(-window.__d3Hero.amplitude())`);
  await new Promise(r => setTimeout(r, 200));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  // 等翻滚动画 + 关卡加载
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 250));
    const on = await ev(`document.getElementById('game').classList.contains('on')`);
    if (on) break;
  }
  await new Promise(r => setTimeout(r, 4000));
  // 跳过 golden_skill 浮层
  for (let i = 0; i < 14; i++) {
    const sc = await ev(`(function(){var w=document.getElementById('gameFrame').contentWindow; return w&&w.__kioskGameState?w.__kioskGameState().scene:'';})()`);
    if (sc === 'playing') break;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await new Promise(r => setTimeout(r, 800));
  }
  console.log('in-game scene =', await ev(`(function(){var w=document.getElementById('gameFrame').contentWindow; return w&&w.__kioskGameState?w.__kioskGameState().scene:'';})()`));
  console.log('frames in dom =', await ev(`JSON.stringify([].map.call(document.querySelectorAll('iframe'),function(f){return {id:f.id,src:(f.src||'').slice(0,60),box:f.getBoundingClientRect().left+'x'+Math.round(f.getBoundingClientRect().width)}}))`));

  console.log('== A. 现状（九龙 preloadFrame 仍在后台）');
  await ev(MEASURE);
  await new Promise(r => setTimeout(r, 4000));
  console.log('   A =', await ev(STATS));

  console.log('== B. 把 preloadFrame 移到 about:blank（模拟「暂停后台九龙」）');
  await ev(`(function(){var f=document.getElementById('preloadFrame'); if(f) f.src='about:blank'; return 1;})()`);
  await new Promise(r => setTimeout(r, 1500));
  await ev(MEASURE);
  await new Promise(r => setTimeout(r, 4000));
  console.log('   B =', await ev(STATS));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'flow_' + W + 'x' + H + '.png'), Buffer.from(shot.result.data, 'base64'));
  ch.kill();
  try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

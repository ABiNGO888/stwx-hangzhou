// v18 流程内性能实测（CPU 4x 降频模拟弱机）：对比九龙预加载帧在后台渲染的成本
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9414;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const W = Number(process.argv[2] || 1920);
const H = Number(process.argv[3] || 1080);
const THROTTLE = Number(process.argv[4] || 4);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    const st = fs.statSync(f);
    const range = req.headers.range;
    let start = 0, end = st.size - 1;
    if (range) { const m = /bytes=(\d*)-(\d*)/.exec(range); if (m) { if (m[1]) start = parseInt(m[1], 10); if (m[2]) end = parseInt(m[2], 10); } }
    if (range) {
      res.writeHead(206, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size, 'Content-Length': end - start + 1 });
      fs.createReadStream(f, { start, end }).pipe(res); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8903, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

const MEASURE = `(function(){
  var w = document.getElementById('gameFrame') && document.getElementById('gameFrame').contentWindow;
  if (!w) return 'no frame';
  if (w.__fpsLog) return 'already';
  w.__fpsLog = []; var last = 0;
  function tick(t){ if(last) w.__fpsLog.push(t-last); last=t; if (w.__fpsLog.length < 500) w.requestAnimationFrame(tick); }
  w.requestAnimationFrame(tick); return 'ok';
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_thr' + THROTTLE),
    '--window-size=' + W + ',' + H, '--hide-scrollbars',
    'http://127.0.0.1:8903/dian3.html?nosw=1'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page');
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
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 6000));
  // 选左卡
  await ev(`window.__dian3.setAngle(-window.__d3Hero.amplitude())`);
  await new Promise(r => setTimeout(r, 200));
  async function space() {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  }
  await space();
  for (let i = 0; i < 80; i++) {
    await new Promise(r => setTimeout(r, 250));
    if (await ev(`document.getElementById('game').classList.contains('on')`)) break;
  }
  await new Promise(r => setTimeout(r, 4000));
  for (let i = 0; i < 16; i++) {
    const sc = await ev(`(function(){var w=document.getElementById('gameFrame').contentWindow; return w&&w.__kioskGameState?w.__kioskGameState().scene:'';})()`);
    if (sc === 'playing') break;
    await space(); await new Promise(r => setTimeout(r, 800));
  }
  console.log('scene =', await ev(`(function(){var w=document.getElementById('gameFrame').contentWindow; return w&&w.__kioskGameState?w.__kioskGameState().scene:'';})()`));
  console.log('CPU throttle =', THROTTLE + 'x');
  await send('Performance.enable');
  async function taskMs(ms) {
    const a = (await send('Performance.getMetrics')).result.metrics;
    await new Promise(r => setTimeout(r, ms));
    const b = (await send('Performance.getMetrics')).result.metrics;
    const g = (arr, n) => { const x = arr.find(m => m.name === n); return x ? x.value : 0; };
    return {
      taskMs: Math.round((g(b, 'TaskDuration') - g(a, 'TaskDuration')) * 1000),
      scriptMs: Math.round((g(b, 'ScriptDuration') - g(a, 'ScriptDuration')) * 1000),
      layoutMs: Math.round((g(b, 'LayoutDuration') - g(a, 'LayoutDuration')) * 1000),
      taskPerFrame: 0
    };
  }

  console.log('== A. 现状（九龙 preloadFrame 后台渲染中）');
  await send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await ev(MEASURE);
  const busA = await taskMs(4000);
  const statA = await ev(STATS);
  console.log('   A =', statA, ' CPU=' + JSON.stringify(busA));

  console.log('== B. 唤醒后台九龙（= 旧版行为：它在后台 60fps 重绘）');
  await ev(`(function(){var w=document.getElementById('preloadFrame').contentWindow; w.postMessage({source:'jiulong-host',command:'dom-wake'},'*'); return 1;})()`);
  await new Promise(r => setTimeout(r, 2500));
  await ev(MEASURE);
  const busB = await taskMs(4000);
  const statB = await ev(STATS);
  console.log('   B =', statB, ' CPU=' + JSON.stringify(busB));
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });

  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

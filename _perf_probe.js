// v18 性能探针：实测前三关（横版）帧率 + 逐函数自我耗时排名
// 用法: node _perf_probe.js [宽] [高] [是否关GPU]
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9411;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const W = Number(process.argv[2] || 1920);
const H = Number(process.argv[3] || 1080);
const NOGPU = process.argv[4] === 'nogpu';
const TAG = 'perf_' + W + 'x' + H + (NOGPU ? '_nogpu' : '_gpu');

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
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      if (m) { if (m[1]) start = parseInt(m[1], 10); if (m[2]) end = parseInt(m[2], 10); }
      res.writeHead(206, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size, 'Content-Length': end - start + 1 });
      fs.createReadStream(f, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8901, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

(async () => {
  const args = ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_' + TAG),
    '--window-size=' + W + ',' + H, '--hide-scrollbars'];
  if (NOGPU) args.unshift('--disable-gpu');
  const ch = spawn(CHROME, args, { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        const evq = [];
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          else if (o.method) evq.push(o);
        });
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
  // 打开前三关游戏本体
  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1' });
  await new Promise(r => setTimeout(r, 9000));

  const probe = await ev(`JSON.stringify(window.__kioskGameState?window.__kioskGameState():null)`);
  console.log('state =', (probe || '').slice(0, 120));

  // 连按空格 → 跳过技能/教学浮层，直到真正进入 playing
  async function press() {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  }
  let sceneNow = '';
  for (let i = 0; i < 16; i++) {
    sceneNow = await ev(`(window.__kioskGameState?window.__kioskGameState().scene:'')`);
    if (sceneNow === 'playing') break;
    await press();
    await new Promise(r => setTimeout(r, 700));
  }
  console.log('scene after skip =', sceneNow);

  // 埋帧率采样器
  await ev(`(function(){
    window.__fpsLog = [];
    var last = 0, n = 0;
    function tick(t){ if(last){ window.__fpsLog.push(t - last); } last = t;
      if (window.__fpsLog.length < 400) requestAnimationFrame(tick); }
    requestAnimationFrame(tick);
    return 1;
  })()`);
  await new Promise(r => setTimeout(r, 4000));

  const stats = await ev(`(function(){
    var a = (window.__fpsLog||[]).slice(2);
    if (!a.length) return 'no frames';
    var s = a.slice().sort(function(x,y){return x-y;});
    var sum = 0; for (var i=0;i<a.length;i++) sum += a[i];
    var avg = sum / a.length;
    var p50 = s[Math.floor(s.length*0.5)], p90 = s[Math.floor(s.length*0.9)], p99 = s[Math.floor(s.length*0.99)];
    var over20 = a.filter(function(v){return v>20;}).length;
    var over33 = a.filter(function(v){return v>33;}).length;
    return JSON.stringify({frames:a.length,avgMs:+avg.toFixed(2),fps:+(1000/avg).toFixed(1),
      p50:+p50.toFixed(1),p90:+p90.toFixed(1),p99:+p99.toFixed(1),max:+s[s.length-1].toFixed(1),
      over20:over20,over33:over33});
  })()`);
  console.log('FRAME ' + TAG + ' → ' + stats);
  console.log('canvas =', await ev(`JSON.stringify([].map.call(document.querySelectorAll('canvas'),function(c){return c.width+'x'+c.height+' css='+c.clientWidth+'x'+c.clientHeight;}))`));

  // 逐帧耗时归因：Profiler 采样 3s
  await send('Profiler.enable');
  await send('Profiler.setSamplingInterval', { interval: 200 });
  await send('Profiler.start');
  await new Promise(r => setTimeout(r, 3000));
  const pr = await send('Profiler.stop');
  const prof = pr.result && pr.result.profile;
  if (prof) {
    const byId = new Map();
    (prof.nodes || []).forEach(n => byId.set(n.id, n));
    const self = new Map();
    const total = (prof.samples || []).length || 1;
    const counts = new Map();
    (prof.samples || []).forEach(id => counts.set(id, (counts.get(id) || 0) + 1));
    counts.forEach((c, id) => {
      const n = byId.get(id); if (!n) return;
      const cf = n.callFrame || {};
      const key = (cf.functionName || '(anon)') + ' @' + String(cf.url || '').split('/').pop() + ':' + (cf.lineNumber + 1);
      self.set(key, (self.get(key) || 0) + c);
    });
    const arr = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
    console.log('--- self time top (samples=' + total + ', 3s) ---');
    arr.forEach(([k, v]) => console.log('  ' + (100 * v / total).toFixed(1) + '%  ' + v + '  ' + k));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const out = path.join(DIR, TAG + '.png');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('shot', out);
  ch.kill();
  try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

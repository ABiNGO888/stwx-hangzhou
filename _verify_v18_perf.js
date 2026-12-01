// v18 性能验收：后台九龙是否休眠 / 前三关是否 60fps / 帧预算兜底是否待命
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9417;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const W = Number(process.argv[2] || 1920);
const H = Number(process.argv[3] || 1080);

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
SRV.listen(8907, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

let pass = 0, fail = 0;
function ok(c, msg, extra) {
  if (c) { pass++; console.log('  PASS ' + msg + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL ' + msg + (extra ? '  [' + extra + ']' : '')); }
}

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v18perf'),
    '--window-size=' + W + ',' + H, '--hide-scrollbars',
    'http://127.0.0.1:8907/dian3.html?nosw=1'], { stdio: 'ignore' });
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
  // 等九龙后台预加载 ready
  let preState = '';
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 500));
    preState = await ev(`(function(){var s=window.__dian3.preloadState();return s.state;})()`);
    if (preState === 'ready') break;
  }
  console.log('== 1. 选关页：后台九龙应休眠');
  ok(preState === 'ready', '九龙后台预加载完成', preState);
  await new Promise(r => setTimeout(r, 1200));
  const sleepPick = await ev(`(function(){var f=document.getElementById('preloadFrame');var w=f&&f.contentWindow;return w? (w.__jlSleeping===true):'nowin';})()`);
  ok(sleepPick === true, '选关页时九龙 __jlSleeping=true（后台不重绘）', String(sleepPick));
  const jv = await ev(`(function(){var f=document.getElementById('preloadFrame');return f?f.src:'';})()`);
  ok(/jv=\d+/.test(jv), '九龙 URL 带缓存破除参数 jv', jv.slice(-40));

  console.log('== 2. 选左卡 → 前三关：九龙仍睡 / 前三关正常绘制');
  await ev(`window.__dian3.setAngle(-window.__d3Hero.amplitude())`);
  await new Promise(r => setTimeout(r, 200));
  async function space() {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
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
  const mid = JSON.parse(await ev(`JSON.stringify({
    scene: (function(){var w=document.getElementById('gameFrame').contentWindow; return w&&w.__kioskGameState?w.__kioskGameState().scene:'';})(),
    l4Sleep: (function(){var f=document.getElementById('preloadFrame');var w=f&&f.contentWindow;return w?(w.__jlSleeping===true):'nowin';})(),
    preSuppressed: (function(){var w=document.getElementById('gameFrame').contentWindow;return w?w.__kioskDrawSuppressed===true:'nowin';})(),
    perf: (function(){var w=document.getElementById('gameFrame').contentWindow;return w&&w.__perfInfo?w.__perfInfo():null;})()
  })`));
  ok(mid.scene === 'playing', '前三关进入 playing', mid.scene);
  ok(mid.l4Sleep === true, '玩前三关时九龙仍是休眠态', String(mid.l4Sleep));
  ok(mid.preSuppressed === false, '台前的前三关没有被停画', String(mid.preSuppressed));

  console.log('== 3. 帧率实测（4s）');
  await ev(`(function(){
    var w = document.getElementById('gameFrame').contentWindow;
    w.__fpsLog = []; var last = 0;
    function tick(t){ if(last) w.__fpsLog.push(t-last); last=t; if(w.__fpsLog.length<500) w.requestAnimationFrame(tick); }
    w.requestAnimationFrame(tick); return 1;
  })()`);
  await new Promise(r => setTimeout(r, 4200));
  const stats = await ev(`(function(){
    var w = document.getElementById('gameFrame').contentWindow;
    var a = (w.__fpsLog||[]).slice(2); if(!a.length) return 'none';
    var s=a.slice().sort(function(x,y){return x-y;}); var sum=0; for(var i=0;i<a.length;i++) sum+=a[i];
    var avg=sum/a.length;
    return JSON.stringify({n:a.length,avgMs:+avg.toFixed(2),fps:+(1000/avg).toFixed(1),
      p50:+s[Math.floor(s.length*.5)].toFixed(1),p90:+s[Math.floor(s.length*.9)].toFixed(1),
      over20:a.filter(function(v){return v>20;}).length});
  })()`);
  console.log('   FPS =', stats);
  const fps = JSON.parse(stats);
  ok(fps.fps >= 55, '前三关实测 ≥55fps', stats);

  console.log('== 4. 帧预算兜底待命 / 未误触发');
  const perf = await ev(`JSON.stringify((function(){var w=document.getElementById('gameFrame').contentWindow;return w.__perfInfo?w.__perfInfo():null;})())`);
  console.log('   perf =', perf);
  const P = JSON.parse(perf);
  ok(P && P.govActive === true, '帧预算兜底处于值守状态（未被 ?q= 锁档）', P && String(P.govActive));
  ok(P && P.qualityScale === 1, '帧率达标时画布保持满档（不误降分辨率）', P && String(P.qualityScale));

  console.log('== 5. 唤醒九龙（模拟切到右卡）→ 应恢复绘制');
  await ev(`(function(){
    var w = document.getElementById('preloadFrame').contentWindow;
    w.postMessage({source:'jiulong-host',command:'dom-wake'},'*'); return 1;
  })()`);
  await new Promise(r => setTimeout(r, 600));
  const woke = await ev(`(function(){var w=document.getElementById('preloadFrame').contentWindow;return w.__jlSleeping===false;})()`);
  ok(woke === true, '收到 dom-wake 后九龙恢复渲染', String(woke));

  ch.kill();
  try { SRV.close(); } catch (e) {}
  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

// v52 验收：九龙首页封面曲 / 游戏关卡曲音量各 +0.05（.42→.47 / .32→.37）
//   node _verify_v52.js → 期望 === V52 VERIFY PASS (n/n) ===
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9519, WEB = 9019;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const s = +rg[1], e = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + s + '-' + e + '/' + size, 'Content-Length': e - s + 1 }); fs.createReadStream(f, { start: s, end: e }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size }); fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  ← ' + JSON.stringify(x) : '')); } }

const jl = fs.readFileSync(path.join(DIR, 'jiulong.html')).toString('utf8');
const src = fs.readFileSync(path.join('..', '最后关卡-九龙救白蛇', '九龙救白蛇_v0.34', 'game.js'), 'utf8');
const d3 = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');

console.log('\n[A] 静态：BGM 音量常量与版本');
ok('源码 BGM_VOL = cover .47 / game .37', src.indexOf('const BGM_VOL={cover:.47,game:.37};') > 0);
ok('48MB 包内嵌脚本同步', jl.indexOf('const BGM_VOL={cover:.47,game:.37};') > 0);
ok('旧音量 .42/.32 已不在', jl.indexOf('const BGM_VOL={cover:.42,game:.32};') < 0 && src.indexOf('const BGM_VOL={cover:.42,game:.32};') < 0);
ok('九龙缓存键 jv=52bgmvol', d3.indexOf('jv=52bgmvol') > 0);
ok('sw.js 首行 V52 标记', /^\s*\/\/\s*\[D3-V52-BGM-VOL\]/.test(sw));

(async () => {
  const prof = path.join(DIR, 'cdp_v52');
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await gj('/json/version'); break; } catch (e) { await sleep(200); } }
  const tabs = await gj('/json/list');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.on('open', r));
  let id = 0; const waiters = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; waiters.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  const bgm = async () => {
    const raw = await ev('(function(){try{return JSON.stringify(window.JiulongGame.debugBgm());}catch(e){return JSON.stringify({err:String(e)});}})()');
    try { return JSON.parse(raw); } catch (e) { console.log('   [bgm raw] ' + JSON.stringify(raw)); return { volume: 0, name: '' }; }
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });

  // 不带 embed/l4fill → homeMusicArmed=true，首页自动起封面曲
  await send('Page.navigate', { url: 'http://127.0.0.1:' + WEB + '/jiulong.html?nosw=1&embed=1&jv=52bgmvol' });
  for (let i = 0; i < 800; i++) {
    await sleep(300);
    if (i % 100 === 0) console.log('   [load] i=' + i + ' href=' + await ev('String(location.href)') + ' jl=' + await ev('typeof window.JiulongGame'));
    if (await ev('!!(window.JiulongGame&&window.JiulongGame.debugBgm)') === true) break;
  }
  console.log('   [ready] jl=' + await ev('typeof window.JiulongGame') + ' fn=' + await ev('typeof (window.JiulongGame||{}).debugBgm'));
  // 嵌入态要等宿主 home-visible 才起封面曲（直接打开会被 jiulong.html 守卫重定向到 index.html）
  await ev("window.postMessage({source:'jiulong-host',command:'home-visible'},'*');1");
  console.log('\n[B] 动态：首页封面曲');
  let b = null;
  for (let i = 0; i < 40; i++) { await sleep(250); b = await bgm(); if (b.name === 'cover' && b.volume > 0.46) break; }
  console.log('   ' + JSON.stringify(b));
  ok('★封面曲在播且淡入到 0.47', b.name === 'cover' && b.playing === true && Math.abs(b.volume - 0.47) < 0.012, b);
  ok('封面曲没有调到过大（≤0.5）', b.volume <= 0.5, b.volume);
  ok('封面曲确实有音频解码（不是哑源）', b.ready >= 2 && b.dur > 0, [b.ready, b.dur]);

  console.log('\n[C] 动态：游戏关卡曲');
  await ev("window.postMessage({source:'jiulong-host',command:'start'},'*');1");
  for (let i = 0; i < 60; i++) { await sleep(120); if (await ev("String((window.JiulongGame.getState()||{}).phase)") === 'cinema') break; }
  for (let i = 0; i < 20; i++) { await sleep(120); const ph = await ev("String((window.JiulongGame.getState()||{}).phase)"); if (ph === 'cinema') break; }
  if (await ev("String((window.JiulongGame.getState()||{}).phase)") === 'cinema') {
    for (let i = 0; i < 100; i++) {
      await ev('window.JiulongGame.advanceCinemaSkip();1'); await sleep(140);
      const ph = await ev("String((window.JiulongGame.getState()||{}).phase)"); if (ph === 'select') break;
    }
  }
  b = null;
  for (let i = 0; i < 40; i++) { await sleep(250); b = await bgm(); if (b.name === 'game' && b.volume > 0.36) break; }
  console.log('   ' + JSON.stringify(b));
  ok('★关卡曲淡入到 0.37', b.name === 'game' && Math.abs(b.volume - 0.37) < 0.012, b);
  ok('关卡曲没有调到过大（≤0.4）', b.volume <= 0.4, b.volume);
  ok('关卡曲循环播放', b.loop === true && b.playing === true, [b.loop, b.playing]);

  ch.kill(); SRV.close();
  console.log('\n=== V52 VERIFY PASS (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

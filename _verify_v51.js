// v51 验收：选关页音效（钟摆滴答 / 选卡 / JUMP / 进九龙 / 进前三关）
//   node _verify_v51.js → 期望 === V51 VERIFY PASS (n/n) ===
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9517, WEB = 9017;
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

const d3 = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
const A = path.join(DIR, 'res_core', 'audio');

console.log('\n[A] 静态：素材与触发点');
for (const f of ['JUMP.mp3', '进入音效.mp3', '选择音效.mp3', 'pendulum_tick.wav', 'pendulum_tock.wav']) {
  const p = path.join(A, f);
  ok('素材在 ' + f, fs.existsSync(p) && fs.statSync(p).size > 1000, fs.existsSync(p) ? fs.statSync(p).size : 0);
}
ok('playD3Sfx 复用 Audio 元素并带静音起播兜底', d3.indexOf('function playD3Sfx(file, vol, rate)') > 0 && d3.indexOf("a.muted = true;") > 0);
ok('钟摆两端各响一声（tick/tock 交替）', d3.indexOf('pendulumTick(a < 0)') > 0 && d3.indexOf("toLeft ? 'pendulum_tock.wav' : 'pendulum_tick.wav'") > 0);
ok('选卡瞬间播选择音效 + JUMP', d3.indexOf("playD3Sfx('选择音效.mp3', 0.72);") > 0 && d3.indexOf("playD3Sfx('JUMP.mp3', 0.82);") > 0);
ok('进九龙播进入音效', d3.indexOf("playD3Sfx('进入音效.mp3', 0.78);") > 0);
ok('进前三关补播选择音效', d3.indexOf("if (Date.now() - _pickSfxAt > 1400) playD3Sfx('选择音效.mp3', 0.72);") > 0);
ok('调试探针 sfxState 已暴露', d3.indexOf('sfxState: function ()') > 0);
ok('dian3.html 引用 dian3.js?v>=50', (function () { const m = /dian3\.js\?v=(\d+)/.exec(html); return !!m && Number(m[1]) >= 50; })(), (html.match(/dian3\.js\?v=\d+/) || [''])[0]);
ok('sw.js 保留 V51 标记（回退保护）', sw.indexOf('[D3-V51-PICK-SFX]') > 0 && /^\s*\/\/\s*\[D3-V(4[6-9]|5[0-9])-/.test(sw));

(async () => {
  const prof = path.join(DIR, 'cdp_v51');
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await gj('/json/version'); break; } catch (e) { await sleep(200); } }
  const tabs = await gj('/json/list');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.on('open', r));
  let id = 0; const waiters = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; waiters.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });

  const U = 'http://127.0.0.1:' + WEB + '/dian3.html?sid=V51TEST&nosw=1';
  const openPick = async () => {
    await send('Page.navigate', { url: U });
    for (let i = 0; i < 160; i++) { await sleep(250); if (await ev('!!(window.__dian3&&window.__dian3.sfxState)') === true) break; }
    await ev('(function(){try{document.body.focus({preventScroll:true});window.focus();}catch(e){}return 1;})()');
    return await ev('JSON.stringify(window.__dian3.sfxState())');
  };

  console.log('\n[B] 动态：钟摆滴答');
  const s0 = JSON.parse(await openPick());
  ok('开局日志为空（干净起点）', s0.log.length === 0, s0.log);
  await sleep(3600);   // 摆周期约 2.4s，两端各响一次
  const s1 = JSON.parse(await ev('JSON.stringify(window.__dian3.sfxState())'));
  const names = s1.log.map(x => x.f);
  console.log('   摆动 3.6s 音频日志：' + JSON.stringify(names));
  ok('★摆到左端响 pendulum_tock.wav', names.indexOf('pendulum_tock.wav') >= 0, names);
  ok('★摆到右端响 pendulum_tick.wav', names.indexOf('pendulum_tick.wav') >= 0, names);
  ok('钟摆声不是一直连响（有间隔）', s1.log.filter(x => x.f.indexOf('pendulum') === 0).length <= 4, s1.log.length);

  console.log('\n[C] 动态：真实按空格选卡 → 选择音 + JUMP');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await sleep(90);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await sleep(600);
  const s2 = JSON.parse(await ev('JSON.stringify({s:window.__dian3.sfxState(),r:window.__dian3.state()})'));
  const n2 = s2.s.log.map(x => x.f);
  console.log('   按空格后音频日志：' + JSON.stringify(n2));
  ok('★选卡播选择音效.mp3', n2.indexOf('选择音效.mp3') >= 0, n2);
  ok('★翻滚跳入播 JUMP.mp3', n2.indexOf('JUMP.mp3') >= 0, n2);
  ok('选卡确实进入关卡（run.active）', s2.r.active === true, s2.r);

  console.log('\n[D] 动态：右卡进九龙 → 进入音效');
  await openPick();   // 重开一局清状态
  await ev('window.__dian3.choose("R");1');
  for (let i = 0; i < 80; i++) {
    await sleep(300);
    const st = JSON.parse(await ev('JSON.stringify(window.__dian3.sfxState())'));
    if (st.log.some(x => x.f === '进入音效.mp3')) break;
  }
  const s3 = JSON.parse(await ev('JSON.stringify({s:window.__dian3.sfxState(),w:window.__dian3.warpState(),l:window.__dian3.l4Phase()})'));
  const n3 = s3.s.log.map(x => x.f);
  console.log('   进九龙音频日志：' + JSON.stringify(n3));
  console.log('   穿越状态：' + JSON.stringify(s3.w) + '  九龙阶段=' + s3.l);
  ok('★进九龙播进入音效.mp3', n3.indexOf('进入音效.mp3') >= 0, n3);
  ok('右卡确实走了穿越并停在九龙', s3.w.ended === true || s3.l === 'intro', [s3.w.ended, s3.l]);

  ch.kill(); SRV.close();
  console.log('\n=== V51 VERIFY PASS (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

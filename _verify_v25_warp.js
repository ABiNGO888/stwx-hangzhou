// v25 验收：右卡（九龙救白蛇）进场顺序 =
//   ① 穿越影片【有声】完整播完（不静音、不跳段、不可快进）
//   ② 播完 -> 露出第四关首页（phase=intro），且不会自动开局（等 2.5s 仍是 intro）
//   ③ 玩家按空格（= 大屏按钮）后才正式进入游戏（phase 离开 intro）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9482, WEB = 8978;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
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
let pass = 0, fail = 0;
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m + (v !== undefined ? '  [' + v + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (v !== undefined ? '  [' + v + ']' : '')); } };

(async () => {
  // 不加 --mute-audio：要验音频解码字节真的在涨（= 影片在出声，不是被静音轨放空）
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v25warp'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', 'http://127.0.0.1:' + WEB + '/dian3.html?nosw=1&kiosk=dian3'], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 280000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }

  const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, name), Buffer.from(s.result.data, 'base64')); };
  const key = async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(120);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  };

  // 等九龙后台预加载就绪（46MB，本地约 5~15s）
  let pre = null;
  for (let i = 0; i < 80; i++) {
    const s = JSON.parse(await ev(`JSON.stringify(window.__dian3.preloadState())`) || '{}');
    pre = s;
    if (s.state === 'ready') break;
    await sleep(500);
  }
  console.log('== 预加载：' + JSON.stringify(pre));
  ok(pre && pre.state === 'ready', '九龙后台实例已就绪', pre && pre.state);

  console.log('== 选右卡（九龙救白蛇）');
  await ev(`window.__dian3.setAngle(28)`);
  await sleep(220);
  await key();                     // 真实按键（可信手势，与现场一致）

  // 等穿越层出现
  let w = null;
  for (let i = 0; i < 40; i++) {
    w = JSON.parse(await ev(`JSON.stringify(window.__dian3.warpState())`) || '{}');
    if (w.active) break;
    await sleep(150);
  }
  console.log('  warp 起播：' + JSON.stringify(w));
  ok(!!(w && w.active), '穿越影片已起播', w && w.t + 's / ' + w.dur + 's');
  ok(!!(w && w.muted === false), '影片【不是静音】状态（带声音播放）', 'muted=' + (w && w.muted) + ' volume=' + (w && w.volume));
  ok(!!(w && w.dur > 8), '片长正常（≥8s，不是坏片）', w && w.dur + 's');

  // 播放中段：画面 + 音频解码字节
  await sleep(2200);
  const mid = JSON.parse(await ev(`JSON.stringify(window.__dian3.warpState())`) || '{}');
  console.log('  中段：' + JSON.stringify(mid));
  ok(mid.t > 1.5 && mid.t < mid.dur, '进度在推进（真的在播）', mid.t + '/' + mid.dur);
  ok(mid.audioBytes > 0, '音频真的被解码（= 有声音，不是空轨/静音）', 'audioBytes=' + mid.audioBytes);
  ok(await ev(`(function(){var w=document.getElementById('warp');return w&&w.classList.contains('on');})()`), '穿越层覆盖全屏', null);
  await shot('v25_warp_playing.png');

  // 影片期间按键：不可快进
  const before = JSON.parse(await ev(`JSON.stringify(window.__dian3.warpState())`) || '{}');
  await key();
  await sleep(250);
  const after = JSON.parse(await ev(`JSON.stringify(window.__dian3.warpState())`) || '{}');
  ok(after.active === true && after.t >= before.t - 0.2, '影片期间按键不会快进/跳过', before.t + ' → ' + after.t);

  // 等影片完整播完
  let maxT = 0, everMuted = false, endW = null;
  for (let i = 0; i < 120; i++) {
    const s = JSON.parse(await ev(`JSON.stringify(window.__dian3.warpState())`) || '{}');
    if (s.muted) everMuted = true;
    if (s.t > maxT) maxT = s.t;
    if (!s.active) { endW = s; break; }
    await sleep(200);
  }
  ok(!!endW, '影片已结束并切台（不是 45s 兜底）', 'maxT=' + maxT + 's');
  ok(maxT >= (mid.dur || 10) - 0.8, '影片【完整播完】才切台（没被截断）', maxT + '/' + mid.dur);
  ok(!everMuted, '全程没有退回静音（没有降级）', 'everMuted=' + everMuted);

  // 播完 -> 第四关首页
  await sleep(900);
  const ph1 = await ev(`window.__dian3.l4Phase()`);
  console.log('== 影片结束后的九龙阶段：' + ph1);
  ok(ph1 === 'intro', '停在第四关首页（phase=intro）', ph1);
  ok(await ev(`(function(){var g=document.getElementById('game');return g&&g.classList.contains('on');})()`), '游戏层已切到台前', null);
  await shot('v25_l4_cover.png');

  // 关键：不按任何键，2.5s 后仍然是首页（旧版这里会被自动点击开局）
  await sleep(2500);
  const ph2 = await ev(`window.__dian3.l4Phase()`);
  ok(ph2 === 'intro', '2.5s 内没有自动开局（首页会一直等玩家）', ph2);
  const st = await ev(`(function(){try{var w=document.getElementById('preloadFrame').contentWindow;return JSON.stringify(w.JiulongGame.debugIdle());}catch(e){return '{}';}})()`);
  let stO = {}; try { stO = JSON.parse(st); } catch (e) {}
  ok(stO.startVisible === true, '首页的「开始」按钮/封面可见', 'startVisible=' + stO.startVisible);

  // 按空格（大屏按钮）→ 才正式进入游戏
  await key();
  let ph3 = 'intro';
  for (let i = 0; i < 16; i++) {
    await sleep(200);
    ph3 = await ev(`window.__dian3.l4Phase()`);
    if (ph3 && ph3 !== 'intro') break;
  }
  ok(ph3 !== 'intro', '按键后才正式进入游戏（phase 离开 intro）', ph3);
  await sleep(1200);
  await shot('v25_l4_started.png');

  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})();

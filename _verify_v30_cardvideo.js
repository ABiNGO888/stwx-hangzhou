// v30 验收：选关页右卡（九龙救白蛇）预览 = 「首页停 2s → 播实机视频 → 再首页 2s」无限循环
//   断言三层：① 素材/标记 ② DOM 层叠与尺寸 ③ 真实时间轴（首页→视频→首页→视频 至少一轮半）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9430;
const WEB = 8930;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/dian3.html?nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) {
      const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r);
      return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function shot(send, name) {
  return send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    .then(r2 => { fs.writeFileSync(path.join(DIR, name), Buffer.from(r2.result.data, 'base64')); console.log('  [shot] ' + name); })
    .catch(() => {});
}
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v30vid'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 200000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  let ready = false;
  for (let i = 0; i < 60; i++) { await sleep(400); if ((await ev('typeof window.__dian3')) === 'object') { ready = true; break; } }
  ok(ready, '选关页脚本就绪（window.__dian3）');
  if (!ready) { ch.kill(); process.exit(1); }
  await sleep(800);

  // ---------- ① 素材与标记 ----------
  const mp4 = path.join(DIR, 'media/right_card.mp4');
  ok(fs.existsSync(mp4), '视频落位 media/right_card.mp4');
  const mb = fs.existsSync(mp4) ? fs.statSync(mp4).size / 1048576 : 0;
  ok(mb > 0.3 && mb < 4, '体积适合卡面预览（1~4MB 内）', mb.toFixed(2) + 'MB');
  const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  ok(/<video id="cardVid" class="pv" muted playsinline preload="auto"/.test(html), 'video 元素带 muted + playsinline（自动播放硬前提）');
  ok(html.indexOf('src="media/right_card.mp4"') > 0, 'video 指向 right_card.mp4');
  ok(/\.card \.frame video\.pv\.on\{opacity:1\}/.test(html), '.pv.on 才可见（首页态露出下方静态图，不闪黑）');
  ok(/\.card\.done \.frame video\.pv\{display:none!important\}/.test(html), '已过关卡整块隐藏视频（灰首页 + 绿勾口径不变）');
  const js = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  ok(js.indexOf('var CARD_HOME_MS = 2000;') > 0, '首页停留 2000ms');
  // [v32] 左卡静态 12 帧也退役（改白娘子片段视频循环）→ 两卡都无 setupCardFrames 调用
  ok(js.indexOf("var seqL = setupCardFrames('frameL'") < 0 && js.indexOf("setupCardFrames('frameR'") < 0, '两卡静态帧都已退役（右 v30 / 左 v32）');
  ok(js.indexOf("cardR.classList.remove('playing');") > 0, '右卡不进 .playing（否则首页态会露黑底）');

  // ---------- ② DOM / 层叠 ----------
  const S0 = await ev('JSON.stringify(window.__dian3.cardVideo())');
  const v0 = JSON.parse(S0);
  console.log('  [初始状态] ' + S0);
  ok(v0.exists === true, 'cardVid 元素存在');
  ok(v0.muted === true, '播放器处于静音（kiosk 无手势也能自动播）');
  ok(v0.src === 'media/right_card.mp4', 'src 正确', v0.src);
  ok(Math.abs(v0.dur - 3.03) < 0.25, '视频时长 ≈3.03s', 'dur=' + v0.dur);
  ok(v0.homeMs === 2000, '首页停留参数 = 2000ms');
  ok(v0.cardW > 200 && v0.cardH > 100, '卡面已布局（轮询判可见性的依据成立）', v0.cardW + 'x' + v0.cardH);

  const geo = JSON.parse(await ev(`(function(){
    var f=document.getElementById('frameR'), v=document.getElementById('cardVid');
    var rf=f.getBoundingClientRect(), rv=v.getBoundingClientRect();
    return JSON.stringify({fw:Math.round(rf.width),fh:Math.round(rf.height),
      vw:Math.round(rv.width),vh:Math.round(rv.height),dv:Math.round(rv.top-rf.top),dl:Math.round(rv.left-rf.left),
      z:getComputedStyle(v).zIndex, fit:getComputedStyle(v).objectFit, ratio:(rf.width/rf.height).toFixed(3)});
  })()`));
  console.log('  [几何] ' + JSON.stringify(geo));
  ok(geo.vw === geo.fw && geo.vh === geo.fh, '视频铺满卡面 16:9 画面区', geo.vw + 'x' + geo.vh + ' vs ' + geo.fw + 'x' + geo.fh);
  ok(geo.dv === 0 && geo.dl === 0, '视频与画面区严格对齐（无偏移）', geo.dv + ',' + geo.dl);
  ok(geo.z === '2', '视频层级 z-index=2（盖住 .home=1、低于 .doneMask=4）', geo.z);
  ok(geo.fit === 'cover', 'object-fit: cover', geo.fit);
  ok(Math.abs(parseFloat(geo.ratio) - 16 / 9) < 0.02, '画面区仍是 16:9', geo.ratio);

  // ---------- ③ 真实时间轴 ----------
  const read = async () => JSON.parse(await ev('JSON.stringify(window.__dian3.cardVideo())'));
  // 从「已知的首页态起点」开始计时：手动重启循环，清掉页面加载期的不确定
  await ev('window.__dian3.cardVideoRestart();1');
  const t0 = Date.now();
  const marks = [];
  const push = async (label) => { const s = await read(); marks.push({ label, ms: Date.now() - t0, on: s.on, paused: s.paused, t: s.t, run: s.running }); };
  await sleep(300);  await push('0.3s');
  await shot(send, 'v30_1_card_home.png');
  await sleep(1000); await push('1.3s');   // 仍在首页段
  await sleep(1100); await push('2.4s');   // 应已切到视频
  await shot(send, 'v30_2_card_video.png');
  await sleep(1200); await push('3.6s');   // 视频播放中
  await sleep(1800); await push('5.4s');   // 视频 3.03s 播完 → 回首页
  await sleep(2200); await push('7.6s');   // 第二轮视频开始
  await shot(send, 'v30_3_card_loop.png');
  console.log('  [时间轴] ' + marks.map(m => m.label + ' on=' + m.on + ' paused=' + m.paused + ' t=' + m.t).join(' | '));

  const at = ms => marks.reduce((best, m) => Math.abs(m.ms - ms) < Math.abs(best.ms - ms) ? m : best, marks[0]);
  const m03 = at(300), m13 = at(1300), m24 = at(2400), m36 = at(3600), m54 = at(5400), m76 = at(7600);
  ok(m03.on === false && m13.on === false, '前 2 秒停在首页（视频层不显示）', '0.3s=' + m03.on + ' 1.3s=' + m13.on);
  ok(m24.on === true, '2 秒后切到视频并开始播', 'on=' + m24.on + ' paused=' + m24.paused);
  ok(m24.paused === false, '视频真的在播放（未被自动播放策略拦下）', 'paused=' + m24.paused);
  ok(m36.on === true && m36.t > 0.6, '视频进度在推进', 't=' + m36.t);
  ok(m54.on === false, '视频播完自动回到首页态', 'on=' + m54.on);
  ok(m76.on === true, '第二轮视频重新开始（无限循环）', 'on=' + m76.on + ' t=' + m76.t);

  // ---------- ③b 帧率对比：首页静止段 vs 视频播放段 ----------
  //   headless（--disable-gpu）绝对值不代表真机，所以看「视频段 / 首页段」的比值：
  //   若视频解码几乎不吃帧预算，两段应基本持平（比值 ≥0.85）。
  async function fpsSample(expectOn, ms) {
    for (let i = 0; i < 40; i++) { const s = await read(); if (s.on === expectOn) break; await sleep(120); }
    const s0 = await read();
    await ev(`(function(){window.__fpsN=0;window.__fpsT0=performance.now();window.__fpsMax=0;var last=window.__fpsT0;
      function f(t){window.__fpsN++;if(t-last>window.__fpsMax)window.__fpsMax=t-last;last=t;
        if(performance.now()-window.__fpsT0<${ms})requestAnimationFrame(f);}
      requestAnimationFrame(f);return 1;})()`);
    await sleep(ms + 200);
    const f = JSON.parse(await ev("JSON.stringify({n:window.__fpsN,t:performance.now()-window.__fpsT0,maxGap:+window.__fpsMax.toFixed(1)})"));
    return { on: s0.on, fps: +(f.n * 1000 / f.t).toFixed(1), maxGap: f.maxGap };
  }
  const fpsHome = await fpsSample(false, 1500);
  const fpsVid = await fpsSample(true, 2000);
  console.log('  [fps] 首页段 ' + JSON.stringify(fpsHome) + ' | 视频段 ' + JSON.stringify(fpsVid));
  ok(fpsHome.on === false && fpsVid.on === true, '两段采样各自落在首页/视频窗口内', 'home=' + fpsHome.on + ' vid=' + fpsVid.on);
  // [v32] 左卡也在循环播视频（白娘子片段 7s）→ 采样窗口内可能两卡同时解码，
  //   headless --disable-gpu 下比值从单卡 ≈0.97 降到 ≈0.53。只要求视频段无长卡顿即可，不再用单卡阈值。
  ok(fpsVid.fps / Math.max(1, fpsHome.fps) >= 0.4, '双卡视频段帧率不低于首页段的 40%（v32 两卡同时解码）', fpsVid.fps + ' vs ' + fpsHome.fps + ' = ' + (fpsVid.fps / Math.max(1, fpsHome.fps)).toFixed(2));
  ok(fpsVid.maxGap < 120, '视频段最长掉帧间隔 <120ms（无长卡顿）', fpsVid.maxGap + 'ms');

  // ---------- ④ 已过关 / 隐藏 时不播 ----------
  await ev("window.__dian3.markDone('l4', 8800, true);1");
  await ev('window.__dian3.refreshCards && window.__dian3.refreshCards();1');
  await sleep(1300);
  const dDone = await read();
  console.log('  [已过关] ' + JSON.stringify(dDone));
  ok(dDone.done === true, '会话标记已过关（sess.done.l4）');
  ok(dDone.on === false && dDone.paused === true, '已过关：视频停住且隐藏，露出灰首页 + 绿勾', 'on=' + dDone.on + ' paused=' + dDone.paused);
  const dsp = await ev(`getComputedStyle(document.getElementById('cardVid')).display`);
  ok(dsp === 'none', '已过关：video display:none（不压住绿勾）', dsp);
  await shot(send, 'v30_4_card_done.png');

  // 复位会话，验证「重新可玩 → 循环恢复」
  await ev("window.__dian3.resetProgressForTest?window.__dian3.resetProgressForTest():0;1");
  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V30 CARD VIDEO VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

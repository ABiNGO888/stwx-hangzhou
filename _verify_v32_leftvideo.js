// v32 验收：选关页左卡（超级舌阿蜥·前三关）预览 = 「首页停 2s → 播白娘子片段 7s → 再首页 2s」无限循环
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9432;
const WEB = 8932;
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v32vid'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 220000);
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
  const mp4 = path.join(DIR, 'media/left_card.mp4');
  ok(fs.existsSync(mp4), '视频落位 media/left_card.mp4');
  const mb = fs.existsSync(mp4) ? fs.statSync(mp4).size / 1048576 : 0;
  ok(mb > 0.2 && mb < 4, '体积适合卡面预览（0.2~4MB）', mb.toFixed(2) + 'MB');
  const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  ok(/<video id="cardVidL" class="pv" muted playsinline preload="auto"/.test(html), '左卡 video 元素带 muted + playsinline');
  ok(html.indexOf('src="media/left_card.mp4"') > 0, '左卡 video 指向 left_card.mp4');
  ok(/\.card \.frame video\.pv\.on\{opacity:1\}/.test(html), '.pv.on 才可见（首页态露出下方静态图，不闪黑）');
  ok(/\.card\.done \.frame video\.pv\{display:none!important\}/.test(html), '已过关卡整块隐藏视频（灰首页 + 绿勾口径不变）');
  const js = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  ok(js.indexOf('var CARD_HOME_MS = 2000;') > 0, '首页停留 2000ms');
  ok(js.indexOf("var seqL = setupCardFrames('frameL'") < 0 && js.indexOf("setupCardFrames('frameR'") < 0, '两张卡的静态游戏帧都已退役（v30 右 / v32 左）');
  ok(js.indexOf("cardL.classList.remove('playing');") > 0 && js.indexOf("cardR.classList.remove('playing');") > 0, '两卡都不进 .playing（否则首页态会露黑底）');
  ok(js.indexOf('cardVideoLeft: function ()') > 0, '左卡自检探针 cardVideoLeft 已挂载');

  // ---------- ② DOM / 层叠 ----------
  const v0 = JSON.parse(await ev('JSON.stringify(window.__dian3.cardVideoLeft())'));
  console.log('  [初始状态] ' + JSON.stringify(v0));
  ok(v0.exists === true, 'cardVidL 元素存在');
  ok(v0.muted === true, '播放器静音（kiosk 无手势也能自动播）');
  ok(v0.src === 'media/left_card.mp4', 'src 正确', v0.src);
  ok(Math.abs(v0.dur - 7.03) < 0.4, '视频时长 ≈7.03s', 'dur=' + v0.dur);
  ok(v0.homeMs === 2000, '首页停留参数 = 2000ms');
  ok(v0.cardW > 200 && v0.cardH > 100, '卡面已布局（轮询判可见性的依据成立）', v0.cardW + 'x' + v0.cardH);

  const geo = JSON.parse(await ev(`(function(){
    var f=document.getElementById('frameL'), v=document.getElementById('cardVidL');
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

  // ---------- ③ 真实时间轴（7s 视频：0-2 首页 / 2-9 视频 / 9-11 首页 / 11-18 第二轮） ----------
  const read = async () => JSON.parse(await ev('JSON.stringify(window.__dian3.cardVideoLeft())'));
  await ev('window.__dian3.cardVideoLeftRestart();1');
  const t0 = Date.now();
  const marks = [];
  const push = async (label) => { const s = await read(); marks.push({ label, ms: Date.now() - t0, on: s.on, paused: s.paused, t: s.t, run: s.running }); };
  await sleep(300);  await push('0.3s');
  await shot(send, 'v32_1_card_home.png');
  await sleep(1000); await push('1.3s');
  await sleep(1100); await push('2.4s');
  await shot(send, 'v32_2_card_video.png');
  await sleep(2500); await push('4.9s');
  await sleep(4000); await push('8.9s');
  await sleep(1500); await push('10.4s');
  await sleep(2400); await push('12.8s');
  await shot(send, 'v32_3_card_loop.png');
  console.log('  [时间轴] ' + marks.map(m => m.label + ' on=' + m.on + ' paused=' + m.paused + ' t=' + m.t).join(' | '));

  const at = ms => marks.reduce((best, m) => Math.abs(m.ms - ms) < Math.abs(best.ms - ms) ? m : best, marks[0]);
  const m03 = at(300), m13 = at(1300), m24 = at(2400), m49 = at(4900), m89 = at(8900), m104 = at(10400), m128 = at(12800);
  ok(m03.on === false && m13.on === false, '前 2 秒停在首页（视频层不显示）', '0.3s=' + m03.on + ' 1.3s=' + m13.on);
  ok(m24.on === true, '2 秒后切到白娘子片段并开始播', 'on=' + m24.on + ' paused=' + m24.paused);
  ok(m24.paused === false, '视频真的在播放（未被自动播放策略拦下）', 'paused=' + m24.paused);
  ok(m49.on === true && m49.t > 1.5, '视频进度持续推进', 't=' + m49.t);
  ok(m89.on === false, '7 秒视频播完自动回到首页态', 'on=' + m89.on);
  ok(m104.on === false, '首页再停 2 秒', 'on=' + m104.on);
  ok(m128.on === true, '第二轮视频重新开始（无限循环）', 'on=' + m128.on + ' t=' + m128.t);

  // ---------- ④ 已过关时不播 ----------
  await ev("window.__dian3.markDone('pre', 8800, true);1");
  await ev('window.__dian3.refreshCards && window.__dian3.refreshCards();1');
  await sleep(1300);
  const dDone = await read();
  console.log('  [已过关] ' + JSON.stringify(dDone));
  ok(dDone.done === true, '会话标记已过关（sess.done.pre）');
  ok(dDone.on === false && dDone.paused === true, '已过关：视频停住且隐藏，露出灰首页 + 绿勾', 'on=' + dDone.on + ' paused=' + dDone.paused);
  const dsp = await ev(`getComputedStyle(document.getElementById('cardVidL')).display`);
  ok(dsp === 'none', '已过关：video display:none（不压住绿勾）', dsp);
  await shot(send, 'v32_4_card_done.png');

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V32 LEFT CARD VIDEO VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

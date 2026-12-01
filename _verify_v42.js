// v42 验收（2026-11-30 用户）：「总分出来名次后请放彩带特效，特效完成后才能进入待机，
//   现在直接总分完就待机了，这不对太快了。」
//   v39 是 land() 里 startConfettiRain() 与 armAutoBack(3s) 同时起跑 → 彩带 3 秒就被掐断。
//   v42 改成三段式：① 彩带庆祝 CELEBRATE_MS（无倒计时）② 停撒+整层淡出 ③ 淡完才 armAutoBack。
// 断法：静态读源码 + 动态跑完整条链路（缩短庆祝时长把链路走完，量各段耗时）
// 用法：node _verify_v42.js → 期望「=== V42 VERIFY PASS (n/n) ===」，退出码 0
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9481, WEB = 8981;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const SRV = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, b) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': M[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
    res.end(b);
  });
});
SRV.listen(WEB, '127.0.0.1');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  \u2713 ' + name); }
  else { fail++; console.log('  \u274c ' + name + (extra !== undefined ? '  \u2190 ' + JSON.stringify(extra) : '')); }
}

const dian3Src = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const dian3Html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');

const fnBlock = (name) => {
  const i = dian3Src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  const j = dian3Src.indexOf('\n  function ', i + 10);
  return dian3Src.slice(i, j > 0 ? j : i + 4000);
};

// ---------- A. 静态 ----------
console.log('\n[A] 静态：land 不再直接起倒计时，改走彩带庆祝');
const landBlk = fnBlock('land');
ok('land() 调 startCelebration', /startCelebration\(/.test(landBlk));
ok('land() 不再直接调 armAutoBack', !/armAutoBack\(/.test(landBlk), landBlk.slice(0, 80));
ok('land() 也不再自己撒彩带（统一由 startCelebration 管）', !/startConfettiRain\(/.test(landBlk));

console.log('\n[B] 静态：三段式链路');
const cBlk = fnBlock('startCelebration');
ok('庆祝时长常量 CELEBRATE_MS = 6000', /CELEBRATE_MS\s*=\s*6000/.test(dian3Src));
ok('淡出时长常量 CONFETTI_FADE_MS = 700', /CONFETTI_FADE_MS\s*=\s*700/.test(dian3Src));
ok('startCelebration 里先撒彩带', /startConfettiRain\(\)/.test(cBlk));
ok('庆祝段结束会停撒（clearInterval(confRainTimer)）', /clearInterval\(confRainTimer\)/.test(cBlk));
ok('庆祝段结束会加 fade class 淡出', /classList\.add\('fade'\)/.test(cBlk));
ok('淡出结束才 armAutoBack', (function () {
  const iFade = cBlk.indexOf("add('fade')");
  const iArm = cBlk.indexOf('armAutoBack()');
  return iArm > 0 && iFade > 0 && iArm > iFade;
})());
ok('cancelCelebration 存在且清两个定时器', /function cancelCelebration[\s\S]{0,500}clearTimeout\(celebTimer\)/.test(dian3Src) && /clearTimeout\(celebFadeTimer\)/.test(dian3Src));
ok('resetResultView 收庆祝', /function resetResultView[\s\S]{0,600}cancelCelebration\(\)/.test(dian3Src));
ok('backToPick 收庆祝', /function backToPick[\s\S]{0,1200}cancelCelebration\(\)/.test(dian3Src));
ok('backToIdle 收庆祝', /function backToIdle[\s\S]{0,600}cancelCelebration\(\)/.test(dian3Src));
ok('stopConfettiRain 会一并摘掉 fade class', /function stopConfettiRain[\s\S]{0,400}remove\('fade'\)/.test(dian3Src));

console.log('\n[C] 静态：样式与版本');
ok('#lbConfetti 有 opacity 过渡', /#lbConfetti\{[\s\S]{0,300}transition:opacity/.test(dian3Html));
ok('#lbConfetti.fade 规则存在', /#lbConfetti\.fade\{opacity:0\}/.test(dian3Html));
ok('dian3.html 引用 dian3.js?v>=42（v42 三段式未被回退）', (function(){var m=/dian3\.js\?v=(\d+)/.exec(dian3Html);return !!m && Number(m[1])>=42;})());
ok('sw.js 保留 V42 标记（v43 起不是首行）', /\[D3-V42-CELEBRATE-BEFORE-IDLE\]/.test(swSrc));

// ---------- 动态 ----------
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v42verify'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);

  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          else if (o.method === 'Runtime.exceptionThrown') {
            const d = o.params.exceptionDetails || {};
            console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text));
          }
        });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => {
          const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
          if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || '');
          return r.result && r.result.result ? r.result.result.value : null;
        };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');

  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };

  for (let i = 0; i < 70; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame') && document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  const has = await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3 && document.getElementById('d3Frame').contentWindow.__dian3.setCelebrateMs)");
  if (has !== true) { ok('dian3 已加载 setCelebrateMs（v42 已部署到本地目录）', false); console.log('\n=== V42 VERIFY FAIL (' + pass + '/' + (pass + fail) + ') ==='); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(1); }

  const RS = "(function(){var W=document.getElementById('d3Frame').contentWindow;return JSON.stringify(W.__dian3.resultState());})()";
  const st = async () => { const raw = await ev(RS); try { return JSON.parse(raw); } catch (e) { return null; } };
  const layerOpen = async () => await ev("window.__d3LayerOpen?window.__d3LayerOpen():null");

  console.log('\n[D] 动态：把庆祝时长缩到 1500ms，跑完整条「庆祝→淡出→倒计时→待机」');
  await ev("String(document.getElementById('d3Frame').contentWindow.__dian3.setCelebrateMs(1500))");
  const SEC = 1500, FADE = 700;
  const t0 = Date.now();
  await ev("document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(1200,800,'verify_v42')");

  // 等榜落地 + 彩带开始撒
  let land1 = null;
  for (let i = 0; i < 140; i++) {
    await sleep(200);
    const s = await st();
    if (s && s.celebrating === true && s.confetti > 0) { land1 = s; break; }
  }
  ok('榜单落地即开始撒彩带（celebrating=true 且粒子>0）', !!land1, land1 && { celebrating: land1.celebrating, confetti: land1.confetti });
  if (!land1) { ch.kill(); try { SRV.close(); } catch (e) {} console.log('\n=== V42 VERIFY FAIL ==='); process.exit(1); }
  const tLand = Date.now();
  ok('★庆祝期间不显示自动返回倒计时', land1.autoBackOn === false, land1.autoBackOn);
  ok('庆祝时长参数已生效（1500ms）', land1.celebrateMs === 1500, land1.celebrateMs);
  await shot('v42_celebrate.png');

  // 庆祝中段：倒计时仍然不能出现
  await sleep(600);
  const mid = await st();
  ok('庆祝中段仍在撒彩带（粒子仍在增补）', mid.celebrating === true && mid.confetti > 0, { c: mid.confetti, cel: mid.celebrating });
  ok('庆祝中段没有回待机（弹层仍开着）', (await layerOpen()) === true);
  ok('庆祝中段仍不显示倒计时', mid.autoBackOn === false, mid.autoBackOn);

  // 等淡出段
  let fade = null;
  for (let i = 0; i < 40; i++) {
    await sleep(120);
    const s = await st();
    if (s && s.confettiFade === true) { fade = s; break; }
  }
  ok('庆祝结束进入淡出段（#lbConfetti.fade）', !!fade, fade && fade.confettiFade);
  ok('淡出段仍锁住回待机（celebrating 保持 true 直到粒子清空）', !!fade && fade.celebrating === true, fade && fade.celebrating);
  ok('★淡出时仍未起倒计时', !!fade && fade.autoBackOn === false, fade && fade.autoBackOn);
  const tFade = Date.now();
  if (land1) console.log('     庆祝段实测 = ' + (tFade - tLand) + 'ms（设定 ' + SEC + 'ms）');
  await shot('v42_fade.png');

  // 等倒计时出现
  let armed = null;
  for (let i = 0; i < 40; i++) {
    await sleep(120);
    const s = await st();
    if (s && s.autoBackOn === true) { armed = s; break; }
  }
  ok('★淡出完成后才起「3 秒自动返回」倒计时', !!armed && armed.autoBackLeft >= 1 && armed.autoBackLeft <= 3, armed && { on: armed.autoBackOn, left: armed.autoBackLeft });
  if (armed) console.log('     彩带清空后到倒计时出现 = ' + (Date.now() - tFade) + 'ms（淡出设定 ' + FADE + 'ms）');

  // 等回待机
  const tArm = Date.now();
  let closed = false;
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    if ((await layerOpen()) === false) { closed = true; break; }
  }
  const dt = Date.now() - tArm;
  ok('倒计时结束后回待机（弹层关闭）', closed, dt);
  ok('回待机耗时 2.4~5.5s（3 秒倒计时）', closed && dt >= 2400 && dt <= 5500, dt);
  const total = Date.now() - tLand;
  console.log('     全链路：彩带开始 → 回待机 = ' + total + 'ms（1.5s 庆祝 + 0.7s 淡出 + 3s 倒计时）');
  ok('★全链路包含庆祝+淡出+倒计时，不再「出分就待机」', total >= (SEC + FADE + 2400), total);

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('');
  if (fail === 0) { console.log('=== V42 VERIFY PASS (' + pass + '/' + (pass + fail) + ') ==='); process.exit(0); }
  console.log('=== V42 VERIFY FAIL (' + pass + '/' + (pass + fail) + ')，' + fail + ' 项不达标 ===');
  process.exit(1);
})();

// 线上 v42 实测：彩带庆祝 → 淡出 → 才回待机（默认 6s 庆祝时长，不缩短）
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9484;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR&nosw=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  \u2713 ' + n); } else { fail++; console.log('  \u274c ' + n + (x !== undefined ? '  \u2190 ' + JSON.stringify(x) : '')); } };

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v42live'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf('hangzhou-dian3') >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          else if (o.method === 'Runtime.exceptionThrown') { const d = o.params.exceptionDetails || {}; console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text)); }
        });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) { }
    await sleep(400);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) { } };

  for (let i = 0; i < 80; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  const ver = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var s=D.querySelector('script[src*=dian3\\\\.js]');return s?s.src:'';})()");
  console.log('线上脚本: ' + ver);
  ok('线上已是 dian3.js?v=42', /v=42/.test(String(ver)), ver);

  const RS = "JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.resultState())";
  const st = async () => { try { return JSON.parse(await ev(RS)); } catch (e) { return null; } };
  const layerOpen = async () => await ev("window.__d3LayerOpen?window.__d3LayerOpen():null");

  console.log('\n[1] 触发结算（总分 1860+1240）');
  await ev("document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(1860,1240,'v42live')");
  let s = null;
  for (let i = 0; i < 160; i++) { await sleep(200); s = await st(); if (s && s.celebrating && s.confetti > 0) break; }
  ok('榜落地即撒彩带', !!s && s.celebrating === true, s && { c: s.confetti });
  if (!s) { ch.kill(); process.exit(1); }
  const tLand = Date.now();
  ok('彩带粒子数 ≥80（改百分比定位后不再被裁）', s.confetti >= 80, s.confetti);
  ok('★庆祝期间无自动返回倒计时', s.autoBackOn === false, s.autoBackOn);
  ok('庆祝时长 6000ms', s.celebrateMs === 6000, s.celebrateMs);
  await sleep(1500); await shot('v42_live_celebrate.png');
  const mid = await st();
  ok('1.5s 后仍在庆祝、仍未回待机', mid.celebrating === true && (await layerOpen()) === true, { cel: mid.celebrating });

  console.log('[2] 等淡出段');
  let fade = null;
  for (let i = 0; i < 60; i++) { await sleep(200); const x = await st(); if (x && x.confettiFade) { fade = x; break; } }
  const tFade = Date.now() - tLand;
  ok('进入淡出段（#lbConfetti.fade）', !!fade, fade && fade.confettiFade);
  ok('庆祝段约 6s（5.5~8.5s）', tFade >= 5500 && tFade <= 8500, tFade);
  ok('淡出时仍未起倒计时', !!fade && fade.autoBackOn === false, fade && fade.autoBackOn);
  await shot('v42_live_fade.png');

  console.log('[3] 等倒计时 → 回待机');
  let armed = null;
  for (let i = 0; i < 60; i++) { await sleep(150); const x = await st(); if (x && x.autoBackOn) { armed = x; break; } }
  const tArm = Date.now() - tLand;
  ok('★淡出完成后才起「3 秒自动返回」', !!armed && armed.autoBackLeft >= 1 && armed.autoBackLeft <= 3, armed && { left: armed.autoBackLeft });
  console.log('     起倒计时 = ' + tArm + 'ms（期望 ≈ 6700ms）');
  let closed = false;
  for (let i = 0; i < 40; i++) { await sleep(200); if ((await layerOpen()) === false) { closed = true; break; } }
  const total = Date.now() - tLand;
  ok('倒计时结束回待机（弹层关闭）', closed, total);
  ok('★全链路 ≈ 9~12s（庆祝6s+淡出0.7s+倒计时3s），不再出分就待机', total >= 8500 && total <= 13000, total);
  console.log('     全链路 = ' + total + 'ms');
  await shot('v42_live_idle.png');

  console.log('\n=== V42 LIVE ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { }
  process.exit(fail === 0 ? 0 : 1);
})();

/* 杭州大屏网页版 每日健康检查（单进程：headless Chrome + 裸 CDP，直连真实域名）
   用法：node _hz_health_check.js
   复用 _a1_verify_live.js 的 CDP 机制；代理 54461 当前不可用，改用 --no-proxy-server（经 11-13 实测直连正常）。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_hz_probe';
const CDP = 9341;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'chrome_profile_hz_' + Date.now());
const SHARECODE = process.env.HZ_SHARECODE || 'UTLU3GBTEL';
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=' + SHARECODE + '&kiosk=hz01';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
const ev = { bad: [], failed: [], consoleErr: [], pageErr: [] };

function send(method, params = {}, sess = sessionId) {
  const id = msgId++;
  const p = { id: id, method: method, params: params };
  if (sess) p.sessionId = sess;
  return new Promise(function (resolve, reject) {
    pending.set(id, resolve);
    ws.send(JSON.stringify(p));
    setTimeout(function () { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout:' + method)); } }, 15000);
  });
}
function onMessage(d) {
  let m; try { m = JSON.parse(typeof d === 'string' ? d : String(d)); } catch (e) { return; }
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Network.responseReceived') {
    const r = m.params.response;
    if (r.status >= 400) ev.bad.push({ url: String(r.url).slice(-100), status: r.status });
  } else if (m.method === 'Network.loadingFailed') {
    ev.failed.push({ err: m.params.errorText, url: String(m.params.request && m.params.request.url || '?').slice(-110) });
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    ev.consoleErr.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  } else if (m.method === 'Runtime.exceptionThrown') {
    const d2 = m.params.exceptionDetails;
    ev.pageErr.push((d2.exception && d2.exception.description) || d2.text);
  }
}
function evaluate(expr, t = 8000) {
  return new Promise(function (resolve) {
    const to = setTimeout(function () { resolve({ ok: false, err: 'timeout' }); }, t);
    send('Runtime.evaluate', { expression: `(function(){try{return JSON.stringify(${expr});}catch(e){return JSON.stringify({err:String(e).slice(0,160)});}})()`, returnByValue: true })
      .then(function (r) {
        clearTimeout(to);
        try { resolve({ ok: true, value: JSON.parse(r.result.result.value) }); }
        catch (e) { resolve({ ok: false, err: 'badResult' }); }
      }).catch(function (e) { clearTimeout(to); resolve({ ok: false, err: e.message }); });
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  fs.mkdirSync(OUTDIR, { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });

  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server',
    '--ignore-certificate-errors',
    '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage',
    '--window-size=1080,1920', 'about:blank'
  ], { stdio: 'ignore', detached: false });

  let ver = null;
  for (let i = 0; i < 40; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${CDP}/json/version`, { cache: 'no-store' })).json(); break; }
    catch (e) { await sleep(250); }
  }
  if (!ver) { console.error('Chrome CDP 未起来'); try { chrome.kill(); } catch (e) {} process.exit(2); }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  ws.addEventListener('message', e => onMessage(e.data));
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });

  const cr = await send('Target.createTarget', { url: 'about:blank' });
  const at = await send('Target.attachToTarget', { targetId: cr.result.targetId, flatten: true });
  sessionId = at.result.sessionId;
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });

  const t0 = Date.now();
  await send('Page.navigate', { url: URL });

  // 记录 selfheal_log 基线
  const selfHealBefore = (await evaluate(`(function(){try{return localStorage.getItem('sx_selfheal_log')||''}catch(e){return 'ERR'}})()`)).value || '';

  // 主线程阻塞初探
  const mt = await evaluate('1+1');
  const mainThreadOk = mt.ok && mt.value === 2;

  // 冷启动就绪轮询（每 2s，最多 60s）
  let tReady = null, lastReady = null;
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    const r = await evaluate(`(function(){return {perf:typeof window.__perfInfo==='function',run:typeof window.__kioskRunStart==='function',canvas:!!document.querySelector('canvas')};})()`);
    if (r.ok && r.value && r.value.perf && r.value.run && r.value.canvas) { tReady = Date.now() - t0; lastReady = r.value; break; }
  }
  // 主线程再探（避免就绪前假阴性）
  const mt2 = await evaluate('1+1');
  const mainThreadOk2 = mt2.ok && mt2.value === 2;

  // 静置 12s 等资产加载
  await sleep(12000);

  // 真实开局
  await evaluate(`(function(){window.__kioskBigScreen=false;window.__kioskSessionAuthorized=true;try{if(typeof window.__kioskRunStop==='function')window.__kioskRunStop();}catch(e){}return 1;})()`);
  await sleep(400);
  await evaluate(`(function(){if(typeof window.__kioskRunStart==='function'){window.__kioskRunStart();return 1;}return 0;})()`);

  const fps = []; let scene = null, canStart = false;
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    const g = await evaluate(`(function(){var p=typeof window.__perfInfo==='function'?window.__perfInfo():{};var s=typeof window.__kioskGameState==='function'?window.__kioskGameState():{};return {scene:p.scene||s.scene||null,fps:p.measuredFps||null};})()`);
    if (g.ok && g.value) {
      if (g.value.scene) { scene = g.value.scene; if (g.value.scene === 'playing') canStart = true; }
      if (g.value.scene === 'playing' && typeof g.value.fps === 'number' && g.value.fps > 0) fps.push(g.value.fps);
      if (fps.length >= 5) break;
    }
  }
  const avgFps = fps.length ? +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1) : null;

  const selfHealAfter = (await evaluate(`(function(){try{return localStorage.getItem('sx_selfheal_log')||''}catch(e){return 'ERR'}})()`)).value || '';
  const selfHealNew = selfHealAfter && selfHealAfter !== selfHealBefore;

  const result = {
    url: URL,
    sharecode: SHARECODE,
    mainThreadBlocked: !(mainThreadOk && mainThreadOk2),
    tReadyMs: tReady,
    tReadySec: tReady === null ? null : +(tReady / 1000).toFixed(1),
    canStart: canStart,
    scene: scene,
    fpsSamples: fps,
    avgFps: avgFps,
    badResponses: ev.bad.filter(x => !/favicon/.test(x.url)),
    loadingFailed: ev.failed.length,
    loadingFailedSample: ev.failed.slice(0, 12),
    consoleErrors: ev.consoleErr.slice(0, 12),
    pageErrors: ev.pageErr.slice(0, 12),
    selfHealNew: selfHealNew,
    selfHealAfter: selfHealAfter
  };
  fs.writeFileSync(path.join(OUTDIR, '_hz_health_result.json'), JSON.stringify(result, null, 2));
  console.log('=== HEALTH RESULT ===');
  console.log(JSON.stringify(result, null, 2));

  // 异常判定
  const anomalies = [];
  if (!mainThreadOk && !mainThreadOk2) anomalies.push('main_thread_blocked');
  if (tReady === null) anomalies.push('ready_timeout>60s');
  if (tReady !== null && tReady > 60000) anomalies.push('ready>60s');
  if (!canStart) anomalies.push('cannot_start');
  if (avgFps !== null && avgFps < 30) anomalies.push('fps<30');
  if (ev.bad.filter(x => !/favicon/.test(x.url)).length > 10) anomalies.push('badResponses>10');
  if (ev.failed.length > 10) anomalies.push('loadingFailed>10');

  result.anomalies = anomalies;
  console.log('\nANOMALIES:', anomalies.length ? anomalies.join(', ') : 'NONE');
  const healthy = anomalies.length === 0 && (avgFps === null ? false : avgFps >= 45) && canStart && tReady !== null;
  fs.writeFileSync(path.join(OUTDIR, '_hz_health_result.json'), JSON.stringify(result, null, 2));
  console.log(healthy ? '\n=== HEALTHY ===' : '\n=== UNHEALTHY ===');

  try { await send('Browser.close'); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  ws.close();
  setTimeout(() => process.exit(healthy ? 0 : 1), 300);
})().catch(function (e) {
  console.error('FATAL', e && e.stack || e);
  process.exit(2);
});

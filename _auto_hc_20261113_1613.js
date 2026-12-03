'use strict';
// 自动化健康检查：Step3 冷启动 + Step4 真实开局（headless Chrome + 裸 CDP，单进程）
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_a1_probe';
const CDP = 9347;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'hc_profile_' + Date.now());
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=hz01';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
const ev = { bad: [], failed: [], consoleErr: [], pageErr: [], reqUrl: new Map() };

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
  if (m.method === 'Network.requestWillBeSent') { ev.reqUrl.set(m.params.requestId, m.params.request.url); }
  else if (m.method === 'Network.responseReceived') {
    const r = m.params.response, u = r.url;
    if (r.status >= 400) ev.bad.push({ url: u.slice(-100), status: r.status });
  } else if (m.method === 'Network.loadingFailed') {
    ev.failed.push({ err: m.params.errorText, url: String(ev.reqUrl.get(m.params.requestId) || '?').slice(-110) });
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    ev.consoleErr.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  } else if (m.method === 'Runtime.exceptionThrown') {
    const d2 = m.params.exceptionDetails; ev.pageErr.push((d2.exception && d2.exception.description) || d2.text);
  }
}
function evaluate(expr, t = 8000) { // 8s 超时
  return new Promise(function (resolve) {
    const to = setTimeout(function () { resolve({ ok: false, err: 'timeout' }); }, t);
    send('Runtime.evaluate', { expression: `(function(){try{return JSON.stringify(${expr});}catch(e){return JSON.stringify({err:String(e).slice(0,160)});}})()`, returnByValue: true })
      .then(function (r) { clearTimeout(to); try { resolve({ ok: true, value: JSON.parse(r.result.result.value) }); } catch (e) { resolve({ ok: false, err: 'badResult' }); } })
      .catch(function (e) { clearTimeout(to); resolve({ ok: false, err: e.message }); });
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  fs.mkdirSync(PROFILE, { recursive: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', // 本会话 env 无代理 → 直连
    '--ignore-certificate-errors',
    '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage',
    '--window-size=1080,1920', 'about:blank'
  ], { stdio: 'ignore' });

  let ver = null;
  for (let i = 0; i < 40; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${CDP}/json/version`, { cache: 'no-store' })).json(); break; }
    catch (e) { await sleep(250); }
  }
  if (!ver) throw new Error('Chrome CDP 未起来');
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
  console.log('navigate ->', URL);

  // Step3: 主线程存活 + 冷启动就绪（每 2s 轮询，每次求值 8s 超时）
  let tReady = null, mainThreadBlocked = false, blockSample = null;
  while (Date.now() - t0 < 70000) {
    const live = await evaluate('1+1');
    if (!live.ok || live.err) { mainThreadBlocked = true; blockSample = live.err || 'no-response'; }
    const r = await evaluate(`(function(){return {perf:typeof window.__perfInfo==='function',run:typeof window.__kioskRunStart==='function',canvas:!!document.querySelector('canvas')};})()`);
    if (r.ok && r.value && r.value.perf && r.value.run && r.value.canvas) { tReady = Date.now() - t0; break; }
    await sleep(2000);
  }
  console.log('READY at', tReady === null ? 'TIMEOUT' : (tReady / 1000).toFixed(1) + 's', '| mainThreadBlocked=', mainThreadBlocked);

  // 静置 ~12s 等资产加载
  await sleep(12000);

  // selfheal 新增量
  const healBefore = await evaluate(`(function(){try{var s=localStorage.getItem('sx_selfheal_log');return s?s.split('\\n').filter(Boolean).length:0;}catch(e){return -1;}})()`);

  // Step4: 真实开局
  await evaluate(`(function(){window.__kioskBigScreen=false;window.__kioskSessionAuthorized=true;try{if(typeof window.__kioskRunStop==='function')window.__kioskRunStop();}catch(e){}return 1;})()`);
  await sleep(400);
  await evaluate(`(function(){if(typeof window.__kioskRunStart==='function'){window.__kioskRunStart();return 1;}return 0;})()`);

  let scene = null, fps = [];
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    const g = await evaluate(`(function(){var p=typeof window.__perfInfo==='function'?window.__perfInfo():{};var s=typeof window.__kioskGameState==='function'?window.__kioskGameState():{};return {scene:(p.scene||s.scene||null),fps:(p.measuredFps||null)};})()`);
    if (g.ok && g.value) {
      if (g.value.scene) scene = g.value.scene;
      if (g.value.scene === 'playing' && typeof g.value.fps === 'number' && g.value.fps > 0) fps.push(g.value.fps);
      if (scene === 'playing' && fps.length >= 4) break;
    }
  }
  const avgFps = fps.length ? +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1) : null;
  console.log('scene=', scene, '| fps samples=', JSON.stringify(fps), '| avgFps=', avgFps);

  const healAfter = await evaluate(`(function(){try{var s=localStorage.getItem('sx_selfheal_log');return s?s.split('\\n').filter(Boolean).length:0;}catch(e){return -1;}})()`);
  const healNew = (healBefore.ok && healAfter.ok && typeof healBefore.value === 'number' && typeof healAfter.value === 'number') ? (healAfter.value - healBefore.value) : 0;

  const badNonFav = ev.bad.filter(x => !/favicon/.test(x.url));
  const result = {
    readyMs: tReady, readySec: tReady === null ? null : +(tReady / 1000).toFixed(1),
    mainThreadBlocked, blockSample,
    scene, fpsSamples: fps, avgFps,
    badResponses: badNonFav,
    loadingFailedCount: ev.failed.length,
    loadingFailed: ev.failed.slice(0, 15),
    consoleErrors: ev.consoleErr.slice(0, 15),
    pageErrors: ev.pageErr.slice(0, 15),
    healBefore: healBefore.ok ? healBefore.value : null,
    healAfter: healAfter.ok ? healAfter.value : null,
    healNew
  };
  fs.writeFileSync(path.join(OUTDIR, 'hc_result_20261113_1613.json'), JSON.stringify(result, null, 2));
  console.log('=== RESULT ==='); console.log(JSON.stringify(result, null, 2));

  const pass = tReady !== null && tReady < 60000 && !mainThreadBlocked &&
    scene === 'playing' && avgFps !== null && avgFps > 45 &&
    badNonFav.length === 0 && ev.pageErr.length === 0;
  console.log(pass ? '\n=== AUTO HEALTH PASS ===' : '\n=== AUTO HEALTH FAIL ===');

  try { await send('Browser.close'); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  ws.close();
  setTimeout(() => process.exit(pass ? 0 : 1), 300);
})().catch(function (e) { console.error('FATAL', e && e.stack || e); process.exit(1); });

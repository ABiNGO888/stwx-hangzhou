/* 自动化每日健康检查 CDP 子脚本（单进程：headless Chrome + 裸 CDP，直连真实域名）
   无代理 -> --no-proxy-server。全新 user-data-dir（零缓存冷启动）。
   验收：主线程是否阻塞(1+1)、冷启动就绪耗时、loadingFailed 数、response>=400 数、
        控制台 error、sx_selfheal_log 新增；静置12s后真实开局至 scene=playing 且 fps>45。
   输出 JSON 到 _auto_health_result.json */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_auto_health';
const CDP = 9336;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'chrome_profile_' + Date.now());
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=hz01';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
const ev = { bad: [], failed: [], consoleErr: [], pageErr: [], hashed: [], reqUrl: new Map() };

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
  if (m.method === 'Network.requestWillBeSent') {
    ev.reqUrl.set(m.params.requestId, m.params.request.url);
  } else if (m.method === 'Network.responseReceived') {
    const r = m.params.response;
    if (r.status >= 400) ev.bad.push({ url: r.url.slice(-100), status: r.status });
    if (/\?v=[0-9a-f]{10}/.test(r.url)) ev.hashed.push({ url: r.url.slice(-80), status: r.status });
  } else if (m.method === 'Network.loadingFailed') {
    ev.failed.push({ err: m.params.errorText, url: String(ev.reqUrl.get(m.params.requestId) || '?').slice(-110) });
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
  ], { stdio: 'ignore' });

  let ver = null;
  for (let i = 0; i < 60; i++) {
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

  // 主线程阻塞探测 + 冷启动就绪
  let tReady = null, blockedSample = 0, badBlock = 0;
  let selfhealBefore = null;
  // 先取 baseline selfheal
  {
    const r = await evaluate(`(function(){try{return localStorage.getItem('sx_selfheal_log')||'[]';}catch(e){return '[]';}})()`);
    if (r.ok && typeof r.value === 'string') selfhealBefore = r.value;
  }
  let readySeen = false;
  while (Date.now() - t0 < 75000) {
    const r = await evaluate(`(function(){return {perf:typeof window.__perfInfo==='function',run:typeof window.__kioskRunStart==='function',canvas:!!document.querySelector('canvas'),alive:(function(){try{return 1+1;}catch(e){return -1;}})()};})()`);
    if (r.ok && r.value) {
      if (r.value.alive !== 2) badBlock++;
      if (!readySeen && r.value.perf && r.value.run && r.value.canvas) {
        tReady = Date.now() - t0; readySeen = true;
        console.log('READY at', (tReady / 1000).toFixed(1) + 's');
      }
    } else {
      badBlock++;
    }
    // 就绪后继续小轮询一会，抓 loadingFailed / 400
    if (Date.now() - t0 > 60000 && readySeen) break;
    await sleep(2000);
  }
  if (tReady === null) console.log('READY: TIMEOUT(>60s)');

  // 静置12s等资产
  await sleep(12000);

  // selfheal 新增
  let selfhealAfter = null, selfhealDelta = 0;
  {
    const r = await evaluate(`(function(){try{return localStorage.getItem('sx_selfheal_log')||'[]';}catch(e){return '[]';}})()`);
    if (r.ok && typeof r.value === 'string') {
      selfhealAfter = r.value;
      try { selfhealDelta = JSON.parse(r.value).length - JSON.parse(selfhealBefore || '[]').length; } catch (e) {}
    }
  }

  // 真实开局
  await evaluate(`(function(){window.__kioskBigScreen=false;window.__kioskSessionAuthorized=true;try{if(typeof window.__kioskRunStop==='function')window.__kioskRunStop();}catch(e){}return 1;})()`);
  await sleep(400);
  await evaluate(`(function(){if(typeof window.__kioskRunStart==='function'){window.__kioskRunStart();return 1;}return 0;})()`);
  const fps = []; let scene = null, maxScene = null;
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
    const g = await evaluate(`(function(){var p=typeof window.__perfInfo==='function'?window.__perfInfo():{};var s=typeof window.__kioskGameState==='function'?window.__kioskGameState():{};return {scene:p.scene||s.scene||null,fps:p.measuredFps||null};})()`);
    if (g.ok && g.value) {
      if (g.value.scene) { scene = g.value.scene; if (g.value.scene !== 'playing') maxScene = g.value.scene; }
      if (g.value.scene === 'playing' && typeof g.value.fps === 'number' && g.value.fps > 0) fps.push(g.value.fps);
      if (fps.length >= 5) break;
    }
  }
  const avgFps = fps.length ? +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1) : null;

  const result = {
    url: URL,
    tReadyMs: tReady,
    tReadySec: tReady === null ? null : +(tReady / 1000).toFixed(1),
    mainThreadBlockedSamples: badBlock,
    gameStart: { lastScene: scene, nonPlayingSceneSeen: maxScene, fpsSamples: fps, avgFps: avgFps, sceneReachedPlaying: scene === 'playing' },
    hashedRequests: ev.hashed.length,
    hashedBad: ev.hashed.filter(x => x.status >= 400),
    badResponses: ev.bad.filter(x => !/favicon/.test(x.url)),
    loadingFailed: ev.failed.slice(0, 15),
    loadingFailedCount: ev.failed.length,
    consoleErrors: ev.consoleErr.slice(0, 15),
    pageErrors: ev.pageErr.slice(0, 15),
    selfhealDelta: selfhealDelta,
    selfhealAfter: selfhealAfter ? JSON.parse(selfhealAfter || '[]').slice(-5) : []
  };
  fs.writeFileSync(path.join(OUTDIR, '_auto_health_result.json'), JSON.stringify(result, null, 2));
  console.log('=== RESULT ==='); console.log(JSON.stringify(result, null, 2));

  // 判定（异常项之一即fail）
  const pass = tReady !== null && tReady < 60000 &&
    badBlock === 0 &&
    result.gameStart.sceneReachedPlaying && avgFps !== null && avgFps > 45 &&
    result.badResponses.length === 0 &&
    ev.failed.filter(f => !/ERR_ABORTED/.test(f.err)).length <= 10 &&
    ev.consoleErr.length === 0 && ev.pageErr.length === 0;
  console.log(pass ? '\n=== AUTO HEALTH CDP PASS ===' : '\n=== AUTO HEALTH CDP FAIL ===');

  try { await send('Browser.close'); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  ws.close();
  setTimeout(() => process.exit(pass ? 0 : 1), 300);
})().catch(function (e) {
  console.error('FATAL', e && e.stack || e);
  process.exit(1);
});

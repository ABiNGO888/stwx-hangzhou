/* A1 线上零缓存冷启动验收（单进程：headless Chrome + 裸 CDP，直连真实域名）
   用法：node _a1_verify_live.js
   与 _a1_verify.js 的区别：不起本地静态服，走平台网关；Chrome 显式走本机出口代理。
   验收项：首屏占位图随 HTML 立刻可见、视频真出画后淡出、视频全阻断时占位图顶住不黑屏、
           哈希资源零 4xx、引擎就绪耗时、真实开局 fps、零页面异常、SW 裸注册。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_a1_probe';
const CDP = 9334;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'chrome_profile_live_' + Date.now());
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=hz01';
const PROXY = process.env.https_proxy || process.env.HTTPS_PROXY || 'http://127.0.0.1:57859';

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
    const r = m.params.response, u = r.url;
    if (r.status >= 400) ev.bad.push({ url: u.slice(-100), status: r.status });
    if (/\?v=[0-9a-f]{10}/.test(u)) ev.hashed.push({ url: u.slice(-80), status: r.status });
  } else if (m.method === 'Network.loadingFailed') {
    ev.failed.push({ err: m.params.errorText, url: String(ev.reqUrl.get(m.params.requestId) || '?').slice(-110) });
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    ev.consoleErr.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  } else if (m.method === 'Runtime.exceptionThrown') {
    const d2 = m.params.exceptionDetails;
    ev.pageErr.push((d2.exception && d2.exception.description) || d2.text);
  }
}
function evaluate(expr, t = 9000) {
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
async function shot(name) {
  try {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
    fs.writeFileSync(path.join(OUTDIR, name), Buffer.from(r.result.data, 'base64'));
    console.log('  shot ->', name);
  } catch (e) { console.log('  shot fail', e.message); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  fs.mkdirSync(OUTDIR, { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  console.log('proxy =', PROXY);

  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--no-default-browser-check',
    '--proxy-server=' + PROXY,
    '--proxy-bypass-list=127.0.0.1;localhost;<-loopback>',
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

  // 冷启动高频采样占位图
  let posterFirst = null, posterSamples = [];
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    const s = await evaluate(`(function(){var p=document.getElementById('bgPoster');var w=document.getElementById('bgVideos');if(!p||!w)return null;var st=window.__sxPosterState?window.__sxPosterState():{};return {nw:p.naturalWidth,op:parseFloat(getComputedStyle(p).opacity),hidden:w.hidden,inline:!!st.inline,done:!!st.done,ctl:navigator.serviceWorker.controller?navigator.serviceWorker.controller.scriptURL.split('/').pop():'none'};})()`);
    if (s.ok && s.value && !s.value.err) {
      posterSamples.push({ t: Date.now() - t0, v: s.value });
      if (!posterFirst && s.value.nw > 0 && s.value.op > 0.5 && !s.value.hidden && s.value.inline) {
        posterFirst = Date.now() - t0;
        await shot('_live_cold_poster.jpg');
      }
    }
  }
  if (posterFirst === null) await shot('_live_cold_poster.jpg');

  // 引擎就绪（线上放宽到 45s）
  let tReady = null;
  while (Date.now() - t0 < 45000) {
    const r = await evaluate(`(function(){return {perf:typeof window.__perfInfo==='function',run:typeof window.__kioskRunStart==='function',canvas:!!document.querySelector('canvas')};})()`);
    if (r.ok && r.value && r.value.perf && r.value.run && r.value.canvas) { tReady = Date.now() - t0; break; }
    await sleep(500);
  }
  console.log('READY at', tReady === null ? 'TIMEOUT' : (tReady / 1000).toFixed(1) + 's');

  // 视频真出画 → 占位图淡出
  await sleep(12000);
  const vstate = await evaluate(`(function(){var v=document.querySelector('#bgVideos .bgv.on')||document.querySelector('#bgVideos video');var w=document.getElementById('bgVideos');return {videoReady:v?v.readyState:-1,videoTime:v?+v.currentTime.toFixed(2):-1,videoPaused:v?v.paused:null,wrapHidden:w?w.hidden:null,poster:window.__sxPosterState?window.__sxPosterState():null};})()`);
  await shot('_live_idle_video.jpg');

  // 真实开局
  await evaluate(`(function(){window.__kioskBigScreen=false;window.__kioskSessionAuthorized=true;try{if(typeof window.__kioskRunStop==='function')window.__kioskRunStop();}catch(e){}return 1;})()`);
  await sleep(400);
  await evaluate(`(function(){if(typeof window.__kioskRunStart==='function'){window.__kioskRunStart();return 1;}return 0;})()`);
  const fps = []; let scene = null;
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    const g = await evaluate(`(function(){var p=typeof window.__perfInfo==='function'?window.__perfInfo():{};var s=typeof window.__kioskGameState==='function'?window.__kioskGameState():{};return {scene:p.scene||s.scene||null,fps:p.measuredFps||null};})()`);
    if (g.ok && g.value) {
      if (g.value.scene) scene = g.value.scene;
      if (g.value.scene === 'playing' && typeof g.value.fps === 'number' && g.value.fps > 0) fps.push(g.value.fps);
      if (fps.length >= 4) break;
    }
  }
  await shot('_live_playing.jpg');
  const avgFps = fps.length ? +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1) : null;

  // ---- 轮 2：视频全阻断（模拟网关 RST / 片源下不来），占位图必须顶住 ----
  const cr2 = await send('Target.createTarget', { url: 'about:blank' });
  const at2 = await send('Target.attachToTarget', { targetId: cr2.result.targetId, flatten: true });
  sessionId = at2.result.sessionId;
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  try { await send('Network.setBypassServiceWorker', { bypass: true }); } catch (e) {}
  try { await send('Network.setBlockedURLs', { urls: ['*.mp4*'] }); } catch (e) { console.log('  block mp4 fail', e.message); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL + '&nv=' + Date.now() });
  await sleep(6000);
  const hold = await evaluate(`(function(){var p=document.getElementById('bgPoster');var w=document.getElementById('bgVideos');var v=document.querySelector('#bgVideos .bgv.on')||document.querySelector('#bgVideos video');if(!p)return null;return {nw:p.naturalWidth,op:parseFloat(getComputedStyle(p).opacity),wrapHidden:w?w.hidden:null,poster:window.__sxPosterState?window.__sxPosterState():null,videoReady:v?v.readyState:-1};})()`);
  await shot('_live_poster_hold.jpg');
  console.log('poster hold(mp4 blocked):', JSON.stringify(hold.ok ? hold.value : hold.err));

  const result = {
    url: URL,
    posterFirstVisibleMs: posterFirst,
    posterEarly: posterSamples.slice(0, 4),
    tReadyMs: tReady,
    video: vstate.ok ? vstate.value : vstate.err,
    game: { scene: scene, fpsSamples: fps, avgFps: avgFps },
    hashedRequests: ev.hashed.length,
    hashedBad: ev.hashed.filter(x => x.status >= 400),
    badResponses: ev.bad.filter(x => !/favicon/.test(x.url)),
    loadingFailed: ev.failed.slice(0, 10),
    consoleErrors: ev.consoleErr.slice(0, 10),
    pageErrors: ev.pageErr.slice(0, 10),
    posterHoldMp4Blocked: hold.ok ? hold.value : hold.err
  };
  fs.writeFileSync(path.join(OUTDIR, '_a1_verify_live_result.json'), JSON.stringify(result, null, 2));
  console.log('=== RESULT ==='); console.log(JSON.stringify(result, null, 2));

  const pass = posterFirst !== null && posterFirst < 5000 && tReady !== null && tReady < 45000 &&
    result.video && result.video.videoReady >= 2 && result.video.poster && result.video.poster.done &&
    result.hashedRequests >= 8 && result.hashedBad.length === 0 &&
    result.badResponses.length === 0 && result.pageErrors.length === 0 &&
    result.consoleErrors.length === 0 &&
    hold.ok && hold.value && hold.value.nw > 0 && hold.value.op > 0.9 &&
    hold.value.wrapHidden === false && hold.value.poster && hold.value.poster.done === false &&
    scene === 'playing' && avgFps >= 50;
  console.log(pass ? '\n=== A1 LIVE VERIFY PASS ===' : '\n=== A1 LIVE VERIFY FAIL ===');

  try { await send('Browser.close'); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  ws.close();
  setTimeout(() => process.exit(pass ? 0 : 1), 300);
})().catch(function (e) {
  console.error('FATAL', e && e.stack || e);
  process.exit(1);
});

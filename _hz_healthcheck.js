/* 杭州大屏网页版 每日健康检查（单进程：headless Chrome + 裸 CDP，直连真实域名）
   用法：node _hz_healthcheck.js <SHARECODE>
   判定依据见自动化指令 step3/4。Chrome 直连外网（--no-proxy-server，已实测可用）。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SHARECODE = process.argv[2] || 'UTLU3GBTEL';
const CDP = 9337;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_hz_probe';
const PROFILE = path.join(OUTDIR, 'chrome_hc_' + Date.now());
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=' + SHARECODE + '&kiosk=hz01';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
const ev = { bad: [], failed: [], consoleErr: [], pageErr: [], hashed: [], reqUrl: new Map() };

function send(method, params = {}, sess = sessionId) {
  const id = msgId++;
  const p = { id, method, params };
  if (sess) p.sessionId = sess;
  return new Promise((resolve, reject) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify(p));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout:' + method)); } }, 15000);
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
function evaluate(expr, t = 8000) {
  return new Promise(resolve => {
    const to = setTimeout(() => resolve({ ok: false, err: 'timeout', blocked: true }), t);
    send('Runtime.evaluate', { expression: `(function(){try{return JSON.stringify(${expr});}catch(e){return JSON.stringify({err:String(e).slice(0,160)});}})()`, returnByValue: true })
      .then(r => { clearTimeout(to); try { resolve({ ok: true, value: JSON.parse(r.result.result.value) }); } catch (e) { resolve({ ok: false, err: 'badResult' }); } })
      .catch(e => { clearTimeout(to); resolve({ ok: false, err: e.message }); });
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  fs.mkdirSync(OUTDIR, { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  const report = { url: URL, sharecode: SHARECODE, ts: new Date().toISOString() };

  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--no-default-browser-check', '--no-proxy-server',
    '--ignore-certificate-errors', '--autoplay-policy=no-user-gesture-required',
    '--disable-dev-shm-usage', '--window-size=1080,1920', 'about:blank'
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

  // 冷启动就绪轮询：每 2s，每次求值 8s 超时；记录主线程阻塞
  let tReady = null, mainThreadBlocked = false, blockDetail = null;
  for (let i = 0; i < 35; i++) { // 35*2s=70s
    await sleep(2000);
    const live = await evaluate(`(function(){try{return (1+1);}catch(e){return 'ERR';}})()`);
    const r = await evaluate(`(function(){return {perf:typeof window.__perfInfo==='function',run:typeof window.__kioskRunStart==='function',canvas:!!document.querySelector('canvas')};})()`);
    if (live.ok && live.value !== 2) { mainThreadBlocked = true; blockDetail = live; }
    if (r.ok && r.value && r.value.perf && r.value.run && r.value.canvas) { tReady = Date.now() - t0; break; }
  }
  report.readyMs = tReady;
  report.mainThreadBlocked = mainThreadBlocked;
  report.blockDetail = blockDetail;
  console.log('READY at', tReady === null ? 'TIMEOUT' : (tReady / 1000).toFixed(1) + 's', 'blocked=' + mainThreadBlocked);

  // 静置 12s 等资产加载
  await sleep(12000);
  const selfhealBefore = await evaluate(`(function(){try{return localStorage.getItem('sx_selfheal_log');}catch(e){return null;}})()`);

  // 真实开局
  let scene = null, fps = [];
  if (tReady !== null) {
    await evaluate(`(function(){window.__kioskBigScreen=false;window.__kioskSessionAuthorized=true;try{if(typeof window.__kioskRunStop==='function')window.__kioskRunStop();}catch(e){}return 1;})()`);
    await sleep(500);
    await evaluate(`(function(){if(typeof window.__kioskRunStart==='function'){window.__kioskRunStart();return 1;}return 0;})()`);
    for (let i = 0; i < 20; i++) { // 20s
      await sleep(1000);
      const g = await evaluate(`(function(){var p=typeof window.__perfInfo==='function'?window.__perfInfo():{};var s=typeof window.__kioskGameState==='function'?window.__kioskGameState():{};return {scene:p.scene||s.scene||null,fps:typeof p.measuredFps==='number'?p.measuredFps:null};})()`);
      if (g.ok && g.value) {
        if (g.value.scene) scene = g.value.scene;
        if (g.value.scene === 'playing' && typeof g.value.fps === 'number' && g.value.fps > 0) fps.push(g.value.fps);
      }
    }
  }
  const avgFps = fps.length ? +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1) : null;
  const maxFps = fps.length ? Math.max(...fps) : null;
  report.game = { scene, fpsSamples: fps, avgFps, maxFps };
  console.log('scene=', scene, 'fps samples=', JSON.stringify(fps), 'avg=', avgFps);

  const selfhealAfter = await evaluate(`(function(){try{return localStorage.getItem('sx_selfheal_log');}catch(e){return null;}})()`);
  report.selfhealBefore = selfhealBefore.ok ? selfhealBefore.value : null;
  report.selfhealAfter = selfhealAfter.ok ? selfhealAfter.value : null;
  report.selfhealNew = (selfhealBefore.ok && selfhealAfter.ok && selfhealBefore.value !== selfhealAfter.value);

  report.hashedRequests = ev.hashed.length;
  report.hashedBad = ev.hashed.filter(x => x.status >= 400);
  report.badResponses = ev.bad.filter(x => !/favicon/.test(x.url));
  report.loadingFailed = ev.failed.slice(0, 12);
  report.consoleErrors = ev.consoleErr.slice(0, 12);
  report.pageErrors = ev.pageErr.slice(0, 12);

  // 判定
  const abnormal = [];
  if (tReady === null) abnormal.push('就绪超时(>60s)');
  if (mainThreadBlocked) abnormal.push('主线程阻塞');
  if (scene !== 'playing') abnormal.push('无法开局(scene=' + scene + ')');
  if (avgFps !== null && avgFps < 30) abnormal.push('fps过低(' + avgFps + ')');
  if (report.badResponses.length > 10) abnormal.push('失败请求过多(' + report.badResponses.length + ')');
  report.abnormal = abnormal;
  report.healthy = abnormal.length === 0 && tReady !== null && tReady <= 60000 && scene === 'playing' && (avgFps === null || avgFps >= 45);

  fs.writeFileSync(path.join(OUTDIR, '_hz_health_result.json'), JSON.stringify(report, null, 2));
  console.log('=== HEALTH REPORT ===');
  console.log(JSON.stringify(report, null, 2));
  console.log(report.healthy ? '\n=== HEALTHY ===' : '\n=== ABNORMAL: ' + abnormal.join('; ') + ' ===');

  try { await send('Browser.close'); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  ws.close();
  setTimeout(() => {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(report.healthy ? 0 : 1);
  }, 300);
})().catch(function (e) {
  console.error('FATAL', e && e.stack || e);
  process.exit(1);
});

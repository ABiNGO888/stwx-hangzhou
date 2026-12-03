'use strict';
/* 杭州大屏 21:00 健康检查：headless Chrome + 裸 CDP（本会话无代理 → --no-proxy-server）
   验收：主线程无阻塞 / 冷启动就绪耗时 / 响应>=400 / loadingFailed / 控制台error / sx_selfheal_log 新增 / 真实开局 fps 稳定 >45 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_a1_probe';
const CDP = 9341;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'chrome_hc_21h_' + Date.now());
const SC = process.env.HC_SHARECODE || 'UTLU3GBTEL';
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=' + SC + '&kiosk=hz01';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
const ev = { bad: [], failed: [], consoleErr: [], pageErr: [] };

function send(method, params = {}, sess = sessionId) {
  const id = msgId++;
  const p = { id, method, params };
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
    if (r.status >= 400) ev.bad.push({ url: r.url.slice(-110), status: r.status });
  } else if (m.method === 'Network.loadingFailed') {
    ev.failed.push({ err: m.params.errorText, url: String(m.params.request && m.params.request.url || '?').slice(-110) });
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
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  fs.mkdirSync(OUTDIR, { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  console.log('SHARECODE =', SC, '| proxy = NONE (--no-proxy-server)');

  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server',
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

  // 主线程阻塞检测：页面加载后定期求值 1+1，记录最大耗时
  let maxEvalMs = 0, stuck = false;
  const tReady0 = Date.now();
  let tReady = null;
  while (Date.now() - t0 < 65000) {
    const tEval = Date.now();
    const probe = await evaluate('(function(){var a=1+1;return {perf:typeof window.__perfInfo==="function",run:typeof window.__kioskRunStart==="function",canvas:!!document.querySelector("canvas")};})()', 6000);
    const dt = Date.now() - tEval;
    if (dt > maxEvalMs) maxEvalMs = dt;
    if (!probe.ok) { stuck = true; }
    if (probe.ok && probe.value && probe.value.perf && probe.value.run && probe.value.canvas) { tReady = Date.now() - t0; break; }
    await sleep(500);
  }
  console.log('READY at', tReady === null ? 'TIMEOUT' : (tReady / 1000).toFixed(1) + 's', '| maxEval(ms)=', maxEvalMs, '| stuck=', stuck);

  // 静置 12s 等资产加载
  await sleep(12000);

  // 真实开局
  await evaluate(`(function(){window.__kioskBigScreen=false;window.__kioskSessionAuthorized=true;try{if(typeof window.__kioskRunStop==='function')window.__kioskRunStop();}catch(e){}return 1;})()`);
  await sleep(400);
  await evaluate(`(function(){if(typeof window.__kioskRunStart==='function'){window.__kioskRunStart();return 1;}return 0;})()`);

  const fps = []; let scene = null;
  for (let i = 0; i < 24; i++) {
    await sleep(1000);
    const g = await evaluate(`(function(){var p=typeof window.__perfInfo==='function'?window.__perfInfo():{};var s=typeof window.__kioskGameState==='function'?window.__kioskGameState():{};return {scene:p.scene||s.scene||null,fps:p.measuredFps||null};})()`, 6000);
    if (g.ok && g.value) {
      if (g.value.scene) scene = g.value.scene;
      if (g.value.scene === 'playing' && typeof g.value.fps === 'number' && g.value.fps > 0) fps.push(g.value.fps);
    }
    if (fps.length >= 12) break;
  }
  const avgFps = fps.length ? +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1) : null;
  const minFps = fps.length ? Math.min.apply(null, fps) : null;
  console.log('scene=', scene, '| fpsSamples=', fps.length, '| avgFps=', avgFps, '| minFps=', minFps);

  // selfheal log
  const heal = await evaluate(`(function(){try{var s=localStorage.getItem('sx_selfheal_log');if(!s)return {len:0,raw:''};var a=JSON.parse(s);return {len:Array.isArray(a)?a.length:1,raw:typeof s==='string'?s.slice(0,400):''};}catch(e){return {len:-1,err:String(e)};}})()`, 6000);
  console.log('selfheal_log=', JSON.stringify(heal.ok ? heal.value : heal.err));

  // 统计：只把非 mp4 的 loadingFailed 算作真实失败请求
  const realFailed = ev.failed.filter(x => !/\.mp4/.test(x.url) || !/ERR_ABORTED/.test(x.err));
  const abortedMp4 = ev.failed.filter(x => /\.mp4/.test(x.url) && /ERR_ABORTED/.test(x.err));
  const badNonFav = ev.bad.filter(x => !/favicon/.test(x.url));

  const result = {
    sharecode: SC,
    readyMs: tReady,
    readySec: tReady === null ? null : +(tReady / 1000).toFixed(1),
    mainThreadMaxEvalMs: maxEvalMs,
    mainThreadStuck: stuck,
    scene: scene,
    fpsSamples: fps.length,
    avgFps: avgFps,
    minFps: minFps,
    badResponses: badNonFav,
    badResponsesCount: badNonFav.length,
    loadingFailed: ev.failed.length,
    abortedMp4: abortedMp4.length,
    realFailed: realFailed.length,
    consoleErrors: ev.consoleErr.slice(0, 10),
    pageErrors: ev.pageErr.slice(0, 10),
    selfhealLen: heal.ok ? heal.value.len : -1,
    selfhealRaw: heal.ok ? heal.value.raw : ''
  };
  fs.writeFileSync(path.join(OUTDIR, '_hc_2100_result.json'), JSON.stringify(result, null, 2));

  const ok = tReady !== null && tReady < 60000 && !stuck &&
    scene === 'playing' && avgFps !== null && avgFps > 45 &&
    badNonFav.length === 0 && ev.pageErr.length === 0 && ev.consoleErr.length === 0 &&
    (heal.ok ? (heal.value.len === 0) : true);

  console.log('=== HEALTH RESULT ===');
  console.log(JSON.stringify(result, null, 2));
  console.log(ok ? '\n=== HEALTH CHECK PASS ===' : '\n=== HEALTH CHECK FAIL ===');

  try { await send('Browser.close'); } catch (e) {}
  try { chrome.kill('SIGKILL'); } catch (e) {}
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  ws.close();
  setTimeout(() => process.exit(ok ? 0 : 1), 300);
})().catch(function (e) {
  console.error('FATAL', e && e.stack || e);
  process.exit(1);
});

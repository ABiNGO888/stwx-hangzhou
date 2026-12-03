/* A2 线上写入自检（单进程：headless Chrome + 裸 CDP）
   目的：在真实线上页面里，用匿名身份触发一次扫码/结算上报，
        确认「网页 → 云数据库」这条链路真的通（RLS / publishableKey / Origin 全过）。
   用法：node _a2_write_probe.js   → 打印 sessionId，随后用管理端 SQL 核验并删除自检行。 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_a1_probe';
const CDP = 9335;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'chrome_profile_a2_' + Date.now());
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=hz01';
const PROXY = process.env.https_proxy || process.env.HTTPS_PROXY || '';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
const ev = { cloudResponses: [], consoleErr: [], pageErr: [] };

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
  if (m.method === 'Network.responseReceived') {
    const r = m.params.response;
    if (String(r.url || '').indexOf('/.cloud/') >= 0)
      ev.cloudResponses.push({ status: r.status, url: String(r.url).slice(-100) });
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    ev.consoleErr.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 180));
  } else if (m.method === 'Runtime.exceptionThrown') {
    const d2 = m.params.exceptionDetails;
    ev.pageErr.push((d2.exception && d2.exception.description) || d2.text);
  }
}
function evaluate(expr, t = 9000) {
  return new Promise((resolve) => {
    const to = setTimeout(() => resolve({ ok: false, err: 'timeout' }), t);
    send('Runtime.evaluate', { expression: `(function(){try{return JSON.stringify(${expr});}catch(e){return JSON.stringify({err:String(e).slice(0,160)});}})()`, returnByValue: true })
      .then(r => {
        clearTimeout(to);
        try { resolve({ ok: true, value: JSON.parse(r.result.result.value) }); }
        catch (e) { resolve({ ok: false, err: 'badResult' }); }
      }).catch(e => { clearTimeout(to); resolve({ ok: false, err: e.message }); });
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  fs.mkdirSync(PROFILE, { recursive: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--no-default-browser-check',
    '--proxy-server=' + PROXY, '--proxy-bypass-list=127.0.0.1;localhost;<-loopback>',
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
  try { await send('Network.setBypassServiceWorker', { bypass: true }); } catch (e) {}
  await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: URL });
  await sleep(16000);  // 等 SDK 加载 + 引擎就绪

  const before = await evaluate(`(function(){return {sdk:typeof window.WorkBuddyCloud,log:typeof window.__sxLog,ready:typeof window.__sxCloudReady,perf:typeof window.__perfInfo};})()`);
  const sid = '_a2_probe_' + Date.now();
  const injected = await evaluate(`(function(){
    window.__kioskSessionId = ${JSON.stringify(sid)};
    window.__kioskPlayerProfile = { nickname:'__线上自检__', avatarUrl:'', profileSource:'selftest' };
    if (window.__sxCloudReady) window.__sxCloudReady();
    if (window.__sxLog) { window.__sxLog('scan_confirmed'); window.__sxLog('run_end', { total: 1234 }); }
    return { sid: window.__kioskSessionId, log: typeof window.__sxLog };
  })()`);
  await sleep(7000);  // 留足 flush / 重试窗口

  const result = {
    url: URL, probeSessionId: sid,
    before: before.ok ? before.value : before.err,
    injected: injected.ok ? injected.value : injected.err,
    cloudResponses: ev.cloudResponses.slice(0, 12),
    consoleErrors: ev.consoleErr.slice(0, 6),
    pageErrors: ev.pageErr.slice(0, 6)
  };
  fs.writeFileSync(path.join(OUTDIR, '_a2_write_probe_result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  try { await send('Browser.close'); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  ws.close();
  setTimeout(() => process.exit(0), 300);
})().catch(e => { console.error('FATAL', e && e.stack || e); process.exit(1); });

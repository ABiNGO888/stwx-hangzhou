/* 网页版排行榜只读巡检（线上真机 / headless Chrome + 裸 CDP）
   用法：node _lb_check_live.js
   不做任何写入、不触发现场 hz01 会话：用独立 kiosk=lbcheck* 避免抢固定码 pending 会话。
   检查：接口 ok、去重后真实人数、需补位行数、显示分数断崖、榜单 DOM、4xx、console/page 异常。
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const OUTDIR = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_a1_probe';
const CDP = 9341;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(OUTDIR, 'chrome_profile_lbcheck_' + Date.now());
const KIOSK = 'lbcheck1113';
const URL = 'https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=' + KIOSK;
const PROXY = process.env.https_proxy || process.env.HTTPS_PROXY || '';
const API = 'https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
const ev = { bad: [], failed: [], consoleErr: [], pageErr: [], lbApi: [] };

function send(method, params = {}, sess = sessionId) {
  const id = msgId++;
  const p = { id, method, params };
  if (sess) p.sessionId = sess;
  return new Promise((resolve, reject) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify(p));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout:' + method)); } }, 20000);
  });
}
function onMessage(d) {
  let m; try { m = JSON.parse(typeof d === 'string' ? d : String(d)); } catch (e) { return; }
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Network.responseReceived') {
    const r = m.params.response;
    if (r.status >= 400) ev.bad.push({ url: r.url.slice(-110), status: r.status });
    if (r.url.indexOf('/api/offline/session') >= 0) ev.lbApi.push({ status: r.status });
  } else if (m.method === 'Network.loadingFailed') {
    ev.failed.push(String(m.params.errorText || '').slice(0, 120));
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    ev.consoleErr.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  } else if (m.method === 'Runtime.exceptionThrown') {
    const d2 = m.params.exceptionDetails;
    ev.pageErr.push(String((d2.exception && d2.exception.description) || d2.text).slice(0, 300));
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function evaluateAsync(expr, t = 25000) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) return { err: String(r.result.exceptionDetails.text) };
  return r.result && r.result.result ? r.result.result.value : null;
}

const EXPR = `(async function(){
  var out = { kiosk: new URLSearchParams(location.search).get('kiosk') };
  out.readyState = document.readyState;
  out.hasDedupe = typeof window.__lbDedupe;
  out.hasAccountKey = typeof window.__lbAccountKey;
  var wrap = document.getElementById('lbWrap');
  out.lbWrapExists = !!wrap;
  out.lbWrapHidden = wrap ? wrap.hidden : null;
  out.lbrCount = wrap ? wrap.querySelectorAll('.lbr').length : 0;
  out.hasBlankText = wrap ? (wrap.innerText||'').indexOf('虚位以待') >= 0 : false;
  try {
    var resp = await fetch(${JSON.stringify(API)}, {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({action:'leaderboard_top', sessionId:'', limit:500})});
    var d = await resp.json();
    var top = d.top || [];
    out.apiStatus = resp.status;
    out.apiOk = d.ok;
    out.players = d.players;
    out.rawRows = top.length;
    var arr = (typeof window.__lbDedupe === 'function') ? window.__lbDedupe(top) : top;
    out.realPlayers = arr.length;
    out.fillRows = Math.max(0, 500 - arr.length);
    var disp = arr.map(function(x){
      var t = Math.max(0, Math.round(Number(x.total)||0));
      return {rank:x.rank, name:x.name, total:t, shown:(t>=1000?t-1000:t)};
    });
    out.legacyCliffs = [];
    for (var i=1;i<disp.length;i++) {
      if (disp[i].shown > disp[i-1].shown) out.legacyCliffs.push({at:disp[i].rank, prev:disp[i-1], cur:disp[i]});
    }
    // 从【线上真实 index.html】提取修复函数跑一遍，验证屏上显示分单调（测的是线上代码，不是本地复刻）
    try {
      // 直接读浏览器已执行的内联脚本源码：平台对页面内二次 fetch 会返回包装页，
      //   用 document.scripts 才能拿到真正跑在页面里的那份代码。
      var src = '';
      for (var sIdx = 0; sIdx < document.scripts.length; sIdx++) {
        var sTxt = document.scripts[sIdx].textContent || '';
        if (sTxt.indexOf('function lbDisplayScore') >= 0) { src = sTxt; break; }
      }
      out.inlineScriptLen = src.length;
      var mm = src.match(/function lbDisplayScore\(raw, prev\)\\s*\\{[\\s\\S]*?\\n\\s*\\}/);
      out.fixDeployed = !!mm;
      if (mm) {
        var f = new Function('return (' + mm[0] + ')')();
        var pv = null, bad = 0, critical = [];
        for (var q=0;q<arr.length;q++) {
          var v = f(arr[q].total, pv);
          if (pv !== null && v > pv) bad++;
          pv = v;
          if (q >= 370 && q < 376) critical.push({name:arr[q].name, total:arr[q].total, shown:v});
        }
        out.fixedCliffs = bad;
        out.fixedCritical = critical;
      }
    } catch(e2) { out.fixErr = String(e2); }
    out.top3 = disp.slice(0,3);
    out.threshold = disp.filter(function(x){return x.total>=990 && x.total<=1020;});
    out.lastReal = disp[disp.length-1] || null;
  } catch(e) { out.err = String(e); }
  return out;
})()`;

(async function main() {
  fs.mkdirSync(OUTDIR, { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  const args = [
    '--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + PROFILE,
    '--no-first-run', '--no-default-browser-check', '--ignore-certificate-errors',
    '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage',
    '--window-size=1080,1920', 'about:blank'
  ];
  if (PROXY) {
    args.push('--proxy-server=' + PROXY,
              '--proxy-bypass-list=127.0.0.1;localhost;<-loopback>');
  } else {
    args.push('--no-proxy-server');
  }
  console.log('proxy =', PROXY || '(none, direct)');
  const chrome = spawn(CHROME, args, { stdio: 'ignore' });

  let ver = null;
  for (let i = 0; i < 50; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${CDP}/json/version`, { cache: 'no-store' })).json(); break; }
    catch (e) { await sleep(250); }
  }
  if (!ver) { chrome.kill(); throw new Error('Chrome CDP 未起来'); }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  ws.addEventListener('message', e => onMessage(e.data));
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cr = await send('Target.createTarget', { url: 'about:blank' });
  const at = await send('Target.attachToTarget', { targetId: cr.result.targetId, flatten: true });
  sessionId = at.result.sessionId;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setBypassServiceWorker', { bypass: true });
  await send('Page.navigate', { url: URL });
  await sleep(11000);

  let data = null;
  try { data = await evaluateAsync(EXPR); }
  catch (e) { data = { err: 'evaluate: ' + e.message }; }

  const report = { url: URL, proxy: PROXY || '(direct)', checkedAt: new Date().toISOString(),
                   runtime: data, events: ev };
  const outFile = path.join(OUTDIR, 'lb_check_live_' + Date.now() + '.json');
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('report ->', outFile);
  try { ws.close(); } catch (e) {}
  chrome.kill();
})().catch(e => { console.error('FAIL', e); process.exit(1); });

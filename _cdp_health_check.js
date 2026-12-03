// CDP health check for 超级舌阿蜥 杭州大屏网页版 (fixed: fetch WS url from /json/version)
const WebSocket = globalThis.WebSocket;
const fs = require('fs');

const PORT = process.argv[2] || '9333';
const URL = process.argv[3];
const OUT = process.argv[4] || 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/super_tongue_wx/_cdp_health_result.json';

const log = (...a) => { console.log(...a); };

let ws = null;
let msgId = 1;
const pending = new Map();
let sessionId = null;

function send(method, params = {}, sess = sessionId) {
  const id = msgId++;
  const payload = { id, method, params };
  if (sess) payload.sessionId = sess;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify(payload));
    setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); reject(new Error('timeout:' + method)); }
    }, 12000);
  });
}

function evalExpr(expr, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const to = setTimeout(() => resolve({ ok: false, err: 'evalTimeout' }), timeoutMs);
    send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: false })
      .then((r) => {
        clearTimeout(to);
        if (r && r.result && r.result.result) resolve({ ok: true, value: r.result.result.value });
        else if (r && r.error) resolve({ ok: false, err: r.error.message || JSON.stringify(r.error) });
        else resolve({ ok: false, err: 'noResult' });
      })
      .catch((e) => { clearTimeout(to); resolve({ ok: false, err: e.message }); });
  });
}

const events = { loadingFailed: [], respGte400: [], consoleErrors: [], pageErrors: [] };

function onMessage(data) {
  let msg;
  try { msg = JSON.parse(data); } catch { return; }
  if (msg.id && pending.has(msg.id)) {
    const { resolve } = pending.get(msg.id);
    pending.delete(msg.id);
    resolve(msg);
    return;
  }
  if (msg.method === 'Network.loadingFailed') {
    events.loadingFailed.push({ req: msg.params?.requestId, err: msg.params?.errorText, type: msg.params?.type });
  } else if (msg.method === 'Network.responseReceived') {
    const st = msg.params?.response?.status;
    if (st >= 400) events.respGte400.push({ url: msg.params?.response?.url, status: st });
  } else if (msg.method === 'Runtime.consoleAPICalled') {
    const lvl = msg.params?.type;
    const txt = (msg.params?.args || []).map(a => a.value ?? a.description ?? '').join(' ');
    if (lvl === 'error') events.consoleErrors.push(txt);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params?.exceptionDetails;
    events.pageErrors.push(d?.exception?.description || d?.text || 'exception');
  }
}

async function main() {
  const base = `http://127.0.0.1:${PORT}`;
  const verResp = await fetch(base + '/json/version');
  const verJson = await verResp.json();
  const wsUrl = verJson.webSocketDebuggerUrl;
  log('WS url', wsUrl);
  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', (e) => rej(new Error('ws error: ' + (e.message || e.type))));
  });
  ws.addEventListener('message', (ev) => onMessage(ev.data));
  log('WS connected');

  const created = await send('Target.createTarget', { url: 'about:blank' });
  const targetId = created.result.targetId;
  log('target created', targetId);
  const attached = await send('Target.attachToTarget', { targetId, flatten: true });
  sessionId = attached.result.sessionId;
  log('attached session', sessionId);

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  const t0 = Date.now();
  log('navigate ->', URL);
  await send('Page.navigate', { url: URL });
  log('navigation sent, polling...');

  let tReady = null;
  let mainThreadBlocked = false;
  let lastBlockAt = null;
  const POLL_MS = 2000;
  const MAX_MS = 90000;

  while (Date.now() - t0 < MAX_MS) {
    await new Promise(r => setTimeout(r, POLL_MS));
    const probe = await evalExpr('(function(){ try { return 1+1; } catch(e){ return "ERR:"+e.message; } })()');
    if (!probe.ok || probe.value !== 2) {
      mainThreadBlocked = true;
      lastBlockAt = new Date().toISOString();
      log('!! main thread blocked:', JSON.stringify(probe));
    }
    const ready = await evalExpr('(function(){ try { var hasPerf = typeof window.__perfInfo === "function"; var hasRun = typeof window.__kioskRunStart === "function"; var hasCanvas = !!document.querySelector("canvas"); return {hasPerf:hasPerf, hasRun:hasRun, hasCanvas:hasCanvas, all: hasPerf&&hasRun&&hasCanvas}; } catch(e){ return {err:e.message}; } })()');
    const rv = ready.ok ? ready.value : null;
    if (rv && rv.all && tReady === null) {
      tReady = Date.now() - t0;
      log('>> READY at', (tReady/1000).toFixed(1) + 's', JSON.stringify(rv));
      break;
    }
    log('  poll', ((Date.now()-t0)/1000).toFixed(0)+'s', JSON.stringify(rv));
  }

  let gameResult = { ok: false };
  if (tReady !== null) {
    const SETTLE_MS = parseInt(process.env.SETTLE_MS || '12000', 10);
    log('settling', SETTLE_MS + 'ms before start...');
    await new Promise(r => setTimeout(r, SETTLE_MS));
    await evalExpr('window.__kioskBigScreen=false; window.__kioskSessionAuthorized=true; (function(){ if(typeof window.__kioskRunStop==="function"){try{window.__kioskRunStop();}catch(e){}} })()');
    await new Promise(r => setTimeout(r, 500));
    const startR = await evalExpr('(function(){ try { if(typeof window.__kioskRunStart==="function"){ window.__kioskRunStart(); return "started"; } return "noStartFn"; } catch(e){ return "ERR:"+e.message; } })()');
    log('start ->', JSON.stringify(startR));
    // poll scene up to 20s; once playing, sample fps for 4s
    let sceneSeen = null;
    let fpsSamples = [];
    let playingAt = null;
    const g0 = Date.now();
    while (Date.now() - g0 < 20000) {
      await new Promise(r => setTimeout(r, 1000));
      const st = await evalExpr('(function(){ try { var s=null; if(typeof window.__kioskGameState==="function"){ try{s=window.__kioskGameState().scene;}catch(e){} } var f=null; if(typeof window.__perfInfo==="function"){ try{f=window.__perfInfo().measuredFps;}catch(e){} } return {scene:s, fps:f}; } catch(e){ return {err:e.message}; } })()');
      const v = st.ok ? st.value : null;
      if (v && v.scene) sceneSeen = v.scene;
      log('  game poll', ((Date.now()-g0)/1000).toFixed(0)+'s', JSON.stringify(v));
      if (v && v.scene === 'playing') {
        if (playingAt === null) playingAt = (Date.now()-g0)/1000;
        if (typeof v.fps === 'number' && v.fps > 0) fpsSamples.push(v.fps);
        if (fpsSamples.length >= 4) break;
      }
    }
    const avgFps = fpsSamples.length ? +(fpsSamples.reduce((a,b)=>a+b,0)/fpsSamples.length).toFixed(1) : null;
    const maxFps = fpsSamples.length ? Math.max(...fpsSamples) : null;
    log('game final scene=', sceneSeen, 'playingAt=', playingAt, 'fpsSamples=', JSON.stringify(fpsSamples));
    gameResult = { ok: true, value: { lastScene: sceneSeen, playingAtSec: playingAt, fpsSamples, avgFps, maxFps } };
  } else {
    log('NOT READY -> skip game start');
  }

  const heal = await evalExpr('(function(){ try { var v = localStorage.getItem("sx_selfheal_log"); return v ? v : ""; } catch(e){ return "ERR:"+e.message; } })()');

  const result = {
    tReadyMs: tReady,
    tReadySec: tReady !== null ? +(tReady/1000).toFixed(1) : null,
    mainThreadBlocked,
    lastBlockAt,
    loadingFailedCount: events.loadingFailed.length,
    respGte400Count: events.respGte400.length,
    consoleErrorCount: events.consoleErrors.length,
    pageErrorCount: events.pageErrors.length,
    eventsSample: {
      loadingFailed: events.loadingFailed.slice(0, 15),
      respGte400: events.respGte400.slice(0, 15),
      consoleErrors: events.consoleErrors.slice(0, 20),
      pageErrors: events.pageErrors.slice(0, 20),
    },
    game: gameResult,
    selfhealLog: heal.ok ? heal.value : ('ERR:' + heal.err),
  };
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
  log('=== RESULT ===');
  log(JSON.stringify(result, null, 2));
  try { await send('Browser.close'); } catch(e) {}
  try { ws.close(); } catch(e) {}
  process.exit(0);
}

main().catch(e => { log('FATAL', e && e.stack || e); try { fs.writeFileSync(OUT, JSON.stringify({ fatal: String(e && e.stack || e) })); } catch(_) {} process.exit(1); });

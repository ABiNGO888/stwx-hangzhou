// 杭州大屏网页版 健康检查 CDP 验收脚本（独立进程：spawn Chrome + 内置 WebSocket 连 CDP）
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const SHARE = process.env.SHARE || 'UTLU3GBTEL';
const LINK = `https://stwx-hangzhou.app.workbuddy.host/?sharecode=${SHARE}&kiosk=hz01`;
const CHROME = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-chrome-'));

const log = (...a) => console.log(...a);

function httpGetJson(url) {
  return new Promise((res, rej) => {
    http.get(url, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// 读 DevToolsActivePort（首行=端口）
async function readPort(maxTries = 50) {
  const f = path.join(USER_DATA, 'DevToolsActivePort');
  for (let i = 0; i < maxTries; i++) {
    try {
      const txt = fs.readFileSync(f, 'utf8').split('\n');
      const port = parseInt(txt[0], 10);
      if (port) return port;
    } catch (e) {}
    await sleep(200);
  }
  throw new Error('Chrome DevToolsActivePort 未就绪');
}

function startChrome() {
  const args = [
    `--user-data-dir=${USER_DATA}`,
    '--no-sandbox',
    '--headless=new',
    '--no-proxy-server',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--remote-debugging-port=0',
    '--window-size=1920,1080',
  ];
  const p = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore'] });
  p.on('exit', (c) => log(`[chrome] exit code ${c}`));
  return p;
}

async function main() {
  const result = {
    step: 'init', readyTime: null, mainThreadAlive: null,
    loadingFailed: 0, loadingFailedNonAbort: 0, loadingFailedSamples: [],
    respGte400: 0, respGte400Samples: [],
    consoleErrors: [], exceptions: [],
    selfHealBefore: null, selfHealAfter: null,
    scene: null, measuredFpsSamples: [], avgFps: null, maxFps: null,
    canStart: false, healthy: false, anomalies: [],
  };

  const chrome = startChrome();
  let port;
  try { port = await readPort(); } catch (e) { log('FAIL readPort', e.message); process.exit(2); }
  log(`[chrome] CDP port=${port} userData=${USER_DATA}`);

  const wsUrl = (await httpGetJson(`http://127.0.0.1:${port}/json/version`)).webSocketDebuggerUrl;
  const WebSocket = globalThis.WebSocket;
  const ws = new WebSocket(wsUrl);

  let msgId = 0;
  const pending = new Map();
  const handlers = [];

  function send(method, params = {}, sessionId = null) {
    return new Promise((resolve, reject) => {
      const id = ++msgId;
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify(payload));
    });
  }

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    } else if (msg.method) {
      handlers.forEach((h) => h(msg));
    }
  });

  await new Promise((res) => ws.addEventListener('open', res));

  // 新建 target
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);

  // 启用域
  await S('Page.enable');
  await S('Runtime.enable');
  await S('Network.enable');

  // 事件采集
  handlers.push((msg) => {
    const m = msg.method, p = msg.params || {};
    if (m === 'Network.loadingFailed') {
      result.loadingFailed++;
      const t = p.errorText || '';
      result.loadingFailedSamples.push(t);
      if (t !== 'net::ERR_ABORTED') result.loadingFailedNonAbort++;
    } else if (m === 'Network.responseReceived') {
      const s = p.response && p.response.status;
      if (s >= 400) { result.respGte400++; result.respGte400Samples.push(`${s} ${p.response.url}`); }
    } else if (m === 'Runtime.consoleAPICalled') {
      if (p.type === 'error') result.consoleErrors.push((p.args || []).map((a) => a.value || a.description || '').join(' '));
    } else if (m === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails || {};
      result.exceptions.push(d.exception && d.exception.description || d.text || 'exception');
    }
  });

  // 读取自愈前日志
  const readSelfHeal = async () => {
    try { return await S('Runtime.evaluate', { expression: "(()=>{try{return localStorage.getItem('sx_selfheal_log')||''}catch(e){return 'ERR'}})()", returnByValue: true }); }
    catch (e) { return { result: { value: 'ERR' } }; }
  };
  const sh0 = await readSelfHeal();
  result.selfHealBefore = (sh0.result && sh0.result.value) || '';

  // 导航
  log('[nav]', LINK);
  await S('Page.navigate', { url: LINK });

  // 轮询就绪（每 2s，单次 eval 8s 超时），最多 60s
  const t0 = Date.now();
  let ready = false;
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    try {
      const alive = await S('Runtime.evaluate', { expression: '1+1', returnByValue: true, timeout: 8000 });
      result.mainThreadAlive = alive.result && alive.result.value === 2;
      const init = await S('Runtime.evaluate', {
        expression: "(()=>{try{return !!(window.__perfInfo&&typeof window.__perfInfo==='function'&&window.__kioskRunStart&&typeof window.__kioskRunStart==='function'&&document.querySelector('canvas'));}catch(e){return false}})()",
        returnByValue: true, timeout: 8000,
      });
      if (init.result && init.result.value === true) {
        result.readyTime = ((Date.now() - t0) / 1000).toFixed(1);
        ready = true;
        log(`[ready] cold start ready in ${result.readyTime}s`);
        break;
      }
    } catch (e) {
      log('[poll] eval error', e.message);
    }
  }
  if (!result.mainThreadAlive) result.anomalies.push('主线程阻塞/无法执行 1+1');
  if (!ready) result.anomalies.push('冷启动就绪超时(>60s)');

  // 静置 12s 等资产
  if (ready) {
    log('[wait] 12s for assets...');
    await sleep(12000);

    // 真实开局
    const runRes = await S('Runtime.evaluate', {
      expression: "(()=>{try{window.__kioskBigScreen=false;window.__kioskSessionAuthorized=true;if(window.__kioskRunStop)window.__kioskRunStop();if(window.__kioskRunStart)window.__kioskRunStart();return 'triggered'}catch(e){return 'ERR:'+e.message}})()",
      returnByValue: true, timeout: 8000,
    });
    log('[run]', runRes.result && runRes.result.value);

    // 轮询至多 20s，采 fps
    let playing = false;
    for (let i = 0; i < 20; i++) {
      await sleep(1000);
      try {
        const st = await S('Runtime.evaluate', {
          expression: "(()=>{try{var s=window.__kioskGameState?window.__kioskGameState().scene:null;var f=window.__perfInfo?window.__perfInfo().measuredFps:0;return JSON.stringify({scene:s,fps:f});}catch(e){return JSON.stringify({scene:null,fps:0,err:e.message})}})()",
          returnByValue: true, timeout: 8000,
        });
        const o = JSON.parse(st.result.value);
        result.scene = o.scene;
        if (typeof o.fps === 'number') { result.measuredFpsSamples.push(o.fps); result.maxFps = Math.max(result.maxFps || 0, o.fps); }
        if (o.scene === 'playing') { playing = true; result.canStart = true; }
      } catch (e) {}
    }
    if (playing) {
      const playFps = result.measuredFpsSamples.filter((_, i) => true); // all samples
      const vals = result.measuredFpsSamples;
      const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
      result.avgFps = Math.round(avg * 10) / 10;
      log(`[run] scene=playing avgFps=${result.avgFps} maxFps=${result.maxFps}`);
      if ((result.maxFps || 0) < 30) result.anomalies.push('fps<30');
      if ((result.maxFps || 0) < 45) result.anomalies.push('开局 fps 未达 >45 阈值');
    } else {
      result.anomalies.push('无法开局(scene 未进入 playing)');
    }

    const sh1 = await readSelfHeal();
    result.selfHealAfter = (sh1.result && sh1.result.value) || '';
  }

  // 汇总异常
  if (result.respGte400 > 10) result.anomalies.push(`响应>=400 过多(${result.respGte400})`);
  if (result.loadingFailed > 10) result.anomalies.push(`失败请求过多(${result.loadingFailed})`);

  result.healthy = result.anomalies.length === 0 && ready && result.mainThreadAlive !== false;

  log('=== RESULT ===');
  log(JSON.stringify(result, null, 2));

  // 清理
  try { chrome.kill('SIGKILL'); } catch (e) {}
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
  process.exit(result.healthy ? 0 : 3);
}

main().catch((e) => { log('FATAL', e); process.exit(2); });

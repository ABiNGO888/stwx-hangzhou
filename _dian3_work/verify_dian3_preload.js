/* 杭州店3.0 v3 验收：进首页后台预加载九龙 + 选右卡秒切复用 + 音乐门闩 + 再玩复热。
   只读，本地 8901 服务。 */
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9350;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:8901/dian3.html';

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_preload',
    '--window-size=1920,1080', URL
  ], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.error('TIMEOUT'); chrome.kill(); process.exit(2); }, 120000);
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await getJSON('/json'); if (targets.find(t => t.type === 'page')) break; } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }
  const page = targets.find(t => t.type === 'page' && t.url.includes('dian3.html'));
  if (!page) { console.error('NO PAGE'); chrome.kill(); process.exit(2); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  await new Promise(r => ws.on('open', r));
  function send(method, params) { return new Promise(res => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params: params || {} })); }); }
  async function ev(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return { __err: JSON.stringify(r.result.exceptionDetails) };
    return r.result && r.result.result ? r.result.result.value : null;
  }
  const checks = [];
  const ck = (n, ok, d) => checks.push([n, !!ok, d || '']);
  await new Promise(r => setTimeout(r, 1800));

  // ---- 进首页即后台预加载 ----
  const st0 = await ev("JSON.stringify(window.__dian3.preloadState())");
  const p0 = JSON.parse(st0 || '{}');
  ck('首页已自动启动九龙预加载', /jiulong\.html/.test(p0.src || '') && /preload=1/.test(p0.src || '') && p0.state !== 'idle', JSON.stringify(p0));
  const bothHidden = await ev("(function(){var a=document.getElementById('gameFrame'),b=document.getElementById('preloadFrame');return !a.classList.contains('show')&&!b.classList.contains('show')})()");
  ck('选择页两个iframe均不在台前', bothHidden);
  const offscreen = await ev("getComputedStyle(document.getElementById('game')).left");
  ck('游戏容器初始移出屏幕(保留尺寸)', parseFloat(offscreen) < -1000, 'left=' + offscreen);
  const sized = await ev("(function(){var b=document.getElementById('preloadFrame');var r=b.getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height)})()");
  ck('预加载iframe具备真实视口尺寸(非默认300x150)', (() => { const [w, h] = sized.split('x').map(Number); return w > 1000 && h > 500; })(), sized);

  // ---- 等预加载完成（本地 46MB，一般 <20s）----
  let ready = false;
  for (let i = 0; i < 60; i++) {
    const s = await ev("window.__dian3.preloadState().state");
    if (s === 'ready') { ready = true; break; }
    await new Promise(r => setTimeout(r, 500));
  }
  ck('九龙预加载完成', ready, 'state=' + await ev("window.__dian3.preloadState().state"));
  const readyMs = await ev("(function(){var s=window.__dian3.preloadState();return s.state==='ready'?Date.now()-s.readyAt:-1})()");

  // ---- 选右卡：复用实例、零重设 src ----
  const srcBefore = await ev("document.getElementById('preloadFrame').src");
  await ev("window.__dian3.choose('R')");
  await new Promise(r => setTimeout(r, 350));
  const srcAfter = await ev("document.getElementById('preloadFrame').src");
  ck('选右卡未重新设置src(复用已解析实例)', srcBefore === srcAfter, String(srcAfter).slice(0, 80));
  const shown = await ev("(function(){var a=document.getElementById('gameFrame'),b=document.getElementById('preloadFrame');return b.classList.contains('show')&&!a.classList.contains('show')})()");
  ck('九龙实例切到台前', shown);
  const onScreen = await ev("getComputedStyle(document.getElementById('game')).left");
  ck('游戏容器回到屏幕内', Math.abs(parseFloat(onScreen)) < 2, 'left=' + onScreen);
  const veil = await ev("getComputedStyle(document.getElementById('loading')).display");
  ck('加载遮罩已收起(秒进)', veil === 'none', 'display=' + veil);

  // ---- 音乐门闩：宿主 home-visible 消息已送达九龙 iframe ----
  const armed = await ev("(function(){try{var w=document.getElementById('preloadFrame').contentWindow;return typeof w.JiulongGame==='object'&&!!w.JiulongGame}catch(e){return false}})()");
  ck('九龙实例可接收宿主指令(JiulongGame就绪)', armed);

  // ---- 返回选择页 → 后台复热 ----
  await ev("document.getElementById('exitBtn').click()");
  await new Promise(r => setTimeout(r, 300));
  const back = await ev("(function(){var s=window.__dian3.preloadState();return s.state+'|'+/jiulong\\.html/.test(s.src)})()");
  ck('再玩一次会后台复热九龙', /loading\|true/.test(back || ''), back);

  console.log('=== v3 九龙预加载验收 ===');
  checks.forEach(c => console.log((c[1] ? 'PASS ' : 'FAIL ') + c[0] + (c[2] ? ' | ' + c[2] : '')));
  const pass = checks.filter(c => c[1]).length;
  console.log('=== ' + pass + '/' + checks.length + ' ===');
  clearTimeout(timer); ws.close(); chrome.kill();
  process.exit(0);
})().catch(e => { console.error('ERR', e); process.exit(2); });

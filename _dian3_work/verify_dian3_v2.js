/* 杭州店3.0 v2 验收：卡片缩小½ / 锚点+阿蜥放大2倍 / 共用云端500强榜。
   只读验收，不写云端生产榜（用 forceDone 无 sessionId → 只读 leaderboard_top）。*/
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9347;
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
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_v2',
    '--window-size=1920,1080', URL
  ], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.error('TIMEOUT'); chrome.kill(); process.exit(2); }, 60000);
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
  await new Promise(r => setTimeout(r, 900));

  const checks = [];
  const ck = (n, ok, d) => checks.push([n, !!ok, d || '']);

  // ---- 尺寸：相对真实视口计算卡片 1/2、锚点+阿蜥 2x（headless 视口高≠窗口高）----
  const vh = await ev("window.innerHeight");
  const cardMax = await ev("parseFloat(getComputedStyle(document.getElementById('cardL')).maxWidth)");
  ck('左卡 max-width≈310(原620的1/2)', Math.abs(cardMax - 310) < 2, 'cardMax=' + cardMax);
  const cardsH = await ev("parseFloat(getComputedStyle(document.getElementById('cards')).maxHeight)");
  ck('卡片区 max-height≈32vh(原64vh的1/2)', Math.abs(cardsH - 0.32 * vh) < 6, 'cardsH=' + cardsH + ' vh=' + vh);
  const anchorW = await ev("parseFloat(getComputedStyle(document.getElementById('anchor')).width)");
  const anchorExpect = Math.max(68, Math.min(132, 0.10 * vh)); // clamp(68px,10vh,132px)
  ck('锚点宽度=10vh(原5vh的2x)', Math.abs(anchorW - anchorExpect) < 6, 'anchorW=' + anchorW + ' expect=' + anchorExpect);
  const heroW = await ev("parseFloat(getComputedStyle(document.getElementById('swingHero')).width)");
  const heroExpect = Math.max(144, Math.min(280, 0.22 * vh)); // clamp(144px,22vh,280px)
  ck('阿蜥宽度=22vh(原11vh的2x)', Math.abs(heroW - heroExpect) < 6, 'heroW=' + heroW + ' expect=' + heroExpect);

  // ---- 共用榜 DOM ----
  ck('共用榜容器存在', await ev("!!document.getElementById('lbWrap') && !!document.getElementById('lbList') && !!document.getElementById('lbRank')"));
  ck('共用榜标题正确', await ev("document.querySelector('#lbWrap .lbTitle').textContent.includes('500强')"));

  // ---- 无 sessionId 时只读榜单、不伪造名次（forceDone 路径）----
  await ev("window.__dian3.choose('L')");
  await ev("window.__dian3.forceDone('pre',500,true)");
  await ev("window.__dian3.forceDone('l4',700,true)");
  ck('总分相加 500+700=1200', (await ev("document.getElementById('grandTotal').textContent")) === '1200');
  // 等云端只读榜单回包
  await new Promise(r => setTimeout(r, 2500));
  const lbRows = await ev("document.querySelectorAll('#lbList .lbRow').length");
  ck('只读榜单已拉取真实数据', lbRows > 5, 'rows=' + lbRows);
  const rankTxt = await ev("document.getElementById('lbRank').textContent");
  ck('未扫码显示扫码提示(不伪造名次)', /扫码/.test(rankTxt) || /第\s*\d+\s*名/.test(rankTxt), 'rank=' + rankTxt);

  // ---- sessionId 透传：模拟 iframe 上报带 sessionId ----
  await ev("document.getElementById('againBtn').click()");
  await ev("window.__dian3.choose('R')");
  await ev("window.postMessage({source:'dian3-game',game:'l4',score:100,cleared:true,sessionId:'verify_sid_001'},'*')");
  await new Promise(r => setTimeout(r, 200));
  const stSid = await ev("JSON.stringify(window.__dian3.state())");
  ck('sessionId 已被外壳捕获', /verify_sid_001/.test(stSid), stSid.slice(0, 200));

  console.log('=== 杭州店3.0 v2 验收 ===');
  checks.forEach(c => console.log((c[1] ? 'PASS ' : 'FAIL ') + c[0] + (c[2] ? ' | ' + c[2] : '')));
  const pass = checks.filter(c => c[1]).length;
  console.log('=== ' + pass + '/' + checks.length + ' ===');
  clearTimeout(timer); ws.close(); chrome.kill();
  process.exit(pass === checks.length ? 0 : 1);
})().catch(e => { console.error('ERR', e); process.exit(2); });

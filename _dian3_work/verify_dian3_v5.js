/* 3.0 v5 新流程验收（本地 8901）：
   ① 顶层 index.html 保持待机（不跳选关页）
   ② 模拟扫码确认 → __kioskAfterQrClosed 跳 dian3.html?sid=...
   ③ 选关页收到 sid，选左 → iframe 带 skipgate=1&sid
   ④ iframe 内授权已置、无二维码、自动开局
   ⑤ 两关结算 → 计分板 + 500 强榜面板
   只读榜单（sid 为测试值，云端会拒绝提交，但展示逻辑仍验）。 */
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9355;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = 'http://127.0.0.1:8901/index.html';

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_v5',
    '--window-size=1280,900', ROOT], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.error('TIMEOUT'); chrome.kill(); process.exit(2); }, 120000);
  let page;
  for (let i = 0; i < 60; i++) {
    try { const t = await getJSON('/json'); page = t.find(x => x.type === 'page' && x.url.includes('8901')); if (page) break; } catch (e) {}
    await new Promise(r => setTimeout(r, 250));
  }
  if (!page) { console.error('NO PAGE'); chrome.kill(); process.exit(2); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  ws.on('message', m => { const o = JSON.parse(m); if (o.id && pend.has(o.id)) { pend.get(o.id)(o); pend.delete(o.id); } });
  await new Promise(r => ws.on('open', r));
  const send = (me, pa) => new Promise(r => { const n = ++id; pend.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const checks = []; const ck = (n, ok, d) => checks.push([n, !!ok, d || '']);
  await new Promise(r => setTimeout(r, 1500));

  // ① 顶层保持待机
  const u0 = await ev('location.href');
  ck('顶层不自动跳选关页(仍是index.html)', /index\.html/.test(u0 || ''), String(u0).slice(0, 90));
  ck('待机画面存在', await ev("!!document.getElementById('gateQr')||!!document.getElementById('bgVideos')"));
  ck('未误置skipgate授权', await ev("window.__kioskSessionAuthorized !== true"));

  // ② 模拟扫码确认（设 sid 后调收码后钩子）
  await ev("window.__kioskSessionId='v5test_sid_001'; window.__kioskAfterQrClosed(0);");
  await new Promise(r => setTimeout(r, 1200));
  const u1 = await ev('location.href');
  ck('扫码确认后跳选关页', /dian3\.html/.test(u1 || '') && /sid=v5test_sid_001/.test(u1 || ''), String(u1).slice(0, 110));

  // ③ 选关页收 sid
  ck('选择页已加载', await ev("!!window.__dian3 && !!document.getElementById('cardL')"));
  ck('选择页预加载九龙启动', await ev("window.__dian3.preloadState().state !== 'idle'"));
  await ev("window.__dian3.choose('L')");
  await new Promise(r => setTimeout(r, 900));
  const fsrc = await ev("document.getElementById('gameFrame').src");
  ck('前三关iframe带skipgate+sid', /skipgate=1/.test(fsrc || '') && /sid=v5test_sid_001/.test(fsrc || ''), String(fsrc).slice(0, 120));

  // ④ iframe 内授权 / 无二维码 / 自动开局
  let inner = null;
  for (let i = 0; i < 40; i++) {
    inner = await ev("(function(){try{var w=document.getElementById('gameFrame').contentWindow;return JSON.stringify({url:w.location.href,skip:!!w.__d3SkipGate,auth:w.__kioskSessionAuthorized===true,sid:w.__kioskSessionId,run:(w.__kioskRunState?w.__kioskRunState():null)})}catch(e){return JSON.stringify({err:String(e)})}})()");
    if (inner && /"auth":true/.test(inner)) break;
    await new Promise(r => setTimeout(r, 500));
  }
  const innerObj = JSON.parse(inner || '{}');
  ck('iframe内skipgate生效', innerObj.skip === true, inner);
  ck('iframe内已授权(免二次扫码)', innerObj.auth === true, inner);
  ck('iframe内sid透传', /v5test_sid_001/.test(innerObj.sid || ''), innerObj.sid);
  const qrGone = await ev("(function(){try{var w=document.getElementById('gameFrame').contentWindow;var g=w.document.getElementById('gate');return !g||g.classList.contains('hidden')}catch(e){return false}})()");
  ck('iframe内二维码未弹出', qrGone);
  const runActive = await ev("(function(){try{var w=document.getElementById('gameFrame').contentWindow;var r=w.__kioskRunState?w.__kioskRunState():null;return !!(r&&r.active)}catch(e){return false}})()");
  ck('iframe内自动开局(无需按钮)', runActive);

  // ⑤ 结算：计分板 + 榜单面板
  await ev("window.__dian3.forceDone('pre',1234,true);window.__dian3.forceDone('l4',567,true)");
  await new Promise(r => setTimeout(r, 1500));
  ck('结算页显示总分1801', (await ev("document.getElementById('grandTotal').textContent")) === '1801');
  ck('计分板有两关明细', await ev("document.querySelectorAll('#resultRows .row').length") === 2);
  ck('500强榜面板存在', await ev("!!document.getElementById('lbWrap')"));

  console.log('=== 3.0 v5 新流程验收 ===');
  checks.forEach(c => console.log((c[1] ? 'PASS ' : 'FAIL ') + c[0] + (c[2] ? ' | ' + c[2] : '')));
  const pass = checks.filter(c => c[1]).length;
  console.log('=== ' + pass + '/' + checks.length + ' ===');
  clearTimeout(timer); ws.close(); chrome.kill(); process.exit(0);
})().catch(e => { console.error('ERR', e); process.exit(2); });

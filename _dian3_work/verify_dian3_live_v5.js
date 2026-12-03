/* 线上 v5 新流程验收：待机 → 扫码确认 → 选关页 → 免扫码进游戏 → 计分+榜。只读，不写榜。 */
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9357;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
function gj(p) { return new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); }); }
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_live5',
    '--window-size=1280,900', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.error('TIMEOUT'); ch.kill(); process.exit(2); }, 180000);
  let page;
  for (let i = 0; i < 60; i++) { try { const t = await gj('/json'); page = t.find(x => x.type === 'page' && x.url.includes('dian3-20261128')); if (page) break; } catch (e) {} await new Promise(r => setTimeout(r, 300)); }
  if (!page) { console.error('NO PAGE'); ch.kill(); process.exit(2); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  ws.on('message', m => { const o = JSON.parse(m); if (o.id && pend.has(o.id)) { pend.get(o.id)(o); pend.delete(o.id); } });
  await new Promise(r => ws.on('open', r));
  const send = (me, pa) => new Promise(r => { const n = ++id; pend.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const checks = []; const ck = (n, ok, d) => checks.push([n, !!ok, d || '']);
  await new Promise(r => setTimeout(r, 3000));

  ck('线上顶层保持待机页(未跳选关)', /index\.html|\/$|\?sharecode/.test(await ev('location.href') || '') && !!await ev("document.getElementById('gateQr')"));
  await ev("window.__kioskSessionId='v5live_test'; window.__kioskAfterQrClosed(0);");
  await new Promise(r => setTimeout(r, 1800));
  ck('扫码确认后线上弹选关页', /dian3\.html/.test(await ev('location.href') || '') && await ev("document.getElementById('cardL')") !== null);
  ck('线上脚本v5生效', await ev("(function(){var s=document.querySelector('script[src*=dian3.js]');return !!s&&s.src.indexOf('v=5')>=0})()"));
  ck('线上左卡Logo封面', await ev("!!document.querySelector('#frameL img[src*=logo]')"));
  await ev("window.__dian3.choose('L')");
  await new Promise(r => setTimeout(r, 1200));
  const fsrc = await ev("document.getElementById('gameFrame').src");
  ck('线上iframe带skipgate+sid', /skipgate=1/.test(fsrc || '') && /sid=v5live_test/.test(fsrc || ''), String(fsrc).slice(0, 120));
  const inner = await ev("(function(){try{var w=document.getElementById('gameFrame').contentWindow;return JSON.stringify({skip:!!w.__d3SkipGate,auth:w.__kioskSessionAuthorized===true})}catch(e){return '{}'}})()");
  const io = JSON.parse(inner || '{}');
  ck('线上iframe免二次扫码', io.skip === true && io.auth === true, inner);
  await ev("window.__dian3.forceDone('pre',100,true);window.__dian3.forceDone('l4',200,true)");
  await new Promise(r => setTimeout(r, 1500));
  ck('线上结算计分300', (await ev("document.getElementById('grandTotal').textContent")) === '300');
  ck('线上500强榜面板存在', await ev("!!document.getElementById('lbWrap')"));

  console.log('=== 线上 v5 新流程验收 ===');
  checks.forEach(c => console.log((c[1] ? 'PASS ' : 'FAIL ') + c[0] + (c[2] ? ' | ' + c[2] : '')));
  const pass = checks.filter(c => c[1]).length;
  console.log('=== ' + pass + '/' + checks.length + ' ===');
  clearTimeout(timer); ws.close(); ch.kill(); process.exit(0);
})().catch(e => { console.error('ERR', e); process.exit(2); });

/* 线上 v3 预加载验收：进首页后台加载九龙 + 选右卡秒切复用。只读，不提交榜单。 */
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 9352;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
function gj(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_pre_live',
    '--window-size=1920,1080', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.error('TIMEOUT'); ch.kill(); process.exit(2); }, 180000);
  let page;
  for (let i = 0; i < 60; i++) {
    try { const t = await gj('/json'); page = t.find(x => x.type === 'page' && x.url.includes('dian3-20261128')); if (page) break; } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!page) { console.error('NO PAGE'); ch.kill(); process.exit(2); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  ws.on('message', m => { const o = JSON.parse(m); if (o.id && pend.has(o.id)) { pend.get(o.id)(o); pend.delete(o.id); } });
  await new Promise(r => ws.on('open', r));
  const send = (me, pa) => new Promise(r => { const n = ++id; pend.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const checks = []; const ck = (n, ok, d) => checks.push([n, !!ok, d || '']);
  await new Promise(r => setTimeout(r, 4000));

  const v3src = await ev("(function(){var s=document.querySelector('script[src*=\"dian3.js\"]');return s?s.src:''})()");
  ck('线上脚本 v3 生效', typeof v3src === 'string' && v3src.indexOf('v=3') >= 0, String(v3src));
  const p0 = JSON.parse(await ev("JSON.stringify(window.__dian3.preloadState())") || '{}');
  ck('线上首页已后台预加载九龙', /jiulong\.html/.test(p0.src || '') && /preload=1/.test(p0.src || '') && p0.state !== 'idle', JSON.stringify(p0).slice(0, 160));
  const sizeStr = await ev("(function(){var r=document.getElementById('preloadFrame').getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height)})()");
  const sizeArr = String(sizeStr).split('x').map(Number);
  ck('线上预加载iframe有真实尺寸', sizeArr[0] > 1000 && sizeArr[1] > 500, sizeStr);

  let ready = false;
  for (let i = 0; i < 90; i++) { if (await ev("window.__dian3.preloadState().state") === 'ready') { ready = true; break; } await new Promise(r => setTimeout(r, 500)); }
  ck('线上九龙预加载完成', ready, 'state=' + await ev("window.__dian3.preloadState().state"));

  const srcBefore = await ev("document.getElementById('preloadFrame').src");
  await ev("window.__dian3.choose('R')");
  await new Promise(r => setTimeout(r, 400));
  ck('选右卡复用实例(未重设src)', srcBefore === await ev("document.getElementById('preloadFrame').src"));
  ck('九龙实例切台前', await ev("document.getElementById('preloadFrame').classList.contains('show')&&!document.getElementById('gameFrame').classList.contains('show')"));
  ck('加载遮罩已收起', await ev("getComputedStyle(document.getElementById('loading')).display") === 'none');

  console.log('=== 线上 v3 预加载验收 ===');
  checks.forEach(c => console.log((c[1] ? 'PASS ' : 'FAIL ') + c[0] + (c[2] ? ' | ' + c[2] : '')));
  const pass = checks.filter(c => c[1]).length;
  console.log('=== ' + pass + '/' + checks.length + ' ===');
  clearTimeout(timer); ws.close(); ch.kill(); process.exit(0);
})().catch(e => { console.error('ERR', e); process.exit(2); });

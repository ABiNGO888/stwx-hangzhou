// [v70 验收] 结算页（500强榜）看完回待机 → 按空格必须「重新出码」而不是「继续游戏」
const { spawn } = require('child_process');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const WebSocket = require('ws');

const PORT = 9711, WEB = 9211;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.css': 'text/css' };

const SRV = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(DIR, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const st = fs.statSync(f);
  r.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(f).pipe(r);
});
SRV.listen(WEB, '127.0.0.1');

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});

let PASS = 0, FAIL = 0;
const ok = (name, cond, extra) => {
  if (cond) { PASS++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { FAIL++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
};

(async () => {
  const prof = path.join(DIR, 'cdp_v70ver');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hztest&nosw=1&kioskdebug=1';
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1707,960',
    '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });

  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => {
          const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
          if (r.result && r.result.exceptionDetails) return 'EXC';
          return r.result && r.result.result ? r.result.result.value : null;
        };
        break;
      }
    } catch (e) { await sleep(400); }
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable'); await send('Runtime.enable');

  for (let i = 0; i < 120; i++) { await sleep(500); if ((await ev("typeof window.__d3OpenPick")) === 'function') break; }
  await sleep(2500);

  console.log('\n[1] 打开选关层 → 构造结算页');
  ok('__kioskGateResetHard 已挂载', (await ev("typeof window.__kioskGateResetHard")) === 'function');
  await ev("String(window.__d3OpenPick('v70ver'))");
  await sleep(3000);
  ok('resultDemo 执行成功', (await ev(`(function(){
    var f=document.getElementById('d3Frame'); var w=f&&f.contentWindow;
    if(!w||!w.__dian3||!w.__dian3.resultDemo) return false;
    w.__dian3.resultDemo(1280, 3260, 'v70ver'); return true; })()`)) === true);
  await sleep(3000);

  const key = async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, text: ' ' });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(800);
  };

  console.log('\n[2] 结算页期间连按 3 次空格（必须无反应）');
  const beforeRes = await ev("JSON.stringify((function(){var w=document.getElementById('d3Frame').contentWindow;return {res:getComputedStyle(w.document.getElementById('result')).display, active:w.__dian3.state().active};})())");
  for (let i = 0; i < 3; i++) await key();
  const afterRes = await ev("JSON.stringify((function(){var w=document.getElementById('d3Frame').contentWindow;return {res:getComputedStyle(w.document.getElementById('result')).display, active:w.__dian3.state().active};})())");
  ok('结算页仍在、未开局', afterRes === beforeRes && JSON.parse(afterRes).active === false, afterRes);

  console.log('\n[3] 等自动回待机（彩带 6s + 淡出 0.7s + 倒计时 3s）');
  let idle = false;
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    const open = await ev("window.__d3LayerOpen ? window.__d3LayerOpen() : null");
    if (open === false) { idle = true; console.log('  回待机用时约 ' + (i + 1) + 's'); break; }
  }
  ok('已自动回待机（弹层关闭）', idle);

  console.log('\n[4] 门禁是否已复位（这是本次修复的核心）');
  const gate = await ev(`JSON.stringify({
    authorized: window.__kioskSessionAuthorized,
    qrGone: (window.__kioskQrGone ? window.__kioskQrGone() : null),
    qrVisible: (window.__kioskQrVisible ? window.__kioskQrVisible() : null),
    sid: window.__kioskSessionId || '',
    big: !!window.__kioskBigScreen
  })`);
  console.log('  gate = ' + gate);
  const G = JSON.parse(gate);
  ok('__kioskSessionAuthorized 已复位为 false', G.authorized === false);
  ok('qrGone 已复位为 false（可重新出码）', G.qrGone === false);

  console.log('\n[5] 待机页按空格 → 必须是「重新出码」，绝不能开局');
  await ev("window.focus(); document.body.focus(); 1");
  await key();
  await sleep(2500);
  const after = await ev(`JSON.stringify({
    layerOpen: (window.__d3LayerOpen ? window.__d3LayerOpen() : null),
    authorized: window.__kioskSessionAuthorized,
    qrVisible: (window.__kioskQrVisible ? window.__kioskQrVisible() : null),
    sid: window.__kioskSessionId || '',
    runActive: (function(){ try { return !!(window.__kioskRunState && window.__kioskRunState().active); } catch(e){ return 'x'; } })(),
    gateShown: !!(document.getElementById('gateWrap') && !document.getElementById('gateWrap').classList.contains('hidden'))
  })`);
  console.log('  按空格后 = ' + after);
  const A = JSON.parse(after);
  ok('没有重新打开选关层（layerOpen 仍 false）', A.layerOpen === false);
  ok('没有进入对局（runActive 仍 false）', A.runActive === false);
  ok('仍未授权（必须扫码）', A.authorized === false);
  ok('二维码已重新出现在待机画面', A.gateShown === true);

  console.log('\n[6] 再按 2 次，仍不得开局');
  await key(); await key();
  const A2 = JSON.parse(await ev(`JSON.stringify({
    layerOpen: (window.__d3LayerOpen ? window.__d3LayerOpen() : null),
    authorized: window.__kioskSessionAuthorized,
    runActive: (function(){ try { return !!(window.__kioskRunState && window.__kioskRunState().active); } catch(e){ return 'x'; } })()
  })`));
  ok('连按两次仍未开局', A2.layerOpen === false && A2.runActive === false && A2.authorized === false, JSON.stringify(A2));

  const cap = await send('Page.captureScreenshot', { format: 'png' });
  if (cap && cap.result && cap.result.data) {
    const fp = path.join(os.tmpdir(), 'v70_idle_rescan.png');
    fs.writeFileSync(fp, Buffer.from(cap.result.data, 'base64'));
    console.log('\n截图 -> ' + fp);
  }

  console.log('\n=== 结果 ' + PASS + ' / ' + FAIL + ' ===');
  try { ws.close(); } catch (e) {}
  try { ch.kill(); } catch (e) {}
  SRV.close();
  process.exit(FAIL ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

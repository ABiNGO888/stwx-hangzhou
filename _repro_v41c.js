// 决定性复现：过关回选关层后，用【真实 CDP 按键】（不是 dispatchEvent 合成事件）测能否进入另一关
// 并验证「焦点还挂在 gameFrame 上」是不是根因（blur 前后对比）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9474, WEB = 8974;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const SRV = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, b) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': M[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(b);
  });
});
SRV.listen(WEB, '127.0.0.1');

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v41c'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);

  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
        });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); try { SRV.close(); } catch (e) {} process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };

  // 真实按键（浏览器级，按当前焦点路由）
  const realKey = async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  };

  for (let i = 0; i < 60; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }

  const PROBE = `JSON.stringify((function(){
    var F=document.getElementById('d3Frame'), W=F.contentWindow, D=W.document;
    var G=D.getElementById('gameFrame');
    var s=W.__dian3.state();
    return {
      order: s.order, idx: s.idx, active: s.active,
      topActive: document.activeElement ? document.activeElement.tagName+'#'+(document.activeElement.id||'') : '',
      d3Active: D.activeElement ? D.activeElement.tagName+'#'+(D.activeElement.id||'') : '',
      gameSrc: G ? String(G.src).slice(0,60) : 'none',
      gameHasFocus: !!(G && D.activeElement === G),
      pickDisp: (function(){var p=D.getElementById('pick');return p?p.style.display:'';})(),
      hintTxt: (function(){var h=D.getElementById('hint');return h?h.textContent:'';})()
    };})())`;
  const probe = async () => JSON.parse(await ev(PROBE));

  console.log('[1] 真实按键选左卡（先让页面聚焦）');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.focus();return 1;})()");
  await sleep(300);
  await realKey();
  await sleep(1500);
  console.log('   ' + JSON.stringify(await probe()));

  console.log('[2] 等 gate 出现后用真实按键放行');
  for (let i = 0; i < 40; i++) {
    const g = await ev("(function(){try{var F=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame');return F&&F.contentWindow.__kioskRunState?JSON.stringify(F.contentWindow.__kioskRunState()):'';}catch(e){return '';}})()");
    if (g && g.indexOf('"waitStart":true') >= 0) break;
    await sleep(300);
  }
  await realKey();   // 放行 gate（真实按键，此时焦点在 gameFrame）
  await sleep(1200);
  console.log('   gate 后: ' + JSON.stringify(await probe()));

  console.log('[3] 模拟过关上报 → 回选关层');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.forceDone('pre',3000,true);return 1;})()");
  for (let i = 0; i < 60; i++) { await sleep(250); const p = await probe(); if (p.active === false && p.pickDisp !== 'none') break; }
  const back = await probe();
  console.log('   回选关后: ' + JSON.stringify(back));
  await shot('v41c_back.png');

  console.log('\n[4] ★ 真实按键（焦点状态如上）—— 能不能进另一关？');
  await realKey();
  await sleep(2000);
  const a = await probe();
  console.log('   ' + JSON.stringify(a));
  console.log('   => ' + (JSON.stringify(a.order) === '["l4"]' ? '进入九龙：YES' : '★无法选关：NO'));

  if (JSON.stringify(a.order) !== '["l4"]') {
    console.log('\n[5] 手动把焦点从 gameFrame 挪回选关层，再按一次');
    await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var G=D.getElementById('gameFrame');try{G.blur();}catch(e){};try{if(D.activeElement&&D.activeElement.blur)D.activeElement.blur();}catch(e){};try{D.body.setAttribute('tabindex','-1');D.body.focus({preventScroll:true});}catch(e){};return String(D.activeElement?D.activeElement.tagName:'?');})()");
    await sleep(400);
    console.log('   blur 后: ' + JSON.stringify(await probe()));
    await realKey();
    await sleep(2000);
    const b = await probe();
    console.log('   ' + JSON.stringify(b));
    console.log('   => ' + (JSON.stringify(b.order) === '["l4"]' ? '进入九龙：YES（证明焦点是根因）' : '仍然NO'));
  }

  await shot('v41c_after.png');
  console.log('\nDONE');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

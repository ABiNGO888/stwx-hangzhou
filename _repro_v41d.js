// 逐步手工复现：进左卡 → 放行 gate → debug 过关 → 看每步状态
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9475, WEB = 8975;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1&kioskdebug=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); res.end('404'); return; } res.writeHead(200, { 'Content-Type': M[path.extname(f).toLowerCase()] || 'application/octet-stream' }); res.end(b); });
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v41d'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } else if (o.method === 'Runtime.exceptionThrown') { const d = o.params.exceptionDetails || {}; console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text)); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break; } } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };
  const key = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 }); await sleep(60); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 }); };

  for (let i = 0; i < 60; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }

  const G = `(function(){try{var F=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame');var W=F&&F.contentWindow;if(!W) return 'nogw';
     var rs=W.__kioskRunState?W.__kioskRunState():null, gs=W.__kioskGameState?W.__kioskGameState():null;
     return JSON.stringify({rs:rs,scene:gs&&gs.scene, hasClear:!!W.__kioskDebugClear, hasTally:!!W.__kioskDebugEnterTally});}catch(e){return 'ERR:'+e.message;}})()`;
  const S = `(function(){var W=document.getElementById('d3Frame').contentWindow;var s=W.__dian3.state();
     var D=W.document;return JSON.stringify({order:s.order,idx:s.idx,active:s.active,pick:(D.getElementById('pick')||{}).style.display,
       hint:(D.getElementById('hint')||{}).textContent, cnt:(D.getElementById('pickCount')||{}).textContent});})()`;
  const sg = async () => await ev(G);
  const ss = async () => await ev(S);

  console.log('A. 选左卡');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('L');return 1;})()");
  for (let i = 0; i < 60; i++) { await sleep(300); const s = await sg(); if (s && s.indexOf('"waitStart":true') >= 0) break; }
  console.log('   ' + await sg());
  console.log('B. 按键放行 gate');
  await key(); await sleep(1500);
  console.log('   ' + await sg());
  console.log('C. debug 过关（进记分板）');
  console.log('   ret=' + await ev("(function(){var W=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;return W.__kioskDebugClear?String(W.__kioskDebugClear(1200)):'noclear';})()"));
  await sleep(1500);
  console.log('   ' + await sg());
  await shot('v41d_tally.png');
  console.log('D. 按键推进记分板');
  await key(); await sleep(2500);
  console.log('   ' + await sg());
  await shot('v41d_next.png');
  console.log('E. 再按（后续关卡/结算）');
  for (let i = 0; i < 6; i++) { await key(); await sleep(2200); const s = await ss(); console.log('   [' + i + '] ' + s); if (s.indexOf('"active":false') >= 0 && s.indexOf('"pick":"flex"') >= 0) break; const g = await sg(); console.log('       ' + g); }
  await shot('v41d_back.png');

  const back = await ss();
  console.log('\nF. 回选关层状态: ' + back);
  console.log('G. ★真实按键选下一关');
  await key(); await sleep(2500);
  console.log('   ' + await ss());
  await shot('v41d_after.png');
  console.log('DONE');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

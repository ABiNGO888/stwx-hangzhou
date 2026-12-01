// 复现：左卡过关回到选关层后，按按钮/空格无法进入另一关（v40 线上反馈）
// 走真实路径：顶层 index.html 的 onKioskKeyDown → __d3LayerOpen → __d3Press → dian3.press → choose
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9472, WEB = 8972;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1&kioskdebug=1';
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v41repro'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 180000);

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
          else if (o.method === 'Runtime.exceptionThrown') {
            const d = o.params.exceptionDetails || {};
            console.log('  [EXC] ' + (d.exception && d.exception.description || d.text));
          } else if (o.method === 'Runtime.consoleAPICalled' && o.params.type === 'error') {
            console.log('  [ERR] ' + o.params.args.map(a => a.value || a.description || '').join(' '));
          }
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

  for (let i = 0; i < 60; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  console.log('开层: ' + await ev("String(window.__d3OpenPick(''))"));
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }

  const ST = `JSON.stringify((function(){
    var W=document.getElementById('d3Frame').contentWindow;
    var s=W.__dian3.state(), g=W.__dian3.gameState?W.__dian3.gameState():null;
    return {
      order:s.order, idx:s.idx, active:s.active,
      pickShown:(g&&g.pickShown!==undefined)?g.pickShown:null,
      done:g?g.sess.done:null, cleared:g?g.sess.cleared:null,
      cardL:g?{done:g.cardL.done,fail:g.cardL.fail,active:g.cardL.active}:null,
      cardR:g?{done:g.cardR.done,fail:g.cardR.fail,active:g.cardR.active}:null,
      hint:g?g.hint:null, hintLock:g?g.hintLock:null,
      swingRunning:g?g.swingRunning:null
    };})())`;
  const st = async () => JSON.parse(await ev(ST));

  // 顶层真实按键路径
  const topSpace = () => ev(`(function(){
     window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',keyCode:32,which:32,bubbles:true,cancelable:true}));
     return 'ok';
  })()`);

  console.log('\n[1] 选左卡并模拟「过关」上报');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('L');return 1;})()");
  await sleep(1200);
  console.log('   选左后: ' + JSON.stringify(await st()));
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.forceDone('pre',3000,true);return 1;})()");
  for (let i = 0; i < 80; i++) { await sleep(250); const s = await st(); if (s.pickShown) break; }
  const back = await st();
  console.log('   回选关后: ' + JSON.stringify(back));
  await shot('v41_repro_back.png');

  console.log('\n[2] 顶层按空格（真实现场路径）');
  console.log('   ' + await topSpace());
  await sleep(1600);
  const after = await st();
  console.log('   按键后: ' + JSON.stringify(after));
  await shot('v41_repro_after.png');

  console.log('\n[3] 直接调 dian3.press()');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3Press();return 1;})()");
  await sleep(1200);
  const after2 = await st();
  console.log('   直调后: ' + JSON.stringify(after2));

  console.log('\n[4] 直接调 choose("R")');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('R');return 1;})()");
  await sleep(1500);
  const after3 = await st();
  console.log('   直选后: ' + JSON.stringify(after3));

  console.log('\n[5] 点右卡 click()');
  await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var c=D.getElementById('cardR');c.click();return 1;})()");
  await sleep(1500);
  console.log('   点击后: ' + JSON.stringify(await st()));

  await shot('v41_repro_final.png');
  console.log('\nDONE');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

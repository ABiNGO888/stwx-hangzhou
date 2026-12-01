// 深挖：真实 dian3 路径下，逐关抓「实际渲染关卡」的地图指纹（首锚点/食物/墙）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9473, WEB = 8973;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
// 真实 dian3 路径：kiosk=dian3（不是 hz01）；dian3 选关页 iframe 用的就是这个
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1&kioskdebug=1&sid=diagdeep';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) {
      const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 直接读内核正在跑的那关 runtimeLevel：__kioskRunState().mapSig 就是它的指纹
const SNAP = `(function(){
  var s=window.__kioskRunState?window.__kioskRunState():{};
  var g=window.__kioskGameState?window.__kioskGameState():{};
  var m=window.__kioskMapsGet?window.__kioskMapsGet():{maps:[]};
  return JSON.stringify({round:s.round,active:s.active,variant:s.mapVariant,sig:s.mapSig,
    order:s.mapOrder,used:s.mapUsed,scene:g.scene,
    maps:(m.maps||[]).map(function(x){return [x.width,x.anchors.length,Math.round(x.anchors[0].x),Math.round(x.anchors[0].y),x.foods.length,(x.walls||[]).length].join('|')})});
})()`;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_mapdeep'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 150; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {} await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); clearTimeout(timer); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  for (let i = 0; i < 120; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  console.log('hooks:', await ev("JSON.stringify({start:typeof __kioskRunStart,tally:typeof __kioskTallyAdvance,enter:typeof __kioskDebugEnterTally,video:typeof __kioskVideoFinished,stop:typeof __kioskRunStop})"));
  console.log('MAP POOL:', await ev("JSON.stringify((window.__kioskMapsGet?window.__kioskMapsGet():null))"));
  await ev("window.__showKioskGuide=null;window.__kioskOnTransformVideo=function(){};1");

  for (let set = 1; set <= 2; set++) {
    console.log('\n===== 第 ' + set + ' 局 =====');
    const st0 = await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
    console.log('  start:', st0);
    await sleep(1000);
    for (let r = 1; r <= 3; r++) {
      let raw = await ev(SNAP); let o = null; try { o = JSON.parse(raw); } catch (e) {}
      if (r === 1 || set === 2) console.log('  RAW' + r + ':', String(raw).slice(0, 500));
      const sg = o && o.sig;
      console.log('  轮' + r + '  round=' + (o && o.round) + '  变体=' + (o && o.variant) +
        '  首锚点=' + (sg && sg.a0 ? sg.a0.join(',') : '-') +
        '  食物=' + (sg && sg.foods) + ' 墙=' + (sg && sg.walls) +
        '  order=' + (o && o.order ? JSON.stringify(o.order) : '-') +
        '  used=' + (o && o.used ? o.used.length : '-') + '  scene=' + (o && o.scene));
      if (r === 3) break;
      await ev("window.__kioskDebugEnterTally&&window.__kioskDebugEnterTally(1000)");
      await sleep(200);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await sleep(150);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await ev("window.__kioskVideoFinished&&window.__kioskVideoFinished()");
      for (let k = 0; k < 80; k++) {
        await sleep(250);
        const s = await ev("JSON.stringify({r:(window.__kioskRunState?window.__kioskRunState():{}).round,scene:(window.__kioskGameState?window.__kioskGameState():{}).scene})");
        let x = null; try { x = JSON.parse(s); } catch (e) {}
        if (x && x.r === r + 1 && x.scene === 'playing') break;
      }
      await sleep(450);
    }
    await ev("window.__kioskRunStop&&window.__kioskRunStop()");
    await sleep(900);
  }

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { ch && ch.kill(); } catch (x) {} try { SRV.close(); } catch (x) {} process.exit(1); });

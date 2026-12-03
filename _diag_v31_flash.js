// 诊断：选卡后是否「闪回待机画面」再进关卡
//   采样父页（层开关 / 待机门禁 / 待机视频）与 iframe 内（pick / loading / game / warp / result）
//   每 80ms 一拍，共 4s；关键节点各截一张图。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9431;
const WEB = 8931;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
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
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v31flash'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 200000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async (n) => { try { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); console.log('  [shot] ' + n); } catch (e) {} };

  let ready = false;
  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') { ready = true; break; } }
  console.log('父页就绪:', ready);
  // 打开选关层
  console.log('openPick:', await ev("String(window.__d3OpenPick(''))"));
  let inReady = false;
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { inReady = true; break; } }
  console.log('dian3 就绪:', inReady);
  await sleep(1200);
  await shot('v31_0_pick.png');

  // 采样器：同时读父页 + iframe
  const SAMPLE = `(function(){
    var F=document.getElementById('d3Frame'), W=F?F.contentWindow:null, D=W?W.document:null;
    function cs(el,p){return el?getComputedStyle(el)[p]:'-';}
    var gw=document.getElementById('gateWrap'), g=document.getElementById('gate');
    var vids=[].slice.call(document.querySelectorAll('video'));
    var bigV=vids.filter(function(v){return v.id!=='warpVideo'&&v.videoWidth>0&&v.closest('#d3Layer')===null;})[0]||null;
    return JSON.stringify({
      t:Math.round(performance.now()),
      layer: window.__d3LayerOpen?window.__d3LayerOpen():null,
      frameSrc: F?String(F.getAttribute('src')||'').slice(0,40):'-',
      gateWrapHidden: gw?gw.classList.contains('hidden'):'-',
      gateHidden: g?g.classList.contains('hidden'):'-',
      idleVideo: bigV?(cs(bigV,'display')+'/'+cs(bigV,'opacity')):'-',
      qr: (function(){var q=document.getElementById('gateQr');return q?(q.querySelector('img')?'img':(q.textContent||'').slice(0,12)):'-';})(),
      pickDisp: D&&D.getElementById('pick')?cs(D.getElementById('pick'),'display'):'-',
      pickLeaving: D&&D.getElementById('pick')?D.getElementById('pick').classList.contains('leaving'):'-',
      gameOn: D&&D.getElementById('game')?D.getElementById('game').classList.contains('on'):'-',
      loadingOn: D&&D.getElementById('loading')?D.getElementById('loading').classList.contains('on'):'-',
      warpOn: D&&D.getElementById('warp')?D.getElementById('warp').classList.contains('on'):'-',
      resultDisp: D&&D.getElementById('result')?cs(D.getElementById('result'),'display'):'-',
      runState: (function(){try{var rs=window.__kioskRunState?window.__kioskRunState():null;return rs?JSON.stringify(rs).slice(0,80):'-';}catch(e){return 'err';}})()
    });})()`;

  console.log('--- 按空格选卡 ---');
  const t0 = Date.now();
  const rows = [];
  await ev("(function(){var F=document.getElementById('d3Frame').contentWindow;return F.__dian3Press?String(F.__dian3Press()):'x';})()");
  for (let i = 0; i < 50; i++) {
    const s = JSON.parse(await ev(SAMPLE));
    s.dt = Date.now() - t0;
    rows.push(s);
    if (i === 2) await shot('v31_1_after_press.png');
    if (i === 8) await shot('v31_2_rolling.png');
    if (i === 16) await shot('v31_3_mid.png');
    if (i === 30) await shot('v31_4_late.png');
    await sleep(80);
  }
  console.log('dt | layer | pick | leaving | game | loading | warp | gate | idleVid | qr | src');
  rows.forEach(r => console.log([r.dt, r.layer, r.pickDisp, r.pickLeaving, r.gameOn, r.loadingOn, r.warpOn, r.gateHidden, r.idleVideo, r.qr, r.frameSrc].join(' | ')));

  // 汇总：是否出现过「层关闭」或「待机门禁重新露出」
  const layerOff = rows.filter(r => r.layer === false);
  const gateBack = rows.filter(r => r.gateHidden === false);
  console.log('\n层关闭拍数:', layerOff.length, layerOff.slice(0, 5).map(r => r.dt + 'ms'));
  console.log('门禁重新露出拍数:', gateBack.length, gateBack.slice(0, 5).map(r => r.dt + 'ms'));
  console.log('pick 隐藏拍数:', rows.filter(r => r.pickDisp === 'none').length);
  console.log('game on 起点:', (rows.find(r => r.gameOn === true) || {}).dt);
  console.log('loading on 拍数:', rows.filter(r => r.loadingOn === true).length);

  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

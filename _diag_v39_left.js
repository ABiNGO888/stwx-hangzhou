// 诊断 [v39]：进入左卡（前三关）时是否露出「待机画面」
//   做法：headless Chrome 打开 index.html?kiosk=hz01 → 打开选关弹层 → 直接 __dian3.choose('L')
//   每 60ms 同时采样三层：
//     父页(index.html)      → 弹层开关 / 待机门禁
//     dian3.html           → #loading / #game / #pick / #rollCover / gameFrame.src
//     前三关 gameFrame      → __kioskRunState().active / #gateWrap / #bg / canvas
//   目的：看清 #loading 撤除那一刻，前三关 iframe 到底画的是游戏还是待机。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9451, WEB = 8951;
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v39left'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);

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

  // 等父页就绪
  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  console.log('openPick:', await ev("String(window.__d3OpenPick(''))"));
  // 等 dian3 就绪
  for (let i = 0; i < 50; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await sleep(1500);
  await shot('v39_0_pick.png');

  const SAMPLE = `(function(){
    var F=document.getElementById('d3Frame');
    var DW=F?F.contentWindow:null, DD=DW?DW.document:null;
    var G=DD?DD.getElementById('gameFrame'):null;
    var GW=G?G.contentWindow:null, GD=GW?GW.document:null;
    function cs(el,p){return el?getComputedStyle(el)[p]:'-';}
    function on(el){return el?el.classList.contains('on'):'-';}
    var rs=null; try{ rs=(GW&&GW.__kioskRunState)?GW.__kioskRunState():null; }catch(e){ rs='err'; }
    var gw=GD?GD.getElementById('gateWrap'):null;
    var bg=GD?GD.getElementById('bg'):null;
    var cv=GD?GD.querySelector('canvas'):null;
    return JSON.stringify({
      t:Math.round(performance.now()),
      layer: window.__d3LayerOpen?window.__d3LayerOpen():'-',
      loading: DD?on(DD.getElementById('loading')):'-',
      game: DD?on(DD.getElementById('game')):'-',
      roll: DD?on(DD.getElementById('rollCover')):'-',
      pickD: DD&&DD.getElementById('pick')?cs(DD.getElementById('pick'),'display'):'-',
      gsrc: G?String(G.getAttribute('src')||'').slice(-26):'-',
      active: rs==='err'?'err':(rs?!!rs.active:'-'),
      gateHidden: gw?gw.classList.contains('hidden'):'-',
      bgD: cs(bg,'display'), bgO: cs(bg,'opacity'),
      cv: cv?(cv.width+'x'+cv.height):'-'
    });})()`;

  console.log('--- choose("L") ---');
  const t0 = Date.now();
  console.log('choose:', await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;return w.__dian3&&w.__dian3.choose?(String(w.__dian3.choose('L'))||'void'):'no choose';})()"));

  const rows = [];
  let prevLoading = null, shotOff = false;
  for (let i = 0; i < 90; i++) {
    const s = JSON.parse(await ev(SAMPLE));
    s.dt = Date.now() - t0;
    rows.push(s);
    // 关键：遮罩撤掉的瞬间立刻截一张 —— 这张图就是玩家「选完卡」看到的第一眼
    if (prevLoading === true && s.loading === false && !shotOff) {
      shotOff = true;
      await shot('v39_OFF_instant.png');
      await sleep(250);
      await shot('v39_OFF_plus250.png');
    }
    prevLoading = s.loading;
    await sleep(60);
  }
  console.log('dt | loading | game | roll | pick | active | gateHid | bgD | bgO | cv | gsrc');
  rows.forEach(r => console.log([r.dt, r.loading, r.game, r.roll, r.pickD, r.active, r.gateHidden, r.bgD, r.bgO, r.cv, r.gsrc].join(' | ')));

  console.log('\n--- 结论 ---');
  const onRows = rows.filter(r => r.loading === true);
  const offRows = rows.filter(r => r.loading === false && r.dt > 300);
  console.log('遮罩起止: ' + (onRows.length ? onRows[0].dt + 'ms' : '未铺') + ' → ' + (offRows.length ? offRows[0].dt + 'ms' : '未撤'));
  if (onRows.length && offRows.length) console.log('遮罩持续: ' + (offRows[0].dt - onRows[0].dt) + 'ms');
  const firstActive = (rows.find(r => r.active === true) || {});
  console.log('首个 active 拍:', firstActive.dt + 'ms');
  if (offRows.length && firstActive.dt) console.log('active → 撤罩 间隔:', (offRows[0].dt - firstActive.dt) + 'ms');

  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

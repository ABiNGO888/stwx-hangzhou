// 诊断 2：选左卡（前三关）后，本关 iframe 内部是否先露出它自己的「待机画面」再开局
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9432;
const WEB = 8932;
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v31pre'),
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

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await sleep(1200);

  const SAMPLE = `(function(){
    var D3=document.getElementById('d3Frame').contentWindow;
    var D3D=D3.document;
    var GF=D3D.getElementById('gameFrame');
    var GW=GF?GF.contentWindow:null, GD=GW?GW.document:null;
    function disp(el){return el?getComputedStyle(el).display:'-';}
    var g=GD?GD.getElementById('gateWrap'):null;
    var gv=GD?GD.getElementById('bgVideos'):null;
    var lv=GD?GD.querySelector('#bgVideos video'):null;
    var rs=null; try{ rs=GW&&GW.__kioskRunState?GW.__kioskRunState():null; }catch(e){}
    return JSON.stringify({
      loading:D3D.getElementById('loading')?D3D.getElementById('loading').classList.contains('on'):'-',
      gameOn:D3D.getElementById('game')?D3D.getElementById('game').classList.contains('on'):'-',
      pickDisp:disp(D3D.getElementById('pick')),
      gfSrc:GF?String(GF.getAttribute('src')||'').slice(0,26):'-',
      gfReady:!!(GD&&GD.readyState),
      gateVisible: g?(disp(g)+'/'+(g.classList.contains('hidden')?'hidden':'shown')):'-',
      bgVid: gv?disp(gv):'-',
      idleVidPlaying: lv?(!lv.paused):'-',
      runActive: rs?(!!rs.active):'null',
      runRound: rs&&rs.round!=null?rs.round:'-'
    });})()`;

  const t0 = Date.now();
  const rows = [];
  await ev("(function(){var F=document.getElementById('d3Frame').contentWindow;return F.__dian3Press?String(F.__dian3Press()):'x';})()");
  for (let i = 0; i < 45; i++) {
    const s = JSON.parse(await ev(SAMPLE));
    s.dt = Date.now() - t0; rows.push(s);
    if (i === 7) await shot('v31p_1.png');
    if (i === 12) await shot('v31p_2.png');
    if (i === 18) await shot('v31p_3.png');
    if (i === 26) await shot('v31p_4.png');
    await sleep(90);
  }
  console.log('dt | loading | game | pick | gate | bgVid | idleVidPlay | runActive | round | gfSrc');
  rows.forEach(r => console.log([r.dt, r.loading, r.gameOn, r.pickDisp, r.gateVisible, r.bgVid, r.idleVidPlaying, r.runActive, r.runRound, r.gfSrc].join(' | ')));

  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

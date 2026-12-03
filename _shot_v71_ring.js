// [_shot v71] 开局待发门：人物悬停画面 + 位置/尺寸探针（为「虚线圆圈提示」定标）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const WebSocket = require('ws');
const PORT = 9511, WEB = 9011;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const OUT = path.join(os.tmpdir(), 'v71ring');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&sid=v71ring';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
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
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

(async () => {
  const prof = path.join(os.tmpdir(), 'cdp_v71ring');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} SRV.close(); process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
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
    } catch (e) { await sleep(300); }
  }
  if (!ws) { console.log('NO PAGE'); SRV.close(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable'); await send('Page.enable');
  const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const fp = path.join(OUT, n); fs.writeFileSync(fp, Buffer.from(r.result.data, 'base64')); console.log('  [shot] ' + fp); };

  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await ev("String(window.__d3OpenPick('v71ring'))"); await sleep(1800);
  console.log('choose:', await ev("String((function(){var w=document.getElementById('d3Frame').contentWindow;return w.__dian3.choose('L');})())"));

  // 探针：父页 → dian3 → gameFrame(前三关 = index.html kiosk=dian3)
  const PROBE = `(function(){
    var F=document.getElementById('d3Frame'), DW=F.contentWindow, DD=DW.document;
    var G=DD.getElementById('gameFrame'), GW=G.contentWindow;
    var rs=null; try{ rs=GW.__kioskRunState?GW.__kioskRunState():null; }catch(e){}
    var gs=null; try{ gs=GW.__kioskGameState?GW.__kioskGameState():null; }catch(e){}
    var cv=GW.document.querySelector('canvas');
    var cr=cv?cv.getBoundingClientRect():null;
    var fr=G.getBoundingClientRect();
    return JSON.stringify({
      waitStart: rs?!!rs.waitStart:'-', active: rs?!!rs.active:'-',
      playerPos: rs&&rs.playerPos?rs.playerPos:null,
      fit: gs?{s:gs.fitScale,ox:gs.offX,oy:gs.offY}:null,
      win: {w:GW.innerWidth,h:GW.innerHeight},
      canvas: cr?{x:Math.round(cr.x),y:Math.round(cr.y),w:Math.round(cr.width),h:Math.round(cr.height)}:null,
      frame: {x:Math.round(fr.x),y:Math.round(fr.y),w:Math.round(fr.width),h:Math.round(fr.height)},
      scene: gs?gs.scene:''
    });})()`;

  for (let i = 0; i < 160; i++) {
    await sleep(150);
    const s = JSON.parse(await ev(PROBE) || '{}');
    if (s.waitStart === true) { console.log('waitStart @' + (i * 150) + 'ms'); break; }
  }
  await sleep(2600);
  console.log('probe: ' + await ev(PROBE));
  await shot('v71_wait.png');
  // 局部放大截图：以人物为中心 300x300
  const p = JSON.parse(await ev(PROBE) || '{}');
  if (p.playerPos && p.fit) {
    const cx = p.canvas.x + p.playerPos.x * p.fit.s + p.fit.ox;
    const cy = p.canvas.y + p.playerPos.y * p.fit.s + p.fit.oy;
    console.log('player screen: ' + Math.round(cx) + ',' + Math.round(cy));
    const r2 = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, cx - 160), y: Math.max(0, cy - 160), width: 320, height: 320, scale: 2 } });
    const fp2 = path.join(OUT, 'v71_zoom.png');
    fs.writeFileSync(fp2, Buffer.from(r2.result.data, 'base64'));
    console.log('  [shot] ' + fp2);
  }
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

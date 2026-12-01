// v18 填充归因：3440×1440 软件渲染下，逐项关掉「全屏 drawImage / 平滑 / 阴影」看帧率变化
// 用法: node _perf_ablate.js [w] [h] [mode]
//   mode = base | nobg | nosmooth | nobg_nosmooth
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9415;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const W = Number(process.argv[2] || 3440);
const H = Number(process.argv[3] || 1440);
const MODE = process.argv[4] || 'base';
const TAG = 'abl_' + MODE + '_' + W + 'x' + H;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webp': 'image/webp' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    const st = fs.statSync(f);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8904, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

function hookCode(mode) {
  return `(function(){
    if (window.__ablHooked) return 'already';
    window.__ablHooked = 1;
    var P = CanvasRenderingContext2D.prototype;
    var di = P.drawImage;
    var has = ${mode.indexOf('nobg') >= 0};
    P.drawImage = function(){
      var n = arguments.length, w = 0;
      if (n === 9) w = arguments[7];
      else if (n === 5) w = arguments[3];
      else if (n === 3) w = arguments[2] && arguments[2].width || 0;
      if (has && w >= 1000) return;      // 跳过整屏背景绘制
      return di.apply(this, arguments);
    };
    if ('${mode}'.indexOf('nosmooth') >= 0) {
      var d = Object.getOwnPropertyDescriptor(P, 'imageSmoothingEnabled');
      Object.defineProperty(P, 'imageSmoothingEnabled', { set: function(v){ d.set.call(this, false); }, get: function(){ return false; }, configurable: true });
    }
    return 'hooked';
  })()`;
}

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_' + TAG),
    '--window-size=' + W + ',' + H, '--hide-scrollbars',
    'http://127.0.0.1:8904/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 6000));
  console.log('hook =', await ev(hookCode(MODE)));
  for (let i = 0; i < 14; i++) {
    const sc = await ev(`(window.__kioskGameState?window.__kioskGameState().scene:'')`);
    if (sc === 'playing') break;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await new Promise(r => setTimeout(r, 800));
  }
  await ev(`(function(){ window.__fpsLog=[]; var last=0;
    function tick(t){ if(last) window.__fpsLog.push(t-last); last=t; if(window.__fpsLog.length<400) requestAnimationFrame(tick); }
    requestAnimationFrame(tick); return 1; })()`);
  await new Promise(r => setTimeout(r, 4000));
  const st = await ev(`(function(){ var a=window.__fpsLog.slice(2); if(!a.length) return 'none';
    var s=a.slice().sort(function(x,y){return x-y;}); var sum=0; for(var i=0;i<a.length;i++) sum+=a[i];
    var avg=sum/a.length;
    return JSON.stringify({n:a.length,avgMs:+avg.toFixed(2),fps:+(1000/avg).toFixed(1),p50:+s[Math.floor(s.length*.5)].toFixed(1),p90:+s[Math.floor(s.length*.9)].toFixed(1),over20:a.filter(function(v){return v>20;}).length}); })()`);
  console.log('FRAME ' + MODE + ' @' + W + 'x' + H + ' → ' + st);
  console.log('canvas =', await ev(`JSON.stringify([].map.call(document.querySelectorAll('canvas'),function(c){return c.width+'x'+c.height+' css='+c.clientWidth+'x'+c.clientHeight;}))`));
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

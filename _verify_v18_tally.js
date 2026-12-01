// v18 记分板横屏验收：直接走 finishRun → score_tally，四档视口截图 + 布局断言
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9416;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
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
SRV.listen(8906, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

const VIEWS = [
  { name: 'v18_tally_1920', w: 1920, h: 1080 },
  { name: 'v18_tally_2560', w: 2560, h: 1440 },
  { name: 'v18_tally_phone_land', w: 844, h: 390 },
  { name: 'v18_tally_phone_port', w: 480, h: 900 }
];

let pass = 0, fail = 0;
function ok(c, msg, extra) {
  if (c) { pass++; console.log('  PASS ' + msg + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL ' + msg + (extra ? '  [' + extra + ']' : '')); }
}

(async () => {
  for (const v of VIEWS) {
    const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
      '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_' + v.name),
      '--window-size=' + v.w + ',' + v.h, '--hide-scrollbars',
      'http://127.0.0.1:8906/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1&tallydemo=1'], { stdio: 'ignore' });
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
    if (!ws) { console.log('NO PAGE ' + v.name); ch.kill(); continue; }
    await send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1, mobile: false });
    await new Promise(r => setTimeout(r, 6000));
    // 进入 playing
    for (let i = 0; i < 16; i++) {
      const sc = await ev(`(window.__kioskGameState?window.__kioskGameState().scene:'')`);
      if (sc === 'playing') break;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
      await new Promise(r => setTimeout(r, 800));
    }
    const hasDemo = await ev(`typeof window.__tallyDemo`);
    console.log('==', v.name, 'tallyDemo =', hasDemo);
    ok(hasDemo === 'function', '?tallydemo=1 挂上 __tallyDemo', String(hasDemo));
    await ev(`window.__tallyDemo()`);
    // 等 finish_slowmo(1.35s) + tally 播完
    await new Promise(r => setTimeout(r, 9000));
    const st = JSON.parse(await ev(`JSON.stringify({
      scene: (window.__kioskGameState?window.__kioskGameState().scene:''),
      perf: window.__perfInfo ? window.__perfInfo() : null
    })`));
    ok(st.scene === 'score_tally', '进入 score_tally 场景', st.scene);

    // [D3-V18C/D] 面板几何：宽度锁竖版 464、水平居中、纵向上下留白相等（像素扫描易被行内亮内容打断，改读运行时几何）
    const tg = JSON.parse(await ev(`JSON.stringify(window.__tallyGeom || null)`));
    ok(!!tg, '透出记分板几何 __tallyGeom', tg ? 'ok' : 'null');
    if (tg) {
      ok(Math.abs(tg.w - 464) < 0.6, '面板宽度 = 竖版规格 464（不随屏宽变）', 'w=' + tg.w);
      ok(Math.abs(tg.x + tg.w / 2 - tg.viewW / 2) <= 1, '面板水平居中', 'cx=' + (tg.x + tg.w / 2).toFixed(1) + ' vs ' + (tg.viewW / 2));
      ok(Math.abs(tg.y - (tg.viewH - tg.h) / 2) <= 1.5, '面板纵向居中（上下留白相等）', 'y=' + tg.y + ' / 期望 ' + ((tg.viewH - tg.h) / 2).toFixed(1) + '（h=' + tg.h + ', dy=' + tg.dy + '）');
      ok(tg.y >= -0.6 && tg.y + tg.h <= tg.viewH + 0.6, '面板完整落在画面内', 'y=' + tg.y + ' bottom=' + (tg.y + tg.h) + '/' + tg.viewH);
    }

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const out = path.join(DIR, v.name + '.png');
    fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
    console.log('   shot ' + out);
    ch.kill();
    await new Promise(r => setTimeout(r, 400));
  }
  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

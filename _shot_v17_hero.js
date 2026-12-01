// v17 视觉验收：游戏本体阿蜥（挂锚点摆动）+ 选定翻滚跳入关卡中央
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9401;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8905, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

const VIEWS = [
  { name: 'v17_1920', w: 1920, h: 1080 },
  { name: 'v17_1280', w: 1280, h: 720 },
  { name: 'v17_phone_land', w: 844, h: 390 },
  { name: 'v17_phone_port', w: 480, h: 900 }
];

(async () => {
  for (const v of VIEWS) {
    const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
      '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v17_' + v.name),
      '--window-size=' + v.w + ',' + v.h, '--hide-scrollbars',
      'http://127.0.0.1:8905/dian3.html?nosw=1'], { stdio: 'ignore' });
    let ws, send, ev;
    for (let i = 0; i < 130; i++) {
      try {
        const t = await gj('/json');
        const pg = t.find(x => x.type === 'page' && x.url.indexOf('8905') >= 0);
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
    if (!ws) { console.log('NO PAGE', v.name); ch.kill(); continue; }
    await send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1, mobile: false });
    await new Promise(r => setTimeout(r, 3000));
    const info = await ev(`JSON.stringify(window.__d3Hero?window.__d3Hero.info():null)`);
    console.log('==', v.name, info);
    async function shot(tag, wait) {
      if (wait) await new Promise(r => setTimeout(r, wait));
      const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      const out = path.join(DIR, v.name + '_' + tag + '.png');
      fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
      console.log('   shot', out);
    }
    // 1) 摆到左极限（压左卡）
    const amp = await ev(`window.__d3Hero.amplitude()`);
    await ev(`window.__dian3.setAngle(${-amp})`);
    await shot('left', 320);
    const iL = await ev(`JSON.stringify(window.__d3Hero.info())`);
    console.log('   left', iL);
    // 2) 正中断（舌头竖直）
    await ev(`window.__dian3.setAngle(0)`);
    await shot('mid', 260);
    // 3) 右极限
    await ev(`window.__dian3.setAngle(${amp})`);
    await shot('right', 320);
    // 4) 选定翻滚（直接调 hero 动画，回调空，避免真进关卡）
    await ev(`(function(){window.__d3Hero.enter('L', function(){window.__v17enterDone=1;});return 1;})()`);
    await shot('enter1', 260);
    await shot('enter2', 260);
    await shot('enter3', 300);
    const done = await ev(`window.__v17enterDone||0`);
    console.log('   enter callback fired =', done, ' mode =', await ev(`window.__d3Hero.info().mode`));
    ch.kill();
    await new Promise(r => setTimeout(r, 500));
  }
  try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

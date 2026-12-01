// 本地起静态服务 + headless Chrome 截图，验证方案 I 字体是否真的加载（非 fallback）
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT_HTTP = 8902;
const PORT_CDP = 9385;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav' };

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(d);
  });
}).listen(PORT_HTTP);

const getJSON = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT_CDP, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT_CDP, '--user-data-dir=' + path.join(DIR, 'cdp_fontI'),
    '--window-size=1920,1080', 'http://127.0.0.1:8902/index.html?nosw=1'], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); srv.close(); process.exit(2); }, 90000);
  for (let i = 0; i < 80; i++) {
    try {
      const t = await getJSON('/json');
      const pg = t.find(x => x.type === 'page' && x.url.includes('8902'));
      if (pg) {
        const ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        await new Promise(r => setTimeout(r, 6000));
        await ev("(function(){try{window.__kioskShowQr&&window.__kioskShowQr()}catch(e){}return 1})()");
        await new Promise(r => setTimeout(r, 2500));
        const diag = await ev(`(async function(){
          try { await document.fonts.ready; } catch(e) {}
          var s=document.querySelector('#gate .slogan');
          var ln=document.querySelector('#gate .slogan .ln');
          var cs=s?getComputedStyle(s):null;
          var loaded = document.fonts.check('900 40px "NotoSansSC900 QR"');
          var rect = ln ? ln.getBoundingClientRect() : null;
          var ng=document.querySelector('#gateQr');
          var qr = ng ? ng.getBoundingClientRect() : null;
          return JSON.stringify({
            hasSlogan: !!s,
            text: s ? s.innerText.replace(/\\s+/g,'/') : null,
            fontFamily: cs ? cs.fontFamily : null,
            fontWeight: cs ? cs.fontWeight : null,
            letterSpacing: cs ? cs.letterSpacing : null,
            fontLoaded: loaded,
            lineRect: rect ? {x:Math.round(rect.x),y:Math.round(rect.y),w:Math.round(rect.width),h:Math.round(rect.height)} : null,
            qrRect: qr ? {x:Math.round(qr.x),y:Math.round(qr.y),w:Math.round(qr.width),h:Math.round(qr.height)} : null,
            fillBg: (function(){var f=document.querySelector('#gate .slogan .ln .fill');return f?getComputedStyle(f).backgroundImage.slice(0,120):null})()
          });
        })()`);
        console.log('DIAG', diag);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(DIR, 'v7_fontI_standby.png'), Buffer.from(shot.result.data, 'base64'));
        // 再截一张 slogan 局部大图
        const ln = JSON.parse(await ev(`(function(){var r=document.querySelector('#gate .slogan').getBoundingClientRect();return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height})})()`));
        const shot2 = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, ln.x - 30), y: Math.max(0, ln.y - 20), width: ln.w + 60, height: ln.h + 40, scale: 2 } });
        fs.writeFileSync(path.join(DIR, 'v7_fontI_crop.png'), Buffer.from(shot2.result.data, 'base64'));
        console.log('SHOT OK');
        clearTimeout(timer); ws.close(); ch.kill(); srv.close(); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 250));
  }
  ch.kill(); srv.close(); console.log('TIMEOUT'); process.exit(1);
})().catch(e => { console.error(e); process.exit(2); });

// 拍阿蜥摆到左右极限的样子（判断是否真的碰到卡片）
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9394;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8901/dian3.html?overlay=1&nosw=1&kiosk=hz01';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v8b'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 90000);
  for (let i = 0; i < 100; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('8901') >= 0);
      if (pg) {
        const ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        await new Promise(r => setTimeout(r, 5000));
        for (const [ang, name] of [[-30, 'left'], [30, 'right'], [0, 'mid']]) {
          const g = await ev(`(function(){
            window.__dian3.setAngle(${ang});
            var hero=document.getElementById('swingHero');
            var cL=document.getElementById('cardL'), cR=document.getElementById('cardR');
            function r(e){var b=e.getBoundingClientRect();return {x:Math.round(b.x),right:Math.round(b.right),y:Math.round(b.y),bottom:Math.round(b.bottom),w:Math.round(b.width)};}
            return JSON.stringify({hero:r(hero), cardL:r(cL), cardR:r(cR)});
          })()`);
          console.log(name, g);
          await new Promise(r => setTimeout(r, 400));
          const shot = await send('Page.captureScreenshot', { format: 'png' });
          fs.writeFileSync(path.join(DIR, 'v8_swing_' + name + '.png'), Buffer.from(shot.result.data, 'base64'));
        }
        clearTimeout(timer); ws.close(); ch.kill(); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  ch.kill(); console.log('TIMEOUT'); process.exit(1);
})();

// 线上验收：方案 I 字体是否真加载 + 待机页排版
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9386;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_fontI_live'),
    '--window-size=1920,1080', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 120000);
  for (let i = 0; i < 100; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('hangzhou-dian3') >= 0);
      if (pg) {
        const ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        await new Promise(r => setTimeout(r, 9000));
        await ev("(function(){try{window.__kioskShowQr&&window.__kioskShowQr()}catch(e){}return 1})()");
        await new Promise(r => setTimeout(r, 3000));
        const diag = await ev(`(async function(){
          try { await document.fonts.ready; } catch(e) {}
          var s=document.querySelector('#gate .slogan');
          var loaded=false, errs=[];
          try { loaded = document.fonts.check('900 40px "NotoSansSC900 QR"'); } catch(e){ errs.push(String(e)); }
          var lns=document.querySelectorAll('#gate .slogan .ln');
          var rects=[]; lns.forEach(function(n){var r=n.getBoundingClientRect();rects.push({x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)});});
          var q=document.querySelector('#gateQr'); var qr=q?q.getBoundingClientRect():null;
          return JSON.stringify({
            url: location.pathname + location.search,
            hasSlogan: !!s,
            fontLoaded: loaded,
            fontFamily: s?getComputedStyle(s).fontFamily:null,
            fontWeight: s?getComputedStyle(s).fontWeight:null,
            letterSpacing: s?getComputedStyle(s).letterSpacing:null,
            lineRects: rects,
            qr: qr?{x:Math.round(qr.x),y:Math.round(qr.y),w:Math.round(qr.width),h:Math.round(qr.height)}:null,
            gap: (qr && rects.length) ? Math.round(qr.y - (rects[rects.length-1].y + rects[rects.length-1].h)) : null,
            fails: Array.from(document.fonts).filter(function(f){return f.status!=='loaded'}).map(function(f){return f.family+'/'+f.weight+'/'+f.status}).slice(0,6)
          });
        })()`);
        console.log('DIAG', diag);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(DIR, 'v7_fontI_live.png'), Buffer.from(shot.result.data, 'base64'));
        const ln = JSON.parse(await ev(`(function(){var r=document.querySelector('#gate .slogan').getBoundingClientRect();return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height})})()`));
        const shot2 = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, ln.x - 30), y: Math.max(0, ln.y - 20), width: ln.w + 60, height: ln.h + 40, scale: 2 } });
        fs.writeFileSync(path.join(DIR, 'v7_fontI_live_crop.png'), Buffer.from(shot2.result.data, 'base64'));
        console.log('LIVE SHOT OK');
        clearTimeout(timer); ws.close(); ch.kill(); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  ch.kill(); console.log('TIMEOUT'); process.exit(1);
})().catch(e => { console.error(e); process.exit(2); });

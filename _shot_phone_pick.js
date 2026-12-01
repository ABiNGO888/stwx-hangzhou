// 手机 UA + 竖屏：待机画面 → 点「立即开始」→ 选关弹层 全链路截图
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9398;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const BASE = process.argv[2] || 'http://127.0.0.1:8901/';
const TAG = process.argv[3] || 'ph';
const VW = parseInt(process.argv[4] || '390', 10);
const VH = parseInt(process.argv[5] || '844', 10);
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_' + TAG),
    '--window-size=' + (VW + 40) + ',' + (VH + 40), '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 200000);
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page');
      if (pg) {
        const ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map(); const logs = [];
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          if (o.method === 'Runtime.exceptionThrown') { try { logs.push('EXC ' + (o.params.exceptionDetails.exception && o.params.exceptionDetails.exception.description || o.params.exceptionDetails.text)); } catch (e) {} }
        });
        await new Promise(r => ws.on('open', r));
        const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, name), Buffer.from(s.result.data, 'base64')); };
        try { await send('Runtime.enable'); } catch (e) {}
        try { await send('Page.enable'); } catch (e) {}
        await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
        await send('Emulation.setUserAgentOverride', { userAgent: IPHONE_UA });
        await send('Page.navigate', { url: BASE + 'index.html?kiosk=hz01&nosw=1' });
        await new Promise(r => setTimeout(r, 14000));

        console.log('=== IDLE ===');
        console.log(await ev(`(function(){
          function info(sel){var e=document.querySelector(sel);if(!e)return 'no-el';var s=getComputedStyle(e);var r=e.getBoundingClientRect();
            return {d:s.display,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};}
          return JSON.stringify({
            ph: document.documentElement.classList.contains('ph'),
            gateWrap: info('#gateWrap'), gate: info('#gate'), phStart: info('#phStart'),
            slogan: info('#gate .slogan'), hintText: (document.getElementById('gateHint')||{}).textContent,
            big: !!window.__kioskBigScreen, scene: (function(){try{return (window.__kioskGameState&&window.__kioskGameState()||{}).scene}catch(e){return 'err'}})()
          }, null, 1);
        })()`));
        await shot(TAG + '_idle.png');

        // 点「立即开始」
        await ev(`(function(){ var b=document.getElementById('phStart'); if(b){b.click(); return 1;} return 0; })()`);
        await new Promise(r => setTimeout(r, 6000));
        console.log('=== PICK ===');
        console.log(await ev(`(function(){
          var L=document.getElementById('d3Layer'), F=document.getElementById('d3Frame');
          function info(sel){var e=document.querySelector(sel);if(!e)return 'no-el';var s=getComputedStyle(e);var r=e.getBoundingClientRect();
            return {d:s.display,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};}
          var inner={};
          try{
            var d=F.contentDocument;
            inner={pickD:getComputedStyle(d.getElementById('pick')).display,
              cards:[].map.call(d.querySelectorAll('.card'),function(c){var r=c.getBoundingClientRect();return Math.round(r.x)+','+Math.round(r.y)+' '+Math.round(r.width)+'x'+Math.round(r.height)}),
              hero:(function(){var e=d.getElementById('swingHero');if(!e)return 'no';var r=e.getBoundingClientRect();return Math.round(r.x)+','+Math.round(r.y)+' '+Math.round(r.width)+'x'+Math.round(r.height)})(),
              dian3: typeof (F.contentWindow.__dian3)};
          }catch(e){inner={err:String(e)}}
          return JSON.stringify({layerOn:L?L.classList.contains('on'):'no', layer:info('#d3Layer'), frameSrc:F?F.src.slice(0,100):'no', inner:inner}, null, 1);
        })()`));
        await shot(TAG + '_pick.png');
        if (logs.length) console.log('LOGS', JSON.stringify(logs.slice(-12), null, 1));
        ws.close(); ch.kill(); clearTimeout(timer); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 400));
  }
  ch.kill(); process.exit(3);
})();

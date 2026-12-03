// 诊断：手机 UA + 竖屏视口下，待机画面 / 点「开始游戏」后的状态
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9399;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const TARGET = process.argv[2] || 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
const TAG = process.argv[3] || 'phone';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_' + TAG),
    '--window-size=420,900', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 180000);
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
        const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, name), Buffer.from(s.result.data, 'base64')); };
        try { await send('Runtime.enable'); } catch (e) {}
        try { await send('Page.enable'); } catch (e) {}
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
        await send('Emulation.setUserAgentOverride', { userAgent: IPHONE_UA });
        await send('Page.navigate', { url: TARGET });
        await new Promise(r => setTimeout(r, 12000));

        const base = await ev(`(function(){
          function info(sel){var e=document.querySelector(sel);if(!e)return 'no-el';var s=getComputedStyle(e);var r=e.getBoundingClientRect();
            return {d:s.display,v:s.visibility,o:s.opacity,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};}
          var di=window.__kioskDeviceInfo||{};
          return JSON.stringify({
            href: location.href,
            vw: innerWidth, vh: innerHeight,
            big: !!window.__kioskBigScreen,
            deviceInfo: di,
            gateWrap: info('#gateWrap'), gate: info('#gate'), gateQr: info('#gateQr'),
            startBtn: info('#startBtn'), mgBtn: info('#mgBtn'),
            hasSlogan: !!document.querySelector('#gate .slogan'),
            sloganRect: info('#gate .slogan'),
            pick: info('#pick'), d3Layer: info('#d3Layer'),
            scene: (function(){try{return (window.__kioskGameState&&window.__kioskGameState()||{}).scene}catch(e){return 'err'}})(),
            runActive: (function(){try{return !!(window.__kioskRunState&&(window.__kioskRunState()||{}).active)}catch(e){return 'err'}})(),
            hasOpenPick: typeof window.__d3OpenPick,
            bootStep: window.__kioskBootStep
          }, null, 1);
        })()`);
        console.log('=== BASE ===');
        console.log(base);
        await shot(TAG + '_base.png');

        // 点右上角「开始游戏」
        await ev(`(function(){ var b=document.getElementById('startBtn'); if(b){b.click(); return 'clicked';} return 'no-btn'; })()`);
        await new Promise(r => setTimeout(r, 5000));
        const after = await ev(`(function(){
          function info(sel){var e=document.querySelector(sel);if(!e)return 'no-el';var s=getComputedStyle(e);var r=e.getBoundingClientRect();
            return {d:s.display,v:s.visibility,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};}
          var F=document.getElementById('d3Frame');
          return JSON.stringify({
            gateWrap: info('#gateWrap'), d3Layer: info('#d3Layer'), d3LayerOn: document.getElementById('d3Layer')?document.getElementById('d3Layer').classList.contains('on'):'no-el',
            frameSrc: F?F.src.slice(0,120):'no-frame',
            frameInner: (function(){try{return F.contentDocument?'ok':'null'}catch(e){return 'x-origin'}})(),
            scene: (function(){try{return (window.__kioskGameState&&window.__kioskGameState()||{}).scene}catch(e){return 'err'}})(),
            runActive: (function(){try{return !!(window.__kioskRunState&&(window.__kioskRunState()||{}).active)}catch(e){return 'err'}})(),
            guideActive: (function(){try{return !!(window.__kioskGuideActive&&window.__kioskGuideActive())}catch(e){return 'err'}})()
          }, null, 1);
        })()`);
        console.log('=== AFTER CLICK ===');
        console.log(after);
        await shot(TAG + '_after_click.png');
        if (logs.length) console.log('LOGS', JSON.stringify(logs.slice(-10), null, 1));
        ws.close();
        ch.kill(); clearTimeout(timer); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 400));
  }
  ch.kill(); process.exit(3);
})();

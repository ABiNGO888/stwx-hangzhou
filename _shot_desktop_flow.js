// 桌面 1920x1080：待机画面 → 出码 → 扫码确认 → 选关弹层 → 进关卡 全流程截图
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9396;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const TAG = process.argv[2] || 'dt';
const BASE = process.argv[3] || 'http://127.0.0.1:8901/';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_' + TAG),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 240000);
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
        const key = async () => {
          await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
        };
        try { await send('Runtime.enable'); } catch (e) {}
        try { await send('Page.enable'); } catch (e) {}
        await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: BASE + 'index.html?kiosk=hz01&nosw=1&screen=1' });
        await new Promise(r => setTimeout(r, 13000));

        console.log('IDLE', await ev(`JSON.stringify({big:!!window.__kioskBigScreen, ph:document.documentElement.classList.contains('ph'), scene:(function(){try{return (window.__kioskGameState&&window.__kioskGameState()||{}).scene}catch(e){return 'err'}})()})`));
        await shot(TAG + '_idle.png');

        // 出码（大屏第一下空格 = 自适应 + 出码，这里直接调更稳）
        await ev(`(function(){ try{ window.__kioskShowQr && window.__kioskShowQr(); }catch(e){} return 1; })()`);
        await new Promise(r => setTimeout(r, 3000));
        await shot(TAG + '_qr.png');

        // 模拟「手机已确认 + 按按钮」→ 顶层开选关弹层
        await ev(`(function(){ try{ if (window.__kioskAfterQrClosed) window.__kioskAfterQrClosed(); }catch(e){ return 'err:'+e.message; } return 1; })()`);
        await new Promise(r => setTimeout(r, 6000));
        console.log('PICK', await ev(`(function(){
          var L=document.getElementById('d3Layer'), F=document.getElementById('d3Frame');
          var inner={};
          try{ var d=F.contentDocument;
            inner={pickD:getComputedStyle(d.getElementById('pick')).display,
              cards:[].map.call(d.querySelectorAll('.card'),function(c){var r=c.getBoundingClientRect();return Math.round(r.x)+','+Math.round(r.y)+' '+Math.round(r.width)+'x'+Math.round(r.height)}),
              hero:(function(){var e=d.getElementById('swingHero');var r=e.getBoundingClientRect();return Math.round(r.x)+','+Math.round(r.y)+' '+Math.round(r.width)+'x'+Math.round(r.height)})(),
              hint:(d.getElementById('hint')||{}).textContent};
          }catch(e){inner={err:String(e)}}
          return JSON.stringify({layerOn:L?L.classList.contains('on'):'no', frameSrc:F?F.src.slice(0,90):'no', inner:inner}, null, 1);
        })()`));
        await shot(TAG + '_pick.png');

        // 左极限 → 空格 → 进前三关
        await ev(`(function(){ var F=document.getElementById('d3Frame'); F.contentWindow.__dian3.setAngle(-30); return 1; })()`);
        await key();
        await new Promise(r => setTimeout(r, 9000));
        console.log('GAME', await ev(`(function(){
          var F=document.getElementById('d3Frame');
          var inner={}; try{ var d=F.contentDocument;
            inner={gameOn:(d.getElementById('game')||{}).className, loading:(d.getElementById('loading')||{}).className,
              pickD:getComputedStyle(d.getElementById('pick')).display};
          }catch(e){inner={err:String(e)}}
          return JSON.stringify(inner);
        })()`));
        await shot(TAG + '_game.png');
        if (logs.length) console.log('LOGS', JSON.stringify(logs.slice(-10), null, 1));
        ws.close(); ch.kill(); clearTimeout(timer); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 400));
  }
  ch.kill(); process.exit(3);
})();

// 诊断：线上首页待机画面是否正常（不强制出码，只看初始态）
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9391;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = process.argv[2] || 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
const tag = process.argv[3] || 'diag';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_' + tag),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 150000);
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('workbuddy.host') >= 0);
      if (pg) {
        const ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        const logs = [];
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          if (o.method === 'Runtime.consoleAPICalled') { try { logs.push(o.params.args.map(a => a.value || a.description || '').join(' ')); } catch (e) {} }
          if (o.method === 'Runtime.exceptionThrown') { try { logs.push('EXC ' + (o.params.exceptionDetails.exception && o.params.exceptionDetails.exception.description || o.params.exceptionDetails.text)); } catch (e) {} }
        });
        await new Promise(r => ws.on('open', r));
        const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        try { await send('Runtime.enable'); } catch (e) {}
        try { await send('Page.enable'); } catch (e) {}
        await new Promise(r => setTimeout(r, 12000));
        const st = await ev(`(function(){
          function vis(id){var e=document.getElementById(id);if(!e)return 'no-el';var s=getComputedStyle(e);return s.display+'/'+s.visibility+'/op'+s.opacity;}
          var q=document.querySelector('#gateQr');
          var g=document.getElementById('gate');
          return JSON.stringify({
            href: location.href,
            title: document.title,
            bodyChildren: Array.prototype.map.call(document.body.children,function(e){return e.id||e.tagName}).slice(0,20),
            gate: vis('gate'),
            gateQr: vis('gateQr'),
            pick: vis('pick'),
            game: vis('game'),
            slogan: !!document.querySelector('#gate .slogan'),
            qrImg: q?!!q.querySelector('img'):false,
            bodyText: (document.body.innerText||'').replace(/\\s+/g,' ').slice(0,180)
          });
        })()`);
        console.log('STATE', st);
        console.log('LOGS', JSON.stringify(logs.slice(-25), null, 1));
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(DIR, tag + '_live.png'), Buffer.from(shot.result.data, 'base64'));
        console.log('SHOT OK');
        clearTimeout(timer); ws.close(); ch.kill(); process.exit(0);
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  ch.kill(); console.log('TIMEOUT'); process.exit(1);
})().catch(e => { console.error(e); process.exit(2); });

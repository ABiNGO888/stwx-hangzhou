// SW 环境验收：注册了 Service Worker 时，iframe 里的 dian3.html 不能被重写成 index.html
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9397;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
(async () => {
  // 用全新 profile，确保 SW 是「首次安装」路径
  const ud = path.join(DIR, 'cdp_v8live_' + Date.now());
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + ud,
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('workbuddy.host') >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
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

  // 等 SW 装好（预缓存清单拉完）
  const swr = await ev(`(async function(){
    try { var r = await navigator.serviceWorker.ready; return 'ready:' + (r.active ? r.active.scriptURL : 'no-active'); }
    catch(e) { return 'ERR ' + e.message; }
  })()`);
  console.log('SW', swr);
  ok(/ready:.*sw\.js/.test(String(swr)), 'Service Worker 已装好接管');
  await new Promise(r => setTimeout(r, 4000));

  // 触发选关弹层
  await ev(`(function(){ window.__kioskSessionAuthorized = true; window.__kioskSessionId = 'sw_sid'; window.__kioskAfterQrClosed(0); return 1; })()`);
  await new Promise(r => setTimeout(r, 6000));

  const st = JSON.parse(await ev(`(function(){
    var L=document.getElementById('d3Layer'), F=document.getElementById('d3Frame');
    var inner={ok:false, pick:false, hasCard:false, title:'', href:''};
    try{
      var D=F.contentDocument;
      inner.ok = !!D; inner.title = D.title; inner.href = D.location.pathname;
      inner.pick = !!D.getElementById('pick');
      inner.hasCard = !!D.getElementById('cardL');
    }catch(e){ inner.err = String(e); }
    return JSON.stringify({open:L.classList.contains('on'), src:F.src, inner:inner, mainTitle:document.title});
  })()`));
  console.log('STATE', JSON.stringify(st));
  ok(st.open === true, '选关弹层已打开');
  ok(st.inner.pick === true && st.inner.hasCard === true, '弹层内是真正的选关页（没被 SW 重写成待机页）', st.inner.title + ' / ' + st.inner.href);
  ok(st.inner.title.indexOf('3.0') >= 0, '弹层标题 = 杭州店3.0', st.inner.title);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v8_live_overlay.png'), Buffer.from(shot.result.data, 'base64'));

  console.log('\n=== ' + pass + ' pass / ' + fail + ' fail ===');
  clearTimeout(timer); ws.close(); ch.kill();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

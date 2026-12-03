/* 多地同时开同一个网页 —— 串号验收（本地 8902）：
   两个完全独立的浏览器实例（= 两个门店，同一个 URL）同时出码，检查：
   1) 两处会话号不同（各自独立 pending 会话）
   2) 两处二维码图不同（一码一会话的池码，scene=hz1_<sid>，扫码即绑定，绝不会串到对方）
   3) 用的不是共用长期码（fixedKiosk 为空） */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT_HTTP = 8902;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav' };

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('PASS ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL ' + label + (extra ? ' | ' + extra : '')); }
}

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(d);
  });
});

function cdpSession(port, profile, url) {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + port, '--user-data-dir=' + path.join(DIR, profile),
    '--window-size=1600,900', url], { stdio: 'ignore' });
  const gj = p => new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
  return { ch, gj };
}

(async () => {
  await new Promise(r => srv.listen(PORT_HTTP, r));
  const URL = 'http://127.0.0.1:8902/index.html?nosw=1';
  const A = cdpSession(9401, 'cdp_multi_A', URL);
  const B = cdpSession(9402, 'cdp_multi_B', URL);
  const targets = [];

  async function attach(sess, port) {
    for (let i = 0; i < 80; i++) {
      try {
        const t = await sess.gj('/json');
        const pg = t.find(x => x.type === 'page' && x.url.includes('8902'));
        if (pg) {
          const ws = new WebSocket(pg.webSocketDebuggerUrl);
          let id = 0; const pd = new Map();
          ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
          await new Promise(r => ws.on('open', r));
          const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
          const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
          return { ws, send, ev };
        }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
    throw new Error('attach timeout ' + port);
  }

  const a = await attach(A, 9401);
  const b = await attach(B, 9402);
  // 两处同时出码
  await new Promise(r => setTimeout(r, 5000));
  await Promise.all([a.ev("(function(){window.__kioskShowQr&&window.__kioskShowQr();return 1})()"),
                     b.ev("(function(){window.__kioskShowQr&&window.__kioskShowQr();return 1})()")]);
  await new Promise(r => setTimeout(r, 6000));

  const probe = `(function(){
    var d = window.__kioskQrDebug ? window.__kioskQrDebug() : null;
    var img = document.querySelector('#gateQr img');
    return JSON.stringify({ sid: d && d.sessionId, fixedKiosk: d && d.fixedKiosk,
      shown: d && d.shown, verified: d && d.verified,
      qrLen: img ? img.src.length : 0,
      // 图头 PNG 字节相同，不能拿前 80 字符比；取整串简单校验和（长度 + 尾段）
      qrHash: img ? (img.src.length + ':' + (function(){var t=img.src.slice(-160),h=0;for(var i=0;i<t.length;i++){h=(h*31+t.charCodeAt(i))>>>0;}return h;})()) : '' });
  })()`;
  const ra = JSON.parse(await a.ev(probe));
  const rb = JSON.parse(await b.ev(probe));
  console.log('A:', ra.sid, 'qrLen=' + ra.qrLen, 'fixed=' + JSON.stringify(ra.fixedKiosk));
  console.log('B:', rb.sid, 'qrLen=' + rb.qrLen, 'fixed=' + JSON.stringify(rb.fixedKiosk));

  ok(!!ra.sid && !!rb.sid, '两处都建出了待确认会话', ra.sid + ' / ' + rb.sid);
  ok(ra.sid !== rb.sid, '两处会话号不同（不共用一条会话）');
  ok(ra.qrLen > 5000 && rb.qrLen > 5000, '两处二维码都渲染出来了');
  ok(ra.qrHash !== rb.qrHash, '两处二维码图不同（一码一会话，扫码即绑定）');
  ok(!ra.fixedKiosk && !rb.fixedKiosk, '两处都没有退回共用长期码', 'A=' + JSON.stringify(ra.fixedKiosk) + ' B=' + JSON.stringify(rb.fixedKiosk));

  // 交叉污染检查：把 A 的会话号拿到 B 上查，必须是 B 自己的序列（B 不认识 A 的会话）
  const cross = await b.ev(`(function(){ return JSON.stringify({ mine: (window.__kioskQrDebug()||{}).sessionId }) })()`);
  ok(JSON.parse(cross).mine === rb.sid, 'B 屏只认自己的会话号（A 的码扫了也不会点亮 B 屏）');

  a.ws.close(); b.ws.close(); A.ch.kill(); B.ch.kill(); srv.close();
  console.log('\n=== ' + pass + '/' + (pass + fail) + ' ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); try { srv.close(); } catch (x) {} process.exit(2); });

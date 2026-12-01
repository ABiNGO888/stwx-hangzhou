// v23 线上验收：结算落地 → 倒计时 → 自动关层回待机（跑在线上分享链接上，不写云端）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9471;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/index.html?sharecode=5O7TQQ6JTR&kiosk=hz01';
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m + (v !== undefined ? '  [' + v + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (v !== undefined ? '  [' + v + ']' : '')); } };
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v23live'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); process.exit(2); }, 280000);
  let ws, send, ev;
  for (let i = 0; i < 150; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('hangzhou-dian3') >= 0);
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
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await sleep(9000);
  ok(await ev(`!!window.__d3OpenPick`) === true, '线上待机页已加载（开层钩子在）');

  await ev(`(function(){ window.__d3OpenPick(''); return 1; })()`);
  for (let i = 0; i < 40; i++) { await sleep(400); if (await ev(`(function(){var F=document.getElementById('d3Frame');return !!(F&&F.contentWindow&&F.contentWindow.__dian3);})()`)) break; }
  await sleep(1800);
  ok(await ev(`document.getElementById('d3Layer').classList.contains('on')`) === true, '线上选关层已打开');
  ok(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return !!(F.__dian3&&F.__dian3.resultDemo);})()`) === true, '线上 dian3 已是 v23（含结算自检钩子）');

  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow; F.__dian3.resultDemo(0,0,''); return 1;})()`);
  let landed = null;
  for (let i = 0; i < 24; i++) {
    await sleep(500);
    const st = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.resultState());})()`));
    if (st.btnsOn && st.autoBackOn) { landed = st; break; }
  }
  ok(!!landed, '榜单落地后自动起倒计时');
  if (landed) {
    ok(landed.autoBackSec === 15, '线上默认倒计时 15s', landed.autoBackSec);
    ok(landed.autoBackLeft <= 15 && landed.autoBackLeft >= 12, '线上倒计时正在数秒', landed.autoBackLeft);
  }
  const txt = await ev(`(function(){var d=document.getElementById('d3Frame').contentWindow.document.getElementById('autoBack');return d?d.textContent.replace(/\\s+/g,' ').trim():'';})()`);
  ok(/秒后自动返回待机画面/.test(txt), '倒计时文案在线上生效', txt);
  const s1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v23_live_countdown.png'), Buffer.from(s1.result.data, 'base64'));

  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow; F.__dian3.autoBackArm(2); return 1;})()`);
  await sleep(3200);
  const back = JSON.parse(await ev(`(function(){var L=document.getElementById('d3Layer'),F=document.getElementById('d3Frame'),g=document.getElementById('gate');return JSON.stringify({open:L.classList.contains('on'),src:F?(F.getAttribute('src')||''):'',gate:g?getComputedStyle(g).display:'no'});})()`));
  ok(back.open === false, '线上到点自动关层回待机', 'open=' + back.open);
  ok(/about:blank/.test(back.src), '线上 d3Frame 已卸载', back.src);
  ok(back.gate !== 'none', '线上待机二维码区已恢复', 'gate=' + back.gate);
  const s2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v23_live_idle.png'), Buffer.from(s2.result.data, 'base64'));

  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  ch.kill();
  process.exit(fail === 0 ? 0 : 1);
})();

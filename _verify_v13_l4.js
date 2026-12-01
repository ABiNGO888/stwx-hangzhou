// v13 验收：右卡→穿越影片不可快进→片尾进九龙→空格可启动游戏
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9425;
const WEB = 8925;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) {
      const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r);
      return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v13l4'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 150000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + ((r.result.exceptionDetails.exception || {}).description || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(9000);
  ok((await ev(`typeof window.__d3OpenPick`)) === 'function', '业务脚本就绪');
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v13l4';window.__kioskAfterQrClosed(0);return 1;})()`);
  await sleep(3500);
  ok((await ev(`window.__d3LayerOpen()`)) === true, '待机→选关弹层');

  const S = `function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;var w=D.getElementById('warp'),v=D.getElementById('warpVideo');return JSON.stringify({on:w.classList.contains('on'),paused:v.paused,t:Math.round(v.currentTime*100)/100,dur:isFinite(v.duration)?Math.round(v.duration*100)/100:0,hint:D.getElementById('warpSkip').textContent,src:D.querySelector('script[src^="dian3.js"]').getAttribute('src'),err:v.error&&v.error.code,ns:v.networkState,rs:v.readyState,can:v.canPlayType&&v.canPlayType('video/mp4'),vsrc:v.currentSrc});}`;
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardR').click();return 1;})()`);
  await sleep(2400);   // [v17] 选卡后先进 1s「翻滚跳入关卡中央」动画，动画结束才起穿越影片
  let s1 = JSON.parse(await ev(`(${S})()`));
  console.log('  [WARP-1]', JSON.stringify(s1));
  ok(s1.on === true && s1.paused === false && s1.t > 0, '选右卡→穿越影片正在播放', 't=' + s1.t + '/' + s1.dur);
  ok(s1.hint.indexOf('跳过') < 0, '影片提示已去掉「跳过」', s1.hint);
  ok(/v=(1[1-9]|[2-9][0-9])/.test(s1.src), '选关脚本版本号已更新', s1.src);

  // 影片期间按空格：只吞不推进
  await ev(`window.__d3Press()`);
  await sleep(700);
  let s2 = JSON.parse(await ev(`(${S})()`));
  console.log('  [WARP-2]', JSON.stringify(s2));
  ok(s2.on === true && s2.t >= s1.t, '影片期间按空格不快进', s1.t + '→' + s2.t);

  // 等片尾自然结束
  let elapsed = 0, s3 = null;
  while (elapsed < 50000) {
    await sleep(700); elapsed += 700;
    s3 = JSON.parse(await ev(`(${S})()`));
    if (!s3.on) break;
  }
  console.log('  [WARP-END]', JSON.stringify(s3), 'wait=' + elapsed + 'ms');
  ok(s3.on === false, '影片自然播完才收起', 'wait=' + elapsed + 'ms');
  await sleep(1500);
  let st = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;var pf=D.getElementById('preloadFrame');var G=pf.contentWindow;var ph='';try{ph=(G.JiulongGame&&G.JiulongGame.getState&&G.JiulongGame.getState().phase)||''}catch(e){}return JSON.stringify({shown:pf.classList.contains('show'),pick:getComputedStyle(D.getElementById('pick')).display,phase:ph,loading:getComputedStyle(D.getElementById('loading')).display});})()`));
  console.log('  [L4]', JSON.stringify(st));
  ok(st.shown === true && st.pick === 'none', '片尾→九龙上台', 'pick=' + st.pick);
  ok(st.phase === 'intro', '九龙停在封面 intro（未被影片期间空格偷跑）', st.phase);
  try { const sh = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, 'v13_l4_cover.png'), Buffer.from(sh.result.data, 'base64')); console.log('  [shot] v13_l4_cover.png'); } catch (e) {}

  // 空格启动
  await ev(`window.__d3Press()`);
  await sleep(1300);
  let ph2 = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var G=F.document.getElementById('preloadFrame').contentWindow;try{return (G.JiulongGame&&G.JiulongGame.getState&&G.JiulongGame.getState().phase)||''}catch(e){return 'EXC'}})()`);
  console.log('  [L4-PHASE]', ph2);
  ok(ph2 !== 'intro' && ph2 !== 'EXC' && ph2 !== '', '空格启动九龙游戏', 'phase=' + ph2);
  try { const sh = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, 'v13_l4_started.png'), Buffer.from(sh.result.data, 'base64')); console.log('  [shot] v13_l4_started.png'); } catch (e) {}

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V13 L4 WARP VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

// v12 验收：①选关页舌根落在阿蜥口中 ②左卡前三关真横屏（含版本号修复后的脚本）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9424;
const WEB = 8924;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': M[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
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
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v12tongue'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 120000);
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
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 9000));
  ok((await ev(`typeof window.__d3OpenPick`)) === 'function', '业务脚本就绪');
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v12tongue';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r => setTimeout(r, 3500));
  ok((await ev(`window.__d3LayerOpen()`)) === true, '待机→选关弹层');

  // [v17] 阿蜥改成 canvas 绘制后，舌头起点/层级由 __d3Hero.info() 给出：
  //   mouth = 嘴里那一点（体心 + 旋转后的嘴部锚点偏移），drawOrder = 人物>舌头>锚点。
  const T0 = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.__dian3.setAngle(0);return JSON.stringify(F.__d3Hero.info());})()`));
  console.log('  [TONGUE]', JSON.stringify({ mouth: T0.mouth, body: T0.body, order: T0.drawOrder, anchor: T0.anchor }));
  // 舌根竖直落在「体心正上方」（frame 0 头朝上、嘴在头顶中线），且离锚点还有一段距离
  ok(Math.abs(T0.mouth.x - T0.body.x) <= 2, '舌根在阿蜥头顶中线上（从口中出，不偏左右）', 'dx=' + (T0.mouth.x - T0.body.x));
  ok(T0.mouth.y < T0.body.y - T0.size * 0.15, '舌根在头部（体心上方 0.15 体高以上）', 'dy=' + (T0.body.y - T0.mouth.y));
  ok(T0.mouth.y > T0.anchor.y + 4, '舌头真的有长度（嘴在锚点下方）', 'mouth=' + T0.mouth.y + ' anchor=' + T0.anchor.y);
  ok(T0.drawOrder === 'pose>tongue>anchor', '绘制顺序：人物 → 舌头压在人物上 → 锚点压舌头末端', T0.drawOrder);
  const srcNow = await ev(`document.getElementById('d3Frame').contentWindow.document.querySelector('script[src^="dian3.js"]').getAttribute('src')`);
  ok(/v=(1[2-9]|[2-9][0-9])/.test(srcNow), '选关脚本版本号已更新', srcNow);
  try { const sh = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, 'v12_tongue_pick.png'), Buffer.from(sh.result.data, 'base64')); console.log('  [shot] v12_tongue_pick.png'); } catch (e) {}

  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r => setTimeout(r, 3200));
  await ev(`window.__d3Press()`);
  await new Promise(r => setTimeout(r, 1200));
  const HZ = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var gf=F.document.getElementById('gameFrame');var G=gf.contentWindow;var st=G.getComputedStyle(G.document.getElementById('bgSideStatic'));var r=gf.getBoundingClientRect();return JSON.stringify({vw:innerWidth,vh:innerHeight,frW:Math.round(r.width),frH:Math.round(r.height),tf:getComputedStyle(gf).transform,sidesSt:st.display});})()`));
  console.log('  [HZ]', JSON.stringify(HZ));
  ok(HZ.frW === HZ.vw && HZ.frH === HZ.vh && HZ.tf === 'none', '左卡 iframe 全屏铺满无变换', HZ.frW + 'x' + HZ.frH);
  ok(HZ.sidesSt === 'none', '对局无左右 LOGO 侧栏', HZ.sidesSt);
  ok(Math.abs(HZ.vw / HZ.vh - 16 / 9) < 0.05, '16:9 横屏视口', HZ.vw + 'x' + HZ.vh);
  try { const sh = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, 'v12_tongue_game.png'), Buffer.from(sh.result.data, 'base64')); console.log('  [shot] v12_tongue_game.png'); } catch (e) {}

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V12 TONGUE + LANDSCAPE VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

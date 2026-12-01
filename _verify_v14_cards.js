// v14 验收：①选关卡 16:9 横幅 ②碰到的卡 8fps 游戏画面帧/没碰到显示首页 ③黑底动态LOGO墙
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9428, WEB = 8928;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v14cards'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 130000);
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
  await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v14cards';window.__kioskAfterQrClosed(0);return 1;})()`);
  await new Promise(r => setTimeout(r, 3500));
  ok((await ev(`window.__d3LayerOpen()`)) === true, '待机→选关弹层');

  const D = await ev(`(function(){
    var P=document.getElementById('d3Layer'),F=P.querySelector('.d3wall');
    var inner=document.getElementById('d3Frame').contentWindow,D=inner.document;
    var L=D.getElementById('frameL'),R=D.getElementById('frameR'),cL=D.getElementById('cardL'),cR=D.getElementById('cardR');
    function ratio(el){var r=el.getBoundingClientRect();return Math.round(r.width/r.height*100)/100;}
    return JSON.stringify({
      wallRows:F?F.querySelectorAll('.row').length:0,
      wallAnim:F?getComputedStyle(F.querySelector('.row')).animationName:'',
      d3src:D.querySelector('script[src^="dian3.js"]').getAttribute('src'),
      ratioL:ratio(L),ratioR:ratio(R),
      homeL:D.querySelector('#frameL img.home').getAttribute('src'),
      homeR:D.querySelector('#frameR img.home').getAttribute('src'),
      seqLN:D.querySelectorAll('#frameL img.seq').length,
      seqRN:D.querySelectorAll('#frameR img.seq').length,
      // [v30] 右卡静态帧退役，改挂实机视频
      vidR:(function(){var v=D.querySelector('#frameR video.pv');return v?(v.getAttribute('src')||''):'';})(),
      // [v32] 左卡静态帧也退役（改视频），没有 img.seq 元素
      seqLsrc: (D.querySelector('#frameL img.seq')||{getAttribute:function(){return '';}}).getAttribute('src'),
      vidL:(function(){var v=D.querySelector('#frameL video.pv');return v?(v.getAttribute('src')||''):'';})(),
      playingL:cL.classList.contains('playing'),playingR:cR.classList.contains('playing')
    });})()`);
  const S = JSON.parse(D);
  console.log('  [D]', JSON.stringify(S));
  ok(S.wallRows === 3 && S.wallAnim === 'd3LogoScroll', '父页黑底动态LOGO墙3行跑马灯', S.wallRows + '/' + S.wallAnim);
  ok(/v=(1[4-9]|[2-9][0-9])/.test(S.d3src), '选关脚本版本 >= v14', S.d3src);
  ok(Math.abs(S.ratioL - 16/9) < 0.1 && Math.abs(S.ratioR - 16/9) < 0.1, '两卡画面区 16:9 横幅', 'L=' + S.ratioL + ' R=' + S.ratioR);
  ok(S.homeL.indexOf('left/logo.jpg') > 0 && S.homeR.indexOf('right/f01.png') > 0, '两卡首页封面正确', S.homeL + ' | ' + S.homeR);
  // [v32] 两卡静态帧都退役：左卡挂白娘子片段、右卡挂九龙片段
  ok(S.seqLN === 0 && S.vidL.indexOf('left_card.mp4') > 0, '左卡静态帧退役，改挂实机视频 left_card.mp4', S.seqLN + ' ' + S.vidL);
  ok(S.vidR.indexOf('right_card.mp4') > 0, '右卡仍挂实机视频 right_card.mp4', S.vidR);
  // [v30 2026-11-30 用户] 右卡不再是 10 张静态帧，改成「首页 2s → 实机视频」无限循环
  ok(S.seqRN === 0, '右卡不再注入静态游戏帧（v30 起改视频）', String(S.seqRN));
  ok(S.vidR.indexOf('right_card.mp4') > 0, '右卡挂着实机预览视频 media/right_card.mp4', String(S.vidR));
  ok(S.playingR === false, '右卡永远不进 .playing（否则首页态会露黑底）', 'R=' + S.playingR);

  // 首页封面可见性：playing 的卡 home 隐藏，另一张可见
  const VIS = await ev(`(function(){var D=document.getElementById('d3Frame').contentWindow.document;
    var cL=D.getElementById('cardL'),cR=D.getElementById('cardR');
    function op(el){return getComputedStyle(el).opacity;}
    return JSON.stringify({pl:cL.classList.contains('playing'),homeL:op(D.querySelector('#frameL img.home')),homeR:op(D.querySelector('#frameR img.home')),seqLOn:D.querySelectorAll('#frameL img.seq.on').length,seqROn:D.querySelectorAll('#frameR img.seq.on').length});})()`);
  const V = JSON.parse(VIS); console.log('  [VIS]', JSON.stringify(V));
  // [v30] 右卡 home 恒可见（视频盖在上面，视频结束时靠它垫底不闪黑），左卡按 playing 切
  ok(V.homeR === '1', '右卡首页图恒显示（视频层的垫底）', 'homeR=' + V.homeR);
  if (V.pl) {
    ok(V.homeL === '0', '左卡被阿蜥压住时首页隐藏、播真实游戏帧', 'homeL=' + V.homeL);
  } else {
    ok(V.homeL === '1', '左卡未被压住时显示静态首页', 'homeL=' + V.homeL);
  }
  ok(V.seqLOn === 0 && V.seqROn === 0, '两卡均无静态帧（v30 右 / v32 左 都改视频）', V.seqLOn + '/' + V.seqROn);

  // [v30] 右卡视频循环真的在跑（父页读 iframe 内的自检钩子）
  const VID = JSON.parse(await ev(`JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.cardVideo())`));
  console.log('  [VID]', JSON.stringify(VID));
  ok(VID.exists === true && VID.muted === true, '右卡视频元素存在且静音（无手势可自动播放）', 'muted=' + VID.muted);
  ok(VID.running === true, '右卡视频循环处于运行态', 'running=' + VID.running);
  ok(Math.abs(VID.dur - 3.03) < 0.25 && VID.homeMs === 2000, '节奏 = 首页 2s + 视频 3.03s', 'home=' + VID.homeMs + ' dur=' + VID.dur);

  // 8fps 推进：连续采样 500ms 内帧 src 是否变化
  const f1 = await ev(`(function(){var D=document.getElementById('d3Frame').contentWindow.document;var e=D.querySelector('#frameL img.seq.on');return e?e.src:'';})()`);
  await new Promise(r => setTimeout(r, 500));
  const f2 = await ev(`(function(){var D=document.getElementById('d3Frame').contentWindow.document;var e=D.querySelector('#frameL img.seq.on');return e?e.src:'';})()`);
  // [v32] 两卡静态帧退役，改验左卡视频循环在运行（视频时间推进由 v32 脚本专测）
  const VIDL = JSON.parse(await ev('JSON.stringify(document.getElementById("d3Frame").contentWindow.__dian3.cardVideoLeft())'));
  ok(VIDL.exists === true && VIDL.muted === true && VIDL.running === true, '左卡视频元素存在/静音/循环运行', 'muted=' + VIDL.muted + ' running=' + VIDL.running);
  ok(Math.abs(VIDL.dur - 7.03) < 0.4 && VIDL.homeMs === 2000, '左卡节奏 = 首页 2s + 白娘子片段 7.03s', 'home=' + VIDL.homeMs + ' dur=' + VIDL.dur);

  try { const sh = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, 'v14_cards_pick.png'), Buffer.from(sh.result.data, 'base64')); console.log('  [shot] v14_cards_pick.png'); } catch (e) {}

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V14 CARDS VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

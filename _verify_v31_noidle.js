// v31 验收：选完关卡不许「先回待机画面再进关卡」
//   判据：选卡后任意一拍都不允许出现「加载遮罩已撤 + 本关 iframe 还没开局 + iframe 内待机层正在显示」
//   另验：遮罩内容（封面图/关卡名）、撤罩时 runActive 已 true、撤罩后待机层已收
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9433;
const WEB = 8933;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) {
      const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v31noidle'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 200000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async (n) => { try { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); console.log('  [shot] ' + n); } catch (e) {} };

  // ---------- 静态口径 ----------
  const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  const js = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  ok(/dian3\.js\?v=(31|3[2-9]|[4-9][0-9])/.test(html), 'dian3.html 引用 dian3.js?v>=31');
  ok(/radial-gradient\(circle at 50% 40%,#101a2e/.test(html), '加载遮罩底改成完全不透明的深色渐变，不再透出待机画面');
  ok(/id="ldShot"/.test(html) && /id="ldText"/.test(html), '遮罩里有封面图与关卡名节点');
  ok(js.indexOf('waitPreGameReady()') > 0, '前三关撤罩走 waitPreGameReady（不再固定 500ms）');
  ok(js.indexOf("d.source === 'dian3-game-ready'") > 0, '监听 index.html skipgate 的 game-ready 消息');
  ok(js.indexOf("rs && rs.active") > 0, '轮询 iframe 内 __kioskRunState().active 作为开局判据');
  // [v39] 兜底上限从 6000 放宽到 9000（撤罩要等「active + 1500ms 稳定期」，6s 太紧）
  ok(/Date\.now\(\) - t0 > (6000|9000)\)/.test(js), '兜底超时（≥6s），引擎异常也不会永远黑屏');

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await sleep(1200);
  await shot('v31_0_pick.png');

  const SAMPLE = `(function(){
    var D3=document.getElementById('d3Frame').contentWindow, D3D=D3.document;
    var GF=D3D.getElementById('gameFrame'), GW=GF?GF.contentWindow:null, GD=GW?GW.document:null;
    function disp(el){return el?getComputedStyle(el).display:'-';}
    var gv=GD?GD.getElementById('bgVideos'):null;
    var gw=GD?GD.getElementById('gateWrap'):null;
    var rs=null; try{ rs=GW&&GW.__kioskRunState?GW.__kioskRunState():null; }catch(e){}
    var ld=D3D.getElementById('loading');
    return JSON.stringify({
      loading: ld?ld.classList.contains('on'):'-',
      gameOn: D3D.getElementById('game')?D3D.getElementById('game').classList.contains('on'):'-',
      pickDisp: disp(D3D.getElementById('pick')),
      ldImg: (D3D.getElementById('ldShot')||{}).src ? String(D3D.getElementById('ldShot').src).split('/').slice(-2).join('/') : '',
      ldText: (D3D.getElementById('ldText')||{}).textContent || '',
      runActive: rs?(!!rs.active):null,
      bgVid: gv?disp(gv):'-',
      vidDisp: (GD&&GD.querySelector('#bgVideos video'))?disp(GD.querySelector('#bgVideos video')):'-',
      vidPaused: (GD&&GD.querySelector('#bgVideos video'))?GD.querySelector('#bgVideos video').paused:'-',
      gate: gw?disp(gw):'-'
    });})()`;

  const t0 = Date.now();
  const rows = [];
  await ev("(function(){var F=document.getElementById('d3Frame').contentWindow;return F.__dian3Press?String(F.__dian3Press()):'x';})()");
  let shotDone = 0;
  for (let i = 0; i < 42; i++) {
    const s = JSON.parse(await ev(SAMPLE));
    s.dt = Date.now() - t0; rows.push(s);
    if (s.loading && shotDone === 0) { shotDone = 1; await shot('v31_1_loading.png'); }
    await sleep(90);
  }
  console.log('dt | loading | game | runActive | vidDisp | vidPaused | ldText');
  rows.forEach(r => console.log([r.dt, r.loading, r.gameOn, r.runActive, r.vidDisp, r.vidPaused, r.ldText].join(' | ')));

  // ---------- ① 遮罩出现且带封面/文案 ----------
  const withMask = rows.filter(r => r.loading === true);
  ok(withMask.length > 0, '选卡后出现「正在进入关卡」遮罩', withMask.length + ' 拍');
  const maskInfo = withMask.find(r => r.ldImg.indexOf('logo.jpg') >= 0);
  ok(!!maskInfo, '遮罩封面 = 所选关卡（前三关 logo.jpg）', maskInfo ? maskInfo.ldImg : '-');
  ok(!!maskInfo && /(前三关|杭州限定版关卡)/.test(maskInfo.ldText), '遮罩文案写明关卡名', maskInfo ? maskInfo.ldText : '-');
  ok(rows.some(r => r.gameOn === true), '已进入游戏层（#game.on）');

  // ---------- ② 核心：不许出现「撤罩了但还没开局」的窗口 ----------
  const bad = rows.filter(r => r.gameOn === true && r.loading === false && r.runActive !== true);
  console.log('  [bad 窗口] ' + (bad.length ? bad.map(r => r.dt + 'ms').join(',') : '无'));
  ok(bad.length === 0, '全程没有「遮罩已撤、游戏还没开局」的窗口（= 不会闪回待机）', bad.length + ' 拍');

  // ---------- ③ 撤罩那一拍：游戏已开局 ----------
  const firstUnmask = rows.findIndex((r, i) => i > 0 && rows[i - 1].loading === true && r.loading === false);
  const atUnmask = firstUnmask > 0 ? rows[firstUnmask] : null;
  ok(!!atUnmask && atUnmask.runActive === true, '撤罩那一刻本关已经开局（runActive=true）', atUnmask ? 'dt=' + atUnmask.dt + ' active=' + atUnmask.runActive : '-');
  ok(!!atUnmask && atUnmask.gameOn === true, '撤罩那一刻已在游戏层内', atUnmask ? 'game=' + atUnmask.gameOn : '-');
  const last = rows[rows.length - 1];
  ok(last.bgVid === 'none', '进关后 iframe 内待机视频层已收掉', 'bgVid=' + last.bgVid);
  await shot('v31_2_ingame.png');

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V31 NO-IDLE-FLASH VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

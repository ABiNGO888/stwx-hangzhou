// v35 验收（本地服务，父页弹层路径＝现场路径）：
//   ① 翻滚期遮罩半透明：身后的关卡卡片图片仍可见（截图+计算样式 opacity/背景 alpha）
//   ② 穿越影片期间空格无效：焦点拉回外壳 + 九龙收到 pause + iframe 装了捕获盾；播完停在 intro 首页
//   ③ 播完后再按空格才正式开局（phase 离开 intro）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9445, WEB = 8945;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m + (v !== undefined ? '  [' + v + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (v !== undefined ? '  [' + v + ']' : '')); } };
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v35verify'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 260000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || '').slice(0, 120); return r.result && r.result.result ? r.result.result.value : null; };
        break; }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };
  const key = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 }); await sleep(120); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 }); };
  const D3 = "document.getElementById('d3Frame').contentWindow";
  const l4phase = `String((function(){try{return ${D3}.document.getElementById('preloadFrame').contentWindow.JiulongGame.getState().phase;}catch(e){return 'err';}})())`;

  // 静态断言：源码标记
  const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  const js = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
  ok(/dian3\.js\?v=(3[5-9]|[4-9]\d)/.test(html), 'dian3.html 引用 dian3.js?v>=35');
  ok(sw.indexOf('[D3-V35-ROLL-PIC-WARP-SHIELD]') > 0, 'sw 带 v35 标记');
  ok(js.indexOf('function armWarpKeyShield()') > 0 && js.indexOf('function disarmWarpKeyShield()') > 0, '穿越键盘盾函数就位');
  ok(js.indexOf("command: 'pause'") > 0 && js.indexOf("command: 'resume'") > 0, '起播 pause / 播完 resume 就位');
  const rcBlock = (html.match(/#rollCover\{[^}]*\}/) || [''])[0];
  ok(rcBlock.indexOf('rgba(') > 0 && rcBlock.indexOf('#101a2e') < 0, '翻滚遮罩改半透明 rgba（非全不透明）');

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  console.log('openPick:', await ev("String(window.__d3OpenPick('v35sid'))"));
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await ev("!!(" + D3 + ".__dian3)")) === true) break; }
  await sleep(1000);

  // ===== ① 翻滚期：选左卡（pre，避免等九龙预加载），采样遮罩 alpha + 卡片可见 =====
  console.log('\n== ① 翻滚遮罩半透明，卡片可见 ==');
  await ev(D3 + ".document.getElementById('cardL').click()");
  await sleep(320);
  const roll = JSON.parse(await ev(`JSON.stringify((function(){
    var D=${D3}.document, r=D.getElementById('rollCover'), p=D.getElementById('pick');
    var c=D.getElementById('cardL'), h=c.querySelector('.frame img.home');
    function cs(e){return getComputedStyle(e);}
    return {
      rollOn:r?r.classList.contains('on'):false,
      rollBg:r?cs(r).backgroundImage:'',
      pickDisp:p?cs(p).display:'-',
      homeDisp:h?cs(h).display:'-',
      homeOpacity:h?cs(h).opacity:'-',
      cardFilter:c?cs(c).filter:'-'
    };
  })())`));
  console.log('  翻滚期采样: ' + JSON.stringify(roll));
  ok(roll.rollOn === true, '翻滚期遮罩已铺');
  ok(roll.rollBg.indexOf('rgba') >= 0, '遮罩背景为半透明 rgba', roll.rollBg.slice(0, 60));
  ok(roll.pickDisp !== 'none', '选关页仍在（未被 display:none）', roll.pickDisp);
  ok(roll.homeDisp !== 'none' && Number(roll.homeOpacity) > 0, '卡片首页图片仍可见', 'disp=' + roll.homeDisp + ' opacity=' + roll.homeOpacity);
  await shot('v35_roll_card_visible.png');

  // 等这一关结束（或退出）回到选关页，准备测右卡穿越
  // 直接强退到选关页（不依赖前三关玩完）
  await ev(D3 + ".__dian3BackToPick && " + D3 + ".__dian3BackToPick()");
  await sleep(600);
  // 若探针名不同，兜底：重载选关层
  const hasPick = await ev(`(function(){var d=${D3}.document;var p=d.getElementById('pick');return p&&p.style.display!=='none';})()`);
  if (!hasPick) { console.log('  (backToPick 探针不可用，重载页面)'); await send('Page.reload', {}); await sleep(2500); await ev("String(window.__d3OpenPick('v35sid2'))"); await sleep(1200); }

  // ===== ② 九龙穿越期：等预加载，选右卡，影片期间连按空格 =====
  console.log('\n== ② 穿越影片期间空格无效 ==');
  let pre = null;
  for (let i = 0; i < 90; i++) {
    pre = JSON.parse(await ev(`JSON.stringify(${D3}.__dian3.preloadState())`) || '{}');
    if (pre.state === 'ready') break;
    await sleep(500);
  }
  ok(pre && pre.state === 'ready', '九龙后台实例已就绪', pre && pre.state);
  await ev(D3 + ".document.getElementById('cardR').click()");
  let w = null;
  for (let i = 0; i < 50; i++) {
    w = JSON.parse(await ev(`JSON.stringify(${D3}.__dian3.warpState())`) || '{}');
    if (w.active) break;
    await sleep(150);
  }
  ok(!!(w && w.active), '穿越影片已起播', w && w.t + 's');
  await sleep(450);  // 等盾的 100ms 定时器装上
  const shield = JSON.parse(await ev(`JSON.stringify((function(){
    var D=${D3}.document, pf=D.getElementById('preloadFrame'), w=pf&&pf.contentWindow;
    return { hasShield: !!(w&&w.__d3WarpShield), paused: !!(w&&w.__kioskPaused) };
  })())`));
  console.log('  盾状态: ' + JSON.stringify(shield));
  ok(shield.hasShield === true, '九龙 iframe 已装捕获阶段键盘盾');

  await sleep(1500);
  const before = JSON.parse(await ev(`JSON.stringify(${D3}.__dian3.warpState())`) || '{}');
  const phBefore = await ev(l4phase);
  await key(); await sleep(200); await key(); await sleep(250);
  const after = JSON.parse(await ev(`JSON.stringify(${D3}.__dian3.warpState())`) || '{}');
  const phAfter = await ev(l4phase);
  ok(after.active === true && after.t >= before.t - 0.2, '影片期间连按空格不会跳段', before.t + ' → ' + after.t);
  ok(phAfter === phBefore, '影片期间九龙阶段未被空格推进', phBefore + ' → ' + phAfter);
  await shot('v35_warp_space_ignored.png');

  // 等播完
  let maxT = 0, endW = null;
  for (let i = 0; i < 120; i++) {
    const s = JSON.parse(await ev(`JSON.stringify(${D3}.__dian3.warpState())`) || '{}');
    if (s.t > maxT) maxT = s.t;
    if (!s.active) { endW = s; break; }
    await sleep(200);
  }
  ok(!!endW, '影片播完切台（非 45s 兜底）', 'maxT=' + maxT + 's');
  ok(maxT >= (w.dur || 10) - 0.8, '影片完整播完（没被按键截断）', maxT + '/' + w.dur);

  // 播完停在 intro 首页，且 2.5s 不自动开局
  await sleep(900);
  const ph1 = await ev(l4phase);
  ok(ph1 === 'intro', '播完停在第四关首页（phase=intro）', ph1);
  const shield2 = await ev(`(function(){var w=${D3}.document.getElementById('preloadFrame').contentWindow;return !!(w&&w.__d3WarpShield);})()`);
  ok(shield2 === false, '播完后键盘盾已撤（可正常按键）', 'shield=' + shield2);
  await shot('v35_l4_cover.png');
  await sleep(2500);
  const ph2 = await ev(l4phase);
  ok(ph2 === 'intro', '2.5s 内没有自动开局', ph2);

  // 播完后按键 → 正式开局
  await key();
  let ph3 = 'intro';
  for (let i = 0; i < 16; i++) { await sleep(200); ph3 = await ev(l4phase); if (ph3 && ph3 !== 'intro') break; }
  ok(ph3 !== 'intro', '播完后按空格才正式进入游戏', ph3);
  await shot('v35_l4_started.png');

  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})();

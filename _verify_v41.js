// v41 验收：过关回选关页后「按按钮完全没反应」的焦点回收修复
//   根因：backToPick 只把 gameFrame.src 设为 about:blank，焦点仍挂在 iframe 上；
//         键盘事件按焦点路由进空白文档，跨文档不冒泡 → 顶层与 d3Frame 的 keydown 都收不到。
//   用法：node _verify_v41.js → 「=== V41 VERIFY PASS (n/n) ===」，退出码 0
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9479, WEB = 8979;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const SRV = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, b) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': M[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(b);
  });
});
SRV.listen(WEB, '127.0.0.1');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  \u2713 ' + name); }
  else { fail++; console.log('  \u274c ' + name + (extra !== undefined ? '  \u2190 ' + JSON.stringify(extra) : '')); }
}

const dian3Src = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const dian3Html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
const coreSrc = fs.readFileSync(path.join(DIR, 'runtime/core_runtime.js'), 'utf8');

// ---------- A. 静态 ----------
console.log('\n[A] 静态：焦点回收函数与三个调用点');
ok('dian3.js 定义 reclaimFocus', /function reclaimFocus\s*\(/.test(dian3Src));
ok('reclaimFocus 会 blur gameFrame', /function reclaimFocus[\s\S]{0,600}gameFrame\.blur/.test(dian3Src));
ok('reclaimFocus 会 blur preloadFrame', /function reclaimFocus[\s\S]{0,600}preloadFrame\.blur/.test(dian3Src));
ok('reclaimFocus 会把焦点交给本文档 body', /function reclaimFocus[\s\S]{0,900}b\.focus/.test(dian3Src));

const fnBlock = (name) => {
  const i = dian3Src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  // 取到下一个顶层 function 定义前（够用）
  const j = dian3Src.indexOf('\n  function ', i + 10);
  return dian3Src.slice(i, j > 0 ? j : i + 4000);
};
ok('backToPick 里调用了 reclaimFocus', /reclaimFocus\(\)/.test(fnBlock('backToPick')));
ok('showResult 里调用了 reclaimFocus', /reclaimFocus\(\)/.test(fnBlock('showResult')));
ok('backToIdle 里调用了 reclaimFocus', /reclaimFocus\(\)/.test(fnBlock('backToIdle')));
ok('调用点在 gameFrame 被设成 about:blank 之后（backToPick）', (function () {
  const b = fnBlock('backToPick');
  const iBlank = b.indexOf("gameFrame.src = 'about:blank'");
  const iRe = b.indexOf('reclaimFocus()');
  return iBlank >= 0 && iRe > iBlank;
})());

console.log('\n[B] 静态：版本与缓存一致性');
ok('dian3.html 引用 dian3.js?v>=41（v41 修复未被回退）', (function(){var m=/dian3\.js\?v=(\d+)/.exec(dian3Html);return !!m && Number(m[1])>=41;})());
ok('sw.js 保留 V41 标记（v42 起不是首行）', /\[D3-V41-FOCUS-RECLAIM\]/.test(swSrc));
ok('v40 起手闸门仍在（未被回退）', /KIOSK_START_GATE_TIMEOUT_MS/.test(coreSrc) && /armKioskStartGate/.test(coreSrc));

// ---------- 动态 ----------
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v41verify'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);

  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          else if (o.method === 'Runtime.exceptionThrown') {
            const d = o.params.exceptionDetails || {};
            console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text));
          }
        });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); try { SRV.close(); } catch (e) {} process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };
  // 真实浏览器按键（走焦点路由，不是合成事件）—— 这正是原先所有自检漏掉的那条路
  const realKey = async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(80);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  };

  for (let i = 0; i < 60; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }

  const P = `JSON.stringify((function(){
    var F=document.getElementById('d3Frame'),W=F.contentWindow,D=W.document,G=D.getElementById('gameFrame');
    var s=W.__dian3.state();
    return {order:s.order,idx:s.idx,active:s.active,
      d3Act:D.activeElement?D.activeElement.tagName+'#'+(D.activeElement.id||''):'',
      focusInGame: !!(G && D.activeElement===G),
      pick:D.getElementById('pick').style.display,
      hint:D.getElementById('hint').textContent};})())`;
  const p = async () => { const raw = await ev(P); try { return JSON.parse(raw); } catch (e) { return { order: [], idx: 0, active: false, d3Act: '', focusInGame: false, pick: 'none', hint: '' }; } };

  // C. 决定性：真玩家路径（焦点在游戏 iframe 里玩完一关）
  console.log('\n[C] 动态：焦点在游戏 iframe → 过关回选关页 → 真实按键能否进另一关');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('L');return 1;})()");
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await p()).active) break; }
  await sleep(900);
  const focusRet = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var G=D.getElementById('gameFrame');try{G.contentWindow.focus();}catch(e){}return 'ok';})()");
  ok('能把真实焦点放进游戏 iframe（模拟玩家操作）', focusRet === 'ok');
  await sleep(400);
  const inGame = await p();
  ok('焦点确实在 gameFrame 上（前提成立）', inGame.focusInGame === true, inGame.d3Act);
  await realKey();
  await sleep(1000);

  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.forceDone('pre',3200,true);return 1;})()");
  for (let i = 0; i < 80; i++) { await sleep(250); const s = await p(); if (!s.active && s.pick !== 'none') break; }
  const back = await p();
  ok('已回到选关页（已过关态）', back.active === false && back.pick === 'flex', back);
  ok('提示文案是「按 空格 进入另一关」', /进入另一关/.test(back.hint), back.hint);
  ok('★焦点已从 gameFrame 收回（这是本次修复的核心断言）', back.focusInGame === false, back.d3Act);
  ok('焦点落到了选关层本文档', back.d3Act === 'BODY#' || back.d3Act === 'BODY', back.d3Act);
  await shot('v41_verify_pick.png');

  await realKey(); await sleep(2200);
  const a1 = await p();
  ok('★真实按键一次即进入另一关（九龙）', JSON.stringify(a1.order) === '["l4"]', { order: a1.order, active: a1.active });
  ok('进入后选关页已收起', a1.pick === 'none', a1.pick);

  // D. 两关都结束 → 结算页
  console.log('\n[D] 动态：两关都结束 → 结算页');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.forceDone('l4',0,false);return 1;})()");
  let two = null;
  for (let i = 0; i < 12; i++) { await sleep(250); const s = await p(); if (s.pick === 'none') { two = s; break; } }
  ok('两关都结束后离开选关页（进结算）', !!two && two.pick === 'none', two && two.pick);
  ok('结算态没有残留摇摆', !!two && two.active === false, two && two.active);
  await shot('v41_verify_end.png');

  // E. 结算（v42 起：6s 彩带庆祝 + 0.7s 淡出 + 3s 倒计时）→ 自动回待机 → 重开层 → 左卡起手闸门仍然生效
  console.log('\n[E] 动态：回待机后重开层，左卡起手闸门（v40）仍在');
  for (let i = 0; i < 110; i++) { if ((await ev('window.__d3LayerOpen?window.__d3LayerOpen():null')) === false) break; await sleep(300); }
  for (let i = 0; i < 40; i++) { if ((await ev('typeof window.__d3OpenPick')) === 'function') break; await sleep(400); }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame') && document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('L');return 1;})()");
  let gate = null;
  for (let i = 0; i < 80; i++) {
    await sleep(300);
    const g = await ev("(function(){try{var G=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame');var w=G&&G.contentWindow;if(!w||!w.__kioskRunState) return '';var rs=w.__kioskRunState();var gs=w.__kioskGameState?w.__kioskGameState():{};rs.scene=gs&&gs.scene;return JSON.stringify(rs);}catch(e){return '';}})()");
    if (g && g.indexOf('"waitStart":true') >= 0) { gate = JSON.parse(g); break; }
  }
  ok('进左卡后 waitStart 生效（物理冻结等按钮）', !!gate && gate.waitStart === true, gate && gate.waitStart);
  ok('等待时场景已是 playing（关卡已加载）', !!gate && gate.scene === 'playing', gate && gate.scene);

  console.log('\n=== V41 VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) {}
  try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})();

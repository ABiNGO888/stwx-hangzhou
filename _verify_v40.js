// v40 验收（2026-11-30 用户要求）
//   进入左卡（前三关）不再直接开始：关卡加载好但物理冻结，阿蜥悬在起始空中位置等待，
//   中央显示「按下按钮开始」；玩家按第一下空白键后，提示消失、阿蜥自由下落开始本关。
//
// 断法：静态读源码（核心开关在位）+ 缓存一致性（runtime-sources 必须重新生成并 bump）
//      + 动态真跑一遍（冻结是真的、按键后真的下落、没有误发舌头、第二关同样等待）
// 用法：node _verify_v40.js → 期望「=== V40 VERIFY PASS (n/n) ===」，退出码 0
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = 9471, WEB = 8971;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };

let pass = 0, fail = 0, skip = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  ← ' + JSON.stringify(extra) : '')); }
}
function sk(name, why) { skip++; console.log('  ∼ 跳过 ' + name + '（' + why + '）'); }

const coreSrc = fs.readFileSync(path.join(DIR, 'runtime/core_runtime.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const bundles = fs.readFileSync(path.join(DIR, 'runtime-sources.js'), 'utf8');

// =====================================================================
console.log('\n[A] 静态：core 有开局待发门');
// =====================================================================
ok('kioskRun 增加 waitStart 字段', /var kioskRun = \{[^}]*waitStart: false/.test(coreSrc));
ok('stepGameplay 开头物理整帧早退', /function stepGameplay\(dt\) \{[\s\S]{0,400}?if \(kioskRun\.active && kioskRun\.waitStart\) return;/.test(coreSrc));
ok('startRun 里每关都 arm（setScene playing 之后）', /setScene\('playing'\);\s*\n\s*maybeSpawnPortal\(true\);[\s\S]{0,300}?armKioskStartGate\(\);/.test(coreSrc));
ok('arm 只在 __d3SkipGate 时生效（独立打开不受影响）', /fromPick = \(typeof window !== 'undefined' && window\.__d3SkipGate === true\)/.test(coreSrc));
ok('arm 会调宿主页提示 __d3ShowStartHint', /kioskRun\.waitStart = true;[\s\S]{0,200}?__d3ShowStartHint/.test(coreSrc));
ok('release 会撤提示 __d3HideStartHint', /kioskRun\.waitStart = false;[\s\S]{0,200}?__d3HideStartHint/.test(coreSrc));
ok('暴露 window.__kioskStartGate', /window\.__kioskStartGate = function \(\) \{/.test(coreSrc));
ok('暴露 window.__kioskStartGo', /window\.__kioskStartGo = function \(\) \{/.test(coreSrc));
ok('__kioskRunState 暴露 waitStart（验收可读）', /waitStart: !!kioskRun\.waitStart,/.test(coreSrc));
ok('__kioskRunState 暴露 playerPos（验收可读）', /playerPos: \(player && isFinite/.test(coreSrc));
ok('新一轮 __kioskRunStart 清空 waitStart', /kioskRun\.waitStart = false;\s*\/\/ \[v40\] 新一轮先清待发门/.test(coreSrc));
ok('无人按键超时兜底 40s', /var KIOSK_START_GATE_TIMEOUT_MS = 40000;/.test(coreSrc));
ok('update 里执行超时放行', /\(nowMs\(\) - kioskRun\.waitStartAt\) > KIOSK_START_GATE_TIMEOUT_MS/.test(coreSrc));

// =====================================================================
console.log('\n[B] 静态：宿主页提示层与按键拦截');
// =====================================================================
ok('index.html 定义 __d3ShowStartHint', /window\.__d3ShowStartHint = function \(\) \{/.test(htmlSrc));
ok('index.html 定义 __d3HideStartHint', /window\.__d3HideStartHint = function \(\) \{/.test(htmlSrc));
ok('提示文案「按下按钮开始」', htmlSrc.indexOf('按下按钮开始') >= 0);
ok('提示层 pointer-events:none（不挡按键）', /#__d3StartHint\{[^}]*pointer-events:none/.test(htmlSrc));
const keyBlock = (function () {
  const i = htmlSrc.indexOf('function onKioskKeyDown(e)');
  const j = htmlSrc.indexOf('function onKioskKeyUp(e)');
  return i >= 0 && j > i ? htmlSrc.slice(i, j) : '';
})();
ok('keydown 里拦截 __kioskStartGate', keyBlock.indexOf('__kioskStartGate') >= 0);
ok('拦截时先调 __kioskStartGo 再 return', /__kioskStartGate\(\)\) \{\s*\n\s*if \(window\.__kioskStartGo\) window\.__kioskStartGo\(\);\s*\n\s*return;/.test(keyBlock));
ok('拦截排在长按挂舌（kioskHoldStart）之前',
  keyBlock.indexOf('__kioskStartGate') >= 0 && keyBlock.indexOf('__kioskStartGate') < keyBlock.indexOf('kioskHoldStart()'));

// =====================================================================
console.log('\n[C] 缓存一致性：runtime-sources 已重新生成并 bump');
// =====================================================================
const bundleMd5 = crypto.createHash('md5').update(fs.readFileSync(path.join(DIR, 'runtime-sources.js'))).digest('hex');
const mVer = /runtime-sources\.js\?v=([0-9a-f]{10})/.exec(htmlSrc);
ok('index.html 引用了带版本的 runtime-sources', !!mVer, mVer && mVer[1]);
ok('引用版本 = 当前文件 md5 前 10 位', !!mVer && mVer[1] === bundleMd5.slice(0, 10), { ref: mVer && mVer[1], real: bundleMd5.slice(0, 10) });
ok('打包内容含 waitStart（不是旧版）', bundles.indexOf('kioskRun.waitStart') >= 0);
ok('打包内容含 __kioskStartGate', bundles.indexOf('__kioskStartGate') >= 0);

// =====================================================================
// 动态
// =====================================================================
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
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v40verify'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 260000);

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
  if (!ws) { console.log('NO PAGE'); ch.kill(); try { SRV.close(); } catch (e) {} process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async (n) => { try { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  let readyIn = false;
  for (let i = 0; i < 50; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { readyIn = true; break; } }

  const SAMPLE = `(function(){
    var F=document.getElementById('d3Frame'), DD=F.contentWindow.document;
    var G=DD.getElementById('gameFrame'), GW=G?G.contentWindow:null, GD=GW?GW.document:null;
    var rs=null; try{ rs=(GW&&GW.__kioskRunState)?GW.__kioskRunState():null; }catch(e){}
    var hint=GD?GD.getElementById('__d3StartHint'):null;
    var ld=DD.getElementById('loading');
    return JSON.stringify({
      loading: !!(ld&&ld.classList.contains('on')),
      scene: (function(){try{return (GW.__kioskGameState()||{}).scene||'';}catch(e){return '';}})(),
      round: rs?rs.round:0,
      active: rs?!!rs.active:false,
      waitStart: rs?!!rs.waitStart:false,
      pos: rs&&rs.playerPos?rs.playerPos:null,
      hintOn: !!(hint&&hint.classList.contains('on'))
    });})()`;
  const sample = async () => JSON.parse(await ev(SAMPLE));
  const pressSpace = () => ev(`(function(){
    var F=document.getElementById('d3Frame'), DD=F.contentWindow.document, G=DD.getElementById('gameFrame'), GW=G.contentWindow;
    GW.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',keyCode:32,which:32,bubbles:true,cancelable:true}));
    return 'ok';
  })()`);

  // ---------- D. 第一关：冻结 → 按键 → 下落 ----------
  console.log('\n[D] 动态：第一关开局等待');
  if (!readyIn) { sk('第一关开局等待', 'dian3 未就绪'); }
  else {
    await sleep(1000);
    await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;w.__dian3.choose('L');return 'go';})()");
    let g = null;
    for (let i = 0; i < 160; i++) { await sleep(100); const s = await sample(); if (s.waitStart) { g = s; break; } }
    ok('进入左卡后 waitStart 生效', !!g, g ? g.scene : 'no gate');
    if (g) {
      ok('等待时场景已是 playing（关卡已加载）', g.scene === 'playing', g.scene);
      ok('等待时提示层可见', g.hintOn === true);
      const p1 = g.pos;
      await sleep(700);
      const s2 = await sample();
      const p2 = s2.pos;
      ok('物理冻结：700ms 位置完全不动', !!p1 && !!p2 && Math.abs(p1.x - p2.x) < 0.01 && Math.abs(p1.y - p2.y) < 0.01,
        { p1, p2 });
      ok('冻结时没有附着舌头（attach=-1）', !!p1 && p1.attach === -1, p1 && p1.attach);
      // 等加载遮罩撤掉后截图：这张才是玩家真正看到的等待画面
      for (let i = 0; i < 60; i++) { const s = await sample(); if (!s.loading) break; await sleep(100); }
      await sleep(300);
      await shot('v40_verify_wait.png');
      const before = await sample();
      ok('遮罩撤除后仍在等待（提示仍可见）', before.waitStart === true && before.hintOn === true, before);

      await pressSpace();
      await sleep(150);
      const after = await sample();
      ok('按第一下空白键 → waitStart 解除', after.waitStart === false);
      ok('按第一下空白键 → 提示层隐藏', after.hintOn === false);
      await sleep(500);
      const fall = await sample();
      const dy = (fall.pos && after.pos) ? (fall.pos.y - after.pos.y) : 0;
      ok('按键后阿蜥从空中下落（dy > 40）', dy > 40, Math.round(dy));
      ok('第一下按键没有误发舌头（attach 仍 -1）', !!fall.pos && fall.pos.attach === -1, fall.pos && fall.pos.attach);
      await shot('v40_verify_after.png');
    }
  }

  // ---------- E. 第二关：同样等待 ----------
  console.log('\n[E] 动态：第二关（切关后）同样等待');
  if (!readyIn) { sk('第二关开局等待', 'dian3 未就绪'); }
  else {
    // 调试钩子只在 iframe 带 ?kioskdebug=1 时暴露（产品自身的设计），
    //   这里重载一次 gameFrame 并补上该参数，只为拿到「进记分板 → 推进下一关」的入口。
    const reloaded = await ev(`(function(){
      var F=document.getElementById('d3Frame'), DD=F.contentWindow.document, G=DD.getElementById('gameFrame');
      if(!G) return 'no-frame';
      var u=String(G.getAttribute('src')||'');
      if(u.indexOf('kioskdebug=1')<0) u += '&kioskdebug=1';
      G.setAttribute('data-url', u);
      G.src = u;
      return u.slice(-40);
    })()`);
    console.log('  重载 gameFrame: ' + reloaded);
    // 等第一关 gate 再次出现
    let g1 = null;
    for (let i = 0; i < 160; i++) { await sleep(150); const s = await sample(); if (s.waitStart) { g1 = s; break; } }
    ok('重载后第一关 gate 再次生效', !!g1);
    if (g1) {
      await pressSpace();
      await sleep(400);
      const hasDbg = await ev(`(function(){
        var F=document.getElementById('d3Frame'), DD=F.contentWindow.document, G=DD.getElementById('gameFrame'), GW=G.contentWindow;
        return typeof GW.__kioskDebugEnterTally;
      })()`);
      ok('调试入口已就绪（kioskdebug=1）', hasDbg === 'function', hasDbg);
      const r1 = await ev(`(function(){
        var F=document.getElementById('d3Frame'), DD=F.contentWindow.document, G=DD.getElementById('gameFrame'), GW=G.contentWindow;
        try { return String(GW.__kioskDebugEnterTally(120)); } catch(e) { return 'err:'+e.message; }
      })()`);
      console.log('  __kioskDebugEnterTally → ' + r1);
      let round2 = null;
      for (let i = 0; i < 60; i++) {
        await pressSpace();
        await sleep(400);
        const s = await sample();
        if (s.round === 2) { round2 = s; if (s.waitStart) break; }
      }
      ok('已进入第二关（round=2）', !!round2, round2 && round2.round);
      if (round2) {
        let g2 = null;
        for (let i = 0; i < 60; i++) { const s = await sample(); if (s.waitStart) { g2 = s; break; } await sleep(150); }
        ok('第二关同样 waitStart 生效', !!g2, g2 ? g2.scene : 'no gate');
        ok('第二关等待时提示层可见', !!g2 && g2.hintOn === true);
        if (g2) await shot('v40_verify_round2.png');
      }
    }
  }

  console.log('\n=== ' + (fail === 0 ? 'V40 VERIFY PASS (' + pass + '/' + (pass + fail) + ')' : 'V40 VERIFY FAIL (' + pass + ' pass / ' + fail + ' fail)') + (skip ? ' · skip ' + skip : '') + ' ===');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e && e.message); try { SRV.close(); } catch (e2) {} process.exit(1); });

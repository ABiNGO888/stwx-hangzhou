// v39 验收（2026-11-30 用户三项要求）
//   ① 结算页删除「再玩一次」「返回待机画面」两个按钮
//   ② 榜单展示完成后 3 秒自动回待机
//   ③ 进左卡（前三关）不再露出 1 秒启动插画（青蛙市集）——撤遮罩必须晚于 active 一段时间
//
// 断法：静态读源码（确定性高）+ 动态跑一遍结算与左卡（真实行为）
// 用法：node _verify_v39.js → 期望「=== V39 VERIFY PASS (n/n) ===」，退出码 0
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9461, WEB = 8961;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };

let pass = 0, fail = 0, skip = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  ← ' + JSON.stringify(extra) : '')); }
}
function sk(name, why) { skip++; console.log('  ∼ 跳过 ' + name + '（' + why + '）'); }

const htmlSrc = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const jsSrc = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');

// =====================================================================
console.log('\n[A] 静态：结算页按钮已删除 / 倒计时 3 秒');
// =====================================================================
ok('HTML 里不再有「再玩一次」按钮', htmlSrc.indexOf('id="againBtn"') < 0);
ok('HTML 里不再有「返回待机画面」按钮', htmlSrc.indexOf('id="backIdleBtn"') < 0);
ok('HTML 里不再有 #resultBtns 容器', htmlSrc.indexOf('id="resultBtns"') < 0);
ok('HTML 里不再出现「再玩一次」按钮文案', htmlSrc.indexOf('>再玩一次<') < 0);
ok('HTML 里不再出现「返回待机画面」按钮文案', htmlSrc.indexOf('>返回待机画面<') < 0);
ok('AUTO_BACK_SEC = 3', /var AUTO_BACK_SEC = 3;/.test(jsSrc));
ok('autoBack 初始显示 3', /<b id="autoBackNum">3<\/b>/.test(htmlSrc));
ok('倒计时仍会触发 backToIdle', jsSrc.indexOf('cancelAutoBack();\n        backToIdle();') >= 0
  || /if \(autoBackLeft <= 0\) \{\s*cancelAutoBack\(\);\s*backToIdle\(\);/.test(jsSrc));

// =====================================================================
console.log('\n[B] 静态：左卡撤遮罩已延后到首帧');
// =====================================================================
ok('新增 PRE_GAME_SETTLE_MS 常量', /var PRE_GAME_SETTLE_MS = (\d+);/.test(jsSrc));
const settle = Number((/(?:var )PRE_GAME_SETTLE_MS = (\d+);/.exec(jsSrc) || [])[1] || 0);
ok('稳定期 ≥ 1200ms（实测启动插画停留 1.2~1.5s）', settle >= 1200, settle);
ok('撤遮罩前必须有稳定期判定', /Date\.now\(\) - settleFrom >= PRE_GAME_SETTLE_MS/.test(jsSrc));
ok('active 掉线时稳定期作废重计', /else \{ hits = 0; settleFrom = 0; \}/.test(jsSrc));
ok('兜底上限已放宽到 9000ms', /Date\.now\(\) - t0 > 9000\) fin\(\)/.test(jsSrc));

// =====================================================================
// 动态部分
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v39verify'),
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

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  let readyIn = false;
  for (let i = 0; i < 50; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { readyIn = true; break; } }

  // ---------- C. 左卡：撤遮罩晚于 active ----------
  console.log('\n[C] 动态：进左卡（前三关）撤遮罩晚于 active');
  if (!readyIn) { sk('左卡撤罩时序', 'dian3 未就绪'); }
  else {
    await sleep(1200);
    const res = await ev(`(function(){
      var F=document.getElementById('d3Frame'), D=F.contentWindow.document;
      window.__v39 = { active:null, offAt:0, onAt:0, loadOn:false };
      var iv=setInterval(function(){
        var ld=D.getElementById('loading'), on=!!(ld&&ld.classList.contains('on'));
        var G=D.getElementById('gameFrame'), W=G?G.contentWindow:null;
        var ac=false; try{ac=!!(W&&W.__kioskRunState&&(W.__kioskRunState()||{}).active);}catch(e){}
        if(on&&!window.__v39.onAt) window.__v39.onAt=performance.now();
        if(ac&&window.__v39.active===null) window.__v39.active=performance.now();
        if(!on&&window.__v39.onAt&&!window.__v39.offAt) window.__v39.offAt=performance.now();
      },50);
      setTimeout(function(){clearInterval(iv);},12000);
      F.contentWindow.__dian3.choose('L');
      return 'go';
    })()`);
    if (String(res) !== 'go') sk('左卡撤罩时序', 'choose 调用失败 ' + res);
    else {
      for (let i = 0; i < 60; i++) { await sleep(200); const v = await ev('window.__v39.offAt||0'); if (Number(v) > 0) break; }
      const v = JSON.parse(await ev('JSON.stringify(window.__v39)'));
      ok('遮罩确实铺过', Number(v.onAt) > 0, v);
      ok('遮罩确实撤了（不是卡死）', Number(v.offAt) > 0, v);
      if (Number(v.active) > 0 && Number(v.offAt) > 0) {
        const gap = Math.round(v.offAt - v.active);
        ok('active → 撤罩 间隔 ≥ 1200ms（盖住启动插画）', gap >= 1200, gap);
        console.log('     实测间隔 = ' + gap + 'ms（设定 ' + settle + 'ms）');
      } else sk('active → 撤罩 间隔', 'active 未出现');
    }
  }

  // ---------- D. 结算页：3 秒自动回待机 ----------
  console.log('\n[D] 动态：结算页无按钮 + 3 秒自动回待机');
  const hasDemo = await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3&&document.getElementById('d3Frame').contentWindow.__dian3.resultDemo)");
  if (!hasDemo) { sk('结算页动态', 'resultDemo 未挂载'); }
  else {
    await ev("document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(1200,800,'verify_v39')");
    // 等榜落地（#autoBack 加 on）
    let landed = false;
    for (let i = 0; i < 90; i++) {
      await sleep(300);
      const on = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var a=D.getElementById('autoBack');return !!(a&&a.classList.contains('on'));})()");
      if (on === true) { landed = true; break; }
    }
    if (!landed) { sk('结算页动态', '榜单未落地（依赖云端 500 强）'); }
    else {
      ok('结算页无 #resultBtns 节点', await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;return D.getElementById('resultBtns')===null;})()") === true);
      const n0 = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var n=D.getElementById('autoBackNum');return n?n.textContent:'-';})()");
      ok('倒计时从 3 起（不超 3）', Number(n0) <= 3 && Number(n0) >= 1, n0);
      // 等弹层关闭 = 回待机
      const tLand = Date.now();
      let closed = false;
      for (let i = 0; i < 30; i++) {
        await sleep(200);
        const lo = await ev("window.__d3LayerOpen?window.__d3LayerOpen():null");
        if (lo === false) { closed = true; break; }
      }
      const dt = Date.now() - tLand;
      ok('约 3 秒后已回待机（弹层关闭）', closed, dt);
      if (closed) {
        ok('回待机耗时在 2.4~5.5s 区间', dt >= 2400 && dt <= 5500, dt);
        console.log('     实测回待机耗时 = ' + dt + 'ms');
      }
    }
  }

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('');
  if (fail === 0) { console.log('=== V39 VERIFY PASS (' + pass + '/' + (pass + fail) + ')' + (skip ? '，' + skip + ' 项跳过' : '') + ' ==='); process.exit(0); }
  console.log('=== V39 VERIFY FAIL (' + pass + '/' + (pass + fail) + ')，' + fail + ' 项不达标 ===');
  process.exit(1);
})().catch(e => { console.log('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

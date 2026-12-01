// v36 验收：① 对外文案统一「杭州限定版关卡」 ② 只剩一关时空格/轻触强制直进那关（与摆向无关）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9460, WEB = 8960;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL_ = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01';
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
const ok = (c, m, e) => { if (c) { pass++; console.log('  PASS ' + m + (e ? '  [' + e + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (e ? '  [' + e + ']' : '')); } };

(async () => {
  /* ---------- 静态断言 ---------- */
  const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  const js = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  const idx = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
  const l4b = fs.readFileSync(path.join(DIR, 'l4-bridge.js'), 'utf8');
  const jl = fs.readFileSync(path.join(DIR, 'jiulong.html'), 'utf8');
  ok(/dian3\.js\?v=(3[6-9]|[4-9]\d)/.test(html), 'dian3.html 引用 dian3.js?v>=36');
  ok(sw.indexOf('[D3-V36-LABEL-PICK]') > 0, 'SW 版本标记 D3-V36');
  ok(html.indexOf('阿蜥摆到左边玩「杭州限定版关卡」') > 0, '选关副标题已改对外名');
  ok(html.indexOf('<div class="badge">杭州限定版关卡</div>') > 0, '左卡角标已改对外名');
  ok(html.indexOf('<b>超级舌阿蜥 · 杭州限定版关卡</b>') > 0, '左卡卡名已改对外名');
  ok(!/class="badge"[^>]*>前三关/.test(html) && html.indexOf('<b>超级舌阿蜥 · 前三关</b>') < 0, '选关页无残留「前三关」文案');
  ok(js.indexOf("labels: { pre: '杭州限定版关卡'") > 0, '结算行 labels 已改对外名');
  ok(js.indexOf("'正在进入 · 超级舌阿蜥 杭州限定版关卡'") > 0, '加载封面文案已改对外名');
  ok(js.indexOf("return PRE_SUB_LABELS[round] || '杭州限定版关卡'") > 0, '关卡名兜底已改对外名');
  ok(idx.indexOf('杭州限定版关卡与九龙救白蛇任选') > 0 && idx.indexOf('杭州限定版关卡 / 九龙救白蛇 任选') > 0, '页面 meta 描述已改对外名');
  ok(l4b.indexOf('杭州限定版关卡累计') > 0, '第四关顶栏累计文案已改对外名');
  ok(jl.indexOf('杭州限定版关卡累计 <b>${carryScore}</b>') > 0, '九龙结算行累计文案已改对外名');
  ok(js.indexOf("c.classList.toggle('solo', sessAny() && !sessAll() && !dn)") > 0, '剩余卡 solo 常亮标记已加');
  ok(html.indexOf('.card.solo:not(.done)') > 0, 'solo 红框样式已加');
  ok(js.indexOf("if (sessAny() && !sessAll()) side = sess.done.pre ? 'R' : 'L';") > 0, 'press() 只剩一关强制改选');
  ok(js.indexOf("if (sessAny() && !sessAll()) sideT = sess.done.pre ? 'R' : 'L';") > 0, 'touchend 只剩一关强制改选');

  /* ---------- 浏览器运行 ---------- */
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v36'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL_], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 280000);
  let ws, send, ev;
  for (let i = 0; i < 150; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || '').slice(0, 140); return r.result && r.result.result ? r.result.result.value : null; };
        break; }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { fs.writeFileSync(path.join(DIR, n), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } catch (e) {} };

  for (let i = 0; i < 50; i++) { await sleep(300); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick('v36sid'))");
  for (let i = 0; i < 50; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await sleep(900);

  const labels = JSON.parse(await ev(`(function(){var d=document.getElementById('d3Frame').contentWindow.document;return JSON.stringify({
    sub:d.getElementById('subtitle').textContent,
    badgeL:d.querySelector('#cardL .badge').textContent,
    capL:d.querySelector('#cardL .cap b').textContent,
    badgeR:d.querySelector('#cardR .badge').textContent
  });})()`));
  ok(labels.sub.indexOf('杭州限定版关卡') >= 0 && labels.sub.indexOf('前三关') < 0, '运行态副标题为对外名', labels.sub);
  ok(labels.badgeL === '杭州限定版关卡', '运行态左卡角标为对外名', labels.badgeL);
  ok(labels.capL.indexOf('杭州限定版关卡') >= 0, '运行态左卡卡名为对外名', labels.capL);
  ok(labels.badgeR === '九龙救白蛇', '运行态右卡角标未受影响', labels.badgeR);
  await shot('v36_1_pick_labels.png');

  // 进左卡 → 快清过关 → 回选关页
  await ev(`(function(){document.getElementById('d3Frame').contentWindow.document.getElementById('cardL').click();return 1;})()`);
  await sleep(3200);
  await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;if(W.__dian3QuickClear)W.__dian3QuickClear();return 1;})()`);
  await sleep(3600);
  const done = JSON.parse(await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow,D=W.document;var p=W.__dian3.progress();return JSON.stringify({doneL:p.cardL.done,doneR:p.cardR.done,soloL:D.getElementById('cardL').classList.contains('solo'),soloR:D.getElementById('cardR').classList.contains('solo'),title:p.title,hint:p.hint,shown:p.pickShown});})()`));
  ok(done.doneL === true && done.doneR === false, '左侧关卡已过、九龙未过', JSON.stringify(done));
  ok(done.soloR === true && done.soloL === false, '只剩右侧九龙可选：右卡常亮红框、左卡不亮', 'soloL=' + done.soloL + ' soloR=' + done.soloR);
  ok(done.title.indexOf('已过关') >= 0, '标题提示请选择另一关', done.title);
  await shot('v36_2_pick_done_solo.png');

  // 强制阿蜥摆向已灰掉的左卡，再按空格：仍必须进九龙
  await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;W.__dian3.setAngle(-30);return 1;})()`);
  await sleep(120);
  const sw1 = JSON.parse(await ev("(function(){var W=document.getElementById('d3Frame').contentWindow;return JSON.stringify(W.__dian3.swingState());})()"));
  ok(sw1.side === 'L', '阿蜥已强行摆向灰掉的左卡（复现现场）', 'side=' + sw1.side);
  await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;W.__dian3Press();return 1;})()`);
  await sleep(2000);
  let rs = JSON.parse(await ev("(function(){var W=document.getElementById('d3Frame').contentWindow;return JSON.stringify(W.__dian3.state());})()"));
  ok(rs.order && rs.order.join(',') === 'l4', '摆向灰卡时按空格仍直进九龙', 'order=' + (rs.order || []).join(','));
  ok(rs.active === true, '九龙流程已启动（不再卡住）', 'active=' + rs.active);
  const warp = JSON.parse(await ev(`(function(){var D=document.getElementById('d3Frame').contentWindow.document,v=D.getElementById('warpVideo');return JSON.stringify({on:D.getElementById('warp').classList.contains('on'),t:v?+v.currentTime.toFixed(2):-1,muted:v?v.muted:null});})()`));
  ok(warp.on === true && warp.t > 0, '穿越影片正在播放', JSON.stringify(warp));
  await shot('v36_3_warp.png');
  // 穿越期连按空格不跳段
  for (let i = 0; i < 3; i++) { await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;W.__dian3Press();return 1;})()`); await sleep(180); }
  const warp2 = JSON.parse(await ev(`(function(){var D=document.getElementById('d3Frame').contentWindow.document,v=D.getElementById('warpVideo');return JSON.stringify({on:D.getElementById('warp').classList.contains('on'),t:v?+v.currentTime.toFixed(2):-1});})()`));
  ok(warp2.on === true && warp2.t >= warp.t, '穿越期连按空格不跳段（v35 保持）', 't=' + warp.t + '→' + warp2.t);

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n===== ' + pass + ' pass / ' + fail + ' fail =====');
  if (fail) process.exit(1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

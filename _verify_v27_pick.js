// v27 验收：一关一回合 + 选关页「已过关」灰卡
//   ① 一次只打一关：choose('L') → run.order=['pre']（原来是 ['pre','l4'] 连打）
//   ② 打完一关 → 回选择画面（不是待机）：#pick 显示、刚过的那张卡 gray + 绿勾 + 「已过关」、
//      卡面退回静态首页图（.seq 不显示）、不再有 active 红框、不可再选（choose 被拦 + 抖动 + 提示变红）
//   ③ 阿蜥照样左右摇摆（swing.running=true 且角度在变）
//   ④ 另一张卡仍可选；两关都打完 → 总分弹窗 total = 两关相加 → 500 强榜
//   ⑤ 「再玩一次」清空进度 → 两卡都恢复可选
//   ⑥ 只打完一关就停在选关页 → 30s 兜底倒计时（本脚本压到 2s）到点自动结算上榜
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9471, WEB = 8971;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.JPG': 'image/jpeg', '.PNG': 'image/png' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = +rg[1], en = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 }); fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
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
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v27pick'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01'], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 420000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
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
  await send('Page.enable', {});
  await send('Runtime.enable', {});
  await sleep(9000);

  const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, name), Buffer.from(s.result.data, 'base64')); };
  const openLayer = async () => {
    await ev(`(function(){ window.__kioskSessionAuthorized=true; window.__kioskSessionId='v27sid'; window.__kioskAfterQrClosed(0); return 1; })()`);
    for (let i = 0; i < 50; i++) { await sleep(400); if (await ev(`(function(){var F=document.getElementById('d3Frame');return !!(F&&F.contentWindow&&F.contentWindow.__dian3);})()`)) break; }
    await sleep(1800);
  };
  const F = 'document.getElementById("d3Frame").contentWindow.__dian3';
  const prog = () => ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; return JSON.stringify(F.__dian3.progress()); })()`).then(JSON.parse);
  const st = () => ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; return JSON.stringify(F.__dian3.state()); })()`).then(JSON.parse);
  const call = (js) => ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; ${js}; return 1; })()`);

  console.log('== ① 初始选关页');
  await openLayer();
  let P = await prog();
  ok(P.pickShown === true, '选择画面已显示');
  ok(P.cardL && P.cardL.done === false && P.cardR.done === false, '两卡初始都没标记已过关');
  ok(P.cardL.maskDisplay === 'none' && P.cardR.maskDisplay === 'none', '两张卡的勾选遮罩都是隐藏的');
  ok(P.swingRunning === true, '阿蜥在摇摆（初始）');
  ok(P.title.indexOf('请选择你要进入的关卡') === 0, '标题是初始文案', P.title);

  console.log('== ② 选左卡：本回合只跑前三关（不再连打九龙）');
  await call(`F.__dian3.choose('L')`);
  await sleep(2600);
  let S = await st();
  ok(S.active === true, '已进入关卡');
  ok(JSON.stringify(S.order) === JSON.stringify(['pre']), 'run.order 只有前三关（一关一回合）', JSON.stringify(S.order));

  console.log('== ③ 前三关打完 → 回选择画面（不是回待机）');
  await call(`F.__dian3.forceDone('pre', 1234, true)`);
  await sleep(1200);
  P = await prog();
  const layerOn = await ev(`document.getElementById('d3Layer').classList.contains('on')`);
  ok(layerOn === true, '选关层仍然开着（没有回待机）');
  ok(P.pickShown === true, '#pick 重新显示 = 回到选择画面');
  ok(P.resultShown === false, '没有直接跳结算榜');
  ok(P.cardL.done === true, '左卡标记为已过关');
  ok(P.cardL.maskDisplay === 'flex', '左卡叠加了勾选遮罩');
  ok(/linear-gradient/.test(P.cardL.chkBg || ''), '遮罩里是绿色渐变的勾', (P.cardL.chkBg || '').slice(0, 46));
  ok(/75, 240, 154|76, 240, 154/.test(P.cardL.chkBg || ''), '勾的绿色是 #4bf09a', '');
  ok(P.cardL.chkSize > 30, '勾的尺寸够大', Math.round(P.cardL.chkSize) + 'px');
  ok(P.cardL.label === '已过关', '遮罩文案「已过关」', P.cardL.label);
  ok(/grayscale/.test(P.cardL.homeFilter || ''), '卡面首页图被灰化', P.cardL.homeFilter);
  // [v32] 左卡静态帧已彻底退役（改成视频循环），没有 .seq 元素 → seqDisplay 为空串；
  //   旧口径（v27 灰卡只藏 .seq）时是 'none'。两者都表示「动态帧不在画面上」。
  ok(P.cardL.seqDisplay === 'none' || P.cardL.seqDisplay === '', '动态游戏帧已撤掉（回到静态首页图）', P.cardL.seqDisplay);
  ok(P.cardL.homeOpacity === '1', '首页图重新可见', P.cardL.homeOpacity);
  ok(P.cardL.active === false, '灰卡不再显示红色高亮框');
  ok(P.cardR.done === false && P.cardR.maskDisplay === 'none', '另一张卡保持可选');
  ok(P.swingRunning === true, '回到选择画面后阿蜥继续摇摆');
  const a1 = (await prog()).swingAngle;
  await sleep(500);
  const a2 = (await prog()).swingAngle;
  ok(a1 !== a2, '摇摆角度在变化（真的在动）', a1 + ' → ' + a2);
  ok(P.title.indexOf('已过关') === 0, '标题切到「已过关 · 请选择另一关」', P.title);
  ok(P.hint.indexOf('灰色关卡不可再选') >= 0, '提示写明灰色关卡不可再选', P.hint);
  ok(P.pickIdleLeft > 0 && /秒后按已得分结算上榜/.test(P.pickCountText), '起了兜底倒计时', P.pickCountText);
  await shot('v27_1_pick_done.png');

  /* [v34 口径更新] 原契约「点灰卡被拦下 → 抖动/提示变红」已不存在：
     现改为「只剩一关时点灰卡自动改选另一关」（修现场卡住/无法选下一关），
     由 _verify_v34_pickfix.js 专测。本脚本只保留灰卡外观断言，流程继续按「选右卡」走。 */
  console.log('== ④ 灰卡外观（不可选状态）；自动改选行为见 v34 脚本');
  S = await st();
  P = await prog();
  const aria = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return F.document.getElementById('cardL').getAttribute('aria-disabled');})()`);
  ok(S.active === false && P.pickShown === true, '仍停在选择画面、未开局');
  ok(P.cardL.done === true && P.cardL.label === '已过关', '灰卡带绿勾「已过关」', P.cardL.label);
  ok(aria === 'true', '灰卡 aria-disabled=true（语义上不可选）', 'aria=' + aria);

  console.log('== ⑤ 选另一关（右卡）：九龙救白蛇，order 只有 l4');
  await call(`F.__dian3.choose('R')`);
  await sleep(1600);
  S = await st();
  const warp = await ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; return JSON.stringify(F.__dian3.warpState()); })()`).then(JSON.parse);
  ok(S.active === true, '已进入右卡关卡');
  ok(JSON.stringify(S.order) === JSON.stringify(['l4']), 'run.order 只有九龙', JSON.stringify(S.order));
  ok(warp.active === true && warp.muted === false, '先播有声穿越（v25 行为保持）', 'muted=' + warp.muted + ' t=' + warp.t);

  console.log('== ⑥ 右卡结算 → 两关都完成 → 总分 = 相加');
  await call(`F.__dian3.forceDone('l4', 900, true)`);
  let RS = null;
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    RS = await ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; return JSON.stringify(F.__dian3.resultState()); })()`).then(JSON.parse);
    if (RS.btnsOn && RS.autoBackOn) break;
  }
  ok(RS && RS.total === 2134, '总分 = 1234 + 900', RS ? RS.total : '-');
  ok(RS && RS.rows > 10, '500 强榜已落地', RS ? RS.rows + ' 行' : '-');
  await shot('v27_2_result.png');

  console.log('== ⑦ 「再玩一次」清空进度，两卡都恢复可选');
  await ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; F.document.getElementById('againBtn').click(); return 1; })()`);
  await sleep(1200);
  P = await prog();
  ok(P.pickShown === true, '回到选择画面');
  ok(P.cardL.done === false && P.cardR.done === false, '两张卡都恢复可选（进度已清空）');
  ok(P.cardL.maskDisplay === 'none' && P.cardR.maskDisplay === 'none', '勾选遮罩都收掉');
  ok(P.swingRunning === true, '阿蜥继续摇摆');
  ok(P.pickIdleLeft === 0, '没有残留兜底倒计时', P.pickIdleLeft);

  console.log('== ⑧ 未通关的关：暗金勾 + 「未通关」，同样不可再选');
  await call(`F.__dian3.markDone('l4', 0, false)`);
  await sleep(300);
  P = await prog();
  ok(P.cardR.done === true && P.cardR.fail === true, '右卡标记为已完成但未通关');
  ok(P.cardR.label === '未通关', '遮罩文案「未通关」', P.cardR.label);
  ok(/200, 164, 74|201, 164, 74/.test(P.cardR.chkBg || ''), '勾换成暗金色（区别于绿勾）', (P.cardR.chkBg || '').slice(0, 46));
  await shot('v27_3_pick_fail.png');

  console.log('== ⑨ 只打完一关就停着 → 兜底倒计时到点自动结算上榜');
  await call(`F.__dian3.resetProgress()`);
  await call(`F.__dian3.markDone('pre', 777, true)`);
  await sleep(300);
  P = await prog();
  ok(P.pickIdleLeft === 0, 'markDone 本身不启动倒计时（由回选关那条路径启动）', P.pickIdleLeft);
  await call(`F.__dian3.pickIdleFast(2)`);
  await sleep(600);
  P = await prog();
  ok(P.pickIdleLeft > 0 && /秒后/.test(P.pickCountText), '倒计时已启动', P.pickCountText);
  let RR = null;
  for (let i = 0; i < 16; i++) {
    await sleep(500);
    RR = await ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; return JSON.stringify(F.__dian3.progress()); })()`).then(JSON.parse);
    if (RR.resultShown) break;
  }
  ok(RR && RR.resultShown === true, '超时后自动进入结算（成绩不丢）');
  const RSt = await ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; return JSON.stringify(F.__dian3.resultState()); })()`).then(JSON.parse);
  ok(RSt.total === 777, '结算总分取自已完成的那一关', RSt.total);
  await sleep(1200);
  await shot('v27_4_idle_result.png');

  console.log('\n=== ' + pass + ' pass / ' + fail + ' fail ===');
  ch.kill();
  try { SRV.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();

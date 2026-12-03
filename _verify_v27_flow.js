// v27 全流程验收（真实引擎路径）：一关一回合 + 回选关灰卡
//   段 A：选左卡 → 前三关真实过关 → 回选择画面（左卡灰+绿勾「已过关」，阿蜥继续摆，右卡可选）
//          → 选右卡 → 有声穿越 → 九龙首页 → 实体空格启动 → 通关 → 两关都完成 → 结算页（总分=pre+l4）
//   段 B：结算后 3 秒自动回待机 → 重新开层 → 选右卡 → 九龙失败 → 回选择画面（右卡暗金勾「未通关」）
//          → 选左卡 → 前三关过关 → 结算页总分 = 0 + pre，且名单里标出九龙「未通关」
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9475, WEB = 8975;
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
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL0 = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';

const ST = `(function(){
  var F=document.getElementById('d3Frame');
  if(!F||!F.contentWindow||!F.contentWindow.__dian3) return JSON.stringify({err:'no d3',
    fSrc: F?(F.getAttribute('src')||'').slice(0,120):'(no frame)',
    fWin: !!(F&&F.contentWindow), fDoc: !!(F&&F.contentWindow&&F.contentWindow.document),
    layerOn: !!(document.getElementById('d3Layer')&&document.getElementById('d3Layer').classList.contains('on'))});
  var W=F.contentWindow, D=W.document;
  var gf=D.getElementById('gameFrame'), pf=D.getElementById('preloadFrame');
  var st=W.__dian3.state(), pg=W.__dian3.progress();
  var l4={};
  try{ var pw=pf.contentWindow; l4.phase=(pw.JiulongGame&&pw.JiulongGame.getState)?pw.JiulongGame.getState().phase:'none'; l4.sleeping=!!pw.__jlSleeping; }catch(e){ l4.phase='ERR'; }
  return JSON.stringify({
    idx:st.idx, order:st.order, scores:st.scores, active:st.active, sessionId:st.sessionId,
    gfSrc:(gf.getAttribute('src')||'').slice(0,90), gfShow:gf.className, pfShow:pf.className,
    resultShown:(function(){var r=D.getElementById('result');return r?getComputedStyle(r).display:'?'})(),
    grand:D.getElementById('grandTotal')?D.getElementById('grandTotal').textContent:null,
    rows:D.getElementById('resultRows')?D.getElementById('resultRows').textContent.replace(/\\s+/g,' ').trim():null,
    pickShown: pg.pickShown, title: pg.title, hint: pg.hint, pickCount: pg.pickCountText,
    swing: pg.swingRunning, cL: pg.cardL, cR: pg.cardR, sess: pg.sess, all: pg.all,
    l4:l4
  });
})()`;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v27flow2'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL0], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 480000);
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

  const st = async () => JSON.parse(await ev(ST));
  const openPick = async sid => {
    await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='${sid}';try{window.__kioskAfterQrClosed(0);}catch(e){}return 1;})()`);
    await sleep(3200);
  };
  const pickCard = async side => {
    await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('card${side}').click();return 1;})()`);
    await sleep(2800);
  };
  const sysKey = async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(70);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  };
  const preQuickClear = async () => await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;if(!w.__dian3QuickClear)return 'no hook';try{w.__dian3QuickClear();return 'called';}catch(e){return 'ERR:'+e.message;}})()`);
  const l4Finish = async win => await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('preloadFrame').contentWindow;try{ if(!w.JiulongGame||!w.JiulongGame.finish) return 'no api'; w.JiulongGame.finish(${win ? 'true' : 'false'}); return 'finish'; }catch(e){return 'ERR:'+e.message;}})()`);
  const pressLoop = async (n, pred) => { for (let i = 0; i < n; i++) { await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return F.__dian3Press?String(F.__dian3Press()):'x';})()`); await sleep(750); if (await pred()) return true; } return false; };
  const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, name), Buffer.from(s.result.data, 'base64')); };

  /* ================= 段 A：左卡 → 回选关 → 右卡 → 结算 ================= */
  console.log('\n========== 段 A：左卡（前三关）→ 回选择画面 → 右卡（九龙）==========');
  await openPick('v27A');
  let s0 = await st();
  ok(s0.active === false && (s0.order || []).length === 0, '开层后尚未开局（等选卡）', 'active=' + s0.active);
  ok(s0.pickShown === true && s0.swing === true, '选择画面已显示且阿蜥在摆');

  await pickCard('L');
  let s1 = await st();
  ok(s1.active === true && s1.idx === 0 && s1.order.join(',') === 'pre', '选左卡：本回合只跑前三关', 'order=' + s1.order.join(','));
  ok(/skipgate=1/.test(s1.gfSrc), '前三关 iframe 已带 skipgate=1 加载', s1.gfSrc);

  const qc = await preQuickClear();
  ok(qc === 'called', '前三关走引擎真实链路过关', qc);
  await sleep(3500);
  let s2 = await st();
  ok(s2.scores.pre > 0, '前三关分数已上报', 'pre=' + s2.scores.pre);
  ok(s2.pickShown === true && s2.resultShown === 'none', '过关后回到选择画面（不是结算页、不是待机）', 'pick=' + s2.pickShown + ' result=' + s2.resultShown);
  ok(s2.cL.done === true && s2.cL.label === '已过关', '左卡变灰并标「已过关」', 'done=' + s2.cL.done);
  ok(s2.cR.done === false, '右卡仍可选');
  ok(s2.swing === true, '阿蜥继续左右摇摆');
  ok(s2.pickCount.indexOf('秒后') >= 0, '起兜底倒计时', s2.pickCount);
  ok(s2.title.indexOf('已过关') === 0, '标题提示选择另一关', s2.title);
  await shot('v27_flow_a1_pick.png');

  await pickCard('R');
  let s3 = await st();
  ok(s3.active === true && s3.order.join(',') === 'l4', '选右卡：本回合只跑九龙', 'order=' + s3.order.join(','));
  await sleep(13000);   // 有声穿越 10.9s
  let s4 = await st();
  ok(s4.pfShow.indexOf('show') >= 0, '穿越播完→九龙切到台前', s4.pfShow);
  ok(s4.l4.phase === 'intro', '九龙停在首页（等按键才开局）', s4.l4.phase);

  await sysKey();
  await sleep(1600);
  let s5 = await st();
  ok(s5.l4.phase !== 'intro', '实体空格能启动九龙', 'phase=' + s5.l4.phase);

  console.log('  finish =', await l4Finish(true));
  await sleep(1500);
  await pressLoop(8, async () => { const x = await st(); return x.resultShown !== 'none'; });
  await sleep(2500);
  let s6 = await st();
  ok(s6.resultShown !== 'none', '两关都完成→结算页显示', s6.resultShown);
  ok(s6.scores.l4 > 0, '九龙分数已上报', 'l4=' + s6.scores.l4);
  const sum = (s6.scores.pre || 0) + (s6.scores.l4 || 0);
  ok(s6.grand === String(sum), '总分 = 前三关 + 九龙', 'grand=' + s6.grand + ' (pre=' + s6.scores.pre + ', l4=' + s6.scores.l4 + ')');
  ok(/(前三关|杭州限定版关卡)/.test(s6.rows || '') && (s6.rows || '').indexOf('九龙救白蛇') >= 0, '结算名单含两关', s6.rows);
  ok(!!s6.sessionId, '结算带扫码会话（可上 500 强）', 'sid=' + s6.sessionId);
  await shot('v27_flow_a2_result.png');

  /* ================= 段 B：结算后自动回待机 → 重新开层 → 九龙失败 → 回选关 → 左卡 → 结算 ================= */
  // [v39 2026-11-30] 结算页已删除「再玩一次 / 返回待机画面」两个按钮：榜单落地 3 秒后自己回待机。
  //   所以段 B 不再点按钮，改为等它自动回（这才是现场真实路径），再重新开层当下一位玩家。
  console.log('\n========== 段 B：彩带庆祝+淡出+3 秒倒计时后自动回待机 → 重新扫码进层 → 右卡九龙失败 ==========');
  // [v42] 回待机不再是从「榜落地」算 3 秒：还要先走彩带庆祝 6s + 淡出 0.7s。改成轮询弹层关没关。
  let autoClosed = true;
  for (let i = 0; i < 100; i++) {
    autoClosed = await ev(`document.getElementById('d3Layer').classList.contains('on')`);
    if (autoClosed === false) break;
    await sleep(300);
  }
  ok(autoClosed === false, '结算后自动回待机（选关层已关闭）', autoClosed);
  // 回待机即父页把 d3Frame 指到 about:blank，下次开层是全新 dian3 实例 → 进度自然清空
  await openPick('v27B');
  let b1 = await st();
  ok(!b1.err && b1.pickShown === true && b1.cL.done === false && b1.cR.done === false,
    '重新开层：两卡都可选（进度已随实例重载清空）', b1.err || '');

  await pickCard('R');
  let b1b = await st();
  ok(!b1b.err && b1b.active === true && b1b.order.join(',') === 'l4', '选右卡：只跑九龙', b1b.err || ('order=' + b1b.order.join(',')));
  await sleep(14000);
  let b2 = await st();
  ok(!b2.err && b2.l4 && b2.l4.phase === 'intro', '九龙停在首页', b2.err || (b2.l4 ? b2.l4.phase : 'no l4'));

  console.log('  finish =', await l4Finish(false));
  await sleep(1500);
  await pressLoop(8, async () => { const x = await st(); return !x.err && x.pickShown === true && x.cR.done === true; });
  await sleep(2200);
  let b3 = await st();
  ok(!b3.err && b3.pickShown === true && b3.resultShown === 'none', '九龙失败后也回选择画面', b3.err || ('pick=' + b3.pickShown));
  ok(!b3.err && b3.cR && b3.cR.done === true && b3.cR.fail === true, '右卡标记已完成但未通关', b3.err || ('fail=' + (b3.cR||{}).fail));
  ok(!b3.err && b3.cR && b3.cR.label === '未通关', '右卡遮罩文案「未通关」', b3.err || (b3.cR||{}).label);
  ok(!b3.err && b3.scores.l4 === 0, '失败记 0 分（不污染总分）', b3.err || ('l4=' + b3.scores.l4));
  ok(!b3.err && b3.cL && b3.cL.done === false, '左卡仍可选（只能选另一边）', b3.err || '');
  ok(!b3.err && b3.swing === true, '阿蜥继续摇摆', b3.err || '');
  await shot('v27_flow_b1_pick_fail.png');

  await pickCard('L');
  let b4 = await st();
  ok(b4.active === true && b4.order.join(',') === 'pre', '再选左卡：只跑前三关', 'order=' + b4.order.join(','));
  await sleep(2000);
  const qc2 = await preQuickClear();
  ok(qc2 === 'called', '前三关可玩并过关', qc2);
  await sleep(3500);
  let b5 = await st();
  ok(!b5.err && b5.resultShown !== 'none', '两关都完成→结算页', b5.err || b5.resultShown);
  ok(!b5.err && b5.grand === String(b5.scores.pre || 0), '总分 = 0 + 前三关', b5.err || ('grand=' + b5.grand + ' pre=' + b5.scores.pre));
  ok((b5.rows || '').indexOf('未通关') >= 0, '结算名单标出九龙「未通关」', (b5.rows || '').slice(0, 70));
  await shot('v27_flow_b2_result.png');

  console.log('\n===== ' + (fail === 0 ? 'ALL PASS' : 'HAS FAIL') + ' ===== pass=' + pass + ' fail=' + fail);
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})();

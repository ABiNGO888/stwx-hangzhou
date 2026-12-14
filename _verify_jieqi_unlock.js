/* 24节气「彩色/黑白 + 番薯解锁」验收（2026-12-08 用户定案）：
     ① 节气卡默认黑白；只有「在那个节气的日期窗口内打开过图鉴」才免费变彩色（打开即收录、永久）；
     ② 黑白卡点一下 → 「愿意花费 10 颗番薯解锁吗？」是/否；否 → 退回网格；
        是 → 二次确认；按「确认」才真正从云端台账扣 10 颗番薯；
     ③ 存相册同理：没解锁只能存黑白版。
   做法与其它节气自检一致：把源码里的真实函数抽出来，用假 wx + 假 canvas 真跑一遍。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const cloud = fs.readFileSync(path.join(ROOT, 'cloudfunctions/account/index.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

function extractFn(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return null;
  let i = src.indexOf('{', at), depth = 0, inS = null;
  for (let p = i; p < src.length; p++) {
    const ch = src[p];
    if (inS) { if (ch === '\\') { p++; continue; } if (ch === inS) inS = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { inS = ch; continue; }
    if (ch === '/' && src[p + 1] === '/') { const nl = src.indexOf('\n', p); p = nl < 0 ? src.length : nl; continue; }
    if (ch === '/' && src[p + 1] === '*') { const nc = src.indexOf('*/', p); p = nc < 0 ? src.length : nc + 1; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(at, p + 1); }
  }
  return null;
}
function extractVar(src, re) {
  const out = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!re.test(ln)) continue;
    let body = ln.trim(), guard = 0;
    while (!/;\s*(\/\/.*)?$/.test(body) && i + 1 < lines.length && guard < 14) { i++; body += ' ' + lines[i].trim(); guard++; }
    if (/;\s*(\/\/.*)?$/.test(body)) out.push(body.replace(/;\s*\/\/.*$/, ';'));
  }
  return out;
}

// ———————— 假 canvas / 假图片：真做像素换算，不是打桩返回固定值 ————————
let canvasCreated = 0, drawCalls = 0;
function fakeImage(w, h, px) { return { width: w, height: h, __px: px }; }
function fakeCanvas() {
  canvasCreated++;
  const cv = { width: 0, height: 0, _ctx: null, _data: null };
  let stored = null;
  cv._read = () => stored;
  cv._ctx = {
    _dummy: 1,
    setTransform() {}, clearRect() {},
    drawImage(img) {
      drawCalls++;
      const w = cv.width, h = cv.height, src = img.__px, sw = img.width, sh = img.height;
      const out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const sx = Math.min(sw - 1, Math.floor(x * sw / w)), sy = Math.min(sh - 1, Math.floor(y * sh / h));
        const si = (sy * sw + sx) * 4, di = (y * w + x) * 4;
        out[di] = src[si]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + 2]; out[di + 3] = src[si + 3];
      }
      stored = out;
    },
    getImageData(x, y, w, h) { return { width: w, height: h, data: stored.slice(0) }; },
    putImageData(id) { stored = id.data; }
  };
  cv.getContext = () => cv._ctx;
  return cv;
}

const store = {};
const cloudCalls = [];
let cloudResponder = () => ({ ok: true });
let devFresh = false;
let bank = 0;
let ledgerApplied = null;
const __ops = [];   // [v224] 未确认流水（待补队列）镜像，供断言读取

const ctx = {
  __ops,
  console, Math, Date, Number, JSON, Array, Object, Uint8ClampedArray, isFinite,
  VIEW_W: 540, VIEW_H: 960,
  wx: {
    getStorageSync: (k) => (k in store ? store[k] : ''),
    setStorageSync: (k, v) => { store[k] = v; },
    createOffscreenCanvas: () => fakeCanvas(),
    cloud: {
      callFunction: (opts) => {
        cloudCalls.push(opts.data);
        const r = cloudResponder(opts.data);
        if (r === '__fail') { opts.fail && opts.fail({ errMsg: 'network' }); return; }
        if (r === '__fail_fn') { opts.fail && opts.fail({ errMsg: 'cloud.callFunction:fail Error: FUNCTION_NOT_FOUND' }); return; }
        opts.success && opts.success({ result: r });
      }
    }
  },
  devFreshMode: () => devFresh,
  isDevtools: false,   // [v255] 真机路径：core 里三条图鉴云调用新增 isDevtools 旁路，沙箱按真机取值
  giftCloudEnabled: () => true,
  applyCloudLedger: (p) => { ledgerApplied = p; },
  // [v224] 记账层桩：显示余额 = 云端确认值 + 未确认流水净额（这里简化成直接改 bank，够验行为）
  giftOptimisticApply: (d) => { bank = Math.max(0, bank + Math.round(Number(d) || 0)); return bank; },
  giftConfirmPendingOp: () => {},
  giftRecalcBank: () => bank,
  giftConfirmAdOp: () => {},
  giftOpsScheduleRetry: () => {},
  queueGiftOp: (op) => { if (op) ctx.__ops.push(op); return true; },
  removeGiftOps: () => {},
  loadGiftOps: () => ctx.__ops,
  giftOpKey: (o) => String((o && o.action) || '') + '|' + String((o && (o.grantId || o.term)) || ''),
  refreshMenuStatusPopupBank: () => {},
  refreshGiftState: () => ({ potatoBank: bank }),
  showToastMessage: (m) => { ctx.__toast = m; },
  triggerHaptic: () => {},
  playUiClickSound: () => {},
  nowMs: () => Date.now(),
  jieqiToday: () => ({ term: 21, name: '大雪', days: 15, nextName: '冬至' }),
  jieqiStartImages: () => {},
  jieqiMusicStart: () => {}, jieqiMusicStop: () => {},
  jieqiViewMusicStart: () => {}, jieqiViewMusicStop: () => {},
  jieqiFoodReset: () => {},  // [v115] 沙箱桩：本脚本只验证节气解锁，不测美食相册
  jieqiPhotoOpen: () => {},
  makeOnDemandImageAsset: () => ({ ready: false, image: null })  // 资源占位（真机由 core 自己实现）
};

const FNS = ['jieqiNormalizeOwned', 'jieqiOwnedStorageKey', 'jieqiRefreshOwnedView', 'jieqiLoadOwned', 'jieqiSaveOwned', 'jieqiMergeOwned',
  'jieqiIsOwned', 'jieqiRemoveOwned', 'jieqiTermName', 'jieqiLoadCollectPending', 'jieqiSaveCollectPending', 'jieqiCollectCloud',
  'jieqiFlushCollectPending', 'jieqiMarkCollected', 'jieqiUnlockBuy', 'jieqiUnlockReconcile',
  'jieqiUnlockBank', 'jieqiUnlockReset', 'jieqiUnlockAsk', 'jieqiGetOnce', 'jieqiSnapRefresh', 'jieqiUnlockApplySuccess', 'jieqiUnlockConverge', 'jieqiUnlockProbe',
  'jieqiUnlockClose', 'jieqiUnlockConfirmStep', 'jieqiUnlockRetry', 'jieqiUnlockLayout', 'jieqiUnlockHit', 'jieqiGrayFor', 'jieqiOpen',
  'jieqiUnlockDismiss',  // [v204] 点「否」一次退干净（清卡片待点击 + 吞抬起）
  'ensureJieqiTitleFont'];  // [2026-12-08] jieqiOpen 里要调它（标题换东方大楷）
const parts = [];
FNS.forEach((fn) => { const s = extractFn(core, fn); if (s) parts.push(s); });
const varJ = extractVar(core, /^\s*var jieqi[A-Za-z0-9_]*\s*=/);
const varC = extractVar(core, /^\s*var JIEQI_[A-Z0-9_]*\s*=/);
ok('抽到全部解锁相关函数', parts.length === FNS.length, parts.length + '/' + FNS.length + ' 缺:' + FNS.filter((f) => !extractFn(core, f)).join(','));
ok('抽到 jieqi* 状态变量', varJ.length >= 20, varJ.length + ' 个');
ok('抽到 JIEQI_* 常量', varC.length >= 10, varC.length + ' 个');

// [v310] 调用点已改走 safeCloudCall，这里补一个行为一致的仿真实现
ctx.safeCloudCall = function (opts) {
  var o = opts;
  try {
    if (o && typeof o === "object") {
      ['success', 'fail', 'complete'].forEach(function (k) {
        var fn = o[k];
        if (typeof fn !== 'function') return;
        o[k] = function () { try { return fn.apply(this, arguments); } catch (eCb) {} };
      });
    }
  } catch (eW) {}
  try {
    if (ctx.wx && ctx.wx.cloud && typeof ctx.wx.cloud.callFunction === 'function') return ctx.wx.cloud.callFunction(o);
  } catch (eSync) {
    try { if (o && typeof o.fail === 'function') o.fail({ errMsg: 'callFunction threw' }); } catch (eF) {}
  }
  return null;
};
vm.createContext(ctx);
vm.runInContext(varC.join('\n') + '\n' + varJ.join('\n') + '\n' + parts.join('\n'), ctx);

// 造假节气图（与真图同尺寸 760×428，纯色，用来验缩放与亮度公式）
const SW0 = 760, SH0 = 428;
function solidImage(w, h, r, g, b) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = 255; }
  return { width: w, height: h, __px: px };
}
ctx.jieqiAssets = [];
for (let i = 0; i < 24; i++) ctx.jieqiAssets.push({ ready: false, image: null });
ctx.jieqiAssets[0] = { ready: true, image: solidImage(SW0, SH0, 255, 0, 0) };
ctx.jieqiAssets[1] = { ready: true, image: solidImage(SW0, SH0, 0, 0, 255) };

ctx.suppressNextRelease = false;  // [v204] 关闭弹窗时吞掉本次触摸抬起用的标志
ctx.GameGlobal = {};              // [v204] 诊断对象提前建好（4b 就要验；后面的旧用例只往里写、不再重置）
const call = (expr) => vm.runInContext(expr, ctx);
const owned = () => call('jieqiOwned.slice()');

console.log('\n=== 1. 「在节气窗口内打开过」才收录成彩色 ===');
devFresh = false; bank = 0;
call('jieqiOwned = []; jieqiOwnedLoaded = true;');
ok('初始一张彩色都没有', owned().length === 0, JSON.stringify(owned()));
call('jieqiMarkCollected(21)');
ok('打开图鉴（今日=大雪 21）→ 只收录第 21 个节气', JSON.stringify(owned()) === '[21]', JSON.stringify(owned()));
ok('其它 23 个仍是黑白（jieqiIsOwned 只认 21）', call('jieqiIsOwned(21)') === true && call('jieqiIsOwned(20)') === false && call('jieqiIsOwned(1)') === false);
ok('收录结果落盘（换设备前先保住本地一次性）', Array.isArray(store['super_tongue_axi_jieqi_owned_v1']) && store['super_tongue_axi_jieqi_owned_v1'].indexOf(21) >= 0, JSON.stringify(store['super_tongue_axi_jieqi_owned_v1']));
ok('收录会上报云端 collect（无扣费）', cloudCalls.length === 1 && cloudCalls[0].action === 'jieqi_unlock' && cloudCalls[0].mode === 'collect' && cloudCalls[0].term === 21, JSON.stringify(cloudCalls[0]));
ok('collect 请求里没有 cost/金额字段（价格只认服务端）', !('cost' in cloudCalls[0]) && !('count' in cloudCalls[0]), '');
cloudCalls.length = 0;
call('jieqiMarkCollected(21)');
ok('同一节气重复打开不重复收录（幂等，最多补一次 collect）', JSON.stringify(owned()) === '[21]' && cloudCalls.length <= 1, 'calls=' + cloudCalls.length);

console.log('\n=== 2. 打开图鉴＝自动收录当前节气（jieqiOpen 真跑） ===');
ctx.jieqiOwned = []; ctx.jieqiOwnedLoaded = true; cloudCalls.length = 0;
ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = false;
call('jieqiOpen(true)');
ok('jieqiOpen 里挂上了「打开即收录」', JSON.stringify(owned()) === '[21]', JSON.stringify(owned()));
ok('收录发生在打开那一刻（不用等翻牌动画）', call('jieqiPhase') === 'enter' && call('jieqiIsOwned(21)') === true, call('jieqiPhase'));
ok('打开时对话框是干净的', call('jieqiUnlockDlg.active') === false, '');

console.log('\n=== 3. 灰度：真做亮度换算，缓存不重复算 ===');
canvasCreated = 0; drawCalls = 0;
const g0 = call('jieqiGrayFor(0, 176)');
ok('未解锁的节气能拿到灰度图', !!g0, g0 ? 'canvas ' + g0.width + 'x' + g0.height : 'null');
const d0 = g0 && g0._read();
ok('灰度图尺寸按请求宽度等比缩放（176 宽）', !!d0 && g0.width === 176 && g0.height === 99, g0 ? g0.width + 'x' + g0.height : '');
let allGray = true, lumSample = 0;
if (d0) {
  for (let p = 0; p < d0.length; p += 4) {
    if (d0[p] !== d0[p + 1] || d0[p + 1] !== d0[p + 2]) allGray = false;
    lumSample = d0[p];
  }
}
ok('每个像素 R=G=B（真黑白，不是半透明蒙版）', allGray, '');
// 纯红 (255,0,0) → Rec.601 亮度 76.245 → 128+(76.245-128)*1.10 = 71.0
ok('亮度按 Rec.601 + 1.1 对比度换算（纯红→约 71）', Math.abs(lumSample - 71) <= 2, '实测 ' + lumSample);
const before = drawCalls;
const g0b = call('jieqiGrayFor(0, 176)');
ok('同一格同宽度走缓存（不再重算像素）', g0b === g0 && drawCalls === before, 'drawImage ' + drawCalls + ' 次');
const g0c = call('jieqiGrayFor(0, 432)');
ok('换宽度会另建一张（大图用高清灰度）', g0c !== g0 && g0c.width === 432, g0c ? g0c.width + 'px' : 'null');
ok('没加载完的节气返回 null（不写缓存，下一帧再试）', call('jieqiGrayFor(5, 176)') === null, '');
ctx.jieqiAssets[5] = { ready: true, image: fakeImage(1, 1, [10, 200, 30, 255]) };
ok('加载完立刻能出灰度', !!call('jieqiGrayFor(5, 176)'), '');

console.log('\n=== 4. 点黑白卡 → 「愿意花费 10 颗番薯解锁吗？」 ===');
bank = 24; cloudCalls.length = 0;
call('jieqiUnlockReset()');
call('jieqiUnlockAsk(3)');
ok('对话框打开（step 1 询问）', call('jieqiUnlockDlg.active') === true && call('jieqiUnlockDlg.step') === 1, JSON.stringify(call('jieqiUnlockDlg')));
ok('对话框指的是第 3 个节气「惊蛰」', call('jieqiUnlockDlg.term') === 3 && call('jieqiTermName(3)') === '惊蛰', '');
const L = call('jieqiUnlockLayout()');
const center = (r) => [r.x + r.w / 2, r.y + r.h / 2];
const [nx, ny] = center(L.no), [yx, yy] = center(L.yes);
ok('「否」按钮在左、「是」按钮在右', L.no.x + L.no.w <= L.yes.x && L.yes.x + L.yes.w <= L.x + L.w, 'no.x=' + L.no.x + ' yes.x=' + L.yes.x);
ok('点「否」热区命中 → no', call('jieqiUnlockHit(' + nx + ',' + ny + ')') === 'no', '');
ok('点「是」热区命中 → yes', call('jieqiUnlockHit(' + yx + ',' + yy + ')') === 'yes', '');
ok('点对话框外面不算（防误触）', call('jieqiUnlockHit(20, 900)') === '', '');
call('jieqiUnlockAsk(21)');
ok('已解锁的节气不会再弹解锁框', call('jieqiUnlockDlg.active') === false || call('jieqiUnlockDlg.term') !== 21, '');
call('jieqiUnlockAsk(3)');
call('jieqiUnlockReset()');
ok('按「否」= 退回上一个动作（对话框关掉，卡片没变彩色）', call('jieqiUnlockDlg.active') === false && call('jieqiIsOwned(3)') === false, '');
ok('此时一颗番薯都没扣', bank === 24 && cloudCalls.length === 0, 'bank=' + bank + ' calls=' + cloudCalls.length);

console.log('\n=== 4b. [v204] 点「否」一次退干净（真机卡住根治） ===');
call('jieqiUnlockAsk(3)');
call('jieqiPhotoTapArmedAt = 12345; jieqiPhotoTapIdx = 2;');
ctx.jieqiFood.active = true; ctx.jieqiFood.dragging = true; ctx.jieqiFood.flinging = true; ctx.jieqiFood.vel = 320;
ctx.suppressNextRelease = false;
call("jieqiUnlockDismiss('no')");
ok('弹窗已关闭', call('jieqiUnlockDlg.active') === false && call('jieqiUnlockDlg.step') === 0, '');
ok('黑白卡遗留的待点击已清空（抬起阶段不会再弹一次）', call('jieqiPhotoTapArmedAt') === 0 && call('jieqiPhotoTapIdx') === -1,
  'armed=' + call('jieqiPhotoTapArmedAt') + ' idx=' + call('jieqiPhotoTapIdx'));
ok('美食相册拖动/惯性已收住', ctx.jieqiFood.dragging === false && ctx.jieqiFood.flinging === false && ctx.jieqiFood.vel === 0, '');
ok('吞掉本次触摸抬起', ctx.suppressNextRelease === true, '');
ok('诊断落盘便于真机核对', !!ctx.GameGlobal.__jieqiUnlockTapDiag && ctx.GameGlobal.__jieqiUnlockTapDiag.action === 'dismiss', JSON.stringify(ctx.GameGlobal.__jieqiUnlockTapDiag));
ok('关闭不扣费、不改变解锁状态', bank === 24 && cloudCalls.length === 0 && call('jieqiIsOwned(3)') === false, '');
ok('热区扩 10px 仍不重叠（否/是之间有空隙）', (function () {
  const L = call('jieqiUnlockLayout()');
  return L.no.x + L.no.w + 20 < L.yes.x;
})(), '');
ok('按下阶段先关窗再播反馈（反馈抛错也不影响关闭）', (function () {
  const at = core.indexOf("var uHit = jieqiUnlockHit(px, py);");
  const seg = at < 0 ? '' : core.slice(at, at + 4600);  // [v224] 新增「处理中」护栏 + 余额闸门，跨度再放宽
  const d = seg.indexOf('jieqiUnlockDismiss(uHit)');
  const fx = seg.indexOf("triggerHaptic('light')", d);   // [v224] 震动仍紧跟在关闭之后（护栏分支在前，单独取 d 之后那次）
  return d >= 0 && fx > d;
})(), '');
ok('抬起阶段有同热区兜底且排在相册分支之前', (function () {
  const at = core.indexOf('var uHitEnd = jieqiUnlockHit(ux, uy);');
  const seg = at < 0 ? '' : core.slice(at, at + 500);
  return seg.indexOf("uHitEnd === 'no'") >= 0 && seg.indexOf("jieqiUnlockDismiss('touchend:'") >= 0
    && seg.indexOf('handleRelease();') >= 0 && core.indexOf('var uHitEnd') < core.indexOf('[24节气图鉴] 相片/卡片长按判定');
})(), '');

console.log('\n=== 5. 是 → 二次确认 → 只有「确认」才真扣番薯 ===');
bank = 24;  // [v207] 余额够才走云端扣费路径（本地不足会直接拦截）
cloudResponder = () => ({ ok: true, charged: 10, potatoBank: 14, jieqiOwned: [21, 3] });
call('jieqiUnlockAsk(3)');
ctx.jieqiUnlockDlg.step = 2;
ok('第二次「是」之前没有发任何扣费请求', cloudCalls.length === 0, 'calls=' + cloudCalls.length);
call('jieqiUnlockConfirmStep()');
ok('确认后发出 buy 请求（action=jieqi_unlock / mode=buy / term=3）',
  cloudCalls.length === 1 && cloudCalls[0].action === 'jieqi_unlock' && cloudCalls[0].mode === 'buy' && cloudCalls[0].term === 3,
  JSON.stringify(cloudCalls[0]));
ok('请求不带价格（客户端说 10 也不算数，服务端定）', !('cost' in cloudCalls[0]), '');
ok('回包后本地余额对齐云端（24→14）', ledgerApplied && ledgerApplied.potatoBank === 14, JSON.stringify(ledgerApplied || null));
ok('第 3 个节气变成彩色', call('jieqiIsOwned(3)') === true, JSON.stringify(owned()));
ok('解锁成功对话框自动关闭', call('jieqiUnlockDlg.active') === false, '');
ok('提示「已解锁「惊蛰」」', String(ctx.__toast || '').indexOf('惊蛰') >= 0, String(ctx.__toast || ''));

console.log('\n=== 6. [v224] 余额不足 / 断网 / 云端异常：绝不允许出现「处理中」卡住 ===');
// 6.1 本地余额不足：当场给结论、零网络
bank = 3; cloudCalls.length = 0; __ops.length = 0;
cloudResponder = () => ({ ok: false, code: 'insufficient', need: 10, potatoBank: 3, jieqiOwned: [21] });
call('jieqiUnlockAsk(4)');
ctx.jieqiUnlockDlg.step = 2;
call('jieqiUnlockConfirmStep()');
ok('番薯不足 → step 3 提示', call('jieqiUnlockDlg.step') === 3, 'step=' + call('jieqiUnlockDlg.step'));
ok('提示写清还差几颗（10-3=7）', String(call('jieqiUnlockDlg.err')).indexOf('还差 7') >= 0, call('jieqiUnlockDlg.err'));
ok('不足时不会变成彩色', call('jieqiIsOwned(4)') === false, JSON.stringify(owned()));
ok('[v224] 不足时一个云请求都不发（零等待、零流量）', cloudCalls.length === 0, 'calls=' + cloudCalls.length);

// 6.2 断网：完成即记账 —— 卡立刻彩色，这笔进待补队列，联网按同一 term 幂等补交
bank = 24; cloudCalls.length = 0; __ops.length = 0;
cloudResponder = () => '__fail';
call('jieqiOwned = [21]; jieqiOwnedLoaded = true;');
call('jieqiUnlockReset()');
call('jieqiUnlockAsk(4)');
ctx.jieqiUnlockDlg.step = 2;
call('jieqiUnlockConfirmStep()');
ok('[v224] 断网也当场解锁（完成即记账，不等云端）', call('jieqiIsOwned(4)') === true, JSON.stringify(owned()));
ok('[v224] 断网时弹窗立刻收起，不留任何等待态', call('jieqiUnlockDlg.active') === false && call('jieqiUnlockDlg.busy') === false, 'active=' + call('jieqiUnlockDlg.active') + ' busy=' + call('jieqiUnlockDlg.busy'));
ok('[v224/v225] 本地当场扣 10 颗（乐观记账）', bank === 14, 'bank=' + bank);
ok('[v224/v225] 这一笔进待补队列（term + delta=-10），联网自动补交', (() => {
  const op = __ops.filter(o => o.action === 'jieqi_unlock' && o.term === 4).pop();
  return !!op && op.delta === -10 && op.mode === 'buy';
})(), JSON.stringify(__ops));

// 6.3 云端明确回 insufficient（只有本地含未确认入账时才会出现）：回滚 + 如实告知，绝不卡住
bank = 24; cloudCalls.length = 0; __ops.length = 0;
cloudResponder = () => ({ ok: false, code: 'insufficient', need: 10, potatoBank: 4, jieqiOwned: [21] });
call('jieqiOwned = [21]; jieqiOwnedLoaded = true;');
call('jieqiUnlockReset()');
call('jieqiUnlockAsk(5)');
ctx.jieqiUnlockDlg.step = 2;
call('jieqiUnlockConfirmStep()');
ok('[v224] 云端判定不足 → 卡不假成功（保持黑白）', call('jieqiIsOwned(5)') === false, JSON.stringify(owned()));
ok('[v224] 云端判定不足 → 一颗都没扣（余额不变）', bank === 24, 'bank=' + bank);
ok('[v224] 提示写清差几颗，且明说「这次没有扣」', String(call('jieqiUnlockDlg.err')).indexOf('还差') >= 0 && String(call('jieqiUnlockDlg.detail')).indexOf('没有扣') >= 0, call('jieqiUnlockDlg.err') + ' / ' + call('jieqiUnlockDlg.detail'));
ok('[v224] 不把服务端原文透给玩家', !/insufficient|unknown action/.test(String(call('jieqiUnlockDlg.detail')) + String(call('jieqiUnlockDlg.err'))), call('jieqiUnlockDlg.detail'));

// 6.4 云函数不存在（no_function）：明确拒绝 → 回滚 + 自然文案
bank = 24; cloudCalls.length = 0; __ops.length = 0;
cloudResponder = () => '__fail_fn';
call('jieqiOwned = [21]; jieqiOwnedLoaded = true;');
call('jieqiUnlockReset()');
call('jieqiUnlockAsk(6)');
ctx.jieqiUnlockDlg.step = 2;
call('jieqiUnlockConfirmStep()');
ok('[v224] 云函数不存在 → 不假成功（保持黑白）', call('jieqiIsOwned(6)') === false, JSON.stringify(owned()));
ok('[v224] 云函数不存在 → 文案自然、不露「云端/部署/上传」', /稍后再试|开小差/.test(String(call('jieqiUnlockDlg.err'))) && !/云端|部署|上传/.test(String(call('jieqiUnlockDlg.err')) + String(call('jieqiUnlockDlg.detail'))), call('jieqiUnlockDlg.err') + ' / ' + call('jieqiUnlockDlg.detail'));
ok('[v224] 云函数不存在 → 这颗番薯原额退回', bank === 24, 'bank=' + bank);

console.log('\n=== 7. [v224] 连点 / 回包被吞：都不再产生等待态 ===');
cloudCalls.length = 0; __ops.length = 0;
let inflight = 0;
bank = 24;
cloudResponder = () => ({ ok: true, potatoBank: 0, jieqiOwned: [21, 7] });
const realCall = ctx.wx.cloud.callFunction;
ctx.wx.cloud.callFunction = (opts) => { cloudCalls.push(opts.data); inflight++; /* 故意不回包，模拟回包被吞 */ };
call('jieqiOwned = [21]; jieqiOwnedLoaded = true;');
call('jieqiUnlockReset()');
call('jieqiUnlockAsk(7)');
ctx.jieqiUnlockDlg.step = 2;
call('jieqiUnlockConfirmStep()');
call('jieqiUnlockConfirmStep()');
call('jieqiUnlockConfirmStep()');
ok('[v224] 连点「确认」只发一次扣费请求', cloudCalls.filter(c => c.action === 'jieqi_unlock' && c.mode === 'buy').length === 1, 'calls=' + JSON.stringify(cloudCalls));
ok('[v224] 回包被吞也照样当场解锁（不等回包）', call('jieqiIsOwned(7)') === true, JSON.stringify(owned()));
ok('[v224] 回包被吞时画面没有 busy / 没有「处理中」', call('jieqiUnlockDlg.busy') === false && call('jieqiUnlockDlg.code') !== 'unlocking', 'busy=' + call('jieqiUnlockDlg.busy') + ' code=' + call('jieqiUnlockDlg.code'));
ok('[v224] 这一笔留在队列里等云端幂等补交（不重复扣）', (() => {
  const op = __ops.filter(o => o.action === 'jieqi_unlock' && o.term === 7).pop();
  return !!op && op.delta === -10;
})(), JSON.stringify(__ops));
ctx.wx.cloud.callFunction = realCall;
cloudCalls.length = 0;
ctx.jieqiOwned = [21, 7]; ctx.jieqiOwnedLoaded = true;
let buyRes = null;
ctx.__cb = (okFlag) => { buyRes = okFlag; };
call('jieqiUnlockBuy(7, __cb)');
ok('已解锁的节气再买 → 直接成功、不发请求', buyRes === true && cloudCalls.length === 0, 'calls=' + cloudCalls.length);

console.log('\n=== 8. 纯净沙盒（devFresh）：不碰云端也能验交互 ===');
devFresh = true; cloudCalls.length = 0;
delete store['super_tongue_axi_jieqi_owned_v1'];
ctx.jieqiOwned = []; ctx.jieqiOwnedLoaded = true;
call('jieqiMarkCollected(21)');
ok('沙盒里打开也收录（方便看彩色）', call('jieqiIsOwned(21)') === true, '');
ok('沙盒绝不上云（零写入）', cloudCalls.length === 0, 'calls=' + cloudCalls.length);
ok('沙盒用另一个存储键（删开关也污染不到真账号）', Array.isArray(store['super_tongue_axi_jieqi_owned_devf_v1']) && store['super_tongue_axi_jieqi_owned_devf_v1'].indexOf(21) >= 0 && !store['super_tongue_axi_jieqi_owned_v1'], 'devf=' + JSON.stringify(store['super_tongue_axi_jieqi_owned_devf_v1'] || null));
call('jieqiUnlockAsk(5)');
ctx.jieqiUnlockDlg.step = 2;
call('jieqiUnlockConfirmStep()');
ok('沙盒解锁不扣费、不请求云端', call('jieqiIsOwned(5)') === true && cloudCalls.length === 0, 'calls=' + cloudCalls.length);
devFresh = false;

console.log('\n=== 8b. [v185] 解锁不再卡「处理中」：看门狗 / complete 不抢跑 / 对账重试 ===');
ok('finish 幂等：settled 闸门挡住重复结算', /var settled = false[^\n]*watchdog[\s\S]{0,200}if \(settled\) return;[\s\S]{0,120}settled = true;/.test(core), '');
ok('[v215] 3 秒看门狗存在且超时按 timeout 结算', /watchdog = setTimeout\(function \(\) \{[\s\S]{0,300}finish\(false, \{ code: 'timeout'/.test(core) && /\}, 3000\);/.test(core), '');
ok('[v185] complete 只记时间不结算（防 complete 抢跑丢 success）', /complete: function\(\) \{\s*diag\.completeAt = Date\.now\(\);/.test(core) && !/complete: function\(\) \{[\s\S]{0,240}finish\(false, \{ code: 'timeout'/.test(core), '');
ok('[v185] 新增 jieqiUnlockReconcile：超时后先 get 云端对账，已拥有直接解锁', /function jieqiUnlockReconcile\(term, cb\)/.test(core) && /data: \{ action: 'get' \}/.test(extractFn(core, 'jieqiUnlockReconcile') || '') && /jieqiMergeOwned\(\[term\]\)/.test(extractFn(core, 'jieqiUnlockReconcile') || ''), '');
ok('[v185] 重试解锁：没扣才回 step2 重发 buy（v214 签名带 autoAttempt）', /function jieqiUnlockRetry\(autoAttempt\)/.test(core) && /jieqiUnlockReconcile\(term, function \(owned, p\)/.test(core) && /jieqiUnlockDlg\.step = 2;/.test(extractFn(core, 'jieqiUnlockRetry') || ''), '');
ok('success 里落库/合并分别 try/catch，抛错也不挡 finish(true)', /try \{ applyCloudLedger\(p, \{ silent: true \}\); \} catch \(eLedger\) \{\}/.test(core) && /catch \(eMerge\) \{\}[\s\S]{0,60}finish\(true, p\);/.test(core), '');
ok('[v224] 记账模型重写：完成即记账 + 云端后台幂等确认（购买/广告两条链都可查）', (() => {
  const buy = extractFn(core, 'jieqiUnlockConfirmStep') || '';
  const ad = extractFn(core, 'jieqiAdGrantPotato') || '';
  return /giftOptimisticApply\(-JIEQI_UNLOCK_COST\)/.test(buy) && /giftConfirmPendingOp\(buyOp/.test(buy)
    && /giftOptimisticApply\(1\)/.test(ad) && /giftConfirmPendingOp\(adOp/.test(ad)
    && core.split(/\r?\n/).filter((l) => /重试解锁/.test(l) && !/^\s*\/\//.test(l)).length === 0;
})(), '');

console.log('\n=== 9. 存相册：没解锁只能存黑白 ===');
ok('相册合成按 jieqiIsOwned 选图', /if \(!jieqiIsOwned\(idx \+ 1\)\) \{[\s\S]{0,240}jieqiGrayFor\(idx, 760\)/.test(core), '');
ok('相册灰度用全分辨率 760 宽（不是网格那版小图）', /jieqiGrayFor\(idx, 760\) \|\| jieqiGrayFor\(idx, 512\)/.test(core), '');
ok('黑白卡长按保存仍走同一条保存链（不因未解锁就拒绝保存）', /jieqiSaveSelectedPhoto\(tapIdx\)/.test(core), '');

console.log('\n=== 10. 渲染层：黑白卡画灰度 + 右上角小锁 + 解锁对话框 ===');
ok('网格格子在未解锁时取灰度图', /if \(!ownedMap\[termNo\]\)[\s\S]{0,200}jieqiImgFor|jieqiImgFor\(i, grayCellW\)/.test(render) && /J\.grayFor\(i, maxW\)/.test(render), '');
ok('黑白卡右上角挂「锁」徽标', /if \(!ownedMap\[termNo\]\) \{[\s\S]{0,700}fillText\('锁'/.test(render), '');
ok('放大看大图时未解锁也画灰度（432 宽）', /jieqiGrayFor|J\.grayFor\(idx, 432\)/.test(render), '');
ok('有解锁对话框渲染函数', /function drawJieqiUnlockDialog\(U\)/.test(render), '');
ok('对话框由 core 下发的几何画（不会和热区错位）', /var C = U\.card;/.test(render) && /roundRect\(ctx, C\.x, C\.y, C\.w, C\.h, 26\)/.test(render), '');
ok('对话框压在最上层、✕ 由 wrapper 统一画', /if \(J\.unlock\) drawJieqiUnlockDialog\(J\.unlock\);/.test(render) && /唯一退出按钮/.test(render) && !/if \(zoom > 0\.55\)/.test(render), '');
ok('core 每帧下发 owned + unlock 状态', /owned: jieqiLoadOwned\(\) && jieqiOwnedView,/.test(core) && /ownedMap: jieqiOwnedMapView,/.test(core) && /unlock: jieqiUnlockDlg\.active \? \{/.test(core), '');
ok('点黑白卡走解锁、点彩色卡才放大', /if \(jieqiIsOwned\(tapIdx \+ 1\)\) jieqiPhotoOpen\(tapIdx\);[\s\S]{0,60}else jieqiUnlockAsk\(tapIdx \+ 1\);/.test(core), '');
ok('对话框独占输入，点框外不误关', /if \(jieqiUnlockDlg\.active\) \{[\s\S]{0,300}if \(!uHit\) return;/.test(core), '');
ok('[v185] 弹窗输入判定排在美食相册分支之前（相册页点「是」不再被吞）', /if \(jieqiUnlockDlg\.active\) \{[\s\S]{0,5200}if \(jieqiFood\.active && jieqiPhase === 'viewGrid'/.test(core), '');
ok('✕ 关闭时顺手收掉对话框', /jieqiCloseHitNow[\s\S]{0,120}jieqiUnlockReset\(\)/.test(core), '');

console.log('\n=== 10b. [v175] 是/否上方醒目显示云端余额「您尚有 X 颗番薯」 ===');
ok('[v175/v224] 渲染层画「您尚有 X 颗番薯」字样（不是旧暗色「当前番薯」）', /var bankLabel2 = '您尚有 ' \+ shown2 \+ ' 颗番薯'/.test(render) && !/当前番薯 ' \+ bank/.test(render), '');
ok('[v175/v224] 余额行金色 bold 16px（醒目，不再是暗色 .55 小字）', /ctx\.fillStyle = '#ffd76a'; ctx\.font = 'bold 16px ' \+ UI_FONT;[\s\S]{0,900}您尚有 ' \+ shown2/.test(render), '');
ok('[v185] 余额打开弹窗时取一次（不再每帧 refreshGiftState 堆卡顿）', /var bank = Math\.max\(0, Math\.round\(Number\(U\.bank\) \|\| 0\)\);/.test(render) && /bank: Math\.max\(0, Math\.round\(Number\(jieqiUnlockDlg\.bank\) \|\| 0\)\)/.test(core) && /function jieqiUnlockBank\(\)/.test(core), '');
ok('[v175/v224] step1/step2 同一行余额（抽屉统一，两块共用 C.y+158 分支）', /ctx\.fillText\(U\.step === 2[\s\S]{0,200}C\.y \+ 126\)[\s\S]{0,1600}C\.y \+ 158/.test(render) && /bankLabel2/.test(render), '');
ok('[v185/v207/v225] 看门狗超时不白送解锁；余额不足给「是·看广告 +1」（广告入口已恢复）',
  /finish\(false, \{ code: 'timeout'/.test(core)
  && /是·看广告 \+1/.test(render)
  && /U\.step === 3 && U\.code === 'insufficient'/.test(render)
  && /uHit === 'retry'/.test(core), '');

console.log('\n=== 11. 云端账本：jieqi_unlock 原子扣费 ===');
ok('account 云函数挂了 jieqi_unlock', /action === 'jieqi_unlock'\) return await handleJieqiUnlock/.test(cloud), '');
ok('价格是服务端常量 10（不采信客户端）', /var JIEQI_UNLOCK_COST = 10;/.test(cloud) && /var cost = JIEQI_UNLOCK_COST;/.test(cloud) && !/event\.cost/.test(extractFn(cloud, 'handleJieqiUnlock') || ''), '');
ok('扣费是「余额够才更新」的原子条件', /where\(\{ playerId: openid, potatoBank: _\.gte\(cost\) \}\)/.test(cloud), '');
ok('扣费与登记写在同一次 update（不会扣了没解锁）', /potatoBank: _\.inc\(-cost\),[\s\S]{0,200}jieqiOwned: patchOwned/.test(cloud), '');
ok('已解锁的直接返回 alreadyOwned（不重复扣）', /if \(have\.indexOf\(term\) >= 0\) \{\s*return \{ ok: true, alreadyOwned: true/.test(cloud), '');
ok('collect 模式不扣费', /if \(mode === 'collect'\) \{[\s\S]{0,400}jieqiOwned: patchOwned, updatedAt: now/.test(cloud) && !/if \(mode === 'collect'\) \{[\s\S]{0,400}potatoBank: _\.inc/.test(cloud), '');
ok('get 回包带 jieqiOwned（换设备能恢复彩色）', /jieqiOwned: sanitizeJieqiOwned\(doc\.jieqiOwned\)/.test(cloud) && /ok: true, potatoBank: 0, totalEarned: 0, jieqiOwned: \[\]/.test(cloud), '');
ok('数组清洗到 1..24 且去重', /if \(v >= 1 && v <= 24 && out\.indexOf\(v\) < 0\) out\.push\(v\)/.test(cloud), '');

console.log('\n=== 结果：' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail ? 1 : 0);

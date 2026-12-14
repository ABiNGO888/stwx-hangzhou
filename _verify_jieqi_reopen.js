/* [v170] 图鉴「第二次打开相片 → 关掉 → 再点又开/又关 → 仍能上下滑」死循环验收。
   真机事故复盘（2026-12-09）：v161 起相片收净即启动美食相册导览，jieqiFood.active 常驻 true；
   onTouchStart 每次按下都调 jieqiAutoTourCancel()，旧版无条件清 jieqiSelected/jieqiPhotoK。
   手动点开一张相片后，下一次按下（想关掉）状态被抽掉、jieqiPhase 还停在 viewPhoto，
   于是相片消失、点不开也划不动。本脚本用真实函数复现整条链路并断言修复。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const foodAlbumData = require(path.join(ROOT, 'runtime/food_album_data.js'));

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
  const out = [], lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!re.test(ln)) continue;
    let body = ln.trim(), guard = 0;
    while (!/;\s*(\/\/.*)?$/.test(body) && i + 1 < lines.length && guard < 12) { i++; body += ' ' + lines[i].trim(); guard++; }
    if (/;\s*(\/\/.*)?$/.test(body)) out.push(body.replace(/;\s*\/\/.*$/, ';'));
  }
  return out;
}

console.log('=== 1. 源码层：导览取消不得抢走手动相片状态 ===');
const cancelSrc = extractFn(core, 'jieqiAutoTourCancel') || '';
const guard = 'if (!jieqiFood.autoPhase && !jieqiPhotoAutoClosing) return false;';
ok('jieqiAutoTourCancel 存在且先做状态自愈', /jieqiSelected < 0[\s\S]{0,180}jieqiPhase = 'viewGrid'/.test(cancelSrc));
ok('无导览/自动收片时直接让出（不清手动相片）', cancelSrc.indexOf(guard) >= 0);
ok('早退排在清 jieqiSelected 之前',
  cancelSrc.indexOf(guard) >= 0 && cancelSrc.indexOf(guard) < cancelSrc.indexOf('jieqiSelected = -1;'));
ok('仍在导览中按下照旧掐断（回归不丢）', /jieqiFood\.autoPhase = '';/.test(cancelSrc) && /jieqiFood\.autoDone = true;/.test(cancelSrc));
ok('onTouchStart 仍由 food.active 触发取消', /if \(jieqiOpened && jieqiFood\.active\) \{[\s\S]{0,180}jieqiAutoTourCancel\(\);/.test(core));

console.log('\n=== 2. 真实函数仿真：第二次打开 → 收起 → 再开再关 → 仍可下滑 ===');
const FNS = ['jieqiOpen', 'jieqiBeginClose', 'jieqiFinishClose', 'jieqiFastForwardGrid',
  'jieqiPhotoOpen', 'jieqiPhotoClose', 'jieqiFoodReset', 'jieqiFoodEnter', 'jieqiFoodScroll',
  'jieqiAutoTourBegin', 'jieqiAutoTourCancel', 'jieqiAutoTourUpdate', 'jieqiTourEase',
  'foodAlbumLayout', 'updateJieqi', 'jieqiRevealEndT', 'jieqiSweepTotal',
  'jieqiGridInfo', 'jieqiCellRect', 'jieqiHitCell', 'jieqiGridCardVisibleHit', 'jieqiOwnedStorageKey',
  'jieqiLoadOwned', 'jieqiNormalizeOwned', 'jieqiRefreshOwnedView', 'jieqiSaveOwned',
  'jieqiMergeOwned', 'jieqiUnlockReset', 'jieqiUnlockBank', 'jieqiUnlockAsk', 'jieqiIsOwned', 'ensureJieqiTitleFont'];
const parts = [];
FNS.forEach(fn => { const s = extractFn(core, fn); if (s) parts.push(s); });
ok('抽到全部相关真实函数', parts.length === FNS.length, parts.length + '/' + FNS.length);
const varJ = extractVar(core, /^\s*var jieqi[A-Za-z0-9_]*\s*=/);
const varC = extractVar(core, /^\s*var JIEQI_[A-Z0-9_]*\s*=/);

const store = {};
const ctx = {
  VIEW_W: 540, VIEW_H: 960, console, Math, Date, Number, foodAlbumData,
  wx: { getStorageSync: (k) => (k in store ? store[k] : ''), setStorageSync: (k, v) => { store[k] = v; } },
  devFreshMode: () => false,
  isDevtools: false,   // [v255] 真机路径
  FOOD_GRID: { gx: 30, top: 128, cell: 76, gap: 10, labelH: 30, cityHeadH: 96, cityGap: 18 },
  nowMs: () => Date.now(),
  jieqiToday: () => ({ term: 21, name: '大雪', days: 15, nextName: '冬至' }),
  jieqiStartImages: () => {}, jieqiMarkCollected: () => {}, jieqiFlushCollectPending: () => {},
  jieqiMusicStart: () => {}, jieqiMusicStop: () => {}, jieqiViewMusicStart: () => {}, jieqiViewMusicStop: () => {},
  refreshGiftState: () => ({ potatoBank: 100 }),
  showToastMessage: () => {}, triggerHaptic: () => {}, playUiClickSound: () => {},
  makeOnDemandImageAsset: () => ({ ready: false, image: null })
};
vm.createContext(ctx);
vm.runInContext('function makeOnDemandImageAsset(){ return { ready: false, image: null }; }\n' + varC.join('\n') + '\n' + varJ.join('\n') + '\n' + parts.join('\n'), ctx);
const call = expr => vm.runInContext(expr, ctx);
const S = () => ({ phase: ctx.jieqiPhase, sel: ctx.jieqiSelected,
  active: ctx.jieqiFood.active, autoPhase: ctx.jieqiFood.autoPhase, pageT: ctx.jieqiFood.pageT });
const DT = 1 / 60;
function stepUntil(pred, maxSec) {
  for (let t = 0, n = Math.round((maxSec || 30) / DT); t < n; t++) {
    vm.runInContext('updateJieqi(' + DT + ')', ctx);
    if (pred()) return (t + 1) * DT;
  }
  return -1;
}
function openView() { call('jieqiFinishClose()'); ctx.jieqiEverOpened = true; ctx.jieqiAutoPending = false; call('jieqiOpen(false)'); }

// 第二次打开：扫光完自动弹今日相片（21 格）
openView();
ok('第二次进图鉴＝观赏模式', ctx.jieqiMode === 'view');
ok('扫光完弹今日相片', stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 16) > 0, S().phase);
// 第一下点：收起今日相片 → 自动下滑进长卷（导览在跑）
call('jieqiPhotoClose()');
ok('第一下收起相片 → viewPhotoOut', S().phase === 'viewPhotoOut');
ok('收净后启动导览', stepUntil(() => ctx.jieqiPhase === 'viewGrid' && ctx.jieqiFood.active, 2) > 0, JSON.stringify(S()));
ok('导览 slide 正在跑', S().autoPhase === 'slide');
// 过渡期找一张屏幕上仍可见的节气卡（用户点它想重新看相片）
ctx.jieqiFood.pageT = 0.7;
let hitIdx = -1, hitPx = 0, hitPy = 0;
for (let ci = 0; ci < 24 && hitIdx < 0; ci++) {
  const Rc = call('jieqiCellRect(' + ci + ')');
  const sy = Rc.y - 0.7 * 960;
  if (sy > 20 && sy + Rc.h < 940) { hitIdx = ci; hitPx = Rc.x + Rc.w / 2; hitPy = sy + Rc.h / 2; }
}
ok('过渡期找到一张可见节气卡', hitIdx >= 0, 'idx=' + hitIdx);
ok('该点确实命中节气卡（非美食卡）', call('jieqiGridCardVisibleHit(' + hitPx + ',' + hitPy + ')') === true);

// 第二下点：按下先掐导览，抬起弹相片
call('jieqiAutoTourCancel()');
ok('按下掐断导览（autoPhase 清空）', S().autoPhase === '');
call('jieqiPhotoOpen(' + hitIdx + ')');
ok('第二下点 → 相片再次弹出', S().phase === 'viewPhotoIn' && S().sel === hitIdx, JSON.stringify(S()));

// 第三下点：想关掉刚打开的相片 —— 这就是 v169 卡死的那一下
call('jieqiAutoTourCancel()');
ok('[v170] 无导览时按下不再抽掉手动相片的选中格号', S().sel === hitIdx, JSON.stringify(S()));
ok('[v170] 相片状态仍为 viewPhotoIn（没被空相片假象替代）', S().phase === 'viewPhotoIn');
ok('[v170] 自动导览不会被无端复活', S().autoPhase === '');
call('jieqiPhotoClose()');
ok('第三下点 → 相片正常开始收回', S().phase === 'viewPhotoOut', S().phase);
ok('收回动画走完落回网格', stepUntil(() => ctx.jieqiPhase === 'viewGrid', 2) > 0, S().phase);

// 关掉后仍能上下滑（v169 phase 卡在 viewPhoto，滑动分支根本不进）
ctx.jieqiFood.pageT = 0.7;
const before = ctx.jieqiFood.pageT;
call('jieqiFoodScroll(120)');
ok('[v170] 关掉相片后仍可继续下滑长卷', ctx.jieqiFood.pageT > before,
  'pageT ' + before + ' → ' + ctx.jieqiFood.pageT);
call('jieqiFoodScroll(-600)');
ok('[v170] 上滑回节气页也正常', ctx.jieqiFood.pageT >= 0 && ctx.jieqiFood.pageT < 1,
  'pageT=' + ctx.jieqiFood.pageT);

// 状态自愈：历史残留的「相片阶段无选中格号」下一次按下直接落回网格
ctx.jieqiPhase = 'viewPhoto'; ctx.jieqiSelected = -1; ctx.jieqiPhotoK = 1;
call('jieqiAutoTourCancel()');
ok('[v170] 相片阶段却无选中格号 → 自愈回 viewGrid', ctx.jieqiPhase === 'viewGrid' && ctx.jieqiPhotoK === 0, ctx.jieqiPhase);

console.log('\n结果: ' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

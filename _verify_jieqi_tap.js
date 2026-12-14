/* [v161] 图鉴点击弹相片验收：抽 core_runtime.js 真实函数，仿真「打开必弹今日相片 → 收起必下滑」+ 解锁恢复。
   [v154] 三击流程已升级：第一下弹今日相片；第二下收回即自动下滑（不再需要第三下点空白）。
   彩色卡可弹相片、黑白卡问 10 颗番薯解锁；真正进了长卷后上滑仍可打断。 */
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

console.log('=== 1. 源码层断言：点击分发与解锁询问未被导览吞 ===');
ok('[v154] 快进不再直接下滑（jieqiFastForwardGrid 无 jieqiAutoTourBegin）',
  !/function jieqiFastForwardGrid\([\s\S]{0,900}jieqiAutoTourBegin\(/.test(core));
ok('[v161] 快进后必弹今日节气相片', core.indexOf('jieqiPhotoOpen(_todayTerm - 1);') >= 0);
ok('[v161] 今日节气非法时兜底第 1 格，保证一定有相片', /if \(_todayTerm < 1 \|\| _todayTerm > 24\) _todayTerm = 1;/.test(core));
ok('[v161] 弹相片即预挂「收起必下滑」标记（快进 + 扫光两路）',
  /jieqiTourAfterPhotoClose = true;[\s\S]{0,120}jieqiPhotoOpen\(_todayTerm - 1\);/.test(core) &&
  /jieqiTourAfterPhotoClose = true;[\s\S]{0,120}jieqiPhotoOpen\(_t - 1\);/.test(core));
ok('[v154] 彩色卡弹相片 / 黑白卡问解锁（onTouchEnd 恢复）',
  core.indexOf('if (jieqiIsOwned(tapIdx + 1)) jieqiPhotoOpen(tapIdx);') >= 0 &&
  core.indexOf('else jieqiUnlockAsk(tapIdx + 1);') >= 0);
ok('[v263] 已取消 pageT>=0.55 魔法门槛（长卷过渡期卡片一露出即可点）',
  !/jieqiFood\.pageT >= 0\.55/.test(core) && !/jieqiFood\.pageT < 0\.55/.test(core));
ok('[v263] onTouchStart 相册分支用命中结果即时 arm（起手点在相册卡上就吃）',
  /jieqiFood\.active && jieqiPhase === 'viewGrid'\s*\n\s*&& !jieqiGridCardVisibleHit\(px, py\)/.test(core) &&
  /var _tapIdx = jieqiFoodHit\(px, py\);/.test(core) &&
  /jieqiPhotoTapIdx = _tapIdx;/.test(core));
ok('[v263/v278] onTouchEnd 靠 armed + 节气相片未开 + 可见节气卡让位判据（非 pageT 门槛）',
  /if \(jieqiPhotoTapArmedAt\s*\n\s*&& jieqiSelected < 0[^\n]*\n\s*&& !jieqiGridCardVisibleHit\(lastTouchStartX, lastTouchStartY\)\)/.test(core) &&
  /else if \(foodTap >= 0\) jieqiFoodOpen\(foodTap\)/.test(core));
ok('[v169] 新增 jieqiGridCardVisibleHit（过渡期可见节气卡命中判定）',
  /function jieqiGridCardVisibleHit\(px, py\)/.test(core) &&
  /var idx = jieqiHitCell\(px, py \+ off\);/.test(core) &&
  /if \(pt >= 0\.999\) return false;/.test(core));
ok('[v169/v263] onTouchStart 美食分支排除可见节气卡（让位判据保留）',
  /&& !jieqiGridCardVisibleHit\(px, py\)/.test(core));
ok('[v169/v263] onTouchEnd 同口径用按下点判定（让位判据保留）',
  /&& !jieqiGridCardVisibleHit\(lastTouchStartX, lastTouchStartY\)/.test(core));
ok('[v154] 点空白仍可手动启动导览（无需第三下）', core.indexOf('else if (!jieqiFood.active && jieqiAutoTourBegin(false))') >= 0);
ok('[v154] 长卷内手势随时打断（onTouchMove 上滑快进）', core.indexOf('!jieqiFood.active && _fdy < -46') >= 0 && core.indexOf('jieqiAutoTourCancel();') >= 0 && core.indexOf('if (jieqiFoodEnter()) lastTouchStartY = ty;') >= 0);
ok('[v278] 照片态上滑＝跟手滚动（不再瞬间收照片）：拦截块排除照片态、照片态可进长卷',
  /_fdy < -46 && !_photoPhase/.test(core) && /_photoPhase && !jieqiFood\.active && _fdy < -46[\s\S]{0,120}jieqiFoodEnter\(\); lastTouchStartY = ty;/.test(core));
ok('[v278] 照片态跟手滚动共用网格路径（拖动清 arm 防误收回）',
  /\(jieqiPhase === 'viewGrid' \|\| _photoPhase\) && jieqiFood\.active/.test(core));
ok('[v154] 下滑打断时切观赏曲', /jieqiFoodReset\(\); jieqiMusicStop\(\); jieqiViewMusicStart\(\);/.test(core));

console.log('\n=== 2. 真实函数仿真：弹相片 → 收起即下滑 ===');
const FNS = ['jieqiOpen', 'jieqiBeginClose', 'jieqiFinishClose', 'jieqiFastForwardGrid',
  'jieqiPhotoOpen', 'jieqiPhotoClose', 'jieqiFoodReset', 'jieqiFoodEnter',
  'jieqiAutoTourBegin', 'jieqiAutoTourCancel', 'jieqiAutoTourUpdate', 'jieqiTourEase',
  'foodAlbumLayout', 'updateJieqi', 'jieqiRevealEndT', 'jieqiSweepTotal',
  'jieqiGridInfo', 'jieqiCellRect', 'jieqiHitCell', 'jieqiGridCardVisibleHit', 'jieqiOwnedStorageKey', 'jieqiLoadOwned', 'jieqiNormalizeOwned', 'jieqiRefreshOwnedView', 'jieqiSaveOwned', 'jieqiMergeOwned', 'jieqiUnlockReset', 'jieqiUnlockBank', 'jieqiUnlockAsk',
  'jieqiIsOwned', 'ensureJieqiTitleFont'];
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
const S = () => ({ phase: ctx.jieqiPhase, mode: ctx.jieqiMode, sel: ctx.jieqiSelected,
  active: ctx.jieqiFood.active, autoPhase: ctx.jieqiFood.autoPhase, opened: ctx.jieqiOpened });
const DT = 1 / 60;
function stepUntil(pred, maxSec) {
  for (let t = 0, n = Math.round((maxSec || 30) / DT); t < n; t++) {
    vm.runInContext('updateJieqi(' + DT + ')', ctx);
    if (pred()) return (t + 1) * DT;
  }
  return -1;
}
function hardReset() { call('jieqiFinishClose()'); ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = false; call('jieqiFinishClose()'); }
function openShow() { hardReset(); ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = true; call('jieqiOpen(true)'); }

// 首次：第一下点击（快进）＝弹今日相片
openShow();
call('jieqiFastForwardGrid()');
ok('第一下点 → 弹今日相片（第21格大雪）', S().phase === 'viewPhotoIn' && S().sel === 20, S().phase + ' sel=' + S().sel);
ok('第一下点后不下滑（无美食相册导览）', !S().active && !S().autoPhase, 'active=' + S().active);
stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 2);
ok('相片放大到位后停住', S().phase === 'viewPhoto' && ctx.jieqiOpened, S().phase);

// 第二下：收回相片 → [v161] 收净即自动下滑，无需第三下点空白
call('jieqiPhotoClose()');
ok('第二下点 → 相片开始收回', S().phase === 'viewPhotoOut', S().phase);
ok('[v161] 收起时已挂下滑标记', ctx.jieqiTourAfterPhotoClose === true);
stepUntil(() => ctx.jieqiPhase === 'viewGrid', 2);
ok('收完落回 24 节气网格，仍开着', S().phase === 'viewGrid' && ctx.jieqiOpened, S().phase);
ok('[v161] 今日相片收净即自动下滑（不用点第三下）', S().active && S().autoPhase === 'slide', 'active=' + S().active + ' phase=' + S().autoPhase);
ok('[v161] 下滑启动时消费待办标记', ctx.jieqiTourAfterPhotoClose === false);
stepUntil(() => ctx.jieqiFood.autoPhase === 'scroll', 4);
ok('导览正常推进到滚动段', ctx.jieqiFood.autoPhase === 'scroll', ctx.jieqiFood.autoPhase);

console.log('\n=== 3. 彩色弹相片 / 黑白问解锁 ===');
// 预置今日节气 21 为已点亮（本地镜像）
call('jieqiMergeOwned([21])');
call('jieqiUnlockReset()');
ok('彩色今日卡 jieqiIsOwned(21)=true', call('jieqiIsOwned(21)') === true);
ok('黑白卡 jieqiIsOwned(3)=false', call('jieqiIsOwned(3)') === false);
call('jieqiUnlockAsk(3)');
ok('黑白卡点一下 → 弹「10 颗番薯解锁」对话框', ctx.jieqiUnlockDlg.active === true && ctx.jieqiUnlockDlg.step === 1 && ctx.jieqiUnlockDlg.term === 3,
  JSON.stringify({ active: ctx.jieqiUnlockDlg.active, step: ctx.jieqiUnlockDlg.step, term: ctx.jieqiUnlockDlg.term }));
call('jieqiUnlockReset()');
ok('按否/取消 → 对话框关掉，退回网格', ctx.jieqiUnlockDlg.active === false && S().phase !== 'closeOut');

console.log('\n=== 4. [v169] 关闭相片后过渡期点节气卡不再被美食分支吞 ===');
openShow();
stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 16);
call('jieqiPhotoClose()');
stepUntil(() => ctx.jieqiPhase === 'viewGrid', 2);
ok('[v169] 收起后自动下滑已启动（active=true）', ctx.jieqiFood.active === true, 'active=' + ctx.jieqiFood.active);
// 过渡期 pageT=0.7：节气网格上移 0.7*VIEW_H；取一张屏幕上仍可见的节气卡，补偿后应命中
ctx.jieqiFood.pageT = 0.7;
var hitIdx = -1, hitPx = 0, hitPy = 0;
for (var ci = 0; ci < 24 && hitIdx < 0; ci++) {
  var Rc = call('jieqiCellRect(' + ci + ')');
  var screenY = Rc.y - 0.7 * 960;           // 该卡在屏幕上的 y
  if (screenY > 20 && screenY + Rc.h < 940) { // 完全可见的一张
    hitIdx = ci; hitPx = Rc.x + Rc.w / 2; hitPy = screenY + Rc.h / 2;
  }
}
ok('[v169] 找到一张过渡期可见节气卡', hitIdx >= 0, 'idx=' + hitIdx);
ok('[v169] jieqiGridCardVisibleHit 命中可见节气卡', call('jieqiGridCardVisibleHit(' + hitPx + ',' + hitPy + ')') === true);
ok('[v169] pt>=0.999（纯相册页）不再让位', (function () { ctx.jieqiFood.pageT = 1; return call('jieqiGridCardVisibleHit(' + hitPx + ',' + hitPy + ')') === false; })());
ctx.jieqiFood.pageT = 0.7;
// 补偿坐标应命中该格：onTouchStart 用 py + pageT*VIEW_H
ok('[v169] 补偿位移后命中同一张卡（与渲染 translate 同口径）',
  call('jieqiHitCell(' + hitPx + ',' + (hitPy + 0.7 * 960) + ')') === hitIdx,
  'expected=' + hitIdx + ' got=' + call('jieqiHitCell(' + hitPx + ',' + (hitPy + 0.7 * 960) + ')'));
// 解锁窗仍可用：模拟点这张卡（未解锁）
call('jieqiUnlockReset()');
call('jieqiMergeOwned([])');
ok('[v169] 过渡期点未解锁卡 → 仍可弹购买窗', call('jieqiIsOwned(' + (hitIdx + 1) + ')') === false);
call('jieqiUnlockAsk(' + (hitIdx + 1) + ')');
ok('[v169] 购买窗确实弹出', ctx.jieqiUnlockDlg.active === true && ctx.jieqiUnlockDlg.term === hitIdx + 1,
  JSON.stringify({ active: ctx.jieqiUnlockDlg.active, term: ctx.jieqiUnlockDlg.term }));

// [v208] 点节气卡片只响一声：handlePress 按下(14435)保留 playUiClickSound，
//   onTouchEnd 快按抬起(heldMs<650)不再重复播——避免同一次点击响两声。
ok('[v208] 抬起快按分支已移除重复 playUiClickSound（点卡片只响一声）',
  /heldMs >= 650[\s\S]{0,900}jieqiSaveSelectedPhoto\(tapIdx\)[\s\S]{0,900}triggerHaptic\('light'\);\s*\n\s*\/\/ \[v208\][\s\S]{0,500}if \(jieqiSelected < 0\)/.test(core) &&
  !/triggerHaptic\('light'\);\s*\n\s*playUiClickSound\(\);\s*\n\s*if \(jieqiSelected < 0\)/.test(core));
ok('[v208] 按下阶段 handlePress 仍保留点击音（即时反馈）',
  /if \(jieqiFastForwardGrid\(\)\) \{[\s\S]{0,150}triggerHaptic\('light'\); playUiClickSound\(\);[\s\S]{0,150}triggerHaptic\('light'\);\s*\n\s*playUiClickSound\(\);\s*\n\s*if \(jieqiMode === 'view'\)/.test(core));


console.log('\n=== J. [v229] 解锁弹窗固定在屏幕坐标：长卷滚到任意位置都能点 ===');
const renderSrc = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const baseFn = extractFn(renderSrc, 'drawJieqiOverlayBase') || '';
const overlayFn = extractFn(renderSrc, 'drawJieqiOverlay') || '';
ok('[v229] 弹窗不再画在会随 pageT 上移的 base 里（原来滑一半就错位）',
  baseFn.length > 1000 && !/drawJieqiUnlockDialog/.test(baseFn));
ok('[v229] 弹窗在 overlay 尾部以固定屏幕坐标画（与热区同一坐标系）',
  /drawJieqiCloseButton\(J\);[\s\S]{0,900}if \(J\.unlock\) drawJieqiUnlockDialog\(J\.unlock\);/.test(overlayFn));
ok('[v229] 长卷滑到底（相册页早退分支）也补画弹窗',
  /pt >= 0\.999[\s\S]{0,400}drawJieqiUnlockDialog/.test(overlayFn));
ok('[v229] 热区几何是纯常量，不含 pageT / scrollY（滚动多少都不影响命中）',
  (function () { var lay = extractFn(core, 'jieqiUnlockLayout') || ''; return lay.length > 200 && !/pageT|scrollY/.test(lay); })());
ok('[v229] 渲染与热区共用同一份 jieqiUnlockLayout',
  /card: jieqiUnlockLayout\(\)/.test(core) && /var L = jieqiUnlockLayout\(\);/.test(extractFn(core, 'jieqiUnlockHit') || ''));
ok('[v229] 弹窗打开期间长卷/相册不再跟着滑（modal 独占输入）',
  /if \(jieqiOpened && jieqiUnlockDlg\.active\) \{ lastTouchStartY = ty; return; \}/.test(core));
console.log('\n结果: ' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

/* [v158] 图鉴自动导览验收：抽 core_runtime.js 的真实函数与常量跑完整时序。
   [v165] 首次：24节气 → 今日相片 → 停满 4s 即切歌+下滑（不看音乐播没播完）→ 缓慢滑到相册底 → 停3s → 收回回首页
   [v163] 第二次：扫光完也弹今日相片 → 停满 3s 自动收回 → 收净即自动下滑到底 → 停3s → 收回回首页
   中途手动触摸 → 让出控制权，不再自动收回。 */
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

const FNS = [
  'jieqiOpen', 'jieqiBeginClose', 'jieqiFinishClose', 'jieqiFastForwardGrid',
  'jieqiFoodReset', 'jieqiFoodEnter', 'jieqiAutoTourBegin', 'jieqiAutoTourCancel',
  'jieqiAutoTourUpdate', 'jieqiTourEase', 'foodAlbumLayout', 'updateJieqi',
  'jieqiRevealEndT', 'jieqiSweepTotal', 'jieqiGridInfo', 'jieqiCellRect',
  'jieqiPhotoOpen', 'jieqiPhotoClose', 'jieqiHitCell', 'jieqiUnlockReset', 'ensureJieqiTitleFont'
];
const parts = [];
FNS.forEach(fn => { const s = extractFn(core, fn); if (s) parts.push(s); });
ok('抽到全部导览相关真实函数', parts.length === FNS.length, parts.length + '/' + FNS.length);
ok('[v165] 首次 hold 门控=相片满 4 秒即走，第二次仍 3 秒', /var holdReady = jieqiPhaseT >= JIEQI_FIRST_PHOTO_HOLD_SEC;/.test(core) &&
  /var JIEQI_FIRST_PHOTO_HOLD_SEC = 4\.0;/.test(core) && /var JIEQI_FOOD_HOLD_SEC = 3\.0;/.test(core) &&
  /jieqiPhaseT = JIEQI_FIRST_PHOTO_HOLD_SEC;/.test(core) &&
  !/songGate/.test(core) && !/jieqiSongStarted \? jieqiSongEnded/.test(core));
// [v166] 两段节气音乐响度平衡：24jieqi 偏响 7.5dB → 系数 0.75→0.32，jieqi_view 保持 0.75
ok('[v166] 24jieqi 音量降到 0.32（原偏响 7.5dB）', /var JIEQI_SONG_VOLUME = 0\.32;/.test(core) &&
  /audio\.volume = Math\.max\(0, Math\.min\(1, JIEQI_SONG_VOLUME \*/.test(core));
ok('[v166] jieqi_view 音量保持 0.75', /var JIEQI_VIEW_VOLUME = 0\.75;/.test(core) &&
  /audio\.volume = Math\.max\(0, Math\.min\(1, JIEQI_VIEW_VOLUME \*/.test(core));
ok('[v166] 两段仍同乘 masterVolume（比例不变）', (core.match(/JIEQI_(SONG|VIEW)_VOLUME \* \(\(audioManifest && audioManifest\.masterVolume\) \|\| 1\)/g) || []).length === 2);
ok('[v145] onEnded 只置标志不直接切场', /jieqiSongEnded = true;   \/\/ \[v145\]/.test(core));
ok('[v145] 22s 安全上限兜底保留', /jieqiPhaseT >= JIEQI_T_HOLD_MAX && jieqiMode === 'show'/.test(core));
ok('[v158] 滑到底停留 3 秒再收起', /var JIEQI_FOOD_BOTTOM_HOLD_SEC = 3\.0;/.test(core));
ok('[v162] 首次相片收净后再停 1 秒才下滑（门控常量+逻辑）',
  /var JIEQI_FIRST_PHOTO_POST_HOLD_SEC = 1\.0;/.test(core) &&
  /if \(jieqiFood\.autoFirst\) \{[\s\S]{0,320}jieqiFood\.autoHold < JIEQI_FIRST_PHOTO_POST_HOLD_SEC/.test(core));
ok('[v161] 每次扫光完必弹今日相片，且打开即挂「收起必下滑」',
  /if \(_t < 1 \|\| _t > 24\) _t = 1;[\s\S]{0,120}jieqiSecondAutoPhoto = true;[\s\S]{0,120}jieqiTourAfterPhotoClose = true;[\s\S]{0,120}jieqiPhotoOpen\(_t - 1\);/.test(core) &&
  !/jieqiPhotoOpen\(_t - 1\);[\s\S]{0,40}else\s*\{\s*jieqiAutoTourBegin\(false\);/.test(core));
ok('[v161] 中途快进也必弹今日相片并挂下滑标记',
  /if \(_todayTerm < 1 \|\| _todayTerm > 24\) _todayTerm = 1;[\s\S]{0,120}jieqiSecondAutoPhoto = true;[\s\S]{0,120}jieqiTourAfterPhotoClose = true;[\s\S]{0,120}jieqiPhotoOpen\(_todayTerm - 1\);/.test(core));
ok('[v161] 今日相片无论怎么收起都挂下滑标记', /if \(jieqiSecondAutoPhoto \|\| jieqiSelected === _closeTodayTerm - 1\) \{[\s\S]{0,120}jieqiTourAfterPhotoClose = true;/.test(core));
ok('[v278] 照片态上滑不再瞬间收照片：改由跟手滚动＋出框自动缩回（替代 v161 瞬收）',
  /var _photoPhase = \(jieqiPhase === 'viewPhoto' \|\| jieqiPhase === 'viewPhotoIn' \|\| jieqiPhase === 'viewPhotoOut'\);/.test(core) &&
  /_fdy < -46 && !_photoPhase/.test(core) &&
  !/_swipeTodayPhoto/.test(core));
ok('[v278] 照片出框（全开底边越过屏幕顶）→ viewPhotoOut 缩回动画、不接管自动导览',
  /jieqiPhase === 'viewPhoto' \|\| jieqiPhase === 'viewPhotoIn'[\s\S]{0,900}_pBottom - jieqiFood\.pageT \* VIEW_H < 0[\s\S]{0,400}jieqiPhase = 'viewPhotoOut'/.test(core) &&
  /jieqiSecondAutoPhoto = false;[^\n]*\n\s*jieqiTourAfterPhotoClose = false;\s*\n\s*jieqiPhotoAutoClosing = false;/.test(core));
ok('[v159] 相片收净当帧消费标记自动接导览', /if \(jieqiTourAfterPhotoClose\) \{ jieqiTourAfterPhotoClose = false; jieqiAutoTourBegin\(false\); \}/.test(core));
ok('[v163] 自动今日相片满 3 秒自己收回（不再停住等点）',
  /jieqiPhase === 'viewPhoto'[\s\S]{0,200}jieqiSecondAutoPhoto && jieqiPhaseT >= JIEQI_FOOD_HOLD_SEC[\s\S]{0,80}jieqiPhotoClose\(\)/.test(core));
const varJ = extractVar(core, /^\s*var jieqi[A-Za-z0-9_]*\s*=/);
const varC = extractVar(core, /^\s*var JIEQI_[A-Z0-9_]*\s*=/);

const ctx = {
  VIEW_W: 540, VIEW_H: 960, console, Math, Date, Number,
  foodAlbumData,
  FOOD_GRID: { gx: 30, top: 128, cell: 76, gap: 10, labelH: 30, cityHeadH: 96, cityGap: 18 },
  nowMs: () => Date.now(),
  jieqiToday: () => ({ term: 21, name: '大雪', days: 15, nextName: '冬至' }),
  jieqiStartImages: () => {},
  jieqiMarkCollected: () => {}, jieqiFlushCollectPending: () => {},
  // [v145] 音乐桩：jieqiMusicStart 设起播、jieqiMusicStop 清干净；endSong() 模拟 onEnded。
  jieqiMusicStart: () => { ctx.jieqiSongPlaying = true; ctx.jieqiSongStarted = true; ctx.jieqiSongEnded = false; },
  jieqiMusicStop: () => { ctx.jieqiSongPlaying = false; ctx.jieqiSongStarted = false; ctx.jieqiSongEnded = false; },
  jieqiViewMusicStart: () => {}, jieqiViewMusicStop: () => {},
  playUiClickSound: () => {},
  jieqiAudio: null, jieqiViewAudio: null,
  makeOnDemandImageAsset: () => ({ ready: false, image: null })
};
vm.createContext(ctx);
vm.runInContext('function makeOnDemandImageAsset(){ return { ready: false, image: null }; }\n' + varC.join('\n') + '\n' + varJ.join('\n') + '\n' + parts.join('\n'), ctx);
const call = expr => vm.runInContext(expr, ctx);
const F = () => ({
  mode: ctx.jieqiMode, phase: ctx.jieqiPhase, opened: ctx.jieqiOpened,
  active: ctx.jieqiFood.active, pageT: ctx.jieqiFood.pageT,
  scrollY: ctx.jieqiFood.scrollY, maxScroll: ctx.jieqiFood.maxScroll,
  autoPhase: ctx.jieqiFood.autoPhase, autoDone: ctx.jieqiFood.autoDone,
  enterK: ctx.jieqiFood.enterK,
  sel: ctx.jieqiSelected, photoK: ctx.jieqiPhotoK, autoClosing: ctx.jieqiPhotoAutoClosing,
  secondAuto: ctx.jieqiSecondAutoPhoto, tourAfter: ctx.jieqiTourAfterPhotoClose
});
const DT = 1 / 60;
function step(sec) {
  const n = Math.round(sec / DT);
  const visited = [];
  for (let i = 0; i < n; i++) {
    vm.runInContext('updateJieqi(' + DT + ')', ctx);
    if (visited[visited.length - 1] !== ctx.jieqiPhase) visited.push(ctx.jieqiPhase);
  }
  return visited;
}
function stepUntil(pred, maxSec) {
  for (let t = 0, n = Math.round((maxSec || 30) / DT); t < n; t++) {
    vm.runInContext('updateJieqi(' + DT + ')', ctx);
    if (pred()) return (t + 1) * DT;
  }
  return -1;
}
function hardReset() { call('jieqiFinishClose()'); ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = false; call('jieqiFinishClose()'); }

console.log('\n=== 1. 首次：相片停 4s → 滑到底 → 停 3s → 收回首页 ===');
hardReset();
ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = true;
call('jieqiOpen(true)');
ok('首次进 show 模式', F().mode === 'show', F().mode);
const toFocus = stepUntil(() => ctx.jieqiPhase === 'focus', 14);
ok('24节气翻完 → 今日相片弹出', toFocus > 0 && F().phase === 'focus', toFocus.toFixed(2) + 's');
const toHold = stepUntil(() => ctx.jieqiPhase === 'hold', 3);
ok('相片完整弹出后进入 hold', toHold > 0, toHold.toFixed(2) + 's');
ok('[v145] 24jieqi.mp3 已起播', ctx.jieqiSongStarted === true && ctx.jieqiSongEnded === false);
const beforeTour = step(2.0);
ok('[v165] 相片停 2.0s 仍不下滑（4s 未到）', F().mode === 'show' && !F().active, 't=2.0s active=' + F().active);
const waitSong = step(1.0);
ok('[v165] 停 3.0s 仍不下滑（4s 未到，音乐信号无关）', F().mode === 'show' && !F().active && ctx.jieqiSongEnded === false,
  't=3.0s active=' + F().active + ' ended=' + ctx.jieqiSongEnded);
// [v165] 不等 onEnded：满 4 秒当帧即切歌+下滑
const tourAt = stepUntil(() => F().active && F().autoPhase === 'slide', 1.5);
ok('[v165] 相片满 4s 即下滑（音乐未播完也照走）', tourAt > 0.9 && tourAt < 1.2 && F().mode === 'view' && !beforeTour.includes('viewPhoto'),
  't=' + tourAt.toFixed(3) + 's');
ok('导览起点 pageT=0、scrollY=0', F().pageT < 0.01 && F().scrollY === 0, 'pageT=' + F().pageT.toFixed(3));
ok('[v145] 下滑同帧已切 jieqi_view.mp3（24jieqi 停、view 起）', ctx.jieqiSongStarted === false && ctx.jieqiViewAudio === null,
  'started=' + ctx.jieqiSongStarted);
ok('[v156] 切歌同帧今日相片仍满开（sel=20 / k=1），不再瞬间消失',
  F().sel === 20 && F().photoK === 1 && F().autoClosing === true,
  'sel=' + F().sel + ' k=' + F().photoK);
const closePhotoAt = stepUntil(() => F().photoK === 0 && !F().autoClosing, 1.2);
ok('[v156] 相片 0.72s 收净', closePhotoAt > 0.6 && closePhotoAt < 0.85 && F().sel === -1,
  't=' + closePhotoAt.toFixed(2) + 's');
ok('[v162] 相片收净后 0.35s 长卷仍静止（新增的 1 秒停留）', F().pageT < 0.001,
  'pageT=' + F().pageT.toFixed(4));
const stillHeld = step(0.35);
ok('[v162] 收净后累计停 0.7s 仍未下滑', F().pageT < 0.001, 'pageT=' + F().pageT.toFixed(4));
const slideBeginAt = stepUntil(() => F().pageT > 0.001, 1.2);
ok('[v162] 收净停满 1 秒才开始下滑（不再同拍起步）',
  slideBeginAt > 0.65 && slideBeginAt < 0.95 && F().pageT > 0.001,
  't=' + slideBeginAt.toFixed(2) + 's');
// [v162] 相片收净→停 1 秒→下滑这一段先推进了约 1.72s；长卷本身仍是 2.4s。
const toScroll = stepUntil(() => F().autoPhase === 'scroll', 5);
ok('长卷滑入相册约 2.4s', toScroll > 2.2 && toScroll < 2.7 && F().pageT >= 0.999, toScroll.toFixed(2) + 's');
let lastY = -1, monotonic = true, midSpeeds = [];
for (let i = 0; i < 14 * 60 && F().autoPhase === 'scroll'; i++) {
  const y0 = F().scrollY;
  vm.runInContext('updateJieqi(' + DT + ')', ctx);
  const y1 = F().scrollY;
  if (y1 < y0 - 0.01) monotonic = false;
  if (F().autoPhase === 'scroll' && y1 > F().maxScroll * 0.25 && y1 < F().maxScroll * 0.75) midSpeeds.push((y1 - y0) / DT);
  lastY = y1;
}
ok('相册一路向下滑、不回弹', monotonic && lastY >= 0, 'lastY=' + lastY.toFixed(1));
// [v257] 长卷顶部新增一屏城市相册，滚动距离增加、时长不变 → 中段速度上限放宽到 280，仍是匀速缓慢。
ok('中段匀速缓慢（约 90~280 px/s，v257 含城市页）', midSpeeds.length > 300 && Math.min(...midSpeeds) > 80 && Math.max(...midSpeeds) < 280,
  'min=' + Math.min(...midSpeeds).toFixed(1) + ' max=' + Math.max(...midSpeeds).toFixed(1));
ok('滑到相册最底（scrollY=maxScroll）', F().autoPhase === 'bottom' && Math.abs(F().scrollY - F().maxScroll) < 0.01,
  'scrollY=' + F().scrollY.toFixed(1) + ' max=' + F().maxScroll.toFixed(1));
const atBottom = step(2.4);
ok('[v158] 到底后停 2.4s 仍未收回', F().phase === 'viewGrid' && F().opened, F().phase);
const closing = stepUntil(() => F().phase === 'closeOut', 1);
ok('[v158] 到底满 3s 开始收回（此前已停 2.4s）', closing > 0.5 && closing < 0.75, '剩余 ' + closing.toFixed(2) + 's');
const closed = stepUntil(() => !F().opened, 1);
ok('收回动画结束回到首页', closed > 0 && !F().opened && F().phase === 'idle', 't=' + closed.toFixed(2) + 's');

console.log('\n=== 1c. 音乐仍在播（onEnded 未到）也 4 秒定时下滑 ===');
hardReset();
ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = true;
call('jieqiOpen(true)');
stepUntil(() => ctx.jieqiPhase === 'hold', 14);
ctx.jieqiSongStarted = true; ctx.jieqiSongEnded = false; ctx.jieqiSongPlaying = true;
const notYet = step(3.0);
ok('[v165] 音乐在播、停 3.0s 仍不下滑', F().mode === 'show' && !F().active && ctx.jieqiSongEnded === false, 'active=' + F().active);
const at4s = stepUntil(() => F().active && F().autoPhase === 'slide', 1.5);
ok('[v165] 不等 onEnded，满 4 秒即切歌下滑', at4s > 0.9 && at4s < 1.2 && F().mode === 'view', 't=' + at4s.toFixed(2) + 's');

console.log('\n=== 1b. 静音/未起播同样 4 秒下滑 ===');
hardReset();
ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = true;
call('jieqiOpen(true)');
stepUntil(() => ctx.jieqiPhase === 'hold', 14);
ctx.jieqiSongStarted = false; ctx.jieqiSongEnded = false; ctx.jieqiSongPlaying = false;
const silentBefore = step(3.0);
ok('[v165] 静音停 3.0s 仍不下滑（4s 未到）', F().mode === 'show' && !F().active, 'active=' + F().active);
const silentAt = stepUntil(() => F().active && F().autoPhase === 'slide', 1.5);
ok('[v165] 静音满 4s 兜底下滑', silentAt > 0.9 && silentAt < 1.2 && F().mode === 'view', 't=' + silentAt.toFixed(2) + 's');

console.log('\n=== 2. 第二次：扫光完弹今日相片 → 停 3s 自动收回 → 自动下滑到底 → 停 3s → 收回首页 ===');
hardReset();
ctx.jieqiEverOpened = true; ctx.jieqiAutoPending = false;
call('jieqiOpen(false)');
ok('第二次进 view 模式', F().mode === 'view', F().mode);
const phases = [];
for (let i = 0, n = Math.round(14 / DT); i < n; i++) {
  vm.runInContext('updateJieqi(' + DT + ')', ctx);
  if (phases[phases.length - 1] !== ctx.jieqiPhase) phases.push(ctx.jieqiPhase);
  if (F().phase === 'viewPhoto') break;
}
ok('[v159] 扫光完弹今日节气相片并停住（sel=20 大雪）',
  F().phase === 'viewPhoto' && F().sel === 20 && F().secondAuto === true && !F().active,
  'phases=' + phases.join('→') + ' sel=' + F().sel);
step(2.5);
ok('[v163] 相片满开停 2.5s 仍未收（3s 未到）', !F().active && F().phase === 'viewPhoto' && F().sel === 20 && F().photoK === 1,
  'phase=' + F().phase + ' k=' + F().photoK);
const autoCloseAt2 = stepUntil(() => F().phase === 'viewPhotoOut', 1);
ok('[v163] 相片满 3 秒自动开始收回，并挂上待下滑标记',
  autoCloseAt2 > 0.4 && autoCloseAt2 < 0.6 && F().tourAfter === true,
  't=' + autoCloseAt2.toFixed(2) + 's tourAfter=' + F().tourAfter);
const tourAt2 = stepUntil(() => F().active && F().autoPhase === 'slide', 1);
ok('[v163] 相片收净即自动下滑，导览仍从 pageT=0 起',
  tourAt2 > 0.25 && tourAt2 < 0.45 && F().pageT < 0.05 && F().phase === 'viewGrid' && F().tourAfter === false,
  tourAt2.toFixed(2) + 's pageT=' + F().pageT.toFixed(3));
const bottomAt = stepUntil(() => F().autoPhase === 'bottom', 22);
ok('第二次也缓慢滑到最底', bottomAt > 15 && bottomAt < 18 && Math.abs(F().scrollY - F().maxScroll) < 0.01,
  bottomAt.toFixed(2) + 's / scrollY=' + F().scrollY.toFixed(0));
const closeAt = stepUntil(() => !F().opened, 4);
ok('[v158] 到底停 3s + 收回 0.5s 后回首页', closeAt > 3.4 && closeAt < 3.7 && !F().opened, closeAt.toFixed(2) + 's');

console.log('\n=== 3. 手动触摸让出控制权 ===');
hardReset();
ctx.jieqiEverOpened = true; ctx.jieqiAutoPending = false;
call('jieqiOpen(false)');
stepUntil(() => F().phase === 'viewPhoto', 14);
call('jieqiPhotoClose()');
stepUntil(() => F().active && F().autoPhase === 'slide', 1);
ok('触摸前自动导览进行中', F().autoPhase === 'slide');
call('jieqiAutoTourCancel()');
ok('触摸后导览停止且标记 autoDone', F().autoPhase === '' && F().autoDone, 'autoPhase=' + F().autoPhase);
const yBefore = F().scrollY;
step(6);
ok('让出后不再自己滑、也不自动收回', F().opened && F().active && Math.abs(F().scrollY - yBefore) < 0.01,
  'opened=' + F().opened + ' scrollY=' + F().scrollY.toFixed(1));
call('jieqiBeginClose()');
stepUntil(() => !F().opened, 1);
ok('✕ 仍可随时退出', !F().opened);

console.log('\n=== 4. 中途快进也弹今日相片 → 收起必下滑 ===');
hardReset();
ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = true;
call('jieqiOpen(true)');
const preFf = stepUntil(() => ctx.jieqiPhase === 'reveal' || ctx.jieqiPhase === 'sweep', 14);
ok('快进前处于翻牌/扫光', preFf > 0 && (F().phase === 'reveal' || F().phase === 'sweep'), F().phase);
call('jieqiFastForwardGrid()');
ok('[v161] 快进到网格即弹今日相片，且预挂下滑标记',
  F().mode === 'view' && F().phase === 'viewPhotoIn' && F().sel === 20 && F().secondAuto === true && F().tourAfter === true,
  'phase=' + F().phase + ' sel=' + F().sel + ' tourAfter=' + F().tourAfter);
stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 1);
call('jieqiPhotoClose()');
ok('[v161] 快进相片收起时标记仍在', F().phase === 'viewPhotoOut' && F().tourAfter === true, F().phase);
const ffTourAt = stepUntil(() => F().active && F().autoPhase === 'slide', 1);
ok('[v161] 快进相片收净即自动下滑（不需第三下点空白）',
  ffTourAt > 0.25 && ffTourAt < 0.45 && F().pageT < 0.05 && F().tourAfter === false,
  ffTourAt.toFixed(2) + 's pageT=' + F().pageT.toFixed(3));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

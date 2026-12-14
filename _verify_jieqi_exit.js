/* 24节气图鉴「点一下＝快进到 24 张全开 / 退出只有右上角 ✕」验收：
   抽真实函数 + 真实状态机跑一遍（不是正则猜）。
   用户 2026-12-07 最终定案（第三次纠正）：
     · 首次跑马灯 和 之后每次观赏，点一下都是**快进到 24 张全开**；
     · 退出**只有**右上角 ✕，点空白不关页面。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } }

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
/* 抽所有 `var jieqiXxx = ...;` / `var JIEQI_Xxx = ...;` 声明（允许行尾注释、允许数组跨行） */
function extractVar(src, re) {
  const out = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!re.test(ln)) continue;
    let body = ln.trim(), guard = 0;
    while (!/;\s*(\/\/.*)?$/.test(body) && i + 1 < lines.length && guard < 12) { i++; body += ' ' + lines[i].trim(); guard++; }
    if (/;\s*(\/\/.*)?$/.test(body)) out.push(body.replace(/;\s*\/\/.*$/, ';'));
  }
  return out;
}

const FNS = ['jieqiOpen', 'jieqiBeginClose', 'jieqiFinishClose', 'jieqiClose', 'jieqiSkip', 'jieqiFastForwardGrid',
  'jieqiPhotoOpen', 'jieqiPhotoClose', 'jieqiAutoTourCancel', 'updateJieqi', 'jieqiRevealEndT', 'jieqiSweepTotal',
  'jieqiGridInfo', 'jieqiCellRect', 'jieqiHitCell', 'jieqiClosePos', 'jieqiCloseHitNow',
  'jieqiUnlockReset', 'ensureJieqiTitleFont'];  // [2026-12-08] 关页面时顺手收解锁对话框；标题字体加载（jieqiOpen 会调）
const parts = [];
FNS.forEach(function (fn) { const s = extractFn(core, fn); if (s) parts.push(s); });
const varJ = extractVar(core, /^\s*var jieqi[A-Za-z0-9_]*\s*=/);
const varC = extractVar(core, /^\s*var JIEQI_[A-Z0-9_]*\s*=/);
ok('抽到全部阶段机函数（含快进）', parts.length === FNS.length, '实际 ' + parts.length + '/' + FNS.length);
ok('抽到 jieqi* 状态变量', varJ.length >= 12, varJ.length + ' 个');
ok('抽到 JIEQI_* 时间常量', varC.length >= 10, varC.length + ' 个');

const ctx = {
  VIEW_W: 540, VIEW_H: 960, console: console, Math: Math, Date: Date, Number: Number,
  jieqiToday: function () { return { term: 21, name: '大雪', days: 15, nextName: '冬至' }; },
  jieqiStartImages: function () {},
  jieqiMusicStart: function () { ctx.jieqiSongPlaying = true; },
  jieqiMusicStop: function () { ctx.jieqiSongPlaying = false; },
  jieqiViewMusicStart: function () {},
  jieqiViewMusicStop: function () {},
  jieqiFoodReset: function () {},  // [v115] 沙箱桩：本脚本只验证退出逻辑，不测美食相册
  jieqiFoodEnter: function () { return false; },
  jieqiAutoTourBegin: function () { return false; },  // [v143] 本脚本不测相册导览，导览验收看 _verify_jieqi_tour.js
  playUiClickSound: function () {},
  jieqiAudio: null, jieqiViewAudio: null,
  dist: function (x1, y1, x2, y2) { return Math.hypot(x1 - x2, y1 - y2); }
};
vm.createContext(ctx);
vm.runInContext('function makeOnDemandImageAsset(){ return { ready: false, image: null }; }\n' + varC.join('\n') + '\n' + varJ.join('\n') + '\n' + parts.join('\n'), ctx);

const S = () => ({ phase: ctx.jieqiPhase, mode: ctx.jieqiMode, opened: ctx.jieqiOpened, sel: ctx.jieqiSelected, k: ctx.jieqiPhotoK, sweep: ctx.jieqiSweepIndex });
function stepUntil(pred, maxSec) {
  const dt = 1 / 60;
  for (let t = 0; t < (maxSec || 20); t += dt) {
    vm.runInContext('updateJieqi(' + dt + ')', ctx);
    if (pred()) return t;
  }
  return -1;
}
const call = (expr) => vm.runInContext(expr, ctx);
function hardReset() { call('jieqiFinishClose()'); ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = false; }
function openView() { hardReset(); ctx.jieqiEverOpened = true; ctx.jieqiAutoPending = false; call('jieqiOpen(false)'); }
function openShow() { hardReset(); ctx.jieqiEverOpened = false; ctx.jieqiAutoPending = true; call('jieqiOpen(true)'); }

console.log('\n=== 1. 观赏模式打开：翻牌逐张出，翻完弹今日相片（v159）===');
openView();
ok('打开后进入过渡（enter），不是一开就 24 张全开', S().phase === 'enter', S().phase);
ok('打开瞬间 mode=view', S().mode === 'view', S().mode);
let t = stepUntil(() => ctx.jieqiPhase === 'reveal', 3);
ok('enter → reveal 按时间推进', t > 0, t.toFixed(2) + 's');
ok('reveal 开头只翻出很少几张', ctx.jieqiSweepIndex <= 3, 'sweepIndex=' + ctx.jieqiSweepIndex);
t = stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 14);
ok('[v159] reveal 翻完 → sweep → 今日相片停住', t > 0 && S().phase === 'viewPhoto', t.toFixed(2) + 's / ' + S().phase);
ok('[v159] 自动弹今日节气相片（k=1，sel=20）', S().k >= 0.99 && S().sel === 20, 'k=' + S().k + ' sel=' + S().sel);

console.log('\n=== 2. 观赏模式路上点一下 ＝ 快进到 24 张全开（绝不收回）===');
openView();
ok('刚打开在 enter', S().phase === 'enter', S().phase);
ok('enter 中快进 → 返回 true', call('jieqiFastForwardGrid()') === true, '');
ok('[v154] → 落到全开网格并弹今日相片（viewPhotoIn）', S().phase === 'viewPhotoIn', S().phase);
ok('图鉴仍然开着（没被收回）', ctx.jieqiOpened === true, 'opened=' + ctx.jieqiOpened);
ok('24 格全部落平（sweepIndex=24）', S().sweep === 24, 'sweepIndex=' + S().sweep);
ok('[v154] 快进后弹出今日节气相片（sel=20 / 第21格大雪）', S().sel === 20 && S().k === 0, 'sel=' + S().sel + ' k=' + S().k);
ok('快进后不残留 closeOut', S().phase !== 'closeOut', S().phase);
t = stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 2);
ok('[v154] 相片放大到位后停住不自己翻/退（等第二下收回）', t > 0 && S().phase === 'viewPhoto' && ctx.jieqiOpened === true, 'phase=' + S().phase);

openView();
stepUntil(() => ctx.jieqiPhase === 'reveal', 3);
ok('reveal 中快进 → 返回 true', call('jieqiFastForwardGrid()') === true, '');
ok('[v154] reveal 中快进 → 弹今日相片（不是 closeOut）', S().phase === 'viewPhotoIn' && ctx.jieqiOpened === true, S().phase);

console.log('\n=== 3. 首次「跑马灯」模式点一下也＝快进到 24 张全开（用户第三次纠正）===');
openShow();
ok('首次打开 mode=show', S().mode === 'show', S().mode);
ok('show 模式 enter 中快进 → 返回 true', call('jieqiFastForwardGrid()') === true, S().phase);
ok('[v154] show 模式快进 → 弹今日相片且仍开着', S().phase === 'viewPhotoIn' && ctx.jieqiOpened === true, S().phase);
ok('快进后统一转成观赏态（两套入口交互一致）', S().mode === 'view', S().mode);
ok('show 快进后 24 格全落平', S().sweep === 24, 'sweepIndex=' + S().sweep);
t = stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 3);
ok('[v154] show 快进后相片停住不自动收回', t > 0 && S().phase === 'viewPhoto' && ctx.jieqiOpened === true, 'phase=' + S().phase);

console.log('\n=== 4. 展示中段（sweep/focus/hold）点一下同样快进，不会收回 ===');
openShow();
stepUntil(() => ctx.jieqiPhase === 'sweep', 8);
ok('首次展示走进 sweep', S().phase === 'sweep', S().phase);
ok('sweep 中点一下 → 快进 true', call('jieqiFastForwardGrid()') === true, '');
ok('[v154] sweep 中点一下 → 弹今日相片且仍开着', S().phase === 'viewPhotoIn' && ctx.jieqiOpened === true, S().phase);

console.log('\n=== 5. 全开网格上：点卡片＝放大；点空白＝什么都不做（不退出）===');
openView();
stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 14);
call('jieqiPhotoClose()');
stepUntil(() => ctx.jieqiPhase === 'viewGrid', 2);
call('jieqiAutoTourCancel()'); // [v159] 手动接管：收起后自动下滑已取消，下面测的是手动点卡片
call('jieqiPhotoOpen(20)');
ok('点第 21 格 → viewPhotoIn', S().phase === 'viewPhotoIn' && S().sel === 20, S().phase + ' sel=' + S().sel);
stepUntil(() => ctx.jieqiPhase === 'viewPhoto', 2);
ok('放大到位 photoK=1', S().k >= 0.99, 'k=' + S().k.toFixed(3));
call('jieqiPhotoClose()');
ok('快按相片 → viewPhotoOut', S().phase === 'viewPhotoOut', S().phase);
t = stepUntil(() => ctx.jieqiPhase === 'viewGrid', 2);
ok('收完 → viewGrid（仍开着）', t > 0 && ctx.jieqiOpened === true, 't=' + t.toFixed(2) + 's');
ok('网格里快进函数返回 false（不会把全开状态再跳一次）', call('jieqiFastForwardGrid()') === false, S().phase);
ok('网格上点空白不调用关闭（源码层）', !/if \(jieqiPhase === 'viewGrid'\) \{[\s\S]{0,260}jieqiBeginClose\(\)/.test(core));

console.log('\n=== 6. 相片放大中途被点掉：从当前缩放接着收，不跳回重放 ===');
call('jieqiPhotoOpen(7)');
call('updateJieqi(0.12)');
const kMid = S().k;
ok('viewPhotoIn 中途 photoK 在 0~1 之间', kMid > 0.05 && kMid < 0.95, 'k=' + kMid.toFixed(3));
ok('看大图时快进不抢事件', call('jieqiFastForwardGrid()') === false, S().phase);
call('jieqiPhotoClose()');
ok('viewPhotoIn 点掉 → viewPhotoOut', S().phase === 'viewPhotoOut', S().phase);
const kResume = 1 - (ctx.jieqiPhaseT / ctx.JIEQI_T_PHOTO);
ok('phaseT 按剩余比例续上（不跳回满幅、不二次弹一下）', Math.abs(kResume - kMid) < 0.001, 'k续=' + kResume.toFixed(3) + ' / k中=' + kMid.toFixed(3));
t = stepUntil(() => ctx.jieqiPhase === 'viewGrid', 2);
ok('续收 → viewGrid', t > 0, 't=' + t.toFixed(2) + 's');

console.log('\n=== 7. 退出只有右上角 ✕ ===');
ok('✕ 源码最高优先级（先于任何其他判定）', /if \(jieqiCloseHitNow\(px, py\)\) \{[\s\S]{0,120}jieqiBeginClose\(\); return;/.test(core));
ok('✕ 热区可命中（右上角）', call('jieqiCloseHitNow(540 - 34, 68)') === true, '');
ok('✕ 以外区域不命中', call('jieqiCloseHitNow(100, 400)') === false, '网格空白处不算 ✕');
call('jieqiBeginClose()');
ok('✕ 触发收回动画', S().phase === 'closeOut', S().phase);
t = stepUntil(() => !ctx.jieqiOpened, 3);
ok('→ 图鉴关闭', ctx.jieqiOpened === false && t > 0, 't=' + t.toFixed(2) + 's');
ok('退出后 phase=idle（不残留网格态）', S().phase === 'idle', S().phase);

console.log('\n=== 8. 源码层：三条路各自对得上 ===');
ok('点按先试快进、绝不再走「点一下就收回」的 skip', /if \(jieqiFastForwardGrid\(\)\) \{[\s\S]{0,120}return;/.test(core) && !/jieqiFastForwardGrid\(\)\) return;\s*\n\s*jieqiSkip\(\);/.test(core));
ok('快进覆盖所有未全开阶段（只排除全开/看大图/收回）', /function jieqiFastForwardGrid\(\)[\s\S]{0,1000}'closeOut'[\s\S]{0,400}'viewPhotoOut'\) return false;/.test(core));
ok('快进不再限制 mode（首次跑马灯也能快进）', !/function jieqiFastForwardGrid\(\)[\s\S]{0,700}jieqiMode !== 'view'\) return false;/.test(core));
ok('快进后统一 mode=view', /function jieqiFastForwardGrid\(\)[\s\S]{0,900}jieqiMode = 'view';/.test(core));
ok('快进落点＝viewGrid + sweepIndex 24', /jieqiSweepIndex = 24;\s*\n\s*jieqiPhase = 'viewGrid';/.test(core));
ok('viewGrid 分支只认卡片（快按放大/长按存相册），空白不关闭', /if \(jieqiPhase === 'viewGrid'\) \{[\s\S]{0,360}if \(jHit >= 0\) \{[\s\S]{0,200}jieqiPhotoTapArmedAt = nowMs\(\);/.test(core) && !/if \(jieqiPhase === 'viewGrid'\) \{[\s\S]{0,600}jieqiBeginClose\(\)/.test(core));
ok('相片放大中途也算可点（viewPhotoIn 也 arm）', /'viewPhoto' \|\| jieqiPhase === 'viewPhotoIn'\) \{[\s\S]{0,120}jieqiPhotoTapArmedAt = nowMs\(\);/.test(core));
ok('[v159] 翻完自动弹今日大图（不再是空网格）', /jieqiSecondAutoPhoto = true;[\s\S]{0,120}jieqiPhotoOpen\(_t - 1\)/.test(core));
ok('翻完落网格并清空选中', /jieqiPhase = 'viewGrid';[^\n]*\n\s*jieqiSelected = -1;/.test(core));

console.log('\n=== 9. 页面提示文案（不再出现「点空白退出」）===');
ok('[v279] 大标题「图鉴」36px（与跑马灯拉开一个身位）+ 行间隔后「二十四节气」30px（26→30 放大）', /ctx\.font = '36px ' \+ titleCss;\s*\n\s*ctx\.fillText\('图鉴', VIEW_W \/ 2, 70\)/.test(render)
  && /ctx\.font = '30px ' \+ titleCss;\s*\n\s*ctx\.fillText\('二十四节气', VIEW_W \/ 2, 114\)/.test(render));
ok('[v278] 反向断言：操作提示小字全链路删除（subText 机制与各阶段提示均不存在）',
  !/var subText/.test(render) && !/点卡片放大或解锁/.test(render) && !/快按收回网格/.test(render) && !/'美食相册' *;?\s*\/\/.*v199/.test(render));
ok('反向断言：旧提示「轻点快进到全部 24 张」已移除', !/轻点快进到全部 24 张/.test(render), '');
ok('反向断言：不再有「点空白退出」「点击任意处退出」这类绘制文案', !/fillText\([^;]*点空白退出/.test(render) && !/fillText\([^;]*点击任意处退出/.test(render));

console.log('\n=== 9b. 标题字体＝阿里妈妈东方大楷（子集 + wx.loadFont + 回退）===');
const FONT_REL = 'fonts/jieqi_title.ttf';
const FONT_ABS = path.join(ROOT, FONT_REL);
ok('字体文件在主包根 fonts/（v110：分包路径 wx.loadFont 不可靠）', fs.existsSync(FONT_ABS), FONT_ABS);
const SUB_ROOTS = (JSON.parse(fs.readFileSync(path.join(ROOT, 'game.json'), 'utf8')).subpackages || []).map(function (x) { return String(x.root || '').replace(/\/$/, ''); });
ok('字体不在任何分包目录里（分包路径 loadFont 会静默失败）', SUB_ROOTS.every(function (r) { return r && FONT_REL.indexOf(r + '/') !== 0; }), SUB_ROOTS.join(','));
const fontKB = fs.existsSync(FONT_ABS) ? fs.statSync(FONT_ABS).size / 1024 : 9999;
ok('子集小于 64KB（原字库 5.22MB 放不进包）', fontKB > 2 && fontKB < 64, fontKB.toFixed(1) + 'KB');
ok('core 用 wx.loadFont 加载该路径', /wx\.loadFont\(JIEQI_TITLE_FONT_PATH\)/.test(core) && /JIEQI_TITLE_FONT_PATH = 'fonts\/jieqi_title\.ttf'/.test(core));
ok('状态对象下发 titleFont 给渲染层', /titleFont: jieqiTitleFont/.test(core));
ok('[v206] 图鉴打开时仍会加载字体（挪进 heavy 后台帧，点击不再同步阻塞）', /function jieqiOpen\(isAuto, deferHeavy\) \{[\s\S]{0,2200}function jieqiOpenHeavy\(\)[\s\S]{0,600}ensureJieqiTitleFont\(\);/.test(core));
ok('渲染层用下发字体、32px、不再合成 bold', /ctx\.font = '32px ' \+ titleCss/.test(render) && !/#ffd76a'; ctx\.font = 'bold 30px/.test(render));
ok('family 名带空格必须加引号（v109 真机回黑体的真因）', /var titleCss = titleFont \? \('"' \+ titleFont \+ '"' \) : UI_FONT;/.test(render) || /var titleCss = titleFont \? \('"' \+ titleFont \+ '"'\) : UI_FONT;/.test(render));
ok('字体没加载成功时回退整套 UI_FONT（标题不会消失）', /var titleFont = \(J\.titleFont && String\(J\.titleFont\)\.length\) \? String\(J\.titleFont\) : '';/.test(render));
ok('渲染层量宽度自检（判断字体是否真套上）', /__jieqiTitleFontProbe/.test(render) && /jieqiTitleFontProbeDone/.test(render));

// 抽函数跑三种环境：无 wx / 正常 / 抛异常
const fontFn = extractFn(core, 'ensureJieqiTitleFont');
const fontVars = extractVar(core, /^\s*var (JIEQI_TITLE_FONT_PATH|jieqiTitleFont|jieqiTitleFontTries)\s*=/).join('\n');
ok('抽到 ensureJieqiTitleFont + 3 个字体变量', !!fontFn && fontVars.length > 40, fontVars.replace(/\n/g, ' ').slice(0, 60));
function runFontEnv(wxMock) {
  const c = { console: console, GameGlobal: {} };
  if (wxMock !== undefined) c.wx = wxMock;
  vm.createContext(c);
  vm.runInContext(fontVars + '\n' + fontFn, c);
  return { c: c, v: vm.runInContext('ensureJieqiTitleFont()', c), tries: vm.runInContext('jieqiTitleFontTries', c) };
}
const e1 = runFontEnv(undefined);
ok('没有 wx.loadFont（老基础库）→ 返回空串，不抛错', e1.v === '' && e1.tries === 5, 'v="' + e1.v + '" tries=' + e1.tries);
const e2 = runFontEnv({ loadFont: function (p) { return 'Alimama DongFangDaKai'; } });
ok('loadFont 成功 → 直接用平台返回的 family', e2.v === 'Alimama DongFangDaKai', e2.v);
ok('成功后不再重复尝试', vm.runInContext('ensureJieqiTitleFont(); jieqiTitleFontTries', e2.c) === 1, 'tries=' + e2.tries);
const e3 = runFontEnv({ loadFont: function () { throw new Error('boom'); } });
ok('loadFont 抛异常 → 空串（渲染层回退），并记诊断', e3.v === '' && !!(e3.c.GameGlobal && e3.c.GameGlobal.__jieqiTitleFontDiag), 'v="' + e3.v + '"');
const e4 = runFontEnv({ loadFont: function (p) { return p === FONT_REL ? 'KaiFamily' : null; } });
ok('传给 loadFont 的是包内相对路径', e4.v === 'KaiFamily', e4.v);

console.log('\n=== 10. 光效：只留边缘亮，第二次打开也有左上→右下扫光 ===');
ok('翻牌亮灯不再整块填充（rgba(255,233,168…) 已删）', !/rgba\(255,233,168/.test(render));
ok('亮灯只剩描边 + 外发光', /shadowColor = '#ffe9a8'; ctx\.shadowBlur = 22 \* glowK \+ 6/.test(render));
ok('扫光只描边、不盖画面', /rgba\(255,255,255,' \+ \(0\.95 \* sweepA\)/.test(render));
ok('reveal 之后一律进 sweep（view 与 show 一致）', /jieqiPhase = 'sweep';\s*\n\s*jieqiSweepIndex = 0;/.test(core));
ok('sweep 结束：view→viewGrid / show→focus', /if \(jieqiPhase === 'sweep'\) \{[\s\S]{0,420}jieqiPhase = 'viewGrid';/.test(core) && /jieqiPhase = 'focus'; jieqiPhaseT = 0; jieqiSweepIndex = 24;/.test(core));

console.log('\n=== 11. 长按存相册：隐私闸门 + 原图回退 + 诊断 ===');
// v107：不再用 getPrivacySetting 当闸门（needAuthorization=false 但 save 报 scope not declared 是最常见的坑），
//   改为直接 requirePrivacyAuthorize，且 **fail 后不掐断**，继续走 authorize(scope.writePhotosAlbum)。
ok('保存前调平台隐私授权（requirePrivacyAuthorize）', /wx\.requirePrivacyAuthorize\(\{/.test(core));
ok('隐私授权 fail 后不掐断，继续走保存链', /privacy not agreed: ' \+ \(\(errPriv[\s\S]{0,260}fire\(\);/.test(core));
ok('首次保存显式 wx.authorize 弹「允许保存到相册」', /wx\.authorize\(\{ scope: 'scope\.writePhotosAlbum'/.test(core));
ok('不再有「请退出重试并点同意」这种死胡同文案', !/请退出重试并在弹窗里点「同意」/.test(core));
ok('绝不注册 onNeedPrivacyAuthorization（v88 errno=104 老坑）', !/wx\.onNeedPrivacyAuthorization/.test(core));
ok('日期副本失败自动退回原图再试', /saveNow\(savePath, false\)/.test(core));
ok('相册走不通时有兜底链（发给自己 / 截图），不只弹「知道了」', /function offerSaveFallback\(p, devHint\)/.test(core));
ok('兜底优先用 wx.showShareImageMenu（不依赖相册权限）', /typeof wx\.showShareImageMenu === 'function'/.test(core) && /wx\.showShareImageMenu\(\{ path: p \|\| savePath \}\)/.test(core));
ok('declared（后台没勾相册）也走兜底，不是死胡同', /msg\.indexOf\('declared'\) >= 0\)[\s\S]{0,700}offerSaveFallback\(p, devMode\);/.test(core));
ok('未知失败同样给兜底（不再只 toast 保存失败）', /offerSaveFallback\(p, false\);/.test(core));
ok('拒绝权限且不去设置时也给兜底', /else offerSaveFallback\(p, false\)/.test(core));
ok('保存失败把文件路径透传给提示层', /handleSaveFail\(msg, errno, p\)/.test(core));

// 真跑兜底：两种环境
const fbFn = extractFn(core, 'offerSaveFallback');
ok('抽到 offerSaveFallback', !!fbFn, '');
function runFallback(wxMock) {
  const c = { console: console, savePath: 'wxfile://tmp/20261208.png', wx: wxMock };
  vm.createContext(c);
  vm.runInContext(fbFn, c);
  vm.runInContext('offerSaveFallback("wxfile://tmp/20261208.png", false)', c);
  return c.lastModal;
}
let modalLog = null, shareLog = null;
runFallback({ showModal: function (o) { modalLog = o; }, showShareImageMenu: function (o) { shareLog = o; } });
ok('有 shareImageMenu → 弹窗给「发给自己」按钮', !!modalLog && modalLog.confirmText === '发给自己' && modalLog.showCancel === true, modalLog && modalLog.confirmText);
modalLog.success({ confirm: true });
ok('点「发给自己」→ 调 showShareImageMenu 并带上图片路径', !!shareLog && shareLog.path.indexOf('20261208.png') > 0, shareLog && shareLog.path);

modalLog = null; shareLog = null;
runFallback({ showModal: function (o) { modalLog = o; } });
ok('没有 shareImageMenu → 退成「知道了」+ 提示截图', !!modalLog && modalLog.confirmText === '知道了' && /截图/.test(modalLog.content), modalLog && modalLog.content.slice(0, 30));
ok('弹窗文案里不再出现「更新到最新版本」这种误导（注释里提到不算）', !/content:[^;]*更新到最新版本/.test(core));
ok('隐私 / errno=104 单独提示，不再笼统「保存失败」', /errnoN === 104/.test(core) && /msg\.indexOf\('privacy'\) >= 0/.test(core));
ok('原始 errMsg 落到 GameGlobal.__jieqiSaveDiag', /__jieqiSaveDiag/.test(core));
ok('网格里长按卡片直接存这一张（tapIdx）', /jieqiSaveSelectedPhoto\(tapIdx\)/.test(core));
const gameJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.json'), 'utf8'));
ok('game.json 已声明 scope.writePhotosAlbum', !!(gameJson.permission && gameJson.permission['scope.writePhotosAlbum']));

console.log('\n=== 12. [v204] 放大卡节气名＝离线染色净化贴图，无相邻格脏点；每次开图鉴对齐云端 own 列表 ===');
const BRUSH_SHEET = 'res_ui/ui/jieqi_card_names.png';
const BROWN_SHEET = 'res_ui/ui/jieqi_card_names_brown.png';
ok('原白字贴图仍在（网格卡用）', fs.existsSync(path.join(ROOT, BRUSH_SHEET)), BRUSH_SHEET);
ok('新增离线染色净化贴图（放大卡用）', fs.existsSync(path.join(ROOT, BROWN_SHEET)), BROWN_SHEET);
// [v331] 剪影缓存层例外：皮肤立绘是单张独立图（非多格 sheet），source-in 白填充无相邻格脏点风险；
//   节气多格 sheet 的运行时现染仍然全局禁止（其余区域出现 source-in 依旧 FAIL）。
const _silSeg = render.slice(render.indexOf('function getSkinPortraitLayers'), render.indexOf('function drawSkinDesatPortrait'));
ok('运行时 source-in 现染函数已移除（杜绝整图重绘脏点；v331 单图剪影层例外）', !/function jieqiTintedBrushCanvas\(/.test(render)
  && !/globalCompositeOperation = 'source-in'/.test(render.replace(_silSeg, '')));
ok('core 加载并下发放大卡专用贴图', /jieqiCardNamesBrown = makeOnDemandImageAsset\('res_ui\/ui\/jieqi_card_names_brown\.png'\)/.test(core)
  && /cardNamesBrown: jieqiCardNamesBrown/.test(core)
  && /startImageAsset\(jieqiCardNamesBrown, false\)/.test(core));
ok('放大卡优先画静态 brown 贴图，失败才退回打字', /drawJieqiPhotoBrushName\(ctx, J\.cardNamesBrown \|\| J\.cardNamesSheet,[\s\S]{0,160}if \(!brushDone\) \{/.test(render)
  && /ctx\.fillText\(info\.name, px \+ pad \+ 2, termNameY\)/.test(render));
const brushFn = extractFn(render, 'drawJieqiPhotoBrushName') || '';
ok('源矩形四周内收 2px（相邻格字绝不入镜）', /sx = col \* cellW \+ 2, sy = row \* cellH \+ 2, sw = cellW - 4, sh = cellH - 4/.test(brushFn));
ok('画字前清掉残留 shadowColor（杜绝淡灰影子）', /ctx\.shadowColor = 'transparent'/.test(brushFn));
ok('画笔探针记录净化与真实来源（方便真机核对）', /__jieqiPhotoBrushProbe/.test(render)
  && /res_ui\/ui\/jieqi_card_names_brown\.png/.test(render) && /purified: true/.test(render));

// 逐格像素校验：24 个字形的 alpha bbox 必须留在自己 120×60 格内，且离格边≥8px（不可能蹭到相邻格）。
// 纯 Node 解析 PNG（RGBA8 / 非隔行）：zlib 解压 IDAT 后按 PNG 过滤器还原每扫描行。
function readPngRGBA(file) {
  const buf = fs.readFileSync(path.join(ROOT, file));
  let off = 8, w = 0, h = 0, idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') { w = buf.readUInt32BE(off + 8); h = buf.readUInt32BE(off + 12); }
    if (type === 'IDAT') idat.push(buf.slice(off + 8, off + 8 + len));
    if (type === 'IEND') break;
    off += 12 + len;
  }
  const raw = require('zlib').inflateSync(Buffer.concat(idat));
  const stride = w * 4, out = Buffer.alloc(stride * h);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[p++]; const line = raw.slice(p, p + stride); p += stride;
    const dst = out.slice(y * stride, (y + 1) * stride);
    const up = y ? out.slice((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? dst[x - 4] : 0, b = up[x], c = x >= 4 ? up[x - 4] : 0;
      let v = line[x];
      if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      dst[x] = v & 255;
    }
  }
  return { w, h, data: out };
}
const brownPng = readPngRGBA(BROWN_SHEET);
ok('净化贴图尺寸 720×240（6×4，每格 120×60）', brownPng.w === 720 && brownPng.h === 240, brownPng.w + 'x' + brownPng.h);
let worstMargin = 999, badCells = [];
const ALPHA_MIN = 48; // 与构建脚本一致：alpha<48 归零
for (let i = 0; i < 24; i++) {
  const col = i % 6, row = Math.floor(i / 6), x0 = col * 120, y0 = row * 60;
  let minX = 999, minY = 999, maxX = -1, maxY = -1, fringe = 0;
  for (let yy = 0; yy < 60; yy++) for (let xx = 0; xx < 120; xx++) {
    const a = brownPng.data[(y0 + yy) * brownPng.w * 4 + (x0 + xx) * 4 + 3];
    if (a > 0 && a < 16) fringe++;
    if (a >= ALPHA_MIN) { if (xx < minX) minX = xx; if (yy < minY) minY = yy; if (xx > maxX) maxX = xx; if (yy > maxY) maxY = yy; }
  }
  if (maxX < 0) { badCells.push((i + 1) + ':empty'); continue; }
  const margin = Math.min(minX, minY, 119 - maxX, 59 - maxY);
  worstMargin = Math.min(worstMargin, margin);
  if (margin < 8 || fringe > 200) badCells.push((i + 1) + ':margin' + margin + '/fringe' + fringe);
}
ok('24 格字形全部在自己格内且离边≥8px（无相邻格脏字）', badCells.length === 0, badCells.join(',') || 'worstMargin=' + worstMargin);
ok('旧版「只打字不再叠贴图」的实现已移除', !/白边左下节气名：\*\*直接打字\*\*/.test(render));
ok('core 新增只读云端对账（[v219] 统一走单飞快照层）', /function jieqiRefreshOwnedFromCloud\(cb\)/.test(core)
  && /jieqiSnapRefresh\(function \(snap\)/.test(extractFn(core, 'jieqiRefreshOwnedFromCloud'))
  && /data: \{ action: 'get' \}/.test(extractFn(core, 'jieqiGetOnce'))
  && /jieqiMergeOwned\(p\.jieqiOwned\)/.test(extractFn(core, 'jieqiSnapRefresh')));
ok('jieqiOpen 每次打开都触发云端对账', /jieqiFlushCollectPending\(\);\s*\n\s*jieqiRefreshOwnedFromCloud\(\);/.test(core));
ok('对账结果写进 GameGlobal.__jieqiCloudSyncDiag', /__jieqiCloudSyncDiag/.test(core) && /diag\.owned/.test(core));

console.log('\n=== 结果：' + pass + '/' + (pass + fail) + ' ===');
if (fail) { console.log('存在失败项'); process.exit(1); }

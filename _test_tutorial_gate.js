// 教学关卡弹窗抑制 + 3 天未登入复习 回归（直接跑 runtime/core_runtime.js 里的真实源码片段）
// 用法：node _test_tutorial_gate.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'runtime/core_runtime.js'), 'utf8');

function braceEnd(s, openIdx) {
  let d = 0;
  for (let i = openIdx; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}') { d--; if (d === 0) return i; }
  }
  throw new Error('brace not closed');
}
function sliceFrom(mark, endMark) {
  const s = src.indexOf(mark);
  if (s < 0) throw new Error('找不到：' + mark);
  const e = src.indexOf(endMark, s);
  if (e < 0) throw new Error('找不到结束：' + endMark);
  return src.slice(s, braceEnd(src, src.indexOf('{', e)) + 1);
}
const hasSrc = sliceFrom('function hasPlayedTutorialStages()', 'function hasPlayedTutorialStages()');
const markSrc = sliceFrom('function markTutorialPlayed()', 'function markTutorialPlayed()');
// 复习段：从常量声明切到 endTutorialRecap 结束（含三个函数）
const recapStart = src.indexOf('var TUTORIAL_RECAP_IDLE_DAYS');
if (recapStart < 0) throw new Error('找不到复习常量');
const recapSrc = src.slice(recapStart, braceEnd(src, src.indexOf('{', src.indexOf('function endTutorialRecap'))) + 1);
const contSrc = sliceFrom('function continueMenuPlayAfterStatus()', 'function continueMenuPlayAfterStatus()');
const skipSrc = sliceFrom('function skipTutorialSequence()', 'function skipTutorialSequence()');
console.log('[ok] 提取源码：', [hasSrc, markSrc, recapSrc, contSrc, skipSrc].map(s => s.split('\n').length).join(' / '), '行');
checkSourceGuard();
function checkSourceGuard() {
  if (!/TUTORIAL_RECAP_IDLE_DAYS\s*=\s*3/.test(recapSrc)) throw new Error('复习天数常量不是 3');
}

function makeEnv(progress, today) {
  const calls = { openStageSelect: 0, loadStage: [], startRun: 0, toast: [] };
  const factory = new Function('sandbox', `
    var progress = sandbox.progress;
    var scene = 'menu', stageSelectOpen = true, menuPromptSeenThisSession = false, menuIntroOpen = false;
    var scenePackageReady = true, MAIN_STAGE_START = 3, MIN_UNLOCKED_STAGE = 3;
    function saveProgress() { sandbox.saved = true; }
    function openStageSelect() { sandbox.calls.openStageSelect++; }
    function loadStage(i) { sandbox.calls.loadStage.push(i); }
    function startRun(v) { sandbox.calls.startRun++; }
    function showToastMessage(t) { sandbox.calls.toast.push(t); }
    function whenScenePackageReady(cb) { cb(); }
    function clampStageIndex(v) { return Math.max(0, Math.min(9, Math.round(Number(v) || 0))); }
    function setScene(s) { scene = s; }
    function firstSequenceClearedCount() { return 0; }
    function localDayKey() { return sandbox.today; }
    function dayKeyDiffDays(a, b) {
      var da = Date.parse(String(a || '') + 'T00:00:00');
      var db = Date.parse(String(b || '') + 'T00:00:00');
      if (isNaN(da) || isNaN(db)) return 999;
      return Math.round((db - da) / 86400000);
    }
    ${hasSrc}
    ${markSrc}
    ${recapSrc}
    ${contSrc}
    ${skipSrc}
    return {
      hasPlayed: hasPlayedTutorialStages,
      markPlayed: markTutorialPlayed,
      noteDailyActive: noteDailyActive,
      recapDue: tutorialRecapDue,
      endRecap: endTutorialRecap,
      continuePlay: continueMenuPlayAfterStatus,
      skipTutorial: skipTutorialSequence,
      menuIntroOpen: function () { return menuIntroOpen; },
      stageSelectOpen: function () { return stageSelectOpen; },
      recapActive: function () { return tutorialRecapActive; },
      idleDays: function () { return tutorialIdleDays; }
    };
  `);
  const sb = { progress, calls, saved: false, today: today || '2026-10-31' };
  return { api: factory(sb), calls, sandbox: sb };
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}

console.log('\nT1 hasPlayedTutorialStages 判定');
check('教学已完成（tutorialSeen）→ 玩过', makeEnv({ tutorialSeen: true }).api.hasPlayed() === true);
check('打过教学关（tutorialPlayed）→ 玩过', makeEnv({ tutorialSeen: false, tutorialPlayed: true }).api.hasPlayed() === true);
check('从没玩过 → 没玩过', makeEnv({ tutorialSeen: false }).api.hasPlayed() === false);
check('老存档无字段 → 没玩过', makeEnv({}).api.hasPlayed() === false);

console.log('\nT2 markTutorialPlayed 落盘一次');
{
  const env = makeEnv({ tutorialSeen: false });
  env.api.markPlayed();
  check('标记 tutorialPlayed', env.sandbox.progress.tutorialPlayed === true);
  check('触发 saveProgress', env.sandbox.saved === true);
}

console.log('\nT3 点 PLAY（每日弹窗结束后）的分流 —— 未久未登入');
{
  const env = makeEnv({ tutorialSeen: true, tutorialPlayed: true, currentStage: 5, lastActiveDay: '2026-10-30' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  check('昨天登入（gap=1）：不弹教学大图', env.api.menuIntroOpen() === false);
  check('昨天登入：直接进选关', env.calls.openStageSelect === 1);
  check('昨天登入：不自动开局', env.calls.startRun === 0);
}
{
  const env = makeEnv({ tutorialSeen: false, tutorialPlayed: true, currentStage: 1 });
  env.api.continuePlay();
  check('教学中途退出：不弹大图', env.api.menuIntroOpen() === false);
  check('教学中途退出：从当前教学关继续', env.calls.loadStage[0] === 1 && env.calls.startRun === 1, env.calls);
  check('教学中途退出：给出提示', env.calls.toast.length === 1, env.calls.toast);
}
{
  const env = makeEnv({ tutorialSeen: false, currentStage: 0 });
  env.api.continuePlay();
  check('新玩家：仍弹教学大图', env.api.menuIntroOpen() === true);
  check('新玩家：不自动进选关', env.calls.openStageSelect === 0);
}

console.log('\nT4 3 天（含）未登入 → 重弹教学大图');
{
  const env = makeEnv({ tutorialSeen: true, tutorialPlayed: true, currentStage: 6, lastActiveDay: '2026-10-28', unlockedStage: 6 }, '2026-10-31');
  const gap = env.api.noteDailyActive();
  check('gap 计算为 3 天', gap === 3, gap);
  check('上次登入日刷新为今天', env.sandbox.progress.lastActiveDay === '2026-10-31', env.sandbox.progress.lastActiveDay);
  env.api.continuePlay();
  check('间隔 3 天 → 弹教学大图', env.api.menuIntroOpen() === true);
  check('弹图时记为复习模式', env.api.recapActive() === true);
  check('记录复习日（当天只弹一次）', env.sandbox.progress.tutorialRecapDay === '2026-10-31', env.sandbox.progress.tutorialRecapDay);
  check('保留原正式关进度快照', env.sandbox.progress.currentStage === 6, env.sandbox.progress.currentStage);
  check('弹图时不进选关', env.calls.openStageSelect === 0);
}
{
  const env = makeEnv({ tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-10-20' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  check('间隔 11 天 → 也弹图', env.api.menuIntroOpen() === true);
}
{
  const env = makeEnv({ tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-10-29' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  check('间隔 2 天 → 不弹图（未满 3 天）', env.api.menuIntroOpen() === false);
}
{
  const env = makeEnv({ tutorialSeen: false, currentStage: 0, lastActiveDay: '2026-10-01' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  check('从没玩过：走新手引导（不标复习）', env.api.menuIntroOpen() === true && env.api.recapActive() === false);
}
{
  const env = makeEnv({ tutorialSeen: true, currentStage: 6 }, '2026-10-31');
  const gap = env.api.noteDailyActive();
  env.api.continuePlay();
  check('老存档无 lastActiveDay：gap=0 不打扰', gap === 0 && env.api.menuIntroOpen() === false, gap);
  check('老存档：写入今天作为基准', env.sandbox.progress.lastActiveDay === '2026-10-31');
}

console.log('\nT5 复习当天不重复弹');
{
  const env = makeEnv({ tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-10-28', tutorialRecapDay: '2026-10-31' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  check('同日已弹过 → 不再弹', env.api.menuIntroOpen() === false);
  check('同日已弹过 → 正常进选关', env.calls.openStageSelect === 1);
}

console.log('\nT6 复习结束后正式关进度不被覆盖');
{
  const env = makeEnv({ tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-10-28' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  // 复习中玩家进了教学第 1 关：currentStage 被教学关改写为 1
  env.sandbox.progress.currentStage = 1;
  const restored = env.api.endRecap(6);
  check('endRecap 还原到第 6 关', restored === 6, restored);
  check('currentStage 写回 6', env.sandbox.progress.currentStage === 6);
  check('复习标志清除', env.api.recapActive() === false);
}
{
  const env = makeEnv({ tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-10-28' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  // 复习中途点「跳过教学」
  env.sandbox.progress.currentStage = 0;
  env.api.skipTutorial();
  check('复习中跳过：进度还原为 6', env.sandbox.progress.currentStage === 6, env.sandbox.progress.currentStage);
  check('复习中跳过：不把 tutorialSeen 之外的东西改坏', env.sandbox.progress.tutorialSeen === true);
  check('复习中跳过：回到选关', env.calls.openStageSelect >= 1);
}
{
  const env = makeEnv({ tutorialSeen: true, currentStage: 4, lastActiveDay: '2026-10-28' }, '2026-11-02');
  env.api.noteDailyActive();
  env.api.continuePlay();
  // 复习中途退出后第二天再点 PLAY：currentStage 仍是教学索引 → 兜底还原
  env.sandbox.progress.currentStage = 2;
  env.sandbox.today = '2026-11-03';
  env.api.noteDailyActive();
  env.api.continuePlay();
  check('中途退出后次日：currentStage 兜底还原为 4', env.sandbox.progress.currentStage === 4, env.sandbox.progress.currentStage);
  check('中途退出后次日：正常进选关', env.calls.openStageSelect === 1, env.calls.openStageSelect);
}
{
  const env = makeEnv({ tutorialSeen: false, currentStage: 1 });
  env.sandbox.progress.currentStage = 0;
  env.api.skipTutorial();
  check('新玩家跳过教学：仍进正式关（原行为不变）', env.sandbox.progress.currentStage === 3, env.sandbox.progress.currentStage);
}

console.log('\nT7 其它边界');
{
  // 连续每天登入：gap 恒为 1，永不弹
  const prog = { tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-10-28' };
  const days = ['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'];
  let popped = 0, gaps = [];
  days.forEach(d => {
    const env = makeEnv(prog, d);
    gaps.push(env.api.noteDailyActive());
    env.api.continuePlay();
    if (env.api.menuIntroOpen()) popped++;
    prog.lastActiveDay = env.sandbox.progress.lastActiveDay;
    prog.tutorialRecapDay = env.sandbox.progress.tutorialRecapDay;
  });
  check('连续每天登入：gap 全为 1', gaps.join(',') === '1,1,1,1', gaps);
  check('连续每天登入：一次都不弹', popped === 0, popped);
}
{
  // 复习弹图后关闭，同一会话再点 PLAY 不应重复弹
  const env = makeEnv({ tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-10-28' }, '2026-10-31');
  env.api.noteDailyActive();
  env.api.continuePlay();
  const first = env.api.menuIntroOpen();
  env.api.continuePlay(); // 相当于关闭后再点 PLAY
  check('同日重复点 PLAY：只弹一次', first === true && env.api.menuIntroOpen() === false && env.calls.openStageSelect === 1, env.calls);
}
{
  // 系统时间回拨（今日早于上次登入）：不弹
  const env = makeEnv({ tutorialSeen: true, currentStage: 6, lastActiveDay: '2026-11-05' }, '2026-10-31');
  const gap = env.api.noteDailyActive();
  env.api.continuePlay();
  check('时间回拨：gap 归零不弹', gap === 0 && env.api.menuIntroOpen() === false, gap);
}

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

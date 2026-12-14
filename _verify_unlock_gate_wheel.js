/* [v155] 过关解锁轮盘验收：点选循环回绕、确认锁定目标、旧关跳关不再回当前关。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

console.log('=== 1. v155 静态指纹 ===');
ok('角标 v230', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));
ok('点选结算按轮盘长度回绕', core.indexOf('unlockGateState.wheelTarget = wrapUnlockGateWheelIndex(projected, options.length);') >= 0);
ok('确认时锁定并捕获目标', core.indexOf('function lockUnlockGateWheelSelection()') >= 0 &&
  /var lockedIndex = lockUnlockGateWheelSelection\(\);[\s\S]{0,220}continueToSelectedStageFromGate\(lockedStage\)/.test(core));
ok('跳关函数接收显式目标', core.indexOf('function continueToSelectedStageFromGate(explicitTarget)') >= 0);
ok('兜底不再回到当前关', core.indexOf('if (!permitted) target = lowestSelectableStageIndex();') >= 0 &&
  core.indexOf('Math.min(stageIndex, Math.max(MIN_UNLOCKED_STAGE') < 0);
ok('清残留传送门目标', core.indexOf('progress.pendingPortalStage = -1;') >= 0 &&
  /pendingPortalStage[\s\S]{0,180}clampStageIndex\(progress\.pendingPortalStage\) !== target/.test(core));

console.log('\n=== 2. 抽真实函数仿真 ===');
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
const names = [
  'wrapUnlockGateWheelIndex', 'syncUnlockGateWheelSelection',
  'stopUnlockGateWheelAutoSelection', 'lockUnlockGateWheelSelection',
  'beginUnlockGateWheel', 'endUnlockGateWheel',
  'continueToSelectedStageFromGate'
];
const sources = names.map(function (n) { return extractFn(core, n); });
ok('抽到 7 个真实函数', sources.every(Boolean));

function makeCtx() {
  const state = {
    wheelOptions: [], wheelPosition: 0, wheelTarget: 0, wheelSelectedStage: 3,
    wheelAutoSpin: false, wheelManualSelection: false, wheelDragging: false,
    wheelMoved: false, wheelVelocity: 0, wheelTapOffset: 0,
    active: true, confetti: [], unlocked: false
  };
  const ctx = {
    unlockGateState: state,
    uiHotspots: { unlockGateWheel: { y: 558 } },
    clamp: function (v, lo, hi) { return Math.max(lo, Math.min(hi, Number(v) || 0)); },
    clampStageIndex: function (v) { return Math.max(0, Math.min(14, Math.round(Number(v) || 0))); },
    nowMs: function () { return 1000; },
    triggerHaptic: function () {},
    MAIN_STAGE_START: 3, MIN_UNLOCKED_STAGE: 6, stageIndex: 7,
    progress: { unlockedStage: 7, pendingPortalStage: 7, currentStage: 7 },
    lowestSelectableStageIndex: function () { return 3; },
    loadStage: function (i) { ctx.calls.push(['loadStage', i]); },
    startRun: function (r) { ctx.calls.push(['startRun', r]); },
    calls: []
  };
  vm.createContext(ctx);
  vm.runInContext(sources.join('\n'), ctx);
  ctx.state = state;
  return ctx;
}
function options() {
  return [
    { stageIndex: 3, title: '森林' },
    { stageIndex: 4, title: '农村' },
    { stageIndex: 5, title: '上海' },
    { stageIndex: 6, title: '杭州' },
    { stageIndex: 7, title: '广州' }
  ];
}

console.log('\n--- 场景A：广州关轮盘点「上海」 ---');
const c = makeCtx();
c.state.wheelOptions = options();
c.state.wheelAutoSpin = true;
c.state.wheelPosition = 4.62;      // 自动滚动停在广州附近
c.state.wheelTarget = 4.62;
c.state.wheelSelectedStage = 7;
// 上海是 option[2]，相对当前 position 的循环偏移 = +2.38 格（在中心下方可见）
const shanghaiY = 558 + (((2 - 4.62) % 5 + 5) % 5) * 55;
c.beginUnlockGateWheel(shanghaiY);
ok('点下上海时冻结轮盘', c.state.wheelDragging === true && c.state.wheelAutoSpin === false);
c.endUnlockGateWheel();
ok('松手后目标回绕到 option[2]（上海）', c.state.wheelTarget === 2, 'target=' + c.state.wheelTarget);
ok('选中关卡 = 上海（stageIndex 5）', c.state.wheelSelectedStage === 5, 'selected=' + c.state.wheelSelectedStage);
c.lockUnlockGateWheelSelection();
c.continueToSelectedStageFromGate(5);
ok('确认后加载上海', c.calls.some(function (x) { return x[0] === 'loadStage' && x[1] === 5; }), JSON.stringify(c.calls));
ok('确认后不重开广州', !c.calls.some(function (x) { return x[0] === 'loadStage' && x[1] === 7; }));
ok('残留广州传送门被清掉', c.progress.pendingPortalStage === -1);
ok('不重置本轮分数（startRun false）', c.calls.some(function (x) { return x[0] === 'startRun' && x[1] === false; }));

console.log('\n--- 场景B：非法目标兜底 ---');
const c2 = makeCtx();
c2.state.wheelOptions = options();
c2.continueToSelectedStageFromGate(99);
ok('非法目标回落到首个可选关，而不是当前广州',
  c2.calls.some(function (x) { return x[0] === 'loadStage' && x[1] === 3; }) &&
  !c2.calls.some(function (x) { return x[0] === 'loadStage' && x[1] === 7; }), JSON.stringify(c2.calls));

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

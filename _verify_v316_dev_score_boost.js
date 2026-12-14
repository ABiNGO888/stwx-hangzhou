/* [v316] 开发者工具「分数加一笔」测试开关
 *
 * 需求：本机累计分 14317，要加 40000 做测试（高分榜单 / 关卡解锁门槛）。
 * 设计：与 v248 归零开关同一套形态 —— storage 值 != token 时加一次并写 token，之后重启不再加。
 *   仅 isDevtools 生效；只动本机 progress + score_hwm；不写云端（score 走 _.max，真机自然顶上去）。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? '  → ' + extra : '')); }
}

console.log('== A. 源码断言 ==');
ok('A1 令牌/金额常量已定义', /var DEV_SCORE_BOOST_KEY = 'super_tongue_axi_dev_score_boost';/.test(core) &&
  /var DEV_SCORE_BOOST_TOKEN = 'v316';/.test(core) && /var DEV_SCORE_BOOST_AMOUNT = 40000;/.test(core));
ok('A2 只在 isDevtools 生效', /if \(isDevtools && devBoostAmount !== 0 && wx\.getStorageSync\(DEV_SCORE_BOOST_KEY\) !== DEV_SCORE_BOOST_TOKEN\)/.test(core));
ok('A3 幂等：token 写入后才不再触发', /wx\.setStorageSync\(DEV_SCORE_BOOST_KEY, DEV_SCORE_BOOST_TOKEN\)/.test(core));
ok('A4 同步水位线（否则下次启动被 raiseScoreToHighWater 拉回）', /try \{ saveScoreHighWater\(out\.totalScore, out\.bestScore\); \} catch \(eBoostHwm\) \{\}/.test(core));
ok('A5 解锁抬升复用官方门槛函数', /var boostedUnlockStage = highestStageAllowedByScore\(roundUnlockScoreFor\(out\), out\.round\);/.test(core));
ok('A6 抬解锁时同步已庆祝水位（防连弹庆祝）', /out\.lastCelebratedUnlockStage = boostedUnlockStage;/.test(core));
ok('A7 只改 totalScore，不动 bestScore', /out\.totalScore = Math\.max\(0, Math\.round\(Number\(out\.totalScore\) \|\| 0\)\) \+ devBoostAmount;/.test(core) &&
  !/out\.bestScore = Math\.max\(0, Math\.round\(Number\(out\.bestScore\) \|\| 0\)\) \+ devBoostAmount;/.test(core));
ok('A8 归零开关仍独立存在（v248/v308）', /var DEV_SCORE_RESET_TOKEN = 'v\d+';/.test(core));

console.log('\n== B. 实跑加分块（切片执行）==');
const bStart = core.indexOf('var devBoostAmount = Math.round(');
const bEndMark = '} catch (eDevScoreBoost) {}';
const bEnd = core.indexOf(bEndMark, bStart);
ok('B0 切片定位成功', bStart > 0 && bEnd > bStart, 'start=' + bStart + ' end=' + bEnd);
// 切片必须从外层 try { 开始，否则 catch 落单
const commentStart = core.indexOf('开发者工具「分数加一笔」：放在 unlock 判定之后');
const tryStart = core.indexOf('try {', commentStart);
const block = core.slice(core.lastIndexOf('\n', tryStart) + 1, bEnd + bEndMark.length);
ok('B0b 切片含 isDevtools 门禁', block.indexOf('isDevtools') > 0 && block.indexOf('DEV_SCORE_BOOST_TOKEN') > 0);

// 与源码一致的真实门槛表（unlockScoreTable + 外推公式）
const MAIN_STAGE_START = 3;
const ALWAYS_UNLOCKED = 3;
const TABLE = { 4: 5000, 5: 8000, 6: 12000, 7: 17000, 8: 23000, 9: 30000, 10: 38000 };
function unlockNeed(formalNo) {
  if (formalNo <= ALWAYS_UNLOCKED) return 0;
  if (typeof TABLE[formalNo] === 'number') return TABLE[formalNo];
  const k = Math.max(0, formalNo - (ALWAYS_UNLOCKED + 1));
  return Math.round(5000 + 2500 * k + 500 * k * k);
}
function highestAllowed(score) {
  let highest = MAIN_STAGE_START + ALWAYS_UNLOCKED - 1; // MIN_UNLOCKED_STAGE
  for (let no = ALWAYS_UNLOCKED + 1; no <= 12; no++) {
    const need = unlockNeed(no);
    if (need <= 0) { highest = MAIN_STAGE_START + no - 1; continue; }
    if (score >= need) { highest = MAIN_STAGE_START + no - 1; continue; }
    break;
  }
  return highest;
}

function makeEnv(opts) {
  const store = Object.assign({}, opts.store || {});
  const env = {
    isDevtools: opts.isDevtools !== false,
    DEV_SCORE_BOOST_KEY: 'super_tongue_axi_dev_score_boost',
    DEV_SCORE_BOOST_TOKEN: opts.token || 'v316',
    DEV_SCORE_BOOST_AMOUNT: opts.amount === undefined ? 40000 : opts.amount,
    out: opts.out || { totalScore: 14317, bestScore: 425, unlockedStage: MAIN_STAGE_START, lastCelebratedUnlockStage: MAIN_STAGE_START, round: 1, roundUnlockBaseScore: 0 },
    needsProgressResave: false,
    hwmWritten: null,
    store: store,
    wx: {
      getStorageSync(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : ''; },
      setStorageSync(k, v) { store[k] = v; }
    },
    saveScoreHighWater(total, best) { env.hwmWritten = { total, best }; return { totalScore: total, bestScore: best }; },
    roundUnlockScoreFor(src) { return Math.max(0, Math.round(Number(src.totalScore) || 0) - Math.round(Number(src.roundUnlockBaseScore) || 0)); },
    highestStageAllowedByScore(score, roundNo) { return roundNo >= 2 ? MAIN_STAGE_START + 11 : highestAllowed(score); },
    console: { log() {} },
    Math, Number, String, Object, Array
  };
  return env;
}

function runBoost(env) {
  const fn = new Function('S', 'with(S){' + block + '}');
  fn(env);
  return env;
}

// B1 首次：14317 → 54317
{
  const env = runBoost(makeEnv({}));
  ok('B1 首次 +40000', env.out.totalScore === 54317, 'totalScore=' + env.out.totalScore);
  ok('B2 落盘标记已写', env.store['super_tongue_axi_dev_score_boost'] === 'v316');
  ok('B3 触发回写进度', env.needsProgressResave === true);
  ok('B4 水位线同步到 54317', env.hwmWritten && env.hwmWritten.total === 54317, JSON.stringify(env.hwmWritten));
  ok('B5 bestScore 未被动过', env.out.bestScore === 425, 'bestScore=' + env.out.bestScore);
  ok('B6 解锁抬到第11关（index=13）', env.out.unlockedStage === MAIN_STAGE_START + 11 - 1, 'unlockedStage=' + env.out.unlockedStage);
  ok('B7 已庆祝水位同步（防连弹）', env.out.lastCelebratedUnlockStage === env.out.unlockedStage);
}

// B8 同一 token 再跑：不再加（幂等）
{
  const env = makeEnv({ store: { 'super_tongue_axi_dev_score_boost': 'v316' } });
  runBoost(env);
  ok('B8 同 token 不重复加', env.out.totalScore === 14317, 'totalScore=' + env.out.totalScore);
  ok('B9 幂等时不触发回写', env.needsProgressResave === false);
}

// B10 真机（isDevtools=false）：绝不触发
{
  const env = runBoost(makeEnv({ isDevtools: false }));
  ok('B10 真机不加分', env.out.totalScore === 14317, 'totalScore=' + env.out.totalScore);
  ok('B11 真机不写标记', !env.store['super_tongue_axi_dev_score_boost']);
}

// B12 换 token 后可再加一次
{
  const env = runBoost(makeEnv({ store: { 'super_tongue_axi_dev_score_boost': 'v316' }, token: 'v317' }));
  ok('B12 换 token 后再加一次', env.out.totalScore === 54317, 'totalScore=' + env.out.totalScore);
  ok('B13 标记更新到新 token', env.store['super_tongue_axi_dev_score_boost'] === 'v317');
}

// B14 金额为 0 时不动作
{
  const env = runBoost(makeEnv({ amount: 0 }));
  ok('B14 金额 0 不加分', env.out.totalScore === 14317);
  ok('B15 金额 0 不写标记', !env.store['super_tongue_axi_dev_score_boost']);
}

// B16 已有更高水位（云端补回过）时，在更高分基础上再加
{
  const env = runBoost(makeEnv({ out: { totalScore: 60000, bestScore: 800, unlockedStage: MAIN_STAGE_START + 11, lastCelebratedUnlockStage: MAIN_STAGE_START + 11, round: 1, roundUnlockBaseScore: 0 } }));
  ok('B16 在现有分基础上叠加', env.out.totalScore === 100000, 'totalScore=' + env.out.totalScore);
  ok('B17 已满解锁不会回退', env.out.unlockedStage >= MAIN_STAGE_START + 11, 'unlockedStage=' + env.out.unlockedStage);
}

console.log('\n== C. 门槛换算（真实表 + 外推公式）==');
const after = 14317 + 40000;
ok('C1 14317+40000=54317 解锁到第11关', highestAllowed(after) === MAIN_STAGE_START + 11 - 1,
  'highest=' + highestAllowed(after) + ' (formalNo=' + (highestAllowed(after) - MAIN_STAGE_START + 1) + ')');
console.log('     门槛表: ' + [4,5,6,7,8,9,10,11,12].map((n) => '第' + n + '关=' + unlockNeed(n)).join('  '));
console.log('     第12关门槛 ' + unlockNeed(12) + '，当前 ' + after + ' → 差 ' + Math.max(0, unlockNeed(12) - after) + ' 分');

console.log('\n==== ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail === 0 ? 0 : 1);

/* [v256] 轮次循环验收：
   1) 地图长度倍率 2.5 倍封顶（第1轮1.0/第2轮1.5/第3轮2.0/第4轮起2.5）；
   2) 取消轮次分数折扣（roundScoreMultiplierFor 恒 1，applyRoundScoreBonus 恒等）；
   3) 食物/黄金番薯分免折（alreadyRoundAdjusted=true 不进 applyRoundScoreBonus）；
   4) 第2轮起全开、累计总分永不清零、轮次回环城市名从关卡包读取。 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8'); // [v317] 换轮倍率已移到白幕

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function body(name, span) { const i = core.indexOf('function ' + name + '('); return i >= 0 ? core.slice(i, i + (span || 700)) : ''; }

console.log('=== 1. 地图长度 3 倍封顶（v318 重设）===');
const bLen = body('roundLengthMultiplierFor', 500);
ok('长度倍率 Math.min(3, 1+(R-1)*0.5) 封顶',
  /Math\.min\(3, 1 \+ \(roundNo - 1\) \* 0\.5\)/.test(bLen));
function len(r) { return Math.min(3, 1 + (r - 1) * 0.5); }
ok('第1~5轮 = 1.0/1.5/2.0/2.5/3.0',
  [1,2,3,4,5].map(len).join('/') === '1/1.5/2/2.5/3', [1,2,3,4,5].map(len).join('/'));
ok('无上限旧式 1+(R-1)*0.5 已移除（第10轮不再 5.5）',
  !/return 1 \+ \(roundNo - 1\) \* 0\.5;/.test(bLen) && len(10) === 3);

console.log('=== 2. 取消轮次分数折扣 ===');
const bScore = body('roundScoreMultiplierFor', 700);
ok('roundScoreMultiplierFor 恒返回 1（无折扣递减）',
  /return 1;/.test(bScore) && !/Math\.max\(0\.70/.test(bScore) && !/\* 0\.05/.test(bScore));
const bBonus = body('applyRoundScoreBonus', 300);
ok('applyRoundScoreBonus 仍调用 currentRoundScoreMultiplier（恒1→恒等）',
  /base \* currentRoundScoreMultiplier\(\)/.test(bBonus));

console.log('=== 3. 食物/黄金番薯分免折 ===');
const bAward = body('awardScore', 400);
ok('awardScore 仅 !alreadyRoundAdjusted 时才打折',
  /if \(!alreadyRoundAdjusted\) points = applyRoundScoreBonus\(points\);/.test(bAward));
ok('黄金番薯 awardScore 传 true 免折',
  /awardScore\(base, '黄金蕃薯', food\.x, food\.y - 12, true\)/.test(core));
ok('普通食物 awardScore 传 true 免折',
  /awardScore\(base, foodName, food\.x, food\.y - 10, true\)/.test(core));
ok('累计总分用 += points 且不再按轮次缩放',
  /progress\.totalScore = Math\.max\(0, Math\.round\(Number\(progress\.totalScore\) \|\| 0\)\) \+ points;/.test(core));

console.log('=== 4. 轮次口径与回环 ===');
const bHigh = body('highestStageAllowedByScore', 1400);
ok('第2轮起全开', /if \(roundNo >= 2\) return clampStageIndex\(STAGES\.length - 1\);/.test(bHigh));
const bReset = body('resetRoundUnlockProgress', 1000);
ok('第2轮起基准归零且全关解锁（不重复解锁）',
  /if \(roundNo >= 2\) \{[\s\S]{0,200}source\.unlockedStage = clampStageIndex\(STAGES\.length - 1\);/.test(bReset));
const bRound = body('launchRoundCompletionPortalTransition', 400);
ok('轮次完成目标=MAIN_STAGE_START（首关实体），城市名从实体读',
  /var target = MAIN_STAGE_START;/.test(bRound) && /stageDisplayInfo\(target\)/.test(bRound));
ok('轮次重置函数不清零 totalScore（仅编辑器调试入口才清零）',
  /source\.roundUnlockBaseScore = clamp\(/.test(bReset) && !/totalScore\s*=\s*0/.test(bReset));

console.log('=== 5. 轮次过场提示 ===');
// [v317] 倍率说明从 toast 移到换轮白幕（toast 只保留「第N轮开始」），判定同步迁移到渲染层
ok('换轮白幕显示关卡长度倍率（封顶后自动显示2.5）',
  /'关卡长度 ×' \+ lenRate\.toFixed\(1\)/.test(render));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

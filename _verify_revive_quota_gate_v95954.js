/**
 * V5.9.54 额度门禁验证：
 *   修复「三格番薯额度扣满后，游戏内 10 秒救援窗口仍开放」的 bug。
 *   核心：requestGoldenSkill 在额度满(>=3)时 return false → 真实死亡 → 复活弹窗（必须看广告）。
 *   约束：看广告复活后的弹射路径（enterRewardReviveStage/showGoldenSkillMenu）不受门禁影响。
 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name); }
}
function section(t) { console.log('\n--- ' + t + ' ---'); }

// 抽取 requestGoldenSkill 函数体
const m = core.match(/function requestGoldenSkill\(trigger, cause, anchorIndex\)\s*\{[\s\S]*?\n    \}/);
const fn = m ? m[0] : '';

section('A. 版本号');
ok('game.js 头注释 V5.9.54', game.indexOf('V5.9.54') >= 0);
ok('core_runtime 门禁注释 V5.9.54', /\[V5\.9\.54\]/.test(core));

section('B. 额度门禁存在且位置正确');
ok('函数体抽取成功', fn.length > 0);
ok('读取 revivePotatoUsed', /Number\(runStats && runStats\.revivePotatoUsed\)/.test(fn));
ok('额度满判定 >= REVIVE_QUOTA_PER_LIFE', /quotaUsedNow >= REVIVE_QUOTA_PER_LIFE/.test(fn));
ok('额度满 return false', /if \(quotaUsedNow >= REVIVE_QUOTA_PER_LIFE\) return false;/.test(fn));
const gateIdx = fn.indexOf('quotaUsedNow >= REVIVE_QUOTA_PER_LIFE');
const skillIdx = fn.indexOf('skillCharges() > 0');
ok('门禁在库存检查【之前】（先查额度）', gateIdx >= 0 && skillIdx >= 0 && gateIdx < skillIdx);
ok('教学关仍最先排除', /if \(isTutorialStage\(\)\) return false;/.test(fn) && fn.indexOf('isTutorialStage') < gateIdx);

section('C. 死亡链路 return false → queueDeath');
ok('requestDeathOrSkill 用 !requestGoldenSkill → queueDeath', /if \(!requestGoldenSkill\('death', cause \|\| 'fall', null\)\) queueDeath\(cause, true\);/.test(core));

section('D. 复活路径不受门禁影响（关键：否则复活卡死）');
ok('enterRewardReviveStage 直接调 showGoldenSkillMenu（不经 requestGoldenSkill）',
  /function enterRewardReviveStage[\s\S]*?showGoldenSkillMenu\('death', cause, null\)/.test(core));
ok('长/短广告复活走 enterRewardReviveStage', /grantShortAdPotatoRevive[\s\S]*?enterRewardReviveStage/.test(core) && /grantLongAdPotatoRevive[\s\S]*?enterRewardReviveStage/.test(core));
ok('applyGoldenSkill 扣格逻辑仍在（复活弹射照常扣，HUD 封顶）',
  /runStats\.revivePotatoUsed = Math\.max\(0, Number\(runStats && runStats\.revivePotatoUsed\) \|\| 0\) \+ 1/.test(core));

// ===== 真值表模拟：requestGoldenSkill 门禁判定 =====
section('E. 门禁真值表（模拟 requestGoldenSkill 首段）');
const Q = 3;
function gate(used, isTutorial) {
  if (isTutorial) return 'tutorial-skip'; // 教学关不走本函数
  return used >= Q ? 'BLOCKED→死亡看广告' : 'OPEN→弹10秒救援窗口';
}
const cases = [
  { used: 0, tut: false, want: 'OPEN→弹10秒救援窗口', desc: '0格用 未用尽→开救援' },
  { used: 1, tut: false, want: 'OPEN→弹10秒救援窗口', desc: '1格用 未用尽→开救援' },
  { used: 2, tut: false, want: 'OPEN→弹10秒救援窗口', desc: '2格用 未用尽→开救援' },
  { used: 3, tut: false, want: 'BLOCKED→死亡看广告', desc: '3格满 用尽→封锁→看广告' },
  { used: 4, tut: false, want: 'BLOCKED→死亡看广告', desc: '4格(异常) 仍封锁' },
  { used: 3, tut: true, want: 'tutorial-skip', desc: '教学关 不受门禁' },
];
cases.forEach(function(c) {
  const got = gate(c.used, c.tut);
  ok(c.desc + ' → ' + got, got === c.want);
});

console.log('\n=== REVIVE QUOTA GATE V5.9.54 ' + (fail === 0 ? 'PASS' : 'FAIL') + ' === ' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail === 0 ? 0 : 1);

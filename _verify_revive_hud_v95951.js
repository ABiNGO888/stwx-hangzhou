/**
 * V5.9.51 规则验证：
 *  - 游戏内落地番薯救援(10s)弹射成功 → 扣 1 格 + 扣 1 颗
 *  - 超时不用 → 直接死亡，不扣
 *  - 真死后复活必看短广告；库存=0 走长广告送 1 颗
 *  - HUD：昵称在头像下方、三格在右侧放大
 * 纯静态源码断言 + 真值表，不依赖 wx 运行时。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;
const core = fs.readFileSync(path.join(root, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(root, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name); }
}
function count(re, s) { return (s.match(re) || []).length; }

console.log('--- A. 版本号三处/配置 ---');
ok('game.js 头注释 V5.9.51', game.indexOf('V5.9.51') >= 0);

console.log('--- B. 游戏内救援扣格（根因修复）---');
// applyGoldenSkill 内：成功扣次数后、pointerHeld=false 前，需有 revivePotatoUsed++ 且 !isTutorialStage
const agsStart = core.indexOf('function applyGoldenSkill(');
const agsEnd = core.indexOf('\n    function ', agsStart + 10);
const ags = core.slice(agsStart, agsEnd > 0 ? agsEnd : agsStart + 3000);
ok('applyGoldenSkill 存在', agsStart >= 0);
ok('弹射成功后累加 revivePotatoUsed', /runStats\.revivePotatoUsed\s*=\s*Math\.max\([^;]*\)\s*\+\s*1/.test(ags));
const agsNoComment = ags.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
ok('扣格仅正式局(!isTutorialStage)', /if \(!isTutorialStage\(\)\)\s*\{\s*runStats\.revivePotatoUsed\s*=/.test(agsNoComment));
ok('扣次数仍走 points/spendGoldenPotato 原有链', /spendGoldenPotato\(1\)/.test(ags) && /goldenSkillState\.points\s*=\s*Math\.max\(0, goldenSkillState\.points - 1\)/.test(ags));

console.log('--- C. 救援窗口 10 秒 + 超时不扣 ---');
ok('GOLDEN_SKILL_CHOICE_SECONDS = 10', /var GOLDEN_SKILL_CHOICE_SECONDS = 10\s*;/.test(core));
// completeGoldenSkillWithoutUse 内不得出现 spendGoldenPotato / revivePotatoUsed++
const cgStart = core.indexOf('function completeGoldenSkillWithoutUse()');
const cgEnd = core.indexOf('\n    function ', cgStart + 10);
const cg = core.slice(cgStart, cgEnd > 0 ? cgEnd : cgStart + 2000);
ok('超时不用不扣番薯(无 spendGoldenPotato)', !/spendGoldenPotato\(/.test(cg));
ok('超时不用不扣格(无 revivePotatoUsed)', !/revivePotatoUsed/.test(cg));

console.log('--- D. 复活必看广告（免广告出口关闭）---');
ok('potatoAvailable 恒 false', /rewardDialog\.potatoAvailable = false\s*;/.test(core));
ok('有库存→短广告可用', /potatoShortAdAvailable = reviveMode && bank > 0 && rewardedAdIsUsable\(\)/.test(core));
ok('库存0→长广告可用', /potatoLongAdAvailable = reviveMode && bank <= 0 && rewardedAdIsUsable\(\)/.test(core));

console.log('--- E. 复活恢复落地状态（enterRewardReviveStage）---');
const gsStart = core.indexOf('function grantShortAdPotatoRevive()');
const gsEnd = core.indexOf('\n    function ', gsStart + 10);
const gs = core.slice(gsStart, gsEnd > 0 ? gsEnd : gsStart + 2000);
ok('短广告复活调用 enterRewardReviveStage', /enterRewardReviveStage\(false, false\)/.test(gs));
ok('短广告复活不赠送(无 earnGoldenPotato)', !/earnGoldenPotato\(/.test(gs));
ok('短广告复活本体不预先扣番薯(无 spendGoldenPotato)', !/spendGoldenPotato\(/.test(gs));
const glStart = core.indexOf('function grantLongAdPotatoRevive()');
const glEnd = core.indexOf('\n    function ', glStart + 10);
const gl = core.slice(glStart, glEnd > 0 ? glEnd : glStart + 2000);
ok('长广告复活赠送 1 颗(earnGoldenPotato)', /earnGoldenPotato\('长广告赠送', true\)/.test(gl));
ok('长广告复活恢复落地状态', /enterRewardReviveStage\(false, false\)/.test(gl));
ok('长广告复活本体不预先扣番薯', !/spendGoldenPotato\(/.test(gl));

console.log('--- F. HUD 对调 + 放大 ---');
const badge = render.slice(render.indexOf('function drawCharacterBadge()'), render.indexOf('function drawStageBackgroundImageOnce'));
ok('昵称 y 在头像下方 (y + r + 14)', /nameY = y \+ r \+ 14/.test(badge));
ok('昵称水平居中 (nameX = x)', /nameX = x\s*;/.test(badge));
const slots = render.slice(render.indexOf('function drawReviveQuotaSlots()'), render.indexOf('function drawTopBar()'));
ok('三格在头像右侧 startX=74', /startX = 74/.test(slots));
ok('三格垂直居中头像 startY=22', /startY = 22/.test(slots));
ok('三格放大 30px', /slotW = 30, slotH = 30/.test(slots));
ok('已用格画黑叉', /spent \? '#0a0d0e'/.test(slots) && /ctx\.moveTo\(sx \+ 9/.test(slots));

console.log('--- G. 真值表：三档行为 ---');
function rescueUsedQuota(used, isTutorial) {
  // 模拟 applyGoldenSkill 成功后的扣格行为
  return isTutorial ? used : used + 1;
}
ok('正式局救援用1次：0→1', rescueUsedQuota(0, false) === 1);
ok('正式局救援用2次：1→2', rescueUsedQuota(1, false) === 2);
ok('教学局救援不扣格：0→0', rescueUsedQuota(0, true) === 0);
function revivePath(bank, adUsable) {
  if (bank > 0 && adUsable) return 'short_ad';
  if (bank <= 0 && adUsable) return 'long_ad';
  return 'blocked';
}
ok('有库存+广告可用→短广告', revivePath(18, true) === 'short_ad');
ok('库存0+广告可用→长广告', revivePath(0, true) === 'long_ad');

console.log('\n=== REVIVE HUD RULE V5.9.51 ' + (fail === 0 ? 'PASS' : 'FAIL') + ' === ' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail === 0 ? 0 : 1);

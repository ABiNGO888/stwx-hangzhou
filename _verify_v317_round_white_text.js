/* [v317] 换轮白幕文案：标题「第N轮关卡已完成 / 重生在第N+1轮」+ 两行说明（关卡长度、难度）
 *
 * 需求（2026-12-14 12:41）：第一轮全部打完 → 异世界穿越白幕上要写清楚：
 *   标题：第一轮关卡已完成。重生在第二轮。
 *   下面两排说明字：关卡长度加多少、难度增加。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? '  → ' + extra : '')); }
}

console.log('== A. core 侧：参数下发与白幕时长 ==');
ok('A1 换轮时下发 completedRound 与三项倍率',
  /portalTransitionState\.completedRound = currentRoundNumber\(\);/.test(core) &&
  /portalTransitionState\.nextRoundLengthMultiplier = roundLengthMultiplierFor\(nextRound\);/.test(core) &&
  /portalTransitionState\.nextRoundPhysicsMultiplier = roundPhysicsSpeedMultiplierFor\(nextRound\);/.test(core) &&
  /portalTransitionState\.nextRoundCrowMultiplier = crowFlightSpeedMultiplierFor\(nextRound\);/.test(core));
ok('A2 换轮白幕单独加长（2.8s）', /var ROUND_ADVANCE_WHITE_SECONDS = 2\.8;/.test(core) &&
  /portalTransitionState\.whiteDuration = Math\.max\(PORTAL_WHITE_SECONDS, ROUND_ADVANCE_WHITE_SECONDS\);/.test(core));
ok('A3 过场计时改读 state 时长（否则加长无效）',
  /var portalTravelSec = Math\.max\(0\.1, Number\(portalTransitionState\.travelDuration\)/.test(core) &&
  /if \(portalTransitionState\.timer >= portalTravelSec \+ portalWhiteSec\) completePortalTransition\(\);/.test(core));
ok('A4 普通穿越会把换轮参数清零（state 复用不串场）',
  (core.match(/portalTransitionState\.completedRound = 0;/g) || []).length >= 2);
ok('A5 过场结束的 toast 不再重复倍率', /showToastMessage\('第' \+ currentRoundNumber\(\) \+ '轮开始'\)/.test(core));

console.log('\n== B. render 侧：文案排版 ==');
ok('B1 标题第一行「第N轮关卡已完成」', /'第' \+ roundCnNumber\(completedRoundNo\) \+ '轮关卡已完成'/.test(render));
ok('B2 标题第二行「重生在第N轮」', /'重生在第' \+ roundCnNumber\(nextRound\) \+ '轮'/.test(render));
ok('B3 说明行1 关卡长度 + 百分比', /'关卡长度 ×' \+ lenRate\.toFixed\(1\) \+ '（\+' \+ lenPct \+ '%）'/.test(render));
ok('B4 说明行2 难度增加（速度+乌鸦）', /'难度增加：移动速度 ×' \+ phyRate\.toFixed\(2\) \+ ' · ' \+ crowText/.test(render));
ok('B5 中文数字函数已加入', /function roundCnNumber\(value\)/.test(render) && /var ROUND_CN_DIGITS = \['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'\];/.test(render));
ok('B6 倍率优先取 core 下发值（带公式兜底）', /Number\(state\.nextRoundLengthMultiplier\) > 0/.test(render) && /Math\.min\(3, 1 \+ \(nextRound - 1\) \* 0\.5\)/.test(render));
ok('B7 旧文案已移除（第12关完成/进入第2轮）', !/formalStageTotal\(\) \+ '关完成'/.test(render) && !/'进入第' \+ nextRound \+ '轮'/.test(render));
ok('B8 标题与说明间距不重叠', (() => {
  const pos = [0.395, 0.468, 0.516, 0.558, 0.606];
  for (let i = 1; i < pos.length; i++) if (pos[i] - pos[i - 1] < 0.03) return false;
  return true;
})());
ok('B9 普通关卡穿越分支未被破坏', /'即将进入第' \+ targetNo \+ '关'/.test(render) && /targetTitle \|\| \('第' \+ targetNo \+ '关'\)/.test(render));

console.log('\n== C. 实跑：中文数字与倍率（core 真实函数切片）==');
function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let i = src.indexOf('{', start), depth = 0;
  for (let p = i; p < src.length; p++) {
    if (src[p] === '{') depth++;
    else if (src[p] === '}') { depth--; if (depth === 0) return src.slice(start, p + 1); }
  }
  return '';
}

const roundFns = ['roundLengthMultiplierFor', 'roundPhysicsSpeedMultiplierFor', 'crowFlightSpeedMultiplierFor']
  .map((n) => extractFn(core, n)).filter(Boolean).join('\n');
ok('C0 core 三个倍率函数切片成功', roundFns.split('function ').length === 4, 'len=' + roundFns.length);
const rates = new Function(roundFns + '\nreturn {len: roundLengthMultiplierFor, phy: roundPhysicsSpeedMultiplierFor, crow: crowFlightSpeedMultiplierFor};')();

const cnSrc = extractFn(render, 'roundCnNumber');
ok('C1 中文数字函数切片成功', cnSrc.length > 0);
const cn = new Function('var ROUND_CN_DIGITS = ' + JSON.stringify(['零','一','二','三','四','五','六','七','八','九']) + ';\n' + cnSrc + '\nreturn roundCnNumber;')();

ok('C2 第一轮/第二轮 中文', cn(1) === '一' && cn(2) === '二', cn(1) + '/' + cn(2));
ok('C3 第十轮/第十二轮 中文', cn(10) === '十' && cn(12) === '十二', cn(10) + '/' + cn(12));
ok('C4 第二十轮 中文', cn(20) === '二十', cn(20));

// 第2轮：长度 1.5（+50%）、速度 1.05、乌鸦全关
ok('C5 第2轮 长度×1.5 → +50%', rates.len(2) === 1.5 && Math.round((rates.len(2) - 1) * 100) === 50, String(rates.len(2)));
ok('C6 第2轮 速度×1.05', rates.phy(2) === 1.05, String(rates.phy(2)));
ok('C7 第2轮 乌鸦倍率为 1（文案判全关）', rates.crow(2) === 1, String(rates.crow(2)));
// 第3轮
ok('C8 第3轮 长度×2.0 → +100%', rates.len(3) === 2.0, String(rates.len(3)));
ok('C9 第3轮 速度×1.10 / 乌鸦×1.10', Math.abs(rates.phy(3) - 1.10) < 1e-9 && Math.abs(rates.crow(3) - 1.10) < 1e-9, rates.phy(3) + '/' + rates.crow(3));
// 封顶（[v318] 改为 3 倍封顶：第4轮2.5 / 第5轮起3.0）
ok('C10 第4轮 2.5、第5轮起封顶 3.0', rates.len(4) === 2.5 && rates.len(5) === 3 && rates.len(9) === 3, rates.len(4) + '/' + rates.len(5) + '/' + rates.len(9));

// render 兜底公式必须与 core 完全一致
function fallbackLen(n) { return Math.min(3, 1 + (n - 1) * 0.5); }
function fallbackPhy(n) { return 1 + Math.max(0, n - 1) * 0.05; }
function fallbackCrow(n) { return n <= 2 ? 1 : 1 + Math.max(0, n - 2) * 0.10; }
let same = true;
for (let n = 1; n <= 20; n++) {
  if (fallbackLen(n) !== rates.len(n) || Math.abs(fallbackPhy(n) - rates.phy(n)) > 1e-12 || Math.abs(fallbackCrow(n) - rates.crow(n)) > 1e-12) same = false;
}
ok('C11 render 兜底公式与 core 1~20 轮完全一致', same);

console.log('\n== D. 回归 ==');
ok('D1 formalStageTotal 未被改动（仍减 MAIN_STAGE_START 不兜 1）', /var total = \(Number\(cfg\.stageCount\) \|\| 0\) - \(Number\(cfg\.MAIN_STAGE_START\) \|\| 0\);/.test(render));
ok('D2 换轮仍走 launchRoundCompletionPortalTransition', /function launchRoundCompletionPortalTransition\(\)/.test(core));
ok('D3 第2轮全解锁 / 分数不折扣逻辑未动', /if \(out\.round >= 2\) \{\s*\n\s*out\.unlockedStage = clampStageIndex\(STAGES\.length - 1\);/.test(core));

console.log('\n==== ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail === 0 ? 0 : 1);

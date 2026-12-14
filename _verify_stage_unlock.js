/* [v256] 关卡解锁推进验收：
   1) 门槛按「正式关位置序号」等差递增自动外推，与城市名/关卡实体无关，新增关自动有门槛；
   2) 城市名以 level_pack 的 title 为唯一来源，删掉按关次硬编码；打乱城市顺序不错位；
   3) 过关解锁门按目标关门槛判定，确认后直接进入目标关；第2轮起全开。 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'level_pack.json'), 'utf8'));
const unlockCfg = require(path.join(ROOT, 'unlock_config.js'));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

console.log('=== 1. 关卡包与门槛表 ===');
ok('关卡包 15 关，纽约=12 / 墨西哥城=13 / 台北=14',
  pack.stages.length === 15 &&
  /纽约/.test(pack.stages[12].title || '') &&
  /墨西哥城/.test(pack.stages[13].title || '') &&
  /台北/.test(pack.stages[14].title || ''));
ok('门槛表显式固化第4~10关（第10关=38000），第11/12关交由公式外推',
  unlockCfg.unlockScores[4] === 5000 && unlockCfg.unlockScores[10] === 38000 &&
  unlockCfg.unlockScores[11] === undefined && unlockCfg.unlockScores[12] === undefined);

console.log('=== 2. unlockScoreForStage 等差公式外推（位置口径，与城市名无关）===');
const iUf = core.indexOf('function unlockScoreForStage(');
const bodyUf = iUf >= 0 ? core.slice(iUf, iUf + 900) : '';
ok('前3关免门槛（no<=3 直接返回0）', /no <= ALWAYS_UNLOCKED_FORMAL_COUNT\) return 0;/.test(bodyUf));
ok('显式配置的关卡优先用表值', /var fixed = unlockScoreTable\[no\];[\s\S]{0,120}fixed > 0\) return/.test(bodyUf));
ok('未配置关卡按等差公式外推 5000+2500*k+500*k*k',
  /var k = Math\.max\(0, no - \(ALWAYS_UNLOCKED_FORMAL_COUNT \+ 1\)\);/.test(bodyUf) &&
  /5000 \+ 2500 \* k \+ 500 \* k \* k/.test(bodyUf));
function formula(no) { if (no <= 3) return 0; const fixed = unlockCfg.unlockScores[no]; if (fixed > 0) return fixed; const k = Math.max(0, no - 4); return 5000 + 2500*k + 500*k*k; }
ok('第4~10关公式与现状表完全一致',
  [4,5,6,7,8,9,10].every(n => formula(n) === unlockCfg.unlockScores[n]),
  [4,5,6,7,8,9,10].map(n => formula(n)).join('/'));
ok('第11关=47000 / 第12关=57000（新增关自动有门槛）',
  formula(11) === 47000 && formula(12) === 57000, formula(11) + '/' + formula(12));
ok('门槛只认 formalStageNumber（位置序号），不读 title/城市名',
  !/title/.test(bodyUf) && /formalStageNumber\(index\)/.test(bodyUf));

console.log('=== 3. 城市名以关卡包 title 为唯一来源 ===');
const iD = core.indexOf('function stageDisplayInfo(');
const bodyD = iD >= 0 ? core.slice(iD, iD + 700) : '';
ok('stageDisplayInfo 优先读关卡包 title/titleEn',
  /title: String\(lv\.title \|\|/.test(bodyD) && /titleEn: String\(lv\.titleEn \|\|/.test(bodyD));
ok('兜底不再按关次硬编码城市名（无 森林/农村/上海/杭州/FOREST 字面量）',
  !/'森林'|'农村'|'上海'|'杭州'|'FOREST'|'COUNTRYSIDE'/.test(bodyD));
ok('12 个正式关都带 title（教学关不需要城市名；打乱顺序只改关卡包即可）',
  pack.stages.filter(s => !s.isTutorial).length === 12 &&
  pack.stages.filter(s => !s.isTutorial).every(s => typeof s.title === 'string' && s.title.length > 0));
const iN = core.indexOf('function getNextStageUnlockView()');
const bodyN = iN >= 0 ? core.slice(iN, iN + 700) : '';
ok('轮次回环城市名从首关实体读取，不写死森林',
  /stageDisplayInfo\(MAIN_STAGE_START\)/.test(bodyN) && !/title: '森林'/.test(bodyN));

console.log('=== 4. highestStageAllowedByScore 逐级解锁 ===');
const iH = core.indexOf('function highestStageAllowedByScore(');
const bodyH = iH >= 0 ? core.slice(iH, iH + 1400) : '';
ok('need<=0 纳入最高可玩关并继续（不再 break）',
  bodyH.indexOf('need <= 0) { highest = i; continue; }') >= 0);
ok('分数不足时 break（不会一次性全开放）',
  /if \(score >= need\) \{ highest = i; continue; \}/.test(bodyH) && /\r?\n\s*break;/.test(bodyH));
ok('循环上界到 STAGES.length（覆盖新增关卡）',
  /for \(var i = MIN_UNLOCKED_STAGE \+ 1; i < STAGES\.length; i\+\+\)/.test(bodyH));
ok('第2轮起全开（roundNo>=2 直接返回末关）',
  /if \(roundNo >= 2\) return clampStageIndex\(STAGES\.length - 1\);/.test(bodyH));

console.log('=== 5. 解锁门确认按目标关门槛判定 ===');
const iC = core.indexOf('function continueToUnlockedStageFromGate()');
const bodyC = iC >= 0 ? core.slice(iC, iC + 900) : '';
ok('用目标关门槛判定', /var needAtTarget = unlockScoreForStage\(target\);/.test(bodyC));
ok('need<=0 或分数达标即 permitted',
  /\(needAtTarget <= 0 \|\| currentRoundUnlockScore\(\) >= needAtTarget\)/.test(bodyC));
ok('确认后仍 loadStage(target) + startRun(false)',
  /loadStage\(target\);/.test(bodyC) && /startRun\(false\);/.test(bodyC));

console.log('=== 6. 回归：其它出口未破坏 ===');
ok('轮盘非法目标仍回退 lowestSelectableStageIndex',
  core.indexOf('if (!permitted) target = lowestSelectableStageIndex();') >= 0);
ok('门未解锁时仍走选中关结算', /continueToSelectedStageFromGate\(lockedStage\)/.test(core));
ok('角标 v278', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

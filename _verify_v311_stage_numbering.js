/**
 * v311 验收：关卡编号与资源索引解耦
 *
 * 用户诉求（2026-12-14 11:45）：
 *   「前三关教学不算关卡，正式只有 12 关。重新写逻辑，留个活口，之后还会加 13、14 关，
 *     而且可能插到两关中间。」
 *
 * 验证要点：
 *   ① 关号永远由位置推导，不写死
 *   ② 资源按 cityId 查，插入关卡不错位
 *   ③ 模拟「在中间插一关」，关号自动重排、资源仍命中
 */
const fs = require('fs');
const vm = require('vm');

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (extra ? ' :: ' + extra : '')); }
  console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (cond || !extra ? '' : ' :: ' + extra));
}

const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');
const lp = JSON.parse(fs.readFileSync('level_pack.json', 'utf8').replace(/^\uFEFF/, ''));

console.log('=== A. 关卡包数据 ===');
const formal = lp.stages.filter(s => !s.isTutorial);
ok('A1 正式关 12 关', formal.length === 12, String(formal.length));
ok('A2 教学关 3 关', lp.stages.filter(s => s.isTutorial).length === 3);
ok('A3 正式关 cityId 齐全', formal.every(s => !!s.cityId));
ok('A4 正式关 cityId 无重复', new Set(formal.map(s => s.cityId)).size === formal.length);
ok('A5 第 1 关是森林', formal[0].cityId === 'forest', formal[0].cityId);
ok('A6 第 12 关是台北', formal[11].cityId === 'taipei_night' && formal[11].title === '台北',
  formal[11].cityId + '/' + formal[11].title);

console.log('=== B. 关号推导（唯一来源）===');
ok('B1 core 有关号推导函数', /function formalStageNumber\(/.test(core));
ok('B2 关号基于 MAIN_STAGE_START 推导', /MAIN_STAGE_START/.test(core) && /function formalStageNumber\(/.test(core));
ok('B3 FORMAL_STAGE_COUNT 由 STAGES.length 推导',
  /FORMAL_STAGE_COUNT\s*=\s*Math\.max\(1,\s*STAGES\.length\s*-\s*MAIN_STAGE_START\)/.test(core));

console.log('=== C. 渲染层文案不再写死 10 ===');
ok('C1 render 有 formalStageTotal()', /function formalStageTotal\(\)/.test(render));
// [v317] 换轮白幕改成「第N轮关卡已完成 / 重生在第N轮」，轮次由 roundCnNumber 推导，仍然不写死关数
ok('C2 换轮白幕文案由轮次推导（不写死关数）', /'第' \+ roundCnNumber\(completedRoundNo\) \+ '轮关卡已完成'/.test(render));
ok('C3 计分板末关提示用 formalStageTotal()', /'第'\s*\+\s*formalStageTotal\(\)\s*\+\s*'关完成，穿越门即将开启'/.test(render));
ok('C4 编辑器导出说明用 formalStageTotal()', /教学关及第1～'\s*\+\s*formalStageTotal\(\)/.test(render));
ok('C5 render 无残留硬编码「第10关完成」', render.indexOf("'第10关完成") < 0);

// 抽取 formalStageTotal 实跑
(function () {
  const start = render.indexOf('function formalStageTotal()');
  const end = render.indexOf('\n}', start);
  const body = render.slice(start, end + 2);
  function run(stageCount, mainStart) {
    const ctx = { cfg: { stageCount: stageCount, MAIN_STAGE_START: mainStart } };
    vm.createContext(ctx);
    vm.runInContext(body + '\nthis.__f = formalStageTotal;', ctx);
    return ctx.__f();
  }
  ok('C6 12 正式关 → 12', run(15, 3) === 12, String(run(15, 3)));
  ok('C7 插入 1 关（16 关）→ 13', run(16, 3) === 13, String(run(16, 3)));
  ok('C8 加 2 关（17 关）→ 14', run(17, 3) === 14, String(run(17, 3)));
  ok('C9 无数据时兜底 1', run(0, 0) === 1, String(run(0, 0)));
})();

console.log('=== D. 资源索引改 cityId ===');
const foodSeg = core.slice(core.indexOf('var STAGE_FOOD_POOLS'), core.indexOf('var CITY_THEMED_FOODS'));
const bgSeg = core.slice(core.indexOf('var stageBackgroundAssets'), core.indexOf('function ensureStageBackgroundAsset'));
ok('D1 食物池键为 cityId', foodSeg.indexOf('forest:') > 0 && !/^\s{6}L\d+:/m.test(foodSeg));
ok('D2 食物池 12 个 cityId 键',
  ['forest', 'rural', 'shanghai', 'hangzhou', 'guangzhou', 'hongkong', 'dubai', 'tokyo', 'paris', 'newyork', 'mexicocity', 'taipei_night']
    .every(k => new RegExp('^\\s{6}' + k + ':', 'm').test(foodSeg)));
ok('D3 背景表键为 cityId', bgSeg.indexOf('forest:') > 0 && !/^\s{6}L\d+:/m.test(bgSeg));
ok('D4 背景表 12 个 cityId 键',
  ['forest', 'rural', 'shanghai', 'hangzhou', 'guangzhou', 'hongkong', 'dubai', 'tokyo', 'paris', 'newyork', 'mexicocity', 'taipei_night']
    .every(k => new RegExp('^\\s{6}' + k + ':', 'm').test(bgSeg)));
ok('D5 背景按 cityId 取 + backgroundImage 兜底',
  /levelData\.cityId \|\| levelData\.name/.test(core) && /levelData\.backgroundImage/.test(core));
ok('D6 食物池按 cityId 取', /STAGE_FOOD_POOLS\[targetLevel\.cityId\]/.test(core));
ok('D7 BGM 取轨优先 cityId', /if \(levelObj\.cityId\) keys\.push/.test(core));
ok('D8 game.js BGM 表键为 cityId', /taipei_night: 'night'/.test(game) && !/L12: 'night'/.test(game));

console.log('=== E. cityId ↔ 索引映射 ===');
ok('E1 有 CITY_STAGE_INDEX', /var CITY_STAGE_INDEX = \{\}/.test(core));
ok('E2 有 stageIndexForCityId', /function stageIndexForCityId\(/.test(core));
ok('E3 cityUnlocked 支持 cityId 字符串', /typeof stageIdxOrCityId === 'string'/.test(core));
ok('E4 相册用 cityId 解析', /var _cid = String\(c\.cityId \|\| c\.slug \|\| ''\)/.test(core));

// 抽取 stageIndexForCityId 实跑，并模拟插入关卡
(function () {
  const s1 = core.indexOf('var CITY_STAGE_INDEX = {}');
  const s2 = core.indexOf('function stageIndexForCityId(cityId)');
  const end = core.indexOf('\n    }', s2) + 6;
  const block = core.slice(s1, end);

  function build(stages) {
    const ctx = { STAGES: stages };
    vm.createContext(ctx);
    vm.runInContext(block + '\nthis.__f = stageIndexForCityId;', ctx);
    return ctx.__f;
  }

  const real = build(lp.stages);
  ok('E5 实跑：forest → 3', real('forest') === 3, String(real('forest')));
  ok('E6 实跑：taipei_night → 14', real('taipei_night') === 14, String(real('taipei_night')));
  ok('E7 实跑：未知 cityId → -1', real('nowhere') === -1, String(real('nowhere')));

  // ★ 模拟「在第 5 关（广州）前面插一关」
  const inserted = lp.stages.slice();
  inserted.splice(7, 0, {
    name: 'L5x', title: '测试新城', titleEn: 'TEST', cityId: 'testcity',
    theme: 'forest', backgroundImage: 'res_scene/backgrounds/bg_forest.jpg',
    width: 4000, finish: { x: 3730 }, isTutorial: false
  });
  const after = build(inserted);
  ok('E8 插入后：新城市 testcity → 7', after('testcity') === 7, String(after('testcity')));
  ok('E9 插入后：广州 guangzhou 自动后移 → 8', after('guangzhou') === 8, String(after('guangzhou')));
  ok('E10 插入后：台北 taipei_night 自动后移 → 15', after('taipei_night') === 15, String(after('taipei_night')));
  ok('E11 插入后：森林 forest 不变 → 3', after('forest') === 3, String(after('forest')));

  // 插入后正式关总数
  const formalAfter = inserted.filter(s => !s.isTutorial).length;
  ok('E12 插入后正式关变 13 关', formalAfter === 13, String(formalAfter));
})();

console.log('=== F. 启动自检 ===');
ok('F1 有 auditStageResourceCoverage', /function auditStageResourceCoverage\(\)/.test(core));
ok('F2 启动即调用', /auditStageResourceCoverage\(\);/.test(core));
ok('F3 自检覆盖 cityId/背景图/食物池三项',
  /缺 cityId/.test(core) && /缺背景图/.test(core) && /缺食物池/.test(core));
ok('F4 自检按 MAIN_STAGE_START 起算（教学关不参与）', /for \(var _ai = MAIN_STAGE_START; _ai < STAGES\.length; _ai\+\+\)/.test(core));

console.log('=== G. 不回归 ===');
ok('G1 存档 safeCloudCall 仍在', /function safeCloudCall\(opts\)/.test(core));
ok('G2 云调用无裸奔', (core.match(/wx\.cloud\.callFunction\(\{/g) || []).length === 0);
ok('G3 开放域 IDE 早退仍在', /devtools 不创建开放数据域/.test(game));
ok('G4 台北 title 已改', formal[11].title === '台北' && formal[11].titleEn === 'TAIPEI');
ok('G5 标题贴图 key 与 title 一致', core.indexOf("'台北': 'taipeinight'") > 0);
ok('G6 角标格式版本无关', /fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('');
console.log('PASS ' + pass + ' / FAIL ' + fail);
if (fail) { console.log('失败项：'); failures.forEach(f => console.log('  - ' + f)); process.exit(1); }

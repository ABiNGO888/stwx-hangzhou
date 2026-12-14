// v314 验收：图鉴城市相册「到达即点亮」（不再只看分数解锁水位）
const fs = require('fs');
const path = require('path');

const root = __dirname;
const core = fs.readFileSync(path.join(root, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
const lp = JSON.parse(fs.readFileSync(path.join(root, 'level_pack.json'), 'utf8').replace(/^\uFEFF/, ''));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  → ' + extra : '')); }
}

console.log('\n== A. 记录通道存在 ==');
ok('A1 默认存档带 visitedCities', /unlockSystemVersion: 0,\s*\n\s*visitedCities: \{\}/.test(core));
ok('A2 markCityVisited 已定义', /function markCityVisited\(idx\)/.test(core));
ok('A3 loadStage 里进关即记录', /progress\.currentStage = stageIndex;\s*\n\s*markCityVisited\(stageIndex\);/.test(core));
ok('A4 复活恢复也补记', /progress\.currentStage = stageIndex;\s*\n\s*markCityVisited\(stageIndex\);[^\n]*续玩档/.test(core) || /续玩档里的 progress 可能没有 visitedCities/.test(core));
ok('A5 老存档补齐函数存在', /function backfillVisitedCities\(p\)/.test(core));
ok('A6 loadProgress 里调用补齐', /try \{ if \(backfillVisitedCities\(out\)\) needsProgressResave = true; \} catch/.test(core));

console.log('\n== B. 判定改为「进过 或 已解锁」 ==');
ok('B1 cityUnlocked 先查 visited', /function cityUnlocked\(stageIdxOrCityId\) \{[\s\S]{0,700}progress\.visitedCities\[visitedId\]\) return true;/.test(core));
ok('B2 仍保留分数水位兜底', /var highest = Math\.max\(MIN_UNLOCKED_STAGE, Number\(progress && progress\.unlockedStage\)/.test(core));
ok('B3 索引由 cityId 解析（v311 口径不变）', /typeof stageIdxOrCityId === 'string' \? stageIndexForCityId\(stageIdxOrCityId\)/.test(core));

console.log('\n== C. 实跑判定 ==');
const startMark = core.indexOf('function cityVisitKey(cityId)');
const endMark = core.indexOf('var foodAlbumAssets');
const block = core.slice(startMark, endMark);
const STAGES = lp.stages;
const MAIN_STAGE_START = Math.max(0, STAGES.findIndex(function (s) { return !s.isTutorial; }));
const MIN_UNLOCKED_STAGE = Math.min(STAGES.length - 1, MAIN_STAGE_START + 3 - 1);
const IDX = {};
STAGES.forEach(function (s, i) { if (s.cityId) IDX[String(s.cityId)] = i; });

const stub = {
  STAGES: STAGES,
  MAIN_STAGE_START: MAIN_STAGE_START,
  MIN_UNLOCKED_STAGE: MIN_UNLOCKED_STAGE,
  progress: { unlockedStage: MIN_UNLOCKED_STAGE, currentStage: MAIN_STAGE_START, visitedCities: {} },
  saveProgress: function () {},
  clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
  clampStageIndex: function (v) { return Math.max(0, Math.min(STAGES.length - 1, Math.round(Number(v) || 0))); },
  stageIndexForCityId: function (cid) { return Object.prototype.hasOwnProperty.call(IDX, String(cid || '')) ? IDX[String(cid)] : -1; }
};
const api = new Function('S', 'with(S){' + block + '\nreturn { cityUnlocked: cityUnlocked, markCityVisited: markCityVisited, backfillVisitedCities: backfillVisitedCities, cityIdForStageIndex: cityIdForStageIndex };}')(stub);

// C1：未访问、未解锁 → 不亮
stub.progress = { unlockedStage: MIN_UNLOCKED_STAGE, currentStage: MAIN_STAGE_START, visitedCities: {} };
ok('C1 没到过也没解锁 → false', api.cityUnlocked('paris') === false);

// C2：进了巴黎（unlockedStage 仍只有上海）→ 亮
stub.progress.visitedCities.paris = 1;
ok('C2 进过巴黎 → true（unlockedStage 仍 5）', api.cityUnlocked('paris') === true);

// C3：未进过的纽约仍不亮
ok('C3 没进过纽约 → false', api.cityUnlocked('newyork') === false);

// C4：markCityVisited 走索引记录
stub.progress.visitedCities = {};
const taipeiIdx = IDX['taipei_night'];
ok('C4 markCityVisited(台北索引) 返回 true', api.markCityVisited(taipeiIdx) === true);
ok('C5 记录后 cityUnlocked(台北) 为 true', api.cityUnlocked('taipei_night') === true);
ok('C6 重复调用返回 false（幂等）', api.markCityVisited(taipeiIdx) === false);

// C7：老存档补齐（现场数据：currentStage=13 / unlockedStage=5）
stub.progress = { unlockedStage: 5, currentStage: 13, visitedCities: {} };
const changed = api.backfillVisitedCities(stub.progress);
ok('C7 老存档补齐有变更', changed === true);
const expectLit = ['shanghai', 'hangzhou', 'guangzhou', 'hongkong', 'dubai', 'tokyo', 'paris', 'newyork', 'mexicocity'];
const missLit = expectLit.filter(function (c) { return !stub.progress.visitedCities[c]; });
ok('C8 上海~墨西哥城全部补成已到达', missLit.length === 0, '缺 ' + missLit.join(','));
ok('C9 台北（14）不在补齐范围', !stub.progress.visitedCities['taipei_night']);
ok('C10 补齐后 cityUnlocked(墨西哥) 为 true', api.cityUnlocked('mexicocity') === true);
ok('C11 补齐后 cityUnlocked(台北) 仍为 false', api.cityUnlocked('taipei_night') === false);

// C12：第2轮全解锁时本来就全亮（不回归）
stub.progress = { unlockedStage: STAGES.length - 1, currentStage: 3, visitedCities: {} };
ok('C12 第2轮全亮', api.cityUnlocked('taipei_night') === true);

// C13：教学关没有 cityId，不参与
ok('C13 教学关不产生城市记录', api.cityIdForStageIndex(0) === '' && api.cityIdForStageIndex(2) === '');

console.log('\n== D. 相册消费侧未回退 ==');
ok('D1 cityAlbumSnapshot 仍按 cityId 解析', /var _cid = String\(c\.cityId \|\| c\.slug \|\| ''\);/.test(core));
ok('D2 仍调用 cityUnlocked', /var owned = cityUnlocked\(_idx\);/.test(core));
ok('D3 彩色图要求 asset.image', /if \(c\.owned && c\.asset && c\.asset\.image\)/.test(fs.readFileSync(path.join(root, 'runtime/render_runtime.js'), 'utf8')));

console.log('\n== E. 不回归 ==');
ok('E1 v313 碰撞卡死修复仍在', /if \(d === 0\) \{[\s\S]{0,900}edgeMin/.test(core));
ok('E2 safeCloudCall 仍在（v310）', /function safeCloudCall\(/.test(core));
ok('E3 关号位置推导仍在（v311）', /function formalStageNumber\(|FORMAL_STAGE_COUNT/.test(core));
ok('E4 背景 cityId 取用仍在（v312）', /function stageBgAssetFor\(/.test(fs.readFileSync(path.join(root, 'runtime/render_runtime.js'), 'utf8')));
ok('E5 角标为 v 数字', /fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

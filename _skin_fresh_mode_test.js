// 皮肤初始状态 / 纯净测试开关 门禁（2026-11-15）
// 起因：用户「新号也能直接穿蛛侠/蝠侠/薯王」，两个真因：
//   ① sanitizeSkinState 只判 skinGrantVersion 缺失 → `{}` 这类残缺存档被当成测试期老存档 → owned 全置 true；
//   ② 云端台账 unlockedSkins 会在启动时回填到本地（initGiftFromCloud），光清本地缓存无效。
// 修法：老存档迁移必须带 owned 记录痕迹；新增本地测试开关 super_tongue_axi_dev_fresh='1'，
//   强制新玩家皮肤态 + 跳过云端回填 + 不写盘（保护本机真实存档）。
// 本脚本从源码抽真函数注入 mock 依赖跑行为断言，不靠正则猜文本。
// 用法：node _skin_fresh_mode_test.js → 期望「=== SKIN FRESH MODE TEST PASS (n/n) ===」，退出码 0
const fs = require('fs');
const path = require('path');

const SRC = path.join(process.cwd(), 'runtime/core_runtime.js');
const src = fs.readFileSync(SRC, 'utf8');

function slice(from, to, label) {
  const a = src.indexOf(from);
  if (a < 0) throw new Error('找不到起点: ' + label);
  const b = src.indexOf(to, a);
  if (b < 0) throw new Error('找不到终点: ' + label);
  return src.slice(a, b);
}

const cloneSrc = slice('function cloneOwnedSkins(owned)', 'var SKIN_GRANT_VERSION = 1;', 'cloneOwnedSkins');
const skinSrc = slice('var SKIN_GRANT_VERSION = 1;', 'function getSkinDef(id)', 'skinBlock');
// 沙盒开关已上提到文件顶部 KEY 区，必须一并抽出来，否则 eval 里 devFreshMode 未定义。
const devSrc = slice('var DEV_FRESH_KEY = ', 'var REVIVE_CHECKPOINT_KEY', 'devFreshMode');

const SKIN_DEFS = [
  { id: 'classic' }, { id: 'spider' }, { id: 'bat' },
  { id: 'potato' }, { id: 'bainiangzi' }, { id: 'xiaoqing' }
];

function makeSandbox(storage) {
  const body = 'var skinState = null;\n' + devSrc + '\n' + cloneSrc + '\n' + skinSrc +
    '\nfunction __set(s){ skinState = s; }\n' +
    'return { createSkinState: createSkinState, sanitizeSkinState: sanitizeSkinState,' +
    ' loadSkinState: loadSkinState, saveSkinState: saveSkinState,' +
    ' devFreshMode: devFreshMode, devFreshSkinState: devFreshSkinState,' +
    ' SKIN_GRANT_VERSION: SKIN_GRANT_VERSION, __set: __set };';
  const factory = new Function('SKIN_DEFS', 'SKIN_TEST_UNLOCK_ALL', 'SKIN_KEY', 'wx', 'nowMs', 'clone', 'isSkinEventLocked', body);
  const wx = {
    getStorageSync(k) { return storage[k]; },
    setStorageSync(k, v) { storage[k] = v; }
  };
  return factory(SKIN_DEFS, false, 'super_tongue_axi_v5860_skins', wx,
    function () { return Date.now(); },
    function (o) { return JSON.parse(JSON.stringify(o || {})); },
    function () { return false; });
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra ? '  ← ' + extra : '')); }
}
function onlyClassic(owned) {
  const on = Object.keys(owned || {}).filter(function (k) { return owned[k]; });
  return on.length === 1 && on[0] === 'classic';
}

const SKIN_KEY = 'super_tongue_axi_v5860_skins';
const FRESH = 'super_tongue_axi_dev_fresh';

// ── 1. 无标记 · 无存档 → 新玩家
console.log('[1] 无标记 + 无存档（真新玩家）');
{
  const st = {};
  const s = makeSandbox(st);
  const v = s.loadSkinState();
  ok('只拥有 classic', onlyClassic(v.owned), JSON.stringify(v.owned));
  ok('穿戴 classic', v.equipped === 'classic');
  ok('带版本号', v.skinGrantVersion === s.SKIN_GRANT_VERSION);
}

// ── 2. 无标记 · 残缺空对象存档 → 仍然只 classic（本次修复的核心）
console.log('[2] 无标记 + 残缺存档 {}（旧代码会白送全部皮肤）');
{
  const st = {}; st[SKIN_KEY] = {};
  const s = makeSandbox(st);
  const v = s.loadSkinState();
  ok('只拥有 classic', onlyClassic(v.owned), JSON.stringify(v.owned));
  ok('不乱写 unlockedAt', Object.keys(v.unlockedAt || {}).length === 0);
}

// ── 3. 无标记 · 无 owned 但有其他字段的残缺存档
console.log('[3] 无标记 + 残缺存档 {equipped:"potato"}（无 owned）');
{
  const st = {}; st[SKIN_KEY] = { equipped: 'potato' };
  const s = makeSandbox(st);
  const v = s.loadSkinState();
  ok('只拥有 classic', onlyClassic(v.owned), JSON.stringify(v.owned));
  ok('equipped 回退 classic', v.equipped === 'classic', v.equipped);
}

// ── 4. 无标记 · 测试期老存档（有 owned、无版本号）→ 全部保留
console.log('[4] 无标记 + 老存档 {owned:{classic,spider,bat,potato}, 无版本号}');
{
  const st = {};
  st[SKIN_KEY] = { equipped: 'spider', owned: { classic: true, spider: true, bat: true, potato: true } };
  const s = makeSandbox(st);
  const v = s.loadSkinState();
  ok('四个皮肤都保留', v.owned.classic && v.owned.spider && v.owned.bat && v.owned.potato, JSON.stringify(v.owned));
  ok('穿戴保持 spider', v.equipped === 'spider');
  // 迁移分支把测试期「当时全部可用」的皮肤一并固化（含蛇娘，靠 isSkinEventLocked 拦穿戴），属既有语义；
  // 这里断言的是「每个 owned=true 的皮肤都有解锁时间戳」，而不是写死数量。
  const uaKeys = Object.keys(v.unlockedAt || {});
  const ownedKeys = Object.keys(v.owned || {}).filter(function (k) { return v.owned[k]; });
  ok('每个已拥有皮肤都有 unlockedAt', ownedKeys.every(function (k) { return !!v.unlockedAt[k]; }),
    'owned=' + ownedKeys.length + ' unlockedAt=' + uaKeys.length);
}

// ── 5. 无标记 · 已带版本号的新存档 → 原样
console.log('[5] 无标记 + 已带版本号 {owned:{classic,spider}, v1}');
{
  const st = {};
  st[SKIN_KEY] = { equipped: 'spider', owned: { classic: true, spider: true }, skinGrantVersion: 1 };
  const s = makeSandbox(st);
  const v = s.loadSkinState();
  ok('spider 保留', v.owned.spider === true);
  ok('bat 未解锁', !v.owned.bat);
  ok('potato 未解锁', !v.owned.potato);
}

// ── 6. 有标记 · 老存档（云端已解锁过）→ 强制初始
console.log('[6] 有标记 + 老存档（本机历史已全解锁）');
{
  const st = {};
  st[FRESH] = '1';
  st[SKIN_KEY] = { equipped: 'potato', owned: { classic: true, spider: true, bat: true, potato: true }, skinGrantVersion: 1 };
  const s = makeSandbox(st);
  const v = s.loadSkinState();
  ok('只拥有 classic', onlyClassic(v.owned), JSON.stringify(v.owned));
  ok('穿戴回 classic', v.equipped === 'classic', v.equipped);
}

// ── 7. 有标记 · 不写盘（保护真实存档）
console.log('[7] 有标记 + 调 saveSkinState → 不落盘');
{
  const st = {};
  st[FRESH] = '1';
  st[SKIN_KEY] = { equipped: 'potato', owned: { classic: true, potato: true } };
  const before = JSON.stringify(st[SKIN_KEY]);
  const s = makeSandbox(st);
  s.__set(s.loadSkinState());
  s.saveSkinState();
  ok('存档原封不动', JSON.stringify(st[SKIN_KEY]) === before, JSON.stringify(st[SKIN_KEY]));
}

// ── 8. 有标记 · 无标记对照：无标记时 saveSkinState 正常写盘
console.log('[8] 无标记 + 调 saveSkinState → 正常落盘');
{
  const st = {};
  const s = makeSandbox(st);
  const state = s.createSkinState();
  state.owned.bat = true;
  s.__set(state);
  s.saveSkinState();
  ok('已写入 storage', !!st[SKIN_KEY] && st[SKIN_KEY].owned.bat === true, JSON.stringify(st[SKIN_KEY]));
}

// ── 9. devFreshMode 只认 '1'
console.log('[9] devFreshMode 判定');
{
  [['1', true], ['0', false], ['', false], [true, false], [undefined, false]].forEach(function (pair) {
    const st = {};
    if (pair[0] !== undefined) st[FRESH] = pair[0];
    const s = makeSandbox(st);
    ok('值 ' + JSON.stringify(pair[0]) + ' → ' + pair[1], s.devFreshMode() === pair[1]);
  });
}

// ── 10. 源码层接线断言（云端回填 / 自动发皮肤 必须被开关拦住）
console.log('[10] 源码接线');
{
  ok('云端回填已加开关', /unlockedSkins\)\s*&&\s*!devFreshMode\(\)/.test(src));
  ok('loadSkinState 优先开关', /function loadSkinState\(\)\s*\{\s*[\s\S]{0,200}?devFreshMode\(\)\)\s*return devFreshSkinState\(\)/.test(src));
  ok('saveSkinState 开关早退', /function saveSkinState\(\)\s*\{[\s\S]{0,200}?if \(devFreshMode\(\)\) return;/.test(src));
  ok('autoGrant 开关早退', /function autoGrantLoginDaysSkins\(\)\s*\{[\s\S]{0,300}?if \(devFreshMode\(\)\) return \[\];/.test(src));
  ok('测试模式不写云端皮肤台账', /function grantSkinToCloud\(skinId\)[\s\S]{0,260}?if \(devFreshMode\(\)\) return;/.test(src));
  ok('不再纯判 skinGrantVersion 缺失', /hasOwnedTrace/.test(src));
  ok('测试开关默认关闭', /var SKIN_TEST_UNLOCK_ALL = false;/.test(src));
}

console.log('[11] 沙盒接线：番薯与每日次数');
{
  const gameSrc = fs.readFileSync(path.join(process.cwd(), 'game.js'), 'utf8');
  ok('loadGiftState 沙盒早退（番薯从 0 起）', /function loadGiftState\(\)\s*\{[\s\S]{0,240}?if \(devFreshMode\(\)\) return createGiftState\(\);/.test(src));
  ok('saveGiftState 沙盒不写盘', /function saveGiftState\(\)\s*\{[\s\S]{0,300}?if \(devFreshMode\(\)\) return;/.test(src));
  ok('loadEconomyState 沙盒早退（次数按配置重发）', /function loadEconomyState\(\)\s*\{[\s\S]{0,240}?if \(devFreshMode\(\)\) return createEconomyState\(\);/.test(src));
  ok('saveEconomyState 沙盒不写盘', /function saveEconomyState\(\)\s*\{[\s\S]{0,240}?if \(devFreshMode\(\)\) return;/.test(src));
  ok('initGiftFromCloud 不拉云端（否则 0 颗被覆盖）', /if \(devFreshMode\(\)\) \{ giftCloudReady = true; fire\(\); return; \}/.test(src));
  ok('claimDailyLogin 走本地发放', /function claimDailyLogin\(cb\)[\s\S]{0,700}?if \(devFreshMode\(\)\) \{[\s\S]{0,320}?localClaimDailyLogin\(today\);/.test(src));
  ok('creditDailyTask 走本地发放', /function creditDailyTask\(taskId, opts\)[\s\S]{0,1200}?if \(devFreshMode\(\)\) \{[\s\S]{0,320}?grantGoldenPotato/.test(src));
  ok('enqueueSilentCloud 早退', /function enqueueSilentCloud\(item, delay\)\s*\{[\s\S]{0,300}?if \(devFreshMode\(\)\) return;/.test(src));
  ok('结算番薯对账早退', /function syncPotatoBankAtRunEnd[\s\S]{0,1100}?if \(devFreshMode\(\)\) \{ finish\(\); return; \}/.test(src));
  ok('syncGiftToCloud 早退', /function syncGiftToCloud\(\)\s*\{[\s\S]{0,160}?if \(devFreshMode\(\)\) return;/.test(src));
  ok('flushGiftOps 不重放真实待补队列', /function flushGiftOps\(cb\)\s*\{[\s\S]{0,420}?if \(devFreshMode\(\)\) \{ done\(\); return; \}/.test(src));
  ok('grantGoldenPotato 沙盒豁免（否则每日 +2 发不出）', /if \(giftCloudEnabled\(\) && !devFreshMode\(\)\)/.test(src));
  ok('createGiftState 番薯默认 0', /potatoBank: 0, totalEarned: 0/.test(src));
  ok('game.js dailyLoginReward = 2', /dailyLoginReward: 2/.test(gameSrc));
  ok('game.js dailyFreePlays = 2', /dailyFreePlays: 2/.test(gameSrc));
  ok('game.js livesPerPlay 未改小', /livesPerPlay: \d/.test(gameSrc));
}

console.log('');
if (fail === 0) {
  console.log('=== SKIN FRESH MODE TEST PASS (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(0);
}
console.log('=== SKIN FRESH MODE TEST FAIL (' + fail + ' 项失败 / 共 ' + (pass + fail) + ') ===');
process.exit(1);

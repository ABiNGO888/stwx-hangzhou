// 发版数据安全门禁（2026-11-15）
// 用户红线：本版「不可以影响现在玩家已解锁的皮肤，以及番薯数量」。
// 本脚本不靠正则猜文本，而是从 core_runtime.js 抽出真实的
//   sanitizeSkinState / loadSkinState / saveSkinState / devFreshMode
//   sanitizeGiftState / loadGiftState / saveGiftState
//   sanitizeEconomyState / loadEconomyState / saveEconomyState
// 注入 mock storage（记录每一次 setStorageSync），用「真实线上玩家形态」的存档跑行为断言。
//
// 分五组：
//   A 真实玩家皮肤不缩水   B 真实玩家番薯不清零   C 真实玩家不写沙盒键 / 正常写盘
//   D 沙盒只影响本机       E 番薯账本机制上不可能被本地 0 覆盖
//
// 用法：node _release_safety_test.js → 期望「=== RELEASE SAFETY PASS (n/n) ===」，退出码 0
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(process.cwd(), 'runtime/core_runtime.js'), 'utf8');

function slice(from, to, label) {
  const a = src.indexOf(from);
  if (a < 0) throw new Error('找不到起点: ' + label);
  let b;
  if (to === '__TOPLEVEL__') {
    // 用「4 空格缩进的顶层 function」作终点：函数体内 `var done = function () {` 之类不会被误判
    const re = /\n    function [A-Za-z_$]/g;
    re.lastIndex = a + from.length;
    const m = re.exec(src);
    b = m ? m.index : src.length;
  } else {
    b = src.indexOf(to, a + from.length);
  }
  if (b < 0) throw new Error('找不到终点: ' + label);
  return src.slice(a, b);
}

// ——— 抽真实源码块 ———
const devSrc = slice('var DEV_FRESH_KEY = ', 'var REVIVE_CHECKPOINT_KEY', 'devFreshMode');
const cloneSrc = slice('function cloneOwnedSkins(owned)', 'var SKIN_GRANT_VERSION = 1;', 'cloneOwnedSkins');
const skinSrc = slice('var SKIN_GRANT_VERSION = 1;', 'function getSkinDef(id)', 'skinBlock');
const ecoSrc = slice('function createEconomyState()', 'function setRecoveryClock(', 'economyBlock');
const giftSrc = slice('function createGiftState()', 'function refreshGiftState(', 'giftBlock');

const SKIN_DEFS = [{ id: 'classic' }, { id: 'spider' }, { id: 'bat' }, { id: 'potato' }, { id: 'bainiangzi' }, { id: 'xiaoqing' }];
const KEYS = {
  skin: 'super_tongue_axi_v5860_skins',
  gift: 'super_tongue_axi_v69_gifts',
  eco: 'super_tongue_axi_v62_economy',
  fresh: 'super_tongue_axi_dev_fresh'
};

// 建一个「一个玩家」的沙盒：storage 是这个人本机的存档，writes 记录所有写入
function makePlayer(initialStorage) {
  const storage = JSON.parse(JSON.stringify(initialStorage || {}));
  const writes = [];
  const wx = {
    getStorageSync(k) { return storage[k]; },
    setStorageSync(k, v) { writes.push(k); storage[k] = JSON.parse(JSON.stringify(v)); },
    removeStorageSync(k) { delete storage[k]; }
  };
  const body = 'var skinState = null; var giftState = null; var economyState = null;\n' +
    devSrc + '\n' + cloneSrc + '\n' + skinSrc + '\n' + ecoSrc + '\n' + giftSrc + '\n' +
    'return { createSkinState: createSkinState, sanitizeSkinState: sanitizeSkinState,' +
    ' loadSkinState: loadSkinState, saveSkinState: saveSkinState, devFreshMode: devFreshMode,' +
    ' createGiftState: createGiftState, sanitizeGiftState: sanitizeGiftState,' +
    ' loadGiftState: loadGiftState, saveGiftState: saveGiftState,' +
    ' createEconomyState: createEconomyState, sanitizeEconomyState: sanitizeEconomyState,' +
    ' loadEconomyState: loadEconomyState, saveEconomyState: saveEconomyState,' +
    ' __setSkin: function (s) { skinState = s; }, __setGift: function (s) { giftState = s; },' +
    ' __setEco: function (s) { economyState = s; } };';
  const factory = new Function(
    'SKIN_DEFS', 'SKIN_TEST_UNLOCK_ALL', 'SKIN_KEY', 'GIFT_KEY', 'ECONOMY_KEY',
    'DAILY_FREE_PLAYS', 'DAILY_SHARE_REVIVES', 'DAILY_AD_PLAYS', 'PLAYS_GRANT_VERSION',
    'localDayKey', 'clamp', 'wx', 'nowMs', 'clone', 'isSkinEventLocked',
    body
  );
  const api = factory(
    SKIN_DEFS, false, KEYS.skin, KEYS.gift, KEYS.eco,
    2, 3, 5, 2,
    function () { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); },
    function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); },
    wx,
    function () { return Date.now(); },
    function (o) { return JSON.parse(JSON.stringify(o || {})); },
    function () { return false; }
  );
  api.storage = storage;
  api.writes = writes;
  return api;
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  ← ' + JSON.stringify(extra) : '')); }
}
const ownedOn = (o) => Object.keys(o || {}).filter(k => o[k]).sort().join(',');
// 「一个都不少」：原存档里 owned=true 的皮肤，迁移后必须仍然 true（这是用户红线）
function keptAll(before, after) {
  return Object.keys(before).every(k => !before[k] || after[k] === true);
}

// =====================================================================
// A. 真实玩家（无沙盒键）皮肤不缩水
// =====================================================================
console.log('\n[A] 真实线上玩家 · 皮肤不被收回');

let p = makePlayer({ [KEYS.skin]: { equipped: 'potato', owned: { classic: true, spider: true, bat: true, potato: true }, unlockedAt: {} } });
let s = p.loadSkinState();
ok('老档（4 皮肤全开）：一个都没少', keptAll({ classic: true, spider: true, bat: true, potato: true }, s.owned), ownedOn(s.owned));
ok('老档 equipped=potato 保持', s.equipped === 'potato', s.equipped);

p = makePlayer({ [KEYS.skin]: { equipped: 'bat', owned: { classic: true, spider: false, bat: true, potato: false } } });
s = p.loadSkinState();
ok('只买过蝠侠的档：蝠侠没被收回', s.owned.bat === true, s.owned);
ok('穿戴 bat 保持', s.equipped === 'bat', s.equipped);

p = makePlayer({ [KEYS.skin]: { equipped: 'potato', owned: { classic: true, spider: true, bat: true, potato: true }, skinGrantVersion: 1 } });
s = p.loadSkinState();
ok('带版本号的档原样保留（4 个全在，不白送蛇娘）', ownedOn(s.owned) === 'bat,classic,potato,spider', ownedOn(s.owned));

// 防回归：这条是上一版修的 bug，不能被这次改动放过
p = makePlayer({ [KEYS.skin]: {} });
s = p.loadSkinState();
ok('残缺档 {} 仍只给 classic（防白送回潮）', ownedOn(s.owned) === 'classic', ownedOn(s.owned));

// =====================================================================
// B. 真实玩家番薯不清零
// =====================================================================
console.log('\n[B] 真实线上玩家 · 番薯数量不变');

p = makePlayer({ [KEYS.gift]: { potatoBank: 37, totalEarned: 128, cloudBank: 37, loginStreak: 6, lastLoginDay: '2026-11-14' } });
let g = p.loadGiftState();
ok('potatoBank 37 → 37', g.potatoBank === 37, g.potatoBank);
ok('totalEarned 128 → 128', g.totalEarned === 128, g.totalEarned);
ok('cloudBank 37 → 37（不是 -1，避免结算误算净值）', g.cloudBank === 37, g.cloudBank);

p = makePlayer({ [KEYS.gift]: { potatoBank: 0, totalEarned: 0, cloudBank: 0 } });
g = p.loadGiftState();
ok('番薯 0 颗的玩家仍是 0（不变成负数/NaN）', g.potatoBank === 0 && g.cloudBank === 0, { b: g.potatoBank, c: g.cloudBank });

p = makePlayer({ [KEYS.gift]: {} });
g = p.loadGiftState();
ok('残缺 gift 档不产生 NaN', Number.isFinite(g.potatoBank) && Number.isFinite(g.totalEarned), { b: g.potatoBank, e: g.totalEarned });

// =====================================================================
// C. 真实玩家不写沙盒键 / 三个存档正常写盘
// =====================================================================
console.log('\n[C] 真实线上玩家 · 不碰沙盒键、正常保存进度');

p = makePlayer({ [KEYS.skin]: { equipped: 'classic', owned: { classic: true } }, [KEYS.gift]: { potatoBank: 5 }, [KEYS.eco]: { dailyPlays: 1 } });
ok('无沙盒键时 devFreshMode()=false', p.devFreshMode() === false);

p.__setSkin(p.loadSkinState()); p.saveSkinState();
ok('皮肤存档正常写盘', p.writes.indexOf(KEYS.skin) >= 0, p.writes);
p.__setGift(p.loadGiftState()); p.saveGiftState();
ok('番薯存档正常写盘', p.writes.indexOf(KEYS.gift) >= 0, p.writes);
p.__setEco(p.loadEconomyState()); p.saveEconomyState();
ok('次数存档正常写盘', p.writes.indexOf(KEYS.eco) >= 0, p.writes);
ok('全程没有写过沙盒键', p.writes.indexOf(KEYS.fresh) < 0, p.writes);
ok('番薯写盘后值仍是 5', p.storage[KEYS.gift].potatoBank === 5, p.storage[KEYS.gift]);

// 玩家剩余次数不被强制重置
p = makePlayer({ [KEYS.eco]: { dayKey: 'x', dailyPlays: 1, recoveredPlay: 1, recoverAt: 0, dailyShareRevives: 3, dailyAdPlays: 2, grantVersion: 2 } });
const eco = p.loadEconomyState();
ok('玩家剩余次数 1+1 保留（不被沙盒强制变 2）', eco.dailyPlays === 1 && eco.recoveredPlay === 1, eco);

// =====================================================================
// D. 沙盒只影响本机（有键才生效）
// =====================================================================
console.log('\n[D] 沙盒态 · 只影响本机，不写任何真实存档');

p = makePlayer({ [KEYS.fresh]: '1', [KEYS.skin]: { equipped: 'potato', owned: { classic: true, spider: true, bat: true, potato: true } }, [KEYS.gift]: { potatoBank: 37, cloudBank: 37 } });
s = p.loadSkinState();
ok('沙盒：皮肤只 classic', ownedOn(s.owned) === 'classic', ownedOn(s.owned));
ok('沙盒：穿戴回 classic', s.equipped === 'classic', s.equipped);
g = p.loadGiftState();
ok('沙盒：番薯 0 颗', g.potatoBank === 0, g.potatoBank);
const eco2 = p.loadEconomyState();
ok('沙盒：今日次数 2 次', eco2.dailyPlays === 2, eco2.dailyPlays);
p.__setSkin(s); p.saveSkinState(); p.__setGift(g); p.saveGiftState(); p.__setEco(eco2); p.saveEconomyState();
ok('沙盒：三个存档一个都没写盘', p.writes.length === 0, p.writes);
ok('沙盒：真实皮肤存档原封不动', p.storage[KEYS.skin].owned.potato === true, p.storage[KEYS.skin].owned);
ok('沙盒：真实番薯存档原封不动 37', p.storage[KEYS.gift].potatoBank === 37, p.storage[KEYS.gift].potatoBank);

// 只认 '1'，其他值不生效（防线上残留脏值误触发）
['', '0', 'true', 'yes', 1].forEach(v => {
  const pp = makePlayer({ [KEYS.fresh]: v, [KEYS.skin]: { equipped: 'potato', owned: { classic: true, potato: true } } });
  ok('沙盒键=' + JSON.stringify(v) + ' 不生效（只有 \'1\' 才算）', pp.devFreshMode() === false);
});

// =====================================================================
// E. 番薯账本机制 · 本地 0 不可能覆盖云端真实余额
// =====================================================================
console.log('\n[E] 番薯账本机制 · 本地 0 不可能推上云端');

const syncGiftSrc = slice('function syncGiftToCloud()', '__TOPLEVEL__', 'syncGiftToCloud');
ok('syncGiftToCloud 只落待补队列、不发云调用', syncGiftSrc.indexOf('callFunction') < 0, syncGiftSrc.slice(0, 120));

const flushSrc = slice('function flushGiftOps(cb)', '__TOPLEVEL__', 'flushGiftOps');
ok('flushGiftOps 推的是事件（action/spendId/grantId），不含绝对余额字段',
  flushSrc.indexOf('potatoBank') < 0
  && /var payload = \{ action: op\.action \}/.test(flushSrc)
  && flushSrc.indexOf('payload.spendId') >= 0
  && flushSrc.indexOf('payload.grantId') >= 0);

const settleSrc = slice('function syncPotatoBankAtRunEnd(', '__TOPLEVEL__', 'syncPotatoBankAtRunEnd');
ok('结算对账：cloudBank 未知时先 get 再算净值（不会拿 0 当基准乱扣）',
  /!isFinite\(known\)\s*\|\|\s*known\s*<\s*0/.test(settleSrc) && settleSrc.indexOf("action: 'get'") >= 0);
ok('结算对账：单次补扣/补发有上限（不会一次清空玩家库存）',
  /Math\.min\(20,\s*-net\)/.test(settleSrc) && /Math\.min\(5,\s*net\)/.test(settleSrc));

const initSrc = slice('function initGiftFromCloud(', '__TOPLEVEL__', 'initGiftFromCloud');
ok('启动拉云端：以服务端 potatoBank 覆盖本地镜像', /giftState\.potatoBank\s*=\s*Math\.max\(0,\s*Math\.round\(Number\(payload\.potatoBank\)/.test(initSrc));
ok('启动拉云端：unlockedSkins 回填对线上玩家生效（被沙盒键排除）',
  /Array\.isArray\(payload\.unlockedSkins\)\s*&&\s*!devFreshMode\(\)/.test(initSrc));
ok('启动拉云端：沙盒早退时置 giftCloudReady=true（不写待补队列污染真实档）',
  /if \(devFreshMode\(\)\) \{ giftCloudReady = true; fire\(\); return; \}/.test(initSrc));

// 沙盒键没有任何生产写入点
const writeFresh = (src.match(/(setStorageSync\(\s*DEV_FRESH_KEY|setStorageSync\(\s*'super_tongue_axi_dev_fresh)/g) || []).length;
ok('生产代码里没有任何地方会写入沙盒键（只有你自己手动设）', writeFresh === 0, writeFresh);

console.log('');
if (fail === 0) {
  console.log('=== RELEASE SAFETY PASS (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(0);
}
console.log('=== RELEASE SAFETY FAIL (' + pass + '/' + (pass + fail) + ')，' + fail + ' 项不达标 ===');
process.exit(1);

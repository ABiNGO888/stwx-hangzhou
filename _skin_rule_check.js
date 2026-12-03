// 皮肤获得条件门禁（2026-11-15）
// 需求：① 已解锁的皮肤保持原状态（不得收回）；② 新玩家累计登入 3 天（可不连续）→ 蛛侠；
//       ③ 累计登入 7 天 → 蝠侠；④ 薯王消耗 25 颗黄金番薯购买解锁；
//       ⑤ 皮肤栏位点击时弹出文字说明获得条件。
// 覆盖：静态结构断言 + 用真实源码抽函数跑行为模拟（登录天数累加 / 旧存档迁移 / 新档不白送）。
var fs = require('fs');
var path = require('path');
var dir = __dirname;
var core = fs.readFileSync(path.join(dir, 'runtime/core_runtime.js'), 'utf8');
var render = fs.readFileSync(path.join(dir, 'runtime/render_runtime.js'), 'utf8');

var pass = 0, fail = 0;
function ok(name, cond, why) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (why ? '  ← ' + why : '')); }
}
function grab(src, name) {
  var s = src.indexOf('function ' + name + '(');
  if (s < 0) throw new Error('未找到函数 ' + name);
  var i = src.indexOf('{', s), depth = 0;
  for (; i < src.length; i++) {
    var c = src[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return src.slice(s, i + 1); }
  }
  throw new Error('函数 ' + name + ' 花括号未闭合');
}

console.log('— 1) 解锁定义：累计登入 3 天 / 7 天 / 番薯 25 颗 —');
ok('蛛侠 = 累计登入 3 天（login_days）',
  /id: 'spider'[\s\S]{0,220}unlock: \{ type: 'login_days', days: 3 \}/.test(core), '仍是 login_streak 或天数不对');
ok('蝠侠 = 累计登入 7 天（login_days）',
  /id: 'bat'[\s\S]{0,700}unlock: \{ type: 'login_days', days: 7 \}/.test(core), '注意 bat 定义中间有大段注释，窗口需放宽');
ok('薯王 = 消耗 25 颗黄金番薯',
  /id: 'potato'[\s\S]{0,260}unlock: \{ type: 'golden_potato', cost: 25 \}/.test(core), 'cost 必须为 25');
ok('阿蜥仍默认开放（free）', /id: 'classic'[\s\S]{0,160}unlock: \{ type: 'free' \}/.test(core));

console.log('');
console.log('— 2) 结束测试期全开（否则条件永远不生效）—');
ok('SKIN_TEST_UNLOCK_ALL 已置 false', /var SKIN_TEST_UNLOCK_ALL = false;/.test(core));
ok('仍然保留测试开关（便于回滚，不要删）', /var SKIN_TEST_UNLOCK_ALL = /.test(core));

console.log('');
console.log('— 3) 已解锁皮肤保持原状态（一次性迁移，不收回）—');
ok('存在 SKIN_GRANT_VERSION 发放版本号', /var SKIN_GRANT_VERSION = 1;/.test(core));
ok('新建档带版本号（新玩家只拥有 classic）', /skinGrantVersion: SKIN_GRANT_VERSION/.test(grab(core, 'createSkinState')));
ok('旧存档（无版本号且带 owned 记录）→ 固化当时全部可用皮肤',
  /if \(!isFinite\(Number\(value\.skinGrantVersion\)\) && hasOwnedTrace\) \{[\s\S]{0,260}out\.owned\[gk\] = true;/.test(grab(core, 'sanitizeSkinState')),
  '不迁移会把测试期已解锁的皮肤当场收回');
ok('迁移必须要求 owned 痕迹（残缺/空存档不得白送皮肤）',
  /var hasOwnedTrace = !!value\.owned && typeof value\.owned === 'object'[\s\S]{0,80}Object\.keys\(value\.owned\)\.length > 0/.test(grab(core, 'sanitizeSkinState')),
  '只判版本号缺失会让 {} 这类残缺档把三个皮肤全部白送');
ok('迁移后写入版本号（不会重复授予）', /out\.skinGrantVersion = SKIN_GRANT_VERSION;/.test(grab(core, 'sanitizeSkinState')));
ok('装备逻辑仍要求已拥有（不因迁移放开白穿）',
  /function equipSkin\(id\)[\s\S]{0,240}if \(!ownSkin\(id\)\) return false;/.test(core));

console.log('');
console.log('— 4) 累计登入天数统计（可不连续）—');
ok('存在 markLoginDay', core.indexOf('function markLoginDay()') >= 0);
ok('同一天只计一次（loginDaysMark 去重）', /if \(String\(g\.loginDaysMark \|\| ''\) === today\) return false;/.test(core));
ok('跨天累加（+1 并写 mark）', /g\.loginDays = Math\.max\(1, Math\.round\(Number\(g\.loginDays\) \|\| 0\) \+ 1\);[\s\S]{0,120}g\.loginDaysMark = today;/.test(core));
ok('存在 totalLoginDays 读取器', core.indexOf('function totalLoginDays()') >= 0);
ok('giftState 含 loginDays / loginDaysMark 字段', /loginDays: 0, loginDaysMark: ''/.test(core));
ok('老存档按已连续天数兜底（不会凭空多给）',
  /var loginDaysSafe = hasLoginDays[\s\S]{0,120}: Math\.max\(1, streakSafe\);/.test(core));
ok('启动时计入当天登入', /try \{ markLoginDay\(\); \} catch \(ignoreMarkLoginBoot\)/.test(core));
ok('回到前台也计入（跨天挂后台再回来）', /try \{ markLoginDay\(\); \} catch \(ignoreMarkLogin\)/.test(core));

console.log('');
console.log('— 5) 判定走累计天数而不是连续天数 —');
ok('存在 login_days 分支', /if \(unlock\.type === 'login_days'\) \{/.test(core));
ok('login_days 用 totalLoginDays 判定',
  /if \(unlock\.type === 'login_days'\)[\s\S]{0,300}met: loginDays >= needDays/.test(core));
ok('蛛侠/蝠侠不再用「连续登录」判定',
  !/unlock: \{ type: 'login_streak', days: (3|7) \}/.test(core), '仍残留 login_streak 3/7 天');
ok('卡片动作：达成→解锁，未达成→置灰', /req\.mode === 'login_days' \|\| req\.mode === 'login_streak'/.test(core));

console.log('');
console.log('— 6) 获得条件文案（弹层文案来源）—');
ok('蛛侠/蝠侠文案写明「可不连续」', /累计登入 ' \+ needDays \+ ' 天即可解锁（可不连续）/.test(core));
ok('薯王文案写明消耗颗数与当前持有', /消耗 ' \+ cost \+ ' 颗黄金番薯购买解锁\\n当前持有/.test(core));
ok('卡片带出 conditionText', /conditionText: lockedEvt \?/.test(core));
ok('卡片带出弹层标题', /tipTitle: skinUnlockTipTitle\(def\)/.test(core));

console.log('');
console.log('— 7) 达成即「获得」（不是等玩家再点一次）—');
ok('存在 autoGrantLoginDaysSkins', core.indexOf('function autoGrantLoginDaysSkins()') >= 0);
ok('只处理 login_days 类型（不误发番薯/现场限定皮肤）',
  /if \(!d \|\| !d\.unlock \|\| d\.unlock\.type !== 'login_days'\) continue;/.test(core));
ok('未达门槛不发', /if \(days < need\) continue;/.test(core));
ok('已拥有不重复发', /if \(ownSkin\(d\.id\) \|\| isSkinEventLocked\(d\.id\)\) continue;/.test(core));
ok('发放后写云端台账（延后 1.2 秒，不挤启动帧）', /setTimeout\(sendCloud, 1200\)/.test(core));
ok('启动时调用自动发放', /try \{ autoGrantLoginDaysSkins\(\); \} catch \(ignoreSkinGrantBoot\)/.test(core));
ok('回前台也调用', /try \{ autoGrantLoginDaysSkins\(\); \} catch \(ignoreSkinGrantShow\)/.test(core));

console.log('');
console.log('— 8) 点击弹出说明（皮肤栏位）—');
ok('存在弹层状态 skinUnlockTip', /var skinUnlockTip = \{ title: '', text: '', until: 0 \};/.test(core));
ok('存在 showSkinUnlockTip', core.indexOf('function showSkinUnlockTip(') >= 0);
ok('存在 maybeShowSkinUnlockTip（已拥有不弹）', /function maybeShowSkinUnlockTip\(def\) \{\s*\n\s*if \(!def \|\| ownSkin\(def\.id\)\) return false;/.test(core));
ok('翻卡（rotateSkinWheel）触发弹层', /function rotateSkinWheel\([\s\S]{0,700}maybeShowSkinUnlockTip\(def\);/.test(core));
ok('居中（centerSkinWheelOn）触发弹层', /function centerSkinWheelOn\([\s\S]{0,500}maybeShowSkinUnlockTip\(def\);/.test(core));
ok('跟手拖拽吸附到新卡也触发弹层', /function endSkinWheelDrag\([\s\S]{0,900}maybeShowSkinUnlockTip\(SKIN_DEFS\[skinPanelIndex\]\);/.test(core));
ok('点击未获得皮肤的按钮也弹层', /if \(!ownSkin\(def\.id\)\) \{ showSkinUnlockTip\(def\); return false; \}/.test(core));
ok('每帧下发 skinUnlockTip 给渲染端', /r\.skinUnlockTip = _skinTipRemain > 0/.test(core));

console.log('');
console.log('— 9) 渲染端：弹出字体 —');
ok('存在绘制函数 drawSkinUnlockTipOverlay', render.indexOf('function drawSkinUnlockTipOverlay(') >= 0);
ok('皮肤面板内调用绘制（并传入按钮上沿作为下边界）',
  /drawSkinUnlockTipOverlay\(panel, infoY, infoH, wearBtn\.y - wearBtn\.h \* 0\.5 - 14\);/.test(render));
ok('按 remain 做淡出（不是硬切）', /if \(remain < 0\.5\) alpha = remain \/ 0\.5;/.test(render));
ok('长文案自动折行（不溢出面板）', /wrapTextLines\(para, maxTextW, 2, bodyFont\)/.test(render));
ok('未获得时提示「点击卡片查看获得条件」', /点击卡片查看获得条件/.test(render));
ok('未获得时按钮文案为「查看条件」（不再骗人写「穿戴」）',
  /selected\.owned \? '穿戴' : '查看条件'/.test(render));
ok('浮层不越出面板上沿', /boxTop = Math\.max\(panel\.y \+ 12/.test(render));

console.log('');
console.log('— 10) 薯王：25 颗真实扣除 + 及时补交 —');
ok('购买分支按 unlock.cost 扣（不是硬编码旧值）', /var cost = Math\.max\(1, Math\.round\(Number\(unlock\.cost\) \|\| 1\)\);/.test(core));
ok('扣除走 spendGoldenPotato（本地扣 + 幂等约束）', /if \(!spendGoldenPotato\(cost\)\) \{/.test(core));
ok('番薯不足时不扣、不解锁（提前返回）',
  /if \(!spendGoldenPotato\(cost\)\) \{[\s\S]{0,160}return false;/.test(core));
ok('购买后把净值补进静默队列（避免退出后番薯回滚）',
  /enqueueSilentCloud\(\{ kind: 'bank', stage: 'skin_buy' \}/.test(core));
ok('解锁后仍写云端台账 grant_skin', /grantSkinToCloud\(def\.id\)/.test(core));

console.log('');
console.log('— 11) 行为模拟（真实源码）—');
// 迁移 + 新档
try {
  var skinScope = [
    'var SKIN_TEST_UNLOCK_ALL = false;',
    'var SKIN_GRANT_VERSION = 1;',
    'var SKIN_DEFS = [{id:"classic"},{id:"spider"},{id:"bat"},{id:"potato"},{id:"bainiangzi"},{id:"xiaoqing"}];',
    'function nowMs(){ return 1700000000000; }',
    'function clone(o){ return JSON.parse(JSON.stringify(o)); }',
    grab(core, 'cloneOwnedSkins'),
    grab(core, 'createSkinState'),
    grab(core, 'sanitizeSkinState'),
    'return { createSkinState: createSkinState, sanitizeSkinState: sanitizeSkinState };'
  ].join('\n');
  var skinApi = new Function(skinScope)();

  var fresh = skinApi.createSkinState();
  ok('新玩家：只拥有 classic', fresh.owned.classic === true && fresh.owned.spider === false && fresh.owned.bat === false && fresh.owned.potato === false,
    JSON.stringify(fresh.owned));

  // 旧存档：测试期全开过（owned 全 true，但无 skinGrantVersion）
  var legacy = skinApi.sanitizeSkinState({ equipped: 'bat', owned: { classic: true, spider: true, bat: true, potato: true, bainiangzi: true, xiaoqing: true }, unlockedAt: {} });
  ok('旧存档：已解锁皮肤全部保留', legacy.owned.spider && legacy.owned.bat && legacy.owned.potato && legacy.owned.bainiangzi && legacy.owned.xiaoqing);
  ok('旧存档：穿戴不被打回 classic', legacy.equipped === 'bat');
  ok('旧存档：迁移后打上版本号', legacy.skinGrantVersion === 1);

  // 旧存档但 owned 只有 classic（测试期没穿过皮肤）→ 迁移仍按「当时全开」保留，属于老玩家权益
  var legacy2 = skinApi.sanitizeSkinState({ equipped: 'classic', owned: { classic: true } });
  ok('旧存档（曾全开）：迁移后不收回、全部保留', legacy2.owned.spider && legacy2.owned.bat);

  // 带版本号的新存档：严格按 owned，不额外授予
  var modern = skinApi.sanitizeSkinState({ equipped: 'spider', owned: { classic: true, spider: true }, unlockedAt: {}, skinGrantVersion: 1 });
  ok('新存档：只保留已拥有的（不白送蝠侠/薯王）', modern.owned.spider === true && modern.owned.bat === false && modern.owned.potato === false);
  ok('新存档：重复 sanitize 幂等', JSON.stringify(skinApi.sanitizeSkinState(modern).owned) === JSON.stringify(modern.owned));
} catch (e) {
  ok('皮肤状态行为模拟执行', false, e && e.message);
}

// 累计登录天数
try {
  var giftScope = [
    'var giftState = { loginDays: 0, loginDaysMark: "", loginStreak: 0, lastLoginDay: "" };',
    'var TODAY = "2026-11-15";',
    'function localDayKey(){ return TODAY; }',
    'function refreshGiftState(){ return giftState; }',
    'var saved = 0; function saveGiftState(){ saved++; }',
    grab(core, 'markLoginDay'),
    grab(core, 'totalLoginDays'),
    'return { markLoginDay: markLoginDay, totalLoginDays: totalLoginDays, g: function(){ return giftState; }, s: function(){ return saved; }, setDay: function(d){ TODAY = d; } };'
  ].join('\n');
  var gApi = new Function(giftScope)();

  var r1 = gApi.markLoginDay();
  ok('首次打开：累计 1 天', r1 === true && gApi.g().loginDays === 1);
  var r2 = gApi.markLoginDay();
  ok('同一天再次打开：不重复计数', r2 === false && gApi.g().loginDays === 1);
  gApi.setDay('2026-11-16'); gApi.markLoginDay();
  ok('次日打开：累计 2 天', gApi.g().loginDays === 2);
  gApi.setDay('2026-11-20'); gApi.markLoginDay();   // 中断 3 天（不连续）
  ok('中断后再登入：继续累加（可不连续）', gApi.g().loginDays === 3);
  gApi.setDay('2026-11-25'); gApi.markLoginDay();
  ok('累计 4 天', gApi.totalLoginDays() === 4);
  ok('同日多次调用不写盘', (function () { var before = gApi.s(); gApi.markLoginDay(); return gApi.s() === before; })());
} catch (e) {
  ok('累计登入行为模拟执行', false, e && e.message);
}

// 老存档（无 loginDays）兜底
try {
  var migScope = [
    'function localDayKey(){ return "2026-11-15"; }',
    grab(core, 'sanitizeGiftState'),
    'return sanitizeGiftState;'
  ].join('\n');
  var sanitizeGift = new Function(migScope)();
  var oldSave = sanitizeGift({ loginStreak: 5, lastLoginDay: '2026-11-14' });
  ok('老存档：累计天数按连续天数兜底（5）', oldSave.loginDays === 5, '实际 ' + oldSave.loginDays);
  ok('老存档：当天会再计 1 天（不等同白送）', oldSave.loginDaysMark === '');
  var newSave = sanitizeGift({ loginStreak: 2, loginDays: 9, loginDaysMark: '2026-11-15' });
  ok('新存档：已记录累计天数不被覆盖', newSave.loginDays === 9 && newSave.loginDaysMark === '2026-11-15');
} catch (e) {
  ok('登录天数迁移模拟执行', false, e && e.message);
}

console.log('');
if (fail === 0) console.log('=== SKIN RULE CHECK PASS (' + pass + '/' + (pass + fail) + ') ===');
else console.log('=== SKIN RULE CHECK FAIL (' + pass + ' pass / ' + fail + ' fail) ===');
process.exit(fail === 0 ? 0 : 1);

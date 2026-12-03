/**
 * V5.9.57 验证：左上角 HUD = 当前皮肤立绘 + 皮肤名称（取代微信头像+昵称）
 * 全部从真实源码提取断言，不构造假数据。
 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name); }
}

console.log('=== V5.9.57 左上角皮肤徽章验证 ===');
ok('版本号 V5.9.57 已写入', /V5\.9\.57/.test(game));

// 1. drawCharacterBadge 里优先画皮肤立绘
const badgeStart = render.indexOf('function drawCharacterBadge()');
const badgeSeg = render.slice(badgeStart, badgeStart + 6500);
ok('徽章优先调用 drawSkinPortrait(当前皮肤)', /drawSkinPortrait\(badgeSkin/.test(badgeSeg));
ok('立绘失败回退 drawSkinPortraitFallback', /drawSkinPortraitFallback\(badgeSkin/.test(badgeSeg));
ok('当前皮肤来自 cfg.activeSkin', /cfg\.activeSkin && cfg\.activeSkin\.id/.test(badgeSeg));
ok('无 activeSkin 时兜底 classic/阿蜥', /\{ id: 'classic', name: '阿蜥' \}/.test(badgeSeg));

// 2. 名称文字改为皮肤名，不再是玩家昵称
ok('名称取 cfg.activeSkin.name', /cfg\.activeSkin && cfg\.activeSkin\.name/.test(badgeSeg));
ok('名称兜底阿蜥', /nameText = String\(\(cfg\.activeSkin[\s\S]{0,40}'阿蜥'\)/.test(badgeSeg));
ok('原微信昵称 pName 不再作徽章名称', !/var nameText = pName/.test(badgeSeg));

// 3. 兜底链完整（极端情况仍可显示头像，不留空）
ok('兜底链保留微信头像', /if \(kioskAvatarImg\)/.test(badgeSeg));
ok('兜底链保留角色肖像', /asset && asset\.ready && asset\.image/.test(badgeSeg));
ok('兜底链保留主精灵', /cfg\.sprite\.ready && cfg\.sprite\.manifest/.test(badgeSeg));

// 4. 六个皮肤名映射齐全（core 的 SKIN_DEFS）
const sixNames = ['阿蜥', '蛛侠', '蝠侠', '薯王', '白娘子', '小青'];
sixNames.forEach(n => ok('皮肤名存在: ' + n, new RegExp("name: '" + n + "'").test(core)));

// 5. activeSkin 每帧刷新到渲染层（换皮肤实时生效）
ok('cfg.activeSkin 每帧 = activeSkinDef()', /r\.activeSkin = activeSkinDef\(\)/.test(core));

// 6. 三格番薯 UI 未受影响
ok('三格番薯绘制仍在', /function drawReviveQuotaSlots\(\)/.test(render));
ok('drawTopBar 仍调用三格番薯', /drawCharacterBadge\(\);[\s\S]{0,120}drawReviveQuotaSlots\(\);/.test(render));

console.log('\n=== 结果: ' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

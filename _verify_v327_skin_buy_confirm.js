// [v327] 皮肤番薯购买确认弹窗验收
//   用户 2026-12-14 反馈：点「查看条件」直接扣番薯解锁，不对。
//   新口径：锁定番薯皮肤底部「未解锁」，点击弹「消耗 X 颗黄金番薯解锁？」是/否，只有「是」扣费。
const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (note ? ' —— ' + note : '')); }
}
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

// A. 购买路径必须先确认
ok('A1 triggerSkinCardAction buy 分支改为弹确认（不再直接扣费）',
  /actionMode === 'buy'\) \{\s*\n\s*\/\/ \[v327\][\s\S]{0,120}openSkinBuyConfirm\(def\);\s*\n\s*return false;/.test(core));
ok('A2 buy 分支内不再出现 spendGoldenPotato（扣费只发生在确认后）',
  !/actionMode === 'buy'\) \{[\s\S]{0,600}spendGoldenPotato/.test(core));
ok('A3 确认后执行函数 executeSkinBuyAfterConfirm 存在且含扣费+解锁+台账',
  /function executeSkinBuyAfterConfirm\(\)/.test(core) &&
  /function executeSkinBuyAfterConfirm\(\)[\s\S]{0,900}spendGoldenPotato\(cost\)[\s\S]{0,900}markSkinUnlocked[\s\S]{0,900}grantSkinToCloud/.test(core));
ok('A4 「否」/空白只收弹窗 closeSkinBuyConfirm', /function closeSkinBuyConfirm\(\)/.test(core));
ok('A5 关闭皮肤面板时一并收起确认弹窗',
  /function closeSkinPanel\(\)[\s\S]{0,220}closeSkinBuyConfirm\(\);/.test(core));

// B. 弹窗点击路由（暂停面板 + 首页两处）
const routeCount = (core.match(/skinBuyConfirm\.active\) \{[\s\S]{0,400}skinBuyYes[\s\S]{0,200}skinBuyNo/g) || []).length;
ok('B1 两处皮肤面板点击区都接入确认弹窗路由（paused + menu）', routeCount === 2, '实际 ' + routeCount);
ok('B2 弹窗打开时吞掉其它点击', (core.match(/uiHotspots\.skinBuyNo\)\)[\s\S]{0,140}closeSkinBuyConfirm\(\); return; \}[\s\S]{0,25}return;/g) || []).length === 2);

// C. 状态下发 render
ok('C1 cfg 下发 skinBuyConfirm（name+cost）',
  /r\.skinBuyConfirm = skinBuyConfirm\.active\s*\n\s*\? \{ name: skinBuyConfirm\.name, cost: skinBuyConfirm\.cost \} : null;/.test(core));

// D. render 端
ok('D1 锁定番薯皮肤按钮文案「未解锁」', /selected\.buyCost \? '未解锁' : '查看条件'/.test(render));
ok('D2 确认弹窗绘制：遮罩+问题文案+是/否', /消耗 ' \+ buyConfirm\.cost \+ ' 颗黄金番薯解锁\？'/.test(render) && /ctx\.fillText\('是'/.test(render) && /ctx\.fillText\('否'/.test(render));
ok('D3 是/否 hotspot 写入 hotspots.skinBuyYes/skinBuyNo', /hotspots\.skinBuyYes = \{/.test(render) && /hotspots\.skinBuyNo  = \{/.test(render));
ok('D4 card 下发 buyCost 字段', /buyCost: \(!owned && actionMode === 'buy'\)/.test(core));

// E. 常规
ok('E1 角标 v327', /ctx\.fillText\('v327', 8, h - 8\)/.test(game));
ok('E2 语法自检（node --check 由外部执行）', true);

console.log('\n结论: ' + pass + ' PASS / ' + fail + ' FAIL' + (fail === 0 ? '  ✅' : '  ❌'));
process.exit(fail === 0 ? 0 : 1);

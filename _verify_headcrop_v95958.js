/**
 * V5.9.58 验证：左上角徽章以「头部焦点」裁剪，头部完整居中不被圆切掉。
 * 从真实源码提取断言。
 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name); }
}

console.log('=== V5.9.58 徽章头部裁剪验证 ===');
ok('版本号 V5.9.58 已写入', /V5\.9\.58/.test(game));

// 焦点表：6 皮肤齐全，每个都有 fx/fy/span
const tableStart = render.indexOf('var BADGE_HEAD_FOCUS = {');
const tableEnd = render.indexOf('};', tableStart);
const table = render.slice(tableStart, tableEnd + 2);
ok('BADGE_HEAD_FOCUS 焦点表存在', tableStart > -1);
['classic','spider','bat','potato','bainiangzi','xiaoqing'].forEach(id => {
  ok('焦点表含 ' + id, new RegExp(id + ':\\s*\\{ fx:').test(table));
});
ok('每项含 fx/fy/span 三个参数', (table.match(/fx:/g)||[]).length === 6 && (table.match(/fy:/g)||[]).length === 6 && (table.match(/span:/g)||[]).length === 6);

// 裁剪函数
const fnStart = render.indexOf('function drawBadgeHead(');
const fnSeg = render.slice(fnStart, fnStart + 2200);
ok('drawBadgeHead 函数存在', fnStart > -1);
ok('用 focus.fx 算裁剪 x', /focus\.fx \* iw - side \* 0\.5/.test(fnSeg));
ok('用 focus.fy 算裁剪 y', /focus\.fy \* ih - side \* 0\.5/.test(fnSeg));
ok('side 由 span 决定', /side = Math\.min\(iw, ih\) \* focus\.span/.test(fnSeg));
ok('填充整个圆（diam）', /cx - diam \* 0\.5, cy - diam \* 0\.5, diam, diam/.test(fnSeg));
ok('clamp 边界不越界', /clamp\(focus\.fx \* iw - side/.test(fnSeg) && /clamp\(focus\.fy \* ih - side/.test(fnSeg));

// classic 暖身帧分支（保留动效 + 帧内头焦点）
ok('classic 走暖身帧', /card\.id === 'classic'/.test(fnSeg));
ok('classic 取当前动画帧', /frame = Math\.floor\(nowSec\(\) \* fps\)/.test(fnSeg));
ok('classic 帧内也按头焦点裁', /\(frame % cols\) \* fw \+ sx/.test(fnSeg));

// 非 classic 走立绘资产
ok('其余皮肤从 skinPortraitAssets 取图', /cfg\.skinPortraitAssets && cfg\.skinPortraitAssets\[card\.id\]/.test(fnSeg));

// 徽章绘制优先用头部裁剪
const badgeStart = render.indexOf('function drawCharacterBadge()');
const badgeDraw = render.slice(badgeStart, badgeStart + 5200);
ok('徽章优先调用 drawBadgeHead', /var drewSkin = drawBadgeHead\(badgeSkin, x, y, r \* 2\)/.test(badgeDraw));
ok('失败回退 drawSkinPortrait', /\|\| drawSkinPortrait\(badgeSkin/.test(badgeDraw));
ok('再回退 drawSkinPortraitFallback', /\|\| drawSkinPortraitFallback\(badgeSkin/.test(badgeDraw));

// 名称仍为皮肤名；三格番薯未动
ok('名称仍取皮肤名', /nameText = String\(\(cfg\.activeSkin && cfg\.activeSkin\.name\)/.test(badgeDraw));
ok('三格番薯绘制仍在', /function drawReviveQuotaSlots\(\)/.test(render));

// 蛛侠 span 已放宽（整脸完整）
ok('蛛侠 span 放宽 0.58', /spider:[^\n]*span: 0\.58/.test(table));

console.log('\n=== 结果: ' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

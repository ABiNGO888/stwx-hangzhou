const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name); } }

const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');

console.log('=== V5.9.60 全部皮肤全身照 验证 ===');

// 1. 内容框表存在，5 皮肤齐全，含 x/y/w/h
const boxStart = render.indexOf('var BADGE_FULL_BOX = {');
ok('BADGE_FULL_BOX 表存在', boxStart > -1);
const boxSeg = render.slice(boxStart, boxStart + 700);
['spider', 'bat', 'potato', 'bainiangzi', 'xiaoqing'].forEach(function (id) {
  ok('内容框含 ' + id, new RegExp('\\b' + id + '\\s*:').test(boxSeg));
});
ok('内容框用归一化坐标(/260 /320)', (boxSeg.match(/\/ 260/g) || []).length >= 3 && (boxSeg.match(/\/ 320/g) || []).length >= 3);

// 2. 非 classic 绘制段：按内容框裁 + contain，不再是头部焦点裁剪
const ownIdx = render.indexOf('var own = cfg.skinPortraitAssets');
const ownSeg = render.slice(ownIdx, ownIdx + 1200);
ok('读 BADGE_FULL_BOX', /BADGE_FULL_BOX\[card\.id\]/.test(ownSeg));
ok('按内容框取 sx0/sy0', /sx0 = box\.x \* iw, sy0 = box\.y \* ih/.test(ownSeg));
ok('按内容框取 sw/sh', /sw = Math\.max\(1, box\.w \* iw\), sh = Math\.max\(1, box\.h \* ih\)/.test(ownSeg));
ok('等比 contain（min 缩放）', /fit = Math\.min\(diam \* 0\.96 \/ sw, diam \* 0\.96 \/ sh\)/.test(ownSeg));
ok('居中绘制（cx-dw*0.5）', /cx - dw \* 0\.5, cy - dh \* 0\.5, dw, dh/.test(ownSeg));
ok('留 4% 边距防贴边', /0\.96/.test(ownSeg));
// 关键：非 classic 段不再用头部焦点裁剪
ok('非 classic 段无 focus.span 裁剪', !/focus\.span/.test(ownSeg));
ok('非 classic 段无 focus.fx 裁剪', !/focus\.fx/.test(ownSeg));

// 3. classic 像素全身照分支仍在（V5.9.59）
const ci = render.indexOf("card.id === 'classic'");
const classicSeg = render.slice(ci, ci + 700);
ok('classic 仍用 characterPortrait 整图 cover（未被误改）', /cfg\.characterPortrait/.test(classicSeg) && /Math\.min\(pw, ph\)/.test(classicSeg));

// 4. 其它逻辑未动
ok('三格番薯绘制仍在', /drawReviveQuotaSlots/.test(render));
ok('皮肤名绘制仍在', /cfg\.activeSkin && cfg\.activeSkin\.name/.test(render));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

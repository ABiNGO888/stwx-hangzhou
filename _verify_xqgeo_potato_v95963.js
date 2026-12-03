// V5.9.63 验证：小青「源框整图宽+scale 缩小」头发不切 + 薯王右移置中，从真实源码提取断言
const fs = require('fs');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name); } }

console.log('=== 小青头发修复 ===');
// 小青 override：span 1.0（整图宽）+ scale 0.88 缩小
const ovMatch = render.match(/xiaoqing:\s*\{\s*fx:\s*([\d.]+),\s*fy:\s*([\d.]+),\s*span:\s*([\d.]+),\s*scale:\s*([\d.]+)\s*\}/);
ok('小青 override 含 scale 字段', !!ovMatch);
if (ovMatch) {
  ok('小青 span=1.0（源框整图宽，发辫不被裁）', parseFloat(ovMatch[3]) === 1.0);
  ok('小青 scale=0.88（目标缩小留金底余量）', Math.abs(parseFloat(ovMatch[4]) - 0.88) < 0.001);
  ok('小青 face 中心 fx≈0.50', Math.abs(parseFloat(ovMatch[1]) - 0.50) < 0.001);
}
// 绘制段支持 scale：drawDiam = diam*drawScale 居中
ok('绘制段读取 hf.scale', /var drawScale\s*=\s*Number\(hf\.scale\)/.test(render));
ok('绘制段 drawDiam=diam*drawScale', /var drawDiam\s*=\s*diam\s*\*\s*drawScale/.test(render));
ok('绘制用 drawDiam 居中(cx-drawDiam*0.5)', render.includes('cx - drawDiam * 0.5'));
ok('缺省 scale=1（其余皮肤行为不变）', /Number\(hf\.scale\)\s*>\s*0\s*\?\s*Number\(hf\.scale\)\s*:\s*1/.test(render));

console.log('=== 薯王右移置中 ===');
const potatoMatch = render.match(/potato:\s*\{\s*fx:\s*([\d.]+),\s*fy:\s*([\d.]+),\s*span:\s*([\d.]+)/);
ok('薯王 focus 定义存在', !!potatoMatch);
if (potatoMatch) {
  ok('薯王 fx=0.44（原 0.50，右移置中）', Math.abs(parseFloat(potatoMatch[1]) - 0.44) < 0.001);
  ok('薯王 fy 保持 0.28 未动', Math.abs(parseFloat(potatoMatch[2]) - 0.28) < 0.001);
}

console.log('=== 其余皮肤/阿蜥未受影响 ===');
ok('其余皮肤 span 仍 0.83', /BADGE_HALF_SPAN\s*=\s*0\.83/.test(render));
ok('BADGE_HALF_OVERRIDE 仅小青一项', (render.match(/BADGE_HALF_OVERRIDE\s*=\s*\{[\s\S]*?\};/g) || []).length === 1 &&
   !/BADGE_HALF_OVERRIDE[\s\S]{0,200}potato:/.test(render));
ok('阿蜥 characterPortrait 整图 cover 分支仍在', render.includes('cfg.characterPortrait'));
ok('阿蜥暖身兜底仍在', render.includes('warmupSprite'));

console.log('=== 版本号 ===');
ok('game.js 头部 V5.9.63', game.includes('V5.9.63'));

console.log('\n=== ' + pass + '/' + (pass+fail) + ' PASS ===');
process.exit(fail ? 1 : 0);

// V5.9.64 验证：小青取景回到与白娘子同档（span .83 / scale 1.0），从真实源码断言
const fs = require('fs');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name); } }

console.log('=== 小青与白娘子同档 ===');
const ov = render.match(/xiaoqing:\s*\{\s*fx:\s*([\d.]+),\s*fy:\s*([\d.]+),\s*span:\s*([\d.]+),\s*scale:\s*([\d.]+)\s*\}/);
ok('小青 override 存在', !!ov);
if (ov) {
  ok('小青 span=0.83（与白娘子 BADGE_HALF_SPAN 同档）', parseFloat(ov[3]) === 0.83);
  ok('小青 scale=1.0（撤回 .88 缩小，脸等大）', parseFloat(ov[4]) === 1.0);
  ok('小青 fx=0.50 居中', Math.abs(parseFloat(ov[1]) - 0.50) < 0.001);
  ok('小青 fy=0.30（头顶留圆内）', Math.abs(parseFloat(ov[2]) - 0.30) < 0.001);
}
ok('白娘子无 override（走默认 0.83/1.0）', !/bainiangzi:\s*\{[^}]*scale/.test(render));
ok('BADGE_HALF_SPAN 仍 0.83', /BADGE_HALF_SPAN\s*=\s*0\.83/.test(render));

console.log('=== drawScale 机制保留、缺省=1 ===');
ok('绘制段 drawDiam=diam*drawScale 仍在', /var drawDiam\s*=\s*diam\s*\*\s*drawScale/.test(render));
ok('缺省 scale=1（其余皮肤填满圆不变）', /Number\(hf\.scale\)\s*>\s*0\s*\?\s*Number\(hf\.scale\)\s*:\s*1/.test(render));

console.log('=== 其余皮肤/阿蜥未受影响 ===');
ok('薯王 fx=0.44 右移保持', /potato:\s*\{\s*fx:\s*0\.44/.test(render));
ok('阿蜥 characterPortrait 整图 cover 仍在', render.includes('cfg.characterPortrait'));
ok('BADGE_HALF_OVERRIDE 仅小青一项', !/BADGE_HALF_OVERRIDE[\s\S]{0,200}potato:/.test(render));

console.log('=== 版本号 ===');
ok('game.js 头部 V5.9.64', game.includes('V5.9.64'));

console.log('\n=== ' + pass + '/' + (pass+fail) + ' PASS ===');
process.exit(fail ? 1 : 0);

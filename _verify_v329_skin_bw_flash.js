// [v329] 未获得皮肤黑白化 + 解锁闪白转彩色 + 薯王 50 颗 定案验收
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (note ? ' —— ' + note : '')); }
}

// A. 未获得皮肤黑白化
ok('A1 skinDesaturateBox 用 saturation 混合去饱和', /ctx\.globalCompositeOperation = 'saturation';/.test(render) && /function skinDesaturateBox\(x, y, w, h\)/.test(render));
ok('A2 中央卡：owned=false 时立绘黑白（人物形状）', /if \(card && card\.owned === false\) drawSkinDesatPortrait\(card, cx, cCy, cBoxW, cBoxH\);/.test(render));
ok('A3 侧卡：owned=false 时立绘同样黑白（人物形状）', /if \(card && card\.owned === false\) drawSkinDesatPortrait\(card, previewCx, previewCy, boxW, boxH\);/.test(render));

// B. 闪白过场（峰值盖住线条 → 淡出显露彩色）
ok('B1 闪白曲线（0.10 拉起 / 0.50 峰值 / 0.80 淡出）', /var celFlash = celP < 0\.10 \? celP \/ 0\.10\s*: celP < 0\.50 \? 1\s*: Math\.max\(0, 1 - \(celP - 0\.50\) \/ 0\.30\);/.test(render));
ok('B2 峰值 alpha 0.95（人物剪影盖线条）', /0\.95 \* celFlash/.test(render));
ok('B3 闪白 = 人物形状白剪影（禁矩形 fillRect）', /celLayers\.sil, celDX, celDY, celDW, celDH/.test(render) && !/fillRect\(wheelCx - 56, celCy - 69/.test(render));
ok('B4 过场时长 2.0 秒', /dur: 2\.0/.test(core));
ok('B5 按钮切换点 0.55（闪白中段）', /celBtnP < 0\.55;/.test(render) && /celBtnP >= 0\.55;/.test(render));
ok('B6 黑白与闪白同一文件互斥成立（购买瞬间 owned 置真）', /markSkinUnlocked\(def\.id\);/.test(core) && core.indexOf('markSkinUnlocked(def.id);') < core.indexOf('startSkinCelebrate(def.id);'));

// C. 薯王定价
ok('C1 薯王解锁 50 颗番薯', /id: 'potato',[\s\S]{0,200}unlock: \{ type: 'golden_potato', cost: 50 \}/.test(core));
ok('C2 白娘子 30 颗', /id: 'bainiangzi',[\s\S]{0,400}unlock: \{ type: 'golden_potato', cost: 30 \}/.test(core));
ok('C3 小青 30 颗', /id: 'xiaoqing',[\s\S]{0,400}unlock: \{ type: 'golden_potato', cost: 30 \}/.test(core));

// D. 角标
ok('D1 角标 v329+', /ctx\.fillText\('v3\d\d', 8, h - 8\)/.test(game));

console.log('\n==== v329 结果: ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);

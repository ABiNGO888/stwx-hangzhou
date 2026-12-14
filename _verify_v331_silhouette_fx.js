// [v331] 皮肤解锁特效改「人物剪影」验收：黑白化/轮廓发光/闪白都只作用于人物形状，禁止矩形块
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (note ? ' —— ' + note : '')); }
}

// A. 剪影层缓存
ok('A1 剪影缓存层存在（getSkinPortraitLayers，sil+desat 双离屏）', /function getSkinPortraitLayers\(card\)/.test(render) && /sil: cvS, desat: cvD/.test(render));
ok('A2 白剪影 = source-in 白填充（人物 alpha 形状）', /globalCompositeOperation = 'source-in';[\s\S]{0,80}fillStyle = '#ffffff';/.test(render.slice(render.indexOf('function getSkinPortraitLayers'), render.indexOf('function drawSkinDesatPortrait'))));
ok('A3 灰度版 = saturation 去饱和 + destination-in 裁形（透明区不残留灰块）', /globalCompositeOperation = 'destination-in';[\s\S]{0,80}drawImage\(img, 0, 0, silW, silH\);/.test(render.slice(render.indexOf('function getSkinPortraitLayers'), render.indexOf('function drawSkinDesatPortrait'))));
ok('A6 [v340] 剪影层 640px 长边降采样（面板内存峰值优化，几何仍以 L.iw/L.ih 推导）', /SIL_MAX_SIDE = 640/.test(render) && /iw: silW, ih: silH/.test(render));
ok('A4 缓存按图片对象引用校验（换图自动重建）', /cache\.img === img/.test(render));
ok('A5 离屏创建失败安全退出（不画方块不崩溃）', /catch \(eSilLayer\) \{ return null; \}/.test(render));

// B. 黑白化：人物形状（禁矩形灰块）
ok('B1 drawSkinDesatPortrait 与 drawSkinPortrait 同一套几何公式（逐像素对齐）', /Math\.min\(boxW \/ L\.iw, boxH \/ L\.ih\)/.test(render));
ok('B2 中央卡黑白走剪影缓存', /if \(card && card\.owned === false\) drawSkinDesatPortrait\(card, cx, cCy, cBoxW, cBoxH\);/.test(render));
ok('B3 侧卡黑白走剪影缓存', /drawSkinDesatPortrait\(card, previewCx, previewCy, boxW, boxH\)/.test(render));
ok('B4 黑白化调用点不再叠矩形 skinDesaturateBox（面板内零矩形灰块）', (render.match(/owned === false\) skinDesaturateBox/g) || []).length === 0);
ok('B5 缓存未就绪保持彩色（注释明确不退化方块）', /绝不退化成矩形灰块/.test(render));

// C. 庆祝过场：轮廓发光 + 剪影闪白（禁矩形光/矩形闪白）
ok('C1 轮廓发光 = 白剪影 + 金色 shadowBlur（形状跟随人物轮廓）', /shadowColor = 'rgba\(255,208,92,\.95\)'; ctx\.shadowBlur = 24;/.test(render) && /drawImage\(celLayers\.sil, celDX, celDY, celDW, celDH\)/.test(render));
ok('C2 外层大光晕第二遍（44 blur，更蓬松）', /ctx\.shadowBlur = 44;/.test(render));
ok('C3 径向渐变矩形光晕已删除（createRadialGradient/celGrad 不再存在于庆祝段）', (render.match(/celGrad/g) || []).length === 0);
ok('C4 闪白 = 人物形状白剪影，峰值 alpha 0.95', /0\.95 \* celFlash/.test(render));
ok('C5 旧矩形闪白 fillRect 已删除', !/fillRect\(wheelCx - 56, celCy - 69, 112, 138\)/.test(render));
ok('C6 8 颗上升光点保留（禁 Math.random）', /for \(var spi = 0; spi < 8; spi\+\+\)/.test(render) && !/Math\.random\(\)/.test(render.slice(render.indexOf('v329→v331] 购买庆祝过场'), render.indexOf('v329→v331] 购买庆祝过场') + 1800)));
ok('C7 闪白曲线不变（0.10 拉起 / 0.50 峰值 / 0.80 淡出）', /var celFlash = celP < 0\.10 \? celP \/ 0\.10/.test(render));

// D. 定价不回归
ok('D1 薯王 50 颗', /id: 'potato',[\s\S]{0,200}unlock: \{ type: 'golden_potato', cost: 50 \}/.test(core));
ok('D2 白娘子 30 颗', /id: 'bainiangzi',[\s\S]{0,400}unlock: \{ type: 'golden_potato', cost: 30 \}/.test(core));
ok('D3 小青 30 颗', /id: 'xiaoqing',[\s\S]{0,400}unlock: \{ type: 'golden_potato', cost: 30 \}/.test(core));

// E. 角标
ok('E1 角标 v331+', /ctx\.fillText\('v3\d\d', 8, h - 8\)/.test(game));

console.log('\n==== v331 结果: ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);

const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name); } }

const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

console.log('=== V5.9.59 阿蜥像素头像（全身照、头不裁）验证 ===');

// 1. classic 分支优先读 characterPortrait
const ci = render.indexOf("card.id === 'classic'");
const seg = render.slice(ci, ci + 1400);
ok('classic 分支存在', ci >= 0);
ok('优先取 cfg.characterPortrait', /cfg\.characterPortrait/.test(seg));
ok('校验 ready && image', /pa\.ready && pa\.image/.test(seg));

// 2. 整图 cover：用 min(pw,ph) 正方形、居中，不按 focus.span 裁头
ok('整图 cover（Math.min 取正方形）', /var ps = Math\.min\(pw, ph\)/.test(seg));
ok('居中裁切 psx/psy = (p-ps)*0.5', /psx = \(pw - ps\) \* 0\.5, psy = \(ph - ps\) \* 0\.5/.test(seg));
// 只查主路径（characterPortrait 取图到其 return true），兜底暖身段允许保留 focus.span
const mainPath = seg.slice(seg.indexOf('cfg.characterPortrait'), seg.indexOf('return true'));
ok('主路径无头部 span 裁剪（整图全身照）', !/focus\.span/.test(mainPath));
ok('drawImage 铺满整个 diam', /cx - diam \* 0\.5, cy - diam \* 0\.5, diam, diam/.test(seg));

// 3. 暖身动画降为兜底
ok('暖身图集保留为兜底', /兜底：暖身图集/.test(seg) && /cfg\.warmupSprite/.test(seg));

// 4. 其余 5 皮肤焦点裁剪表仍在
const focusSeg = render.slice(render.indexOf('var BADGE_HEAD_FOCUS'), render.indexOf('var BADGE_HEAD_FOCUS') + 700);
ok('头部焦点表保留', /BADGE_HEAD_FOCUS/.test(focusSeg));
['spider', 'bat', 'potato', 'bainiangzi', 'xiaoqing'].forEach(function (id) {
  ok('焦点表含 ' + id, new RegExp('\\b' + id + '\\s*:').test(focusSeg));
});

// 5. 配置源指向这张像素图
ok('character_ui 肖像 = axi_avatar_pixel.jpg', /image: 'res_ui\/ui\/axi_avatar_pixel\.jpg'/.test(game));

// 6. 其它逻辑未动
ok('三格番薯绘制仍在', /drawReviveQuotaSlots/.test(render));
ok('皮肤名绘制仍在', /当前皮肤名/.test(render) || /badgeSkin\.name/.test(render));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

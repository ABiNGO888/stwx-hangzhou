const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name); } }

const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');

console.log('=== V5.9.61 5皮肤面部居中半身照 验证 ===');

// 1. 半身 span 常量 = 0.83
ok('BADGE_HALF_SPAN 常量存在', /var BADGE_HALF_SPAN = 0\.83/.test(render));
ok('BADGE_FULL_BOX 已删除（无死代码）', !/BADGE_FULL_BOX/.test(render));

// 2. 头部焦点表保留（fx/fy 脸中心）
const tableStart = render.indexOf('var BADGE_HEAD_FOCUS = {');
const table = render.slice(tableStart, tableStart + 700);
ok('BADGE_HEAD_FOCUS 表存在', tableStart > -1);
['classic', 'spider', 'bat', 'potato', 'bainiangzi', 'xiaoqing'].forEach(function (id) {
  ok('焦点表含 ' + id, new RegExp('\\b' + id + '\\s*:').test(table));
});

// 3. 非 classic 段：用半身 span + 焦点裁剪，不再是全身 contain
const ownIdx = render.indexOf('var own = cfg.skinPortraitAssets');
const ownSeg = render.slice(ownIdx, ownIdx + 900);
ok('按半身 span 裁剪', /side = Math\.min\(iw, ih\) \* BADGE_HALF_SPAN/.test(ownSeg));
ok('用脸中心 fx 算 sx', /sx = clamp\(focus\.fx \* iw - side \* 0\.5/.test(ownSeg));
ok('用脸中心 fy 算 sy', /sy = clamp\(focus\.fy \* ih - side \* 0\.5/.test(ownSeg));
ok('clamp 防越界', /Math\.max\(0, iw - side\)/.test(ownSeg) && /Math\.max\(0, ih - side\)/.test(ownSeg));
ok('drawImage 铺满圆', /cx - diam \* 0\.5, cy - diam \* 0\.5, diam, diam/.test(ownSeg));
ok('非 classic 段不再是全身 contain（无 fit）', !/var fit =/.test(ownSeg) && !/box\.w/.test(ownSeg));

// 4. classic 像素图整图 cover 不变（阿蜥不变）
const ci = render.indexOf("card.id === 'classic'");
const classicSeg = render.slice(ci, ci + 700);
ok('阿蜥仍用 characterPortrait 整图 cover（未变）', /cfg\.characterPortrait/.test(classicSeg) && /Math\.min\(pw, ph\)/.test(classicSeg));

// 5. 其它逻辑未动
ok('三格番薯绘制仍在', /drawReviveQuotaSlots/.test(render));
ok('皮肤名绘制仍在', /cfg\.activeSkin && cfg\.activeSkin\.name/.test(render));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

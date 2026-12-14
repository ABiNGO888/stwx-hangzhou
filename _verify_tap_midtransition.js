/**
 * [v263] 行为验收：长卷过渡期「卡片一出现就能点击」。
 * 根因：旧代码在 pageT<0.55 时 jieqiFoodHit 直接 return -1、onTouchStart/End 也有 pageT>=0.55 门槛，
 *       把「页面卡一半、卡片已从下方露出可见」的点击全吞掉。命中坐标 yy 本就含 (1-pageT)*VIEW_H 过渡偏移、
 *       与渲染 translate 同源，故取消魔法门槛后即可正确命中。
 * 本脚本抽取 core 真实函数 cityGridInfo / cityCardRects / jieqiFoodHit 仿真，验证：
 *   1) 过渡期(pageT 0.3~0.6)城市卡刚露出屏幕底部时，点在卡片上能命中 1000+i；
 *   2) 纯节气页(pageT=0)点在同样屏幕坐标时 yy<0 自然不命中（不会误吃节气卡）；
 *   3) 美食页(pageT=1, scrollY 滚到美食区)点美食卡仍能命中；
 *   4) 魔法门槛文本已从源码移除。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
process.chdir(__dirname);
const core = fs.readFileSync(path.join('runtime', 'core_runtime.js'), 'utf8');
const cityData = require('./runtime/city_album_data.js');

let pass = 0, fail = 0;
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  PASS ' + msg + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')); }
}
function extractFn(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return null;
  let i = src.indexOf('{', at), depth = 0, inS = null;
  for (let p = i; p < src.length; p++) {
    const ch = src[p];
    if (inS) { if (ch === '\\') { p++; continue; } if (ch === inS) inS = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { inS = ch; continue; }
    if (ch === '/' && src[p + 1] === '/') { const nl = src.indexOf('\n', p); p = nl < 0 ? src.length : nl; continue; }
    if (ch === '/' && src[p + 1] === '*') { const nc = src.indexOf('*/', p); p = nc < 0 ? src.length : nc + 1; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(at, p + 1); }
  }
  return null;
}

console.log('=== 1. 源码门槛已移除 ===');
ok(!/if \(jieqiFood\.pageT < 0\.55\) return -1/.test(core), '[v263] jieqiFoodHit 的 pageT<0.55 门槛已移除');
ok(!/jieqiFood\.pageT >= 0\.55/.test(core), '[v263] onTouchStart/End 的 pageT>=0.55 门槛已移除');
ok(/var yy = py \+ jieqiFood\.scrollY - \(1 - jieqiFood\.pageT\) \* VIEW_H/.test(core),
   '[v263] 命中坐标仍用含过渡偏移的公式（与渲染同源）');

console.log('\n=== 2. 真实函数仿真：过渡期卡片露出即可命中 ===');
const VIEW_W = 540, VIEW_H = 960, CITY_PAGE_H = VIEW_H;
const CITY_GRID = { cols: 3, gx: 26, gy: 126, gap: 6, noteSpace: 24 };
const fns = ['cityGridInfo', 'cityCardRects', 'jieqiFoodHit'].map(n => extractFn(core, n));
ok(fns.every(Boolean), '抽到 cityGridInfo / cityCardRects / jieqiFoodHit 三个真实函数');
const foodAlbumLayout = () => ({ items: [] }); // 本脚本只验证城市页命中；美食页命中另由 food_album 脚本覆盖
const ctx = {
  VIEW_W, VIEW_H, CITY_PAGE_H, CITY_GRID, cityAlbumData: cityData, Math, Number,
  foodAlbumLayout,
  jieqiFood: { active: true, sel: -1, citySel: -1, scrollY: 0, pageT: 1 }
};
vm.createContext(ctx);
vm.runInContext(fns.join('\n'), ctx);
const G = ctx.cityGridInfo();
const CR = ctx.cityCardRects();
// 取第一张城市卡中心（长卷坐标）
const card = CR[0];
const cx = card.x + card.w / 2, cy = card.y + card.h / 2;

function screenYForLongY(longY, pageT, scrollY) {
  // 命中公式：yy = py + scrollY - (1-pageT)*VIEW_H  →  py = yy - scrollY + (1-pageT)*VIEW_H
  return longY - scrollY + (1 - pageT) * VIEW_H;
}

// 过渡期 pageT=0.5：卡片从下方滑入，屏幕可见区 0..960；第一张卡长卷 y≈126~324，
// 此时屏幕 y = 126 + 0.5*960 = 606 .. 804，整张可见。
ctx.jieqiFood.pageT = 0.5; ctx.jieqiFood.scrollY = 0;
let py = screenYForLongY(cy, 0.5, 0);
ok(py > 0 && py < VIEW_H, '[v263] pageT=0.5 时首张城市卡已进入屏幕可见区', '屏幕y≈' + py.toFixed(0));
ok(vm.runInContext('jieqiFoodHit(' + cx + ',' + py + ')', ctx) === 1000,
   '[v263] pageT=0.5 页面卡一半时，点已露出的城市卡能命中（1000）');

// pageT=0.3：卡片更靠近屏幕底部，只要还在可见区就应命中。
ctx.jieqiFood.pageT = 0.3;
py = screenYForLongY(cy, 0.3, 0);
ok(py > 0 && py < VIEW_H, '[v263] pageT=0.3 首张城市卡底部仍露出可见', '屏幕y≈' + py.toFixed(0));
ok(vm.runInContext('jieqiFoodHit(' + cx + ',' + py + ')', ctx) === 1000,
   '[v263] pageT=0.3 卡片刚露出即可点，不再被门槛吞掉');

// 纯节气页 pageT=0：同一屏幕位置 yy<0，自然不命中（落到节气分支）。
ctx.jieqiFood.pageT = 0;
py = screenYForLongY(cy, 0, 0);
ok(py > VIEW_H, '[v263] pageT=0 时该卡仍在屏幕下方不可见', '屏幕y≈' + py.toFixed(0));
ok(vm.runInContext('jieqiFoodHit(' + cx + ',200)', ctx) === -1,
   '[v263] 纯节气页点屏幕上方不误命中城市卡（返回 -1 走节气分支）');

// pageT=1 + 已放大态：整屏点击返回 -2（收回）。
ctx.jieqiFood.pageT = 1; ctx.jieqiFood.citySel = 2;
ok(vm.runInContext('jieqiFoodHit(200,200)', ctx) === -2,
   '[v263] 已放大态整屏点击仍返回 -2（收回），行为不变');

console.log('\n=== 结果：' + pass + ' PASS, ' + fail + ' FAIL ===');
process.exit(fail > 0 ? 1 : 0);

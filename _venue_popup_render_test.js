// 现场扫码「你已获得 X」弹窗渲染冒烟测试（2026-11-16 复核）
// 用 mock canvas 跑真实的 drawVenueRewardPopup，检查：不抛异常、文字不出卡、窄屏自动缩字号、立绘缺失有兜底。
// 用法：node _venue_popup_render_test.js → 期望「=== VENUE POPUP RENDER PASS ===」
const fs = require('fs');
const vm = require('vm');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) { pass++; console.log('  PASS  ' + n + (d ? '  ' + d : '')); } else { fail++; console.log('  FAIL  ' + n + (d ? '  ' + d : '')); } };

function extractFn(src, name) {
  const a = src.indexOf('function ' + name + '(');
  if (a < 0) throw new Error('no fn ' + name);
  let depth = 0, started = false, i = a;
  for (; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') { depth--; if (started && depth === 0) { i++; break; } }
  }
  return src.slice(a, i);
}

// —— mock canvas：记录每次 fillText（文本 / 当前字号 / x / 实测宽度） ——
function makeCtx(log) {
  const ctx = {
    _font: '10px sans',
    save() {}, restore() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, clip() {},
    fillRect() {}, strokeRect() {}, drawImage() {}, createLinearGradient() { return { addColorStop() {} }; },
    set font(v) { this._font = v; }, get font() { return this._font; },
    set fillStyle(v) {}, get fillStyle() { return '#000'; },
    set strokeStyle(v) {}, get strokeStyle() { return '#000'; },
    set lineWidth(v) {}, get lineWidth() { return 1; },
    set textAlign(v) {}, get textAlign() { return 'left'; },
    set textBaseline(v) {}, get textBaseline() { return 'alphabetic'; },
    set shadowColor(v) {}, set shadowBlur(v) {}, set shadowOffsetY(v) {},
    set globalAlpha(v) {}, get globalAlpha() { return 1; },
    measureText(t) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this._font);
      const size = m ? parseFloat(m[1]) : 10;
      // 中文按 1em、ASCII 按 0.56em 粗估（接近微信真机）
      let w = 0;
      for (const ch of String(t)) w += (ch.charCodeAt(0) > 255 ? 1 : 0.56) * size;
      return { width: w };
    },
    fillText(t, x, y) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this._font);
      const size = m ? parseFloat(m[1]) : 10;
      let w = 0;
      for (const ch of String(t)) w += (ch.charCodeAt(0) > 255 ? 1 : 0.56) * size;
      log.push({ text: String(t), size, x, w, y });
    }
  };
  return ctx;
}

function build(VIEW_W, VIEW_H, portrait) {
  const log = [];
  const ctx = makeCtx(log);
  const sandbox = {
    VIEW_W, VIEW_H, UI_FONT: 'sans-serif', ctx,
    cfg: {
      venueReward: { skinId: 'bainiangzi', skinName: '白娘子', index: 0, count: 1 },
      skinPortraitAssets: { bainiangzi: portrait },
      skinCards: [{ id: 'bainiangzi', accentB: '#8fc9ff' }]
    },
    roundRect(c, x, y, w, h, r) { c.beginPath(); }
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFn(render, 'drawVenueRewardPopup'), sandbox);
  return { sandbox, log };
}

console.log('=== 现场扫码弹窗渲染冒烟 ===');

// ① 常规 iPhone（414 宽）+ 立绘就绪
(function () {
  const b = build(414, 896, { ready: true, failed: false, image: { width: 260, height: 320 } });
  let err = null;
  try { b.sandbox.drawVenueRewardPopup(); } catch (e) { err = e; }
  ok('① 414 宽渲染不抛异常', !err, err ? String(err) : '');
  const cardW = Math.min(414 - 96, 360);
  const name = b.log.find(l => /你已获得/.test(l.text));
  ok('① 有「你已获得」文案', !!name, name ? name.text : '');
  ok('① 主标题未超出卡片', !!name && name.w <= cardW - 28, name ? ('文本宽 ' + name.w.toFixed(1) + ' / 可用 ' + (cardW - 28)) : '');
  ok('① 全部文字在屏幕内', b.log.every(l => l.x - l.w / 2 >= -1 && l.x + l.w / 2 <= 414 + 1));
})();

// ② 窄屏 320（卡宽仅 224）→ 字号必须自动缩小且不出卡
(function () {
  const b = build(320, 568, { ready: true, failed: false, image: { width: 260, height: 320 } });
  let err = null;
  try { b.sandbox.drawVenueRewardPopup(); } catch (e) { err = e; }
  ok('② 320 宽渲染不抛异常', !err, err ? String(err) : '');
  const cardW = Math.min(320 - 96, 360);
  const name = b.log.find(l => /你已获得/.test(l.text));
  ok('② 窄屏自动缩字号', !!name && name.size < 33, name ? ('字号 ' + name.size) : '');
  ok('② 窄屏文字仍在卡内', !!name && name.w <= cardW - 28, name ? ('文本宽 ' + name.w.toFixed(1) + ' / 可用 ' + (cardW - 28)) : '');
  ok('② 窄屏全部文字在屏幕内', b.log.every(l => l.x - l.w / 2 >= -1 && l.x + l.w / 2 <= 320 + 1));
})();

// ③ 立绘未就绪 → 走兜底色块，但要正常出文案（不崩、不空白）
(function () {
  const b = build(414, 896, { ready: false, failed: false, image: null });
  let err = null;
  try { b.sandbox.drawVenueRewardPopup(); } catch (e) { err = e; }
  ok('③ 立绘未就绪不抛异常', !err, err ? String(err) : '');
  ok('③ 立绘未就绪仍有文案', b.log.some(l => /你已获得/.test(l.text)));
})();

// ④ 小青双卡文案
(function () {
  const b = build(414, 896, { ready: true, failed: false, image: { width: 260, height: 320 } });
  b.sandbox.cfg.venueReward = { skinId: 'xiaoqing', skinName: '小青', index: 1, count: 2 };
  let err = null;
  try { b.sandbox.drawVenueRewardPopup(); } catch (e) { err = e; }
  ok('④ 双卡第 2 张不抛异常', !err, err ? String(err) : '');
  ok('④ 双卡显示翻页计数', b.log.some(l => /1\/2|2\/2|点击继续/.test(l.text)));
  ok('④ 双卡文案是小青', b.log.some(l => /你已获得 小青/.test(l.text)));
})();

console.log('\n=== ' + (fail === 0 ? 'VENUE POPUP RENDER PASS' : 'VENUE POPUP RENDER FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
process.exit(fail === 0 ? 0 : 1);

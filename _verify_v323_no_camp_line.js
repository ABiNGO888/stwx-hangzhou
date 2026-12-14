// [v323] 地图段接缝：绿线 + 「第N轮起点据点」竖排字 → 无字「穿越门」光缝
//  用户先要求「绿线取消、什么都不要写」，紧接着定案：
//    「有地图跟地图衔接的那条缝，做一个光效，光缝往两侧流动一些粒子，
//      这条线不要太明显，有点像穿越门的概念。」
//  口径：
//    1) 段与段之间不再出现任何文字（尤其「据点」二字）与策略绿；
//    2) 只留一道很轻的竖缝：呼吸的细芯线 + 向左右散开的粒子（14~16 颗，低画质减半）；
//    3) 粒子必须确定性（sin 哈希相位），禁用 Math.random —— 否则会像雪花噪点；
//    4) 亮度克制：所有 alpha 峰值 ≤ 0.5，不能抢道具与玩家的视觉；
//    5) [v323e 终版定案] 只要有拼接就画光缝，半段拼接也画：缝数 = ceil(倍率-1)，上限 2
//       （×1.5 → 1 条，×2.0 → 1 条，×2.5 → 2 条，×3.0 → 2 条）；平铺接缝 k×wd 与段中间一律不画
//       —— 玩家实测平铺缝落在段中间，会以为「卡了一段 0.5 长度的地图」；
//    6) core 仍下发 firstRoundFinishX / roundBaseDistance（背景逐段平铺要用，别删）。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
}
function extractFn(src, name) {
  const s = src.indexOf('function ' + name + '(');
  if (s < 0) return '';
  let i = src.indexOf('{', s), d = 0;
  for (let p = i; p < src.length; p++) {
    if (src[p] === '{') d++;
    else if (src[p] === '}') { d--; if (d === 0) return src.slice(s, p + 1); }
  }
  return '';
}

const seamSrc = extractFn(render, 'drawPortalSeam');
const markerSrc = extractFn(render, 'drawRoundBoundaryMarker');

console.log('\n== A. 旧绿线/据点字彻底退场 ==');
ok('A1 「轮起点据点」文案已不存在（注释里的历史说明不算）',
  !/据点/.test(render.replace(/\/\/[^\n]*/g, '')));
ok('A2 大面积绿线配色 #32ff73 已不存在', !/#32ff73/i.test(render));
ok('A3 绿线光栅条 rgba(45,255,108) 已不存在', !/rgba\(\s*45\s*,\s*255\s*,\s*108/.test(render));
ok('A4 旧 markerWorldX 变量已不存在', !/markerWorldX/.test(render));
ok('A5 SEGMENT_START_ROUND 常量已移除', !/SEGMENT_START_ROUND/.test(render));
ok('A6 接缝不再绘制任何文字', !/strokeText|fillText/.test(seamSrc + markerSrc));

console.log('\n== B. 新光缝：细、呼吸、无字 ==');
ok('B1 drawPortalSeam 函数存在且有实装', seamSrc.length > 900, 'len=' + seamSrc.length);
ok('B2 芯线宽 2px（细缝，不是宽光带）', /ctx\.fillRect\(px - 1, 0, 2, height\)/.test(seamSrc));
ok('B3 亮度呼吸（sin 驱动）', /Math\.sin\(t \* 1\.7 \+ seedBase\)/.test(seamSrc));
ok('B4 外晕用横向渐变边缘透明（不留硬边）',
  /createLinearGradient\(px - 34, 0, px \+ 34, 0\)/.test(seamSrc) && /rgba\(38,110,255,0\)/.test(seamSrc));
ok('B5 粒子向左右两侧漂移（dir 交替 ±1）', /var dir = \(i % 2 === 0\) \? 1 : -1;/.test(seamSrc));
ok('B6 粒子确定性哈希，未用 Math.random', !/Math\.random/.test(seamSrc) && /function seamRand\(n\)/.test(render));
ok('B7 低画质档粒子减半（20 → 10）', /var count = lowEffects\(\) \? 10 : 20;/.test(seamSrc));

console.log('\n== C. 亮度克制（不能抢戏）+ 冷蓝科幻底色 ==');
(function () {
  // [v323b] 用户定案：底色偏蓝、科幻感（青绿＝草地提示线，被否）
  const rgb = (seamSrc.match(/rgba\((\d+),\s*(\d+),\s*(\d+)/g) || [])
    .map(s => (s.match(/rgba\((\d+),\s*(\d+),\s*(\d+)/) || []).slice(1).map(Number))
    .filter(c => c.length === 3);
  const bad = rgb.filter(c => !(c[2] >= c[1] && c[2] > c[0]));
  // 例外：暗边分离带 rgba(6,18,56) 是「冷暗」而非发光色，允许 B>R 但不要求 B≥G
  const badHard = bad.filter(c => !(c[2] > c[0] && c[1] < c[2]));
  ok('C1 发光色标全部冷蓝（B ≥ G > R），暗边为冷暗',
    rgb.length >= 4 && badHard.length === 0,
    bad.length ? JSON.stringify(bad.slice(0, 2)) : rgb.length + ' 个色标');
  // [v323c] 首版 alpha 太低（芯 0.24~0.42），在明亮夜市背景上完全看不见，玩家实测「没看到光缝」
  ok('C2 暗边分离带存在（亮背景靠它跟画面脱开）', /rgba\(6,18,56,0\.20\)/.test(seamSrc));
  ok('C3 双芯：4px 柔芯 + 2px 亮芯（亮芯峰值 0.52+0.34=0.86）',
    /ctx\.fillRect\(px - 2, 0, 4, height\)/.test(seamSrc) &&
    /rgba\(232,246,255/.test(seamSrc) && /0\.52 \+ 0\.34 \* breathe/.test(seamSrc));
  ok('C4 外晕仍克制（中心峰值 0.34+0.30 ≤ 0.7，总宽 68px）',
    /0\.34 \+ 0\.30 \* breathe/.test(seamSrc) && /ctx\.fillRect\(px - 34, 0, 68, height\)/.test(seamSrc));
  ok('C5 扫描亮带（门在运转的感觉，纯矩形零额外开销）', /var scanY = \(\(t \* 0\.17/.test(seamSrc));
  ok('C6 无 shadowBlur 泛光堆栈（省 GPU）', !/shadowBlur/.test(seamSrc));
  ok('C7 不再残留青绿系配色（G 独大的 rgba 已清零）',
    !/rgba\((?:9[0-9]|1[5-9][0-9]|2[0-9][0-9]),\s*(?:2[0-9][0-9]),\s*1[0-9][0-9]/.test(seamSrc));
})();

console.log('\n== D. 缝只在「段与段拼接处」（v323e 用户终版定案） ==');
// [v323d] 平铺接缝 k×wd 落在段中间（台北 R1=4031、R2=8062），把地图切成奇怪的短块，玩家实测后全删。
// [v323e] 用户终版改口：只要有拼接就画光缝，半段的拼接也要画（floor 改回 ceil）。
ok('D1 平铺接缝 k×wd 已彻底删除（不读背景资产、不按图源宽取缝）',
  !/stageBgAssetFor|k0 = Math\.floor|k \* wd|naturalWidth/.test(markerSrc), 'len=' + markerSrc.length);
ok('D2 缝数 = 拼接处个数 = ceil(倍率-1)，上限 2（半段拼接也画）',
  /Math\.ceil\(multiplier - 1 - 1e-3\)/.test(markerSrc) && /Math\.min\(2,/.test(markerSrc) &&
  !/Math\.floor\(multiplier/.test(markerSrc));
ok('D3 第1轮早退（单段无拼接）', /if \(roundNo <= 1\) return;/.test(markerSrc));
ok('D4 缝位置 = firstRoundFinishX + s × roundBaseDistance（段 i 尾 ↔ 段 i+1 头，含半段）',
  /var wx = baseX \+ s \* baseDistance;/.test(markerSrc));
ok('D5 屏外剪裁 + 呼吸相位由世界坐标推导（滚动不跳相位）',
  /if \(x < -40 \|\| x > VIEW_W \+ 40\) continue;/.test(markerSrc) &&
  /var seed = \(Math\.round\(wx \/ 137\) % 97\) \+ 1;/.test(markerSrc));
ok('D6 两处渲染分支都接上了（编辑器预览 + 正式游戏）',
  (render.match(/drawRoundBoundaryMarker\(focusX\);/g) || []).length === 2);

// 用真实关卡几何实跑：每轮应出现的缝世界坐标（台北关 baseDist=5504、firstX=5600）
(function () {
  const build = new Function('return function(cfg, worldToScreenX, VIEW_W, VIEW_H, frameNowSec, drawPortalSeam){'
    + markerSrc + '\nreturn drawRoundBoundaryMarker;};')();
  function collect(lv) {
    const seen = {};
    const draw = function (x) { seen[Math.round(x + currentFocus)] = 1; };  // worldToScreenX = wx - focusX
    let currentFocus = 0;
    const marker = build({ runtimeLevel: lv, nowSec: () => 0 },
      (wx, fx) => wx - fx, 540, 960, 3.5, draw);
    const finishX = Number(lv.finish && lv.finish.x) || 5600;
    for (let fx = 0; fx <= finishX; fx += 30) { currentFocus = fx; marker(fx); }
    return Object.keys(seen).map(Number).sort((a, b) => a - b);
  }
  const r1 = collect({ height: 960, finish: { x: 5600 }, roundNumber: 1,
    firstRoundFinishX: 5600, roundBaseDistance: 5504, roundLengthMultiplier: 1 });
  ok('D7 第1轮一条缝都没有（单段无拼接）', r1.length === 0, 'seams=' + r1.join(','));
  const r2 = collect({ height: 960, finish: { x: 8352 }, roundNumber: 2,
    firstRoundFinishX: 5600, roundBaseDistance: 5504, roundLengthMultiplier: 1.5 });
  ok('D8 第2轮（正+半段）拼接处 5600 有缝（半段拼接也画）', r2.join(',') === '5600', 'seams=' + r2.join(','));
  const r3 = collect({ height: 960, finish: { x: 11104 }, roundNumber: 3,
    firstRoundFinishX: 5600, roundBaseDistance: 5504, roundLengthMultiplier: 2 });
  ok('D9 第3轮（正·反）拼接处 5600 一条', r3.join(',') === '5600', 'seams=' + r3.join(','));
  const r4 = collect({ height: 960, finish: { x: 13856 }, roundNumber: 4,
    firstRoundFinishX: 5600, roundBaseDistance: 5504, roundLengthMultiplier: 2.5 });
  ok('D10 第4轮（正·反+半段）两条 5600/11104（反段↔半段也画）', r4.join(',') === '5600,11104', 'seams=' + r4.join(','));
  const r5 = collect({ height: 960, finish: { x: 16608 }, roundNumber: 5,
    firstRoundFinishX: 5600, roundBaseDistance: 5504, roundLengthMultiplier: 3 });
  ok('D11 第5轮（正·反·正）两条 5600/11104', r5.join(',') === '5600,11104', 'seams=' + r5.join(','));
  ok('D12 全部缝都落在关卡宽度内，段中间无任何缝',
    r5.every(v => v > 0 && v <= 16608) && r5.indexOf(4031) < 0 && r5.indexOf(8062) < 0);
})();

console.log('\n== E. 光缝实跑（stub canvas，查两侧流向与 NaN） ==');
(function () {
  const src = extractFn(render, 'seamRand') + '\n' + seamSrc;
  const outer = new Function('return function(ctx, lowEffects, half){' + src + '\nreturn drawPortalSeam;};')();
  function run(low) {
    const calls = [];
    const ctxStub = {
      fillStyle: '',
      fillRect: (a, b, c, d) => calls.push([a, b, c, d]),
      save() { }, restore() { },
      createLinearGradient() { return { addColorStop() { } }; }
    };
    const fn = outer(ctxStub, () => low);
    fn(200, 960, 3.5, 1);
    return calls;
  }
  const hi = run(false), lo = run(true);
  // 底光 6 层：2 道暗边 + 外晕 + 柔芯 + 亮芯 + 扫描带
  const BASE_LAYERS = 6;
  ok('E1 高画质 = 6 层底光 + 20 粒子', hi.length === BASE_LAYERS + 20, 'calls=' + hi.length);
  ok('E2 低画质 = 6 层底光 + 10 粒子', lo.length === BASE_LAYERS + 10, 'calls=' + lo.length);
  ok('E3 全部坐标为有限数（无 NaN/Infinity）',
    hi.every(c => c.every(v => typeof v === 'number' && isFinite(v))));
  const px = 200;
  const particles = hi.slice(BASE_LAYERS);
  const left = particles.filter(c => c[0] < px).length;
  const right = particles.filter(c => c[0] > px).length;
  ok('E4 粒子确实向两侧流动（左侧 ' + left + ' / 右侧 ' + right + '）', left >= 6 && right >= 6);
  const ys = particles.map(c => c[1]);
  ok('E5 粒子纵向铺满整条缝（跨度 > 700px）', Math.max.apply(null, ys) - Math.min.apply(null, ys) > 700);
  const xz = particles.map(c => Math.abs(c[0] - px));
  ok('E6 粒子横向逸散距离 < 60px（贴缝，不乱飘）', Math.max.apply(null, xz) < 60, 'max=' + Math.max.apply(null, xz));
})();

console.log('\n== F. 几何数据仍在（背景逐段平铺依赖） ==');
ok('F1 core 仍写 firstRoundFinishX', /targetLevel\.firstRoundFinishX = originalFinishX;/.test(core));
ok('F2 runtimeLevel 仍透传 firstRoundFinishX',
  /runtimeLevel\.firstRoundFinishX = sourceLevel\.firstRoundFinishX/.test(core));
ok('F3 runtimeLevel 仍透传 roundLengthMultiplier（缝数要用）',
  /runtimeLevel\.roundLengthMultiplier = sourceLevel\.roundLengthMultiplier/.test(core));
ok('F4 背景平铺仍读 firstRoundFinishX 作 repeat 起点',
  /var firstFinishX = Number\(cfg\.runtimeLevel\.firstRoundFinishX\);/.test(render));

console.log('\n== G. 换轮白幕与分段编排未被连带改坏 ==');
ok('G1 白幕标题仍拼「第N轮关卡已完成」', /轮关卡已完成/.test(render) && /'第' \+ roundCnNumber/.test(render));
ok('G2 roundCnNumber 仍在', /function roundCnNumber\(value\)/.test(render));
const FNS = ['roundLengthMultiplierFor', 'roundSegmentPlansFor', 'roundMirrorPatternLabelFor',
  'applyRoundMetadata', 'appendRoundPointItems', 'appendRoundRectItems', 'applyRoundStageRules']
  .map(n => extractFn(core, n)).join('\n');
const pre = 'var VIEW_W=540;var progress={round:1};var isDevtools=false;var DEV_ROUND_PREVIEW=0;' +
  'function clone(o){return o===undefined?o:JSON.parse(JSON.stringify(o));}' +
  'function getStoredRoundLayout(){return null;}' +
  'function effectiveLayoutRoundNumber(){return Math.max(1,Math.round(Number(progress.round)||1));}' +
  'function currentRoundNumber(){return effectiveLayoutRoundNumber();}';
const api = new Function(pre + '\n' + FNS +
  '\nreturn {plans:roundSegmentPlansFor,len:roundLengthMultiplierFor,label:roundMirrorPatternLabelFor};')();
ok('G3 倍率表仍是 1/1.5/2/2.5/3/3', [1, 2, 3, 4, 5, 6].map(n => api.len(n)).join('/') === '1/1.5/2/2.5/3/3',
  [1, 2, 3, 4, 5, 6].map(n => api.len(n)).join('/'));
ok('G4 第3轮仍是 正·反', api.plans(3).map(p => (p.mirrored ? 'M' : 'F')).join('') === 'M');
ok('G5 第5轮仍是 正·反·正', api.plans(5).map(p => (p.mirrored ? 'M' : 'F')).join('') === 'MF');
ok('G6 白幕编排行仍是 正 · 反 · 正', api.label(5) === '正 · 反 · 正', api.label(5));

console.log('\n== H. 门禁与版本 ==');
ok('H1 门禁已收录本脚本', /_verify_v323_no_camp_line\.js/.test(fs.readFileSync(path.join(ROOT, '_preflight_publish.js'), 'utf8')));
ok('H2 角标为三位版本号', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));
ok('H3 角标 ≥ v323（光缝改动所在版本起，后续版本不回退）',
  (function () {
    const m = game.match(/ctx\.fillText\('v(\d+)', 8, h - 8\)/);
    return !!m && Number(m[1]) >= 323;
  })(), (game.match(/ctx\.fillText\('v(\d+)', 8, h - 8\)/) || [])[1]);
ok('H4 预览开关仍默认关闭', /var DEV_ROUND_PREVIEW = 0;/.test(core));

console.log('\n================ ' + pass + ' PASS / ' + fail + ' FAIL ================');
process.exit(fail ? 1 : 0);

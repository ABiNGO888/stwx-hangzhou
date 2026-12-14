/* [v318] 轮次长度重设 + 分段镜像编排
 *
 * 需求（2026-12-14 12:46）：
 *   1) 长度：第1轮1.0 / 第2轮1.5 / 第3轮2.0 / 第4轮2.5 / 第5轮起3.0（3 倍封顶）
 *   2) 拉到 2 倍时追加段「反过来」：由后往前镜像；到 3 倍时第三段再正向 → 正·反·正
 *   3) 开发者工具里能直接玩到 3 倍长度（DEV_ROUND_PREVIEW）
 * 本脚本除源码断言外，会用真实 core 函数切片在假关卡上实跑几何结果。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? '  → ' + extra : '')); }
}

function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let i = src.indexOf('{', start), depth = 0;
  for (let p = i; p < src.length; p++) {
    if (src[p] === '{') depth++;
    else if (src[p] === '}') { depth--; if (depth === 0) return src.slice(start, p + 1); }
  }
  return '';
}

console.log('== A. 源码：长度公式与镜像通路 ==');
ok('A1 长度改为 3 倍封顶', /return Math\.min\(3, 1 \+ \(roundNo - 1\) \* 0\.5\);/.test(core));
ok('A2 分段计划函数已定义', /function roundSegmentPlansFor\(roundNo\)/.test(core));
ok('A3 偶段镜像（仅整段镜像）', /mirrored: segmentNo % 2 === 0 && ratio >= 0\.999/.test(core));
ok('A4 追加段按 plans 循环（不再 while 死写正向）',
  /for \(var pi = 0; pi < segmentPlans\.length; pi\+\+\)/.test(core) &&
  /var mirror = !!plan\.mirrored;/.test(core));
ok('A5 点道具镜像映射', /copy\.x = Math\.round\(destStart \+ \(mirrored \? \(sourceLength - local\) : local\)\);/.test(core));
ok('A6 矩形镜像映射（宽度不变）',
  /var placedStart = mirrored \? \(destStart \+ \(sourceLength - localEnd\)\) : \(destStart \+ localStart\);/.test(core));
ok('A7 镜像段风区 forceX 反号', /if \(mirrored && Object\.prototype\.hasOwnProperty\.call\(copy, 'forceX'\)\) copy\.forceX = -Number\(copy\.forceX \|\| 0\) \|\| 0;/.test(core));
ok('A8 applyRoundStageRules 用预览轮次算几何', /var roundNo = effectiveLayoutRoundNumber\(\);/.test(core));

console.log('\n== B. 预览开关只在 IDE 生效 ==');
ok('B1 DEV_ROUND_PREVIEW 常量已加', /var DEV_ROUND_PREVIEW = \d+;/.test(core));
ok('B2 devRoundPreviewNumber 先判 isDevtools', /function devRoundPreviewNumber\(\) \{\s*\n\s*if \(!isDevtools\) return 0;/.test(core));
ok('B3 预览不影响真实轮次与计分解锁',
  !/function currentRoundNumber\(\) \{[\s\S]{0,200}DEV_ROUND_PREVIEW/.test(core) &&
  !/function roundPhysicsSpeedMultiplierFor\(roundNo\) \{[\s\S]{0,200}DEV_ROUND_PREVIEW/.test(core) &&
  !/function roundScoreMultiplierFor\(roundNo\) \{[\s\S]{0,200}DEV_ROUND_PREVIEW/.test(core));
// [v322] 日志升级：[round-preview] → [地图]，且预览覆盖真实轮次时标【预览覆盖】
ok('B4 开跑打一行本轮地图摘要日志', /'\[地图\] 第' \+ layoutRoundNo \+ '轮 · 长度 ×'/.test(core));
ok('B4b 预览与真实轮次不一致时标【预览覆盖】', /【预览覆盖】真实轮次是第/.test(core));

console.log('\n== C. 白幕：3 倍兜底 + 地图编排第三行 ==');
ok('C1 render 兜底公式同步 3 倍封顶', /Math\.min\(3, 1 \+ \(nextRound - 1\) \* 0\.5\)/.test(render));
ok('C2 core 下发 nextRoundMirrorPattern', /portalTransitionState\.nextRoundMirrorPattern = roundMirrorPatternLabelFor\(nextRound\);/.test(core));
ok('C3 普通穿越清掉 mirror 字段', (core.match(/portalTransitionState\.nextRoundMirrorPattern = '';/g) || []).length >= 2);
ok('C4 第三行「地图编排：正·反·正」由 state 驱动',
  /var mirrorLabel = String\(state\.nextRoundMirrorPattern \|\| ''\);/.test(render) &&
  /'地图编排：' \+ mirrorLabel/.test(render));
ok('C5 结算页长度文案也同步封顶', /Math\.min\(3, 1 \+ Math\.max\(0, upcomingRound - 1\) \* 0\.5\)/.test(render));

console.log('\n== D. 实跑：倍率表 / 分段计划 / 编排文案 ==');
const PRELUDE = `
var VIEW_W = 540;
var progress = { round: 1 };
var isDevtools = true;
var DEV_ROUND_PREVIEW = 0;
var runtimeLevel = null;
function clone(o) { return o === undefined ? o : JSON.parse(JSON.stringify(o)); }
function normalizeLevel(o) { return o; }
function getStoredRoundLayout() { return null; }
`;
const FNS = ['currentRoundNumber', 'devRoundPreviewNumber', 'effectiveLayoutRoundNumber',
  'roundLengthMultiplierFor', 'roundSegmentPlansFor', 'roundMirrorPatternLabelFor',
  'applyRoundMetadata', 'appendRoundPointItems', 'appendRoundRectItems', 'applyRoundStageRules']
  .map((n) => extractFn(core, n)).filter(Boolean).join('\n');
ok('D0 函数切片成功（10 个）', FNS.split('\nfunction ').length === 10, 'chunks=' + FNS.split('\nfunction ').length);

function build(preview, devtools, realRound) {
  const pre = PRELUDE.replace('var DEV_ROUND_PREVIEW = 0;', 'var DEV_ROUND_PREVIEW = ' + preview + ';')
    .replace('var isDevtools = true;', 'var isDevtools = ' + (devtools ? 'true' : 'false') + ';')
    .replace('var progress = { round: 1 };', 'var progress = { round: ' + realRound + ' };');
  return new Function(pre + '\n' + FNS + `
    return { len: roundLengthMultiplierFor, plans: roundSegmentPlansFor, label: roundMirrorPatternLabelFor,
             effective: effectiveLayoutRoundNumber, apply: applyRoundStageRules, real: currentRoundNumber };`)();
}

const api = build(0, true, 1);

// 长度表：1.0 / 1.5 / 2.0 / 2.5 / 3.0 / 3.0
const wantLen = { 1: 1, 2: 1.5, 3: 2, 4: 2.5, 5: 3, 6: 3, 9: 3, 20: 3 };
let lenOk = true, lenDetail = [];
for (const k in wantLen) {
  const got = api.len(Number(k));
  if (got !== wantLen[k]) { lenOk = false; lenDetail.push(k + '→' + got); }
}
ok('D1 长度表 1.0/1.5/2.0/2.5/3.0 且第5轮起封顶', lenOk, lenDetail.join(','));

// 分段计划
const p2 = api.plans(2), p3 = api.plans(3), p4 = api.plans(4), p5 = api.plans(5);
ok('D2 第2轮 1.5 → 1 个半段、正向', p2.length === 1 && p2[0].lengthRatio === 0.5 && p2[0].mirrored === false,
  JSON.stringify(p2));
ok('D3 第3轮 2.0 → 1 个镜像整段', p3.length === 1 && p3[0].lengthRatio === 1 && p3[0].mirrored === true,
  JSON.stringify(p3));
ok('D4 第4轮 2.5 → 镜像整段 + 正向半段', p4.length === 2 && p4[0].mirrored === true && p4[1].mirrored === false && p4[1].lengthRatio === 0.5,
  JSON.stringify(p4));
ok('D5 第5轮 3.0 → 镜像 + 正向（正·反·正）', p5.length === 2 && p5[0].mirrored === true && p5[1].mirrored === false && p5[1].lengthRatio === 1,
  JSON.stringify(p5));

// 编排文案
ok('D6 第1/2轮无镜像 → 文案为空', api.label(1) === '' && api.label(2) === '', api.label(1) + '|' + api.label(2));
ok('D7 第3轮文案 正·反', api.label(3) === '正 · 反', api.label(3));
// [v321] 第4轮第三段只有半程，label 现在写成「正(半)」，与几何一致
ok('D8 第4轮标末段半程、第5轮全整段', api.label(4) === '正 · 反 · 正(半)' && api.label(5) === '正 · 反 · 正', api.label(4) + '|' + api.label(5));
ok('D9 第9轮仍 正·反·正（封顶后不增长）', api.label(9) === '正 · 反 · 正', api.label(9));

console.log('\n== E. 实跑：几何结果（假关卡 2000px 基础长度）==');
function makeBase() {
  return {
    start: { x: 0 }, finish: { x: 2000 }, width: 2100,
    anchors: [{ id: 'a1', x: 800, y: 500 }],
    foods: [{ id: 'f1', x: 200, y: 300, points: 10 }, { id: 'f2', x: 1000, y: 300, points: 10 }, { id: 'f3', x: 1900, y: 300, points: 10 }],
    bumpers: [{ id: 'b1', x: 600, y: 400, r: 30, power: 900 }],
    walls: [{ id: 'w1', x: 300, y: 400, w: 100, h: 30 }, { id: 'w2', x: 1500, y: 400, w: 200, h: 30 }],
    windZones: [{ id: 'z1', x: 500, y: 100, w: 400, h: 300, forceX: 60, forceY: -40 }]
  };
}
function run(preview, devtools, realRound) {
  const a = build(preview, devtools, realRound);
  const lv = makeBase();
  const out = a.apply(lv);
  return out || lv;
}
const xs = (arr, idPrefix) => arr.filter((o) => String(o.id).indexOf(idPrefix) === 0).map((o) => o.x).sort((p, q) => p - q);

// 第1轮（预览关、真实1轮）：原样
const r1 = run(0, true, 1);
ok('E1 第1轮不改长度（finish=2000 / width=2100 / 食物3个）',
  r1.finish.x === 2000 && r1.width === 2100 && r1.foods.length === 3,
  'finish=' + r1.finish.x + ' width=' + r1.width + ' foods=' + r1.foods.length);

// 第2轮 1.5：正向半段，食物在 2200（f1 原 x=200 正向平移）
const r2 = run(2, true, 1);
ok('E2 第2轮 finish=3000 width=3100', r2.finish.x === 3000 && r2.width === 3100, r2.finish.x + '/' + r2.width);
ok('E3 第2轮 半段正向：f1 复制到 2200（不是镜像的 4000）', xs(r2.foods, 'f').indexOf(2200) >= 0, JSON.stringify(xs(r2.foods, 'f')));
ok('E4 第2轮 无镜像段（label 空）', api.label(2) === '');

// 第3轮 2.0：镜像整段
const r3 = run(3, true, 1);
ok('E5 第3轮 finish=4000 width=4100', r3.finish.x === 4000 && r3.width === 4100, r3.finish.x + '/' + r3.width);
ok('E6 第3轮 食物 6 个', r3.foods.length === 6, String(r3.foods.length));
const f3xs = xs(r3.foods, 'f');
ok('E7 第3轮 镜像顺序：f3→2100 / f2→3000 / f1→3800',
  f3xs.join(',') === '200,1000,1900,2100,3000,3800', f3xs.join(','));
const w3 = r3.walls.filter((w) => String(w.id).indexOf('w1') === 0).map((w) => w.x + 'x' + w.w);
ok('E8 第3轮 镜像墙 w1→3600 宽仍是 100', w3.indexOf('3600x100') >= 0, w3.join(','));
const z3 = r3.windZones.filter((z) => String(z.id).indexOf('z1') === 0);
ok('E9 第3轮 风区镜像且 forceX 反号', z3.length === 2 && z3[1].x === 3100 && z3[1].w === 400 && z3[1].forceX === -60,
  JSON.stringify(z3));

// 第5轮 3.0：正·反·正
const r5 = run(5, true, 1);
ok('E10 第5轮 finish=6000 width=6100', r5.finish.x === 6000 && r5.width === 6100, r5.finish.x + '/' + r5.width);
ok('E11 第5轮 食物 9 个（3 段）', r5.foods.length === 9, String(r5.foods.length));
const f5xs = xs(r5.foods, 'f');
ok('E12 第5轮 第三段回到正向：f1→4200 且 f3→5900',
  f5xs.join(',') === '200,1000,1900,2100,3000,3800,4200,5000,5900', f5xs.join(','));

// 第4轮 2.5：镜像整段 + 正向半段
const r4 = run(4, true, 1);
ok('E13 第4轮 finish=5000 width=5100', r4.finish.x === 5000 && r4.width === 5100, r4.finish.x + '/' + r4.width);
ok('E14 第4轮 食物 7 个（半段只取 x<1000 的 f1）', r4.foods.length === 7, String(r4.foods.length));
ok('E15 第4轮 半段正向 → f1 到 4200', xs(r4.foods, 'f').indexOf(4200) >= 0, JSON.stringify(r4.foods.map((f) => f.x)));

// 越界检查：mirror 策划的段都必须落在 [0, width]
let inBounds = true;
[r2, r3, r4, r5].forEach((lv) => {
  ['foods', 'walls', 'windZones', 'bumpers', 'anchors'].forEach((k) => {
    (lv[k] || []).forEach((o) => {
      if (o.x < 0 || o.x > lv.width) inBounds = false;
      if (o.w && o.x + o.w > lv.width + 1) inBounds = false;
    });
  });
});
ok('E16 所有追加段道具都落在关内（0 ≤ x ≤ width）', inBounds);

// 预览闸门：真机（isDevtools=false）即使 DEV_ROUND_PREVIEW=5 也不生效
const rDev = run(5, false, 1);
ok('E17 真机忽略预览：仍是第1轮长度', rDev.finish.x === 2000 && rDev.foods.length === 3, rDev.finish.x + '/' + rDev.foods.length);
ok('E18 effectiveLayoutRoundNumber 真机=真实轮次', build(5, false, 3).effective() === 3 && build(5, true, 3).effective() === 5);

// 真轮次（无预览）：第3轮自动 2 倍镜像
const rReal3 = run(0, false, 3);
ok('E19 真实第3轮 → 2 倍镜像（finish=4000）', rReal3.finish.x === 4000 && rReal3.foods.length === 6,
  rReal3.finish.x + '/' + rReal3.foods.length);

console.log('\n== F. 回归 ==');
ok('F1 教学关不参与轮次扩充', /if \(!targetLevel \|\| targetLevel\.isTutorial\) return targetLevel;/.test(core));
ok('F2 关卡未变短（finish 单调推后）', r1.finish.x < r2.finish.x && r2.finish.x < r3.finish.x && r3.finish.x < r4.finish.x && r4.finish.x < r5.finish.x);
ok('F3 编辑器存档布局仍优先（getStoredRoundLayout 未动）', /var storedRoundLayout = getStoredRoundLayout\(targetLevel, roundNo\);/.test(core));
ok('F4 角标为三位版本号', /fillText\('v3\d\d', 8, h - 8\)/.test(game));
ok('F5 换轮白幕仍是「第N轮关卡已完成 / 重生在第N+1轮」',
  /'第' \+ roundCnNumber\(completedRoundNo\) \+ '轮关卡已完成'/.test(render) &&
  /'重生在第' \+ roundCnNumber\(nextRound\) \+ '轮'/.test(render));

console.log('\n==== ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail === 0 ? 0 : 1);

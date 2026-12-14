/* [v211 · 2026-12-12] 关卡内「可吃黄金番薯」出现机制验收。
   需求：随机 25% 概率出现、位置随机、高度以中间与中高为主。
   做法：抽出 core_runtime.js 里真实的 GOLDEN_POTATO_SPAWN_RATE 与 addGoldenSweetPotatoes()，
         用可控 Math.random 真跑，统计出现率、x/y 分布、避障与教学关豁免。*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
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

const fnSrc = extractFn(core, 'addGoldenSweetPotatoes');
const rateMatch = core.match(/var GOLDEN_POTATO_SPAWN_RATE\s*=\s*([0-9.]+)\s*;/);
const RATE = rateMatch ? Number(rateMatch[1]) : NaN;

console.log('=== 1. 源码结构 ===');
ok('[v211] 存在 GOLDEN_POTATO_SPAWN_RATE 常量', !!rateMatch, 'rate=' + RATE);
ok('[v211/v225] 概率常量=0.25（25%）', RATE === 0.25);
ok('[v211] 抽出真实 addGoldenSweetPotatoes 函数', !!fnSrc);
ok('[v211] 概率门用 Math.random() >= GOLDEN_POTATO_SPAWN_RATE 拦截',
  /Math\.random\(\)\s*>=\s*GOLDEN_POTATO_SPAWN_RATE/.test(fnSrc));
ok('[v211] x 沿地图全长随机（0.12~0.88 带宽）',
  /W\s*\*\s*\(\s*0\.12\s*\+\s*Math\.random\(\)\s*\*\s*0\.76\s*\)/.test(fnSrc));
ok('[v211] y 以中段为重心（三次随机取最小、0.30~0.73）',
  /Math\.min\(yA,\s*yB,\s*yC\)/.test(fnSrc) && /0\.43\s*\+\s*0\.30/.test(fnSrc));
ok('[v211] 保留墙/弹床/终点/起点避障',
  /routeSpotIsClear/.test(fnSrc) && /w\.x - 44/.test(fnSrc) && /bumpers/.test(fnSrc)
  && /finish\.x - 120/.test(fnSrc) && /start\.x,\s*targetLevel\.start\.y/.test(fnSrc));
ok('[v211] 教学关豁免（isTutorial 直接 return）', /targetLevel\.isTutorial/.test(fnSrc));
ok('[v211] 避障失败放弃本局（不强行塞进障碍）', /if \(!placed\) return;/.test(fnSrc));
ok('[v211] 角标 v230', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n=== 2. 真跑：概率 / 位置分布 / 避障 ===');
// 构造一个开阔关卡（无障碍），便于纯统计落点
function mkOpenLevel(width, height) {
  return {
    width: width || 3200, height: height || 960, isTutorial: false,
    foods: [], walls: [], bumpers: [],
    start: { x: 200, y: 800 }, finish: { x: (width || 3200) - 200, y: 800 }
  };
}
function makeCtx(randSeq) {
  const ctrlMath = Object.create(Math);
  ctrlMath.random = () => randSeq.shift();
  const ctx = {
    Math: ctrlMath,
    GOLDEN_POTATO_SPAWN_RATE: RATE,
    GOLDEN_SWEET_POTATO_POINTS: 50,
    dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    console: console
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);
  return ctx;
}
function spawn(seq, lv) {
  const ctx = makeCtx(seq.slice());
  vm.runInContext('addGoldenSweetPotatoes(__lv);', Object.assign(ctx, { __lv: lv }));
  return (lv.foods || []).find(f => f && f.id === 'golden_sweet_potato_route') || null;
}

// —— 概率：用「第一个随机数」控制是否过门；固定一个安全落点序列 ——
let shown = 0, N = 2000;
for (let i = 0; i < N; i++) {
  const gate = (i + 0.5) / N;             // 均匀铺满 [0,1)
  const seq = [gate, 0.5, 0.5, 0.5, 0.5, 0.5]; // 过门后 x=0.12+0.5*0.76=0.5W，y 中段（1 gate + 1 x + 3 y）
  if (spawn(seq, mkOpenLevel())) shown++;
}
const ratio = shown / N;
ok('[v211/v225] 2000 局实测出现率≈25%（±1.5%）',
  Math.abs(ratio - 0.25) < 0.015, '实测=' + (ratio * 100).toFixed(2) + '%');

// —— 概率单调：gate 刚好低于/高于 rate ——
ok('[v211] gate<rate 出现、gate>rate 不出现',
  !!spawn([RATE - 0.001, 0.5, 0.5, 0.5, 0.5, 0.5], mkOpenLevel())
  && !spawn([RATE + 0.001, 0.5, 0.5, 0.5, 0.5, 0.5], mkOpenLevel()));

// —— 位置分布：用真随机跑 600 个出片局，统计 x/y ——
let realSpawn = (function () {
  const ctx = {
    Math: Math, GOLDEN_POTATO_SPAWN_RATE: 1, // 强制每局都过门，纯看落点
    GOLDEN_SWEET_POTATO_POINTS: 50,
    dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), console: console
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);
  return function (lv) {
    vm.runInContext('addGoldenSweetPotatoes(__lv);', Object.assign(ctx, { __lv: lv }));
    return (lv.foods || []).find(f => f && f.id === 'golden_sweet_potato_route') || null;
  };
})();
let xs = [], ys = [];
for (let i = 0; i < 600; i++) {
  const f = realSpawn(mkOpenLevel());
  if (f) { xs.push(f.x); ys.push(f.y); }
}
ok('[v211] 600 局都成功落点（开阔无障碍）', ys.length >= 590, '落点=' + ys.length);
const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
const avgX = xs.reduce((a, b) => a + b, 0) / xs.length;
ok('[v211] x 覆盖地图全长（跨越大跨度）', (maxX - minX) > 3200 * 0.6,
  'x范围=' + Math.round(minX) + '~' + Math.round(maxX));
ok('[v211] x 重心居中≈0.5W', Math.abs(avgX - 1600) < 160, 'avgX=' + Math.round(avgX));
const avgY = ys.reduce((a, b) => a + b, 0) / ys.length;
const yMid = ys.filter(y => y >= 288 && y <= 528).length; // 中间~中高带 0.30H~0.55H
const yLow = ys.filter(y => y > 624).length;              // 贴底 0.65H+
ok('[v211] y 重心在中高/中间带（≈0.42H=403，±40）', Math.abs(avgY - 403) < 40,
  'avgY=' + Math.round(avgY));
ok('[v211] ≥85% 落点在中间与中高带(288~528)', yMid / ys.length >= 0.85,
  '占比=' + (100 * yMid / ys.length).toFixed(1) + '%');
ok('[v211] 贴底(y>624)极少(<3%)', yLow / ys.length < 0.03,
  '占比=' + (100 * yLow / ys.length).toFixed(1) + '%');

// —— 避障：墙正中/弹床/起点附近不放 ——
{
  const lv = mkOpenLevel();
  lv.walls = [{ x: 1500, y: 300, w: 200, h: 200, removed: false }];
  const f = realSpawn(lv);
  if (f) {
    const inWall = f.x >= 1500 - 44 && f.x <= 1700 + 44 && f.y >= 300 - 44 && f.y <= 500 + 44;
    ok('[v211] 不落进墙体范围', !inWall, '落点=' + f.x + ',' + f.y);
  } else ok('[v211] 不落进墙体范围', true, '避障失败放弃本局');
}
{
  const lv = mkOpenLevel();
  lv.bumpers = [{ x: 1600, y: 400, r: 60 }];
  const f = realSpawn(lv);
  if (f) ok('[v211] 不落进弹床半径', Math.hypot(f.x - 1600, f.y - 400) >= 118, '落点=' + f.x + ',' + f.y);
  else ok('[v211] 不落进弹床半径', true, '避障失败放弃本局');
}

// —— 教学关：不出 ——
{
  const lv = mkOpenLevel(); lv.isTutorial = true;
  ok('[v211] 教学关不生成番薯', !spawn([0.1, 0.5, 0.5, 0.5, 0.5, 0.5], lv));
}

// —— 旧槽会被清理（重开一局不残留旧番薯） ——
{
  const lv = mkOpenLevel();
  lv.foods = [{ id: 'golden_sweet_potato_route', kind: 'golden_sweet_potato', x: 999, y: 999 }];
  spawn([RATE + 0.01], lv); // 本局不出
  ok('[v211] 不出局会清掉旧番薯槽（不残留）',
    !lv.foods.some(f => f && f.id === 'golden_sweet_potato_route'));
}

console.log('\n结果：' + pass + '/' + (pass + fail) + ' PASS' + (fail ? '，' + fail + ' FAIL' : '，全部通过'));
process.exit(fail ? 1 : 0);

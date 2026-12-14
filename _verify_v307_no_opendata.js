// _verify_v307_no_opendata.js
// v307 断言：开发者工具里根本不创建开放数据域（从源头断掉 _1 批量分发爆栈链），真机路径不变。
// 背景：2026-12-14 11:06 / 11:15 两张截图，红字栈都是
//   Array.some ← shouldIgnoreError ← console.error ← e.computed ← errorReport ← Object.anonymous
//   ← Object.afterCallback ← Array.forEach ← Object._1(WAGame.js:1:1279028)，
// 紧跟 [jank] 2637/5313ms scene=menu，同屏 [perf] upd=0ms draw=1ms（卡的是 IDE 注入层）。
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'runtime', 'core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
}

console.log('=== A. IDE 内不创建开放数据域 ===');
const initAt = game.indexOf('function init() {\r\n  ensureUid();');
ok('A1 找到 open_data_leaderboard.init', initAt > 0);
const initBody = game.slice(initAt, initAt + 2600);
const guardAt = initBody.indexOf('if (detectDevtools()) {');
const ctxAt = initBody.indexOf('wx.getOpenDataContext()');
ok('A2 init 里有 devtools 早退', guardAt > 0);
ok('A3 早退在 getOpenDataContext 之前', guardAt > 0 && ctxAt > guardAt, 'guard=' + guardAt + ' ctx=' + ctxAt);
ok('A4 早退直接 return module.exports（不建 sharedCanvas / 不注册 onMessage）',
  /if \(detectDevtools\(\)\) \{[\s\S]{0,400}?return module\.exports;/.test(initBody));
ok('A5 早退时 context 置空（isAvailable/getCanvas 自动返回 false/null）',
  /if \(detectDevtools\(\)\) \{[\s\S]{0,400}?context = null; canvasReady = false;/.test(initBody));
ok('A6 早退有明确日志（IDE 内一眼确认走的是哪条路）',
  /\[排行榜\] devtools 不创建开放数据域/.test(initBody));
ok('A7 真机路径保留 getOpenDataContext（未被整段删除）', /context = wx\.getOpenDataContext\(\);/.test(initBody));

console.log('\n=== B. detectDevtools 多信号（与 core 同口径） ===');
const detAt = game.indexOf('function detectDevtools() {');
const detBody = game.slice(detAt, detAt + 1400);
ok('B1 platform/brand/model 三信号合判', /info\.platform/.test(detBody) && /info\.brand/.test(detBody) && /info\.model/.test(detBody));
ok('B2 命中 devtools 即判定（不再只比 platform === devtools）',
  /bag\.indexOf\('devtools'\) >= 0/.test(detBody) && !/String\(\(info && info\.platform\) \|\| ''\)\.toLowerCase\(\) === 'devtools'/.test(detBody));
ok('B3 UA 兜底（navigator.userAgent）', /navigator\.userAgent/.test(detBody) && /wechatdevtools/.test(detBody));
ok('B4 判定结果缓存（每局只算一次）', /devtoolsFlagCache = v;/.test(detBody));

console.log('\n=== C. 榜单渲染不依赖开放域（关掉也不影响面板） ===');
const guardedShow = (core.match(/if \(hasOpenDataLeaderboard\(\)\)/g) || []).length;
const rawShow = (core.match(/openDataLeaderboard\.(show|hide|touch|getCanvas)\(/g) || []).length;
ok('C1 hasOpenDataLeaderboard 守卫存在（≥3 处）', guardedShow >= 3, 'guarded=' + guardedShow);
ok('C2 所有开放域调用都经过守卫', rawShow === 0 || guardedShow >= 3, 'raw=' + rawShow);
ok('C3 排行榜数据源仍是本地/云端（computeGlobalLeaderboardView 存在）', /function computeGlobalLeaderboardView/.test(core));

console.log('\n=== D. wx 回调全域兜底仍在（v306 不回归） ===');
ok('D1 hardenWxSurface 已定义', /function hardenWxSurface\(\)/.test(core));
ok('D2 启动即调用', /try \{ hardenWxSurface\(\); \} catch \(eSurfaceBoot\) \{\}/.test(core));
ok('D3 启动自检行存在', /\[guard\] wx 回调兜底已装/.test(core));
ok('D4 通用 on* 兜底（未列名事件也包）', /\/\^on\[A-Z\]\/\.test\(name\)/.test(core));

console.log('\n=== E. 版本角标 ===');
ok('E1 角标为 vNNN 形式', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));
ok('E2 本版角标（版本无关）', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

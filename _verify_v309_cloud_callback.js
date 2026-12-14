// _verify_v309_cloud_callback.js
// v309 断言：云回调（wx.cloud.callFunction 的 success/fail）必须自带兜底，不许依赖 harden 一定装上。
// 背景：2026-12-14 11:32 打开排行榜 → [云榜] list start → 红字
//   Maximum call stack size exceeded（_1 → forEach → afterCallback → errorReport → shouldIgnoreError）
//   只有 list start、没有 list ok/fail，证明 success 回调内抛错且无人捕获。
//   根因：hardenWxCloudCallbacks 只在启动时调一次，启动瞬间 wx.cloud 常未就绪 → return；
//         即便就绪，基础库把 wx.cloud.callFunction 定义成只读 → 赋值静默失败 → 整运行期裸奔。
'use strict';
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
}
function sliceAround(src, anchor, before, after) {
  const i = src.indexOf(anchor);
  if (i < 0) return '';
  return src.slice(Math.max(0, i - (before || 0)), i + (after || 0));
}

console.log('=== A. hardenWxCloudCallbacks 必须能强制覆盖只读属性 ===');
const hardenBody = sliceAround(core, 'function hardenWxCloudCallbacks', 0, 6000);
ok('A1 普通赋值仍保留（兼容可写环境）',
  /cloud\.callFunction = hardenedCall;/.test(hardenBody));
ok('A2 赋值失败时用 Object.defineProperty 强写',
  /Object\.defineProperty\(cloud, 'callFunction'/.test(hardenBody));
ok('A3 defineProperty 带 writable/configurable',
  /value: hardenedCall, writable: true, configurable: true/.test(hardenBody));
ok('A4 装上时打一行 [guard] 日志（可现场确认）',
  /\[guard\] cloud\.callFunction 回调兜底已装/.test(hardenBody));
ok('A5 装不上时也打一行，明确降级口径',
  /\[guard\] cloud\.callFunction 不可替换/.test(hardenBody));
ok('A6 两行日志各只打一次（去重标志）',
  /wxCloudHardenLogged/.test(core) && /wxCloudHardenFailLogged/.test(core));

console.log('\n=== B. list 云调用：惰性补装 + 回调自兜 ===');
const listBody = sliceAround(core, "name: 'leaderboard',", 900, 1800);
ok('B1 调用前惰性补装 hardenWxCloudCallbacks（幂等）',
  /try \{ hardenWxCloudCallbacks\(\); \} catch \(eHardenBeforeList\)/.test(listBody));
ok('B2 success 内用 try/catch 包 applyCloudLeaderboardResult',
  /try \{[\s\S]{0,120}ok = applyCloudLeaderboardResult\(res\);[\s\S]{0,200}\} catch \(eApply\)/.test(listBody));
ok('B3 捕获后走 reportCaughtError（不冒泡到 afterCallback）',
  /reportCaughtError\('cloud\.list\.apply', eApply\)/.test(listBody));
ok('B4 done(ok) 单独再包一层（渲染/夹取滚动抛错也不外泄）',
  /try \{ done\(ok\); \} catch \(eListDone\)/.test(listBody));
ok('B5 fail 回调也包（failOnce 里可能抛错）',
  /fail: function\(err\) \{[\s\S]{0,120}try \{ failOnce\(err\); \}/.test(listBody));
ok('B6 日志仍在（ok/bad + rows），便于现场判读',
  /\[云榜\] list ' \+ \(ok \? 'ok' : 'bad'\)/.test(listBody));

console.log('\n=== C. 榜单提交（真机路径）同样兜底 ===');
const submitBody = sliceAround(core, 'function sendCloudLeaderboardPayload', 0, 2200);
ok('C1 submit success 内 try/catch 包 apply',
  /try \{[\s\S]{0,120}ok = applyCloudLeaderboardResult\(res\);[\s\S]{0,200}\} catch \(eSubmitApply\)/.test(submitBody));
ok('C2 clearPendingLeaderboardSubmission 也兜（否则待提交包清不掉）',
  /try \{ if \(ok\) clearPendingLeaderboardSubmission\(\); \} catch \(eSubmitClear\)/.test(submitBody));
ok('C3 done(ok) 兜底',
  /try \{ done\(ok\); \} catch \(eSubmitDone\)/.test(submitBody));
ok('C4 IDE 内仍早退不发真云（不回归 v305b）',
  /if \(isDevtools\) \{[\s\S]{0,400}done\(false\);[\s\S]{0,40}return;/.test(submitBody));

console.log('\n=== D. 不回归前两版 ===');
ok('D1 v306 hardenWxSurface 仍在且有启动调用',
  core.indexOf('function hardenWxSurface') > 0 && /try \{ hardenWxSurface\(\); \}/.test(core));
ok('D2 v307 开放域 IDE 早退仍在（game.js）',
  /devtools 不创建开放数据域/.test(game));
ok('D3 v305c 的 IDE 存档/榜单旁路仍在',
  /isSaveBypass = \(fname === 'account' && fact === 'save_progress'\)/.test(core) &&
  /isBoardBypass = \(fname === 'leaderboard' && fact === 'submit'\)/.test(core));

console.log('\n=== E. 角标 ===');
ok('E1 本版角标（版本无关）', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

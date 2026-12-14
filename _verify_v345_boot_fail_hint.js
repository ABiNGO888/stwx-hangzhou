// _verify_v345_boot_fail_hint.js — 云测「卡Loading页」加固验收（v345）
// 背景：第四轮云测 1 台低档机（vivo V2445A）卡 Loading 页失败。此前分包下载失败只无限静默重试，
// 玩家只见进度条不动。v345 加可见逃生口：失败≥3 次显示提示 + 点击屏幕立即重试 + Console 诊断日志。
'use strict';
const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' | ' + extra : '')); }
}
const game = fs.readFileSync('game.js', 'utf8');

ok('A1 失败检测辅助函数存在（required 分包 retry≥1 且未完成且不在加载中）',
  /function getBootFailingPackage\(\)/.test(game) &&
  /!bootSubpackageDone\[name\] && !bootSubpackageLoading\[name\] && \(bootSubpackageRetry\[name\] \|\| 0\) >= 1/.test(game));

ok('A2 加载页可见失败提示（≥3 次，含重试次数文案）',
  /bootFail && bootFail\.count >= 3/.test(game) && /网络异常，资源已重试 ' \+ bootFail\.count \+ ' 次仍未就绪/.test(game));

ok('A3 提示带「点击屏幕立即重试」引导文案',
  /点击屏幕立即重试（后台仍会自动重试）/.test(game));

ok('A4 启动触摸 handler 失败时点击立即重试（不等退避计时器）',
  /if \(getBootFailingPackage\(\)\) \{[\s\S]{0,300}loadOneBootSubpackage\(rn\);/.test(game));

ok('A5 立即重试只作用于未完成且不在加载中的 required 分包',
  /if \(!bootSubpackageDone\[rn\] && !bootSubpackageLoading\[rn\]\) loadOneBootSubpackage\(rn\);/.test(game));

ok('A6 失败分支有 Console 诊断日志（retry 次数 + errMsg）',
  /\[subpackage\] load failed: ' \+ name \+ ' retry#'/.test(game));

const handlerAt = game.indexOf('bootTouchHandler = function(e)');
const kioskAt = game.indexOf('__hzKioskGate.tap(e, canvas); return;', handlerAt);
const failChkAt = game.indexOf('getBootFailingPackage()', handlerAt);
ok('A7 kiosk 现场封面分支仍在触摸 handler 最前（现场确认流程不受影响）',
  handlerAt >= 0 && kioskAt >= 0 && failChkAt > kioskAt,
  'handler=' + handlerAt + ' kiosk=' + kioskAt + ' failChk=' + failChkAt);

ok('A8 跳过动画逻辑保留（失败重试后仍可正常跳过）',
  /bootSkipRequested = true;/.test(game));

ok('V1 角标 ≥v345', /ctx\.fillText\('v(34[5-9]|3[5-9]\d|\d{4})', 8, h - 8\)/.test(game));

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);

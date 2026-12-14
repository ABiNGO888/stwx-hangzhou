/* [v319] console.error 持续夺回 验收
 * 背景：IDE 注入层会在自己的 report 模块加载时重新覆写 console.error，
 * 开机只抢一次会被顶掉 → errorReport → console.error(ide) → shouldIgnoreError → 再进 errorReport 无限递归。
 * 这里验证：①源码确实装了持续夺回；②真机（非 devtools）不跑；③模拟 IDE 反复覆写时能一次不漏地夺回；④60 秒后自动停。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass += 1; console.log('  PASS ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail += 1; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
}

/* —————— A. 源码结构 —————— */
console.log('\n== A. 源码结构 ==');
ok('A1 已新增持续夺回块 keepConsoleErrorGuarded', /\(function keepConsoleErrorGuarded\(\) \{/.test(game));
ok('A2 夺回块在开机拦截块之后（同一次启动内）',
  game.indexOf('keepConsoleErrorGuarded') > game.indexOf('guardedError.__sxGuarded = true'));
ok('A3 用 defineProperty 覆写（与 ide 注入层同手段）',
  /Object\.defineProperty\(console, 'error', \{\s*configurable: true, enumerable: false, writable: true, value: guardedError\s*\}\)/.test(game));
ok('A4 defineProperty 失败退回普通赋值（双保险）', /console\.error = guardedError; \} catch \(ignoreAssignAgain\)/.test(game));
ok('A5 轮询 500ms 一次', /setInterval\(function \(\) \{[\s\S]{0,300}\}, 500\)/.test(game));
ok('A6 60 秒后自动停（120 次）', /ticks >= 120/.test(game) && /clearInterval\(guardTimer\)/.test(game));
ok('A7 真机（非 devtools）直接 return，不跑轮询',
  /try \{ devMode = \(typeof detectDevtools === 'function'\) && detectDevtools\(\); \}[\s\S]{0,120}if \(!devMode\) return;/.test(game));
ok('A8 guardedError 不是函数时安全退出', /if \(typeof guardedError !== 'function'\) return;/.test(game));
ok('A9 夺回成功才计数，最多提示 3 次（不刷屏）', /if \(regained <= 3\) console\.warn/.test(game));
ok('A10 夺回本身全程 try/catch（不会自己抛进 errorReport）',
  /function regain\(\) \{\s*try \{/.test(game) && /catch \(ignoreRegain\)/.test(game));
ok('A11 提示文案用 console.warn 通道（不进 errorReport）', /已从注入层夺回 console\.error/.test(game));

/* —————— B. 实跑模拟 —————— */
console.log('\n== B. 实跑：模拟 IDE 反复覆写 ==');
const startIdx = game.indexOf('(function keepConsoleErrorGuarded() {');
const endMark = '  })();';
const endIdx = game.indexOf(endMark, startIdx);
ok('B0 切片定位成功', startIdx > 0 && endIdx > startIdx, 'start=' + startIdx + ' end=' + endIdx);
const block = game.slice(startIdx, endIdx + endMark.length);

function runReguard(opts) {
  opts = opts || {};
  const logs = [];
  const fakeConsole = {
    error: function ideError() { logs.push('ide-error'); },
    warn: function (m) { logs.push('warn:' + String(m)); }
  };
  const ourGuard = function guardedError() { logs.push('our-error'); };
  let ticker = null, cleared = 0;
  const sandbox = {
    console: fakeConsole,
    guardedError: opts.noGuard ? undefined : ourGuard,
    detectDevtools: function () { return !!opts.dev; },
    setInterval: function (fn, ms) { ticker = { fn: fn, ms: ms }; return 1; },
    clearInterval: function () { cleared += 1; ticker = null; },
    Object: Object
  };
  const fn = new Function('S', 'with(S){' + block + '\n}');
  fn(sandbox);
  return {
    ourGuard: ourGuard,
    logs: logs,
    tick: function (n) {
      for (let i = 0; i < (n || 1); i++) {
        if (opts.ideReclaim && ticker) fakeConsole.error = function ideError2() { logs.push('ide-error'); };
        if (ticker) ticker.fn();
      }
    },
    hasTimer: function () { return !!ticker; },
    timerMs: function () { return ticker && ticker.ms; },
    cleared: function () { return cleared; },
    fakeConsole: fakeConsole
  };
}

// B1 真机：不装定时器
const nonDev = runReguard({ dev: false });
ok('B1 非 devtools → 不启动轮询', nonDev.hasTimer() === false);

// B2 devtools：装了定时器且 500ms
const dev = runReguard({ dev: true });
ok('B2 devtools → 启动轮询且周期 500ms', dev.hasTimer() === true && dev.timerMs() === 500, 'ms=' + dev.timerMs());

// B3 首次 tick：IDE 覆写过 → 夺回
ok('B3 IDE 覆写后 tick 一次即夺回', dev.fakeConsole.error !== dev.ourGuard);
dev.tick(1);
ok('B4 夺回后 console.error 是我们的拦截器', dev.fakeConsole.error === dev.ourGuard);
ok('B5 夺回会打一条 warn（前 3 次）', dev.logs.some(l => l.indexOf('已从注入层夺回') >= 0));

// B6 连续 10 次被覆写 → 10 次夺回
for (let i = 0; i < 10; i++) {
  dev.fakeConsole.error = function ideAgain() {};
  dev.tick(1);
  if (dev.fakeConsole.error !== dev.ourGuard) { ok('B6 第' + (i + 1) + '次复写未夺回', false); break; }
}
ok('B6 连续 10 次被 IDE 覆写→10 次全部夺回', dev.fakeConsole.error === dev.ourGuard);

// B7 没人覆写时不反复打扰（不刷日志）
const before = dev.logs.length;
dev.tick(5);
ok('B7 干净状态下不再刷日志', dev.logs.length === before, '新增=' + (dev.logs.length - before));

// B8 120 次后停表
const many = runReguard({ dev: true });
many.tick(120);
ok('B8 满 120 次自动 clearInterval', many.hasTimer() === false && many.cleared() >= 1);
many.tick(5);
ok('B9 停表后不再 tick', many.hasTimer() === false);

// B10 guardedError 缺失（开机那块没跑）→ 安全不动
const noGuard = runReguard({ dev: true, noGuard: true });
ok('B10 guardedError 缺失 → 不启动轮询', noGuard.hasTimer() === false);

// B11 夺回不会自己抛
let threw = false;
try { dev.fakeConsole.error = function ideAgain2() {}; dev.tick(2); } catch (e) { threw = true; }
ok('B11 夺回过程不抛异常', threw === false);

/* —————— C. 不破坏既有能力 —————— */
console.log('\n== C. 回归 ==');
ok('C1 v318 3 倍镜像仍在', /function roundSegmentPlansFor\(/.test(core) && /Math\.min\(3, 1 \+ \(roundNo - 1\) \* 0\.5\)/.test(core));
ok('C2 v317 换轮白幕仍在', /轮关卡已完成/.test(render) && /重生在第/.test(render));
ok('C3 v314 城市到达即亮仍在', /function markCityVisited\(/.test(core) && /visitedCities/.test(core));
ok('C4 v315 文件系统先探存在仍在', /function editorFsPathExists\(/.test(core));
ok('C5 v316 测试加分通道仍在', /DEV_SCORE_BOOST_TOKEN/.test(core));
ok('C6 v310 云调用统一走 safeCloudCall 仍在', /function safeCloudCall\(/.test(core));

console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

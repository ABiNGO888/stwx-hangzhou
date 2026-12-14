/* [v320] 开发者工具内不再调用 wx.triggerGC 验收
 * 依据：2026-12-14 13:01 截图三次红字里两次紧跟 `[内存] triggerGC 已触发`，
 * 而红字栈底恒为 Object._1 ← Array.forEach ← afterCallback（wx 异步回调分发入口）。
 * triggerGC 是真机显存优化，IDE 内零收益；它在 IDE 内部会进分发通道，内部抛错即触发
 * errorReport 自我递归（红字 + 5 秒卡顿）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass += 1; console.log('  PASS ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail += 1; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
}

/* —————— A. 源码 —————— */
console.log('\n== A. 源码 ==');
const gcStart = core.indexOf('function triggerGCSoon()');
const gcEnd = core.indexOf('function startDeferredImageBatch', gcStart);
const gcBlock = core.slice(gcStart, gcEnd);
ok('A0 triggerGCSoon 切片成功', gcStart > 0 && gcEnd > gcStart, 'len=' + gcBlock.length);
ok('A1 IDE 判定在 wx.triggerGC() 之前', gcBlock.indexOf("(typeof isDevtools !== 'undefined' && isDevtools) || isDevtoolsRuntime()") < gcBlock.indexOf('wx.triggerGC()'));
ok('A2 判定用多信号版 isDevtools（v305c 教训）', /typeof isDevtools !== 'undefined' && isDevtools/.test(gcBlock));
ok('A3 isDevtoolsRuntime 作为第二判据保留', /isDevtoolsRuntime\(\)/.test(gcBlock));
ok('A4 跳过分支带 return（不会继续调下去）', /catch \(eGCSkipLog\) \{\}\s+return;/.test(gcBlock));
ok('A5 真机分支仍保留 wx.triggerGC()', /wx\.triggerGC\(\);\s*try \{ console\.log\('\[内存\] triggerGC 已触发/.test(gcBlock.replace(/\n\s*/g, ' ')));
ok('A6 整段仍在 try/catch 内（同步抛出接住）', /try \{\s*if \(typeof wx !== 'undefined' && wx\.triggerGC\) \{/.test(gcBlock));
ok('A7 300ms 去抖未被动过', /_gcTriggerTimer\) return;/.test(gcBlock) && /\}, 300\);/.test(gcBlock));
ok('A8 跳过时有明确日志（下次截图可判读）', /triggerGC 跳过（开发者工具不调/.test(gcBlock));

/* —————— B. 实跑 triggerGCSoon（假 wx / 假 setTimeout） —————— */
console.log('\n== B. 实跑 triggerGCSoon ==');
const prelude = [
  'function isDevtoolsRuntime(){ return S.isDevtoolsRuntimeFlag; }',
  'var isDevtools = false;'
].join('\n');
const body = core.slice(core.indexOf('var _gcTriggerTimer = 0;'), core.indexOf('function startDeferredImageBatch'));

function runGC(opts) {
  const calls = { triggerGC: 0, logs: [] };
  const sandbox = {
    console: { log: function (m) { calls.logs.push(String(m)); } },
    wx: { triggerGC: function () { calls.triggerGC += 1; } },
    setTimeout: function (fn) { sandbox.__tick = fn; return 1; },
    isDevtoolsRuntimeFlag: !!opts.legacyDevtools,
    S: { isDevtoolsRuntimeFlag: !!opts.legacyDevtools }
  };
  // isDevtools 是模块级 var，这里用函数内声明替换（与源码同语义）
  const src = 'var isDevtools = ' + (!!opts.multiSignal) + ';\n' + prelude.replace('var isDevtools = false;', '') + '\n' + body + '\nreturn { triggerGCSoon: triggerGCSoon, hasTimer: function(){ return !!_gcTriggerTimer; } };';
  const api = new Function('S', 'console', 'wx', 'setTimeout', 'with(S){' + src + '}')(sandbox, sandbox.console, sandbox.wx, sandbox.setTimeout);
  return { api: api, calls: calls, fire: function () { if (sandbox.__tick) sandbox.__tick(); } };
}

// B1 开发者工具（多信号命中）→ 不调 triggerGC
const dev = runGC({ multiSignal: true });
dev.api.triggerGCSoon();
dev.fire();
ok('B1 devtools(=isDevtools) 下不调用 wx.triggerGC', dev.calls.triggerGC === 0, 'calls=' + dev.calls.triggerGC);
ok('B2 会打「跳过」日志，便于截图判读', dev.calls.logs.some(l => l.indexOf('triggerGC 跳过') >= 0));

// B3 设备模拟器漏判场景（multiSignal=false 但 isDevtoolsRuntime=true）→ 也不调
const legacy = runGC({ multiSignal: false, legacyDevtools: true });
legacy.api.triggerGCSoon();
legacy.fire();
ok('B3 仅 isDevtoolsRuntime 命中也不调用', legacy.calls.triggerGC === 0, 'calls=' + legacy.calls.triggerGC);

// B4 真机 → 正常调用且打「已触发」
const real = runGC({ multiSignal: false, legacyDevtools: false });
real.api.triggerGCSoon();
real.fire();
ok('B4 真机照常调用 triggerGC 一次', real.calls.triggerGC === 1, 'calls=' + real.calls.triggerGC);
ok('B5 真机打「已触发」日志', real.calls.logs.some(l => l.indexOf('triggerGC 已触发') >= 0));

// B6 去抖仍然生效（连续调用只排一次）
const deb = runGC({ multiSignal: false });
deb.api.triggerGCSoon();
deb.api.triggerGCSoon();
deb.api.triggerGCSoon();
ok('B7 300ms 去抖：连续三次只排一个定时器', deb.api.hasTimer() === true);
deb.fire();
ok('B8 去抖合并后只调一次 triggerGC', deb.calls.triggerGC === 1, 'calls=' + deb.calls.triggerGC);

/* —————— C. 回归 —————— */
console.log('\n== C. 回归 ==');
ok('C1 v319 console.error 持续夺回仍在', /keepConsoleErrorGuarded/.test(game));
ok('C2 v318 3 倍镜像仍在', /Math\.min\(3, 1 \+ \(roundNo - 1\) \* 0\.5\)/.test(core));
ok('C3 v317 换轮白幕仍在', /轮关卡已完成/.test(fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8')));
ok('C4 v316 测试加分通道仍在', /DEV_SCORE_BOOST_TOKEN/.test(core));
ok('C5 v315 文件系统先探存在仍在', /function editorFsPathExists\(/.test(core));
ok('C6 releaseImageAsset 仍会触发 triggerGCSoon（真机内存路径未断）', /if \(freed > 0\) triggerGCSoon\(\);/.test(core));

console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

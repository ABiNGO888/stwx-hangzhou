/**
 * 运行时级验证：真正加载 game.js 内的 monetization_config 模块，
 * 拿到它的导出对象，再用「真实导出值」跑 resolveRewardedAdUnitId / showRewardedAd 的分发。
 * 目的：排除「静态真值表全绿，但运行时模块导出值不对」的盲区。
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = __dirname;
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'runtime', 'core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name + (extra ? '  -> ' + extra : '')); } }

// ---- 1. 精确抠出 "./monetization_config" 模块的 factory 函数体并实际执行 ----
const startMarker = '"./monetization_config": function (require, module, exports) {';
const s = game.indexOf(startMarker);
ok('找到 monetization_config 模块定义', s >= 0);
if (s < 0) { console.log('=== ' + pass + '/' + (pass + fail) + ' ==='); process.exit(1); }

// 从 module.exports = { 开始，做括号配平找到对象结束
const bodyStart = game.indexOf('module.exports', s);
let i = game.indexOf('{', bodyStart), depth = 0, end = -1, inStr = null, esc = false;
for (; i < game.length; i++) {
  const c = game[i];
  if (inStr) {
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === inStr) inStr = null;
    continue;
  }
  if (c === "'" || c === '"' || c === '`') { inStr = c; continue; }
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
ok('定位 module.exports 对象结束', end > bodyStart);

const objText = '(' + game.slice(bodyStart, end).replace(/^module\.exports\s*=\s*/, '') + ')';
let EXPORTED = null;
try { EXPORTED = vm.runInNewContext(objText, {}); }
catch (e) { ok('导出对象可执行', false, e.message); }
ok('导出对象可执行', !!EXPORTED && typeof EXPORTED === 'object');

console.log('\n--- 运行时导出的广告位配置 ---');
console.log('  rewardedVideoAdUnitId  =', JSON.stringify(EXPORTED && EXPORTED.rewardedVideoAdUnitId));
console.log('  shortRewardedAdUnitId  =', JSON.stringify(EXPORTED && EXPORTED.shortRewardedAdUnitId));
console.log('  longRewardedAdUnitId   =', JSON.stringify(EXPORTED && EXPORTED.longRewardedAdUnitId));
console.log('  devGrantRewardedAd     =', JSON.stringify(EXPORTED && EXPORTED.devGrantRewardedAd));
console.log('');

// ---- 2. 用真实导出值跑 resolveRewardedAdUnitId ----
const fnStart = core.indexOf('function resolveRewardedAdUnitId(kind)');
ok('找到 resolveRewardedAdUnitId', fnStart >= 0);
let resolveFn = null;
if (fnStart >= 0) {
  // 括号配平取函数体
  let j = core.indexOf('{', fnStart), d = 0, e = -1;
  for (; j < core.length; j++) {
    if (core[j] === '{') d++;
    else if (core[j] === '}') { d--; if (d === 0) { e = j + 1; break; } }
  }
  const fnText = core.slice(fnStart, e);
  const ctx = { monetizationConfig: EXPORTED };
  vm.createContext(ctx);
  vm.runInContext(fnText + '\n;this.__resolve = resolveRewardedAdUnitId;', ctx);
  resolveFn = ctx.__resolve;
}

const DEFAULT = 'adunit-90262c023ee480a2';
const NEW_SHORT = 'adunit-5de42852a3b83ae6';
ok('运行时 short 分发 → 15秒短广告位新ID', resolveFn && resolveFn('short') === NEW_SHORT,
   resolveFn ? '实际=' + resolveFn('short') : 'no fn');
ok('运行时 long 分发 → 回退默认30秒位（长位留空）', resolveFn && resolveFn('long') === DEFAULT,
   resolveFn ? '实际=' + resolveFn('long') : 'no fn');
ok('运行时 default 分发 → 默认位', resolveFn && resolveFn('default') === DEFAULT,
   resolveFn ? '实际=' + resolveFn('default') : 'no fn');
ok('devGrantRewardedAd 保持 false（会真实播广告）', EXPORTED.devGrantRewardedAd === false);

// ---- 3. 点击链路传参检查：potato_short_ad 是否传 kind='short' ----
const segStart = core.indexOf("choice === 'potato_short_ad'");
let seg = '';
if (segStart >= 0) seg = core.slice(segStart, segStart + 1200);
ok('短广告按钮点击传 kind=short', /showRewardedAd\(['"]revive_short['"][\s\S]{0,700}['"]short['"]/.test(seg));

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
process.exit(fail === 0 ? 0 : 1);

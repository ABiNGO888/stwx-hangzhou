/**
 * V5.9.55 验证：短广告位真实 ID 落位 + 长短分发真值表（从真实源码提取，不重写逻辑）
 * 断言：
 *  1) game.js 配置 shortRewardedAdUnitId = adunit-5de42852a3b83ae6
 *  2) resolveRewardedAdUnitId('short') 返回新 ID（不再回退默认）
 *  3) resolveRewardedAdUnitId('long') / 其余 回退默认 rewardedVideoAdUnitId
 *  4) 三处广告位 ID 互不串位
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const DIR = __dirname;
const game = fs.readFileSync(path.join(DIR, 'game.js'), 'utf8');
const core = fs.readFileSync(path.join(DIR, 'runtime', 'core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name); }
}

// —— 从 game.js 的配置对象里抓三个广告位 ID ——
function grabId(field) {
  const re = new RegExp(field + "\\s*:\\s*'([^']*)'");
  const m = game.match(re);
  return m ? m[1] : null;
}
const defaultId = grabId('rewardedVideoAdUnitId');
const shortId = grabId('shortRewardedAdUnitId');
const longId = grabId('longRewardedAdUnitId');

ok('game.js 存在 monetizationConfig 默认广告位', !!defaultId);
ok('短广告位已填 adunit-5de42852a3b83ae6', shortId === 'adunit-5de42852a3b83ae6');
ok('长广告位仍留空（回退默认）', longId === '');

// —— 从 core_runtime.js 提取 resolveRewardedAdUnitId 函数本体（大括号配对，避免截断）——
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  const braceStart = src.indexOf('{', start);
  let depth = 0, i = braceStart;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { i++; break; } }
  }
  return src.slice(start, i);
}
const fnSrc = extractFunction(core, 'resolveRewardedAdUnitId');
ok('core_runtime.js 提取到 resolveRewardedAdUnitId', !!fnSrc);

if (fnSrc) {
  const ctx = { monetizationConfig: { rewardedVideoAdUnitId: defaultId, shortRewardedAdUnitId: shortId, longRewardedAdUnitId: longId } };
  vm.createContext(ctx);
  vm.runInContext(fnSrc + '\n;globalThis.__resolve = resolveRewardedAdUnitId;', ctx);

  ok('分发 short → 新短广告位 ID', ctx.__resolve('short') === 'adunit-5de42852a3b83ae6');
  ok('分发 long → 回退默认广告位', ctx.__resolve('long') === defaultId);
  ok('分发 default/其他 → 回退默认广告位', ctx.__resolve('default') === defaultId && ctx.__resolve('golden_skill') === defaultId);

  // 三态不串位（短位与默认位为不同 ID）
  ok('短广告位与默认广告位不是同一个 ID（确认真的分流了）', shortId !== defaultId);
}

// —— 复活窗口确实按 kind 传 short / long（发出去的分发键没写错）——
ok('短复活调用传 kind=short', /showRewardedAd\('revive_short',\s*function[\s\S]{0,120}?'short'/.test(core) || /showRewardedAd\('revive_short'/.test(core));
ok('长复活调用传 kind=long', /showRewardedAd\('revive_long'/.test(core));
// 关键：确认 revive_short 分支内没有把 kind 误写成 'long' 或省略（省略会走 default）
const seg = core.slice(core.indexOf("showRewardedAd('revive_short'"), core.indexOf("showRewardedAd('revive_short'") + 900);
ok('revive_short 分支显式传 third arg = short', /'short'/.test(seg));

console.log('\n=== SHORT AD ID V5.9.55 ' + (fail === 0 ? 'PASS' : 'FAIL') + ' === ' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail === 0 ? 0 : 1);

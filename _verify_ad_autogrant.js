/* [v226 · 2026-12-12] 「看完广告必到账」兜底验收。
   用户反馈：广告看完后隔一阵子没去点关闭领番薯，那颗就自己不到账了。
   根因：微信激励视频只有 onClose 一个终态回调（isEnded 判断是否看完）。真机上它偶发不触发；
        玩家看完后停在广告结束页迟迟不点关闭时也不会触发 → pending 一直挂着；
        而旧看门狗 60s 一到就判 timeout 并清空回调，等玩家回到游戏，那次广告已被丢弃。
   v226 修法：
     A. show 成功后记录「真实上屏时刻」pendingRewardedShownAt（等 show() 的 Promise resolve，不提前记）；
     B. onHide 记 pendingRewardedHideSeen（广告是全屏原生页，展示期间必然进后台）；
     C. onShow 里 rewardedAdSettleOnResume()：先给 onClose 400ms 抢跑，没来就按已展示时长判定，
        够 6 秒即视为完整看完 → 走与 onClose 完全相同的 completeRewardedAd(true)，业务侧当场 +1 到账；
     D. 看门狗不再在「已播够」时判失败，只延长一次并保持 pending，等玩家回来结算。
   防刷边界不变：只有玩家自己点了广告才会进 pending；中途关闭时展示时长不足 6 秒，一律判未完成、不发。 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');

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

console.log('=== A. 兜底闸门是否落地 ===');
const settleFn = extractFn(core, 'rewardedAdSettleOnResume');
ok('新增 rewardedAdSettleOnResume（回到前台收口）', !!settleFn, settleFn ? 'len=' + settleFn.length : 'MISSING');
ok('onShow 里调用兜底', /wx\.onShow\(function\(options\)[\s\S]*?rewardedAdSettleOnResume\(\)/.test(core));
ok('阈值常量 AD_ENDED_MIN_MS = 6000', /var AD_ENDED_MIN_MS = 6000;/.test(core));
ok('记录真实上屏时刻（等 show() 的 Promise resolve，不提前记）',
  /if \(shown && shown\.then\) shown\.then\(function \(\) \{ pendingRewardedShownAt = Date\.now\(\); \}/.test(core)
  && !/var shown = ad\.show\(\);\s*\r?\n\s*pendingRewardedShownAt = Date\.now\(\);/.test(core));
ok('onHide 记录「展示期间进过后台」', /if \(pendingRewardedCallback\) pendingRewardedHideSeen = true;/.test(core));
ok('clearAdPending 清兜底定时器与状态', /clearTimeout\(adResumeSettleTimer\)[\s\S]{0,240}?pendingRewardedShownAt = 0;/.test(core));

console.log('\n=== B. 看门狗不再「播完就判失败」===');
ok('看门狗含 watchdog:extend 延长分支', /watchdog:extend/.test(core));
ok('延长条件＝已展示 ≥ 阈值且只延一次', /pendingRewardedShownAt && \(Date\.now\(\) - pendingRewardedShownAt\) >= AD_ENDED_MIN_MS && !pendingRewardedWatchdogExtended/.test(core));

console.log('\n=== C. 逻辑沙盒：判定行为 ===');
const shim = [
  'var pendingRewardedCallback = null;',
  'var pendingRewardedShownAt = 0;',
  'var pendingRewardedHideSeen = false;',
  'var adResumeSettleTimer = null;',
  'var AD_ENDED_MIN_MS = 6000;',
  'var __calls = [], __diag = [], __timers = [], __tid = 0, __cleared = [];',
  'function adDiagLog(e){ __diag.push(e); }',
  'function completeRewardedAd(ok, why){ __calls.push({ ok: ok, why: String(why || "") }); pendingRewardedCallback = null; pendingRewardedShownAt = 0; }',
  'function setTimeout(f, ms){ __tid++; __timers.push({ id: __tid, f: f, ms: ms }); return __tid; }',
  'function clearTimeout(id){ __cleared.push(id); }',
  settleFn,
  'var API = {',
  '  arm: function(agoMs){ pendingRewardedCallback = function(){}; pendingRewardedShownAt = Date.now() - (agoMs || 0); },',
  '  armNotShown: function(){ pendingRewardedCallback = function(){}; pendingRewardedShownAt = 0; },',
  '  disarm: function(){ pendingRewardedCallback = null; pendingRewardedShownAt = 0; },',
  '  run: rewardedAdSettleOnResume,',
  '  pendingTimers: function(){ return __timers.length; },',
  '  fire: function(){ if(!__timers.length) return false; var t = __timers.shift(); t.f(); return true; },',
  '  calls: function(){ return __calls; },',
  '  diag: function(){ return __diag; },',
  '  cleared: function(){ return __cleared; },',
  '  hasPending: function(){ return !!pendingRewardedCallback; }',
  '};',
  'return API;'
].join('\n');
let api = null;
try { api = new Function(shim)(); } catch (e) { console.log('  SHIM ERROR ' + e.message); }

if (api) {
  // 1. 看完 12 秒、onClose 丢失 → 回到游戏必须到账
  api.arm(12000);
  api.run();
  ok('看完 12s 回到游戏 → 排 400ms 抢跑定时器', api.pendingTimers() === 1, 'timers=' + api.pendingTimers());
  api.fire();
  const c1 = api.calls();
  ok('onClose 丢失也判定为完整看完（ok=true）', c1.length === 1 && c1[0].ok === true, JSON.stringify(c1));
  ok('结算后不再挂 pending（防重复发）', api.hasPending() === false);

  // 2. 只看了 2 秒就切走 → 必须判未完成
  api.arm(2000);
  api.run();
  api.fire();
  const c2 = api.calls();
  ok('只看 2s 判未完成、不发番薯', c2.length === 2 && c2[1].ok === false && /提前关闭/.test(c2[1].why), JSON.stringify(c2[1] || {}));
  ok('诊断打 resume:early', api.diag().some(function (d) { return d.phase === 'resume:early'; }));

  // 3. onClose 正常先到 → onShow 不得重复结算
  api.arm(12000);
  api.disarm();                      // 模拟 onClose 已给出结论并清空 pending
  api.run();
  ok('onClose 先到 → onShow 不再排定时器', api.pendingTimers() === 0, 'timers=' + api.pendingTimers());
  ok('onClose 先到 → 不产生第二次结算', api.calls().length === 2, 'calls=' + api.calls().length);

  // 4. 还没真正上屏（加载中）就回到前台 → 不结算，交给原逻辑
  api.armNotShown();
  api.run();
  ok('广告还没上屏 → 兜底不介入', api.pendingTimers() === 0 && api.hasPending() === true);
}

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

// _verify_ad.js — v111 广告故障可见化 + 卡死看门狗 + 备用广告位 自检
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  [' + detail + ']' : '')); }
}

console.log('=== 1. 诊断基础设施 ===');
ok('广告诊断对象 adDiag 已定义', /var adDiag = \{ events: \[\], last: '' \};/.test(core));
ok('诊断写入 GameGlobal.__adDiag', /GameGlobal\.__adDiag = adDiag/.test(core));
ok('诊断最多保留 40 条', /adDiag\.events\.length > 40\) adDiag\.events\.shift/.test(core));
ok('onError 记录 errCode', /errCode: ec/.test(core));
ok('onError 记录 errMsg（截断 180）', /errMsg: em/.test(core) && /slice\(0, 180\)/.test(core));
ok('onLoad 记录加载成功', /phase: 'onLoad'/.test(core));
ok('load 失败也记录', /phase: 'load:fail'/.test(core));
ok('show 拒绝记录 errMsg', /phase: 'show:reject'/.test(core));
ok('无广告位时记录原因', /phase: 'no:ad'/.test(core));
ok('启动时提示读诊断对象', /GameGlobal\.__adDiag/.test(core) && /诊断：广告点不开时读/.test(core));

console.log('\n=== 1b. [v125] 广告回调变量已声明（真机崩溃修复）===');
const declLine = core.split(/\r?\n/).find(l => /^\s*var pendingRewardedCallback = null;/.test(l) && !/^\s*\/\//.test(l.trim()));
ok('pendingRewardedCallback 已声明（否则严格模式 ReferenceError，点广告/分享/放弃复活全崩）', !!declLine);
ok('声明在 clearAdPending 之前（首次调用即可用；v226 起中间夹一段说明注释，放宽到 1200）', /var pendingRewardedCallback = null;[\s\S]{0,1200}function clearAdPending/.test(core));

console.log('\n=== 2. 卡死看门狗 ===');
ok('60s 看门狗已定义', /var AD_PENDING_TIMEOUT_MS = 60000;/.test(core));
ok('clearAdPending 清定时器', /function clearAdPending\(\)/.test(core) && /clearTimeout\(pendingRewardedTimer\)/.test(core));
ok('completeRewardedAd 调 clearAdPending', /function completeRewardedAd\(ok, reason\)[\s\S]{0,200}clearAdPending\(\);/.test(core));
ok('show 时启动看门狗', /pendingRewardedTimer = setTimeout\(function \(\)/.test(core));
ok('超时写诊断并解锁回调', /phase: 'timeout'/.test(core) && /cb\(false, 'timeout'\)/.test(core));
ok('busy 也带 reason', /done\(false, 'busy'\)/.test(core));

console.log('\n=== 3. 备用广告位自动降级 ===');
ok('[v237] 重试失败后尝试备用广告位（默认→短、短→默认）', /show:fallback:short/.test(core) && /show:fallback:default/.test(core));
ok('备用失败也记录', /phase: 'show:fallback:fail'/.test(core));
ok('备用分支恢复 pendingRewardedCallback', /show:fallback:short'[\s\S]{0,300}pendingRewardedCallback = done;/.test(core));
ok('备用广告位避开同一个 ID', /shortId && shortId !== primaryId/.test(core));

console.log('\n=== 4. 失败话术按真因分档 ===');
ok('回调接收第二参数 reason', /function\(ok, why\) \{/.test(core));
ok('超时 → 广告没响应', /广告没响应，可重试或改用其他方式/.test(core));
ok('忙 → 上一广告还在处理', /上一广告还在处理，请稍候再点/.test(core));
ok('加载失败 → 广告没能播放', /广告没能播放，可重试或改用其他方式/.test(core));
ok('不再一律说「未完整观看」', !/showToastMessage\('需完整观看广告才能领取奖励'\)/.test(core));

console.log('\n=== 5. 运行时：诊断 + 看门狗真跑 ===');
const vm = require('vm');
// 抽取广告相关函数，在沙盒里跑通关键分支
function extract(name) {
  const start = core.indexOf('function ' + name + '(');
  if (start < 0) return null;
  let i = core.indexOf('{', start), depth = 0;
  for (; i < core.length; i++) {
    if (core[i] === '{') depth++;
    else if (core[i] === '}') { depth--; if (depth === 0) return core.slice(start, i + 1); }
  }
  return null;
}
const vars = `
var adDiag = { events: [], last: '' };
var pendingRewardedCallback = null;  // 与 core 一致
var pendingRewardedTimer = null;
var AD_PENDING_TIMEOUT_MS = 60000;
// [v226] 兜底结算用的状态（缺一个就会 ReferenceError，所以一并声明）
var adResumeSettleTimer = null;
var pendingRewardedShownAt = 0;
var pendingRewardedHideSeen = false;
var pendingRewardedWatchdogExtended = false;
var AD_ENDED_MIN_MS = 6000;
var GameGlobal = {};
var console = { warn: function(){}, log: function(){} };
`;
const clearFn = extract('clearAdPending');
const logFn = extract('adDiagLog');
const completeFn = extract('completeRewardedAd');
ok('三个关键函数均可抽取', !!(clearFn && logFn && completeFn));
if (clearFn && logFn && completeFn) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(vars + clearFn + '\n' + logFn + '\n' + completeFn + '\n' +
    'this.__api = { log: adDiagLog, complete: completeRewardedAd, setCb: function(cb){pendingRewardedCallback=cb;}, ' +
    'getDiag: function(){return GameGlobal.__adDiag;}, getCb: function(){return pendingRewardedCallback;} };', ctx);
  const api = ctx.__api;
  let cbReason = null;
  api.setCb(function(okFlag, why) { cbReason = [okFlag, why]; });
  api.complete(false, 'fail:1004:no advertisement');
  ok('completeRewardedAd 透传 reason', cbReason && cbReason[0] === false && /1004/.test(cbReason[1]), JSON.stringify(cbReason));
  ok('completeRewardedAd 清空 pending', api.getCb() === null);
  ok('失败写进诊断', api.getDiag() && api.getDiag().events.some(function(e){ return e.phase === 'complete:fail'; }));
  api.log({ phase: 'onError', errCode: 1004, errMsg: 'no advertisement' });
  ok('onError 诊断落盘', api.getDiag().events.some(function(e){ return e.errCode === 1004 && e.errMsg === 'no advertisement'; }));
  ok('诊断 last 更新', api.getDiag().last === 'onError');
}


console.log('\n=== 6. [v125] 严格模式运行时：真实点击不崩（真机 bug 复现）===');
// 把真实的 showRewardedAd 抽出来，在 'use strict' 下用桩跑一次完整点击。
// 2026-12-09 真机事故：pendingRewardedCallback 未声明 → 严格模式读它抛 ReferenceError →
// 广告不弹、分享/放弃复活整条事件链全断。这段测试让该 bug 永远无法漏网。
const showFn = extract('showRewardedAd');
ok('showRewardedAd 可抽取', !!showFn);
ok('adSimMode 可抽取（防 devtools 模拟分支漏依赖）', !!extract('adSimMode'));
if (showFn) {
  const rtCtx = { __log: [] };
  vm.createContext(rtCtx);
  // 从 core 真实源码抽取广告状态变量声明（禁止手写桩 —— 否则 core 坏掉测试仍绿）。
  const coreDecl = [
    /^\s*var pendingRewardedCallback = null;.*$/m,
    /^\s*var pendingRewardedTimer = null;.*$/m,
    /^\s*var AD_PENDING_TIMEOUT_MS = \d+;.*$/m,
    /^\s*var pendingRewardedShownAt = \d+;.*$/m,
    /^\s*var pendingRewardedHideSeen = (?:true|false);.*$/m,
    /^\s*var pendingRewardedWatchdogExtended = (?:true|false);.*$/m,
    /^\s*var adResumeSettleTimer = null;.*$/m,
    /^\s*var AD_ENDED_MIN_MS = \d+;.*$/m
  ].map(re => { const m = core.match(re); return m ? m[0].replace(/\/\/.*$/, '') : ''; }).join('\n');
  const rtSrc = `'use strict';
` + coreDecl + `

var GameGlobal = {}, adDiag = { events: [], last: '' };
var isDevtools = false;   // [v247] 真机环境：adSimMode() 恒返回 off，走真实广告调用
var monetizationConfig = { rewardedVideoAdUnitId: 'adunit-x', shortRewardedAdUnitId: '', devGrantRewardedAd: false };
var rewardedAdById = {};
var console = { log: function(){}, warn: function(){}, error: function(){} };
var setTimeout = function(){ return 1; }, clearTimeout = function(){};
var showToastMessage = function(m){ __log.push('toast:' + m); };
function adDiagLog(e){ adDiag.events.push(e); __log.push('diag:' + e.phase); }
function clearAdPending(){ pendingRewardedCallback = null; }
function completeRewardedAd(ok, r){ var cb = pendingRewardedCallback; clearAdPending(); if (cb) cb(ok, r); }
function resolveRewardedAdUnitId(){ return 'adunit-x'; }
function getRewardedAdByKind(){ return { show: function(){ __log.push('ad.show'); return Promise.resolve(); }, load: function(){ return Promise.resolve(); } }; }
function rewardedAdReserved(){ return false; }
function triggerHaptic(){}
` + (extract('adSimMode') || '') + `
` + showFn + `
this.__click = function(){ showRewardedAd('restore_life', function(ok){ __log.push('cb:' + ok); }, 'default'); return __log.slice(); };
this.__close = function(){ completeRewardedAd(true, ''); return __log.slice(); };
this.__pending = function(){ return !!pendingRewardedCallback; };
`;
  let clickLog = null, clickErr = null;
  try { vm.runInContext(rtSrc, rtCtx); clickLog = rtCtx.__click(); }
  catch (e) { clickErr = e.name + ': ' + e.message; }
  ok('严格模式点击 showRewardedAd 不抛 ReferenceError', !clickErr, clickErr);
  ok('点击后确实调用了广告 show()', !clickErr && clickLog.indexOf('ad.show') >= 0, JSON.stringify(clickLog));
  ok('点击后 pending 回调已建立', !clickErr && rtCtx.__pending() === true);
  if (!clickErr) {
    let closeLog = null, closeErr = null;
    try { closeLog = rtCtx.__close(); } catch (e) { closeErr = e.name + ': ' + e.message; }
    ok('看完广告 onClose 回调不抛异常', !closeErr, closeErr);
    ok('回调链完整触发（cb:true）', !closeErr && closeLog.indexOf('cb:true') >= 0, JSON.stringify(closeLog));
    ok('回调后 pending 已清空', rtCtx.__pending() === false);
  }
}

console.log('\n=== 7. [v125] 发布硬门槛：真实广告位 ID + devGrant=false ===');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
ok('默认激励视频位填了真实 ID（非示例 ID）', /rewardedVideoAdUnitId: 'adunit-90262c023ee480a2'\s*,\s*\/\/ \[2026-11-15\]/.test(game) && !/rewardedVideoAdUnitId: 'adunit-1a2b3c4d5e6f7a8b'\s*,\s*\/\/ \[2026-11-15\]/.test(game));
ok('短广告位填了真实 ID', /shortRewardedAdUnitId: 'adunit-5de42852a3b83ae6'/.test(game));
ok('devGrantRewardedAd=false（否则白送奖励不走真实广告）', /devGrantRewardedAd: false/.test(game));
ok('devGrantInterstitialAd=false', /devGrantInterstitialAd: false/.test(game));

console.log('\n=== 8. [v247] 禁止模拟看完 / 禁止跳过广告直发奖励 ===');
const simBody = extract('adSimMode') || '';
const showBody = extract('showRewardedAd') || '';
ok('不再存在模拟看完直接结算（done(true) 不在安全分支）',
  !/按完整看完结算/.test(core) && !/devtools:sim'/.test(core));
ok('默认不再返回 ok 模拟态', !/return 'ok';/.test(simBody) && !/v === 'ok'/.test(simBody));
ok('[v247] 开发者工具走真实广告：无 devtools 短路、无 fail:devtools',
  !/fail:devtools:/.test(showBody) && !/isDevtools && simMode/.test(showBody));
ok('[v247] 只有 fail 排障短路，且排在 getRewardedAdByKind 之前',
  /simMode === 'fail'/.test(showBody) && /done\(false, 'fail:sim:/.test(showBody) &&
  showBody.indexOf("simMode === 'fail'") < showBody.indexOf('var ad = getRewardedAdByKind'));
// 注意：不能整体匹配 done(true)，注释里也写了这个词（v244 坑）。只看真实代码行。
const showCodeLines = showBody.split(/\r?\n/).filter(l => !/^\s*\/\//.test(l)).join('\n');
ok('[v247] 发奖只看 onClose(isEnded)/展示时长兜底，没看完不发',
  /onClose/.test(core) && /isEnded === true/.test(core) && !/done\(true\)/.test(showCodeLines));
ok('devGrantRewardedAd=true 后门已封死', /config:devgrant:ignored/.test(showBody) && /done\(false, 'fail:config:/.test(showBody));
ok('源配置 monetization_config.js 的 devGrantRewardedAd=false',
  /devGrantRewardedAd:\s*false/.test(fs.readFileSync(path.join(ROOT, 'monetization_config.js'), 'utf8')));


console.log('\n=== 9. [v237] 短广告：卡片无小字 + 调用链 + 真因提示 + 双向回落 ===');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');

ok('[v237] 短广告卡片不再有小字说明（reward 传空串）',
  /optionCard\('reward_potato_short_ad'[\s\S]{0,200}'看短广告 · 用番薯复活',[\s\S]{0,80}'',[\s\S]{0,40}'复活主路径'\)/.test(render));
ok('[v237] 无小字时标题垂直居中，卡片不留空行', /hasReward \? y \+ 31 : y \+ h \* 0\.5/.test(render));
ok('[v237] 卡片文字自适应 helper 存在（缩字号 + 超宽截断）',
  /function fitCardText\(text, maxW, baseSize, minSize\)[\s\S]{0,600}measureText\(clipped \+ '…'\)/.test(render));
ok('[v237] 标题在小字/徽标之外的宽度内绘制（不溢出卡片、不压徽标）',
  /var titleMaxW = bw \? Math\.max\(96, textMaxW - bw - 8\) : textMaxW/.test(render) &&
  /fitCardText\(title, titleMaxW, 20, 15\)/.test(render));
ok('[v237] 小字走同一套自适应（不会右侧冲出卡片）', /fitCardText\(reward, textMaxW, 13, 10\)/.test(render));

ok('短广告点击链：reward_potato_short_ad → potato_short_ad → showRewardedAd(short 位)',
  /reward_potato_short_ad/.test(render) && /choice === 'potato_short_ad'/.test(core) &&
  /showRewardedAd\('revive_short',[\s\S]{0,1400}'short'\)/.test(core));
ok('短广告成功后走 grantShortAdPotatoRevive（补 1 颗 → 弹射复活）',
  /function grantShortAdPotatoRevive\(\)/.test(core) &&
  /showRewardedAd\('revive_short'[\s\S]{0,2600}grantShortAdPotatoRevive\(\);/.test(core));
ok('[v237] 短广告失败按真因提示（不再一律怪玩家没看完）',
  /showRewardedAd\('revive_short', function\(ok, why\)/.test(core) &&
  /sw\.indexOf\('timeout'\)/.test(core) && /sw\.indexOf\('fail:'\) === 0/.test(core));
ok('[v237] 失败提示只写弹窗内，不再用原生 toast 盖住选项卡片',
  !/showToastMessage\(shortFailMsg\)/.test(core) && !/showToastMessage\('需完整观看短广告/.test(core));
ok('[v237] 短位自己失败时也回落默认位（双向兜底）',
  /show:fallback:default/.test(core) && /kind === 'short' && defaultId && defaultId !== primaryId/.test(core));
ok('[v237] 短位真实 ID 仍为后台 15 秒档', /shortRewardedAdUnitId: 'adunit-5de42852a3b83ae6'/.test(game));

console.log('\n=== 结果 ' + pass + '/' + (pass + fail) + ' ===');
if (fail) process.exitCode = 1;

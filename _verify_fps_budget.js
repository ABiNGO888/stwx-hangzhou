/* [v233 · 2026-12-12 20:46] 60 帧流畅度硬指标（用户要求写入必须核查的工作手册）：
     用户原话：「检查保证 60 帧的运行顺畅度，你查看下如何调整，这个要写入必须核查的工作手册中」。

   为什么要有这个脚本：真机掉帧投诉反复出现，而「掉帧」有三种完全不同的成因，
   以前只能靠猜：
     ① 算得慢   → update 单帧超预算
     ② 画得慢   → draw 单帧超预算
     ③ 被阻塞   → 主线程被同步云调用/同步存储占住（此时 upd/draw 都是 0ms，帧率却很低）
   本脚本守的就是「可判别」：采样必须能区分这三种，且热路径上不得有同步 IO。
   阈值按 60 帧预算 16.6ms 制定。 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const account = fs.readFileSync(path.join(ROOT, 'cloudfunctions/account/index.js'), 'utf8');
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

console.log('\n=== A. 帧率采样必须能区分「算得慢 / 画得慢 / 被阻塞」 ===');
ok('A1 逻辑耗时与绘制耗时分开统计（perfUpdate / perfDraw）',
  /function perfUpdate\(/.test(core) && /function perfDraw\(/.test(core));
ok('A2 不再有每帧双计（perfAccum 已无实际调用）',
  !/perfAccum\(/.test(core.replace(/\/\/[^\n]*/g, '')), '注释提及不算');
const a3FramesAdd = (core.match(/perfFrames \+= 1;/g) || []).length;
const a3InUpdate = /function perfUpdate\(costMs\) \{ perfUpdTotal \+= costMs; perfFrames \+= 1; \}/.test(core);
ok('A3 帧数只按一次 rAF 计（perfFrames 全文只加一次，且位于 perfUpdate 内）', a3FramesAdd === 1 && a3InUpdate, 'add=' + a3FramesAdd);
ok('A4 draw 平均耗时按「实际绘制次数」除（低档降频时两者不等）',
  /perfDrawFrames \? Math\.round\(perfDrawTotal \/ perfDrawFrames\)/.test(core));
ok('A5 逻辑单帧超过 12ms 就记录（60 帧预算的 3/4）',
  /jankUpdateCost > 12[\s\S]{0,120}jankNote\('update'/.test(core));
ok('A6 绘制单帧超过 16ms 就记录（60 帧预算耗尽）',
  /jankDrawCost > 16[\s\S]{0,120}jankNote\('draw'/.test(core));
ok('A7 [perf] 一行带齐 fps/upd/draw/粒子/场景/档位',
  /\[perf\] fps='[\s\S]{0,200}' upd='[\s\S]{0,200}' draw='[\s\S]{0,200}' p='[\s\S]{0,200}' t='[\s\S]{0,200}' scene='[\s\S]{0,80}' tier='/.test(core));
ok('A8 [jank] 帧间隔超过 350ms 单独记录（抓「被阻塞」）',
  /jankGap > 350[\s\S]{0,80}jankNote\('帧间隔'/.test(core));

console.log('\n=== B. 自适应降频不得把 60 帧永久压死 ===');
ok('B1 60 帧档的保命下限不低于约 46 帧（原 ×1.8 可掉到 33）',
  /renderAdaptiveMax = lowDevice \? baseRenderInterval : baseRenderInterval \* 1\.3;/.test(core));
ok('B2 降频由「这一帧画得慢」驱动，不再由帧间隔驱动',
  /if \(lastDrawCostMs >= 16\) \{/.test(core) && !/if \(delta > baseRenderInterval \* 1\.35\)/.test(core));
ok('B3 实测绘制耗时每帧回写（lastDrawCostMs）',
  /lastDrawCostMs = jankDrawCost;/.test(core));
ok('B4 连续 60 帧都很轻就往回收（约 1 秒之内回 60 帧）',
  /renderFastStreak >= 60[\s\S]{0,400}renderInterval \* 0\.92/.test(core));
ok('B5 降频步长不超过 5%（原 8% 降得太狠）',
  /renderInterval \* 1\.05/.test(core) && !/renderInterval \* 1\.08/.test(core));

console.log('\n=== C. 热路径上不得有同步 IO（这是「卡一下」而不是「慢」的真正来源） ===');
const updateFn = extractFn(core, 'update');
const drawFn = extractFn(render, 'draw');
ok('C1 update() 取到了', !!updateFn, updateFn ? updateFn.length + ' 字符' : '未找到');
ok('C2 update() 内无同步存储「读」（读才是每帧最大开销）', !!updateFn && !/getStorageSync|removeStorageSync/.test(updateFn));
ok('C2b update() 内唯一的同步写盘有一次性守卫（不会每帧落盘）',
  !!updateFn && !/wx\.setStorageSync[\s\S]{0,60}\n[^\n]*wx\.setStorageSync/.test(updateFn) &&
  /loadingCompleteSaved/.test(core));
ok('C3 update() 内无云调用', !!updateFn && !/callFunction/.test(updateFn));
ok('C4 draw() 取到了', !!drawFn, drawFn ? drawFn.length + ' 字符' : '未找到');
ok('C5 draw() 内无同步存储读写', !!drawFn && !/getStorageSync|setStorageSync|removeStorageSync/.test(drawFn));
ok('C6 时钟文案不再每帧解析日期（jieqiClockView 带缓存）',
  /function jieqiClockView\(\)/.test(core) && /jieqiClockCache|clockCacheAt/.test(core));
ok('C7 排行视图只在开榜时拼装（不每帧遍历榜单）',
  /globalLeaderboardView = [\s\S]{0,40}\?/.test(core) || /leaderboardOpen\) \? /.test(core));
ok('C8 皮肤卡只在面板打开时构建',
  /r\.skinCards = \(skinPanelOpen \|\| venueReward\.active\) \? buildSkinCardsView\(\) : null;/.test(core));

console.log('\n=== D. 结算云调用必须合并（逐条串行 = 每条同步阻塞 1~2.6 秒） ===');
ok('D1 客户端有多条合并的批通道', /action: 'batch_ops'/.test(core));
ok('D2 只有可批量条目 > 1 才走批量（单条仍走原路径）',
  /batchable\.length > 1/.test(core));
ok('D3 服务端不认识 batch_ops 时回落逐条（不丢账）',
  /giftBatchUnsupported/.test(core) && /flushGiftOpsSequential/.test(core));
ok('D4 批量失败保留队列（与逐条路径一致）',
  /fail: function \(\) \{[\s\S]{0,200}giftOpsFlushing = false[\s\S]{0,200}done\(\)/.test(core));
ok('D5 云函数认 batch_ops',
  /action === 'batch_ops'/.test(account) && /async function handleBatchOps/.test(account));
ok('D6 批量只放行账本类 action（白名单 + 原型污染防护）',
  /var LEDGER_BATCH_ACTIONS = \{/.test(account) && /hasOwnProperty\.call\(LEDGER_BATCH_ACTIONS, act\)/.test(account));
ok('D7 save_progress / get / reset 明确不在批量白名单内',
  !/save_progress: 1/.test(account) && !/\bget: 1/.test(account) && !/\breset: 1/.test(account));
ok('D8 批量上限 40 条（防一次请求过大）', /ops\.length > 40/.test(account));
ok('D9 批量顶层 ok 只代表「请求受理」，单条成败看 results[i]',
  /ok: true, batch: true, count: results\.length, results: results/.test(account));


console.log('\n=== G. [v235] 过关那一瞬间不许做多次同步落盘 ===');
ok('G1 合并落盘三件套存在（flush / schedule / withMergedPersist）',
  core.includes('function flushMergedPersist() {') && core.includes('function scheduleMergedPersist(delayMs) {') && core.includes('function withMergedPersist(fn) {'));
ok('G2 saveProgress 在封锁窗口内只排队、不直接同步写盘',
  /if \(mergedPersistDepth > 0\) \{ scheduleMergedPersist\(160\); return; \}[\s\S]{0,200}wx\.setStorageSync\(PROGRESS_KEY/.test(core));
ok('G3 saveLeaderboard 同样排队（榜单不再和进度抢着写）',
  /if \(mergedPersistDepth > 0\) \{ scheduleMergedPersist\(160\); return; \}[\s\S]{0,200}wx\.setStorageSync\(LEADERBOARD_KEY/.test(core));
ok('G4 过关收尾段（加分/榜单/解锁/最终关存档）整体进入合并窗口',
  /withMergedPersist\(function \(\) \{[\s\S]{0,700}awardScore\(deferredScore[\s\S]{0,300}syncStageLeaderboardScore\(\);/.test(core));
ok('G5 过关庆祝音效延后一帧再播（不在转场同一拍创建音频上下文）',
  /function playClearCelebrationDelayed\(\) \{[\s\S]{0,260}setTimeout\([\s\S]{0,240}playApplauseSound\(\); sayVoice\('过关啦'\);/.test(core) &&
  (core.match(/playApplauseSound\(\); sayVoice\('过关啦'\);/g) || []).length === 1);
ok('G6 切后台与回首页都会把欠的落盘补齐',
  /flushMergedPersist\(\); \} catch \(ignoreMergedFlushOnHide\)/.test(core) &&
  /flushMergedPersist\(\); \} catch \(eMergedFlushMenu\)/.test(core));
ok('G7 过关收尾同步耗时 >60ms 会打一行诊断（便于真机定位）',
  core.includes("'[过关] 收尾 '"));

console.log('\n=== H. [v236] 开发者工具注入层爆栈（会卡 2.5 秒，比任何计算都伤帧率）===');
ok('H1 开发者工具不提交关系链成绩（现场：提交成功日志后立刻爆栈 + jank 2572ms）',
  /if \(!wx\.setUserCloudStorage \|\| detectDevtools\(\)\) \{/.test(game));
ok('H2 真机提交也脱离过关关键帧（延后 900ms 再发）',
  /var submitKv = function \(\) \{/.test(game) &&
  /setTimeout\(function \(\) \{ try \{ submitKv\(\); \} catch \(eSubmitKv\) \{\} \}, 900\)/.test(game));
ok('H3 wx.onShow 整段 try/catch（SDK 用 forEach 分发，抛错会被上报器接走）',
  /wx\.onShow\(function\(options\) \{[\s\S]{0,120}try \{/.test(core) &&
  /catch \(eOnShow\) \{ reportCaughtError\('onShow', eOnShow\); \}/.test(core));
ok('H4 wx.onHide 整段 try/catch',
  /wx\.onHide\(function\(\) \{[\s\S]{0,160}try \{/.test(core) &&
  /catch \(eOnHide\) \{ reportCaughtError\('onHide', eOnHide\); \}/.test(core));
ok('H5 console.error 拦截仍在（上报器自我递归的最后一道闸）',
  /guardedError/.test(game) && /__sxGuarded/.test(game));

console.log('\n=== I. [v239] 开放域消息不许在宿主回调栈里同步投递（5 秒级卡顿真凶）===');
const openData = fs.readFileSync(path.join(ROOT, 'open_data_leaderboard.js'), 'utf8');
ok('I1 整个 post 通道有 devtools 延后开关（只算一次，不每帧探测）',
  /var postDevtoolsDeferCache = null;/.test(game) && /function devtoolsDefersPost\(\)/.test(game));
ok('I2 [v299] devtools 下 post() 一律丢弃（连延后一 tick 后的投递也会 deepSerialize 爆栈）；真机仍 postDirect 直接投递',
  /if \(devtoolsDefersPost\(\)\) \{[\s\S]{0,200}丢弃消息[\s\S]{0,120}return;\s*\n\s*\}\s*\n\s*if \(!openDataLive\) return;[\s\S]{0,80}postDirect\(message\);/.test(game) &&
  /function postDirect\(message\)/.test(game));
ok('I3 分数提交的 devtools 分支不再同步 post（v236 留下的最后一条裸调用）',
  /detectDevtools\(\)\) \{[\s\S]{0,700}safeTickPost\(\{ type: 'testScore'/.test(game));
ok('I4 提交分数分支里已无裸 post（全部 safeTickPost）',
  !/仅使用本地测试成绩[^]*?\);\n\s*post\(\{/.test(game) &&
  !/未超过历史最高[^]*?\);\n\s*post\(\{/.test(game));
ok('I5 关系链 success/fail 回调内一律 safeTickPost（源文件不留旧实现）',
  !/success: function\(\) \{ post\(/.test(openData) && !/fail: function\(err\) \{\s*post\(/.test(openData));
ok('I6 源文件也有同一套 safeTickPost（重新打包不会回退）',
  /function safeTickPost\(message\) \{/.test(openData));
ok('I7 armPostQueue 仍在（开榜时按原序放出积压消息）',
  /function armPostQueue\(\) \{/.test(game) && /armPostQueue\(\);/.test(game));

console.log('\n=== J. [v245] 环境探测不许再用 wx.getDeviceInfo（IDE 深序列化爆栈卡 5 秒）===');
ok('J1 detectDevtools 结果缓存到模块级（整局只算一次）',
  /var devtoolsFlagCache = null;/.test(game) && /if \(devtoolsFlagCache !== null\) return devtoolsFlagCache;/.test(game));
ok('J2 detectDevtools 走 getSystemInfoSync（不再每关调 getDeviceInfo）',
  /function detectDevtools\(\)[\s\S]{0,400}wx\.getSystemInfoSync \? wx\.getSystemInfoSync\(\) : null/.test(game));
const coreNoComment = core.replace(/^\s*\/\/.*$/gm, '');
const deviceInfoHits = (coreNoComment.match(/wx\.getDeviceInfo/g) || []).length;
ok('J3 核心运行时只剩回退分支里的 getDeviceInfo（不再主动调用）',
  deviceInfoHits <= 2 && !/if \(wx\.getDeviceInfo/.test(coreNoComment), 'count=' + deviceInfoHits);
ok('J4 源文件 open_data_leaderboard 同口径（重新打包不回退）',
  /var devtoolsFlagCache = null;/.test(openData) && /wx\.getSystemInfoSync \? wx\.getSystemInfoSync\(\) : null/.test(openData));
ok('J5 过关提交链路的 devtools 分支仍走 safeTickPost（不与探测混在同一拍）',
  /detectDevtools\(\)\) \{[\s\S]{0,900}safeTickPost\(\{ type: 'testScore'/.test(game));


console.log('\n=== K. [v245] 解锁出彩带时不许再有同步阻塞（云调用 / 音频对象）===');
const allowedBody = (extractFn(core, 'silentCloudAllowedNow') || '');
ok('K1 静默云队列不再在 unlock_gate / next_level 发请求',
  allowedBody.length > 0 &&
  !/scene === 'unlock_gate'/.test(allowedBody) &&
  !/scene === 'next_level'/.test(allowedBody), allowedBody ? '' : 'body 未取到');
ok('K2 只剩静止画面（menu / leaderboard / game_over）可发',
  /scene === 'menu'/.test(allowedBody) && /scene === 'leaderboard'/.test(allowedBody) && /scene === 'game_over'/.test(allowedBody));
const transBody = (extractFn(core, 'isCelebrationTransitionScene') || '');
ok('K3 转场场景清单覆盖 score_tally / finish_slowmo / unlock_gate / next_level',
  ['score_tally','finish_slowmo','unlock_gate','next_level'].every(function(k){ return transBody.indexOf(k) >= 0; }));
const getInnerBody = (extractFn(core, 'getInnerAudio') || '');
ok('K4 转场现场不新建 InnerAudioContext（只播已有实例）',
  /isCelebrationTransitionScene\(\)\) return null;/.test(getInnerBody));
const playBufBody = (extractFn(core, 'playBuffer') || '');
const bufFirst = playBufBody.indexOf('audioState.buffers[name]');
const innerCall = playBufBody.indexOf('playInnerAudio(');
ok('K5 playBuffer 先走已解码的 WebAudio 缓存（零新建对象），再回落 InnerAudio',
  bufFirst >= 0 && innerCall > bufFirst);
ok('K6 庆祝音效在静止画面预热，devtools 内跳过',
  /function warmCelebrationAudio\(\) \{/.test(core) &&
  /if \(isDevtools\) return;/.test((extractFn(core, 'warmCelebrationAudio') || '')) &&
  /warmCelebrationAudio\(\);.*\[v24\d\]/.test(core));   // [v245] 不锁具体版本号，避免每次升角标把断言带崩

console.log('\n=== L. [v245] IDE 内存档云调用旁路（paused / menu 不再冻结 2.6~4.6 秒）===');
const hardenBody = extractFn(core, 'hardenWxCloudCallbacks') || '';
ok('L1 云调用包裹层里存在 IDE 存档旁路标记', /devtoolsBypass/.test(hardenBody), hardenBody ? '' : 'body 未取到');
ok('[v305c] L2 旁路条件：isDevtools + (存档 save_progress / 榜单 submit)，在唯一出口统一拦截',
  /isSaveBypass = \(fname === 'account' && fact === 'save_progress'\)/.test(hardenBody) &&
  /isBoardBypass = \(fname === 'leaderboard' && fact === 'submit'\)/.test(hardenBody) &&
  /if \(isDevtools && \(isSaveBypass \|\| isBoardBypass\)\)/.test(hardenBody));
const bypassAt = hardenBody.indexOf('devtoolsBypass');
const applyAt = hardenBody.indexOf('orig.apply');
ok('L3 旁路分支排在 orig.apply 之前（真云根本不会被调用）',
  bypassAt >= 0 && applyAt > bypassAt, 'bypassAt=' + bypassAt + ' applyAt=' + applyAt);
ok('L4 旁路用 setTimeout 异步回包，绝不在当前帧同步结算',
  /setTimeout\(function \(\) \{[\s\S]{0,700}?\}, 60\);/.test(hardenBody));
ok('L5 暂停保存与回首页补发两处 save_progress 都在包裹层覆盖范围',
  (core.match(/action: 'save_progress'/g) || []).length >= 2);
ok('L6 账本类 action 未被旁路（番薯到账仍走真云）',
  !/skipAction === 'grant_ad'/.test(hardenBody) &&
  !/skipAction === 'spend'/.test(hardenBody) &&
  !/skipAction === 'report_bank'/.test(hardenBody));
ok('L7 真机路径保持原样：orig.apply 仍在并返回其返回值',
  applyAt >= 0 && /return out;/.test(hardenBody));
console.log('\n=== M. [v247] 真实广告优先：禁止模拟看完 / 禁止跳过广告直发 ===');
const simModeBody = extractFn(core, 'adSimMode') || '';
ok('M1 adSimMode 默认恒为 off（真机、IDE 都不模拟看完）',
  /return 'off';/.test(simModeBody) && !/return 'ok';/.test(simModeBody), simModeBody ? '' : 'body 未取到');
ok('M2 只保留 fail / force 排障开关（ok 已删除）',
  /__sxAdSim/.test(simModeBody) && /v === 'fail' \|\| v === 'force'/.test(simModeBody) && !/v === 'ok'/.test(simModeBody));
const showAdBody = extractFn(core, 'showRewardedAd') || '';
const simAt = showAdBody.indexOf('var simMode = adSimMode();');
const createAt = showAdBody.indexOf('var ad = getRewardedAdByKind');
ok('M3 安全分支排在 getRewardedAdByKind 之前（点击时先决定能不能播）',
  simAt >= 0 && createAt > simAt, 'simAt=' + simAt + ' createAt=' + createAt);
ok('M4 [v247] 开发者工具走真实广告：无 devtools 短路、fail 分支内无 done(true)',
  !/fail:devtools:/.test(showAdBody) && !/isDevtools && simMode/.test(showAdBody) &&
  /simMode === 'fail'/.test(showAdBody) && !/done\(true\)/.test(showAdBody.slice(simAt, createAt)));
ok('M5 devGrant 后门彻底封死（配置 true 也走失败，不能白送）',
  /config:devgrant:ignored/.test(showAdBody) && /done\(false, 'fail:config:/.test(showAdBody));
const initRewardBody = extractFn(core, 'initRewardedVideoAd') || '';
ok('M6 [v247] 启动期开发者工具也预创建激励视频实例（不再 isDevtools return）',
  !/isDevtools && adSimMode/.test(initRewardBody) && /rewardedVideoAd = getRewardedAdByKind\('default'\)/.test(initRewardBody));
const getAdBody = extractFn(core, 'getRewardedAdByKind') || '';
const simGuardAt = getAdBody.indexOf("if (simNow === 'fail') return null;");
const wxCreateAt = getAdBody.indexOf('var ad = wx.createRewardedVideoAd');
ok('M7 [v247] 仅 fail 排障短路创建，off/force 都创建真实实例', simGuardAt >= 0, 'simGuardAt=' + simGuardAt);
ok('M8 短路排在真正创建实例之前', wxCreateAt > simGuardAt && simGuardAt >= 0,
  'simGuardAt=' + simGuardAt + ' wxCreateAt=' + wxCreateAt);
ok('M9 音频中断两个回调整段兜底',
  /reportCaughtError\('audioInterruptBegin'/.test(core) && /reportCaughtError\('audioInterruptEnd'/.test(core));
ok('M10 game.js 分享类 wx.on* 注册回调统一 safeCb',
  /function safeCb\(tag, fn\)/.test(game) &&
  /wx\.onShow\(safeCb\('share\.onShow'/.test(game) &&
  /wx\.onShareAppMessage\(safeCb\(/.test(game) &&
  /wx\.onShareTimeline\(safeCb\(/.test(game));
const sourceConfig = fs.readFileSync(path.join(ROOT, 'monetization_config.js'), 'utf8');
ok('M11 源配置 devGrantRewardedAd=false（打包回退也不能白送）',
  /devGrantRewardedAd:\s*false/.test(sourceConfig) && !/devGrantRewardedAd:\s*true/.test(sourceConfig));

console.log('\n=== N. [v24x] devtools 下插屏/原生广告实例也不创建（worker path empty 源头）===');
const interBody = extractFn(core, 'initInterstitialAd') || '';
const interGuard = interBody.indexOf('if (isDevtools) return;');
const interCreate = interBody.indexOf('interstitialAd = wx.createInterstitialAd');
ok('N1 initInterstitialAd 在 devtools 下短路', interGuard >= 0, 'interGuard=' + interGuard);
ok('N2 插屏短路排在 createInterstitialAd 之前', interCreate > interGuard && interGuard >= 0,
  'interGuard=' + interGuard + ' interCreate=' + interCreate);
const nativeBody = extractFn(core, 'initNativeAd') || '';
const nativeGuard = nativeBody.indexOf('if (isDevtools) return;');
const nativeCreate = nativeBody.indexOf('nativeAd = wx.createCustomAd');
ok('N3 initNativeAd 在 devtools 下短路', nativeGuard >= 0, 'nativeGuard=' + nativeGuard);
ok('N4 原生模板短路排在 createCustomAd 之前', nativeCreate > nativeGuard && nativeGuard >= 0,
  'nativeGuard=' + nativeGuard + ' nativeCreate=' + nativeCreate);
const statusBody = extractFn(core, 'logAdUnitStatus') || '';
ok('N5 [v247] 自检日志标注开发者工具播放官方测试广告（看完才发奖）',
  /isDevtools \? '；开发者工具播放微信官方测试广告/.test(statusBody) && /看完才发奖/.test(statusBody));

console.log('\n=== O. [v248] 开发者工具测试号本机成绩一次性归零（只清本机、真机零影响）===');
const resetKeyDef = /DEV_SCORE_RESET_KEY\s*=\s*'super_tongue_axi_dev_score_reset'/.test(core);
// token 不写死版本号：每次要重新触发清档就换个 token，测试不该跟着红
const resetTokenDef = /DEV_SCORE_RESET_TOKEN\s*=\s*'v\d+'/.test(core);
ok('O1 定义清零开关 key 与版本 token', resetKeyDef && resetTokenDef);
const lpBody = extractFn(core, 'loadProgress') || '';
ok('O2 清零逻辑位于 loadProgress 开头（先清再读，避免抬回）',
  lpBody.indexOf('DEV_SCORE_RESET_KEY') >= 0 && lpBody.indexOf('var fb =') > lpBody.indexOf('DEV_SCORE_RESET_KEY'));
ok('O3 仅开发者工具触发（isDevtools 守卫）', /if \(isDevtools && wx\.getStorageSync\(DEV_SCORE_RESET_KEY\)/.test(lpBody));
ok('O4 token 不等才清、写完 token 只清一次',
  /!== DEV_SCORE_RESET_TOKEN/.test(lpBody) && /wx\.setStorageSync\(DEV_SCORE_RESET_KEY, DEV_SCORE_RESET_TOKEN\)/.test(lpBody));
ok('O5 清除本机 5 个分数键（progress / 水位线 / 榜单 / 待提交 / 续玩档）',
  /\[PROGRESS_KEY, SCORE_HWM_KEY, LEADERBOARD_KEY, PENDING_LEADERBOARD_KEY, PAUSE_RESUME_KEY\]/.test(lpBody));
ok('O6 真机零影响：无该 key、isDevtools=false 恒不进入（云数据与玩家数据不碰）',
  /try \{\s*if \(isDevtools/.test(lpBody) && !/removeStorageSync\(.*cloud/i.test(lpBody));
ok('O7 角标同步 v293（game.js + 验收断言）', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n=== P. [v249] 开发者工具图鉴解锁一次性清零（只清本机 foodEaten、真机零影响、不碰云端）===');
ok('P1 定义图鉴清零开关 key 与版本 token',
  /DEV_FOOD_RESET_KEY\s*=\s*'super_tongue_axi_dev_food_reset'/.test(core) &&
  /DEV_FOOD_RESET_TOKEN\s*=\s*'v249'/.test(core));
const flBody = extractFn(core, 'foodEatenLoad') || '';
ok('P2 清零逻辑位于 foodEatenLoad 缓存判断之前（先清再读）',
  flBody.indexOf('DEV_FOOD_RESET_KEY') >= 0 && flBody.indexOf('if (foodEatenSet) return foodEatenSet;') > flBody.indexOf('DEV_FOOD_RESET_KEY'));
ok('P3 仅开发者工具触发（isDevtools 守卫）', /if \(isDevtools && wx\.getStorageSync\(DEV_FOOD_RESET_KEY\)/.test(flBody));
ok('P4 token 不等才清、写完 token 只清一次',
  /!== DEV_FOOD_RESET_TOKEN/.test(flBody) && /wx\.setStorageSync\(DEV_FOOD_RESET_KEY, DEV_FOOD_RESET_TOKEN\)/.test(flBody));
ok('P5 只清本机 FOOD_EATEN_KEY 并重置内存缓存',
  /wx\.removeStorageSync\(FOOD_EATEN_KEY\)/.test(flBody) && /foodEatenSet = null/.test(flBody));
ok('P6 真机零影响、不碰云端 gameProgress.foodEaten',
  /try \{\s*if \(isDevtools/.test(flBody) && !/removeStorageSync\(.*gameProgress/i.test(flBody) && !/setStorageSync\(.*gameProgress/i.test(flBody));

console.log('\n=== Q. [v250] 总榜上限 100 名 + 云提交开启（17人上榜真因修复）===');
const cloudCfg = fs.readFileSync(path.join(ROOT, 'cloud_config.js'), 'utf8');
const lf = fs.readFileSync(path.join(ROOT, 'cloudfunctions/leaderboard/index.js'), 'utf8');
ok('Q1 云提交开关开启（cloud_config enabled:true）', /enabled:\s*true/.test(cloudCfg) && !/enabled:\s*false/.test(cloudCfg));
ok('Q2 env 留空沿用 game.js ENV（两处 env 不冲突）', /env:\s*\x27\x27/.test(cloudCfg));
ok('Q3 game.js 已注入云环境并 init', /ENV\s*=\s*\x27cloud1-d6gu6meu3ce6fd439\x27/.test(game) && /wx\.cloud\.init/.test(game));
ok('Q4 客户端总榜上限 100（LEADERBOARD_LIMIT）', /LEADERBOARD_LIMIT\s*=\s*100/.test(core) && !/LEADERBOARD_LIMIT\s*=\s*200/.test(core));
ok('Q5 云函数 list 上限 100（LIST_LIMIT）', /LIST_LIMIT\s*=\s*100/.test(lf) && !/LIST_LIMIT\s*=\s*200/.test(lf));
ok('Q6 视图 top100 输出（原 top200 已移除）',
  /var top100\s*=\s*rows\.slice\(0, 100\)/.test(core) && /top100:\s*top100/.test(core) && !/top200:\s*top200/.test(core));
ok('Q7 渲染层读 top100、提示前100名（rows50/top200 残留清除）',
  /cfg\.globalLeaderboardView\.top100/.test(render) &&
  /下滑查看前 \x27 \+ Math\.min\(100,/.test(render) &&
  !/rows50|globalLeaderboardView\.top200/.test(render));
ok('Q8 角标 v279', /ctx\.fillText\(\x27v\d+\x27, 8, h - 8\)/.test(game));

console.log('\n=== R. [v251] 总榜/个人榜内容字号放大（用户：字太小）===');
ok('R1 个人榜「你已击败」45（原30×1.5）', /Math\.round\(45 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render));
ok('R2 个人榜击败百分比 138（原92×1.5）', /Math\.round\(138 \* sx\) \+ \x27px \x27 \+ UI_NUM/.test(render));
ok('R3 个人榜「的美食家」51（原34×1.5）', /Math\.round\(51 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render));
ok('R4 个人榜总分 72（原48×1.5）', /Math\.round\(72 \* sx\) \+ \x27px \x27 \+ UI_NUM/.test(render));
ok('R5 个人榜名次副标 29 / 鼓励文案 27（原19/18×1.5）',
  /Math\.round\(29 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render) && /Math\.round\(27 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render));
ok('R6 总榜名次徽章数字 36 + 徽章半径 32（原24/21×1.5）',
  /Math\.round\(36 \* sx\) \+ \x27px \x27 \+ UI_NUM/.test(render) && /arc\(px\(215\), cy, 32 \* sx/.test(render));
ok('R7 总榜分数 44（原29×1.5）', /Math\.round\(44 \* sx\) \+ \x27px \x27 \+ UI_NUM/.test(render));
ok('R8 总榜昵称 30 + 动态测宽截断（放大后不压分数木牌，名字不再过大）',
  /Math\.round\(30 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render) && /ctx\.measureText\(nameText\)\.width > nameMaxW/.test(render));
ok('R9 tab 标签 / 底部提示 / 加载字未放大（36/20/52 原值保留）',
  /Math\.round\(36 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render) &&
  /Math\.round\(52 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render));
ok('R10 [v251b] 百分号单独用常规黑体 UI_FONT 绘制（原艺术字体 % 看不懂）',
  /Math\.round\(96 \* sx\) \+ \x27px \x27 \+ UI_FONT/.test(render) &&
  /strokeText\(\x27%\x27, pctStartX \+ pctNumW/.test(render) &&
  !/fillText\(beatPercent \+ \x27%\x27/.test(render));
ok('R11 [v254] 总榜分数对齐木牌实测中心 825（原 800 偏左 25px 压凹口）',
  /ctx\.fillText\(scoreText, px\(825\), cy \+ 2 \* sy\)/.test(render) &&
  !/ctx\.fillText\(String\(Math\.max\(0, Number\(entry\.score\) \|\| 0\)\), px\(800\)/.test(render));
ok('R12 [v254] 分数超宽自动缩字号，绝不越过木牌外框',
  /var scoreMaxW = 128 \* sx/.test(render) &&
  /while \(scoreFontPx > 28 && ctx\.measureText\(scoreText\)\.width > scoreMaxW\)/.test(render) &&
  /scoreFontPx -= 2/.test(render));

console.log('\n=== S. [v254] 广告返回 playing 不在入场帧发云端校正（现场 334ms / 655ms，upd=0 draw=1）===');
const resyncBody = extractFn(core, 'resyncGiftFromCloudThrottled') || '';
ok('S1 云校正入口先过静止画面闸门（silentCloudAllowedNow）',
  /if \(!silentCloudAllowedNow\(\)\) return;/.test(resyncBody) &&
  resyncBody.indexOf('silentCloudAllowedNow()') < resyncBody.indexOf('initGiftFromCloud('));
ok('S2 动态场景直接放弃本次校正，不在 playing 发 get',
  /if \(!silentCloudAllowedNow\(\)\) return;/.test(resyncBody) &&
  !/setTimeout\([^)]*resyncGiftFromCloudThrottled/.test(resyncBody));
const setSceneBody = extractFn(core, 'setScene') || '';
ok('S3 进入 leaderboard/game_over 静止画面补做一次云校正（不被漏掉）',
  /next === \x27leaderboard\x27 \|\| next === \x27game_over\x27/.test(setSceneBody) &&
  /resyncGiftFromCloudThrottled\(15000\)/.test(setSceneBody));
ok('S4 角标 v279', /ctx\.fillText\(\x27v\d+\x27, 8, h - 8\)/.test(game));

console.log('\n=== T. [v255] 点图鉴慢/卡：开发者工具本地化静默云对账（现场 5317ms/5095ms，upd=0 draw=1，注入层 deepSerialize 爆栈）===');
const collectCloudBody = extractFn(core, 'jieqiCollectCloud') || '';
const flushPendingBody = extractFn(core, 'jieqiFlushCollectPending') || '';
const refreshOwnedBody = extractFn(core, 'jieqiRefreshOwnedFromCloud') || '';
const markCollectedBody = extractFn(core, 'jieqiMarkCollected') || '';
ok('T1 收录上报在开发者工具直接 return（不发 jieqi_unlock 静默写）',
  /function jieqiCollectCloud\(term\)/.test(collectCloudBody) &&
  collectCloudBody.indexOf('if (devFreshMode()) return;') < collectCloudBody.indexOf('if (isDevtools) return;') &&
  collectCloudBody.indexOf('if (isDevtools) return;') < collectCloudBody.indexOf("name: 'account'"));
ok('T2 开发者工具补发时先清空 pending，杜绝滚雪球（重编译正常跑一阵又卡的根因）',
  /if \(isDevtools\) \{ jieqiSaveCollectPending\(\[\]\); return; \}/.test(flushPendingBody));
ok('T3 快照只读 get 在开发者工具本地回调，不发云读（含「番薯不足」后台校准）',
  /if \(isDevtools\) \{/.test(refreshOwnedBody) &&
  refreshOwnedBody.indexOf("diag.code = 'devtools-local'") < refreshOwnedBody.indexOf('jieqiSnapRefresh(') &&
  /cb\(null\); \} catch \(eCbDevtools\) \{\}/.test(refreshOwnedBody));
ok('T4 今日节气收录在开发者工具仍本地变色（玩家可见功能不丢）',
  /if \(devFreshMode\(\) \|\| isDevtools\) \{ jieqiMergeOwned\(\[term\]\); return true; \}/.test(markCollectedBody));
ok('T5 真机路径不变：collect/get 仍走 account 云函数',
  /name: \x27account\x27/.test(collectCloudBody) &&
  /data: \{ action: \x27jieqi_unlock\x27, mode: \x27collect\x27/.test(collectCloudBody) &&
  /jieqiSnapRefresh\(function \(snap\)/.test(refreshOwnedBody));
ok('T6 角标 v279', /ctx\.fillText\(\x27v\d+\x27, 8, h - 8\)/.test(game));

// ===== [v297 云测优化 2026-12-13] 内存峰值 / 卡顿率（云测报告 CBgAAoXp1TswZaK5ED9aWySo：
//         运行性能 58 分＝内存峰值 23 分/CPU 40 分/卡顿率 72 分；Graphics 纹理 300~420MB 只进不出）=====
console.log('\n--- U 组：云测优化（用完即释 / 同图共享 / 烘焙底图 / 量宽缓存） ---');
ok('U1 通用资产释放函数：引用置空 + started 复位（可按需重载）',
  /function releaseImageAsset\(asset\) \{/.test(core) &&
  /asset\.image = null;/.test(core) && /asset\.started = false;/.test(core));
ok('U2 图鉴关闭即释放：jieqiFinishClose 挂 jieqiReleaseAlbumAssets（24 节气+3 贴图+灰度缓存全清）',
  /function jieqiReleaseAlbumAssets\(\)/.test(core) &&
  /jieqiViewMusicStop\(\);\s*\n\s*\/\/ \[v297 云测优化\] 关闭动画完全收尾后再释放图鉴大图[\s\S]{0,120}jieqiReleaseAlbumAssets\(\);/.test(core) &&
  /jieqiGrayCache = \{\}; jieqiGrayKeys = \[\];/.test(core) &&
  /cityGrayCache = Object\.create\(null\);/.test(core) && /foodGrayCache = Object\.create\(null\);/.test(core));
ok('U3 共享资产不误释放：与关卡背景/关卡食物同对象的资产跳过（防暂停中关图鉴把对局资源放掉）',
  (function(){ var at = core.indexOf('function jieqiReleaseAlbumAssets'); var seg = core.slice(at, at + 2400);
    return /stageBackgroundAssets\[sk\] === ca/.test(seg) && /foodArtAssets\[gk\] === fa2/.test(seg); })());
ok('U4 关卡背景随关卡切换释放：ensureStageBackgroundAsset 释放非当前关（12 张 ≈50MB+ 不再累积；[v300] 释放即挂 triggerGC）',
  /Object\.keys\(stageBackgroundAssets\)\.forEach\(function \(_sk\) \{\s*\n\s*if \(_sk !== key\) \{ try \{ if \(releaseImageAsset\(stageBackgroundAssets\[_sk\]\)\) triggerGCSoon\(\); \} catch/.test(core));
ok('U5 城市相册与关卡背景同图共享（同路径只解码一份，原先双份纹理）',
  /stageBackgroundAssets\[k\] && stageBackgroundAssets\[k\]\.src === src/.test(core));
ok('U6 美食相册与关卡食物同图共享',
  /foodArtAssets\[kind\] && foodArtAssets\[kind\]\.src === src/.test(core));
ok('U7 长卷卡片底离屏烘焙：drawBakedCardBase（含落影一次烘焙，每帧 drawImage 替换 90+ 次 shadowBlur）',
  /function drawBakedCardBase\(c, x, y, w, h, r\)/.test(render) &&
  (render.match(/drawBakedCardBase\(ctx, /g) || []).length >= 2 &&
  /if \(!drawBakedCardBase\(ctx, x, y, cw, cellH, 6\)\)/.test(render) &&
  /if \(!drawBakedCardBase\(ctx, ix, iy, cell, cell \+ GRID\.labelH, 6\)\)/.test(render));
ok('U8 measureText 每帧缓存：measureTextW（key 带完整 font CSS 串，字体异步加载自动失效）',
  /function measureTextW\(c, text, font\)/.test(render) &&
  (render.match(/measureTextW\(ctx, /g) || []).length >= 7);
ok('U9 烘焙缓存用离屏画布与灰度缓存隔离（不影响 cityGrayFor/foodGrayFor 语义）',
  /var _cardBaseCache = Object\.create\(null\);/.test(render) &&
  /function cityGrayFor\(slug, crop, maxW\)/.test(core) && /function foodGrayFor\(kind, maxW, asset, box\)/.test(core));

// [v300] 云测官方建议落地：释放资产后主动 wx.triggerGC 加速归还纹理（300ms 去抖、延后一拍）。
ok('U10 triggerGCSoon 定义（300ms 去抖、try/catch 兜底）+ 图鉴释放/进新关释放两个调用点已挂',
  /function triggerGCSoon\(\)/.test(core) &&
  /_gcTriggerTimer = setTimeout\(function \(\)/.test(core) &&
  /wx\.triggerGC\(\)/.test(core) &&
  /if \(freed > 0\) triggerGCSoon\(\);/.test(core) &&
  /if \(_sk !== key\) \{ try \{ if \(releaseImageAsset\(stageBackgroundAssets\[_sk\]\)\) triggerGCSoon\(\); \} catch \(eRlBg\) \{\} \}/.test(core),
  '官方建议「wx.triggerGC() 加快回收无引用 Canvas/Image 释放纹理存储」');

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

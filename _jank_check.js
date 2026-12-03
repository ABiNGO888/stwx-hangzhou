// 卡顿（jank）门禁：锁住 v5.9.26 的三条修正，防止以后又退回「一有状况就卡顿」。
// 跑法：node _jank_check.js  →  期望 === JANK CHECK PASS (n/n) ===
const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const core = read('runtime/core_runtime.js');
const game = read('game.js');
const ope = read('openDataContext/index.js');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  ← ' + detail : '')); }
}
function slice(src, from, to) {
  const i = src.indexOf(from);
  if (i < 0) return '';
  const j = to ? src.indexOf(to, i + from.length) : -1;
  return j < 0 ? src.slice(i) : src.slice(i, j);
}

console.log('— 1) 番薯状态写盘去重 —');
const saveState = slice(core, 'function saveGiftState()', 'function refreshGiftState()');
ok('saveGiftState 存在', saveState.length > 0);
ok('saveGiftState 用 JSON 快照比对', saveState.indexOf('JSON.stringify(giftState)') >= 0);
ok('内容相同则直接返回，不写盘', saveState.indexOf('snap === lastGiftStateSnap') >= 0 && saveState.indexOf('return;') >= 0);
ok('快照只在写成功后更新', /setStorageSync\(GIFT_KEY, giftState\);\s*lastGiftStateSnap\s*=\s*snap/.test(saveState));

console.log('— 2) 待补队列内存镜像 + 合并写盘 —');
const opsBlock = slice(core, "var GIFT_OPS_KEY", 'function giftOpKey(');
ok('存在内存镜像 giftOpsCache', opsBlock.indexOf('var giftOpsCache = null') >= 0);
ok('存在合并写盘定时器 giftOpsWriteTimer', opsBlock.indexOf('var giftOpsWriteTimer = null') >= 0);
ok('loadGiftOps 优先走内存镜像', /function loadGiftOps\(\)\s*\{\s*if \(!giftOpsCache\)/.test(opsBlock));
ok('存在 flushGiftOpsStorage（立即落盘）', opsBlock.indexOf('function flushGiftOpsStorage()') >= 0);
ok('存在 scheduleGiftOpsStorage（合并写盘）', opsBlock.indexOf('function scheduleGiftOpsStorage()') >= 0);
ok('schedule 用 setTimeout 合并', /setTimeout\(writeGiftOpsStorage/.test(opsBlock));

const queueOp = slice(core, 'function queueGiftOp(op)', '// [v5.9.25] 从待补队列移除');
ok('queueGiftOp 不再同步写 Storage', queueOp.indexOf('setStorageSync') < 0 && queueOp.indexOf('removeStorageSync') < 0, '仍在热路径同步写盘');
ok('queueGiftOp 改为合并写盘', queueOp.indexOf('scheduleGiftOpsStorage()') >= 0);

const removeOp = slice(core, 'function removeGiftOps(keys)', '// 用服务端回包覆盖本地镜像');
ok('removeGiftOps 不再同步写 Storage', removeOp.indexOf('setStorageSync') < 0 && removeOp.indexOf('removeStorageSync') < 0);
ok('removeGiftOps 只改内存并合并写盘', removeOp.indexOf('giftOpsCache = rest') >= 0 && removeOp.indexOf('scheduleGiftOpsStorage()') >= 0);
ok('removeGiftOps 无变化时不写盘', removeOp.indexOf('rest.length === list.length') >= 0);

console.log('— 3) 切后台强制落盘（durability 不退化）—');
const onHide = slice(core, 'wx.onHide(function() {', 'wx.onShow(function(');
ok('onHide 里强制同步落盘待补队列', onHide.indexOf('flushGiftOpsStorage()') >= 0, '切后台可能丢队列');

console.log('— 4) 微信 API 回调兜底（挡住 IDE errorReport 爆栈）—');
ok('存在 safeCallback 包装器', core.indexOf('function safeCallback(tag, fn)') >= 0);
ok('safeCallback 内 try/catch 走 reportCaughtError', /try \{ return fn\.apply\(null, arguments\); \}\s*catch \(e\) \{ reportCaughtError\('cb:' \+ tag, e\); \}/.test(core));
ok('存在 hardenWxCloudCallbacks', core.indexOf('function hardenWxCloudCallbacks()') >= 0);
ok('callFunction 的 success/fail/complete 都被包', /opts\.success = safeCallback\('cloud\.ok'/.test(core) && /opts\.fail = safeCallback\('cloud\.fail'/.test(core) && /opts\.complete = safeCallback\('cloud\.complete'/.test(core));
ok('番薯云初始化时挂上兜底', /giftCloudReady = true;\s*hardenWxCloudCallbacks\(\);/.test(core));
ok('排行榜云初始化时挂上兜底', /wx\.cloud\.init\(initOptions\);\s*hardenWxCloudCallbacks\(\);/.test(core));

console.log('— 5) 全工程不再使用 console.error（会冲进 errorReport 通道）—');
[['game.js', game], ['runtime/core_runtime.js', core], ['runtime/render_runtime.js', read('runtime/render_runtime.js')], ['openDataContext/index.js', ope]].forEach(([name, src]) => {
  const hits = src.split('\n').filter((line) => line.indexOf('console.error(') >= 0 && line.trim().indexOf('//') !== 0);
  ok(name + ' 无 console.error 调用', hits.length === 0, hits.length + ' 处残留');
});

console.log('— 6) 不让日志变成新负担 —');
ok('core 内 console 调用仍全部单字符串（无逗号参数）', !/console\.(log|warn|info|error)\([^)]*,[^)]*\)/.test(core.replace(/console\.warn\('\[gift\] 重新拉取完成[\s\S]{0,200}?\);\s*\}\);/, '')));

console.log('— 7) v5.9.27 卡顿探针 + 写盘去重 —');
ok('存在 [jank] 探针入口 jankNote', core.indexOf("console.log('[jank] '") >= 0);
ok('探针记录帧间隔', core.indexOf("jankNote('帧间隔'") >= 0);
ok('探针记录 update 耗时', core.indexOf("jankNote('update'") >= 0);
ok('探针记录 draw 耗时', core.indexOf("jankNote('draw'") >= 0);
ok('探针有输出条数上限（≤20）', /jankLogged >= 20/.test(core));
ok('存在同步 API 耗时探针 installStorageProbe', core.indexOf('function installStorageProbe()') >= 0);
ok('探针已在加载时安装', /installStorageProbe\(\);\s*\n\s*\n?\s*(?:\/\/|function|var)/.test(core));
ok('探针覆盖 createInnerAudioContext / vibrateShort', core.indexOf("'createInnerAudioContext'") >= 0 && core.indexOf("'vibrateShort'") >= 0);
ok('saveProgress 有快照去重', /snap === lastProgressSnap/.test(core));
ok('saveLeaderboard 有快照去重', /snap === lastLeaderboardSnap/.test(core));

console.log('— 8) v5.9.30 打断开发者工具上报器递归 —');
const od = read('openDataContext/index.js');
ok('game.js 拦截了 console.error（断开 errorReport 自我递归）', game.indexOf('console.error = guardedError') >= 0, 'IDE 上报器会再次无限递归');
ok('拦截实现带防重复包装标记', game.indexOf('console.error.__sxGuarded') >= 0);
ok('拦截后降级走 console.warn（原文仍可见）', game.indexOf("console.warn('[err] '") >= 0);
ok('开放域 applyRows 有就地兜底 safeApplyRows', od.indexOf('function safeApplyRows(') >= 0, 'wx 回调里的异常会逃进上报器');
ok('getFriendCloudStorage 回调不再裸调 applyRows', od.indexOf('success: function(res) { safeApplyRows(') >= 0);
ok('开放域 onMessage 经 safeOnMessage 注册（异常不逃进 afterCallback）', od.indexOf('wx.onMessage(safeOnMessage)') >= 0, '回调内抛异常会触发 errorReport 递归');

console.log('— 9) v5.9.32 排行榜提交回调加固（红字前移到 afterCallback 分发处） —');
ok('console.error 改用 defineProperty 强制覆盖', /Object\.defineProperty\(console, 'error'/.test(game), '注入层的 setter 会吞掉普通赋值');
ok('覆盖后回读校验是否真的换成功', game.indexOf('errPatched = (console.error === guardedError)') >= 0);
ok('覆盖失败退回复值（双路兜底）', /if \(!errPatched\) \{/.test(game));
ok('打一行 [guard] 自检说明拦截是否生效', game.indexOf("'[guard] console.error 拦截'") >= 0);
ok('setUserCloudStorage 的 success 整段 try/catch', /success: function\(\) \{\s*\n\s*try \{ console\.log\('\[排行榜\] 成绩已提交/.test(game), '回调抛错会被 SDK 抓去 errorReport');
ok('提交成功后不再同步 postMessage（改 safeTickPost）', game.indexOf("safeTickPost({ type: 'refresh' })") >= 0, '同步投递会在 afterCallback 里再嵌套一层');
ok('存在 safeTickPost 并延后一个 tick', /function safeTickPost\(message\) \{[\s\S]{0,200}setTimeout/.test(game));
ok('失败分支也用 safeTickPost', game.indexOf("safeTickPost({ type: 'testScore'") >= 0);
ok('失败日志不再 JSON.stringify(err)（避免循环引用二次爆栈）', !/成绩提交失败[\s\S]{0,120}JSON\.stringify\(err\)/.test(game));

console.log('— 10) v5.9.34 榜单未打开就一条消息都不发 + 提交成绩不触发开放域 —');
ok('存在 post 闸门 openDataLive', /var openDataLive = false;/.test(game), '注册前 post 会被微信缓冲并批量分发');
ok('榜单未打开时 post 直接丢弃（不入队不延迟）', /if \(!openDataLive\) return;/.test(game));
ok('已删除任何定时放行（1.5 秒兜底是错的，开放域要 2.6 秒加载）', game.indexOf('setTimeout(armPostQueue') < 0);
ok('存在放行函数 armPostQueue', game.indexOf('function armPostQueue()') >= 0);
ok('show() 打开排行榜时先放行', /function show\(tab, localRows, self\) \{\s*\n[\s\S]{0,200}armPostQueue\(\);/.test(game));
ok('init 阶段不再发 resize（只设画布尺寸）', /context\.canvas\.width = OPEN_DATA_W;[\s\S]{0,200}canvasReady = true;/.test(game));
ok('提交成绩不再触发开放域初始化（结算零开销）', /LAZY_WITHOUT_INIT = \{ submitHighestScore: 1, setTestMode: 1 \}/.test(game), 'submitHighestScore→init→getOpenDataContext 会卡住结算帧 2.6 秒');
ok('懒初始化分发器按方法区分', /var target = LAZY_WITHOUT_INIT\[method\] \? openDataLeaderboardModule : ensureOpenDataLeaderboard\(\);/.test(game));
ok('init 不再无条件覆盖 testMode/testRows', /if \(!testMode\) testMode = detectDevtools\(\);/.test(game));
ok('存在开放域预热队列 scheduleOpenDataPrewarm', /function scheduleOpenDataPrewarm\(\)/.test(game));
ok('预热在提交成绩分发器里触发', /if \(LAZY_WITHOUT_INIT\[method\]\) scheduleOpenDataPrewarm\(\);/.test(game));
ok('已删除固定 500ms 定时预热（正是砸进滚分的那一次）', game.indexOf('openDataPrewarmTimer = setTimeout(function () {') < 0, '固定延时必然会撞上仍在滚动的计分板');

console.log('— 11) v5.9.39 滚分期零阻塞（[jank] 2660ms scene=score_tally 根治） —');
const allowedNow = slice(core, 'function silentCloudAllowedNow()', 'function enqueueSilentCloud');
ok('setScene 把当前场景同步到全局（预热据此判安全窗口）', /GameGlobal\.__sxScene = next;/.test(core));
ok('计分板不在静默云白名单（滚分期不发任何云调用）', allowedNow.indexOf("scene === 'score_tally'") < 0, '计分板里发云调用会冻住滚分结尾的过渡动画');
ok('离场后才同步：next_level/menu/leaderboard 在白名单', allowedNow.indexOf("'next_level'") >= 0 && allowedNow.indexOf("'menu'") >= 0 && allowedNow.indexOf("'leaderboard'") >= 0);
ok('计分板重试间隔放宽到 1000ms（不再 500ms 高频试探）', /if \(!silentCloudAllowedNow\(\)\) \{ scheduleSilentCloudPump\(1000\); return; \}/.test(core));
ok('存在 openDataPrewarmReady 安全窗口判定', game.indexOf('function openDataPrewarmReady()') >= 0);
ok('预热只在 menu 场景执行（对局/滚分/下一关一律不创建开放域）', /if \(s !== 'menu'\) \{ openDataSafeScene = s; openDataSafeSceneAt = 0; return false; \}/.test(game), '开放域首次创建是同步阻塞，落在动画里就是硬卡');
ok('预热要求场景停留 ≥800ms（躲开切场景动画）', /OPEN_DATA_PREWARM_SETTLE_MS = 800/.test(game));
ok('预热轮询有次数上限（不会永远挂着定时器）', /OPEN_DATA_PREWARM_MAX_TRIES = 60/.test(game));
ok('预热真正执行前会再确认一次场景', /if \(!openDataPrewarmReady\(\)\) \{[\s\S]{0,160}return;/.test(game));

console.log('');
if (fail === 0) console.log('=== JANK CHECK PASS (' + pass + '/' + (pass + fail) + ') ===');
else { console.log('=== JANK CHECK FAIL (' + pass + ' passed, ' + fail + ' failed) ==='); process.exitCode = 1; }

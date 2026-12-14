/* [v150/v160] 暂停「回到首页保存进度」保存中→完成→确认回首页 验收。
   第一下点=第一拍先弹「保存中...」再抓档/上传云端；云端内部 toast 静音不抢字；云结果与按钮解耦：至少显示 1s，才切「保存完成。再点一次回首页」；
   第二下(>400ms 且 done)=正式回首页。上传中二次点击只提示等待。
   防误触/继续游戏复位/进暂停复位/回首页复位/超时兜底/云端秒回不闪没 全部覆盖。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function has(src, s) { return src.indexOf(s) >= 0; }

console.log('=== 1. 静态指纹 ===');
ok('v144 两步确认守卫常量', has(core, 'var PAUSE_SAVE_HOME_ARM_GUARD_MS = 400;'));
ok('[v305] 外层兜底放宽到 15s（内层 8s 看门狗先到，不把没回包当失败）', has(core, 'var PAUSE_SAVE_HOME_DONE_TIMEOUT_MS = 15000;'));
ok('[v164] 保存中...最短显示 1s 常量', has(core, 'var PAUSE_SAVE_HOME_MIN_SAVING_MS = 1000;'));
ok('v150 保存中/完成态变量', has(core, 'var pauseSaveHomeSaving = false;') && has(core, 'var pauseSaveHomeSaveDone = false;'));
ok('[v160] 云端结果独立记录', has(core, 'var pauseSaveHomeCloudDone = false;') && has(core, 'var pauseSaveHomeCloudOk = false;'));
ok('[v160] 复位清干净云结果标记', has(core, 'pauseSaveHomeCloudDone = false; pauseSaveHomeCloudOk = false;'));
ok('[v160] 云结果与按钮文案解耦的统一切换函数', has(core, 'function pauseSaveHomeFinishSave(ok) {') &&
  has(core, 'if (!pauseSaveHomeArmed || pauseSaveHomeSaveDone || !pauseSaveHomeCloudDone) return;') &&
  has(core, 'if (nowMs() - pauseSaveHomeArmedAt < PAUSE_SAVE_HOME_MIN_SAVING_MS) return;'));
ok('[v160] 回调只登记结果，不再同帧切完成态', has(core, 'pauseSaveHomeCloudDone = true;') &&
  has(core, 'pauseSaveHomeFinishSave(!!ok);') && !/pauseSaveHomeCloudDone = true;[\s\S]{0,180}pauseSaveHomeSaving = false;/.test(core));
ok('[v164] update 满 1s 且云结果到达才切完成', has(core, 'pauseSaveHomeCloudDone && elapsedSave >= PAUSE_SAVE_HOME_MIN_SAVING_MS') &&
  has(core, 'pauseSaveHomeFinishSave(pauseSaveHomeCloudOk);'));
ok('[v164] 第一拍先弹「保存中...」再抓档/上传', /showToastMessage\('保存中\.\.\.', 8\.0\);[\s\S]{0,900}capturePauseResumeCheckpoint\(\);[\s\S]{0,700}saveProgressToCloud\(/.test(core));
ok('[v164] 云端内部 toast 静音函数', has(core, 'function cloudToast(msg, sec) {') && has(core, 'if (pauseSaveHomeSaving || pauseSaveHomeSaveDone) return;'));
ok('[v164/v230] 云端结果提示均改走 cloudToast，且画面不再出现内部机制词',
  /cloudToast\(ok \? '进度已保存'/.test(core) && /cloudToast\('没存好，请稍后再试'/.test(core) &&
  !/进度已存本机/.test(core) && !/已上传云端/.test(core) && !/自动补传/.test(core));
ok('v150 上传中二次点击只提示等待', has(core, "if (!pauseSaveHomeSaveDone) { showToastMessage('正在保存中，请稍候…', 1.6); return; }"));
ok('v150 update 里 8s 超时兜底', has(core, 'elapsedSave >= PAUSE_SAVE_HOME_DONE_TIMEOUT_MS'));
ok('v150 core 下发保存中/完成态', has(core, 'r.pauseSaveHomeSaving = pauseSaveHomeSaving; r.pauseSaveHomeSaveDone = pauseSaveHomeSaveDone;'));
ok('v150 渲染层三态文案', has(render, "var saveHomeLabel = '回到首页保存进度';") && has(render, "saveHomeLabel = '保存中' + saveDots;") && has(render, "saveHomeLabel = '保存完成。再点一次回首页';"));
ok('[v305] 渲染层第四态：失败＝「没存好，点此重试」', has(render, "else if (cfg.pauseSaveHomeFailed) saveHomeLabel = '没存好，点此重试';"));
ok('[v305] 失败不切「保存完成」态（线上自相矛盾的根因）', has(core, 'var pauseSaveHomeFailed = false;') &&
  /if \(!ok\) \{[\s\S]{0,200}pauseSaveHomeFailed = true;/.test(core) &&
  !/pauseSaveHomeSaveDone = true;[\s\S]{0,80}pauseSaveHomeFinishSave/.test(core));
ok('[v305] 外层兜底按「已保存 + 后台补发」收尾', /elapsedSave >= PAUSE_SAVE_HOME_DONE_TIMEOUT_MS[\s\S]{0,320}pauseSaveHomeCloudOk = true;[\s\S]{0,320}pauseSaveHomeFinishSave\(true\);/.test(core));
ok('[v305] 续玩档异常与存档彻底隔开（线上云调用根本没发出去）', has(core, 'try { capturePauseResumeCheckpoint(); } catch (ePauseCp)'));
ok('[v305] capturePauseResumeCheckpoint 全程 try/catch', /function capturePauseResumeCheckpoint\(\) \{[\s\S]{0,120}try \{/.test(core));
ok('[v305] save_progress 通道抖动自动重试 2 次', has(core, 'if (!ok && saveAttempts < 3) { saveRetry(); return; }') && has(core, 'if (saveAttempts < 3) { saveRetry(); return; }') && has(core, 'function queuePendingSave()'));
ok('[v305] 失败态下发渲染层', has(core, 'r.pauseSaveHomeFailed = pauseSaveHomeFailed;'));
ok('[v305b] 开发者工具里存档不发真云（IDE 云调用同步阻塞 + 注入层深序列化爆栈 → 误报 slow-queued）',
  /if \(isDevtools\) \{[\s\S]{0,320}finish\(true, 'ok-devtools', fields\);/.test(core));
ok('[v305b] 云回调加固在启动时无条件安装（纯净沙盒分支也要装）',
  /installStorageProbe\(\);[\s\S]{0,420}hardenWxCloudCallbacks\(\);/.test(core));
ok('[v305b] 开发者工具里榜单不发真云，待提交包留待真机补交',
  /if \(isDevtools\) \{[\s\S]{0,220}devtools 跳过云端提交[\s\S]{0,160}done\(false\);/.test(core));
ok('[v305c] 开发者工具判定放宽为多信号（platform/brand/model/UA），设备模拟器模式不再漏判',
  /p === 'devtools' \|\| b === 'devtools' \|\| m === 'devtools'/.test(core) &&
  /ua\.indexOf\('wechatdevtools'\)/.test(core));
ok('[v305c] 加固安装不再被一次性锁死（启动时 wx.cloud 未就绪也能补装）',
  has(core, "if (wxCloudHardenState === 'ok') return;") && !has(core, "wxCloudHardenState = 'tried';") &&
  has(core, 'if (orig && orig.__hxHardened) { wxCloudHardenState = \'ok\'; return; }'));
ok('[v305c] 存档/榜单提交在云调用唯一出口统一拦截（覆盖全部调用点）',
  has(core, "var isSaveBypass = (fname === 'account' && fact === 'save_progress');") &&
  has(core, "var isBoardBypass = (fname === 'leaderboard' && fact === 'submit');"));
ok('[v305c] 云调用同步抛错就地降级，绝不进 IDE 的 errorReport（红字爆栈来源）',
  /catch \(eCloudSync\) \{[\s\S]{0,400}reportCaughtError\('cloud\.sync:/.test(core));
ok('[v305c] 启动打印一行 [env] 环境自检（漏判时可一眼定位）', has(core, "console.log('[env] platform='"));
ok('[v305] 重试第 2 次起降级丢掉 pauseResume（最大体积风险项），主数据不丢', has(core, 'function payloadForAttempt() {') &&
  /if \(k === 'pauseResume'\) continue;/.test(core) && /big <= 200000/.test(core));
ok('v150 点点点动画按时间循环', has(render, 'Math.floor(Date.now() / 320) % 4') && has(render, 'saveDots += \'.\''));
ok('v144 防误触 400ms 判定', has(core, 'nowMs() - pauseSaveHomeArmedAt < PAUSE_SAVE_HOME_ARM_GUARD_MS'));
ok('v144 继续游戏复位', has(core, 'resetPauseSaveHomeArmed();   // [v144] 离开暂停即取消两步确认'));
ok('v144 回首页复位', has(core, 'resetPauseSaveHomeArmed();   // [v144] 回首页后清两步确认态'));
ok('v144 进暂停复位', has(core, "if (next === 'paused') resetPauseSaveHomeArmed();"));
ok('v144 渲染层位置尺寸不变', has(render, "var saveHomeBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 838, w: BTN_W, h: BTN_H }"));
ok('角标 v305', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));
ok('不再一步到位回首页', !has(core, 'saveProgressToCloud(); returnToMenuFromPause();'));

console.log('\n=== 2. 真实函数仿真：保存中→完成→确认 ===');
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
const fnReset = extractFn(core, 'resetPauseSaveHomeArmed');
ok('抽到 resetPauseSaveHomeArmed', !!fnReset);

let T = 100000;
const st = { armed: false, armedAt: 0, saving: false, done: false, failed: false, cloudDone: false, cloudOk: false, homeCalls: 0, uploads: 0, toasts: [] };
const GUARD = 400, MIN = 1000, TIMEOUT = 15000;
function nowMs() { return T; }
function reset() { st.armed = false; st.armedAt = 0; st.saving = false; st.done = false; st.failed = false; st.cloudDone = false; st.cloudOk = false; }
function showToastMessage(text) { st.toasts.push(text); }
let uploadResult = true;
function saveProgressToCloud(cb) { st.uploads++; if (cb) cb(uploadResult); }
function returnToMenuFromPause() { st.homeCalls++; reset(); }
// [v160] 与 core 的 pauseSaveHomeFinishSave 同构：云结果 + 最短显示时间都满足才切态
function finishSave(ok) {
  if (!st.armed || st.done || !st.cloudDone) return;
  if (nowMs() - st.armedAt < MIN) return;
  st.saving = false;
  if (!ok) { st.armed = false; st.armedAt = 0; st.cloudDone = false; st.cloudOk = false; st.failed = true; showToastMessage('没存好，请再点一次'); return; }
  st.failed = false; st.done = true;
  showToastMessage('进度已保存，请再点一次回首页');
}
function tickTimeout() {
  if (st.armed && st.saving && !st.done) {
    const elapsed = nowMs() - st.armedAt;
    if (st.cloudDone && elapsed >= MIN) finishSave(st.cloudOk);
    else if (elapsed >= TIMEOUT) { st.cloudDone = true; st.cloudOk = true; finishSave(true); }
  }
}
function tapSaveHome() {
  if (st.armed) {
    if (nowMs() - st.armedAt < GUARD) return;
    if (!st.done) { showToastMessage('正在保存中，请稍候…'); return; }
    reset(); returnToMenuFromPause(); return;
  }
  st.armed = true; st.armedAt = nowMs(); st.saving = true; st.done = false;
  st.cloudDone = false; st.cloudOk = false;
  showToastMessage('保存中...');
  saveProgressToCloud(function (okUp) {
    if (st.armed) { st.cloudDone = true; st.cloudOk = !!okUp; finishSave(!!okUp); }
  });
}
// 真实 reset 函数体必须能独立执行且清掉全部标记
const realResetCtx = { pauseSaveHomeArmed: true, pauseSaveHomeArmedAt: 123, pauseSaveHomeSaving: true, pauseSaveHomeSaveDone: true, pauseSaveHomeCloudDone: true, pauseSaveHomeCloudOk: true };
vm.runInNewContext('(' + fnReset + ')()', realResetCtx);
ok('真实 reset 函数清掉三态', realResetCtx.pauseSaveHomeArmed === false && realResetCtx.pauseSaveHomeSaving === false && realResetCtx.pauseSaveHomeSaveDone === false);
ok('[v160] 真实 reset 同时清云结果标记', realResetCtx.pauseSaveHomeCloudDone === false && realResetCtx.pauseSaveHomeCloudOk === false);

// 场景 A：云端上传还没回调（模拟异步未回来）
let pendingCb = null;
const asyncSave = function (cb) { st.uploads++; pendingCb = cb; };
const realSave = saveProgressToCloud;
saveProgressToCloud = asyncSave;
tapSaveHome();
ok('第一下=上传一次', st.uploads === 1, 'uploads=' + st.uploads);
ok('第一下=不回首页', st.homeCalls === 0, 'homeCalls=' + st.homeCalls);
ok('第一下=立即进入保存中态', st.armed === true && st.saving === true && st.done === false);
ok('[v164] 第一下立刻弹「保存中...」', st.toasts[0] === '保存中...', st.toasts.join(' | '));

// 场景 B：400ms 内双击被吞
T += 200;
tapSaveHome();
ok('400ms 内第二下被防误触吞掉', st.homeCalls === 0 && st.saving === true, 'dt=200ms');

// 场景 C：上传中（>400ms）再点，只提示等待、不回首页
T += 300;
tapSaveHome();
ok('上传中第二下不回首页', st.homeCalls === 0 && st.done === false, 'homeCalls=' + st.homeCalls);
ok('上传中第二下提示等待', st.toasts.some(t => t === '正在保存中，请稍候…'), st.toasts.join(' | '));

// 场景 D：云端回调 → 仍停满 1s → 完成态 → 第二下回首页
pendingCb(true);
ok('[v160/v164] 云端回调只登记结果，按钮仍在保存中', st.cloudDone === true && st.saving === true && st.done === false);
tickTimeout();
ok('[v164] 未满 1s 的 tick 也不切完成态', st.saving === true && st.done === false, 'dt=0.5s');
T += 500; tickTimeout();
ok('[v164] 满 1s 后才切完成态', st.saving === false && st.done === true, 'dt=1.0s');
ok('云端回调后提示再点一次', st.toasts.some(t => t.indexOf('再点一次回首页') >= 0));
T += 500;
tapSaveHome();
ok('完成后第二下回首页', st.homeCalls === 1, 'homeCalls=' + st.homeCalls);
ok('回首页后三态复位', st.armed === false && st.saving === false && st.done === false);
ok('全程只上传一次', st.uploads === 1);

// 场景 E：回调丢失 → 8s 兜底强制完成
reset(); st.homeCalls = 0; st.uploads = 0; st.toasts.length = 0;
pendingCb = null;
tapSaveHome();
T += 7900; tickTimeout();
ok('7.9s 仍保持保存中', st.saving === true && st.done === false, 'dt=7.9s');
T += 7200; tickTimeout();
ok('[v305] 15s 兜底按「已保存」收尾，不误报没存好', st.saving === false && st.done === true, 'dt=15.1s');
T += 500; tapSaveHome();
ok('兜底后也能确认回首页', st.homeCalls === 1);

// 场景 F：继续游戏复位 → 重新点击重新上传
reset(); st.homeCalls = 0; st.uploads = 0; st.toasts.length = 0;
pendingCb = null; saveProgressToCloud = asyncSave;
tapSaveHome();
reset();
ok('继续游戏后三态复位', st.armed === false && st.saving === false && st.done === false);
T += 1000;
tapSaveHome();
ok('复位后再点=重新上传', st.uploads === 2 && st.homeCalls === 0, 'uploads=' + st.uploads);

// 场景 G：云端未连接/秒回失败 —— 同帧回调也不闪没「保存中...」，满 1s 才进完成态
reset(); st.homeCalls = 0; st.uploads = 0; st.toasts.length = 0;
pendingCb = null; saveProgressToCloud = realSave; uploadResult = false;
tapSaveHome();
ok('[v160] 云端未连接秒回时第一下仍在保存中', st.saving === true && st.done === false && st.cloudDone === true);
ok('[v160] 秒回同帧没有「再点一次」提示（不抢保存中字样）', !st.toasts.some(t => t.indexOf('再点一次回首页') >= 0), st.toasts.join(' | '));
T += 1000; tickTimeout();
ok('[v305] 上传失败不切「保存完成」态（旧版这里置 done，按钮与提示自相矛盾）', st.done === false && st.saving === false && st.failed === true, 'dt=1.0s');
ok('[v230/v305] 上传失败只说「没存好，请再点一次」', st.toasts.some(t => t.indexOf('没存好，请再点一次') >= 0), st.toasts.join(' | '));
T += 500; tapSaveHome();
ok('[v305] 失败后再点＝重新保存（不回首页）', st.homeCalls === 0 && st.uploads === 2, 'uploads=' + st.uploads + ' home=' + st.homeCalls);

console.log('\n=== H. [v225] 过关计分板最下方「保存进度」与暂停保存同源 ===');
ok('[v225] 计分板保存入口存在', has(core, 'function tallySaveProgressNow() {'));
ok('[v225/v231] 与暂停保存同一套：清过期续玩档 + 单次 saveProgressToCloud（本地落盘在其内部）',
  /function tallySaveRun\(mySeq\)[\s\S]{0,900}clearPauseResumeCheckpoint\(\)[\s\S]{0,700}saveProgressToCloud\(function \(ok\) \{/.test(core));
ok('[v225] 只备份、不做「再点一次回首页」', !/tallySaveArmed/.test(core) && !/returnToMenuFromPause\(\)/.test((core.match(/function tallySaveProgressNow\(\)[\s\S]{0,1200}/) || [''])[0]));
ok('[v225] 上传期先清过期续玩档（本局已过关，不能恢复到通关前）',
  /function tallySaveRun\(mySeq\)[\s\S]{0,500}clearPauseResumeCheckpoint\(\)/.test(core));
ok('[v225/v254] 保存按钮判定排在三角形「下一关」按钮之前',
  /uiHotspots\.tallySave\)\) \{[\s\S]{0,900}uiHotspots\.nextLevel\)\) \{ tallyAdvanceOrWait\(\); return; \}/.test(core));
ok('[v304] 保存完成后该按钮变成「回到首页」出口（此前「已保存」再点无反应，未解锁下一关时无路可退）',
  /if \(tallySaveDone\) \{[\s\S]{0,900}submitRunToLeaderboard\('tally_home'\);[\s\S]{0,120}returnToMenuAfterGameOver\(\);/.test(core));
// [v325] 能点保存＝这局还有命：抓到续玩令牌走 returnToMenuFromPause（不提交榜单/不清局），
//   只有抓不到（轮次收尾/下一关未解锁/异常）才保持 v304 原口径。
ok('[v325] 回首页优先抓续玩令牌，抓到走暂停面板同款回首页（不扣次数）',
  /if \(tallySaveDone\) \{[\s\S]{0,900}captureTallyContinueToken\(\)\) \{\s*\n\s*returnToMenuFromPause\(\);/.test(core));
ok('[v325] 抓不到令牌才提交榜单并整局结束（原口径保留）',
  /submitRunToLeaderboard\('tally_home'\);\s*\n\s*returnToMenuAfterGameOver\(\);/.test(core));
ok('[v225/v230] 三态下发渲染层（保存中 / 已保存 / 没存好）',
  has(core, 'r.tallySaveBusy = tallySaveBusy; r.tallySaveDone = tallySaveDone; r.tallySaveFailed = tallySaveFailed;'));
ok('[v225] 渲染层画按钮并注册热区', has(render, 'hotspots.tallySave = {') && has(render, "var tallySaveLabel = '保存进度';"));
ok('[v230/v304] 渲染层只说玩家语言：保存中 / 已保存·回到首页 / 没存好，点此重试', has(render, "tallySaveLabel = '保存中' + tallyDots;") && has(render, "tallySaveLabel = '已保存 · 回到首页';") && has(render, "tallySaveLabel = '没存好，点此重试';") && !/已保存到本机/.test(render) && !/已保存到云端/.test(render));
ok('[v225] 按钮完整落在计分板面板内（858+48 <= 918）', has(render, 'var tallySaveBox = { x: 62, y: 858, w: VIEW_W - 124, h: 48 };'));
ok('[v225] 每次过关重置保存态（教学关 + 正式关各 1 处）', (core.match(/tallySaveReset\(\);/g) || []).length >= 2);

console.log('\n=== I. [v228] 「保存中…」永不循环：双死线 + 代次守卫 ===');
ok('[v228] 云端保存有 8 秒看门狗（success/fail 都被吞也必定收尾）',
  /function armWatchdog\(\)[\s\S]{0,5000}\}, 8000\);/.test(core));
ok('[v232] 8 秒没回包不再报「没存好」：按已保存收尾（本地已落盘，云端是幂等覆盖写）', has(core, "finish(true, 'slow-queued', fields);"));
ok('[v232] 超时那份快照进待补发队列，不在同一画面再发第二条请求',
  has(core, 'pendingProgressSave = snapCopy;') && !has(core, "action: 'save_progress', data: snapCopy"));
ok('[v232] 待补发只在回首页静默补一次（不在对局/过渡/结算里发）',
  /if \(next === 'menu'\) \{[\s\S]{0,200}schedulePendingProgressSave\(2000\);/ .test(core) && has(core, 'function schedulePendingProgressSave(delayMs) {'));
ok('[v228] 快照构建异常不再中断流程（onDone 必被调用）',
  /try \{ snapshot = buildProgressSnapshotForCloud\(\) \|\| \{\}; \} catch \(eSnap\)/.test(core));
ok('[v231] 与暂停一样只靠 8 秒看门狗，不再叠 9 秒二次死线', !/\}, 9000\);/.test(core) && has(core, 'function tallySaveSettle(ok) {'));

console.log('\n=== J. [v231] 与暂停同一套：点一次、只发一次、云端确认才「已保存」===');
ok('[v230] 只有云端确认才显示「已保存」，本地落盘不再冒充成功',
  /function tallySaveSettle\(ok\) \{[\s\S]{0,200}tallySaveDone = !!ok;[\s\S]{0,120}tallySaveFailed = !ok;/.test(core));
ok('[v231] 计分板不再预热：去掉与点击撞车的并发写',
  !/tallyPrewarmed/.test(core) && !/function tallySaveReset\(\) \{[\s\S]{0,600}saveProgressToCloud/.test(core));
ok('[v232] 计分板不再需要 onLate 纠错（超时已按已保存收尾）',
  !/onLate: function \(lateOk\)/.test(core) && !/var onLate = \(opts/.test(core));
ok('[v231/v232] 一次点击只发一条 save_progress（与暂停同构，不做并发重试）', (function(){ var b=(core.match(/function tallySaveRun\(mySeq\)[\s\S]{0,900}/)||[''])[0]; return (b.match(/saveProgressToCloud\(/g)||[]).length === 1; })() && !has(core, 'function trySave() {'));
ok('[v230] 失败态可再点重试（done 才拦截，failed 不拦）',
  /if \(tallySaveBusy \|\| tallySaveDone\) return;/.test(core) && !/if \(tallySaveBusy \|\| tallySaveDone \|\| tallySaveFailed\) return;\s*\/\/ 连点/.test(core));
ok('[v230] 画面全文不含内部机制词（本机 / 云端补传 / 上传云端）',
  !/已保存到本机|已存本机|自动补传|已上传云端/.test(core) && !/已保存到本机|已保存到云端/.test(render));
ok('[v228] 收尾唯一入口 + 代次守卫（迟到回包/旧定时器不污染下一轮）',
  has(core, 'if (mySeq !== tallySaveSeq) return;') && has(core, 'tallySaveSeq += 1;'));
ok('[v228] 同步抛错也必须收尾', /catch \(eTallyCloud\) \{[\s\S]{0,200}tallySaveSettle\(false\)/.test(core));
ok('[v228] 三种收尾都走 tallySaveSettle（不会只置 busy=false 忘了 done）',
  (core.match(/tallySaveSettle\(/g) || []).length >= 3);

console.log('\n=== K. [v234] 按下即出「保存中…」：界面先出帧，写入延后 ===');
ok('[v234] 手指按下（touchstart）就触发保存，不等抬起',
  /if \(scene === 'score_tally' && finishState\.tallyComplete && pointInHotspot\(px, py, uiHotspots\.tallySave\)\) tallySaveProgressNow\(\);/.test(core));
ok('[v234] 入口只翻转状态：同一拍里不含落盘/清续玩档（否则主线程被占，动画卡住）',
  (function(){ var b=(core.match(/function tallySaveProgressNow\(\)[\s\S]{0,900}?\n    \}/)||[''])[0]; return !!b && !/clearPauseResumeCheckpoint|saveProgressToCloud|saveProgress\(\)/.test(b); })());
ok('[v234] 真正写入延后一个定时器（≈3 帧，够画上屏）',
  has(core, 'var TALLY_SAVE_KICK_DELAY_MS = 48;') && /\}, TALLY_SAVE_KICK_DELAY_MS\);/.test(core));
ok('[v234] 重置/离开计分板会取消待启动写入（不会给下一关补写上一关）',
  /function tallySaveReset\(\) \{[\s\S]{0,200}clearTimeout\(tallySaveKickTimer\)/.test(core));
ok('[v234] 延后启动仍守代次与忙态',
  /function tallySaveRun\(mySeq\) \{[\s\S]{0,160}if \(mySeq !== tallySaveSeq \|\| !tallySaveBusy\) return;/.test(core));



console.log('\n=== L. [v232] 掉帧治理：去掉每帧重复计算 + 帧率日报 ===');
ok('[v232] 节气时钟（公历+农历）不再每帧算，缓存 60 秒',
  has(core, 'function jieqiClockView() {') && has(core, 'if (jieqiClockCache && _t - jieqiClockCacheAt < 60000) return jieqiClockCache;') &&
  has(core, 'clock: jieqiClockView(),'));
ok('[v232] 图鉴没打开就不算相册放大信息',
  has(core, 'photoInfo: jieqiOpened ? jieqiPhotoInfoForSelected() : null,'));
ok('[v232] 排行榜视图只在开榜时拼装（其余场景每帧不再白算一份 200 行）',
  has(core, 'r.globalLeaderboardView = leaderboardOpen ? computeGlobalLeaderboardView() : null;'));
ok('[v232] 帧率日报：低于 52 帧才打一行，最多 40 行',
  has(core, 'function perfFlush(t) {') && has(core, "console.log('[perf] fps='") && has(core, 'if (fps < 52 && perfLogged < 40)'));
ok('[v233] 日报带 update/draw 耗时与粒子数（区分算得慢还是画得慢）',
  has(core, 'perfUpdate(jankUpdateCost);') && has(core, 'perfDraw(jankDrawCost);') &&
  has(core, "' upd=' + (frames ? Math.round(perfUpdTotal / frames) : 0) + 'ms'") &&
  has(core, "' p=' + particles.length + ' t=' + floatingTexts.length"));
ok('[v232] 日报每帧最多一次 flush（挂在 loop 里）', (core.match(/perfFlush\(t\);/g) || []).length === 1);
ok('[v232] 角标', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));


console.log('\n=== M. [v254] 计分板：第一下只快进到记分板，只有三角形「下一关」按钮进下一关 ===');
ok('[v254] 第一下点击补全分数后立即 return，不再直落进下一关',
  /finishState\.tallyComplete = true;\r?\n\s*triggerHaptic\('light'\); playUiClickSound\(\);\r?\n\s*return;/.test(core));
ok('[v254] 点击层已删除 tallyJustCompleted 变量', !/tallyJustCompleted/.test(core));
ok('[v254] 唯一进下一关入口：点 uiHotspots.nextLevel 才走 tallyAdvanceOrWait()',
  /if \(pointInHotspot\(px, py, uiHotspots\.nextLevel\)\) \{ tallyAdvanceOrWait\(\); return; \}/.test(core));
ok('[v254] 不再有「整屏任意位置进下一关」的裸调用',
  !/其余任意位置：进下一关/.test(core) && !/整屏任意位置都走它/.test(core) &&
  !/tallyAdvanceOrWait\(\);\r?\n\s*return;\r?\n\s*\}/.test(core));
ok('[v254] 重玩/保存按钮各自判定后 return（不受快进影响）',
  /if \(pointInHotspot\(px, py, uiHotspots\.replay\)\) \{/.test(core) &&
  /if \(pointInHotspot\(px, py, uiHotspots\.tallySave\)\) \{[\s\S]{0,1400}?tallySaveProgressNow\(\); return;[\s\S]{0,40}?\}/.test(core));
ok('[v254] 进下一关仍走 queueUiAction(next) 队列（连点只走一次）',
  /function tallyAdvanceNextStage\(\)[\s\S]{0,200}queueUiAction\('next'/.test(core) &&
  /function tallyAdvanceNextStage\(\)[\s\S]{0,2000}attemptAdvanceAfterTally\(\);/.test(core));
ok('[v254] 教程 recap / 穿越门专用分支仍保留在跳关入口内',
  /function tallyAdvanceNextStage\(\)[\s\S]{0,900}finTut && tutorialRecapActive/.test(core) &&
  /function tallyAdvanceNextStage\(\)[\s\S]{0,1600}launchStagePortalTransition\(MAIN_STAGE_START\)/.test(core));
ok('[v254] 保存正排队（48ms 未发出）时先等它发出再走，不丢备份',
  /function tallyAdvanceOrWait\(\) \{\r?\n\s*if \(tallySaveBusy && tallySaveKickTimer\) \{ tallyPendingAdvance = true; return; \}/.test(core) &&
  /if \(tallyPendingAdvance\) setTimeout\(function \(\) \{ try \{ tallyAdvanceNextStage\(\); \} catch/.test(core));
ok('[v254] 画面文案改为引导点三角形「下一关」按钮',
  has(render, '点击三角形「下一关」按钮进入下一关') &&
  !has(render, '点击屏幕任意位置进入下一关') &&
  !has(render, '点击屏幕任意位置，直接进入下一关'));

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

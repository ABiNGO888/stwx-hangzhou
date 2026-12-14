/* [v151] 暂停保存「续玩档」验收：命/整局状态存档，回首页点 PLAY 直接续玩、不重复扣次数。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const cloudFn = fs.readFileSync(path.join(ROOT, 'cloudfunctions/account/index.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function has(src, s) { return src.indexOf(s) >= 0; }

console.log('=== 1. 续玩档静态指纹 ===');
ok('v151 独立续玩 key（与死亡复活档隔离）', has(core, "var PAUSE_RESUME_KEY = 'super_tongue_axi_v151_pause_resume_checkpoint';") && !has(core, 'PAUSE_RESUME_KEY = REVIVE_CHECKPOINT_KEY'));
ok('v151 有效期 24 小时', has(core, 'var PAUSE_RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000;'));
ok('v151 pauseResumeIsValid 用独立有效期', /function pauseResumeIsValid[\s\S]{0,320}PAUSE_RESUME_MAX_AGE_MS/.test(core));
ok('v151 capturePauseResumeCheckpoint 存在', has(core, 'function capturePauseResumeCheckpoint()'));
ok('v151 capture 只写内存快照不污染复活档', has(core, "var cp = captureReviveCheckpoint('');   // 只写内存快照，绝不污染死亡复活档"));
ok('v151 restorePauseResumeCheckpoint 存在', has(core, 'function restorePauseResumeCheckpoint()'));
ok('v151 恢复后回 playing 且清 busy', has(core, "setScene('playing');") && has(core, 'reviveOffer.busy = false;'));
ok('v151 恢复后清续玩档（防重复恢复）', /function restorePauseResumeCheckpoint[\s\S]{0,700}clearPauseResumeCheckpoint\(\);/.test(core));
ok('v151 暂停第一下保存时抓整局档', has(core, 'capturePauseResumeCheckpoint();'));
ok('[v164/v305] 先弹「保存中...」再抓档/上传（v305 抓档已加 try 隔离，间距放宽）', /showToastMessage\('保存中\.\.\.', 8\.0\);[\s\S]{0,900}capturePauseResumeCheckpoint\(\);[\s\S]{0,700}saveProgressToCloud\(/.test(core));
ok('v151 PLAY 点击先试续玩、成功则跳过扣次数', /pointInHotspot\(px,py,uiHotspots\.play\)[\s\S]{0,320}if \(restorePauseResumeCheckpoint\(\)\) \{ showToastMessage\('已继续上次保存的进度', 2\.2\); return; \}/.test(core));
ok('v151 PLAY 失败回退才弹次数面板（v325 起中间隔着计分板令牌续局一档）', /if \(restorePauseResumeCheckpoint\(\)\) \{ showToastMessage[\s\S]{0,400}showMenuPlayStatusPopup\(\);/.test(core));
ok('v151 开新局 startRun 清续玩档', has(core, 'clearPauseResumeCheckpoint();  // [v151] 真开新局才丢弃续玩档；续玩路径不经过 startRun'));
ok('v151 续玩档含完整局状态', has(core, 'stageIndex: stageIndex,') && has(core, 'runStats: clone(runStats),') && has(core, 'player: clone(player),'));
ok('v151 云端快照携带 pauseResume', has(core, "grab('pauseResume'"));
ok('v151 云函数白名单放行 pauseResume', has(cloudFn, "'playerProfile', 'pauseResume'"));
ok('v151 云函数仍限 32KB/字段（超限单字段丢弃不影响其它）', has(cloudFn, 'if (!s || s.length > PROGRESS_MAX_BYTES) continue;'));
ok('v230 角标', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));
ok('[v190] 榜单种子兜底不再用 cloudLeaderboardReady 判据（旧判据在拉取失败+缓存空时跳过兜底导致空榜）', (() => {
  const m = core.match(/function ensureGlobalLeaderboardSeed[\s\S]{0,900}?if \(([^\n]+)\) return rows;/);
  if (!m) return false;
  const cond = m[1];
  return cond.indexOf('cloudLeaderboardReady') < 0 && /rows\.length >= 2/.test(cond) && /cloudLeaderboardConnected/.test(cond);
})(), '判据应为 rows.length>=2 || cloudLeaderboardConnected');
ok('[v190] 启动错峰预拉云端榜落地缓存（换设备/清存储后开榜有真实数据）', (() => {
  return /initCloudLeaderboard\(\);[\s\S]{0,420}setTimeout\(function \(\) \{ refreshLeaderboardFromCloud\(/.test(core);
})());
ok('[v189] 授权缓存不再依赖 city（微信新版 getUserProfile 不返回 city，旧判据导致每次重启重复弹授权）', (() => {
  const at = core.indexOf('function requestPlayerProfile(');
  const seg = core.slice(at, at + 900);
  const reuse = /if \(playerProfile\.authorized && \(playerProfile\.nickName \|\| playerProfile\.avatarUrl\)\)/.test(seg);
  const noCityGate = !/playerProfile\.authorized && playerProfile\.city/.test(seg) &&
    !/playerProfile\.authorized && !playerProfile\.city/.test(seg);
  return reuse && noCityGate;
})());
ok('[v189] 现场大屏 kiosk 授权链不受影响（game.js v92 强制重授权仍在）',
  has(game, "wx.removeStorageSync(PROFILE_KEY_LOCAL)") && has(game, "pf.__kioskVerifiedVersion === 89"));

console.log('\n=== 2. 有效期判定（真实函数） ===');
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
const fnValid = extractFn(core, 'pauseResumeIsValid');
ok('抽到 pauseResumeIsValid', !!fnValid);
let NOW = 1000000;
function valid(v) {
  return vm.runInNewContext('(' + fnValid + ')(__v)', { __v: v, nowMs: function () { return NOW; }, PAUSE_RESUME_MAX_AGE_MS: 24 * 60 * 60 * 1000 });
}
const good = { version: 1, savedAt: NOW - 1000, stageIndex: 3, runtimeLevel: { foods: [] }, runStats: { hearts: 2 }, player: { x: 1 } };
ok('新鲜完整存档有效', valid(good) === true);
ok('无存档无效', valid(null) === false && valid(undefined) === false);
ok('版本不符无效', valid(Object.assign({}, good, { version: 2 })) === false);
ok('缺 hearts 局状态无效', valid(Object.assign({}, good, { runStats: null })) === false);
ok('缺玩家无效', valid(Object.assign({}, good, { player: null })) === false);
NOW += 24 * 60 * 60 * 1000 + 1;
ok('超过24h失效', valid(good) === false, 'dt=24h+1ms');

console.log('\n=== 3. PLAY 流程仿真（真实口径） ===');
let store = null;
let consumed = 0, started = 0, restored = 0;
function saveCp(cp) { store = cp; }
function loadCp() { return store; }
function clearCp() { store = null; }
function restorecp() {
  const cp = loadCp();
  if (!valid(cp)) { clearCp(); return false; }
  clearCp(); restored++; return true;   // 内部恢复整局；仿真只验分支
}
function consumePlayEnergy() { consumed++; return true; }
function beginFormalPlay() { started++; }
function playTap() {
  if (!restorecp()) { if (consumePlayEnergy()) beginFormalPlay(); }
}
function pauseSaveTap() {
  saveCp({ version: 1, savedAt: NOW = 1000000, stageIndex: 3, runtimeLevel: {}, runStats: { hearts: 2 }, player: {} });
}
pauseSaveTap();
NOW = 1000000 + 5000;
playTap();
ok('保存后点 PLAY=续玩', restored === 1 && started === 0 && consumed === 0, 'restored=' + restored + ' consumed=' + consumed);
playTap();
ok('续玩档用完后再点=正常开局扣次数', consumed === 1 && started === 1, 'consumed=' + consumed + ' started=' + started);
pauseSaveTap();
NOW = 1000000 + 24 * 60 * 60 * 1000 + 2000;
playTap();
ok('过期续玩档不续玩、走正常扣次数', consumed === 2 && restored === 1 && store === null, 'consumed=' + consumed);


// ===== [v197] 排行榜点击反馈与云端查询解耦 =====
var renderSrc = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
console.log('=== [v197] 排行榜查询中反馈（非阻塞） ===');
ok('[v197] 新增 leaderboardLoading 状态 + token + 超时',
   has(core, 'var leaderboardLoading = false;') && has(core, 'var leaderboardLoadToken = 0;') &&
   has(core, 'var leaderboardLoadTimeout = null;'));
ok('[v197] 点击当帧先置查询中再强制渲染一帧（马上出字）',
   /leaderboardLoading = true;[\s\S]{0,160}draw\(\);/.test(core));
ok('[v197] 云端 list 与开放数据域通信延到下一拍',
   /setTimeout\(function \(\) \{[\s\S]{0,1400}refreshLeaderboardFromCloud\(finishLoad\);/.test(core) &&
   /refreshLeaderboardFromCloud\(finishLoad\);[\s\S]{0,220}openDataLeaderboard\.show/.test(core));
ok('[v197] 查询完成回调只认当前 token', /function finishLoad\(\) \{[\s\S]{0,90}if \(loadToken !== leaderboardLoadToken\) return;/.test(core));
ok('[v197] 关闭榜单作废在途请求（token++ 且清超时）',
   /function closeLeaderboard\(\)[\s\S]{0,340}leaderboardLoadToken\+\+[\s\S]{0,160}clearTimeout\(leaderboardLoadTimeout\)/.test(core));
ok('[v197] 8 秒兜底放行，断网不一直转圈', /\}, 8000\);/.test(core) && has(core, 'if (!leaderboardLoading) return;'));
ok('[v197] 查询状态下发渲染层', has(core, 'r.leaderboardLoading = leaderboardLoading;'));
ok('[v197] 渲染层文字「排行榜查询中」+ 动态点点点',
   has(renderSrc, "'排行榜查询中' + loadingDots") &&
   /dotPhase = Math\.floor\([\s\S]{0,90}\* 3\) % 4/.test(renderSrc));
ok('[v197] loading 分支热点先登记、后提前返回（可关闭/切 tab）',
   /if \(cfg\.leaderboardLoading && !hasLbCacheRows\) \{[\s\S]{0,900}ctx\.restore\(\);[\s\S]{0,40}return;/.test(renderSrc));
ok('[v197] loading 分支不画榜单行（避免半旧半新闪现）',
   /if \(cfg\.leaderboardLoading && !hasLbCacheRows\) \{[\s\S]{0,1200}ctx\.restore\(\);[\s\S]{0,40}return;[\s\S]{0,600}var top10/.test(renderSrc));
ok('[v292] 本地有数据时查询不遮榜：右上角「云端更新中…」提示 + 先渲染本地榜',
   /var hasLbCacheRows = \(\(cfg\.leaderboard \|\| \[\]\)\.length > 0\) \|\|/.test(renderSrc) &&
   /if \(cfg\.leaderboardLoading\) \{[\s\S]{0,300}云端更新中…/.test(renderSrc));
ok('[v292] 开榜不再自动巡览：startLeaderboardAutoScroll 重置到顶部（scrollY=0）',
   /cancelLeaderboardAutoScroll\(\);\s*\n\s*leaderboardScrollY = 0;\s*\n\s*\}/.test(core));
ok('[v292] 云端结果回来后不拽动滚动位置（只 clamp）',
   /if \(leaderboardOpen\) clampLeaderboardScroll\(\);/.test(core) &&
   !/if \(leaderboardOpen\) scrollLeaderboardToRank\(/.test(core));


// ===== [v198] 排行榜 5 分钟缓存（省流量/秒开）=====
console.log('=== [v198] 排行榜查询缓存 ===');
ok('[v198] 5 分钟 TTL 常量与时间戳变量',
   has(core, 'var CLOUD_LB_TTL_MS = 5 * 60 * 1000;') && has(core, 'var cloudLbFetchedAt = 0;'));
ok('[v198] 云端拉取成功时记录时间戳',
   /cloudLeaderboardConnected = true;[\s\S]{0,90}cloudLbFetchedAt = nowMs\(\);/.test(core));
ok('[v198] 提交分数清零缓存（分数变了必须重查）',
   /runStats\.submitted = true;[\s\S]{0,150}cloudLbFetchedAt = 0;/.test(core));
ok('[v198] 缓存新鲜时开榜直接用缓存、不出查询中',
   /if \(cloudLbFetchedAt > 0 && nowMs\(\) - cloudLbFetchedAt < CLOUD_LB_TTL_MS\) \{[\s\S]{0,220}leaderboardLoading = false;/.test(core));
ok('[v198] 缓存分支不发云端 list 请求',
   /if \(cloudLbFetchedAt > 0[\s\S]{0,900}\}, 0\);[\s\S]{0,60}return;[\s\S]{0,120}\/\/ \[v197\]/.test(core) &&
   !/if \(cloudLbFetchedAt > 0[\s\S]{0,900}refreshLeaderboardFromCloud/.test(core));
ok('[v198] 缓存分支强制渲染一帧（秒开）',
   /if \(cloudLbFetchedAt > 0[\s\S]{0,700}try \{ draw\(\); \} catch \(eLbCachedDraw\)/.test(core));

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

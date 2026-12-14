// 静态自检：游戏圈推荐接入（v113）
// 用法：node _verify_game_recommend.js
// 只做静态断言，不真机、不云调用。运行前确保四个文件语法已 node --check。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const core = read('runtime/core_runtime.js');
const render = read('runtime/render_runtime.js');
const game = read('game.js');
const account = read('cloudfunctions/account/index.js');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? '  → ' + detail : '')); }
}
function has(s, needle) { return s.indexOf(needle) >= 0; }

console.log('\n=== 1. 云函数：服务端定价 + 每日幂等 ===');
ok('account 白名单含 game_recommend:5（[v326] 降为 5）', /DAILY_TASK_REWARDS\s*=\s*\{[^}]*game_recommend\s*:\s*5/.test(account));
ok('account 仍走 credit_task 幂等出口', has(account, "action === 'credit_task'") && has(account, 'handleCreditTask'));

console.log('\n=== 2. 客户端发奖出口 ===');
ok('DAILY_TASKS 注册 game_recommend（[v326] reward 5）', /\{[^}]*id:\s*'game_recommend'[^}]*reward:\s*5/.test(core));
ok('markRecommendedAndReward 调 creditDailyTask', has(core, "creditDailyTask('game_recommend'") && has(core, 'function markRecommendedAndReward'));

console.log('\n=== 3. 推荐组件封装 ===');
ok('createPageManager 能力检测', has(core, 'function gameRecommendApiReady') && has(core, 'wx.createPageManager'));
ok('OPENLINK 官方常量', has(core, 'TWFRCqV5WeM2AkMXhKwJ03MhfPOieJfAsvXKUbWvQFQtLyyA5etMPabBehga950uzfZcH3Vi3QeEh41xRGEVFw'));
ok('mgr.load openlink', /mgr\.load\(\{\s*openlink:/.test(core));
ok('showGameRecommend 入口', has(core, 'function showGameRecommend'));
ok('destroy 回调 isRecommended 判定', has(core, "mgr.on('destroy'") && has(core, 'res.isRecommended === true'));
ok('低版本 fallback 计推荐', has(core, 'show:fallback-legacy'));
ok('诊断对象 __gameRecommendDiag', has(core, '__gameRecommendDiag'));

console.log('\n=== 4. 24h 频率控制 ===');
ok('冷却常量 24h', has(core, 'RECOMMEND_COOLDOWN_MS = 24 * 60 * 60 * 1000'));
ok('冷却键 storage', has(core, "RECOMMEND_LAST_KEY = 'super_tongue_axi_recommend_last_at'"));
ok('recommendCoolingDown 判定', has(core, 'function recommendCoolingDown'));
ok('成功后才写时间戳', /setStorageSync\(RECOMMEND_LAST_KEY/.test(core));

console.log('\n=== 5. 结算页：破纪录资格 + 按钮 ===');
ok('gameOverState 带 recommendEligible/Shown', /recommendEligible:\s*false,\s*recommendShown:\s*false/.test(core));
ok('破纪录判定早于提交', has(core, 'bestBefore') && has(core, 'scoreNow > bestBefore'));
ok('资格含破纪录+冷却+能力', /isNewRecord && !recommendCoolingDown\(\) && gameRecommendApiReady\(\)/.test(core));
ok('结算页点击入口', has(core, 'uiHotspots.gameOverRecommend') && has(core, "showGameRecommend('game_over')"));
ok('渲染端绘制推荐按钮', has(render, 'hotspots.gameOverRecommend = recBtn') && has(render, '推荐游戏 +10番薯'));
ok('推荐资格下发渲染', has(core, 'r.recommendView ='));

console.log('\n=== 6. 首页入口已移除（v114）===');
ok('首页热区已删', !has(render, 'hotspots.menuRecommend'));
ok('首页「荐」绘制已删', !has(render, "ctx.fillText('荐'"));
ok('首页点击分支已删', !has(core, 'uiHotspots.menuRecommend') && !has(core, "showGameRecommend('menu')"));
ok('图鉴热区仍在 x=368', has(render, 'hotspots.menuJieqi = { x: 368'));

console.log('\n=== 7. 与广告错开 ===');
ok('回首页前捕获标记', has(core, 'var shownRecommendThisRun'));
ok('展示过推荐则跳过插屏', /if \(!shownRecommendThisRun\)[\s\S]{0,120}maybeShowInterstitialAd/.test(core));

console.log('\n=== 8. 版本号 ===');
ok('changelog v114', has(game, '[v114 · 2026-12-08]'));
ok('角标 v230', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n=== 9. 云函数需重新部署提示 ===');
ok('changelog 标注需部署 account', has(game, '需重新部署该云函数才生效'));

console.log('\n=== 10. 微信社交分享图配置（v131）===');
ok('聊天转发图 5:4', has(game, "SOCIAL_SHARE_IMAGE_FRIEND = 'assets/share_cover_5x4.jpg'"));
ok('朋友圈图 1:1', has(game, "SOCIAL_SHARE_IMAGE_TIMELINE = 'assets/share_cover_1x1.jpg'"));
ok('聊天回调用 5:4', /onShareAppMessage[\s\S]{0,180}SOCIAL_SHARE_IMAGE_FRIEND/.test(game));
ok('朋友圈回调用 1:1', /onShareTimeline[\s\S]{0,180}SOCIAL_SHARE_IMAGE_TIMELINE/.test(game));
ok('两个分享菜单都开启', has(game, "menus: ['shareAppMessage', 'shareTimeline']"));
const img5x4 = path.join(ROOT, 'assets/share_cover_5x4.jpg');
const img1x1 = path.join(ROOT, 'assets/share_cover_1x1.jpg');
ok('5:4 分享图文件存在', fs.existsSync(img5x4) && fs.statSync(img5x4).size > 10000);
ok('1:1 分享图文件存在', fs.existsSync(img1x1) && fs.statSync(img1x1).size > 10000);
function jpegSize(file) {
  const b = fs.readFileSync(file);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const marker = b[i + 1];
    if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
      return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return [0, 0];
}
const s5 = jpegSize(img5x4), s1 = jpegSize(img1x1);
ok('5:4 尺寸 810×648', s5[0] === 810 && s5[1] === 648, s5.join('x'));
ok('1:1 尺寸 810×810', s1[0] === 810 && s1[1] === 810, s1.join('x'));

console.log('\n========================================');

console.log('\n=== 10. 暂停「回到首页保存进度」[v140] ===');
ok(has(render, 'hotspots.pauseSaveHome = {'), '暂停面板注册第 5 个按钮热区');
ok(has(render, "ctx.fillText('回到首页保存进度', VIEW_W / 2, saveHomeBtn.y + BTN_H / 2 + 7)"), '按钮文案正确');
ok(has(render, 'var panel = { x: 38, y: 96, w: VIEW_W - 76, h: 838 }'), '暂停面板上移加高容纳 5 个按钮');
ok(has(core, 'function buildProgressSnapshotForCloud()'), '上传前构建进度快照');
ok(has(core, "data: { action: 'save_progress', data: snapshot }"), '调用 account.save_progress');
ok(has(core, 'saveProgressToCloud(function (ok) {'), '[v144] 第一下只上传、回调提示再点一次');
ok(has(core, "cloudToast(ok ? '进度已保存' : '没存好，请稍后再试', 2.6)"), '上传结果有提示（v230 起只说玩家语言）');
ok(has(core, 'GameGlobal.__saveProgressDiag'), '存档诊断可真机排查');
ok(has(account, "if (action === 'save_progress') return await handleSaveProgress(openid, event);"), '云函数支持 save_progress');
ok(has(account, 'const PROGRESS_FIELDS = ['), '云函数字段白名单');
ok(has(account, 'playerId: openid, potatoBank: 0, totalEarned: 0'), '云函数不采信客户端余额');
ok(!has(core, "queueUiAction('save_home'"), '[v142] 保存按钮不再走延迟队列（第一下立即生效）');
ok(has(core, 'dailyLoginPopup.continueToPlay = false; dailyLoginPopup.timer = 0;'), '[v142] 回首页清待弹窗，不弹选关');
ok(has(render, 'var continueBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 760') && has(render, 'var saveHomeBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 838'), '[v142] 保存按钮放最下面，继续游戏上移');
console.log('  结果：' + pass + ' PASS / ' + fail + ' FAIL');
console.log('========================================\n');
process.exit(fail === 0 ? 0 : 1);

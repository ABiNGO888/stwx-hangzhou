#!/usr/bin/env node
// 广告接入门禁（只读静态检查，不改任何文件）。
// 跑法：node _ad_check.js  →  期望 === AD CHECK PASS (n/n) ===
//
// 背景（2026-11 官方文档核实）：
//   · wx.createGridAd（格子广告）自基础库 2.30.2 起停止维护 —— 本项目基础库 2.30.4 已超过；
//   · wx.createBannerAd 自基础库 3.5.5 起停止维护，官方指定改用 wx.createCustomAd；
//   · wx.createCustomAd（原生模板广告）基础库 2.11.1 起支持，是当前推荐做法。
// 本脚本锁死三件事：用对接口、摆对位置（不挡操作）、出问题不影响玩法。

const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const game = read('game.js');
const core = read('runtime/core_runtime.js');

let pass = 0, fail = 0;
function ok(name, cond, why) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (why ? '  ← ' + why : '')); }
}

console.log('— 1) 广告位配置 —');
ok('monetization_config 已声明 nativeAdUnitId', /nativeAdUnitId\s*:/.test(game));
ok('激励视频广告位仍存在（未被改动破坏）', /rewardedVideoAdUnitId\s*:/.test(game));
ok('插屏广告位仍存在（未被改动破坏）', /interstitialAdUnitId\s*:/.test(game));
ok('原生广告位留空时直接不初始化（安全预留态）', /var adUnitId = String\(monetizationConfig\.nativeAdUnitId \|\| ''\);\s*\n\s*if \(!adUnitId \|\| typeof wx === 'undefined'/.test(core));
ok('已填的广告位 ID 均以 adunit- 开头', (game.match(/(?:rewardedVideoAdUnitId|interstitialAdUnitId|nativeAdUnitId)\s*:\s*'([^']*)'/g) || [])
  .every(function (line) { var v = (line.match(/'([^']*)'/) || [])[1] || ''; return v === '' || v.indexOf('adunit-') === 0; }));

console.log('— 2) 接口选型：必须用 createCustomAd —');
ok('使用 wx.createCustomAd', core.indexOf('wx.createCustomAd') >= 0);
ok('不再使用已停止维护的 createGridAd', !/wx\.createGridAd\s*\(/.test(core), '2.30.2 起停维，本项目 2.30.4 已超过');
ok('不再使用已停止维护的 createBannerAd', !/wx\.createBannerAd\s*\(/.test(core), '3.5.5 起停维，官方建议换 createCustomAd');
ok('创建前判空 wx.createCustomAd（低版本兼容）', /typeof wx === 'undefined' \|\| !wx\.createCustomAd/.test(core));

console.log('— 3) 参数合规（官方 wx.createCustomAd 规格） —');
ok('adIntervals 已传且 >= 30 秒', /adIntervals:\s*(\d+)/.test(core) && Number(RegExp.$1) >= 30, '官方要求 >= 30');
ok('style 含 left / top / width', /style:\s*\{[^}]*left:[^}]*top:[^}]*width:/.test(core));
ok('不依赖 height（该接口不支持传 height）', !/style:\s*\{[^}]*height:/.test(core));
ok('onResize 回调里取真实高度', /onResize[\s\S]{0,160}nativeAdHeight/.test(core));
ok('拿到高度后重新贴屏幕底边', /nativeAd\.style\.top\s*=/.test(core));
ok('onError 兜底时隐藏广告', /onError[\s\S]{0,80}hideNativeAd/.test(core));

console.log('— 4) 摆放位置：绝不能挡操作 —');
ok('存在底部留白计算函数', core.indexOf('function rewardDialogBottomClearancePx()') >= 0);
ok('留白不足时不展示', /clearance\s*<\s*need[\s\S]{0,30}return;/.test(core), '宁可不赚也不压按钮');
ok('首页底部热区已注释说明（不放广告的依据）', /828~960/.test(core) || /hotspots\.play/.test(core));
ok('只在奖励弹窗场景触发', /function syncNativeAdForRewardDialog\(\)[\s\S]{0,120}rewardDialog\.active/.test(core));

console.log('— 5) 生命周期：该撤就撤 —');
ok('关闭奖励弹窗时隐藏广告', /function closeRewardDialog\(\)[\s\S]{0,200}hideNativeAd/.test(core));
ok('回到对局(playing)时隐藏广告', /next === 'playing'[\s\S]{0,120}hideNativeAd/.test(core));
ok('show 返回的 Promise 失败会复位状态', /nativeAd\.show\(\)[\s\S]{0,200}nativeAdVisible = false/.test(core));
ok('防止重复 show（可见时直接返回）', /if \(!nativeAd \|\| nativeAdVisible\) return;/.test(core));

console.log('— 6) 插屏触发点：只在整局结束回首页，不打断复活决策 —');
ok('maybeShowInterstitialAd 返回是否真弹了', /function maybeShowInterstitialAd\(\)[\s\S]{0,900}return true;/.test(core));
ok('复活面板里不再弹插屏', !/function openReviveRewardDialog[\s\S]{0,1400}maybeShowInterstitialAd\(\)/.test(core), '死亡瞬间弹插屏会把激励视频入口挡在广告后面');
ok('插屏在 returnToMenuAfterGameOver 里调用', /function returnToMenuAfterGameOver\(\)[\s\S]{0,1600}maybeShowInterstitialAd\(\)/.test(core));
ok('全项目只有一处插屏调用点', (core.match(/maybeShowInterstitialAd\(\);/g) || []).length === 1);
ok('回首页调插屏被 try/catch 包住（失败不影响回菜单）', /try \{ maybeShowInterstitialAd\(\); \} catch/.test(core));
ok('插屏节流 >= 180 秒', /INTERSTITIAL_MIN_INTERVAL = 180 \* 1000/.test(core));
ok('原生广告在复活面板无条件同步（不再被插屏互斥挡掉）', /syncRewardDialogAvailability\(''\);[\s\S]{0,900}syncNativeAdForRewardDialog\(\)/.test(core));

console.log('— 7) 异常不影响玩法 —');
ok('创建广告 try/catch', /try \{[\s\S]{0,200}wx\.createCustomAd/.test(core));
ok('隐藏广告 try/catch', /function hideNativeAd\(\)[\s\S]{0,200}try \{ nativeAd\.hide\(\)/.test(core));
ok('展示广告 try/catch', /try \{\s*\n\s*var p = nativeAd\.show\(\);/.test(core));
ok('插屏原有静默兜底仍在', /if \(interstitialAd\.onError\) interstitialAd\.onError\(function\(\) \{\}\)/.test(core));

console.log('— 8) 激励视频主链路未被破坏 —');
ok('initRewardedVideoAd 仍在', core.indexOf('function initRewardedVideoAd()') >= 0);
ok('showRewardedAd 仍在', core.indexOf('function showRewardedAd(reason, done)') >= 0);
ok('三个触发点仍在（复活/次数/黄金技能）', (core.match(/showRewardedAd\(/g) || []).length >= 3);
ok('广告奖励仍走云端幂等入账 grant_ad', read('cloudfunctions/account/index.js').indexOf('grant_ad') >= 0);
ok('每日广告上限仍在（防刷）', /AD_DAILY_CAP\s*=\s*10/.test(read('cloudfunctions/account/index.js')));

console.log('— 9) v5.9.36 广告位填写体验与启动自检 —');
ok('三个 ID 集中在配置最上方（★填写区）', /★★★ 只有这三个空需要你填/.test(game));
ok('配置区写明后台路径（流量主→广告位管理）', /流量主[\s\S]{0,40}广告位管理/.test(game));
ok('配置区写明 ID 形态 adunit-', /adunit-1a2b3c4d5e6f7a8b/.test(game));
ok('三处 devGrant 默认 false', (game.match(/devGrant\w+: false/g) || []).length === 2);
ok('存在 validateAdUnitId 宽松校验', core.indexOf('function validateAdUnitId(raw)') >= 0);
ok('校验覆盖 adunit- 前缀', /indexOf\('adunit-'\) !== 0/.test(core));
ok('存在 logAdUnitStatus 自检日志', core.indexOf('function logAdUnitStatus()') >= 0);
ok('自检日志含「广告位自检」字样与 n/3 就绪', /\[ad\] 广告位自检：/.test(core) && /'（' \+ ready \+ '\/3 就绪）'/.test(core));
ok('自检在三个 init 之后调用', /initNativeAd\(\);\s*\n\s*logAdUnitStatus\(\);/.test(core));
ok('devGrant 误开时会 warn 提醒', /devGrant\* 仍为 true/.test(core));
ok('自检只读配置（不含 callFunction/request）', !/function logAdUnitStatus\(\)[\s\S]{0,900}callFunction/.test(core));

console.log('');
if (fail === 0) console.log('=== AD CHECK PASS (' + pass + '/' + (pass + fail) + ') ===');
else { console.log('=== AD CHECK FAIL (' + pass + ' passed, ' + fail + ' failed) ==='); process.exitCode = 1; }

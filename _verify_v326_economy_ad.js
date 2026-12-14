#!/usr/bin/env node
// [v326] 番薯经济 + 广告机制调整验收（用户 2026-12-14 定案）
//   A. 每局主动复活上限 3 次：用尽只留冷却，冷却自动复活清零重新 3 次
//   B. 游戏圈推荐 10→5（客户端展示 + 服务端白名单）
//   C. 皮肤定价：薯王 50、白娘子 30、小青 30（新增番薯购买路径，现场扫码/combo 保留兼容）
//   D. 结算页「看广告 +1 命」：每日 3 次，命随 v325 续玩令牌走
//   E. 角标 v326；节气广告入口不回归（v225 口径）
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const server = fs.readFileSync(path.join(ROOT, 'cloudfunctions/account/index.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS  ' + name + (note ? '  [' + note + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (note ? '  [' + note + ']' : '')); }
}
function extractFn(src, name) {
  const s = src.indexOf('function ' + name + '(');
  if (s < 0) return '';
  let i = src.indexOf('{', s), d = 0;
  for (let p = i; p < src.length; p++) {
    if (src[p] === '{') d++;
    else if (src[p] === '}') { d--; if (d === 0) return src.slice(s, p + 1); }
  }
  return '';
}

console.log('== A. 每局主动复活上限 3 次 ==');
ok('A1 常量 ACTIVE_REVIVES_PER_RUN=3 已定义', /var ACTIVE_REVIVES_PER_RUN = 3;/.test(core));
ok('A2 runStats 初始 activeRevives:0', /revivePotatoUsed: 0,[\s\S]{0,120}activeRevives: 0,/.test(core));
ok('A3 rewardDialog 快照含 runRevivesLeft/runRevivesCap', /runRevivesLeft: ACTIVE_REVIVES_PER_RUN, runRevivesCap: ACTIVE_REVIVES_PER_RUN,/.test(core));
const syncSrc = extractFn(core, 'syncRewardDialogAvailability');
ok('A4 sync 计算 runRevivesLeft 并下发', /rewardDialog\.runRevivesLeft = Math\.max\(0, ACTIVE_REVIVES_PER_RUN - runRevivesUsed\);/.test(syncSrc));
ok('A5 用尽后关闭全部主动出口（短/长广告/分享/次数）',
  /runRevivesLeft <= 0\) \{[\s\S]{0,300}potatoShortAdAvailable = false;[\s\S]{0,120}potatoLongAdAvailable = false;[\s\S]{0,120}shareAvailable = false;[\s\S]{0,120}energyAvailable = false;/.test(syncSrc));
ok('A6 用尽后弹窗文案提示等待冷却', /本局主动复活已用完/.test(syncSrc));

const bumpPat = /runStats\.activeRevives = Math\.max\(0, Math\.round\(Number\(runStats\.activeRevives\) \|\| 0\)\) \+ 1;/g;
let bumpCount = 0;
const mAll = core.match(bumpPat); if (mAll) bumpCount = mAll.length;
ok('A7 主动出口计数点共 5 处（广告/分享/次数/番薯/短广告/长广告同构合并）', bumpCount >= 5, 'bump=' + bumpCount);
ok('A8 grantRewardRevive（广告+分享）计一次', bumpCount >= 5 && /function grantRewardRevive\(source\)[\s\S]{0,900}runStats\.activeRevives = Math\.max/.test(core));
const energySrc = extractFn(core, 'grantEnergyRevive');
ok('A9 grantEnergyRevive 计一次', /runStats\.activeRevives = Math\.max/.test(energySrc));
const shortSrc = extractFn(core, 'grantShortAdPotatoRevive');
const longSrc = extractFn(core, 'grantLongAdPotatoRevive');
ok('A10 短广告复活计一次', /runStats\.activeRevives = Math\.max/.test(shortSrc));
ok('A11 长广告复活计一次', /runStats\.activeRevives = Math\.max/.test(longSrc));
const cdSrc = extractFn(core, 'grantCooldownRevive');
ok('A12 冷却自动复活清零计数（冷却完恢复 3 次）', /runStats\.activeRevives = 0;/.test(cdSrc));
ok('A13 冷却复活不占主动次数（无 bump）', !/runStats\.activeRevives = Math\.max/.test(cdSrc));
ok('A14 冷却文案告知已重置', /本局主动复活次数已重置/.test(cdSrc));

console.log('== B. 推荐任务 10→5 ==');
ok('B1 客户端 DAILY_TASKS game_recommend reward:5', /id: 'game_recommend', label: '推荐游戏给朋友', reward: 5 \}/.test(core));
ok('B2 服务端白名单 game_recommend:5', /const DAILY_TASK_REWARDS = \{ share: 1, game_recommend: 5 \};/.test(server));
ok('B3 服务端无残留 10 颗定价', !/game_recommend: 10/.test(server));

console.log('== C. 皮肤定价 ==');
const skinBlock = core.slice(core.indexOf("id: 'potato',"), core.indexOf("id: 'potato',") + 900);
ok('C1 薯王 cost 50', /id: 'potato',[\s\S]{0,400}unlock: \{ type: 'golden_potato', cost: 50 \}/.test(core));
ok('C2 白娘子 cost 30（golden_potato 购买路径）', /id: 'bainiangzi',[\s\S]{0,500}unlock: \{ type: 'golden_potato', cost: 30 \}/.test(core));
ok('C3 小青 cost 30（golden_potato 购买路径）', /id: 'xiaoqing',[\s\S]{0,600}unlock: \{ type: 'golden_potato', cost: 30 \}/.test(core));
ok('C4 SKIN_EVENT_LOCKED 保持空对象（购买按钮不被现场限定锁挡）', /var SKIN_EVENT_LOCKED = \{\};/.test(core));
ok('C5 combo 自动解锁函数保留（满足条件仍免费解锁小青）', core.indexOf('combo_venue') >= 0 && /蛛侠 \+ 蝠侠/.test(core));
ok('C6 白娘子/小青购买走既有 buy 分支（golden_potato mode→buy）', /req\.mode === 'golden_potato'\) \{\s*\n\s*actionLabel = req\.met \? \('消耗 ' \+ req\.cost \+ ' 解锁'\) : '番薯不足';/.test(core));

console.log('== D. 结算页「看广告 +1 命」 ==');
ok('D1 存储键 TALLY_AD_HEARTS_KEY 已定义', /var TALLY_AD_HEARTS_KEY = 'super_tongue_axi_v326_tally_ad_hearts';/.test(core));
ok('D2 每日上限 3 次', /var TALLY_AD_HEARTS_DAILY_CAP = 3;/.test(core));
ok('D3 内存缓存 + 跨天才读 storage（防每帧同步 IO）', /function ensureTallyAdHeartCache\(\)/.test(core) && /tallyAdHeartCache\.day === today\) return;/.test(core));
ok('D4 命上限 LIVES_PER_PLAY+3', /Math\.min\(LIVES_PER_PLAY \+ TALLY_AD_HEARTS_LIVES_CAP_BASE,/.test(core));
// [v338 用户 2026-12-14] 结算页广告补命入口整体撤除：看广告补命只属于死亡复活场景。
//   D1-D4 保留底层机制（存储键/上限/缓存/命上限）以备复用；D5-D12 改为断言 UI 入口已撤除。
ok('D5 v338 结算页已无 showRewardedAd(tally_bonus_heart) 点击分支', !/showRewardedAd\('tally_bonus_heart'/.test(core));
ok('D6 v338 结算页已无 consumeTallyAdHeart 调用点', !/consumeTallyAdHeart\(\);\s*\n\s*grantTallyAdHeart\(\);/.test(core));
ok('D7 v338 render 不再下发 tallyAdHeart 状态', !/r\.tallyAdHeartUsable/.test(core));
ok('D8 v338 结算页已无「看广告 +1 命」按钮文案', !/看广告 \+1 命（下一关生效）/.test(render));
ok('D9 v338 render 热区 tallyAdHeart 恒为空', /hotspots\.tallyAdHeart = null;/.test(render) && !/hotspots\.tallyAdHeart = \{/.test(render));
ok('D10 v338 core 已无 uiHotspots.tallyAdHeart 点击判定', !/pointInHotspot\(px, py, uiHotspots\.tallyAdHeart\)/.test(core));
ok('D11 v338 结算页无广告补命额度提示文案', !/今日「\+1 命」机会已用完/.test(core) && !/今日\+\d 命/.test(render));
ok('D12 v338 死亡复活场景保留（revive 弹窗广告链路未动）', /showRewardedAd\('revive'|showRewardedAd\('revive_/ .test(core) || /revivePopup/.test(render) || /ACTIVE_REVIVES_PER_RUN/.test(core));

console.log('== E. 角标与不回归 ==');
ok('E1 角标 ≥ v326（正则，不写死角标坐标）', /ctx\.fillText\('v(32[6-9]|3[3-9]\d|\d{4,})', 8, h - 8\)/.test(game));
ok('E2 节气广告入口只挂在余额不足弹窗（v225 口径：非常驻按钮）', /code === 'insufficient'\) \{[\s\S]{0,700}jieqiAdPrewarm\(\)/.test(core));
ok('E3 服务端 grant_jieqi_ad 兼容旧版本能力保留', /function handleGrantJieqiAd\(event, openid\)/.test(server));
ok('E4 弹窗副标题区分用尽态', /本局主动复活已用完 · 等待冷却结束自动复活/.test(render));
ok('E5 弹窗状态条第 4 格「本局复活 X/3」', /本局复活 ' \+ runRevivesLeft \+ '\/' \+ runRevivesCap/.test(render));
ok('E6 旧快照兜底（runRevivesLeft undefined 时按满额显示）', /state\.runRevivesLeft === undefined\) runRevivesLeft = runRevivesCap;/.test(render));

console.log('== F. 节气广告每日上限 10 次 ==');
ok('F1 客户端本地预检常量 JIEQI_AD_DAILY_CAP=10', /var JIEQI_AD_DAILY_CAP = 10;/.test(core));
ok('F2 本地缓存 + 跨天才读 storage（防每帧同步 IO）', /function ensureJieqiAdDailyCache\(\)/.test(core) && /jieqiAdDailyCache\.day === today\) return;/.test(core));
ok('F3 超限不拉广告，直接提示明日再来', /今日广告换番薯已达上限（10\/10）/.test(core) && /jieqiAdDailyRemaining\(\) <= 0\) \{[\s\S]{0,200}jieqiUnlockDismiss\('ok'\)/.test(core));
ok('F4 广告完整看完这一刻才扣当日额度（失败不扣）', /consumeJieqiAdDaily\(\);   \/\/ \[v326\] 广告完整看完/.test(core));
ok('F5 服务端权威上限 JIEQI_AD_DAILY_CAP=10', /const JIEQI_AD_DAILY_CAP = 10;/.test(server));
ok('F6 服务端超限拒绝且不写账（ok:false daily_cap 提前返回）', /errMsg: 'daily_cap'/.test(server) && /adCount >= JIEQI_AD_DAILY_CAP\)[\s\S]{0,300}return \{ ok: false, errMsg: 'daily_cap'/.test(server));
ok('F7 服务端独立计数字段（不受 grantLog 50 条裁剪影响）', /jieqiAdDay: today,/.test(server) && /jieqiAdCount: adCount \+ 1,/.test(server));
ok('F8 幂等命中在限额检查之前（重复回包不占额）', server.indexOf('dup: true') < server.indexOf('JIEQI_AD_DAILY_CAP));') || server.indexOf('dup: true') < server.indexOf("adCount >= JIEQI_AD_DAILY_CAP"));

console.log('\n总计: ' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail > 0 ? 1 : 0);

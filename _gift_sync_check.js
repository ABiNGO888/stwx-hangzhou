#!/usr/bin/env node
/**
 * 黄金番薯「每局结算同步」回归断言（v5.9.28）
 *
 * 用户口径（两次强调）：
 *   ① **对局中一次云都不碰**，只在每局结算时同步一次；
 *   ② 不允许客户端直接推余额（历史 51/52/124 污染红线），只能提交带幂等 ID 的增量操作。
 *
 * 为什么改：现场 [jank] 探针实测
 *   - update 1285ms scene=playing      ← 对局中捡一颗番薯发一次云调用
 *   - update 5247ms scene=finish_slowmo ← 结算时连发 4~5 次云调用
 *   （开发者工具里 wx.cloud.callFunction 是同步阻塞的，单次即秒级）
 *
 * 用法：node _gift_sync_check.js
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'runtime', 'core_runtime.js');
const src = fs.readFileSync(FILE, 'utf8');

let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass += 1; console.log('  PASS  ' + name); }
  else { fail += 1; console.log('  FAIL  ' + name + (extra ? '  →  ' + extra : '')); }
}
function bodyOf(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') { depth -= 1; if (depth === 0) return src.slice(start, i + 1); }
  }
  return src.slice(start);
}

console.log('=== 番薯每局结算同步断言 ===');

// 1) 对局中：获得/消耗一律不发云调用（这是「一有状况就卡」的根因）
const spend = bodyOf('spendGoldenPotato');
const earn = bodyOf('earnGoldenPotato');
ok('消耗不再发云调用（对局热路径零网络）', spend.indexOf("name: 'account'") < 0, '仍在 spend 里调云');
ok('消耗仍然本地扣减', spend.indexOf('giftState.potatoBank') >= 0 && spend.indexOf('saveGiftState()') >= 0);
ok('获得不再发云调用（对局热路径零网络）', earn.indexOf("name: 'account'") < 0, '仍在 earn 里调云');
ok('获得仍然本地 +1 与累计', earn.indexOf('+ 1') >= 0 && earn.indexOf('totalEarned') >= 0);
ok('获得仍保留提示文案', earn.indexOf('showToastMessage') >= 0);

// 2) 结算：只此一处同步，且按净值只补一次
const sync = bodyOf('syncPotatoBankAtRunEnd');
ok('存在结算同步函数 syncPotatoBankAtRunEnd', sync.length > 0);
ok('结算用「本地 − 云端已知」算净值', sync.indexOf('var net = local - known') >= 0);
ok('一致时直接返回（零云调用）', /if \(!net\)/.test(sync));
ok('本地少 → 一次 spend', sync.indexOf("action: 'spend'") >= 0 && sync.indexOf('net < 0') >= 0);
ok('本地多 → 逐颗 grant_ad', sync.indexOf("action: 'grant_ad'") >= 0);
ok('两种方向都有单次上限', sync.indexOf('Math.min(20, -net)') >= 0 && sync.indexOf('Math.min(5, net)') >= 0);
ok('首次不知道云端值时才 get 一次', sync.indexOf("action: 'get'") >= 0 && sync.indexOf('known < 0') >= 0);
ok('spend 带幂等 spendId', sync.indexOf("'rs' + Date.now().toString(36)") >= 0);
ok('grant 带幂等 grantId', sync.indexOf("'rg' + Date.now().toString(36)") >= 0);

// 3) 结算挂载：过关瞬间只入队，请求交给「静默队列」在计分板出完分后才发
const report = bodyOf('reportBankOnStageClear');
ok('过关结算只入队（不再就地 setTimeout 发请求）', report.indexOf('enqueueSilentCloud(') >= 0 && report.indexOf('wx.cloud.callFunction') < 0, '过关瞬间又发请求了');
ok('结算不再每局发 report_bank', report.indexOf("action: 'report_bank'") < 0);
ok('旧的双向补交函数已移除', src.indexOf('settleGiftDeltaOnStageClear') < 0);

// 3b) 静默云端队列：一次只发一条、只在安静场景、带间隔
const pump = bodyOf('pumpSilentCloud');
const allowed = bodyOf('silentCloudAllowedNow');
const runItem = bodyOf('runSilentCloudItem');
ok('存在静默队列 pumpSilentCloud', pump.length > 0);
ok('队列串行：忙碌时不发第二条', pump.indexOf('silentCloudBusy') >= 0);
ok('队列发完一条要等间隔再发下一条', /scheduleSilentCloudPump\(1000\)/.test(pump));
ok('任务先做、番薯对账最后做', pump.indexOf("kind === 'task'") >= 0);
ok('云调用挂起时 4 秒兜底推进（不会永久卡队列）', pump.indexOf('setTimeout(next, 4000)') >= 0);
ok('计分板整段不发起云同步（滚分期零阻塞）', allowed.indexOf("scene === 'score_tally'") < 0, '计分板里发云调用会把滚分结尾的过渡动画冻住（jank 2660ms 就是这么来的）');
ok('离开计分板才同步（next_level/menu/leaderboard 在白名单）', allowed.indexOf("'next_level'") >= 0 && allowed.indexOf("'menu'") >= 0 && allowed.indexOf("'leaderboard'") >= 0);
ok('对局中不允许发（playing/paused/death 都不在白名单）', allowed.indexOf("'playing'") < 0 && allowed.indexOf("'finish_slowmo'") < 0);
ok('番薯对账前先重放待补项', runItem.indexOf('flushGiftOps(') >= 0 && runItem.indexOf('syncPotatoBankAtRunEnd(') >= 0);
ok('进安静场景时会踢一下队列', src.indexOf('scheduleSilentCloudPump(1000); } catch (ePump)') >= 0);

// 3c) 任务领取：过关/阵亡/分享一律 deferred，云调用只在 sendTaskCreditCloud 里出现
const credit = bodyOf('creditDailyTask');
const sendTask = bodyOf('sendTaskCreditCloud');
ok('creditDailyTask 支持 deferred', credit.indexOf('opts.deferred') >= 0 || credit.indexOf('opts && opts.deferred') >= 0);
ok('deferred 时入静默队列而不是直接发请求', credit.indexOf("enqueueSilentCloud({ kind: 'task'") >= 0);
ok('creditDailyTask 本体不再直接发云调用', credit.indexOf("name: 'account'") < 0, '又绕开队列直接发了');
ok('任务云调用集中到 sendTaskCreditCloud', sendTask.indexOf("action: 'credit_task'") >= 0);
ok('通关任务走 deferred', src.indexOf("creditDailyTask('clear_level', { deferred: true })") >= 0);
ok('完成一局任务走 deferred（通关 + 阵亡两处）', (src.split("creditDailyTask('play_run', { deferred: true })").length - 1) >= 2);
ok('分享任务走 deferred', src.indexOf("creditDailyTask('share', { deferred: true })") >= 0);
ok('过关流程里没有任何直接云调用', bodyOf('finishRun').indexOf('wx.cloud.callFunction') < 0, 'finishRun 里又塞了云调用');
ok('阵亡结算也入队对账（本局用过番薯也要补平）', bodyOf('beginGameOverSequence').indexOf('reportBankOnStageClear(') >= 0);
ok('回首页拉云端前先看队列（避免抹平差额）', bodyOf('resyncGiftFromCloudThrottled').indexOf('silentCloudQueue.length') >= 0);

// 4) cloudBank 记忆（避免每次结算都先问一次云端）
ok('giftState 记录 cloudBank', /cloudBank: -1/.test(src));
ok('applyCloudLedger 会记住云端值', /giftState\.cloudBank = giftState\.potatoBank/.test(src));
ok('启动 get 也会记云端值', (bodyOf('initGiftFromCloud').split('giftState.cloudBank = giftState.potatoBank').length - 1) >= 1);

// 5) 红线：客户端绝不直接推送余额
ok('客户端不调用 sync 推余额', src.indexOf("action: 'sync'") < 0);

// 6) 结算确实挂在过关流程上
ok('finishRun 里挂了过关结算', src.indexOf('reportBankOnStageClear(') >= 0 && src.indexOf('finishRun') >= 0);

// 7) 云调用耗时探针在位（下次谁再把云塞进热路径，Console 会直接打出来）
ok('callFunction 带耗时探针', src.indexOf("'[jank] api:callFunction '") >= 0);

// 8) 在途计数：结算算净值前必须等 claim_login / credit_task 回包，否则会重复补发
ok('存在在途计数 cloudLedgerInflight', /var cloudLedgerInflight = 0;/.test(src));
ok('claim_login 会计入在途', /data: \{ action: 'claim_login' \},\s*complete: endCloudLedger/.test(src));
ok('credit_task 会计入在途', sendTask.indexOf('endCloudLedger()') >= 0);
ok('结算会等在途归零', sync.indexOf('cloudLedgerInflight > 0') >= 0);
ok('等不到就本局跳过（下次补平）', sync.indexOf('本局跳过') >= 0);
ok('任务/登录回包会同步 cloudBank', (src.split('giftState.cloudBank = giftState.potatoBank').length - 1) >= 4);

const total = pass + fail;
console.log('');
if (fail === 0) {
  console.log('=== GIFT SYNC CHECK PASS (' + pass + '/' + total + ') ===');
  process.exit(0);
}
console.log('=== GIFT SYNC CHECK FAIL (' + pass + '/' + total + ', 失败 ' + fail + ') ===');
process.exit(1);

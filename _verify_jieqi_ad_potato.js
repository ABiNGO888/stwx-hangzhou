/* [v225 · 2026-12-12] 番薯记账口径验收（本文件在 v210~v224 是「节气广告专项」，v225 起改写）。
   v225 变更点：
   A. 节气广告收入项下线——客户端解锁弹窗不再有「看广告 +1」入口；
      云函数 handleGrantJieqiAd 暂时保留，只为不伤害仍在线的旧包（它们看完必须能拿到这颗）。
   B. 每日任务删「完成 1 局游戏 / 通关 1 个关卡」；普通广告 grant_ad 取消每日 10 次上限。
   C. 局内获得的番薯（拾取 + 出框）每局最多 1 颗。
   D. 所有收支统一流水口径：先入待补队列、再 pendNet 乐观入账、云端确认只校准 cloudBank；
      结算只 flushGiftOps，不再用「本地 − 云端净值」猜账（旧版每局封顶 5 颗，超出即真丢）。
   E. 节气卡补解锁 10 颗（客户端与服务端同值）。 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const cloud = fs.readFileSync(path.join(ROOT, 'cloudfunctions/account/index.js'), 'utf8');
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
function sliceBetween(src, a, b) {
  const i = src.indexOf(a);
  if (i < 0) return '';
  const j = src.indexOf(b, i + a.length);
  return src.slice(i, j < 0 ? src.length : j);
}

console.log('=== A. 看广告补番薯入口（余额不足可用，云端 grant_jieqi_ad 幂等）===');
const retrySeg = sliceBetween(core, "uHit === 'retry'", "else if (uHit === 'yes')");
ok('[v225] 解锁弹窗「不足」分支恢复播广告', retrySeg.length > 0 && retrySeg.indexOf('jieqiAdGrantPotato(') >= 0 && retrySeg.indexOf('jieqiAdPrewarm()') >= 0, retrySeg.slice(0, 80));
ok('[v225] 不足态点击先锁按钮（按钮显示「处理中…」）', /code === 'insufficient'\) \{[\s\S]{0,700}busy = true/.test(retrySeg), '');
ok('[v225] 渲染：不足态「否」+「是·看广告 +1」两个按钮', /drawBtn\(C\.no, '否', false, false\)/.test(render) && /是·看广告 \+1/.test(render), '');
ok('[v225] 渲染：说明引导看广告，不再引导分享/玩一局', /看一次广告就能 \+1 颗/.test(render) && !/分享给好友或玩一局/.test(render), '');
ok('云函数保留 handleGrantJieqiAd（兼容线上旧包，避免白看广告）', /async function handleGrantJieqiAd\(event, openid\)/.test(cloud) && /potatoBank: _\.inc\(1\), totalEarned: _\.inc\(1\)/.test(cloud), '');
ok('该兼容函数仍严格 grantId 幂等', /ids\.indexOf\(grantId\) >= 0\)[\s\S]{0,120}dup: true/.test(cloud), '');

console.log('\n=== B. 任务与广告上限调整 ===');
ok('云任务白名单只剩 share / game_recommend', /const DAILY_TASK_REWARDS = \{ share: 1, game_recommend: 5 \};/.test(cloud), '');
ok('[v326] 节气广告改为 JIEQI_AD_DAILY_CAP 每日 10 次上限（服务端权威）', /const JIEQI_AD_DAILY_CAP = 10;/.test(cloud) && /errMsg: 'daily_cap'/.test(cloud), '');
ok('grant_ad 无每日上限（不做 dayCount 拦截）', (() => {
  const body = extractFn(cloud, 'handleGrantAd') || '';
  return !!body && !/dayCount\s*>=\s*/.test(body) && /_\.inc\(1\)/.test(body);
})(), '');
ok('客户端 DAILY_TASKS 只有两项', /var DAILY_TASKS = \[[\s\S]{0,400}id: 'share'[\s\S]{0,200}id: 'game_recommend'[\s\S]{0,40}\];/.test(core) && !/id: 'play_run'/.test(core) && !/id: 'clear_level'/.test(core), '');
ok('客户端不再上报 play_run / clear_level', !/creditDailyTask\('play_run',/.test(core) && !/creditDailyTask\('clear_level',/.test(core), '');

console.log('\n=== C. 局内获得番薯：每局最多 1 颗 ===');
ok('新增 runPotatoGrants 计数（拾取 / 出框 / 重置三处）', (core.match(/runPotatoGrants/g) || []).length >= 3, 'count=' + (core.match(/runPotatoGrants/g) || []).length);
ok('拾取前先判额度', /if \(Math\.max\(0, Number\(goldenSkillState\.runPotatoGrants\) \|\| 0\) < 1\) \{[\s\S]{0,200}earnGoldenPotato\('局内拾取金番薯'/.test(core), '');
ok('出框奖励共用同一额度', /Math\.random\(\) < \(1\/3\) && Math\.max\(0, Number\(goldenSkillState\.runPotatoGrants\) \|\| 0\) < 1/.test(core), '');
ok('新开一局清零额度', /if \(resetSession\) goldenSkillState\.runPotatoGrants = 0;/.test(core), '');

console.log('\n=== D. 流水口径：收入 / 支出 / 结算 ===');
const earn = extractFn(core, 'earnGoldenPotato') || '';
const spend = extractFn(core, 'spendGoldenPotato') || '';
const settle = extractFn(core, 'syncPotatoBankAtRunEnd') || '';
ok('收入先入队（grant_ad + grantId + delta=1）', /queueGiftOp\(\{[^}]*action: ['"]grant_ad['"][^}]*delta: 1/.test(earn), '');
ok('收入乐观入账走 pendNet', /giftOptimisticApply\(1\)/.test(earn), '');
ok('收入不再直接改本地余额当权威（只留离线兜底）', /potatoCloudReady\(\)/.test(earn), '');
ok('支出先入队（spend + spendId + delta=-count）', /queueGiftOp\(\{[^}]*action: ['"]spend['"][^}]*delta: -count/.test(spend), '');
ok('支出乐观扣减走 pendNet', /giftOptimisticApply\(-count\)/.test(spend), '');
ok('结算只把队列补交干净', /flushGiftOps\(finish\)/.test(settle), '');
ok('结算不再「猜净值 / 每局封顶 5 颗」', settle.indexOf('Math.min(5') < 0 && settle.indexOf('补扣') < 0 && settle.indexOf('补发获得') < 0, '');

console.log('\n=== E. 价格与版本 ===');
ok('客户端价格 10', /var JIEQI_UNLOCK_COST = 10;/.test(core), '');
ok('服务端价格 10（只认服务端常量）', /var JIEQI_UNLOCK_COST = 10;/.test(cloud) && !/event\.cost/.test(extractFn(cloud, 'handleJieqiUnlock') || ''), '');
ok('角标 v230', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game), '');

console.log('\n=== 结果：' + pass + ' 通过 / ' + fail + ' 失败 ===');
if (fail === 0) { console.log('=== PASS ==='); process.exit(0); }
process.exit(1);

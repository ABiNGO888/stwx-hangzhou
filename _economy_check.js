// 游戏次数 / 20 分钟冷却 门禁
// 锁住 2026-11-15 用户口径：每天 2 次免费游戏机会；用完后看广告立即 +1（无上限），
// 或等 20 分钟冷却自动恢复 1 次；首页右上角必须显示**递减中**的倒计时。
// 跑法：node _economy_check.js  →  期望 === ECONOMY CHECK PASS (n/n) ===
const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const core = read('runtime/core_runtime.js');
const game = read('game.js');
const render = read('runtime/render_runtime.js');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  ← ' + detail : '')); }
}
function bodyOf(name) {
  const i = core.indexOf('function ' + name + '(');
  if (i < 0) return '';
  let d = 0, started = false;
  for (let j = i; j < core.length; j++) {
    const c = core[j];
    if (c === '{') { d++; started = true; }
    else if (c === '}') { d--; if (started && d === 0) return core.slice(i, j + 1); }
  }
  return '';
}

console.log('— 1) 配置口径：每天 2 次 / 冷却 20 分钟 —');
ok('game.js dailyFreePlays = 2', /dailyFreePlays:\s*2\s*,/.test(game), '用户口径是每天送两次游戏次数');
ok('game.js recoveryMinutes = 20', /recoveryMinutes:\s*20\s*,/.test(game));
ok('livesPerPlay = 1（每局 1 命，未被本次改动破坏）', /livesPerPlay:\s*1\s*,/.test(game));
ok('DAILY_FREE_PLAYS 读配置而非写死', /var DAILY_FREE_PLAYS = Math\.max\(1, Math\.round\(Number\(monetizationConfig\.dailyFreePlays\)/.test(core));
ok('RECOVERY_MS 由 recoveryMinutes 换算', /var RECOVERY_MS = Math\.max\(1, Number\(monetizationConfig\.recoveryMinutes\) \|\| 30\) \* 60 \* 1000;/.test(core));

console.log('— 2) 冷却钟必须被真正启动（原 bug：只减次数不写入 recoverAt）—');
const consume = bodyOf('consumePlayEnergy');
const startFn = bodyOf('startRecoveryIfNeeded');
const tickFn = bodyOf('tickEconomyRecovery');
ok('存在 startRecoveryIfNeeded', startFn.length > 0);
ok('consumePlayEnergy 消耗后调用 startRecoveryIfNeeded', consume.indexOf('startRecoveryIfNeeded()') >= 0, '不调用则首页停在 20:00 死值');
ok('startRecoveryIfNeeded 有次数时不启动冷却', startFn.indexOf('economyState.dailyPlays > 0') >= 0);
ok('startRecoveryIfNeeded 已攒够次数时不重复启动', startFn.indexOf('economyState.recoveredPlay > 0') >= 0);
ok('startRecoveryIfNeeded 写入 recoverAt = now + RECOVERY_MS', /economyState\.recoverAt = now \+ RECOVERY_MS;/.test(startFn));
ok('已有有效冷却时不重置（防倒计时被反复刷新）', startFn.indexOf('economyState.recoverAt > now') >= 0);

console.log('— 3) 冷却到点自动 +1 次 —');
ok('存在 tickEconomyRecovery', tickFn.length > 0);
ok('economyView 每次取值都会推进冷却钟', /function economyView\(\)\s*\{\s*refreshEconomyState\(\);\s*tickEconomyRecovery\(\);/.test(core), '不推进则时间到了也不会恢复次数');
ok('到点把 recoveredPlay 置 1', /economyState\.recoveredPlay = 1;/.test(tickFn));
ok('到点清 recoverAt（转成可用次数）', /economyState\.recoverAt = 0;/.test(tickFn));
ok('纯时间戳判断，不依赖定时器', tickFn.indexOf('setTimeout') < 0 && tickFn.indexOf('setInterval') < 0, '切后台/杀进程后要能按真实时间结算');
ok('无冷却且无次数时自动补起冷却（防止卡在无钟状态）', /if \(!economyState\.recoverAt\) \{ economyState\.recoverAt = now \+ RECOVERY_MS;/.test(tickFn));

console.log('— 4) 每日额度：改配置当天也要生效 —');
ok('存在 PLAYS_GRANT_VERSION', /var PLAYS_GRANT_VERSION = \d+;/.test(core));
ok('createEconomyState 带 grantVersion', /grantVersion: PLAYS_GRANT_VERSION/.test(bodyOf('createEconomyState')));
ok('sanitizeEconomyState 保留 grantVersion', /grantVersion: Math\.max\(0, Math\.round\(Number\(value\.grantVersion\) \|\| 0\)\)/.test(bodyOf('sanitizeEconomyState')));
ok('refreshEconomyState 版本不一致时重新授额', /if \(economyState\.grantVersion !== PLAYS_GRANT_VERSION\)/.test(bodyOf('refreshEconomyState')));
ok('跨日仍会整体重置（dayKey 变化）', /economyState\.dayKey !== today/.test(bodyOf('refreshEconomyState')));

console.log('— 5) 首页右上角渲染链路 —');
ok('economyView 输出 recoverSeconds', /recoverSeconds: Math\.ceil\(remainMs \/ 1000\)/.test(core));
ok('availablePlays = 免费次数 + 已恢复次数', /availablePlays: available/.test(core) && /var available = economyState\.dailyPlays \+ economyState\.recoveredPlay;/.test(core));
ok('render 传入 economy 与 recoveryFullSeconds', /r\.economy = renderEconomyCache;/.test(core) && /r\.recoveryFullSeconds = Math\.max\(60, Math\.round\(RECOVERY_MS \/ 1000\)\)/.test(core));
ok('首页有次数时显示「满血复活!」', /if \(\(eco\.availablePlays \|\| 0\) > 0 \|\| eco\.recoveryDone\)/.test(render));
ok('无次数时显示 mm:ss 倒计时', /ctx\.fillText\(String\(mm2\)\.padStart\(2,'0'\) \+ ':' \+ String\(ss2\)\.padStart\(2,'0'\)/.test(render));
ok('渲染缓存 500ms 刷新（倒计时才会每秒跳）', /renderNow - renderEconomyCacheAt >= 500/.test(core));
ok('次数不足弹窗也显示冷却倒计时', /mode === 'revive' \|\| mode === 'play'[\s\S]{0,700}或等待 /.test(render), '只写"看广告"会让玩家不知道还能等 20 分钟');
ok('次数不足弹窗预留冷却区高度（不压按钮）', /var reviveCooldownH = 102;/.test(render));
ok('冷却文案可回落到 economy 冷却钟', /rewardDialog\.cooldownText = view\.recoverSeconds > 0 \? formatRecoveryTime\(view\.recoverSeconds\) : '';/.test(core));
ok('openPlayRewardDialog 主动启动冷却钟', /function openPlayRewardDialog[\s\S]{0,600}startRecoveryIfNeeded\(\);/.test(core));

console.log('— 6) 看广告加次：立即 +1 并取消冷却 —');
const grantAd = bodyOf('grantAdPlay');
ok('grantAdPlay 置 recoveredPlay = 1', /economyState\.recoveredPlay = 1;/.test(grantAd));
ok('grantAdPlay 清掉冷却钟', /economyState\.recoverAt = 0;/.test(grantAd));
ok('广告加次无每日上限（不递减 dailyAdPlays）', grantAd.indexOf('dailyAdPlays - 1') < 0 && grantAd.indexOf('dailyAdPlays -=') < 0, '用户口径：更多次数靠看广告，不限次数');

console.log('— 7) 行为模拟：用真实源码跑一遍完整循环 —');
function extractFn(name) { return bodyOf(name); }
function makeEnv(state, clock, recoveryMs) {
  const code = `
    ${extractFn('startRecoveryIfNeeded')}
    ${extractFn('consumePlayEnergy')}
    ${extractFn('tickEconomyRecovery')}
    return { startRecoveryIfNeeded, consumePlayEnergy, tickEconomyRecovery };
  `;
  const save = () => {};
  const refresh = () => {};
  return new Function('economyState', 'nowMs', 'RECOVERY_MS', 'saveEconomyState', 'refreshEconomyState', code)(
    state, () => clock.t, recoveryMs, save, refresh
  );
}
const RM = 20 * 60 * 1000;

// 场景 A：每天 2 次 → 用完 → 冷却 → 到点恢复 1 次
let clock = { t: 1000000 };
let st = { dailyPlays: 2, recoveredPlay: 0, recoverAt: 0 };
let env = makeEnv(st, clock, RM);

ok('开局 2 次可用', st.dailyPlays === 2 && st.recoveredPlay === 0);
ok('消耗第 1 次成功', env.consumePlayEnergy() === true);
ok('用掉 1 次后不启动冷却（还有 1 次）', st.recoverAt === 0, '还有次数时不该倒计时');
ok('消耗第 2 次成功', env.consumePlayEnergy() === true);
ok('两次用光后立即启动 20 分钟冷却', st.recoverAt === clock.t + RM, 'recoverAt=' + st.recoverAt + ' 期望=' + (clock.t + RM));
ok('用光后再消耗应失败', env.consumePlayEnergy() === false);

clock.t += RM - 1000;               // 冷却中，差 1 秒
env.tickEconomyRecovery();
ok('冷却未到期不恢复次数', st.recoveredPlay === 0 && st.recoverAt > 0);

clock.t += 1000;                    // 到点
env.tickEconomyRecovery();
ok('冷却到点自动恢复 1 次', st.recoveredPlay === 1, 'recoveredPlay=' + st.recoveredPlay);
ok('恢复后清空冷却钟', st.recoverAt === 0);

ok('消耗恢复的这次成功', env.consumePlayEnergy() === true);
ok('恢复次数被清零', st.recoveredPlay === 0);
ok('用掉恢复次数后重新起冷却', st.recoverAt === clock.t + RM);

// 场景 B：看广告立即加次并取消冷却
st.recoveredPlay = 1; st.recoverAt = 0;
ok('广告加次后可直接消耗', env.consumePlayEnergy() === true);
ok('消耗后无免费次数则再起冷却', st.recoverAt === clock.t + RM);

// 场景 C：无冷却且无次数（异常存档）→ tick 自动补起冷却
let st2 = { dailyPlays: 0, recoveredPlay: 0, recoverAt: 0 };
let env2 = makeEnv(st2, { t: 5000 }, RM);
env2.tickEconomyRecovery();
ok('异常存档（无钟无次数）自动补起冷却', st2.recoverAt === 5000 + RM, '否则首页会停在静止的 20:00');

// 场景 D：还有免费次数时 tick 不启动冷却
let st3 = { dailyPlays: 2, recoveredPlay: 0, recoverAt: 0 };
let env3 = makeEnv(st3, { t: 7000 }, RM);
env3.tickEconomyRecovery();
ok('还有免费次数时不起冷却', st3.recoverAt === 0);

console.log('');
if (fail === 0) console.log('=== ECONOMY CHECK PASS (' + pass + '/' + (pass + fail) + ') ===');
else { console.log('=== ECONOMY CHECK FAIL (' + pass + ' passed, ' + fail + ' failed) ==='); process.exitCode = 1; }

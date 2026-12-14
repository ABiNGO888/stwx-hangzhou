// 云函数 account v2 —— 「超级舌阿蜥」黄金番薯服务端权威账本
//
// 【v2 变更（2026-09-29）】
//   1. 换用全新集合 potato_ledger_v2：旧 player_accounts 中的测试期污染数据
//      （51/52 颗）一次性废弃，所有玩家从 0 开始，无需手动删记录。
//   2. 登录奖励 / 每日任务 / 消耗全部改为服务端记账，客户端只做镜像缓存，
//      不再采信客户端上报的余额（旧 sync 的 max-merge 是污染回灌通道，已封死）。
//   3. 首次运行自动建集合（db.createCollection），无需在控制台手动创建。
//
// 协议（客户端 runtime/core_runtime.js 调用）：
//   读：     { action:'get' }
//   每日登录：{ action:'claim_login' }                ← 按 (openid+上海日期) 幂等
//   每日任务：{ action:'credit_task', taskId:'xx' }   ← 按 (openid+taskId+上海日期) 幂等，奖励由服务端白名单定价
//   消耗：    { action:'spend', count:N }             ← 原子条件扣减，余额不足返回 code:'insufficient'
//   兼容：    { action:'sync', ... }                  ← 已废弃，仅等价于 get（绝不写入客户端余额）
//   审计：    { action:'audit' }                      ← 返回台账全貌 + 最近 50 条收支流水（只读）
//   重置：    { action:'reset' }                       ← 服务端权威清零当前玩家台账（仅清 0，绝不发放；清测试污染值用）
//   [v140] 存档： { action:'save_progress', data:{...} } ← 玩家主动备份进度到 gameProgress 字段（白名单，绝不写余额）
//   返回：{ ok:true, potatoBank:<权威库存>, totalEarned:<累计获得>, ledgerVersion:2 }
//
// 【2026-10-09 可审计化】
//   每次发放/消耗都在服务端写 grantLog 流水（时间 / 类型 / 数量 / 变动后余额 / 上海日期键）。
//   任何余额都能用 audit 逐笔对账，杜绝「客户端算出来的数字」。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const COLLECTION = 'potato_ledger_v2';

// 服务端为权威数值：与客户端 monetizationConfig 保持一致
const DAILY_LOGIN_REWARD = 2;
const STREAK7_BONUS = 5;
// 每日任务奖励白名单：客户端只报 taskId，奖励金额以服务端为准（防篡改）
// [2026-12-08 游戏圈推荐] game_recommend：玩家在游戏圈推荐组件里完成推荐后发放，
//   [v326] 2026-12-14 定案降到 5 颗（原 10，与登录 +2 占比失衡）；复用 credit_task 的 (openid + taskId + 上海日期) 幂等——
//   一天最多到账一次，重复点击/重放队列都只发一次，与客户端 24h 频率控制双保险。
// [v225] play_run / clear_level 已下线（用户 2026-12-12 定案：完成一局、通关一关不再发番薯）；
//   credit_task 收到这两个 taskId 一律 unknown task，客户端也不再上报。
const DAILY_TASK_REWARDS = { share: 1, game_recommend: 5 };
// [v326] 节气广告换番薯每日上限（服务端权威，防脚本化刷取）：上海日计 10 次，次日自动重置。
const JIEQI_AD_DAILY_CAP = 10;
const MAX_LEDGER = 1e9;
// [v225] 普通广告（复活/救援/局内拾取回传）改为不设每日上限（用户 2026-12-12 定案）。
//   防刷只靠 grantId 幂等 + 客户端调用点；不再有 ad_daily_cap。
// 收支流水：只保留最近 50 条（db.command.push 的 slice:-LOG_CAP 自动裁剪，不占空间）
const LOG_CAP = 50;

var collectionEnsured = false;

// [v140] 玩家进度云端存档：与权威账本同文档不同字段，绝不改写 potatoBank/totalEarned。
// 白名单字段，避免客户端塞入任意结构；单份上限 32KB，防止一次调用写入超大文档。
const PROGRESS_FIELDS = ['progress', 'settings', 'skin', 'jieqiOwned', 'foodEaten', 'playerProfile', 'pauseResume']; // [v151] 暂停续玩整局档（超 32KB 会被单独丢弃，不影响其它字段）
const PROGRESS_MAX_BYTES = 32 * 1024;
function sanitizeSavedProgress(input) {
  var out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (var i = 0; i < PROGRESS_FIELDS.length; i++) {
    var k = PROGRESS_FIELDS[i];
    var v = input[k];
    if (v === undefined || v === null) continue;
    try {
      var s = JSON.stringify(v);
      if (!s || s.length > PROGRESS_MAX_BYTES) continue;
      out[k] = JSON.parse(s);
    } catch (e) { /* 不可序列化字段直接丢弃 */ }
  }
  return out;
}

async function handleSaveProgress(openid, event) {
  var patch = sanitizeSavedProgress(event && event.data);
  var savedAt = Date.now();
  var data = { gameProgress: patch, gameProgressAt: savedAt };
  var doc = await getDoc(openid);
  if (doc) {
    await db.collection(COLLECTION).doc(doc._id).update({ data: data });
  } else {
    // 新玩家建档：余额一律从 0 开始，绝不接受客户端上报的余额；进度随建档一次写入。
    await db.collection(COLLECTION).add({ data: {
      playerId: openid, potatoBank: 0, totalEarned: 0,
      createdAt: savedAt, updatedAt: savedAt, ledgerVersion: 2,
      gameProgress: patch, gameProgressAt: savedAt
    } });
  }
  return { ok: true, savedAt: savedAt, fields: Object.keys(patch) };
}

// 流水条目：t=时间戳，type=来源，amount=变动量（负数为消耗），bank=变动后余额，day=上海日期键
function logEntry(type, amount, bank, dayKey) {
  return {
    t: Date.now(),
    type: String(type || ''),
    amount: Math.round(Number(amount) || 0),
    bank: clampInt(bank, 0, MAX_LEDGER),
    day: String(dayKey || shanghaiDayKey(Date.now()))
  };
}
function pushLog(entries) {
  return _.push({ each: entries.slice(0, LOG_CAP), slice: -LOG_CAP });
}

function clampInt(v, min, max) {
  var n = Math.round(Number(v) || 0);
  return Math.max(min, Math.min(max, n));
}

// 上海时区（UTC+8）日期键：先把当前时刻平移 +8h 再取 UTC 日期部分
function shanghaiDayKey(ms) {
  var d = new Date((typeof ms === 'number' ? ms : Date.now()) + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10); // 'YYYY-MM-DD'
}

function dayDiffDays(a, b) {
  var da = Date.parse(String(a || '') + 'T00:00:00Z');
  var dbb = Date.parse(String(b || '') + 'T00:00:00Z');
  if (isNaN(da) || isNaN(dbb)) return 999;
  return Math.round((dbb - da) / 86400000);
}

// 集合不存在时自动创建（首次部署无需在控制台手动建）
async function ensureCollection() {
  if (collectionEnsured) return;
  try { await db.createCollection(COLLECTION); } catch (e) { /* 已存在则忽略 */ }
  collectionEnsured = true;
}

async function getDoc(openid) {
  var res = await db.collection(COLLECTION).where({ playerId: openid }).limit(1).get();
  return res.data && res.data.length ? res.data[0] : null;
}

// [v330] 美食相册「吃过」记录白名单化：仅布尔键、键名限长、上限 512 键（防脏数据膨胀）。只读透出，写入仍走 save_progress 白名单。
function sanitizeFoodEaten(raw) {
  var out = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    var keys = Object.keys(raw);
    for (var i = 0; i < keys.length && i < 512; i++) {
      var k = String(keys[i] || '');
      if (k && k.length <= 64 && raw[k]) out[k] = true;
    }
  }
  return out;
}

async function handleGet(openid) {
  var doc = await getDoc(openid);
  if (!doc) return { ok: true, potatoBank: 0, totalEarned: 0, jieqiOwned: [], foodEaten: {}, ledgerVersion: 2 };   // [v330] +foodEaten
  return {
    ok: true,
    potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER),
    totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER),
    loginStreak: clampInt(doc.loginStreak, 0, 1e6),
    lastLoginDay: String(doc.lastLoginDay || ''),
    unlockedSkins: Array.isArray(doc.unlockedSkins) ? doc.unlockedSkins.slice() : [],
    foodEaten: sanitizeFoodEaten(doc.gameProgress && doc.gameProgress.foodEaten),   // [v330] 美食相册点亮记录回填
    jieqiOwned: sanitizeJieqiOwned(doc.jieqiOwned),
    createdAt: clampInt(doc.createdAt, 0, 1e15),
    updatedAt: clampInt(doc.updatedAt, 0, 1e15),
    ledgerVersion: 2
  };
}

// 审计：只读返回台账全貌 + 最近 50 条流水（供玩家/开发核对「这个数字是怎么来的」）
async function handleAudit(openid) {
  var doc = await getDoc(openid);
  if (!doc) {
    return { ok: true, exists: false, potatoBank: 0, totalEarned: 0, loginStreak: 0, lastLoginDay: '', unlockedSkins: [], grantLog: [], lastClientBank: 0, lastClientBankAt: 0, lastClientBankStage: '', lastClientBankDrift: 0, clientBankLog: [], ledgerVersion: 2 };
  }
  var logs = Array.isArray(doc.grantLog) ? doc.grantLog.slice(-LOG_CAP) : [];
  // [v5.9.22] 过关上报的对账字段直接带出来，否则只能写进库却无法验证。
  var bankLog = Array.isArray(doc.clientBankLog) ? doc.clientBankLog.slice(-10) : [];
  return {
    ok: true, exists: true,
    playerId: String(doc.playerId || ''),
    potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER),
    totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER),
    loginStreak: clampInt(doc.loginStreak, 0, 1e6),
    lastLoginDay: String(doc.lastLoginDay || ''),
    streak7Day: String(doc.streak7Day || ''),
    unlockedSkins: Array.isArray(doc.unlockedSkins) ? doc.unlockedSkins.slice() : [],
    tasks: doc.tasks && typeof doc.tasks === 'object' ? doc.tasks : {},
    createdAt: clampInt(doc.createdAt, 0, 1e15),
    updatedAt: clampInt(doc.updatedAt, 0, 1e15),
    grantLog: logs,
    lastClientBank: clampInt(doc.lastClientBank, -MAX_LEDGER, MAX_LEDGER),
    lastClientBankAt: clampInt(doc.lastClientBankAt, 0, 1e15),
    lastClientBankStage: String(doc.lastClientBankStage || ''),
    lastClientBankDrift: clampInt(doc.lastClientBankDrift, -MAX_LEDGER, MAX_LEDGER),
    clientBankLog: bankLog,
    ledgerVersion: 2
  };
}

// 每日登录奖励：服务端台账，按 (openid + 上海日期) 幂等 —— 清缓存/重复调用都只发一次
async function handleClaimLogin(openid) {
  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);

  // 新账户：首日直接建档发放
  if (!doc) {
    var newBank = DAILY_LOGIN_REWARD;
    await db.collection(COLLECTION).add({
      data: {
        playerId: openid,
        potatoBank: newBank, totalEarned: newBank,
        loginStreak: 1, lastLoginDay: today, streak7Day: '',
        unlockedSkins: [], tasks: {},
        grantLog: [logEntry('login', DAILY_LOGIN_REWARD, newBank, today)],
        createdAt: now, updatedAt: now
      }
    });
    return { ok: true, granted: DAILY_LOGIN_REWARD, streak: 1, hit7: false, alreadyClaimed: false, potatoBank: newBank, totalEarned: newBank, ledgerVersion: 2 };
  }

  // 今日已领：幂等返回当前台账，绝不重复发放
  if (String(doc.lastLoginDay || '') === today) {
    return {
      ok: true, granted: 0, alreadyClaimed: true,
      streak: clampInt(doc.loginStreak, 0, 1e6),
      potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER),
      totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER),
      ledgerVersion: 2
    };
  }

  // 连续登录：昨天领过 → +1；否则从 1 重计
  var streak = dayDiffDays(String(doc.lastLoginDay || ''), today) === 1 ? clampInt(doc.loginStreak, 0, 1e6) + 1 : 1;
  var grant = DAILY_LOGIN_REWARD;
  var hit7 = streak >= 7 && streak % 7 === 0 && String(doc.streak7Day || '') !== today;

  var nextBank = clampInt(doc.potatoBank, 0, MAX_LEDGER) + grant + (hit7 ? STREAK7_BONUS : 0);
  var nextEarned = clampInt(doc.totalEarned, 0, MAX_LEDGER) + grant + (hit7 ? STREAK7_BONUS : 0);

  var loginLogs = [logEntry('login', grant, nextBank - (hit7 ? STREAK7_BONUS : 0), today)];
  if (hit7) loginLogs.push(logEntry('login_streak7', STREAK7_BONUS, nextBank, today));

  await db.collection(COLLECTION).doc(doc._id).update({
    data: {
      potatoBank: nextBank, totalEarned: nextEarned,
      loginStreak: streak, lastLoginDay: today,
      streak7Day: hit7 ? today : String(doc.streak7Day || ''),
      grantLog: pushLog(loginLogs),
      updatedAt: now
    }
  });
  return { ok: true, granted: grant + (hit7 ? STREAK7_BONUS : 0), streak: streak, hit7: hit7, alreadyClaimed: false, potatoBank: nextBank, totalEarned: nextEarned, ledgerVersion: 2 };
}

// 每日任务奖励：按 (openid + taskId + 上海日期) 幂等；金额由服务端白名单定价
async function handleCreditTask(event, openid) {
  var taskId = String(event && event.taskId || '');
  var reward = DAILY_TASK_REWARDS[taskId];
  if (!reward) return { ok: false, errMsg: 'unknown task: ' + taskId };

  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);

  if (!doc) {
    var patchNew = {
      playerId: openid,
      potatoBank: reward, totalEarned: reward,
      loginStreak: 0, lastLoginDay: '', streak7Day: '',
      unlockedSkins: [], tasks: {},
      grantLog: [logEntry('task_' + taskId, reward, reward, today)],
      createdAt: now, updatedAt: now
    };
    patchNew['tasks.' + taskId] = today;
    await db.collection(COLLECTION).add({ data: patchNew });
    return { ok: true, granted: reward, alreadyDone: false, potatoBank: reward, totalEarned: reward, ledgerVersion: 2 };
  }

  var tasks = doc.tasks && typeof doc.tasks === 'object' ? doc.tasks : {};
  if (String(tasks[taskId] || '') === today) {
    // 今日已完成：幂等返回，不重复发放
    return {
      ok: true, granted: 0, alreadyDone: true,
      potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER),
      totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER),
      ledgerVersion: 2
    };
  }

  var nextBank2 = clampInt(doc.potatoBank, 0, MAX_LEDGER) + reward;
  var nextEarned2 = clampInt(doc.totalEarned, 0, MAX_LEDGER) + reward;
  var patch = { potatoBank: nextBank2, totalEarned: nextEarned2, updatedAt: now, grantLog: pushLog([logEntry('task_' + taskId, reward, nextBank2, today)]) };
  patch['tasks.' + taskId] = today;
  await db.collection(COLLECTION).doc(doc._id).update({ data: patch });
  return { ok: true, granted: reward, alreadyDone: false, potatoBank: nextBank2, totalEarned: nextEarned2, ledgerVersion: 2 };
}

// 消耗：原子条件扣减（potatoBank >= count 才更新），余额不足返回 insufficient
// [2026-10-31] 新增 spendId 幂等：客户端网络失败会把同一次消耗放进待补队列重放，
//             服务端按 spendId 去重（最近 50 个），确保「一次消耗只扣一次」。
async function handleSpend(event, openid) {
  var count = clampInt(event && event.count, 1, 1e6);
  var spendId = String(event && event.spendId || '').slice(0, 64);
  var today = shanghaiDayKey(Date.now());
  var doc = await getDoc(openid);
  if (spendId && doc && Array.isArray(doc.spentIds) && doc.spentIds.indexOf(spendId) >= 0) {
    // 已入账的同一笔消耗：幂等返回当前台账，绝不重复扣
    return {
      ok: true, dup: true, potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER),
      totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER), ledgerVersion: 2
    };
  }
  var predictedBank = doc ? clampInt(doc.potatoBank, 0, MAX_LEDGER) - count : 0;
  var patch = { potatoBank: _.inc(-count), updatedAt: Date.now(), grantLog: pushLog([logEntry('spend', -count, predictedBank, today)]) };
  if (spendId) patch.spentIds = _.push({ each: [spendId], slice: -50 });
  var res = await db.collection(COLLECTION)
    .where({ playerId: openid, potatoBank: _.gte(count) })
    .update({ data: patch });
  if (!res || !res.stats || res.stats.updated === 0) {
    var doc2 = await getDoc(openid);
    var bank = doc2 ? clampInt(doc2.potatoBank, 0, MAX_LEDGER) : 0;
    return { ok: false, code: 'insufficient', potatoBank: bank, totalEarned: doc2 ? clampInt(doc2.totalEarned, 0, MAX_LEDGER) : 0, ledgerVersion: 2 };
  }
  var doc3 = await getDoc(openid);
  return { ok: true, potatoBank: doc3 ? clampInt(doc3.potatoBank, 0, MAX_LEDGER) : 0, totalEarned: doc3 ? clampInt(doc3.totalEarned, 0, MAX_LEDGER) : 0, ledgerVersion: 2 };
}

// 重置：服务端权威清零当前玩家台账（仅清 0，绝不发放）。
// 用途：清除历史测试残留的污染值（如 60 颗）。按 openid 隔离，玩家只能清自己的账本。
// 调用：{ action:'reset' }（微信开发者工具 → 云函数 account → 测试，或客户端 wx.__resetPotatoLedger()）
async function handleReset(openid) {
  // [v227 · P0] 已永久下线：任何"一键清零玩家台账"的通道都不允许存在。
  //   背景（用户 2026-12-12 18:57 明确定为 P0）：版本更新绝不能让云端番薯数字归零或变小，
  //   线上已有大量玩家在玩，台账只能靠正常收支（_.inc 增量）变动，绝不接受绝对值覆盖。
  //   保留 action 只为让旧客户端拿到明确失败，不会再改任何数据。
  return { ok: false, code: "reset_disabled", potatoBank: 0, totalEarned: 0, ledgerVersion: 2 };
}

// 赠送皮肤（免费解锁，幂等）：用于线下扫码（如杭州现场扫小程序码送白娘子）。
async function handleGrantSkin(event, openid) {
  var skinId = String(event && event.skinId || '');
  if (!skinId) return { ok: false, errMsg: 'no skinId' };
  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);
  if (!doc) {
    await db.collection(COLLECTION).add({
      data: {
        playerId: openid, potatoBank: 0, totalEarned: 0,
        loginStreak: 0, lastLoginDay: '', streak7Day: '',
        unlockedSkins: [skinId], tasks: {},
        grantLog: [logEntry('grant_skin_' + skinId, 0, 0, today)],
        createdAt: now, updatedAt: now
      }
    });
    return { ok: true, granted: true, skinId: skinId, unlockedSkins: [skinId], ledgerVersion: 2 };
  }
  var have = Array.isArray(doc.unlockedSkins) ? doc.unlockedSkins : [];
  if (have.indexOf(skinId) >= 0) {
    return { ok: true, granted: false, alreadyOwned: true, skinId: skinId, unlockedSkins: have.slice(), ledgerVersion: 2 };
  }
  have = have.concat([skinId]);
  await db.collection(COLLECTION).doc(doc._id).update({
    data: {
      unlockedSkins: have,
      updatedAt: now,
      grantLog: pushLog([logEntry('grant_skin_' + skinId, 0, clampInt(doc.potatoBank, 0, MAX_LEDGER), today)])
    }
  });
  return { ok: true, granted: true, skinId: skinId, unlockedSkins: have.slice(), ledgerVersion: 2 };
}

// 看广告/分享的补次奖励：真实入账 +1 颗（服务端权威，grantId 幂等 + 每日上限）。
// 背景：v5.9.21 起「口袋番薯」成为唯一货币，广告补次不再是只加本局次数的临时券。
// 调用：{ action:'grant_ad', grantId:'adxxxx' }
async function handleGrantAd(event, openid) {
  var grantId = String(event && event.grantId || '');
  if (!grantId) return { ok: false, errMsg: 'no grantId' };
  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);
  if (!doc) {
    await db.collection(COLLECTION).add({
      data: {
        playerId: openid, potatoBank: 1, totalEarned: 1,
        loginStreak: 0, lastLoginDay: '', streak7Day: '',
        unlockedSkins: [], tasks: {},
        adGrantIds: [grantId], adGrantDay: today, adGrantCount: 1,
        grantLog: [logEntry('ad_reward', 1, 1, today)],
        createdAt: now, updatedAt: now
      }
    });
    return { ok: true, granted: 1, potatoBank: 1, totalEarned: 1, ledgerVersion: 2 };
  }
  var ids = Array.isArray(doc.adGrantIds) ? doc.adGrantIds : [];
  if (ids.indexOf(grantId) >= 0) {
    return { ok: true, granted: 0, dup: true, potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER), totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER), ledgerVersion: 2 };
  }
  // [v225] 无每日上限：adGrantDay/adGrantCount 仅作统计记录，不再拦截发放。
  var dayCount = String(doc.adGrantDay || '') === today ? clampInt(doc.adGrantCount, 0, 1e6) : 0;
  var nextIds = ids.concat([grantId]).slice(-40);
  var predictedBank = clampInt(doc.potatoBank, 0, MAX_LEDGER) + 1;
  await db.collection(COLLECTION).doc(doc._id).update({
    data: {
      potatoBank: _.inc(1), totalEarned: _.inc(1),
      adGrantIds: nextIds, adGrantDay: today, adGrantCount: dayCount + 1,
      updatedAt: now,
      grantLog: pushLog([logEntry('ad_reward', 1, predictedBank, today)])
    }
  });
  var d2 = await getDoc(openid);
  return {
    ok: true, granted: 1,
    potatoBank: d2 ? clampInt(d2.potatoBank, 0, MAX_LEDGER) : predictedBank,
    totalEarned: d2 ? clampInt(d2.totalEarned, 0, MAX_LEDGER) : predictedBank,
    ledgerVersion: 2
  };
}

// [v210 2026-12-12] 节气图鉴「看 30 秒广告得 1 颗番薯」专用发放通道。
//   用户口径：购买节气相片番薯不足 → 看完整广告 +1 颗，可无限次重复观看，每次 1 颗。
//   与 grant_ad 分开：①不设每日 10 颗上限（激励视频「看完才发」本身就是限流阀）；
//   ②grantId 幂等防重复发放（同一次观看重试只发 1 颗）；③独立 jieqiAdGrantIds 字段，
//   不占用复活/分享广告的每日额度，也不污染它们的统计。
//   ★最高铁律：这里只「发放玩家看完广告应得的 +1 颗」，绝不改动玩家的分数、
//   解锁道具、节气照片、已吃食物等任何既有数据；也不接受客户端上报余额。
async function handleGrantJieqiAd(event, openid) {
  // [v225] 客户端新包已彻底移除节气广告入口（用户 2026-12-12 定案：这一项不再产出番薯）。
  //   服务端暂时保留「发放」能力，只为不伤害仍在线的旧版本（它们看完广告必须能拿到这颗，
  //   否则老玩家白看广告）。待新包全量替换后，本函数可整段删除。
  var grantId = String(event && event.grantId || '');
  if (!grantId) return { ok: false, errMsg: 'no grantId' };
  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);
  if (!doc) {
    await db.collection(COLLECTION).add({
      data: {
        playerId: openid, potatoBank: 1, totalEarned: 1,
        loginStreak: 0, lastLoginDay: '', streak7Day: '',
        unlockedSkins: [], tasks: {},
        jieqiAdGrantIds: [grantId],
        grantLog: [logEntry('jieqi_ad_reward', 1, 1, today)],
        createdAt: now, updatedAt: now
      }
    });
    return { ok: true, granted: 1, potatoBank: 1, totalEarned: 1, ledgerVersion: 2 };
  }
  var ids = Array.isArray(doc.jieqiAdGrantIds) ? doc.jieqiAdGrantIds : [];
  if (ids.indexOf(grantId) >= 0) {
    // 幂等命中：同一段广告只发一次，重试不重复发放。
    return { ok: true, granted: 0, dup: true, potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER), totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER), ledgerVersion: 2 };
  }
  // [v326] 2026-12-14 用户定案：节气广告换番薯加每日上限（上海日计 10 次，权威在服务端）。
  //   幂等命中（上面 dup 提前返回）不占额；独立字段计数，不受 grantLog 50 条裁剪影响。
  var adDay = String(doc.jieqiAdDay || '');
  var adCount = Math.max(0, Math.round(Number(doc.jieqiAdCount) || 0));
  if (adDay !== today) { adDay = today; adCount = 0; }
  if (adCount >= JIEQI_AD_DAILY_CAP) {
    return { ok: false, errMsg: 'daily_cap', cap: JIEQI_AD_DAILY_CAP, potatoBank: clampInt(doc.potatoBank, 0, MAX_LEDGER), totalEarned: clampInt(doc.totalEarned, 0, MAX_LEDGER), ledgerVersion: 2 };
  }
  var nextIds = ids.concat([grantId]).slice(-200);
  var predictedBank = clampInt(doc.potatoBank, 0, MAX_LEDGER) + 1;
  await db.collection(COLLECTION).doc(doc._id).update({
    data: {
      potatoBank: _.inc(1), totalEarned: _.inc(1),
      jieqiAdGrantIds: nextIds,
      jieqiAdDay: today,
      jieqiAdCount: adCount + 1,
      updatedAt: now,
      grantLog: pushLog([logEntry('jieqi_ad_reward', 1, predictedBank, today)])
    }
  });
  var d2 = await getDoc(openid);
  return {
    ok: true, granted: 1,
    potatoBank: d2 ? clampInt(d2.potatoBank, 0, MAX_LEDGER) : predictedBank,
    totalEarned: d2 ? clampInt(d2.totalEarned, 0, MAX_LEDGER) : predictedBank,
    ledgerVersion: 2
  };
}

// [v5.9.22] 过关上报：客户端把它此刻「口袋里的番薯数」报上来，只写对账观测字段。
// ★铁律：绝不把上报值写成权威余额 potatoBank —— 旧版客户端推余额正是历史污染（51/52/124）的根源。
// 上报值只落在 lastClientBank / lastClientBankDrift / clientBankLog（最近 30 条），供事后对账。
// 返回里带上服务端权威 potatoBank，客户端据此判断「本地是否还有没落库的入账」。
async function handleReportBank(event, openid) {
  var reported = clampInt(event && event.bank, 0, MAX_LEDGER);
  var stageId = String(event && event.stage || '');
  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);
  if (!doc) return { ok: false, errMsg: 'no ledger', potatoBank: 0 };
  var authoritative = clampInt(doc.potatoBank, 0, MAX_LEDGER);
  var drift = reported - authoritative;
  await db.collection(COLLECTION).doc(doc._id).update({
    data: {
      lastClientBank: reported,
      lastClientBankAt: now,
      lastClientBankStage: stageId,
      lastClientBankDrift: drift,
      clientBankLog: _.push({ each: [{ t: now, bank: reported, auth: authoritative, drift: drift, stage: stageId, day: today }], slice: -30 }),
      updatedAt: now
    }
  });
  return { ok: true, reported: reported, potatoBank: authoritative, drift: drift, ledgerVersion: 2 };
}
// 消耗黄金番薯解锁皮肤（原子：potatoBank >= cost 才扣，并登记解锁，幂等）。
async function handleUnlockSkin(event, openid) {  var skinId = String(event && event.skinId || '');
  var cost = clampInt(event && event.cost, 1, 1e6);
  if (!skinId) return { ok: false, errMsg: 'no skinId' };
  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);
  var have = doc && Array.isArray(doc.unlockedSkins) ? doc.unlockedSkins : [];
  if (have.indexOf(skinId) >= 0) {
    return { ok: true, alreadyUnlocked: true, skinId: skinId, potatoBank: doc ? clampInt(doc.potatoBank, 0, MAX_LEDGER) : 0, unlockedSkins: have.slice(), ledgerVersion: 2 };
  }
  var predictedBank = doc ? clampInt(doc.potatoBank, 0, MAX_LEDGER) - cost : 0;
  var res = await db.collection(COLLECTION)
    .where({ playerId: openid, potatoBank: _.gte(cost) })
    .update({
      data: {
        potatoBank: _.inc(-cost),
        unlockedSkins: _.push({ each: [skinId] }),
        updatedAt: now,
        grantLog: pushLog([logEntry('unlock_skin_' + skinId, -cost, predictedBank, today)])
      }
    });
  if (!res || !res.stats || res.stats.updated === 0) {
    var d2 = await getDoc(openid);
    var bank = d2 ? clampInt(d2.potatoBank, 0, MAX_LEDGER) : 0;
    return { ok: false, code: 'insufficient', potatoBank: bank, unlockedSkins: d2 && Array.isArray(d2.unlockedSkins) ? d2.unlockedSkins.slice() : [], ledgerVersion: 2 };
  }
  var d3 = await getDoc(openid);
  return { ok: true, skinId: skinId, potatoBank: d3 ? clampInt(d3.potatoBank, 0, MAX_LEDGER) : 0, unlockedSkins: d3 && Array.isArray(d3.unlockedSkins) ? d3.unlockedSkins.slice() : [], ledgerVersion: 2 };
}

// ===== [2026-12-08] 二十四节气图鉴「彩色解锁」=====
// 口径（用户定案）：节气卡默认黑白；只有「在那个节气的日期窗口内打开过图鉴」才免费变彩色。
// 错过的节气要花 JIEQI_UNLOCK_COST 颗黄金番薯解锁成彩色。
//   · collect：免费收录（客户端在节气当天打开图鉴时上报），不扣费、天然幂等；
//   · buy    ：原子扣费（potatoBank >= cost 才更新），价格**只认服务端常量**，绝不采信客户端传的 cost。
// [v225] 用户 2026-12-12 定案：错过节气窗口的补解锁价格 10 → 5 颗（节气广告收入项已下线）。
var JIEQI_UNLOCK_COST = 10;   // [v225] 节气卡补解锁价：10 颗/张（与客户端同值）
function sanitizeJieqiOwned(arr) {
  var out = [], i, v;
  if (!Array.isArray(arr)) return out;
  for (i = 0; i < arr.length; i++) {
    v = Math.round(Number(arr[i]) || 0);
    if (v >= 1 && v <= 24 && out.indexOf(v) < 0) out.push(v);
  }
  out.sort(function (a, b) { return a - b; });
  return out;
}
async function handleJieqiUnlock(event, openid) {
  var term = Math.round(Number(event && event.term) || 0);
  var mode = String((event && event.mode) || 'buy');
  if (!(term >= 1 && term <= 24)) return { ok: false, errMsg: 'bad term' };
  var cost = JIEQI_UNLOCK_COST;
  var now = Date.now();
  var today = shanghaiDayKey(now);
  var doc = await getDoc(openid);
  var have = sanitizeJieqiOwned(doc && doc.jieqiOwned);
  var bankNow = doc ? clampInt(doc.potatoBank, 0, MAX_LEDGER) : 0;
  var patchOwned = have.length ? _.push({ each: [term] }) : [term];

  if (have.indexOf(term) >= 0) {
    return { ok: true, alreadyOwned: true, term: term, mode: mode, potatoBank: bankNow, jieqiOwned: have, ledgerVersion: 2 };
  }

  // ① 免费收录：节气当天打开过图鉴 → 直接登记成彩色，不扣番薯
  if (mode === 'collect') {
    var rc = await db.collection(COLLECTION)
      .where({ playerId: openid })
      .update({ data: { jieqiOwned: patchOwned, updatedAt: now } });
    if (!rc || !rc.stats || rc.stats.updated === 0) {
      return { ok: false, code: 'no_account', potatoBank: bankNow, jieqiOwned: have, ledgerVersion: 2 };
    }
    var dc = await getDoc(openid);
    return {
      ok: true, term: term, mode: 'collect', charged: 0,
      potatoBank: dc ? clampInt(dc.potatoBank, 0, MAX_LEDGER) : bankNow,
      jieqiOwned: sanitizeJieqiOwned(dc && dc.jieqiOwned), ledgerVersion: 2
    };
  }

  // ② 花番薯解锁：原子条件扣减。余额不足时 updated=0，一分都不扣。
  var predictedBank = Math.max(0, bankNow - cost);
  var res = await db.collection(COLLECTION)
    .where({ playerId: openid, potatoBank: _.gte(cost) })
    .update({
      data: {
        potatoBank: _.inc(-cost),
        jieqiOwned: patchOwned,
        updatedAt: now,
        grantLog: pushLog([logEntry('unlock_jieqi_' + term, -cost, predictedBank, today)])
      }
    });
  if (!res || !res.stats || res.stats.updated === 0) {
    var d2 = await getDoc(openid);
    var bank2 = d2 ? clampInt(d2.potatoBank, 0, MAX_LEDGER) : 0;
    return {
      ok: false, code: 'insufficient', need: cost, term: term,
      potatoBank: bank2, jieqiOwned: sanitizeJieqiOwned(d2 && d2.jieqiOwned), ledgerVersion: 2
    };
  }
  var d3 = await getDoc(openid);
  return {
    ok: true, term: term, mode: 'buy', charged: cost,
    potatoBank: d3 ? clampInt(d3.potatoBank, 0, MAX_LEDGER) : predictedBank,
    jieqiOwned: sanitizeJieqiOwned(d3 && d3.jieqiOwned), ledgerVersion: 2
  };
}

// [v233] 账本类 action 白名单：只有这些允许进批量通道（get/save_progress/reset/audit 一律不进）。
var LEDGER_BATCH_ACTIONS = {
  claim_login: 1, credit_task: 1, spend: 1, grant_skin: 1, unlock_skin: 1,
  jieqi_unlock: 1, grant_ad: 1, grant_jieqi_ad: 1, report_bank: 1
};
async function dispatchLedgerOp(event, openid) {
  var action = event && event.action;
  if (action === 'claim_login') return await handleClaimLogin(openid);
  if (action === 'credit_task') return await handleCreditTask(event, openid);
  if (action === 'spend') return await handleSpend(event, openid);
  if (action === 'grant_skin') return await handleGrantSkin(event, openid);
  if (action === 'unlock_skin') return await handleUnlockSkin(event, openid);
  if (action === 'jieqi_unlock') return await handleJieqiUnlock(event, openid);
  if (action === 'grant_ad') return await handleGrantAd(event, openid);
  if (action === 'grant_jieqi_ad') return await handleGrantJieqiAd(event, openid);
  if (action === 'report_bank') return await handleReportBank(event, openid);
  return { ok: false, errMsg: 'unknown action: ' + String(action) };
}
// [v233] 一次请求处理多条流水：入参 ops=[{action,...}]，按顺序逐条执行（每条自身幂等）。
//   返回 results 与 ops 一一对应，客户端据 results[i] 决定该条是否出队。
//   顶层 ok 只代表「批量请求本身被受理」，不代表每一条都成功——
//   这样单条 insufficient（余额不足）不会把整批判成失败、导致队列永远重放。
async function handleBatchOps(event, openid) {
  var ops = Array.isArray(event && event.ops) ? event.ops : [];
  if (!ops.length) return { ok: false, errMsg: 'empty ops' };
  if (ops.length > 40) ops = ops.slice(0, 40);
  var results = [];
  var lastBank = null;
  for (var i = 0; i < ops.length; i++) {
    var one = ops[i] || {};
    var act = String(one.action || '');
    var row;
    if (!Object.prototype.hasOwnProperty.call(LEDGER_BATCH_ACTIONS, act)) {
      row = { ok: false, errMsg: 'action not batchable: ' + act };
    } else {
      try { row = await dispatchLedgerOp(one, openid); }
      catch (eOp) { row = { ok: false, errMsg: (eOp && eOp.message) || String(eOp) }; }
      if (!row || typeof row !== 'object') row = { ok: false, errMsg: 'bad result' };
    }
    row.action = act;
    if (isFinite(Number(row.potatoBank))) lastBank = Math.round(Number(row.potatoBank));
    results.push(row);
  }
  var out = { ok: true, batch: true, count: results.length, results: results };
  if (lastBank !== null) out.potatoBank = lastBank;
  return out;
}

exports.main = async (event) => {
  var wxContext = cloud.getWXContext();
  var openid = wxContext && wxContext.OPENID ? wxContext.OPENID : '';
  if (!openid) return { ok: false, errMsg: 'no openid' };
  var action = event && event.action;
  try {
    await ensureCollection();
    if (action === 'get') return await handleGet(openid);
    // 兼容旧客户端：sync 一律只读返回，绝不采信客户端上报的余额（封死 max-merge 污染通道）
    if (action === 'sync') return await handleGet(openid);
    // [v233] 批量账本流水：结算时把 3~5 条合并成一次请求，避免逐条同步阻塞
    if (action === 'batch_ops') return await handleBatchOps(event, openid);
    if (Object.prototype.hasOwnProperty.call(LEDGER_BATCH_ACTIONS, action)) return await dispatchLedgerOp(event, openid);
    // 审计：只读返回台账全貌 + 最近 50 条收支流水，供核对「这个数字是怎么来的」
    if (action === 'audit') return await handleAudit(openid);
    // [v227 · P0] reset 已禁用（见 handleReset）：云端台账只走增量，任何版本都不得改写玩家番薯数字
    if (action === 'reset') return await handleReset(openid);
    // [v140] 玩家主动备份进度；只写 gameProgress 字段，余额仍由服务端权威管理。
    if (action === 'save_progress') return await handleSaveProgress(openid, event);
    return { ok: false, errMsg: 'unknown action: ' + String(action) };
  } catch (e) {
    return { ok: false, errMsg: (e && e.message) || String(e) };
  }
};

// 云函数 offline_session —— 「超级舌阿蜥」线下网页版扫码核验
// ============================================================
// 与网页端（hangzhou_web_deploy/index.html）协议对齐：
//   网页创建会话:  POST /api/offline/session          { stage:'L4', game:'super-tongue', purpose:'kiosk_start' }
//                  → { ok, sessionId, scene:'hz1_<sid>', qrType:'wx_game_kiosk', qrUrl?, poolEmpty? }
//   网页轮询会话:  GET  /api/offline/session?sessionId=xxx
//                  → { ok, verified, status:'pending'|'confirmed'|'started', sessionId, expired }
//                  （只有 status:'confirmed' 才算手机已确认；第四阶段起网页以此放行空格开局）
//   小游戏校验:    wx.cloud.callFunction({ name:'offline_session',
//                      data:{ action:'validate_kiosk', sessionId } })
//                  → { ok, valid, sessionId, status }
//   小游戏确认:    wx.cloud.callFunction({ name:'offline_session',
//                      data:{ action:'confirm_start', sessionId } })
//                  → { ok, verified:true, status:'confirmed', sessionId }   ← 原子 pending→confirmed
//   小游戏上报:    wx.cloud.callFunction({ name:'offline_session',
//                      data:{ action:'report', sessionId, added } })        ← 旧版兼容，不再作为确认依据
//                  → { ok:true, verified }
//   小游戏补码:    wx.cloud.callFunction({ name:'offline_session',
//                      data:{ action:'topup_qr' } })
//                  → { ok:true, generated, unused }
//
// 二维码来源（重要）：
//   云调用 openapi 只允许「从小程序端触发」的云函数使用（HTTP 网关/云端直调均被
//   微信拒绝 INVALID_WX_ACCESS_TOKEN；云服务器直连 api.weixin.qq.com 又被 WAF 412 拦）。
//   因此专属码由小游戏端启动时调 topup_qr 预生成存入 wxacode_pool 池子；
//   网页建会话时从池子领一个码（pairScene 配对），池空则回退静态官方码。
//
// 安全模型（对应《微信接入说明.txt》）：
//   - 小游戏端经 wx.cloud.callFunction 调用本函数时，openid 由微信云开发注入
//     （cloud.getWXContext()），客户端无法伪造身份；
//   - 「已添加到我的小程序」由小游戏端先调 wx.checkIsAddedToMyMiniProgram 再上报，
//     该布尔值来自微信客户端，是当前架构下可获得的最强证据（静态网页无法伪造此链路）；
//   - 会话 10 分钟过期，一次性核验；verified 只允许置 true 一次。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const COLLECTION = 'offline_sessions';
const POOL_COLLECTION = 'wxacode_pool';
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;        // [v23] 6 小时：配合网页「过期前主动轮换 + 滚动续期」，现场码实际永不超时
const ENTITLEMENT = 'hangzhou';                  // 核验通过后授予的权益
const ALLOWED_STAGES = ['L4'];                   // 目前只发杭州关权益
const REPORT_DAILY_CAP = 30;                     // 同一 openid 每日核验上限（防刷：避免单人疯狂刷门店发放）
const GRANT_TTL_MS = 60 * 60 * 1000;             // 门店发放（已核验未消费）保留 1 小时，超时自动过期不计入

// 专属码池配置
// [2026-10-31] 二维码打开的小游戏版本：默认改为【正式版 release】，使所有微信账号均可扫码登录/进入
//   （原默认 'trial' 仅体验成员可扫开，不符合现场公测需求）。
//   · 仍可用环境变量 QR_ENV_VERSION 覆盖（取值 release / trial / develop）。
//   · ⚠️ 前置条件：必须先在小游戏后台【发布正式版上线】，否则 getUnlimited 取不到线上版本会生成失败。
//   · 若尚未发布正式版，请将 QR_ENV_VERSION 设为 'trial' 维持体验版，待发布后再切 'release'。
const QR_ENV_CFG = (function () {
  var raw = '';
  try {
    raw = (typeof process !== 'undefined' && process.env && process.env.QR_ENV_VERSION)
      ? String(process.env.QR_ENV_VERSION) : '';
  } catch (eQrEnv) { raw = ''; }
  var v = raw.trim().toLowerCase();
  if (v === 'release' || v === 'trial' || v === 'develop') return { version: v, source: 'env' };
  // 默认正式版（2026-10-31 起）：所有微信用户可扫开。
  return { version: 'release', source: (v ? 'invalid' : 'default') };
})();
const QR_ENV_VERSION = QR_ENV_CFG.version;        // 当前生效的版本：release / trial / develop
const QR_ENV_SOURCE = QR_ENV_CFG.source;          // 'env' = 来自环境变量；'default' = 未设置走默认 trial；'invalid' = 环境变量值非法
// [2026-11-03] 池容量上调：网页每建一次会话就消费一张码（主动轮换/重试/升回池码都算），
//   原 TARGET=24 / BATCH=6 在营业高峰几下就被吃空，之后长期只能挂「备用固定码」。
const POOL_TARGET = 80;                          // 池子目标张数（低于该数量时补码）
const POOL_BATCH = 12;                           // 单次云函数调用最多生成张数（受 20s 超时约束）
const POOL_FAIL_BACKOFF_MS = 60 * 1000;          // 补码全军覆没后的退避窗口，避免每次建会话都卡着打接口
var poolTopupFailAt = 0;                         // 最近一次「一张都没补成」的时间戳
const ASSIGN_TTL_MS = 3 * 60 * 60 * 1000;        // [v23] 领走未核验的码 3 小时后才回池，避免慢热顾客扫码中途被回收

// [v24] 固定备用码配置（池空降级，保证用户永远有码可扫）
//   与池码区别：scene 固定为 kzf_<kiosk>（不带会话号），一张码长期复用；
//   顾客扫它 → 小游戏调 kiosk_resolve 按 kiosk 解析出「网页刚建的最新待确认会话」→ 照常确认。
//   池码正常时完全不使用；只有池空/未就绪时网页才降级显示它。
const FIXED_COLLECTION = 'wxacode_fixed';
const FIXED_SCENE_PREFIX = 'kzf_';
const DEFAULT_KIOSK = 'hz01';

function cleanText(v, maxLen, fallback) {
  var s = String(v == null ? '' : v).trim().slice(0, maxLen);
  return s || fallback;
}

function randomScene() {
  // scene 最长 32 字符；第四阶段起必须形如 hz1_<16位随机串>（小游戏端封面按该前缀严格分流）
  var rnd = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return 'hz1_' + rnd;
}

async function ensurePoolCollection() {
  try { await db.createCollection(POOL_COLLECTION); } catch (e) { /* 已存在则忽略 */ }
}

// ---------- 专属码池 ----------

async function poolUnusedCount(envVersion) {
  try {
    var c = await db.collection(POOL_COLLECTION).where({ envVersion: envVersion, status: 'unused' }).count();
    return c.total || 0;
  } catch (e) { return 0; }
}

// [2026-11-03] 池子垃圾回收：每条池文档都内嵌一张 base64 二维码（≈145KB），
//   一次性消费后永不复用。按 1000 人/天算就是 145MB/天，一个月能把免费库容撑爆，
//   而查询回包也会越来越大（实测 limit(1000) 直接 OutOfResultSizeLimit）。
//   每次补码顺手清掉「已领用超过 24 小时」的老文档，单次最多 100 条，避免拖慢主流程。
async function purgeStalePoolDocs() {
  var removed = 0;
  var _ = db.command;
  var cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  async function purgeBy(cond, limit) {
    try {
      var stale = await db.collection(POOL_COLLECTION)
        .field({ _id: true })                     // 只取主键：绝不能把码图一起捞回来
        .where(cond).limit(limit).get();
      var ids = (stale.data || []).map(function (d) { return d._id; });
      if (!ids.length) return;
      var r = await db.collection(POOL_COLLECTION).where({ _id: _.in(ids) }).remove();
      removed += (r && r.stats && r.stats.removed) || 0;
    } catch (e) {}
  }
  await purgeBy({ status: 'assigned', assignedAt: _.lt(cutoff) }, 100);   // 已领用 24h+
  await purgeBy({ status: 'legacy', createdAt: _.lt(cutoff) }, 50);      // 旧格式废弃码 24h+
  return removed;
}

// 小游戏端补码（有 wxContext，云调用可用）；网页建会话发现池空时也会调用（HTTP 触发）。
// [2026-11-03] 重要修复：原实现把 getUnlimited 的异常全部吞掉，池子空了也查不出原因
//   （现场表现：大屏长期只挂「备用固定码」）。现在把失败原因回传，并加 60s 退避，
//   避免池子真的补不上时，网页每次建会话都白等十几秒。
async function topupPool(opts) {
  var o = opts || {};
  var target = Number(o.target) > 0 ? Number(o.target) : POOL_TARGET;
  var budget = Number(o.max) > 0 ? Math.min(Number(o.max), 30) : POOL_BATCH;
  await ensurePoolCollection();
  await purgeStalePoolDocs();                     // 顺手清垃圾（池满时也清，保证长期不涨库）
  var unused = await poolUnusedCount(QR_ENV_VERSION);
  if (unused >= target) {
    return { ok: true, generated: 0, unused: unused, envVersion: QR_ENV_VERSION, skipped: 'ENOUGH' };
  }
  // 退避：上次一张都没补成 → 冷却期内直接返回，不重复打微信接口
  if (!o.force && poolTopupFailAt && (Date.now() - poolTopupFailAt) < POOL_FAIL_BACKOFF_MS) {
    return { ok: true, generated: 0, unused: unused, envVersion: QR_ENV_VERSION, backoff: true };
  }
  var generated = 0;
  var errors = [];
  for (var i = 0; i < budget && (unused + generated) < target; i++) {
    try {
      var scene = randomScene();
      var qr = await cloud.openapi.wxacode.getUnlimited({
        scene: scene,
        checkPath: false,
        envVersion: QR_ENV_VERSION
      });
      if (qr && qr.buffer) {
        await db.collection(POOL_COLLECTION).add({
          data: {
            scene: scene,
            envVersion: QR_ENV_VERSION,
            qrDataUrl: 'data:image/png;base64,' + qr.buffer.toString('base64'),
            status: 'unused',            // unused | assigned | legacy
            sessionId: '',
            assignedAt: null,
            createdAt: new Date()
          }
        });
        generated++;
      } else {
        errors.push('NO_BUFFER');
        break;                            // 连不上 openapi 就别继续打
      }
    } catch (e) {
      // [v79b] 报错带全 errCode+errMsg，远程就能判断是权限/签名/无正式版哪一类
      var em = String((e && (e.errMsg || e.message)) || e);
      errors.push(((e && e.errCode) ? ('E' + e.errCode + ':') : '') + em.slice(0, 180));
      break;                              // 云调用被拒（权限/版本问题）→ 立即停止，别打 12 次
    }
  }
  poolTopupFailAt = generated ? 0 : Date.now();
  return {
    ok: true,
    generated: generated,
    unused: await poolUnusedCount(QR_ENV_VERSION),
    envVersion: QR_ENV_VERSION,
    errors: errors.slice(0, 5)
  };
}

// [2026-11-03] 池子体检（只读诊断）：按版本/状态 count 盘点，定位「为什么网页一直拿不到池码」。
//   注意：不能 get() 全表 —— 每条都带 base64 码图，几百条就超单次回包上限（实测 OutOfResultSizeLimit）。
async function poolStats() {
  var out = { envVersion: QR_ENV_VERSION, target: POOL_TARGET, batch: POOL_BATCH, groups: {} };
  var envs = ['release', 'trial', 'develop'];
  var states = ['unused', 'assigned', 'legacy'];
  for (var i = 0; i < envs.length; i++) {
    for (var j = 0; j < states.length; j++) {
      try {
        var c = await db.collection(POOL_COLLECTION).where({ envVersion: envs[i], status: states[j] }).count();
        if (c.total) out.groups[envs[i] + '|' + states[j]] = c.total;
      } catch (e) { /* 集合不存在等，跳过 */ }
    }
  }
  try { out.unusedCurrent = await poolUnusedCount(QR_ENV_VERSION); } catch (e) {}
  try {
    var badge = await db.collection(FIXED_COLLECTION).where({ kiosk: DEFAULT_KIOSK, envVersion: QR_ENV_VERSION }).count();
    out.fixedCodeReady = (badge.total || 0) > 0;
  } catch (e) {}
  return out;
}

// 网页建会话时从池子领一个码。
// ★[2026-10-13] 取消「3 小时回收再发」—— 现场码改为一次性消费。
//   原因：scene 即会话号（scene = 'hz1_' + sessionId）。旧实现的回收会把已派出的码放回池子，
//   再领出时同一 scene 派生同一个 sessionId，与上一轮那条**早已过期**的会话文档撞号
//   （实测同一会话号在库里堆了 70 条历史文档）→ 大屏 GET 命中旧文档（expired:true）
//   → 轮询判定过期、反复重取码，二维码永远收不掉（现场表现「怎么扫都不动 / 时好时坏」）。
//   撞号的彻底解法在 handleCreate：建会话前先清掉该会话号的历史文档，保证查询唯一。
async function takeFromPool(sessionId) {
  try {
    // [2026-11-03] 关键优化：每条池文档内嵌 ~145KB 码图，原来一次性 get 20 条 ≈ 2.9MB 回包，
    //   高峰高并发下既有超单次回包上限的风险（失败即 poolEmpty → 大屏掉回备用码），也很吃流量。
    //   改为【先取索引字段挑码 → 抢占成功后再单独取这一条的码图】。
    var res = await db.collection(POOL_COLLECTION)
      .field({ scene: true, createdAt: true })
      .where({ envVersion: QR_ENV_VERSION, status: 'unused' })
      .orderBy('createdAt', 'asc').limit(20).get();
    var docs = res.data || [];
    // 第四阶段：只有 hz1_ 前缀的码才能用于现场封面分流；旧格式码标记为 legacy 不再分发
    var doc = null;
    for (var i = 0; i < docs.length; i++) {
      if (String(docs[i].scene || '').indexOf('hz1_') === 0) { doc = docs[i]; break; }
      await db.collection(POOL_COLLECTION).where({ _id: docs[i]._id, status: 'unused' })
        .update({ data: { status: 'legacy' } });
    }
    if (!doc) return null;
    // 条件更新防并发抢码：只有仍为 unused 才算领到
    var upd = await db.collection(POOL_COLLECTION).where({
      _id: doc._id,
      status: 'unused'
    }).update({ data: { status: 'assigned', sessionId: sessionId, assignedAt: new Date() } });
    if (!upd.stats || !upd.stats.updated) return null;
    var full = null;
    try {
      var got = await db.collection(POOL_COLLECTION).doc(doc._id).get();
      full = Array.isArray(got.data) ? got.data[0] : got.data;
    } catch (e) { full = null; }
    if (!full || !full.qrDataUrl) return null;   // 取不到码图就当没领到，让调用方走补码/降级
    return { scene: doc.scene, qrUrl: full.qrDataUrl };
  } catch (e) { return null; }
}

// ---------- [v24] 固定备用码（池空降级） ----------

async function ensureFixedCollection() {
  try { await db.createCollection(FIXED_COLLECTION); } catch (e) { /* 已存在则忽略 */ }
}

// 小游戏端生成/缓存固定码（有 wxContext → 云调用可用）。幂等：已存在则不重复生成。
async function topupFixed(event) {
  var kiosk = cleanText(event && event.kiosk, 20, DEFAULT_KIOSK);
  await ensureFixedCollection();
  try {
    var cur = await db.collection(FIXED_COLLECTION).where({ kiosk: kiosk, envVersion: QR_ENV_VERSION }).limit(1).get();
    if (cur.data && cur.data.length && cur.data[0].qrDataUrl) {
      return { ok: true, generated: 0, kiosk: kiosk, scene: cur.data[0].scene };
    }
  } catch (e) {}
  var scene = FIXED_SCENE_PREFIX + kiosk;
  try {
    var qr = await cloud.openapi.wxacode.getUnlimited({ scene: scene, checkPath: false, envVersion: QR_ENV_VERSION });
    if (qr && qr.buffer) {
      var data = {
        kiosk: kiosk,
        envVersion: QR_ENV_VERSION,
        scene: scene,
        qrDataUrl: 'data:image/png;base64,' + qr.buffer.toString('base64'),
        updatedAt: new Date()
      };
      var ex = await db.collection(FIXED_COLLECTION).where({ kiosk: kiosk, envVersion: QR_ENV_VERSION }).limit(1).get();
      if (ex.data && ex.data.length) await db.collection(FIXED_COLLECTION).doc(ex.data[0]._id).update({ data: data });
      else await db.collection(FIXED_COLLECTION).add({ data: data });
      return { ok: true, generated: 1, kiosk: kiosk, scene: scene };
    }
  } catch (e) { return { ok: false, error: 'GEN_FAILED', message: String(e && e.message || e) }; }
  return { ok: false, error: 'NO_BUFFER' };
}

// 网页取固定码（池空降级时展示）；未生成则 needTopup:true 提示等小程序端补
async function handleFixedCode(event) {
  var kiosk = cleanText(event && event.kiosk, 20, DEFAULT_KIOSK);
  var wantEnv = cleanText(event && event.env, 10, '');
  if (wantEnv !== 'release' && wantEnv !== 'trial' && wantEnv !== 'develop') wantEnv = QR_ENV_VERSION;
  try {
    var r = await db.collection(FIXED_COLLECTION).where({ kiosk: kiosk, envVersion: wantEnv }).limit(1).get();
    if (!(r.data && r.data.length && r.data[0].qrDataUrl) && wantEnv !== QR_ENV_VERSION) {
      r = await db.collection(FIXED_COLLECTION).where({ kiosk: kiosk, envVersion: QR_ENV_VERSION }).limit(1).get();
    }
    if (!(r.data && r.data.length && r.data[0].qrDataUrl)) {
      // [v79b] 兜底：该门店任意环境版本的固定码都直接可用（码图不随环境变，变的只是打开的小程序版本）
      r = await db.collection(FIXED_COLLECTION).where({ kiosk: kiosk }).limit(10).get();
    }
    var doc = null;
    for (var i = 0; i < (r.data || []).length; i++) {
      if (r.data[i] && r.data[i].qrDataUrl) { doc = r.data[i]; break; }
    }
    if (doc) {
      return { ok: true, kiosk: kiosk, scene: doc.scene || (FIXED_SCENE_PREFIX + kiosk), qrUrl: doc.qrDataUrl, qrType: 'wx_game_kiosk_fixed', qrEnvVersion: doc.envVersion || wantEnv };
    }
    return { ok: true, kiosk: kiosk, scene: FIXED_SCENE_PREFIX + kiosk, qrUrl: '', needTopup: true, qrEnvVersion: wantEnv };
  } catch (e) { return { ok: false, error: 'DB_ERROR' }; }
}

// [v79b 2026-11-25] 固定码补发（密钥保护）：台湾 tw01 等新门店拿不到码，而码池生成已断
//   （-501001），由网页运维通道直接调 getUnlimited 生成 kzf_<kiosk> 长期固定码并入库。
//   POST { action:'fixed_topup', key:ADMIN_KEY, kiosk:'tw01', envVersion? }
async function handleFixedTopup(body) {
  var kiosk = cleanText(body && body.kiosk, 20, '');
  if (!kiosk) return { ok: false, error: 'NO_KIOSK' };
  var ev = cleanText(body && body.envVersion, 10, '');
  if (ev !== 'release' && ev !== 'trial' && ev !== 'develop') ev = QR_ENV_VERSION;
  var scene = FIXED_SCENE_PREFIX + kiosk;
  try {
    var qr = await cloud.openapi.wxacode.getUnlimited({ scene: scene, checkPath: false, envVersion: ev });
    if (!qr || !qr.buffer) return { ok: false, error: 'NO_BUFFER', envVersion: ev, scene: scene };
    var dataUrl = 'data:image/png;base64,' + qr.buffer.toString('base64');
    var old = await db.collection(FIXED_COLLECTION).where({ kiosk: kiosk, envVersion: ev }).limit(1).get();
    var replaced = !!(old.data && old.data.length);
    if (replaced) {
      await db.collection(FIXED_COLLECTION).doc(old.data[0]._id).update({
        data: { scene: scene, qrDataUrl: dataUrl, updatedAt: new Date() }
      });
    } else {
      await db.collection(FIXED_COLLECTION).add({ data: { kiosk: kiosk, envVersion: ev, scene: scene, qrDataUrl: dataUrl, createdAt: new Date() } });
    }
    return { ok: true, kiosk: kiosk, scene: scene, envVersion: ev, bytes: qr.buffer.length, replaced: replaced };
  } catch (e) {
    return { ok: false, error: 'QR_GEN_FAILED', errCode: (e && e.errCode) || null,
             errMsg: String((e && (e.errMsg || e.message)) || e).slice(0, 300), envVersion: ev, scene: scene };
  }
}

// 小游戏端解析固定码 → 返回该门店最新一条「待确认(pending)」会话（即网页刚建的那条）
// 顾客扫固定码时调用；解析成功后再走正常 validate_kiosk / confirm_start。
async function handleKioskResolve(event) {
  var kiosk = cleanText(event && event.kiosk, 20, '');
  if (!kiosk) return { ok: false, error: 'NO_KIOSK' };
  try {
    // ★[v26b 修复] 先按门店找；找不到再兜底 kiosk='' 的会话（旧版网页不带 ?kiosk= 时落库空串，
    //   否则备用固定码永远解析不到 →「扫了没反应」）。
    var res = await db.collection(COLLECTION).where({
      kiosk: kiosk, purpose: 'kiosk_start', status: 'pending'
    }).orderBy('createdAt', 'desc').limit(8).get();
    var docs = res.data || [];
    if (!docs.length) {
      var res2 = await db.collection(COLLECTION).where({
        kiosk: '', purpose: 'kiosk_start', status: 'pending'
      }).orderBy('createdAt', 'desc').limit(8).get();
      docs = res2.data || [];
    }
    for (var i = 0; i < docs.length; i++) {
      if (Date.now() > new Date(docs[i].expiresAt).getTime()) continue;   // 跳过过期
      return { ok: true, resolved: true, kiosk: kiosk, sessionId: docs[i].sessionId, scene: 'hz1_' + docs[i].sessionId };
    }
  } catch (e) { return { ok: false, error: 'DB_ERROR' }; }
  return { ok: false, error: 'NO_PENDING_SESSION', kiosk: kiosk };
}

// ---------- 业务动作 ----------

// 创建会话（网页端发起）
// 第四阶段：sessionId 直接取自码池 scene（hz1_xxx 去前缀），保证 scene === 'hz1_'+sessionId
async function handleCreate(event) {
  var stage = cleanText(event.stage, 8, '');
  if (ALLOWED_STAGES.indexOf(stage) < 0) {
    return { ok: false, error: 'INVALID_STAGE' };
  }
  var now = Date.now();
  var taken = await takeFromPool('');          // 先领码；sessionId 由 scene 派生后再回填
  if (!taken) {
    // 池里没有 hz1_ 现场码 → 云函数现场补一批再领（不依赖小游戏启动补码，保证大屏首刷即出码）
    try { await topupPool(); } catch (e) {}
    taken = await takeFromPool('');
  }
  var sessionId = taken ? taken.scene.slice(4) : 'hz' + now.toString(36) + Math.random().toString(36).slice(2, 10);
  if (taken) {
    // 把码绑定到派生出的 sessionId
    await db.collection(POOL_COLLECTION).where({ scene: taken.scene, status: 'assigned' })
      .update({ data: { sessionId: sessionId } });
  }
  var kiosk = cleanText(event.kiosk, 32, '') || DEFAULT_KIOSK;   // 门店/机台标识：★[v26b 修复] 空一律兜底 hz01 —— 固定码 kzf_hz01 解析按 kiosk='hz01' 找待确认会话，落库空串会让备用码永远 NO_PENDING_SESSION
  // ★[2026-10-13] 同一 sessionId 只允许存在一条会话文档。
  //   scene 即会话号（scene = 'hz1_' + sessionId）；历史遗留的「回收再发」让同一会话号在库里
  //   堆到 70 条文档，`where({sessionId}).limit(1)` 可能命中其中那条旧的（已过期）→ 新建会话
  //   表现为「一出生就过期」，大屏轮询反复重取码、二维码永远收不掉。建会话前先清掉历史文档。
  try { await db.collection(COLLECTION).where({ sessionId: sessionId }).remove(); } catch (e) {}
  var doc = {
    sessionId: sessionId,
    pairScene: taken ? taken.scene : '',   // 扫专属码进入的小游戏会带上这个 scene 上报
    stage: stage,
    game: cleanText(event.game, 40, 'super-tongue'),
    kiosk: kiosk,
    purpose: 'kiosk_start',                // 第四阶段：现场启动确认会话
    status: 'pending',                     // pending → confirmed → started
    verified: false,
    openid: '',
    added: false,
    consumed: false,                        // 门店是否已把这次发放消费（解锁一次游玩）
    createdAt: new Date(now),
    expiresAt: new Date(now + SESSION_TTL_MS)
  };
  await db.collection(COLLECTION).add({ data: doc });

  return {
    ok: true,
    sessionId: sessionId,
    expiresIn: SESSION_TTL_MS / 1000,
    qrUrl: taken ? taken.qrUrl : '',       // 池空时为空串，网页持续重试等待补码（不再回退静态码）
    scene: taken ? taken.scene : '',
    qrType: taken ? 'wx_game_kiosk' : '',
    poolEmpty: !taken,
    // [2026-10-13] 诊断：当前码打开的是哪个小程序版本（trial=体验版 / release=正式版）。
    //   现场用「体验版」联调时必须是 'trial'；正式活动前改成 'release' 并重传本函数。
    qrEnvVersion: QR_ENV_VERSION
  };
}

// 查询会话（网页端轮询）
// 第四阶段：只有手机端 confirm_start 原子置为 confirmed 的会话才返回 verified:true+status:'confirmed'；
// 旧版 report 只置 verified（无 status）→ 一律不放行，防止「仅打开小游戏」被当作确认。
// [2026-12-08 省云调用] 滚动续期次数上限：旧实现只要网页一直轮询就无限续 6h，
//   导致无人扫码的会话永不过期 → 网页每 2.5s 空刷到天亮（日志里 found:false/pending 刷屏）。
//   限最多续 2 次（≈18h 寿命，足够任何现场营业时长），到期后自然过期，网页收到 expired 自动换码。
const MAX_SESSION_RENEWALS = 2;

async function handleQuery(sessionId) {
  var res = await db.collection(COLLECTION).where({ sessionId: sessionId }).limit(1).get();
  if (!res.data || !res.data.length) {
    // 补 found:false 标志：网页端据此换码、停止对已清理会话的空刷（向后兼容，只加字段）
    return { ok: true, found: false, verified: false, status: 'pending', sessionId: sessionId, error: 'NOT_FOUND' };
  }
  var doc = res.data[0];
  var expired = Date.now() > new Date(doc.expiresAt).getTime();
  // [2026-10-13] 诊断：同一 sessionId 命中多条文档 = 码池复用留下的历史遗留（旧文档会污染查询，
  //   使新建会话「立刻过期」）。正常恒为 1。仅在看起过期时统计，避免污染正常轮询热路径。
  var dups = 0;
  if (expired) {
    try { var dc = await db.collection(COLLECTION).where({ sessionId: sessionId }).count(); dups = dc.total || 0; } catch (e) {}
  }
  // [v23] 滚动续期 → [2026-12-08] 加次数上限：临近过期（剩余<10分钟）才续，且最多续 MAX_SESSION_RENEWALS 次。
  var renewals = Number(doc.renewals) || 0;
  if (!doc.verified && !expired && renewals < MAX_SESSION_RENEWALS &&
      (new Date(doc.expiresAt).getTime() - Date.now()) < 10 * 60 * 1000) {
    var _until = Date.now() + SESSION_TTL_MS;
    try {
      await db.collection(COLLECTION).doc(doc._id).update({ data: { expiresAt: new Date(_until), renewals: renewals + 1 } });
      doc.expiresAt = new Date(_until); expired = false;
    } catch (e) {}
  }
  if (doc.verified && doc.status === 'confirmed' && !expired) {
    return { ok: true, verified: true, status: 'confirmed', sessionId: sessionId, expired: false, entitlement: ENTITLEMENT };
  }
  if (doc.status === 'started') {
    return { ok: true, verified: true, status: 'started', sessionId: sessionId, expired: expired, entitlement: ENTITLEMENT, _dups: dups };
  }
  return { ok: true, verified: false, status: doc.status || 'pending', sessionId: sessionId, expired: expired, _dups: dups };
}

// 小游戏端校验现场专属码（wx.cloud.callFunction 直调，openid 可信）
// 只在 SID 存在、purpose=kiosk_start、未过期、未被其它会话消费时返回 valid:true
async function handleValidateKiosk(event) {
  var sid = cleanText(event.sessionId, 64, '');
  if (!sid) return { ok: false, valid: false, error: 'NO_SESSION' };
  var res = await db.collection(COLLECTION).where({ sessionId: sid }).limit(1).get();
  if (!res.data || !res.data.length) {
    res = await db.collection(COLLECTION).where({ pairScene: sid }).limit(1).get();
  }
  if (!res.data || !res.data.length) return { ok: false, valid: false, error: 'NOT_FOUND' };
  var doc = res.data[0];
  if (doc.purpose && doc.purpose !== 'kiosk_start') return { ok: false, valid: false, error: 'INVALID_PURPOSE' };
  if (Date.now() > new Date(doc.expiresAt).getTime()) return { ok: false, valid: false, error: 'EXPIRED' };
  var status = doc.status || (doc.verified ? 'confirmed' : 'pending');
  if (status !== 'pending' && status !== 'confirmed') return { ok: false, valid: false, error: 'INVALID_STATUS', status: status };
  // 已 confirmed 的码允许重新进入封面（幂等：confirm_start 会直接返回成功），方便手机重扫同一个码
  return { ok: true, valid: true, sessionId: doc.sessionId, status: status };
}

// [2026-10-31] 需求7：杭州现场扫码 → 小程序端赠送白娘子皮肤。
// 直接写同库 potato_ledger_v2（服务端互调 account 云函数时 getWXContext().OPENID 为空，无法定位用户，
// 故用会话里的 openid 直写台账，与 account 云函数同集合同 schema：unlockedSkins 数组 + playerId 主键）。
// 幂等：已拥有则 alreadyOwned；账户不存在则建档并写入。
async function grantVenueSkin(openid, skinId) {
  if (!openid || !skinId) return { granted: false };
  try {
    var res = await db.collection('potato_ledger_v2').where({ playerId: openid }).limit(1).get();
    if (res.data && res.data.length) {
      var d = res.data[0];
      var have = Array.isArray(d.unlockedSkins) ? d.unlockedSkins : [];
      if (have.indexOf(skinId) >= 0) return { granted: false, alreadyOwned: true, unlockedSkins: have.slice() };
      await db.collection('potato_ledger_v2').doc(d._id).update({
        data: { unlockedSkins: _.push({ each: [skinId] }), updatedAt: Date.now() }
      });
      return { granted: true, unlockedSkins: have.concat([skinId]) };
    }
    await db.collection('potato_ledger_v2').add({
      data: {
        playerId: openid,
        potatoBank: 0, totalEarned: 0,
        loginStreak: 0, lastLoginDay: '', streak7Day: '',
        unlockedSkins: [skinId], tasks: {},
        grantLog: [{ t: Date.now(), type: 'venue_grant_' + skinId, amount: 0, bank: 0, day: '' }],
        createdAt: Date.now(), updatedAt: Date.now()
      }
    });
    return { granted: true, unlockedSkins: [skinId] };
  } catch (e) {
    return { granted: false, error: String((e && e.message) || e) };
  }
}
// 杭州门店判定：kiosk 标识以 'hz' 开头（如 hz01）。仅杭州现场扫码才送白娘子。
function isHangzhouVenue(kiosk) {
  return !!kiosk && String(kiosk).indexOf('hz') === 0;
}
// 小游戏端确认启动（wx.cloud.callFunction 直调，必须携带可信 openid）
// 原子迁移 pending → confirmed；记录 openid/confirmedAt；重复请求幂等返回成功。
async function handleConfirmStart(event, openid) {
  if (!openid) return { ok: false, error: 'NO_OPENID' };
  var sid = cleanText(event.sessionId, 64, '');
  if (!sid) return { ok: false, error: 'NO_SESSION' };
  var res = await db.collection(COLLECTION).where({ sessionId: sid }).limit(1).get();
  if (!res.data || !res.data.length) {
    res = await db.collection(COLLECTION).where({ pairScene: sid }).limit(1).get();
  }
  if (!res.data || !res.data.length) return { ok: false, error: 'NOT_FOUND' };
  var doc = res.data[0];
  if (doc.purpose && doc.purpose !== 'kiosk_start') return { ok: false, error: 'INVALID_PURPOSE' };
  if (Date.now() > new Date(doc.expiresAt).getTime()) return { ok: false, error: 'EXPIRED' };
  if (doc.verified && doc.status === 'confirmed') {
    // 幂等：手机重试/重扫同一个码直接返回成功，不重复记录
    // [v68] 幂等确认时同步升级资料：会话可能先以「游客随机名」确认过（拒绝授权/隐私未同意），
    //   之后玩家在微信里开启授权再点按钮 → 本次带来真实昵称/头像 → 覆盖会话与总榜行。
    //   否则榜单永远停在随机名（用户实测：权限已给、榜上仍是阿蜥侠84）。
    // [v71 外部 AI 疑点5/6 采纳]：
    //   ① 显式 profileSource（wechat/guest）由客户端随 confirm_start 上报，不再靠昵称/头像猜——
    //     修复「真实昵称但头像为空、旧名是随机游客名」时升级被错误拒绝的漏洞；
    //   ② owner 保护：只有当前调用者 openid 与会话已确认 openid 一致才允许升级，防越权改资料。
    var upNick = cleanText(event.nick, 20, '');
    var upAvatar = cleanText(event.avatarUrl, 1024, '');
    var upSource = cleanText(event.profileSource || event.source, 16, '');
    var oldNick = String(doc.nickname || '');
    var oldAvatar = String(doc.avatarUrl || '');
    var sameOwner = String(doc.openid || '') === openid;
    // [v80 外部AI复核 D1 采纳] 升级条件放宽：wechat 来源的确认，只要「昵称/头像/来源」任一
    //   有变化就升级——修复「昵称恰好相同但头像从空变真实」「source guest→wechat 但昵称未变」漏升级
    var hasDiff = (upNick && upNick !== oldNick) || (upAvatar && upAvatar !== oldAvatar) ||
                  (upSource === 'wechat' && String(doc.profileSource || '') !== 'wechat');
    var upgrade = sameOwner && upSource === 'wechat' && hasDiff;
    if (upgrade) {
      try {
        await db.collection(COLLECTION).doc(doc._id).update({
          data: { nickname: upNick, avatarUrl: upAvatar || oldAvatar, profileSource: 'wechat', profileUpgradedAt: new Date() }
        });
      } catch (eUp1) {}
      try {
        var lbStoreUp = await resolveLbStore();
        // [v69 每局一行] 同一 openid 的多行=同一玩家的历史各局（分数不动，仅身份展示升级为真名真头像）
        await db.collection(lbStoreUp).where(lbWhere({ openid: String(doc.openid) })).update({
          data: { name: upNick, avatarUrl: upAvatar || oldAvatar }
        });
      } catch (eUp2) {}
    }
    return { ok: true, verified: true, status: 'confirmed', sessionId: doc.sessionId, entitlement: ENTITLEMENT,
             profileUpgraded: upgrade, profileUpgradeBlocked: sameOwner ? undefined : 'owner_mismatch' };
  }
  if (doc.status === 'started') return { ok: false, error: 'ALREADY_STARTED' };
  var upd = await db.collection(COLLECTION).where({
    _id: doc._id,
    status: _.neq('confirmed')
  }).update({
    data: {
      verified: true,
      status: 'confirmed',
      openid: openid,
      nickname: cleanText(event.nick, 20, '') || '微信玩家',   // 客户登入名称（总榜显示用，第12版）
      avatarUrl: cleanText(event.avatarUrl, 1024, ''),         // [2026-10-12] 真实微信头像（总榜展示用）
      profileSource: cleanText(event.profileSource || event.source, 16, '') || 'wechat',   // [v71] 显式资料来源
      confirmedAt: new Date()
    }
  });
  if (!upd.stats || !upd.stats.updated) return { ok: false, error: 'RACE_CONFIRMED_BY_OTHER' };
  // [2026-10-31] 需求7：杭州现场扫码赠送白娘子皮肤（仅真实微信 openid，排除网页端 web_<sid> 伪身份）
  var venueGrant = null;
  try {
    if (isHangzhouVenue(doc.kiosk) && String(openid).indexOf('web_') !== 0) {
      venueGrant = await grantVenueSkin(openid, 'bainiangzi');
    }
  } catch (eVenue) {}
  return { ok: true, verified: true, status: 'confirmed', sessionId: doc.sessionId, entitlement: ENTITLEMENT, venueGrant: venueGrant };
}

// [v28] 网页端确认启动（HTTP 网关专用）：复用 handleConfirmStart 的原子确认，
// sessionId 即能力令牌（扫大屏网址码才能得到）；openid 用 'web_<sessionId>'（每会话独立，总榜幂等键）。
// [v79c 2026-11-25] 补传 avatarUrl + profileSource='web'：台湾网址码落地页让玩家自填昵称并选
//   预设头像，昵称/头像/分数三样都完整入云（原来 avatarUrl 写死空串）。
async function handleWebConfirm(body) {
  var sid = cleanText(body.sessionId, 64, '');
  if (!sid) return { ok: false, error: 'NO_SESSION' };
  return await handleConfirmStart(
    { sessionId: sid,
      nick: cleanText(body.nick, 20, '') || '现场玩家',
      avatarUrl: cleanText(body.avatarUrl, 1024, ''),
      profileSource: 'web' },
    'web_' + sid
  );
}

// —— 第12版：现场三轮总分榜（总榜 500 名）——
// 大屏跑完三轮后 POST { action:'leaderboard_submit', sessionId, total }：
//   校验会话必须已 confirmed/started（openid 必须存在）→ 以 openid 为唯一身份幂等保留最好成绩
//   → 名次 = 比我分高的人数 + 1 → rank≤500 返回名次，否则 inTop500:false（大屏显示"未入前五百强"）。
const LB_COLLECTION = 'kiosk_leaderboard';

// ★[2026-10-13] 总榜集合需要「自愈」：
//   微信云开发的集合必须先创建才能写入；若 kiosk_leaderboard 尚未在云数据库建好，
//   add() 会直接抛错（实测线上返回 LB_WRITE_FAILED，成绩一条都存不进去）。
//   这里按「专用集合 → 尝试自动创建 → 复用已存在的 offline_sessions」三级降级，
//   保证无论后台有没有建集合，成绩都能落盘、名次都能算。
//   （复用 offline_sessions 时给总榜文档打 _lb:true 标记，与扫码会话文档区分：
//     会话文档一律带 sessionId，总榜文档一律带 _lb，二者查询互不干扰。）
let lbStoreName = '';
async function resolveLbStore() {
  if (lbStoreName) return lbStoreName;
  try {
    await db.collection(LB_COLLECTION).where({ _lb: true }).limit(1).get();
    lbStoreName = LB_COLLECTION;
    return lbStoreName;
  } catch (e) {}
  try {
    if (typeof db.createCollection === 'function') {
      await db.createCollection(LB_COLLECTION);
      lbStoreName = LB_COLLECTION;
      return lbStoreName;
    }
  } catch (e) {}
  lbStoreName = COLLECTION;
  return lbStoreName;
}
// 总榜查询条件：专用集合无需额外过滤；复用 offline_sessions 时必须带 _lb 标记
function lbWhere(extra) {
  var base = lbStoreName === LB_COLLECTION ? {} : { _lb: true };
  if (extra) for (var k in extra) base[k] = extra[k];
  return base;
}

async function handleLeaderboardSubmit(body) {
  var sid = cleanText(body.sessionId, 64, '');
  var total = Math.max(0, Math.min(999999, Math.round(Number(body.total) || 0)));
  if (!sid) return { ok: false, error: 'NO_SESSION' };
  var res = await db.collection(COLLECTION).where({ sessionId: sid }).limit(1).get();
  if (!res.data || !res.data.length) return { ok: false, error: 'NOT_FOUND' };
  var doc = res.data[0];
  // 防伪造：会话必须已经过手机 confirm_start（可信 openid），且未过期
  if (!doc.openid || (doc.status !== 'confirmed' && doc.status !== 'started')) {
    return { ok: false, error: 'SESSION_NOT_CONFIRMED' };
  }
  if (Date.now() > new Date(doc.expiresAt).getTime()) {
    // 过期会话不再接受提交（现场一局通常 10 分钟内完成）
    return { ok: false, error: 'SESSION_EXPIRED' };
  }
  var name = String(doc.nickname || '微信玩家').slice(0, 20);
  var avatarUrl = String(doc.avatarUrl || '').slice(0, 1024);   // [2026-10-12] 真实微信头像
  var openid = String(doc.openid);
  var profileSource = cleanText(doc.profileSource, 16, '') || 'unknown';   // [v77] 资料来源随行入榜（远端可查）
  var store = await resolveLbStore();          // kiosk_leaderboard 或降级复用 offline_sessions
  // —— [2026-10-15 v69 榜单语义重写（用户定稿）] ——
  //   旧口径：按 openid 幂等「每人只保留最高分」（同一人玩两次第二次看不到第一次的分数）。
  //   新口径：**每一局成绩都是一条独立记录入榜** ——
  //     · 每次提交新增一行（不合并、不去重）；
  //     · 名次 = 全榜严格更高分的行数 + 1；
  //     · 新高分插入后，原第 1 名自动顺移成第 2 名、全部下移，第 500 名被自然挤出榜外。
  try {
    await db.collection(store).add({
      data: {
        _lb: true,
        openid: openid, name: name, avatarUrl: avatarUrl, total: total,
        profileSource: profileSource,
        lastSessionId: sid, lastSubmittedAt: new Date(),
        createdAt: new Date()
      }
    });
  } catch (e) {
    return { ok: false, error: 'LB_WRITE_FAILED', message: String(e && e.message || e), store: store };
  }
  // 名次 = 总分严格更高的行数 + 1（同分并列靠前）。
  // 每局一行语义下，自己的本局行 total === total 不会被计入「严格更高」，无需再排除自身。
  // [LB-DEDUPE 2026-11-27] 名次改按「每人最高分」口径算，与大屏榜面完全同源：
  //   先聚合全榜取每人最好成绩，再找自己那一行的位次。否则结算页名次（每局行）
  //   与榜上行号（去重人）会对不上，现场表现为「我 1500 分却没进榜」。
  var rank = 1;
  var myKey = lbPlayerKey({ openid: openid });
  try {
    var agg = lbAggregateBest(await lbFetchAll(store));
    for (var ri = 0; ri < agg.length; ri++) {
      if (agg[ri].pkey === myKey) { rank = ri + 1; break; }
    }
  } catch (e) {}
  return {
    ok: true,
    rank: rank,
    total: total,
    best: total,
    name: name,
    avatarUrl: avatarUrl,
    sessionId: sid,
    store: store,
    inTop500: rank >= 1 && rank <= 500
  };
}

// —— 第14版：总榜取榜（前 500 名，供大屏结算动画滚动展示）——
// POST { action:'leaderboard_top', limit?, sessionId? }
//   → { ok, count, players, top:[{rank,name,avatarUrl,total,lastSessionId}], me:{...}|null }
//   [2026-10-15 v69 榜单语义（用户定稿）] **每一局成绩一条独立记录**：
//     同一玩家多局会占多行；新高分插入后原名次整体顺移下移，第 500 名被自然挤出榜外。
//     名次同分并列（相同的 total 共享同一名次，下一位名次 = 位序 + 1）。
//   me：带 sessionId 时返回本局（lastSessionId===sid）那一行的名次（即使 500 名外也返回），
//       供大屏动画的落点与「没上榜」判定使用。
// [LB-DEDUPE 2026-11-27 用户] 榜单口径改为「每人一条」。
//   旧实现：服务端「每局一行」取前 500 → 前端再按「昵称+头像」去重。
//   线上实测后果（920 条记录）：前端去重后只剩 321 行，不足 500 用虚拟账号补齐，
//   第 500 名是编出来的 1104 分；且服务端名次（每局行）与前端名次（去重人）永远对不上。
//   现改为：分页取全量 → 按 openid 聚合取每人最高分 → 排序 → 取前 N。
//   顺带修掉旧降级路径 limit(1000) 的截断风险（记录破千后高分会被排除在样本外直接丢失）。
function lbPlayerKey(doc) {
  // openid 稳定短键（FNV-1a 32 位）：既做聚合键，又不在回包里暴露原始 openid
  var s = String((doc && (doc.openid || doc.playerId)) || '');
  if (!s) s = 'n:' + String((doc && (doc.name || '')) || '') + '|' + String((doc && (doc.avatarUrl || '')) || '');
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return 'p' + h.toString(36);
}
function lbToMs(v) {
  if (!v) return 0;
  if (v instanceof Date) return v.getTime();
  var t = new Date(v).getTime();
  return isFinite(t) ? t : 0;
}
async function lbFetchAll(store) {
  // 云函数端单次 get 上限 1000 条，按页拉全量；30 页（3 万条）为安全阀
  var all = [], offset = 0, PAGE = 1000;
  for (var g = 0; g < 30; g++) {
    var r = await db.collection(store).where(lbWhere({})).skip(offset).limit(PAGE).get();
    var d = (r && r.data) || [];
    for (var i = 0; i < d.length; i++) all.push(d[i]);
    if (d.length < PAGE) break;
    offset += PAGE;
  }
  return all;
}
// 按玩家聚合取最高分，降序；同分时更早提交者靠前（与榜面稳定一致）
function lbAggregateBest(docs) {
  var best = {};
  for (var i = 0; i < docs.length; i++) {
    var d = docs[i];
    if (!d) continue;
    var t = Math.max(0, Math.round(Number(d.total) || 0));
    var k = lbPlayerKey(d);
    var cur = best[k];
    if (!cur || t > cur.total || (t === cur.total && lbToMs(d.lastSubmittedAt) < lbToMs(cur.doc.lastSubmittedAt))) {
      best[k] = { doc: d, total: t, pkey: k };
    }
  }
  var arr = [];
  for (var k2 in best) if (Object.prototype.hasOwnProperty.call(best, k2)) arr.push(best[k2]);
  arr.sort(function (a, b) {
    return (b.total - a.total) || (lbToMs(a.doc.lastSubmittedAt) - lbToMs(b.doc.lastSubmittedAt));
  });
  return arr;
}

async function handleLeaderboardTop(body) {
  var limit = Math.max(1, Math.min(500, Math.round(Number(body && body.limit) || 500)));
  var store = await resolveLbStore();
  // [LB-DEDUPE 2026-11-27] 一次取全量并聚合，榜面与名次都基于「每人最高分」这一份数据
  var agg = [];
  try { agg = lbAggregateBest(await lbFetchAll(store)); } catch (e) { agg = []; }
  var rows = agg.slice(0, limit);
  var top = [];
  var prevTotal = null, prevRank = 0;
  for (var i = 0; i < rows.length; i++) {
    var e0 = rows[i] || {};
    var r = e0.doc || {};
    var t = Math.max(0, Math.round(Number(e0.total) || 0));
    var rank = (prevTotal !== null && t === prevTotal) ? prevRank : (i + 1);
    prevTotal = t; prevRank = rank;
    top.push({
      rank: rank,
      name: String(r.name || '微信玩家').slice(0, 20),
      avatarUrl: String(r.avatarUrl || '').slice(0, 1024),
      total: t,
      lastSessionId: String(r.lastSessionId || ''),   // [v26c] 大屏结算榜用本局 sessionId 定位「我」的行
      profileSource: String(r.profileSource || ''),
      pkey: String(e0.pkey || '')                     // [LB-DEDUPE] 稳定玩家键，前端直接按它去重/定位
    });
  }
  var players = agg.length;

  // 本人（可选）：解析本局会话 → openid → 在聚合榜里的位次（每人一条口径）
  var me = null;
  try {
    var sid = cleanText(body && body.sessionId, 64, '');
    if (sid) {
      var mr = await db.collection(store).where(lbWhere({ lastSessionId: sid }))
        .orderBy('lastSubmittedAt', 'desc').limit(1).get();
      var mdoc = mr && mr.data && mr.data[0];
      if (mdoc) {
        var mk = lbPlayerKey(mdoc);
        var rankMe = 1, myTotal = 0, myDoc = mdoc;
        for (var ai = 0; ai < agg.length; ai++) {
          if (agg[ai].pkey === mk) { rankMe = ai + 1; myTotal = agg[ai].total; myDoc = agg[ai].doc; break; }
        }
        me = {
          rank: rankMe,
          name: String(myDoc.name || '微信玩家').slice(0, 20),
          avatarUrl: String(myDoc.avatarUrl || '').slice(0, 1024),
          total: myTotal,
          lastSessionId: String(myDoc.lastSessionId || ''),
          pkey: mk
        };
      }
    }
  } catch (e) {}

  return { ok: true, store: store, count: top.length, players: players, top: top, me: me, dedupe: 'per-player' };
}

// [v78] 会话资料查询（只读，sessionId 即能力令牌）：大屏开局时拉取玩家微信昵称/头像，
//   顶栏实时显示「头像+昵称」→ 现场一眼看出资料是否成功调用（用户需求）
async function handleSessionProfile(body) {
  var sid = cleanText(body && body.sessionId, 64, '');
  if (!sid) return { ok: false, error: 'NO_SESSION' };
  var res = await db.collection(COLLECTION).where({ sessionId: sid }).limit(1).get();
  var doc = res && res.data && res.data[0];
  if (!doc || !doc.verified) return { ok: true, found: false };
  return {
    ok: true, found: true,
    nickname: String(doc.nickname || ''),
    avatarUrl: String(doc.avatarUrl || ''),
    profileSource: String(doc.profileSource || '')
  };
}

// [v77] 会话诊断（管理员）：按 sessionId 返回会话文档关键字段（远端定位游客/微信资料问题）
async function handleSessionDebug(body) {
  if (String((body && body.key) || '') !== ADMIN_KEY) return { ok: false, error: 'BAD_KEY' };
  var sid = cleanText(body && body.sessionId, 64, '');
  if (!sid) return { ok: false, error: 'NO_SESSION' };
  var res = await db.collection(COLLECTION).where({ sessionId: sid }).limit(1).get();
  var doc = res && res.data && res.data[0];
  if (!doc) return { ok: true, found: false };
  return {
    ok: true, found: true,
    session: {
      sessionId: String(doc.sessionId || ''),
      status: String(doc.status || ''),
      openidMasked: String(doc.openid || '').slice(0, 8) + '**',
      nickname: String(doc.nickname || ''),
      nicknameIsPool: /^(阿蜥侠|小蜥侠|蜥勇士|蜥斗士|蜥骑士|蜥大王|蜥狂魔|蜥飞侠|蜥萌新|蜥游侠)\d{2}$/.test(String(doc.nickname || '')),
      avatarUrlLen: String(doc.avatarUrl || '').length,
      profileSource: String(doc.profileSource || ''),
      confirmedAt: doc.confirmedAt || null,
      profileUpgradedAt: doc.profileUpgradedAt || null
    }
  };
}

// 总榜重置（上线前清掉联调测试成绩）：POST { action:'lb_reset', key: ADMIN_KEY }
//   只删带 _lb 标记的总榜文档，绝不触碰扫码会话文档。
async function handleLbReset(body) {
  if (String((body && body.key) || '') !== ADMIN_KEY) return { ok: false, error: 'BAD_KEY' };
  var store = await resolveLbStore();
  try {
    var res = await db.collection(store).where({ _lb: _.exists(true) }).remove();
    return { ok: true, store: store, removed: (res.stats && res.stats.removed) || 0 };
  } catch (e) {
    return { ok: false, error: 'RESET_FAILED', message: String(e && e.message || e) };
  }
}

// 门店发放查询：返回该 kiosk 已核验、未消费、未过期的会话数（即"网页端可解锁的游戏次数"）
async function handleGrants(kiosk) {
  if (!kiosk) return { grants: 0 };
  try {
    var cutoff = new Date(Date.now() - GRANT_TTL_MS);
    var res = await db.collection(COLLECTION).where({
      kiosk: kiosk,
      verified: true,
      consumed: _.neq(true),
      createdAt: _.gte(cutoff)
    }).count();
    return { grants: res.total || 0 };
  } catch (e) { return { grants: 0 }; }
}

// 门店消费发放：把该 kiosk 最早 n 条已核验未消费的会话标记为 consumed，返回实际消费条数
async function handleConsume(kiosk, n) {
  if (!kiosk) return { consumed: 0 };
  n = Math.max(1, Math.min(50, Number(n) || 1));
  try {
    var cutoff = new Date(Date.now() - GRANT_TTL_MS);
    var res = await db.collection(COLLECTION).where({
      kiosk: kiosk,
      verified: true,
      consumed: _.neq(true),
      createdAt: _.gte(cutoff)
    }).orderBy('verifiedAt', 'asc').limit(n).get();
    var docs = res.data || [];
    for (var i = 0; i < docs.length; i++) {
      await db.collection(COLLECTION).doc(docs[i]._id).update({
        data: { consumed: true, consumedAt: new Date() }
      });
    }
    return { consumed: docs.length };
  } catch (e) { return { consumed: 0 }; }
}

// 小游戏端上报核验结果（wx.cloud.callFunction 直调，openid 可信）
// 云托管 offline-verify 服务转发的上报（openapi 调用无 wxContext）：
//   携带 internalSecret 时信任 event.openid（密钥写死在两边代码内，云函数/云托管代码均不对外公开）
const INTERNAL_SECRET = '8a0a2afddd10f3b25cab22d176db22ca';

async function handleReport(event, openid) {
  if (!openid && event.internalSecret === INTERNAL_SECRET && event.openid) {
    openid = String(event.openid).slice(0, 64);
  }
  if (!openid) return { ok: false, error: 'NO_OPENID' };
  var sid = cleanText(event.sessionId, 64, '');
  if (!sid) return { ok: false, error: 'NO_SESSION' };
  // sid 可能是 sessionId（网页 query 传入）或 pairScene（扫专属码 scene 传入）
  var res = await db.collection(COLLECTION).where({ sessionId: sid }).limit(1).get();
  if (!res.data || !res.data.length) {
    res = await db.collection(COLLECTION).where({ pairScene: sid }).limit(1).get();
  }
  if (!res.data || !res.data.length) return { ok: false, error: 'NOT_FOUND' };
  var doc = res.data[0];
  if (Date.now() > new Date(doc.expiresAt).getTime()) return { ok: false, error: 'EXPIRED' };
  if (doc.verified) return { ok: true, verified: true };   // 幂等：已核验直接成功
  if (event.added !== true) return { ok: false, error: 'NOT_ADDED' };

  // 防刷：同一 openid 当日核验次数上限（避免单人狂刷门店发放）
  try {
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var capRes = await db.collection(COLLECTION).where({
      openid: openid, verified: true, createdAt: _.gte(dayStart)
    }).count();
    if ((capRes.total || 0) >= REPORT_DAILY_CAP) return { ok: false, error: 'REPORT_DAILY_CAP' };
  } catch (e) { /* 计数失败不阻塞正常核验 */ }

  await db.collection(COLLECTION).doc(doc._id).update({
    data: {
      verified: true,
      openid: openid,
      added: true,
      verifiedAt: new Date()
    }
  });
  return { ok: true, verified: true, entitlement: ENTITLEMENT };
}

// ---------- 临时管理通道（2026-10-09）：番薯台账污染清污 ----------
// 背景：potato_ledger_v2 里历史测试污染值（60→61 颗）一直残留；客户端自动清污要等
//   新体验版才生效。本通道走 HTTP 网关 + 密钥（AGENT 直调），按「库存≥阈值」批量清零
//   （只清绝不发放），把污染值从源头铲掉并远程验证结果。
//   上线前可整段删除（连同 main 里的两处接线）。
const ADMIN_KEY = '866c08449b90b66009f9e3ae';
const POTATO_COLLECTION = 'potato_ledger_v2';

async function ensurePotatoCollection() {
  try { await db.createCollection(POTATO_COLLECTION); } catch (e) { /* 已存在则忽略 */ }
}

async function adminAuditPotato() {
  await ensurePotatoCollection();
  var res = await db.collection(POTATO_COLLECTION).limit(100).get();
  var docs = (res.data || []).map(function (d) {
    return {
      id: d._id,
      player: String(d.playerId || '').slice(0, 6) + '***',   // openid 打码，只看形状
      bank: Math.max(0, d.potatoBank | 0),
      earned: Math.max(0, d.totalEarned | 0)
    };
  });
  return { ok: true, count: docs.length, docs: docs };
}

async function adminPurgePotato(event) {
  await ensurePotatoCollection();
  var threshold = Math.max(10, Math.min(5000, Number(event && event.threshold) || 50));
  var res = await db.collection(POTATO_COLLECTION).where({ potatoBank: _.gte(threshold) }).limit(100).get();
  var cleared = [];
  for (var i = 0; i < (res.data || []).length; i++) {
    var doc = res.data[i];
    var oldBank = Math.max(0, doc.potatoBank | 0);
    var newLog = [{ kind: 'admin_reset', delta: -oldBank, after: 0, at: new Date().toISOString() }]
      .concat(doc.grantLog || []).slice(0, 50);
    await db.collection(POTATO_COLLECTION).doc(doc._id).update({
      data: {
        potatoBank: 0, totalEarned: 0,
        loginStreak: 0, lastLoginDay: '', streak7Day: '',
        tasks: {}, grantLog: newLog, updatedAt: Date.now()
      }
    });
    cleared.push({ id: doc._id, cleared: oldBank });
  }
  return { ok: true, threshold: threshold, clearedCount: cleared.length, cleared: cleared };
}

// ---------- 入口 ----------

exports.main = async (event, context) => {
  // 云函数直调（小游戏端 wx.cloud.callFunction）
  if (event && event.action) {
    var wxContext = cloud.getWXContext();
    var openid = wxContext && wxContext.OPENID ? wxContext.OPENID : '';
    try {
      if (event.action === 'admin_audit' || event.action === 'admin_purge_potato') {
        if (String(event.key || '') !== ADMIN_KEY) return { ok: false, error: 'BAD_KEY' };
        return event.action === 'admin_audit' ? await adminAuditPotato() : await adminPurgePotato(event);
      }
      if (event.action === 'report') return await handleReport(event, openid);
      if (event.action === 'validate_kiosk') {
        if (!openid) return { ok: false, error: 'NO_OPENID' };   // 只允许真实小游戏上下文校验
        return await handleValidateKiosk(event);
      }
      if (event.action === 'confirm_start') {
        // 必须来自真实小游戏云函数调用（openid 由微信云开发注入，客户端无法伪造）
        return await handleConfirmStart(event, openid);
      }
      if (event.action === 'query') return await handleQuery(cleanText(event.sessionId, 64, ''));
      if (event.action === 'create') return await handleCreate(event);
      if (event.action === 'grants') return await handleGrants(cleanText(event.kiosk, 32, ''));
      if (event.action === 'consume') return await handleConsume(cleanText(event.kiosk, 32, ''), event.n);
      if (event.action === 'topup_qr') {
        if (!openid) return { ok: false, error: 'NO_OPENID' };  // 补码必须来自小程序端
        return await topupPool({ max: event.max, target: event.target });
      }
      // [v24] 固定备用码：生成（小程序端）/ 取用（网页也可）/ 解析（小程序端）
      if (event.action === 'topup_fixed') {
        if (!openid) return { ok: false, error: 'NO_OPENID' };  // 生成固定码必须来自小程序端
        return await topupFixed(event);
      }
      if (event.action === 'fixed_code') return await handleFixedCode(event);
      if (event.action === 'kiosk_resolve') {
        if (!openid) return { ok: false, error: 'NO_OPENID' };  // 只允许真实小游戏上下文解析
        return await handleKioskResolve(event);
      }
      if (event.action === 'lb_top') {
        // 小游戏端也可取榜（真实云调用上下文）
        return await handleLeaderboardTop(event);
      }
      if (event.action === 'leaderboard_top') return await handleLeaderboardTop(event);
      // 2026-10-12：诊断接口——重传云函数后用来确证「线上跑的是哪一版」（根治「云端没即时同步」的查证手段）
      if (event.action === 'version') {
        return {
          ok: true,
          version: 'v79c',
          build: '20261103a',
          qrEnvVersion: QR_ENV_VERSION,
          qrEnvSource: QR_ENV_SOURCE,
          poolTarget: POOL_TARGET,
          poolBatch: POOL_BATCH,
          sessionTtlMs: SESSION_TTL_MS,
          assignTtlMs: ASSIGN_TTL_MS,
          fixedScenePrefix: FIXED_SCENE_PREFIX,
          defaultKiosk: DEFAULT_KIOSK,
          cloudTimestamp: Date.now()
        };
      }
      return { ok: false, error: 'UNKNOWN_ACTION' };
    } catch (e) {
      return { ok: false, error: 'DB_ERROR', message: String(e && e.message || e) };
    }
  }

  // HTTP 访问服务触发（网页端）
  if (event && event.httpMethod) {
    var method = String(event.httpMethod || '').toUpperCase();
    var body = {};
    if (event.body) {
      try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body); }
      catch (e) { body = {}; }
    }
    var qs = event.queryStringParameters || {};
    // 解析 /api/offline/session 或 /api/offline/session/{id}
    var path = String(event.path || '');
    var m = path.match(/offline\/session(?:\/([^\/\?]+))?/);
    var pathId = m && m[1] ? decodeURIComponent(m[1]) : '';

    var jsonHeaders = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
    try {
      if (method === 'OPTIONS') {
        return { statusCode: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }, body: '' };
      }
      if (method === 'POST') {
        // 门店消费发放（网页端解锁一次游玩后回写）
        if (body.action === 'consume') {
          var c = await handleConsume(cleanText(body.kiosk, 32, ''), body.n);
          return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify(c) };
        }
        // 管理通道（密钥保护）：网页侧 AGENT 远程审计/清污番薯台账
        if (body.action === 'admin_audit' || body.action === 'admin_purge_potato') {
          if (String(body.key || '') !== ADMIN_KEY) {
            return { statusCode: 403, headers: jsonHeaders, body: JSON.stringify({ ok: false, error: 'BAD_KEY' }) };
          }
          var adminResult = body.action === 'admin_audit' ? await adminAuditPotato() : await adminPurgePotato(body);
          return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify(adminResult) };
        }
        // 第四阶段安全边界：validate_kiosk / confirm_start / kiosk_resolve 只允许小游戏端云调用（可信 openid），
        // 严禁从 HTTP 网关伪造确认或解析会话
        if (body.action === 'validate_kiosk' || body.action === 'confirm_start' || body.action === 'kiosk_resolve') {
          return { statusCode: 403, headers: jsonHeaders, body: JSON.stringify({ ok: false, error: 'CLOUD_CALL_ONLY' }) };
        }
        // [v28] 网址码确认：大屏码改为 URL 二维码（网页版落地页），手机网页点「启动现场游戏」→
        // 凭 sessionId（随机能力令牌，只有扫到大屏码才拿得到）原子确认会话。openid 用 'web_<sessionId>'，
        // 总分榜按会话独立身份；validate/kiosk_resolve 仍仅限小游戏云调用。
        if (body.action === 'web_confirm') {
          var wcRes = await handleWebConfirm(body);
          return { statusCode: wcRes.ok ? 200 : 400, headers: jsonHeaders, body: JSON.stringify(wcRes) };
        }
        // [v24] 网页取固定备用码（池空降级展示）
        if (body.action === 'fixed_code') {
          var fcRes = await handleFixedCode(body);
          return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify(fcRes) };
        }
        // [2026-11-03] 码池运维通道（密钥保护）：网页侧/运维可远程补池、体检。
        //   为什么需要它：池码只能靠 getUnlimited 生成，原设计只有小游戏端启动时补；
        //   一旦池子被吃空且当时没人开小游戏，大屏就会长期只挂备用固定码（现场实际踩到）。
        if (body.action === 'pool_stats' || body.action === 'topup_pool') {
          if (String(body.key || '') !== ADMIN_KEY) {
            return { statusCode: 403, headers: jsonHeaders, body: JSON.stringify({ ok: false, error: 'BAD_KEY' }) };
          }
          if (body.action === 'pool_stats') {
            return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify(await poolStats()) };
          }
          var tpRes = await topupPool({ force: true, max: body.max, target: body.target });
          return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify(tpRes) };
        }
        // [v79b] 固定码补发（密钥保护）：给 tw01 等新门店远程生成 kzf_<kiosk> 长期码。
        if (body.action === 'fixed_topup') {
          if (String(body.key || '') !== ADMIN_KEY) {
            return { statusCode: 403, headers: jsonHeaders, body: JSON.stringify({ ok: false, error: 'BAD_KEY' }) };
          }
          return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify(await handleFixedTopup(body)) };
        }
        // 第12版：现场三轮总分榜提交（大屏跑完三轮后调用；会话必须已 confirm，openid 幂等取最好成绩）
        if (body.action === 'leaderboard_submit') {
          var lbResult = await handleLeaderboardSubmit(body);
          return { statusCode: lbResult.ok ? 200 : 403, headers: jsonHeaders, body: JSON.stringify(lbResult) };
        }
        if (body.action === 'lb_reset') {
          var lbr = await handleLbReset(body);
          return { statusCode: lbr.ok ? 200 : 403, headers: jsonHeaders, body: JSON.stringify(lbr) };
        }
        // [v77] 会话诊断（管理员，只读）：远端定位游客/微信资料问题
        if (body.action === 'session_debug') {
          var sdRes = await handleSessionDebug(body);
          return { statusCode: sdRes.ok ? 200 : 403, headers: jsonHeaders, body: JSON.stringify(sdRes) };
        }
        // [v78] 会话资料查询（只读）：大屏开局拉取玩家昵称/头像供顶栏显示
        if (body.action === 'session_profile') {
          var spRes = await handleSessionProfile(body);
          return { statusCode: spRes.ok ? 200 : 403, headers: jsonHeaders, body: JSON.stringify(spRes) };
        }
        // 第13版：大屏结算动画取总榜（前 500 名；只读接口）
        if (body.action === 'leaderboard_top') {
          var ltRes = await handleLeaderboardTop(body);
          return { statusCode: ltRes.ok ? 200 : 500, headers: jsonHeaders, body: JSON.stringify(ltRes) };
        }
        // 诊断：HTTP 侧也能确证「线上跑的是哪一版」（只读，无副作用）
        if (body.action === 'version') {
          return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify({ ok: true, version: 'v79c', build: '20261125b', qrEnvVersion: QR_ENV_VERSION, qrEnvSource: QR_ENV_SOURCE, cloudTimestamp: Date.now() }) };
        }
        var created = await handleCreate(body);
        return { statusCode: created.ok ? 200 : 400, headers: jsonHeaders, body: JSON.stringify(created) };
      }
      if (method === 'GET') {
        // 门店发放查询：GET /api/offline/session?kiosk=xxx&mode=grants
        if (qs.mode === 'grants') {
          var gk = cleanText(qs.kiosk, 32, '');
          if (!gk) return { statusCode: 400, headers: jsonHeaders, body: JSON.stringify({ grants: 0, error: 'NO_KIOSK' }) };
          var gres = await handleGrants(gk);
          return { statusCode: 200, headers: jsonHeaders, body: JSON.stringify(gres) };
        }
        var id = pathId || cleanText(qs.sessionId, 64, '');
        if (!id) return { statusCode: 400, headers: jsonHeaders, body: JSON.stringify({ verified: false, error: 'NO_SESSION' }) };
        var state = await handleQuery(id);
        return { statusCode: state.error === 'NOT_FOUND' ? 404 : 200, headers: jsonHeaders, body: JSON.stringify(state) };
      }
      return { statusCode: 405, headers: jsonHeaders, body: JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }) };
    } catch (e) {
      return { statusCode: 500, headers: jsonHeaders, body: JSON.stringify({ error: 'SERVER_ERROR', message: String(e && e.message || e) }) };
    }
  }

  return { ok: false, error: 'BAD_REQUEST' };
};

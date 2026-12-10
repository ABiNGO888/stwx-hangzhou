// 云函数 leaderboard —— 「超级舌阿蜥」总榜单数据源
// 与主线程协议（runtime/core_runtime.js）严格对齐：
//   提交：{ action:'submit', nickName, avatarUrl, score, bestScore, city, food, stages, deaths, lastRunScore, entryId, reason, submittedAt }
//   拉取：{ action:'list' }
//   返回：{ ok:true, list:[{id,playerId,nickName,avatarUrl,score,bestScore,city,food,stages,deaths,createdAt,updatedAt,isCurrent}], currentRank:N }
//   - currentRank 为调用者本人在全服的名次（按总分），不在榜时为 0
//   - list 取前 200 条（与客户端 LEADERBOARD_LIMIT=200 一致，需求10/118：前200名滚动），调用者本人若在前 200 之外也会被追加并标记 isCurrent
//   - 身份使用微信云函数注入的 OPENID，防伪造；每人一条记录，分数只增不减（累计真实总分）

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const COLLECTION = 'leaderboard_players';
const LIST_LIMIT = 200;   // [2026-10-31] 需求10/118：小游戏排行榜扩为前 200 名

function clampInt(v, min, max) {
  var n = Math.round(Number(v) || 0);
  return Math.max(min, Math.min(max, n));
}
function cleanText(v, maxLen, fallback) {
  var s = String(v == null ? '' : v).trim().slice(0, maxLen);
  return s || fallback;
}

async function getCallerDoc(openid) {
  var res = await db.collection(COLLECTION).where({ playerId: openid }).limit(1).get();
  return res.data && res.data.length ? res.data[0] : null;
}

async function handleSubmit(event, openid) {
  var now = Date.now();
  var incoming = {
    nickName: cleanText(event.nickName, 20, '微信玩家'),
    avatarUrl: cleanText(event.avatarUrl, 1024, ''),
    city: cleanText(event.city, 24, ''),
    score: clampInt(event.score, 0, 1e9),
    bestScore: clampInt(event.bestScore, 0, 1e9),
    food: clampInt(event.food, 0, 1e9),
    stages: clampInt(event.stages, 0, 1e6),
    deaths: clampInt(event.deaths, 0, 1e9)
  };
  var existing = await getCallerDoc(openid);
  if (existing) {
    // 只增不减：总分/最高分/美食数/通关数取历史最大值；昵称头像城市以最新提交为准
    await db.collection(COLLECTION).doc(existing._id).update({
      data: {
        nickName: incoming.nickName,
        avatarUrl: incoming.avatarUrl,
        city: incoming.city,
        score: _.max(incoming.score),
        bestScore: _.max(incoming.bestScore),
        food: _.max(incoming.food),
        stages: _.max(incoming.stages),
        deaths: _.max(incoming.deaths),
        updatedAt: now
      }
    });
  } else {
    await db.collection(COLLECTION).add({
      data: Object.assign({ playerId: openid, createdAt: now, updatedAt: now }, incoming)
    });
  }
  return buildListResponse(openid);
}

async function handleList(openid) {
  return buildListResponse(openid);
}

async function buildListResponse(openid) {
  var caller = await getCallerDoc(openid);
  var myScore = caller ? clampInt(caller.score, 0, 1e9) : 0;
  // 全服名次 = 分数严格高于我的人数 + 1（并列按先到者在前，客户端排序规则一致）
  var higher = 0;
  if (caller) {
    var cnt = await db.collection(COLLECTION).where({ score: _.gt(myScore) }).count();
    higher = cnt.total || 0;
  }
  // 前 200 条（score desc → bestScore desc → stages desc → updatedAt asc，与客户端 sortLeaderboard 一致）
  var top = await db.collection(COLLECTION)
    .orderBy('score', 'desc').orderBy('bestScore', 'desc').orderBy('stages', 'desc').orderBy('updatedAt', 'asc')
    .limit(LIST_LIMIT).get();
  var list = top.data.map(function(doc) {
    return {
      id: doc._id,
      playerId: doc.playerId,
      nickName: doc.nickName || '微信玩家',
      avatarUrl: doc.avatarUrl || '',
      score: clampInt(doc.score, 0, 1e9),
      bestScore: clampInt(doc.bestScore, 0, 1e9),
      city: doc.city || '',
      food: clampInt(doc.food, 0, 1e9),
      stages: clampInt(doc.stages, 0, 1e6),
      deaths: clampInt(doc.deaths, 0, 1e9),
      createdAt: doc.createdAt || 0,
      updatedAt: doc.updatedAt || 0,
      isCurrent: doc.playerId === openid
    };
  });
  // 本人不在前 200 时追加到末尾，保证客户端能看到自己的行
  var inTop = list.some(function(e) { return e.playerId === openid; });
  if (!inTop && caller) {
    list.push({
      id: caller._id,
      playerId: caller.playerId,
      nickName: caller.nickName || '微信玩家',
      avatarUrl: caller.avatarUrl || '',
      score: clampInt(caller.score, 0, 1e9),
      bestScore: clampInt(caller.bestScore, 0, 1e9),
      city: caller.city || '',
      food: clampInt(caller.food, 0, 1e9),
      stages: clampInt(caller.stages, 0, 1e6),
      deaths: clampInt(caller.deaths, 0, 1e9),
      createdAt: caller.createdAt || 0,
      updatedAt: caller.updatedAt || 0,
      isCurrent: true
    });
  }
  return { ok: true, list: list, currentRank: caller ? higher + 1 : 0 };
}

exports.main = async (event) => {
  var wxContext = cloud.getWXContext();
  var openid = wxContext && wxContext.OPENID ? wxContext.OPENID : '';
  if (!openid) return { ok: false, errMsg: 'no openid' };
  var action = event && event.action;
  try {
    if (action === 'submit') return await handleSubmit(event, openid);
    if (action === 'list') return await handleList(openid);
    return { ok: false, errMsg: 'unknown action: ' + String(action) };
  } catch (e) {
    return { ok: false, errMsg: (e && e.message) || String(e) };
  }
};

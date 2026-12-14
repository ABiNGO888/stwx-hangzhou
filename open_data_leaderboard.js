// open_data_leaderboard.js - 主域托管分数、好友榜与开放数据域测试桥接
'use strict';

var context = null;
var canvasReady = false;
var OPEN_DATA_W = 690;
var OPEN_DATA_H = 1100;
var bestKey = 'super_tongue_axi_open_data_best';
var cityKey = 'super_tongue_axi_player_city';
var uidKey = 'super_tongue_axi_leaderboard_uid';
var uid = '';
var city = '';
var testMode = false;
var testRows = [];

function ensureUid() {
  try { uid = String(wx.getStorageSync(uidKey) || ''); } catch (e) {}
  if (!uid) {
    uid = 'u_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    try { wx.setStorageSync(uidKey, uid); } catch (e2) {}
  }
  return uid;
}
// [v239b] 与 game.js 同口径：不用 wx.getDeviceInfo（开发者工具会打印 HarmonyOS 提示
//   并在注入层深序列化导致爆栈卡 5 秒），改用同步老接口 getSystemInfoSync 且只算一次。
var devtoolsFlagCache = null;
function detectDevtools() {
  if (devtoolsFlagCache !== null) return devtoolsFlagCache;
  var v = false;
  try {
    var info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    v = String((info && info.platform) || '').toLowerCase() === 'devtools';
  } catch (eDetectDevtools) { v = false; }
  devtoolsFlagCache = v;
  return v;
}
function makeTestRows() {
  var names = ['阿蜥本尊','珍珠猎人','水都飞侠','沙漠旅人','舌尖高手','弹簧骑士','天空漫游者','夜市冠军'];
  var rows = [];
  for (var i = 0; i < 50; i++) {
    rows.push({
      nickname: names[i % names.length] + (i > 7 ? String(i + 1) : ''),
      avatarUrl: '',
      score: Math.max(10, 9800 - i * 173),
      city: i % 3 === 0 ? '台北市' : (i % 3 === 1 ? '新北市' : '台中市'),
      uid: i === 11 ? ensureUid() : 'test_' + i,
      source: 'test'
    });
  }
  return rows;
}
function normalizeBridgeRows(rows) {
  rows = Array.isArray(rows) ? rows : [];
  return rows.slice(0, 50).map(function(row, index) {
    row = row || {};
    var current = !!row.isCurrent;
    return {
      nickname: String(row.nickname || row.nickName || ('本地玩家' + (index + 1))).slice(0, 12),
      avatarUrl: String(row.avatarUrl || '').slice(0, 1024),
      score: Math.max(0, Math.floor(Number(row.score) || 0)),
      city: String(row.city || '').slice(0, 24),
      uid: current ? ensureUid() : String(row.uid || row.playerId || ('local_' + index)),
      isCurrent: current,
      source: 'local'
    };
  });
}
function ensureCanvasSize(notifyOpenData) {
  if (!context || !context.canvas) return false;
  var changed = false;
  // iOS 可能先以 300x150 建立 sharedCanvas，再异步载入开放数据域。
  // 仅在尺寸不一致时重设，避免每帧清空；随后发送 resize 让子域重新取得尺寸与 context。
  if (context.canvas.width !== OPEN_DATA_W) { context.canvas.width = OPEN_DATA_W; changed = true; }
  if (context.canvas.height !== OPEN_DATA_H) { context.canvas.height = OPEN_DATA_H; changed = true; }
  canvasReady = true;
  if (notifyOpenData || changed) {
    post({ type: 'resize', canvasWidth: OPEN_DATA_W, canvasHeight: OPEN_DATA_H });
  }
  return true;
}
function init() {
  ensureUid();
  testMode = detectDevtools();
  testRows = makeTestRows();
  try { city = String(wx.getStorageSync(cityKey) || ''); } catch (e) {}
  try {
    if (wx.getOpenDataContext) {
      context = wx.getOpenDataContext();
      ensureCanvasSize(true);
    }
  } catch (e2) { context = null; canvasReady = false; }
  return module.exports;
}
function submitHighestScore(score) {
  score = Math.max(0, Math.floor(Number(score) || 0));
  var old = 0;
  try { old = Math.max(0, Number(wx.getStorageSync(bestKey)) || 0); } catch (e) {}
  if (score > old) {
    try { wx.setStorageSync(bestKey, score); } catch (e2) {}
  }
  if (!wx.setUserCloudStorage || detectDevtools()) {
    safeTickPost({ type: 'testScore', score: Math.max(score, old), uid: ensureUid() });
    return false;
  }
  if (score <= old) {
    safeTickPost({ type: 'testScore', score: old, uid: ensureUid() });
    return false;
  }
  wx.setUserCloudStorage({
    KVDataList: [
      { key: 'score', value: String(score) },
      { key: 'uid', value: ensureUid() },
      { key: 'city', value: city }
    ],
    success: function() { safeTickPost({ type: 'refresh' }); },
    fail: function(err) {
      safeTickPost({ type: 'testScore', score: score, uid: ensureUid() });
      try { console.warn('[open-data] score submit failed', err && err.errMsg); } catch (ignore) {}
    }
  });
  return true;
}
function setPlayerCity(value) {
  city = String(value || '').trim().slice(0, 24);
  try { wx.setStorageSync(cityKey, city); } catch (e) {}
  var best = 0;
  try { best = Math.max(0, Number(wx.getStorageSync(bestKey)) || 0); } catch (e2) {}
  var selfMsg = { type: 'setSelf', uid: uid, city: city };
  if (!wx.setUserCloudStorage || detectDevtools()) { safeTickPost(selfMsg); return; }
  if (wx.setUserCloudStorage) wx.setUserCloudStorage({
    KVDataList: [
      { key: 'score', value: String(best) },
      { key: 'uid', value: ensureUid() },
      { key: 'city', value: city }
    ],
    success: function() { safeTickPost(selfMsg); }
  });
}
function setTestMode(enabled, rows) {
  testMode = !!enabled;
  if (Array.isArray(rows) && rows.length) testRows = rows.slice(0, 50);
  else if (!testRows.length) testRows = makeTestRows();
  post({ type: 'testData', enabled: testMode, rows: testRows, uid: ensureUid(), city: city });
}
function post(message) {
  if (!context || !context.postMessage) return;
  try { context.postMessage(message || {}); } catch (e) {}
}
// [v239] 微信 API 回调（success/fail）里一律不要同步 postMessage：
//   宿主会在回调结束后再套一层 afterCallback→forEach 分发，一旦异常被上报器接走，
//   开发者工具的 shouldIgnoreError→Array.some 会递归爆栈，主线程停 5 秒左右
//   （现场 `[jank] 帧间隔 5242ms scene=unlock_gate`，同屏 upd=0ms/draw=1ms）。
//   延后一个 tick 投递，回调立即返回。
function safeTickPost(message) {
  try {
    setTimeout(function () { try { post(message); } catch (ignoreTickPost) {} }, 0);
  } catch (ignoreSetTimeout) {
    try { post(message); } catch (ignoreTickPost2) {}
  }
}
function isAvailable() { return !!(context && context.canvas); }
function getCanvas() {
  // 不要在每帧调用时重设画布尺寸；尺寸变化会自动清空开放数据域画面。
  if (!ensureCanvasSize(false)) return null;
  return context.canvas;
}
function show(tab, localRows) {
  ensureCanvasSize(true);
  post({
    type: 'show',
    tab: tab || 'friend',
    uid: ensureUid(),
    city: city,
    testMode: testMode,
    testRows: testRows,
    localRows: normalizeBridgeRows(localRows),
    canvasWidth: OPEN_DATA_W,
    canvasHeight: OPEN_DATA_H
  });
}
function hide() { post({ type: 'hide' }); }
function touch(phase, x, y) { post({ type: 'touch', phase: phase, x: Number(x) || 0, y: Number(y) || 0 }); }

module.exports = {
  init: init,
  submitHighestScore: submitHighestScore,
  setPlayerCity: setPlayerCity,
  setTestMode: setTestMode,
  post: post,
  isAvailable: isAvailable,
  getCanvas: getCanvas,
  show: show,
  hide: hide,
  touch: touch
};

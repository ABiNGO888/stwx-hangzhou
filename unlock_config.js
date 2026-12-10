// unlock_config.js - 传送门 / 关卡解锁分数表
// 数值与运行时（runtime/core_runtime.js）内置兜底完全一致，这里显式固化一份，
// 方便后续调参只改本文件、不用动核心逻辑。
module.exports = {
  // 传送门（蜘蛛洞）美术：2048×409 = 8 帧 × 256 宽
  portalSprite: 'res_core/sprites/portal_distance_8_320x512.png',
  portalFrameWidth: 256,
  portalFrameHeight: 409,
  portalFrameCount: 8,

  // 传送门几何与节奏
  portalRadius: 60,
  portalWidth: 120,
  portalHeight: 190,
  portalSpawnSeconds: 0.35,
  portalSpawnAhead: 170,
  portalEntrySeconds: 0.72,
  portalTravelSeconds: 2.0,
  portalWhiteSeconds: 1.0,

  // 第 N 关（1 起算）开始需要的累计分数
  unlockScores: {
    4: 5000,
    5: 8000,
    6: 12000,
    7: 17000,
    8: 23000,
    9: 30000,
    10: 38000
  }
};

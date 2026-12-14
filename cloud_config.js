// cloud_config.js - 排行榜云端开关
// [v250] 开启总榜云提交：真实玩家成绩上传 leaderboard_players。
//   云环境 ID 由 game.js 的 ENV='cloud1-d6gu6meu3ce6fd439' 统一注入 wx.cloud.init，
//   这里 env 留空即沿用 game.js 的 ENV，避免两处 ID 不一致。
module.exports = {
  enabled: true,
  env: ''
};

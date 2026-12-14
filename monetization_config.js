// monetization_config.js - 仅激励视频广告与免费体力恢复
// 上线前填写微信公众平台创建的激励视频广告位 ID。
// 本项目不包含充值、商品、珍珠购买或任何内购逻辑。
module.exports = {
  rewardedVideoAdUnitId: '',
  devGrantRewardedAd: false,   // 禁止跳过广告直接发番薯；任何环境都必须看完广告才结算
  dailyFreePlays: 3,
  livesPerPlay: 3,
  recoveryMinutes: 30
};

// aux_manifest.js - 经典阿蜥辅助精灵表（微信小游戏分包版）
// 每张表都按「图片真实像素格」配置，绘制端再按 logicalFrame 缩放到逻辑坐标；
// 图片全部在 res_core 分包（首屏加载后即解码，不占主包）。
module.exports = {
  // 空中蜷缩/翻滚：960×960 = 6×6 格 × 160px，36 帧（8 方向，按 sourceFacing 右侧朝前）
  curl: {
    image: 'res_core/sprites/axi_curl_36_160_grid.png',
    frameWidth: 160,
    frameHeight: 160,
    logicalFrameWidth: 115.2,
    logicalFrameHeight: 115.2,
    frameCount: 36,
    columns: 6,
    rows: 6,
    directional: true,
    sourceFacing: 'right'
  },
  // 过关姿势：1140×128 = 5 帧 × 228px 横排
  victory: {
    image: 'res_core/sprites/axi_victory_5_128.png',
    frameWidth: 228,
    frameHeight: 128,
    logicalFrameWidth: 228,
    logicalFrameHeight: 128,
    frameCount: 5
  },
  // 灵魂升天：256×64 = 4 帧 × 64
  soul: {
    image: 'res_core/sprites/axi_soul_4_64.png',
    frameWidth: 64,
    frameHeight: 64,
    logicalFrameWidth: 64,
    logicalFrameHeight: 64,
    frameCount: 4
  },
  // 眩晕：单帧 247×128
  dizzy: {
    image: 'res_core/sprites/axi_dizzy_1_128.png',
    frameWidth: 247,
    frameHeight: 128,
    logicalFrameWidth: 247,
    logicalFrameHeight: 128,
    frameCount: 1
  },
  // 放屁助推：单帧 110×110（文件名里的 128 是历史命名，实际 110，必须按真实尺寸避免拉伸）
  fart: {
    image: 'res_core/sprites/axi_fart_1_128.png',
    frameWidth: 110,
    frameHeight: 110,
    logicalFrameWidth: 110,
    logicalFrameHeight: 110,
    frameCount: 1
  }
};

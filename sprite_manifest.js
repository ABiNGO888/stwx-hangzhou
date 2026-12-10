// sprite_manifest.js - 经典阿蜥 360° 主体表（微信小游戏分包版）
// 图片：res_core/sprites/axi_tongue_24_288_grid.png
//   1728×1152 = 6 列 × 4 行 × 288px，共 24 帧，按「朝上 → 顺时针」每帧 15°。
// 逻辑尺寸沿用经典阿蜥的 128（画面/物理/嘴部锚点都在这个坐标系里），
// 物理格 288 只用于高清切割，绘制时按 logicalFrameWidth/frameWidth 缩回 128。
module.exports = {
  image: 'res_core/sprites/axi_tongue_24_288_grid.png',
  frameWidth: 288,
  frameHeight: 288,
  logicalFrameWidth: 128,
  logicalFrameHeight: 128,
  frameCount: 24,
  columns: 6,
  rows: 4,
  degreesPerFrame: 15,
  mouthAnchors: [
    { x: 64.57, y: 35.05 }, { x: 76.61, y: 36.73 }, { x: 80.89, y: 37.58 }, { x: 83.43, y: 40.07 },
    { x: 86.41, y: 42.20 }, { x: 89.35, y: 45.50 }, { x: 98.85, y: 67.10 }, { x: 95.27, y: 69.68 },
    { x: 92.24, y: 75.16 }, { x: 87.64, y: 81.74 }, { x: 86.93, y: 85.01 }, { x: 84.35, y: 85.91 },
    { x: 63.15, y: 92.02 }, { x: 48.27, y: 91.47 }, { x: 42.97, y: 88.15 }, { x: 42.12, y: 87.49 },
    { x: 43.03, y: 88.12 }, { x: 42.79, y: 89.44 }, { x: 27.63, y: 65.67 }, { x: 35.87, y: 50.00 },
    { x: 38.16, y: 43.24 }, { x: 43.06, y: 40.70 }, { x: 48.11, y: 37.02 }, { x: 52.76, y: 37.46 }
  ],
  animations: {
    idle:        { row: 0, start: 0, frames: 24, fps: 1 },
    air_curl:    { row: 0, start: 0, frames: 24, fps: 12 },
    tongue_up:   { row: 0, start: 0, frames: 24, fps: 1 },
    tongue_mid:  { row: 0, start: 0, frames: 24, fps: 1 },
    tongue_down: { row: 0, start: 0, frames: 24, fps: 1 },
    hit:         { row: 0, start: 0, frames: 24, fps: 1 },
    victory:     { row: 0, start: 0, frames: 24, fps: 12 }
  }
};

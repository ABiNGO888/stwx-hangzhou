// bgm_manifest.js - 背景音乐清单（res_scene 分包）
// day   = 白天/常规关卡循环曲
// night = 夜景主题循环曲
// tracks 是曲库全集；stageTracks 可按关卡名覆盖（key 用关卡 displayName 或 stage id）。
module.exports = {
  day: 'res_scene/BGM/Fruit Loop Dash-LOOP.mp3',
  night: 'res_scene/BGM/3.Pixel Carnival Stroll.mp3',
  tracks: [
    'res_scene/BGM/Fruit Loop Dash-LOOP.mp3',
    'res_scene/BGM/3.Pixel Carnival Stroll.mp3'
  ],
  // 走夜景色调的关卡（命中后优先 night）
  nightThemes: ['night'],
  stageTracks: {}
};

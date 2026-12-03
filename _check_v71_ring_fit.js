// [_check v71] 待发虚线圈「能不能套住三个人物」的离线几何校验
//   原理：待发时角色是 curl 表第 0 帧（player.angle=0），精灵帧 160×160 被塞进 2r 的方框
//        （实测：帧内 art 115×147 → 屏上 42×54，与截图逐像素吻合 → 换算系数 k = 2r/160）。
//   判据：① 三位角色的 art 都居中（帧心偏移 ≤2px，否则圈会偏心）
//        ② 每个角色的半对角 × k < RBASE × 0.93（圈的最小呼吸态内径）→ 身体绝不压虚线
//   跑法：node _check_v71_ring_fit.js
const fs = require('fs');
const path = require('path');
const { decodePNG } = require('./_px_bbox');

const FW = 160;          // 精灵帧边长
const R_PLAYER = 29.9;   // player.r（core: makePlayer）
const RBASE = 46;        // index.html: __d3GateRing 的 RBASE
const PULSE_MIN = 0.93;  // @keyframes d3RingPulse 最小缩放
const K = (2 * R_PLAYER) / FW;

const SHEETS = [
  ['阿蜥', 'res_core/sprites/axi_curl_36_160_grid.png'],
  ['白娘子', 'res_skins/sprites/bainiangzi_curl_36_160_grid.png'],
  ['小青', 'res_skins/sprites/xiaoqing_curl_36_160_grid.png']
];

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

console.log('换算系数 k = 2r/帧 = ' + (2 * R_PLAYER) + '/' + FW + ' = ' + K.toFixed(5));
console.log('圈半径 RBASE=' + RBASE + '  最小呼吸态内径=' + (RBASE * PULSE_MIN).toFixed(2) + 'px\n');

SHEETS.forEach(function (row) {
  const name = row[0], file = path.join(__dirname, row[1]);
  if (!fs.existsSync(file)) { fail++; console.log('✗ ' + name + ' 缺资源 ' + row[1]); return; }
  const img = decodePNG(fs.readFileSync(file));
  const cols = Math.round(img.w / FW), rows = Math.round(img.h / FW);

  function frameBox(f) {
    const fx = (f % cols) * FW, fy = Math.floor(f / cols) * FW;
    let x1 = 1e9, x2 = -1, y1 = 1e9, y2 = -1;
    for (let y = 0; y < FW; y++) for (let x = 0; x < FW; x++) {
      const o = ((fy + y) * img.w + (fx + x)) * img.ch;
      const a = img.ch === 4 ? img.data[o + 3] : 255;
      if (a > 16) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; }
    }
    if (x2 < 0) return null;
    return { w: x2 - x1 + 1, h: y2 - y1 + 1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
  }

  const f0 = frameBox(0);
  const half0 = Math.hypot(f0.w / 2, f0.h / 2) * K;
  console.log('[' + name + '] 帧 0：' + f0.w + '×' + f0.h + ' 帧内像素 → 屏上 ' +
    (f0.w * K).toFixed(1) + '×' + (f0.h * K).toFixed(1) + 'px  半对角 ' + half0.toFixed(1) + 'px');
  ok(Math.abs(f0.cx - FW / 2) <= 2 && Math.abs(f0.cy - FW / 2) <= 2,
    name + ' art 居中（帧心偏移 ' + (f0.cx - FW / 2).toFixed(1) + ',' + (f0.cy - FW / 2).toFixed(1) + '）');
  ok(half0 < RBASE * PULSE_MIN,
    name + ' 待发姿态完整落在圈内（' + half0.toFixed(1) + ' < ' + (RBASE * PULSE_MIN).toFixed(1) + '，余量 ' +
    (RBASE * PULSE_MIN - half0).toFixed(1) + 'px）');

  // 信息项：全部 36 帧里最大的那个姿势（滚动中会更大，但待发时不出现）
  let worst = 0, worstF = -1;
  for (let f = 0; f < cols * rows; f++) {
    const b = frameBox(f); if (!b) continue;
    const hd = Math.hypot(b.w / 2, b.h / 2) * K;
    if (hd > worst) { worst = hd; worstF = f; }
  }
  console.log('      （信息）36 帧最大半对角 ' + worst.toFixed(1) + 'px @帧' + worstF +
    (worst < RBASE * PULSE_MIN ? ' — 也在圈内' : ' — 超出，但该姿势只在滚动中出现'));
});

console.log('\n=== ' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail ? 1 : 0);

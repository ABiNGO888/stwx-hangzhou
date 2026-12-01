/* ============================================================
 * [v17 2026-11-29 用户] 杭州店3.0 选关页「阿蜥」整体重做
 * ------------------------------------------------------------
 * 用户原话：「用原本游戏里的原始阿蜥，真实的锚点后左右晃，
 *            一但选择后，阿蜥翻滚跳入关卡中央同时淡出(1秒)」
 *
 * 1) 阿蜥 = 游戏本体 360° 姿态表 res_core/sprites/axi_tongue_24_288_grid.png
 *    与 game.js 的 sprite_manifest 同一份数据：288 帧格 / 24 帧 / 6×4 /
 *    logical 173.70 / 24 个逐帧实测 mouthAnchors。
 *    frame 0 = 头朝上的挂姿 —— 正是游戏里「舌头吊在锚点上」画的那一帧，
 *    所以选关页这只 = 玩家在游戏里看到的那只，不再手工改造型。
 *
 * 2) 锚点 = 游戏本体 forest 主题树桩圆圈（render_runtime.cachedAnchorCore('forest')
 *    的同一套画法：#8f562e 截面 / #452a17 描边 / #6f3f20 年轮 / 枝梗 + 两片 #67a84d 叶），
 *    画在 canvas 上，圆心就是真实的吊挂支点（旋转中心）。
 *
 * 3) 摆动 = 真钟摆：舌头 + 阿蜥 作为一个刚性装配体绕锚点圆心旋转；
 *    周期按单摆 T = 2π√(L/g) 由绳长算出（L 长摆得慢，L 短摆得快），
 *    角度用正弦 → 两端自然减速、过中点最快，和真实悬挂一致。
 *
 * 4) 舌头 = 游戏 drawTongueStraightTapered 同款算法（口腔内缩 2.4px、六边形锥形、
 *    #ff6fa9、舌根/舌尖圆点），粗细随阿蜥尺寸等比放大；画在人物上层（与游戏同序）。
 *
 * 5) 选定 = 翻滚跳入关卡中央 + 淡出，总时长 1000ms：
 *    0–120ms 蓄力压扁、舌头缩回；120–780ms 用游戏 36 帧团身表沿抛物线翻滚冲向屏幕中央；
 *    alpha 自 380ms 起渐隐，1000ms 归零 → 动画结束才切关卡（父页 dian3.js 回调）。
 *
 * 对外：window.__d3Hero = { setAngle, amplitude, enter, reset, layout, info }
 * 摆角约定与旧版一致：正角 = 摆向右边（右卡），负角 = 摆向左边（左卡）。
 * ============================================================ */
(function () {
  'use strict';

  // ---------- 1. 游戏本体素材（数值逐条照抄 game.js 的 manifest）----------
  var POSE = {
    src: 'res_core/sprites/axi_tongue_24_288_grid.png',
    fw: 288, fh: 288, cols: 6, count: 24,
    logical: 173.70,
    // mouth_manifest.mouthAnchors（288px 帧内坐标，24 帧：头朝上→顺时针）
    mouths: [
      [86.84, 44.31], [97.85, 45.80], [108.53, 49.31], [118.23, 55.47],
      [126.32, 64.05], [131.62, 74.85], [134.78, 86.84], [134.51, 99.63],
      [130.34, 111.95], [121.77, 121.77], [111.83, 130.10], [100.08, 136.22],
      [86.84, 138.08], [73.55, 136.48], [61.61, 130.57], [51.43, 122.27],
      [43.25, 112.02], [39.02, 99.67], [38.50, 86.86], [41.62, 74.73],
      [47.22, 63.96], [55.63, 55.63], [65.30, 49.52], [75.78, 45.54]
    ]
  };
  // 团身翻滚表（aux_manifest.curl）：36 帧 = 360°，用于「选定后翻滚跳入关卡中央」
  var CURL = {
    src: 'res_core/sprites/axi_curl_36_160_grid.png',
    fw: 160, fh: 160, cols: 6, count: 36, logical: 115.2
  };
  var TONGUE_FILL = '#ff6fa9';

  // ---------- 2. 状态 ----------
  var canvas = null, ctx = null, dpr = 1;
  var poseImg = new Image(), curlImg = new Image();
  var poseReady = false, curlReady = false;
  var mounted = false, rafId = 0;
  var lastBox = null;                       // 上帧脏矩形（只清这一块，弱 GPU 也稳）

  var angleDeg = 0;                         // 当前摆角（度，正 = 右）
  var mode = 'swing';                       // swing | enter | idle
  var enterState = null;

  // 场景几何（每次 layout() 重算）
  var G = {
    vw: 0, vh: 0,
    ax: 0, ay: 0,                           // 锚点圆心（真实支点）
    k: 1,                                   // 树桩绘制缩放（游戏 17px 半径 → 屏幕 R）
    R: 26,
    size: 240,                              // 阿蜥绘制尺寸（帧逻辑 173.7 → 屏幕 px）
    L: 200,                                 // 锚点 → 阿蜥体心（绳长）
    amp: 30                                 // 摆幅（度）
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function easeInOutSine(t) { return -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2; }

  // ---------- 3. 布局：锚点位置 / 阿蜥尺寸 / 绳长 / 摆幅 全部由 DOM 实测推导 ----------
  function layout() {
    if (!canvas) return;
    var vw = canvas.clientWidth || window.innerWidth || 1920;
    var vh = canvas.clientHeight || window.innerHeight || 1080;
    G.vw = vw; G.vh = vh;
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      lastBox = null;
    }

    var zone = document.getElementById('anchorZone');
    var cL = document.getElementById('cardL');
    var zr = zone ? zone.getBoundingClientRect() : null;
    var lr = cL ? cL.getBoundingClientRect() : null;

    var zoneTop = zr ? zr.top : vh * 0.22;
    var cardTop = lr ? lr.top : (zr ? zr.bottom + vh * 0.02 : vh * 0.52);
    var cardW = lr ? lr.width : vw * 0.24;

    // frame 0 的 alpha 包围盒 = (94,22)-(195,255)（288 帧格实测）：
    //   可见高只占帧格的 0.809、可见底边在体心下 0.385 个帧高 —— 尺寸/落点按「可见像素」算，
    //   否则按帧格正方形排会让阿蜥看起来偏小、悬在卡片上方够不到卡。
    var VIS_H = 233 / 288, VIS_BOT = (255 - 144) / 288;
    var FOOT_IN = 0.22;                               // 静止时脚压进卡片上缘的比例（帧高）
    if (vh < 460) FOOT_IN = 0.32;                     // 矮屏把阿蜥放低一点，给舌头腾出可见长度
    var sizeA = Math.min(cardW * 0.48 / VIS_H, vh * 0.42);  // 可见高度 ≈ 0.48 张卡宽

    // 树桩半径跟阿蜥走（游戏里锚点约体长的 0.17），不跟屏高走 —— 否则竖屏上锚点会比阿蜥还大。
    // 锚点圆心还要让出上方两片叶子的位置（艺术画布顶到中心上方 1.6R），不然会压到副标题。
    G.R = clamp(sizeA * 0.17, 13, 44);
    G.k = G.R / 17;                                   // 游戏树桩核心半径 17
    G.ax = vw * 0.5;
    G.ay = zoneTop + G.R * 1.6;

    var H = Math.max(24, cardTop - G.ay);             // 锚点 → 卡片上缘的净空
    var size = sizeA, L = H + (FOOT_IN - VIS_BOT) * size;
    // 矮屏（844×390）净空不够时缩小阿蜥，保证舌头至少露出 0.6 个体高
    if (L < size * 0.60) { size = H / (0.60 + VIS_BOT - FOOT_IN); L = size * 0.60; }
    size = clamp(size, 56, 400);
    L = clamp(L, size * 0.55, H + 0.40 * size);
    G.size = size; G.L = L;
    G.R = clamp(Math.min(G.R, size * 0.20), 13, 44);  // 缩过阿蜥后锚点跟着再收一点
    G.k = G.R / 17;

    // 摆幅：让阿蜥体心摆到极限时横向位移 ≈ 0.58 个体高（正好压到一侧卡片的上角）
    G.amp = clamp(Math.asin(clamp(0.58 * size / L, 0, 0.60)) * 180 / Math.PI, 20, 36);
    lastBox = null;
  }

  // ---------- 4. 绘制：游戏 forest 树桩锚点（同 render_runtime.cachedAnchorCore）----------
  function drawAnchor(alpha) {
    var k = G.k;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(G.ax, G.ay);
    ctx.scale(k, k);
    ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fillStyle = '#8f562e'; ctx.fill();
    ctx.strokeStyle = '#452a17'; ctx.lineWidth = 3 / 1; ctx.stroke();
    ctx.strokeStyle = '#6f3f20'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, -8); ctx.lineTo(24, -18); ctx.stroke();
    ctx.fillStyle = '#67a84d';
    ctx.beginPath(); ctx.ellipse(28, -18, 7, 4, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(22, -23, 7, 4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // ---------- 5. 绘制：360° 姿态表（与 render_runtime.drawSpriteFrame 同算法）----------
  function drawPose(cx, cy, size, rot) {
    if (!poseReady) return;
    var c = 0, r = 0;                        // frame 0 = 头朝上的挂姿
    var half = size * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    // 投影在 canvas 内画（只影响脏矩形），不用 CSS filter —— 整屏 filter 每帧重算会掉帧
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = Math.max(6, size * 0.05);
    ctx.shadowOffsetY = Math.max(2, size * 0.02);
    ctx.drawImage(poseImg, c * POSE.fw, r * POSE.fh, POSE.fw, POSE.fh, -half, -half, size, size);
    ctx.restore();
  }

  // 帧内嘴部 → 相对体心的像素偏移（含 rotate 与 scale，同 getDemoMouthPosition 口径）
  // ⚠️ mouthAnchors 是【逻辑坐标】173.70 空间里的值（中线 = 173.70/2 = 86.85），
  //    不是 288 帧格空间 —— 这一点踩过坑：按 288 算会把舌根甩到脸外面 20 多像素。
  function mouthOffset(size, rot) {
    var k = size / POSE.logical;
    var raw = POSE.mouths[0];
    var dx = (raw[0] - POSE.logical * 0.5) * k;
    var dy = (raw[1] - POSE.logical * 0.5) * k;
    var c = Math.cos(rot), s = Math.sin(rot);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  // ---------- 6. 绘制：游戏同款锥形舌头（render_runtime.drawTongueStraightTapered）----------
  function drawTongue(start, end, size) {
    var k = Math.max(1.2, size / 155);         // 舌头粗细随阿蜥尺寸等比放大（≈游戏 3.2/128 口径）
    var dx = end.x - start.x, dy = end.y - start.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var inset = 2.4 * k;                      // 舌根往口腔内缩
    var sx = start.x - dx / len * inset, sy = start.y - dy / len * inset;
    dx = end.x - sx; dy = end.y - sy;
    len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var oS = 3.2 * k, oM = 2.0 * k, oE = 3.0 * k;
    var pts = [
      [sx + nx * oS, sy + ny * oS],
      [sx + dx * 0.5 + nx * oM, sy + dy * 0.5 + ny * oM],
      [end.x + nx * oE, end.y + ny * oE],
      [end.x - nx * oE, end.y - ny * oE],
      [sx + dx * 0.5 - nx * oM, sy + dy * 0.5 - ny * oM],
      [sx - nx * oS, sy - ny * oS]
    ];
    ctx.save();
    ctx.fillStyle = TONGUE_FILL;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(sx, sy, 2.2 * k, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(end.x, end.y, 2.6 * k, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // ---------- 7. 摆动姿态：整只阿蜥（舌头 + 身体）绕锚点旋转 ----------
  function bodyPoint(angleRad) {              // 体心屏幕坐标
    return { x: G.ax + Math.sin(angleRad) * G.L, y: G.ay + Math.cos(angleRad) * G.L };
  }

  function drawSwing(alpha) {
    var a = angleDeg * Math.PI / 180;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(G.ax, G.ay);
    ctx.rotate(-a);                            // canvas 正角 = 屏幕顺时针 = 身体往左，故取负
    // 人物在本地坐标 (0, L)，frame 0 天然头朝上 → 与游戏挂锚点姿态完全一致
    drawPose(0, G.L, G.size, 0);
    var m = mouthOffset(G.size, 0);
    drawTongue({ x: m.x, y: G.L + m.y }, { x: 0, y: 0 }, G.size);
    ctx.restore();
    drawAnchor(alpha);                          // 树桩画在舌头之上 → 舌头像是挂在桩子后面
  }

  // ---------- 8. 选定动画：翻滚跳入「所选卡片的正中央」并缩小到 1/2 淡出（总 1000ms）----------
  // [v24 2026-11-30 用户] 落点不再是画面正中，而是被选中那张卡片的几何中心：
  //   选左卡 → 跳进左卡正中；选右卡 → 跳进右卡正中。卡片位置由 DOM 现算，任何屏都不用调。
  function cardCenter(side) {
    var el = document.getElementById(side === 'L' ? 'cardL' : 'cardR');
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (!r || r.width < 2 || r.height < 2) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function enter(side, done) {
    var a = angleDeg * Math.PI / 180;
    var from = bodyPoint(a);
    var cc = cardCenter(side);
    var to = cc || { x: G.vw * 0.5, y: G.vh * 0.5 };   // 兜底：卡片量不到才退回画面正中
    enterState = {
      t0: (window.performance && performance.now) ? performance.now() : Date.now(),
      from: from, to: to,
      side: (cc ? side : 'C'),
      angle0: a,                              // 起飞瞬间的摆角（蓄力段沿用挂姿）
      dir: (side === 'L' ? -1 : 1),
      size0: G.size,
      sizeEnd: G.size * 0.5,                  // 落地尺寸 = 起飞的一半
      done: done || null, fired: false
    };
    mode = 'enter';
    // 兜底：动画 1.3s 后无论怎样都交回父页，绝不把流程卡死
    setTimeout(function () { finishEnter(); }, 1300);
  }

  function finishEnter() {
    if (!enterState || enterState.fired) return;
    enterState.fired = true;
    var cb = enterState.done;
    mode = 'idle';
    enterState = null;
    lastBox = null;
    try { ctx.clearRect(0, 0, G.vw, G.vh); } catch (e) {}
    if (cb) { try { cb(); } catch (e) {} }
  }

  function drawEnter(now) {
    var st = enterState;
    var t = clamp((now - st.t0) / 1000, 0, 1);
    if (t >= 1) { finishEnter(); return; }

    // 锚点：跳跃起飞后 0.5s 内淡出（场景交给关卡）
    drawAnchor(1 - clamp((t - 0.10) / 0.45, 0, 1));

    // ① 蓄力（0–90ms）：还是原来那只挂着的阿蜥，身体往下一压、舌头瞬间缩回嘴里
    if (t < 0.09) {
      var w = t / 0.09;
      ctx.save();
      ctx.globalAlpha = clamp(w * 3, 0, 1);      // 首帧从上一帧平滑接手
      ctx.translate(G.ax, G.ay);
      ctx.rotate(-st.angle0);
      var sq = 1 - 0.10 * w;                     // 纵向压缩 = 起跳蓄力
      ctx.translate(0, G.L);
      ctx.scale(1 + 0.06 * w, sq);
      drawPose(0, 0, G.size, 0);
      ctx.restore();
      // 舌头缩回：长度从 (嘴→锚点) 收到 0
      var m = mouthOffset(G.size, 0);
      ctx.save();
      ctx.translate(G.ax, G.ay);
      ctx.rotate(-st.angle0);
      drawTongue({ x: m.x, y: G.L + m.y },
                 { x: 0, y: (G.L + m.y) * (1 - w) }, G.size);
      ctx.restore();
      return;
    }

    // ② 翻滚飞行（90–700ms）：抛物线冲向所选卡片正中，36 帧团身表转 2 圈
    var fly = clamp((t - 0.09) / 0.61, 0, 1);
    var e = easeInOutSine(fly);
    var arc = G.vh * 0.12;
    var x = st.from.x + (st.to.x - st.from.x) * e;
    var y = st.from.y + (st.to.y - st.from.y) * e - Math.sin(fly * Math.PI) * arc;

    var spin = easeOutCubic(fly) * 2 * Math.PI * 2;               // 两整圈翻滚
    var cf = (Math.round(spin / (Math.PI * 2) * CURL.count) % CURL.count + CURL.count) % CURL.count;
    // [v24] 整体由原尺寸缩到 1/2（起点球径 = 0.62×原尺寸，落地 = 0.31×原尺寸）
    var shrink = 1 - 0.5 * easeOutCubic(clamp(fly * 1.08, 0, 1));
    var ball = st.size0 * 0.62 * shrink;
    var ball0 = st.size0 * 0.62;                                  // 残影用（略大于本体）

    // ③ 淡出：550ms 起渐隐，1000ms 归零（跳进中央后溶进关卡里）
    var alpha = 1 - Math.pow(clamp((t - 0.55) / 0.45, 0, 1), 1.6);

    if (alpha > 0.01) {
      // 两道残影（游戏同款运动残影观感），成本极低
      for (var gi = 2; gi >= 1; gi--) {
        var gq = clamp(fly - gi * 0.055, 0, 1);
        var ge = easeInOutSine(gq);
        var gx = st.from.x + (st.to.x - st.from.x) * ge;
        var gy = st.from.y + (st.to.y - st.from.y) * ge - Math.sin(gq * Math.PI) * arc;
        var gcf = (cf - gi * 3 + CURL.count * 2) % CURL.count;
        ctx.save();
        ctx.globalAlpha = alpha * (gi === 1 ? 0.20 : 0.10);
        drawCurl(gcf, gx, gy, ball * (gi === 1 ? 0.93 : 0.86), 1);
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      drawCurl(cf, x, y, ball, 1);
      ctx.restore();
    }

    // 冲进卡片正中时的一圈粉色冲击波（跟着淡出，不抢主体）
    if (fly > 0.75) {
      var ringT = clamp((fly - 0.75) / 0.25, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha * (1 - ringT) * 0.6;
      ctx.strokeStyle = TONGUE_FILL;
      ctx.lineWidth = Math.max(2, ball0 * 0.035);
      ctx.beginPath();
      ctx.arc(st.to.x, st.to.y, ball0 * (0.30 + ringT * 0.75), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawCurl(frame, cx, cy, size, faceDir) {
    if (!curlReady) {
      // 翻滚表还没解码完：先用姿态表顶一下，绝不空帧
      drawPose(cx, cy, size * 1.55, 0);
      return;
    }
    var c = frame % CURL.cols, r = Math.floor(frame / CURL.cols);
    var mirror = Number(faceDir) < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(mirror, 1);
    ctx.drawImage(curlImg, c * CURL.fw, r * CURL.fh, CURL.fw, CURL.fh, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  // ---------- 9. 主循环（脏矩形清理，只重绘阿蜥活动范围）----------
  function heroBox() {
    var pad = G.size * 0.85 + G.R * 2.4;
    var a = angleDeg * Math.PI / 180;
    var p = bodyPoint(a);
    var x0 = Math.min(p.x, G.ax) - pad, x1 = Math.max(p.x, G.ax) + pad;
    var y0 = Math.min(p.y, G.ay) - pad, y1 = Math.max(p.y, G.ay) + pad;
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  }

  function clearBox(b) {
    if (!b) return;
    var x0 = Math.max(0, b.x0), y0 = Math.max(0, b.y0);
    var x1 = Math.min(G.vw, b.x1), y1 = Math.min(G.vh, b.y1);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    if (!mounted || !ctx || !G.vw) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (mode === 'idle') { return; }
    if (mode === 'enter' && enterState) {
      var bb = { x0: 0, y0: 0, x1: G.vw, y1: G.vh };
      clearBox(lastBox ? {
        x0: Math.min(lastBox.x0, bb.x0), y0: Math.min(lastBox.y0, bb.y0),
        x1: Math.max(lastBox.x1, bb.x1), y1: Math.max(lastBox.y1, bb.y1)
      } : bb);
      drawEnter(now);
      lastBox = bb;
      return;
    }

    var box = heroBox();
    if (!lastBox) clearBox(box);
    else clearBox({
      x0: Math.min(lastBox.x0, box.x0), y0: Math.min(lastBox.y0, box.y0),
      x1: Math.max(lastBox.x1, box.x1), y1: Math.max(lastBox.y1, box.y1)
    });
    drawSwing(1);
    lastBox = box;
  }

  // ---------- 10. 对外接口 ----------
  function mount() {
    if (mounted) return;
    canvas = document.getElementById('heroLayer');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    if (!ctx) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    mounted = true;
    poseImg.onload = function () { poseReady = true; lastBox = null; };
    poseImg.onerror = function () { poseReady = false; };
    poseImg.src = POSE.src;
    curlImg.onload = function () { curlReady = true; };
    curlImg.onerror = function () { curlReady = false; };
    curlImg.src = CURL.src;
    layout();
    window.addEventListener('resize', layout, { passive: true });
    window.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
    if (document.fonts && document.fonts.ready) {
      try { document.fonts.ready.then(function () { setTimeout(layout, 30); }); } catch (e) {}
    }
    rafId = requestAnimationFrame(frame);
  }

  window.__d3Hero = {
    mount: mount,
    layout: function () { layout(); return { size: G.size, L: G.L, amp: G.amp, ax: G.ax, ay: G.ay }; },
    setAngle: function (deg) { if (mode === 'swing') angleDeg = Number(deg) || 0; },
    amplitude: function () { return G.amp; },
    enter: enter,
    reset: function () {
      mode = 'swing';
      enterState = null;
      angleDeg = 0;
      lastBox = null;
    },
    info: function () {
      var a = angleDeg * Math.PI / 180, p = bodyPoint(a);
      // 舌头起点（嘴里）的屏幕坐标：体心 + 旋转后的嘴部偏移
      var mo = mouthOffset(G.size, 0);
      var ca = Math.cos(-a), sa = Math.sin(-a);
      var mouth = {
        x: Math.round(p.x + mo.x * ca - mo.y * sa),
        y: Math.round(p.y + mo.x * sa + mo.y * ca)
      };
      var lr = document.getElementById('cardL');
      var rr = document.getElementById('cardR');
      var rl = lr ? lr.getBoundingClientRect() : null;
      var rrr = rr ? rr.getBoundingClientRect() : null;
      var half = G.size * 0.5;
      function overlap(r) {
        if (!r) return 0;
        var ox = Math.min(p.x + half, r.right) - Math.max(p.x - half, r.left);
        var oy = Math.min(p.y + half, r.bottom) - Math.max(p.y - half, r.top);
        return Math.max(0, Math.round(Math.min(ox, oy)));
      }
      return {
        sprite: POSE.src, curl: CURL.src,
        poseReady: poseReady, curlReady: curlReady,
        mode: mode, angle: Math.round(angleDeg * 100) / 100,
        size: Math.round(G.size), rope: Math.round(G.L), amp: Math.round(G.amp * 10) / 10,
        anchor: { x: Math.round(G.ax), y: Math.round(G.ay), r: Math.round(G.R) },
        body: { x: Math.round(p.x), y: Math.round(p.y) },
        mouth: mouth,
        drawOrder: 'pose>tongue>anchor',   // 与游戏一致：人物 → 舌头（压在人物上）→ 锚点（压舌头末端）
        overlapL: overlap(rl), overlapR: overlap(rrr),
        // [v24] 选定动画的落点信息（自检用）：应等于所选卡片中心，sizeEnd = size0/2
        enter: enterState ? {
          side: enterState.side,
          target: { x: Math.round(enterState.to.x), y: Math.round(enterState.to.y) },
          size0: Math.round(enterState.size0 * 10) / 10,
          sizeEnd: Math.round(enterState.sizeEnd * 10) / 10,
          t: Math.round(clamp(((window.performance && performance.now ? performance.now() : Date.now()) - enterState.t0) / 1000, 0, 1) * 100) / 100
        } : null,
        canvas: { w: canvas ? canvas.width : 0, h: canvas ? canvas.height : 0, dpr: dpr }
      };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();

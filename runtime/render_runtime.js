'use strict';
var portalEffect = require('./portal_effect');
var realSnake = require('./real_snake_runtime');
var portalEffectConfig = portalEffect && portalEffect.config ? portalEffect.config : {};
var foodIconCache = new Map();
var avatarImageCache = new Map();
// [v200] 节气放大卡左下角毛笔字：复用已有白字透明贴图，染成原来的深棕色后缓存，避免真机 wx.loadFont 回退。
var jieqiBrushTintCache = { source: null, canvas: null };
var stageGradientCache = Object.create(null);
var staticArtCache = Object.create(null);
// [v5.9.24] 菜单绘制异常只提示一次，避免每帧刷屏、也避免重复触发开发者工具的错误上报链路。
var menuDrawErrorShown = false;

var UI_FONT = '"Source Han Sans SC", "Noto Sans CJK SC", "\u601d\u6e90\u9ed1\u4f53", "PingFang SC", "Microsoft YaHei", sans-serif';
// [v110] 图鉴标题字体自检只做一次（量宽度判断自定义字体是否真的套上）
var jieqiTitleFontProbeDone = false;
var UI_NUM = '"Source Han Sans SC", "Noto Sans CJK SC", "Courier New", "Menlo", monospace';

var UI_BUTTON_FRAMES = {
  // 当前 UI 图为 570×570，以下切片由原 384×384 坐标等比例换算。
  restart:  { x: 64,  y: 59,  w: 220, h: 135 },
  pause:    { x: 286, y: 59,  w: 220, h: 135 },
  play:     { x: 177, y: 218, w: 220, h: 125 },
  previous: { x: 64,  y: 361, w: 220, h: 131 },
  next:     { x: 286, y: 361, w: 220, h: 131 }
};

function createRuntimeImage() {
  if (typeof wx !== 'undefined' && wx.createImage) return wx.createImage();
  if (typeof Image !== 'undefined') return new Image();
  return null;
}

function getAvatarAsset(url) {
  url = String(url || '');
  if (!url) return null;
  if (avatarImageCache.has(url)) return avatarImageCache.get(url);
  var image = createRuntimeImage();
  if (!image) return null;
  var asset = { image: image, ready: false, failed: false };
  image.onload = function() { asset.ready = true; };
  image.onerror = function() { asset.failed = true; };
  image.src = url;
  avatarImageCache.set(url, asset);
  return asset;
}

function createOffscreenCanvas() {
  if (typeof wx !== 'undefined' && wx.createCanvas) return wx.createCanvas();
  if (typeof document !== 'undefined' && document.createElement) {
    var c = document.createElement('canvas');
    return c;
  }
  return { width: 40, height: 40, getContext: function() { return {}; } };
}

// [v297 云测优化] measureText 每帧缓存：长卷 60fps 下同一 (font,text) 组合每帧重复量宽
//   （标题三处 + 网格卡名/英文 + 跑马灯段落），真机上 measureText 走排版引擎不便宜。
//   key 带完整 font CSS 串——字体异步加载成败会改变 font 串，自动失效重测，无污染风险。
var _measureTextCache = Object.create(null);
function measureTextW(c, text, font) {
  var key = font + '\u0001' + text;
  var w = _measureTextCache[key];
  if (w === undefined) {
    var prevFont = c.font;
    c.font = font;
    w = c.measureText(text).width;
    _measureTextCache[key] = w;
    if (prevFont !== font) c.font = prevFont;   // 恢复调用方字体状态（多数调用点随后本就会重设，双保险）
  }
  return w;
}

// [v297 云测优化] 圆角白卡底离屏烘焙：shadowBlur 是真机 canvas 最贵操作之一，
//   长卷每帧 ~90 张卡片逐张「save+shadowBlur+fill+restore」＝每帧 90 次高斯模糊运算。
//   按 (w,h,r) 只烘焙一次（含落影），之后每帧一次 drawImage；烘焙失败时回退旧画法。
var _cardBaseCache = Object.create(null);
function drawBakedCardBase(c, x, y, w, h, r) {
  var pad = 12;   // 容纳 shadowBlur 6 + offsetY 3 的外扩余量
  var key = w + 'x' + h + '@' + r;
  var cv = _cardBaseCache[key];
  if (!cv) {
    var cand = createOffscreenCanvas();
    cand.width = w + pad * 2; cand.height = h + pad * 2;
    var cc = cand.getContext ? cand.getContext('2d') : null;
    if (cc) {
      cc.save();
      cc.shadowColor = 'rgba(0,0,0,.55)'; cc.shadowBlur = 6; cc.shadowOffsetY = 3;
      cc.fillStyle = '#ffffff';
      roundRect(cc, pad, pad, w, h, r);
      cc.fill();
      cc.restore();
      _cardBaseCache[key] = cand;
      cv = cand;
    }
  }
  if (!cv) return false;
  c.drawImage(cv, x - pad, y - pad);
  return true;
}

// [v202] 放大卡毛笔字用「离线已染色+净化」的静态贴图，不再运行时 wx.createCanvas 合成：
//   v200 的运行时整张 source-in 染色，在真机上整图重绘时相邻格（秋分→冬至）的淡像素会混进裁剪区，
//   用户截图出现「秋分下面还有一行淡灰字」。静态图在构建时逐格裁净、alpha<48 归零，从根上没有脏点。
//   返回 true 表示已用贴图画出；false 时调用方退回打字，保证任何环境都不丢字。
function drawJieqiPhotoBrushName(ctx, sheet, termNo, glyphLeft, centerY, glyphHeight) {
  if (!sheet || !sheet.ready || !sheet.image) return false;
  var src = sheet.image;
  var idx = Math.max(0, Math.min(23, Math.round(Number(termNo) || 1) - 1));
  var col = idx % 6, row = Math.floor(idx / 6);
  var cellW = 120, cellH = 60;
  // 源矩形向内收 2px，确保边缘采样绝不碰到相邻格（构建时每格字形离边≥9px，收 2px 仍完整）。
  var sx = col * cellW + 2, sy = row * cellH + 2, sw = cellW - 4, sh = cellH - 4;
  var scale = Math.max(0.2, Number(glyphHeight) || 33) / 36; // 原字形 bbox 高约 36px（见贴图 y=10..46）
  var w = cellW * scale, h = cellH * scale;
  // 源矩形内收 2px 后，目标同样内收 2*scale，保持字形绝对位置不变。
  var dx = glyphLeft - 31 * scale - 2 * scale;
  var dy = centerY - 28 * scale - 2 * scale;
  // 清掉上一行白色相框残留的阴影，避免给贴图叠一层淡灰影子（被误认为别的节气字）。
  var shadowSaved = null;
  try {
    shadowSaved = ctx.shadowColor;
    ctx.shadowColor = 'transparent';
    if (ctx.shadowBlur) ctx.shadowBlur = 0;
    if (ctx.shadowOffsetY) ctx.shadowOffsetY = 0;
    if (ctx.shadowOffsetX) ctx.shadowOffsetX = 0;
  } catch (eShadowBrush) {}
  var okDraw = false;
  try {
    ctx.drawImage(src, sx, sy, sw, sh, dx, dy, w, h);
    okDraw = true;
  } catch (eDrawBrushName) { okDraw = false; }
  try {
    if (shadowSaved !== null) ctx.shadowColor = shadowSaved;
  } catch (eShadowRestore) {}
  if (!okDraw) return false;
  try {
    if (typeof GameGlobal !== 'undefined') {
      GameGlobal.__jieqiPhotoBrushProbe = { source: 'res_ui/ui/jieqi_card_names_brown.png', term: idx + 1, tint: '#2a2218', cell: [col, row], srcRect: [sx, sy, sw, sh], purified: true };
    }
  } catch (eBrushProbe) {}
  return true;
}


// 穿越动效已迁移到根目录 portal_effect.js；Shader 源码与参数分别独立维护。

function getFoodIcon(kind, foodArtAssets) {
  if (foodIconCache.has(kind)) return foodIconCache.get(kind);
  // 食物道具整体放大：程序化美术按 40 网格绘制。
  // 2026-12-07：1.6→3.2（画布 64→128），提高图标源分辨率，放大绘制（广州 1.32 倍）也不糊；
  // 其他关 drawImage 目标尺寸仍为 64，从更高分辨率缩下来反而更清晰，显示尺寸不变。
  var FOOD_SCALE = 3.2;
  var ART_FULL_SCALE_KINDS = { dingsheng_gao: 1, longjing_xiaren: 1, sushi_lvdoutang: 1, xihu_cuyu: 1 };
  var c = createOffscreenCanvas();
  c.width = Math.round(40 * FOOD_SCALE); c.height = Math.round(40 * FOOD_SCALE);
  var g = c.getContext('2d');
  g.imageSmoothingEnabled = true;
  var art = foodArtAssets ? foodArtAssets[kind] : null;
  if (art && art.ready) {
    if (ART_FULL_SCALE_KINDS[kind]) {
      g.drawImage(art.image, 0, 0, c.width, c.height);
    } else {
      g.drawImage(art.image, 4 * FOOD_SCALE, 4 * FOOD_SCALE, 32 * FOOD_SCALE, 32 * FOOD_SCALE);
    }
    foodIconCache.set(kind, c);
    return c;
  }

  function rect(x, y, w, h, fill, stroke) {
    stroke = stroke || '#1f2433';
    g.fillStyle = stroke; g.fillRect(x, y, w, h);
    g.fillStyle = fill; g.fillRect(x + 2, y + 2, w - 4, h - 4);
  }
  function circle(cx, cy, r, fill, stroke) {
    stroke = stroke || '#1f2433';
    g.fillStyle = stroke; g.beginPath(); g.arc(cx, cy, r + 1, 0, Math.PI * 2); g.fill();
    g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  }

  g.save();
  g.scale(FOOD_SCALE, FOOD_SCALE);
  switch (kind) {
    case 'bubble_tea':
      rect(12, 10, 16, 18, '#f1d7b5');
      g.fillStyle = '#73d6ff'; g.fillRect(18, 4, 4, 8);
      g.fillStyle = '#392f2f'; g.fillRect(15, 21, 3, 3); g.fillRect(21, 23, 3, 3);
      break;
    case 'oyster_omelet':
      rect(8, 17, 24, 10, '#fff4b4', '#98783f');
      g.fillStyle = '#7fb666'; g.fillRect(14, 12, 12, 5);
      g.fillStyle = '#ff9191'; g.fillRect(18, 18, 5, 4);
      break;
    case 'lurou_fan':
      rect(8, 17, 24, 10, '#e8e8e8', '#6b645d');
      g.fillStyle = '#8a5a35'; g.fillRect(10, 12, 20, 6);
      g.fillStyle = '#69ab4d'; g.fillRect(24, 10, 5, 3);
      break;
    case 'gua_bao':
      rect(8, 17, 24, 9, '#f5e6c9', '#6f4a28');
      g.fillStyle = '#f6f4e5'; g.fillRect(11, 18, 18, 4);
      g.fillStyle = '#76b45f'; g.fillRect(14, 13, 12, 4);
      break;
    case 'pineapple_cake':
      rect(11, 12, 18, 14, '#f0ca67', '#886228');
      g.fillStyle = '#88b757'; g.fillRect(16, 8, 8, 4);
      break;
    case 'scallion_pancake':
      circle(20, 20, 10, '#dfba78', '#7d5d2b');
      g.fillStyle = '#7ab45d'; g.fillRect(16, 13, 3, 3); g.fillRect(22, 17, 3, 3);
      break;
    case 'taipei_pig_blood_cake':
      g.fillStyle = '#1f2433'; g.fillRect(10, 11, 19, 17);
      g.fillStyle = '#52252a'; g.fillRect(12, 13, 15, 13);
      g.fillStyle = '#d8a04f'; g.fillRect(14, 14, 3, 3); g.fillRect(20, 16, 3, 3); g.fillRect(16, 21, 3, 3);
      g.fillStyle = '#61ad52'; g.fillRect(16, 8, 4, 5); g.fillRect(20, 9, 4, 4);
      g.fillStyle = '#b87b39'; g.fillRect(5, 27, 10, 3);
      break;
    case 'golden_sweet_potato':
      g.save();
      g.translate(20, 20); g.rotate(-0.42);
      g.fillStyle = '#8a5a1f';
      g.beginPath(); g.ellipse(0, 1, 13, 9, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd85f';
      g.beginPath(); g.ellipse(0, 0, 11, 7, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff1a0';
      g.beginPath(); g.ellipse(-3, -2, 4, 2.2, -0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#70b84f';
      g.beginPath(); g.moveTo(8, -4); g.lineTo(15, -9); g.lineTo(13, -1); g.closePath(); g.fill();
      g.restore();
      break;
    default:
      circle(20, 20, 9, '#ffffff');
  }
  g.restore();
  if (!art || !art.src || art.failed) foodIconCache.set(kind, c);
  return c;
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function createRenderer(ctx, canvas) {
  'use strict';
  var cfg = null;
  var VIEW_W = 540, VIEW_H = 960;
  var dpr = 1, fitScale = 1, offX = 0, offY = 0;
  var cameraY = 0;
  var hotspots = {};
  var artScale = 1;
  var performanceTier = 'high';
  var frameNowSec = 0;
  var canvasFrameInitialized = false;
  var lastFrameScene = '';
  var lastCanvasWidth = 0;
  var lastCanvasHeight = 0;
  function refreshArtScale() {
    var next = Math.max(0.75, Number(dpr * fitScale) || 1);
    if (Math.abs(next - artScale) > 0.01) { artScale = next; staticArtCache = Object.create(null); }
  }
  function createScaledArtCanvas(logicalW, logicalH) {
    var c = createOffscreenCanvas();
    c.width = Math.max(1, Math.ceil(logicalW * artScale));
    c.height = Math.max(1, Math.ceil(logicalH * artScale));
    var g = c.getContext('2d');
    if (g.setTransform) g.setTransform(artScale, 0, 0, artScale, 0, 0);
    g.imageSmoothingEnabled = true;
    return { canvas: c, ctx: g, w: logicalW, h: logicalH };
  }
  function cachedBumperArt(bumper) {
    var r = Math.max(1, Math.round(Number(bumper.r) || 1));
    var hazard = !!bumper.hazard;
    var pad = hazard ? 13 : 4;
    var key = 'bumper:' + artScale.toFixed(2) + ':' + r + ':' + (hazard ? 1 : 0);
    if (staticArtCache[key]) return staticArtCache[key];
    var size = (r + pad) * 2;
    var art = createScaledArtCanvas(size, size);
    var g = art.ctx, cx = r + pad, cy = r + pad;
    g.save(); g.translate(cx, cy);
    if (hazard) {
      g.fillStyle = '#7b4a61'; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#27141e'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#ff7f96';
      for (var j = 0; j < 10; j++) {
        var a = j / 10 * Math.PI * 2;
        g.beginPath();
        g.moveTo(Math.cos(a - 0.12) * (r - 2), Math.sin(a - 0.12) * (r - 2));
        g.lineTo(Math.cos(a) * (r + 10), Math.sin(a) * (r + 10));
        g.lineTo(Math.cos(a + 0.12) * (r - 2), Math.sin(a + 0.12) * (r - 2));
        g.closePath(); g.fill();
      }
      g.fillStyle = '#ffdbe5'; g.beginPath(); g.arc(0, 0, r * 0.36, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = '#fff0a0'; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff7f91'; g.beginPath(); g.arc(0, 0, r * 0.46, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#5c401b'; g.lineWidth = 3; g.stroke();
    }
    g.restore();
    art.pad = pad;
    staticArtCache[key] = art;
    return art;
  }
  function cachedAnchorCore(theme) {
    var forest = theme === 'forest';
    var key = 'anchor:' + artScale.toFixed(2) + ':' + (forest ? 'forest' : 'metal');
    if (staticArtCache[key]) return staticArtCache[key];
    var size = forest ? 70 : 42, center = forest ? 28 : 21;
    var art = createScaledArtCanvas(size, size), g = art.ctx;
    if (forest) {
      g.save(); g.translate(center, center);
      g.fillStyle = '#8f562e'; g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#452a17'; g.lineWidth = 3; g.stroke();
      g.strokeStyle = '#6f3f20'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(12, -8); g.lineTo(24, -18); g.stroke();
      g.fillStyle = '#67a84d'; g.beginPath(); g.ellipse(28, -18, 7, 4, 0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(22, -23, 7, 4, -0.5, 0, Math.PI * 2); g.fill(); g.restore();
    } else {
      g.fillStyle = '#d2d7df'; g.beginPath(); g.arc(center, center, 13, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#66717c'; g.beginPath(); g.arc(center, center, 6, 0, Math.PI * 2); g.fill();
    }
    art.cx = center; art.cy = center;
    staticArtCache[key] = art;
    return art;
  }
  function cachedGoldenGlow() {
    var key = 'goldenGlow:' + artScale.toFixed(2);
    if (staticArtCache[key]) return staticArtCache[key];
    var art = createScaledArtCanvas(68, 68), g = art.ctx;
    var glow = g.createRadialGradient(34, 34, 4, 34, 34, 34);
    glow.addColorStop(0, 'rgba(255,243,133,.92)');
    glow.addColorStop(1, 'rgba(255,216,95,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(34, 34, 34, 0, Math.PI * 2); g.fill();
    staticArtCache[key] = art;
    return art;
  }

  function cachedTopBarArt(height) {
    height = Math.max(1, Math.round(Number(height) || 98));
    var key = 'topbar:' + artScale.toFixed(2) + ':' + height;
    if (staticArtCache[key]) return staticArtCache[key];
    var art = createScaledArtCanvas(VIEW_W, height), g = art.ctx;
    var barGrad = g.createLinearGradient(0, 0, VIEW_W, height);
    barGrad.addColorStop(0, 'rgba(18,31,34,.98)');
    barGrad.addColorStop(0.58, 'rgba(13,24,27,.98)');
    barGrad.addColorStop(1, 'rgba(8,15,18,.99)');
    g.fillStyle = barGrad;
    g.fillRect(0, 0, VIEW_W, height);
    var bottomFade = g.createLinearGradient(0, height - 7, 0, height);
    bottomFade.addColorStop(0, 'rgba(0,0,0,0)');
    bottomFade.addColorStop(1, 'rgba(0,0,0,.42)');
    g.fillStyle = bottomFade;
    g.fillRect(0, height - 7, VIEW_W, 7);
    g.fillStyle = 'rgba(255,255,255,.045)';
    g.fillRect(0, 0, VIEW_W, 1);
    staticArtCache[key] = art;
    return art;
  }

  function cachedScoreLabelArt(width, height) {
    width = Math.max(1, Math.round(Number(width) || 98));
    height = Math.max(1, Math.round(Number(height) || 25));
    var key = 'scoreLabel:' + artScale.toFixed(2) + ':' + width + ':' + height;
    if (staticArtCache[key]) return staticArtCache[key];
    var pad = 5;
    var art = createScaledArtCanvas(width + pad * 2, height + pad * 2), g = art.ctx;
    g.save();
    g.translate(pad, pad);
    if (!lowEffects()) {
      g.shadowColor = 'rgba(0,0,0,.34)';
      g.shadowBlur = 4;
      g.shadowOffsetY = 1;
    }
    roundRect(g, 0, 0, width, height, 6);
    var labelGrad = g.createLinearGradient(0, 0, 0, height);
    labelGrad.addColorStop(0, '#ff5f96');
    labelGrad.addColorStop(1, '#df2d6d');
    g.fillStyle = labelGrad;
    g.fill();
    g.restore();
    art.pad = pad;
    staticArtCache[key] = art;
    return art;
  }

  function cachedWallArt(wall) {
    var w = Math.max(1, Math.round(Number(wall.w) || 1));
    var h = Math.max(1, Math.round(Number(wall.h) || 1));
    var theme = String((cfg.runtimeLevel && cfg.runtimeLevel.theme) || 'forest');
    var spring = !!wall.spring;
    var material = String(wall.material || '');
    var power = !!wall.powerSpring;
    var oneShot = !!wall.oneShot;
    var axis = String(wall.axis || 'horizontal');
    var pad = power && !lowEffects() ? 12 : 3;
    var key = 'wall:' + artScale.toFixed(2) + ':' + performanceTier + ':' + theme + ':' + w + ':' + h + ':' +
      (spring ? 1 : 0) + ':' + material + ':' + (power ? 1 : 0) + ':' + (oneShot ? 1 : 0) + ':' + axis;
    if (staticArtCache[key]) return staticArtCache[key];
    var art = createScaledArtCanvas(w + pad * 2, h + pad * 2), g = art.ctx;
    g.save();
    g.translate(pad, pad);

    if (spring) {
      if (power && !lowEffects()) {
        g.shadowColor = '#ff70df';
        g.shadowBlur = balancedEffects() ? 8 : 14;
      }
      if (power) g.fillStyle = '#ff8be4';
      else if (oneShot) g.fillStyle = '#bba4ff';
      else g.fillStyle = axis === 'vertical' ? '#8be0ff' : '#ffe28a';
      roundRect(g, 0, 0, w, h, 8); g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = '#20354a'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#ffffff';
      if (axis === 'vertical') {
        for (var i2 = 14; i2 <= h - 14; i2 += 26) {
          g.beginPath();
          g.moveTo(w * 0.5 - 6, i2 + 6);
          g.lineTo(w * 0.5 + 6, i2 + 13);
          g.lineTo(w * 0.5 - 6, i2 + 20);
          g.closePath(); g.fill();
        }
      } else {
        for (var i3 = 14; i3 <= w - 14; i3 += 26) {
          g.beginPath();
          g.moveTo(i3 + 13, h * 0.5 - 4);
          g.lineTo(i3 + 7, h * 0.5 + 4);
          g.lineTo(i3 + 19, h * 0.5 + 4);
          g.closePath(); g.fill();
        }
      }
      if (power) {
        g.fillStyle = '#4b1746'; g.font = 'bold 14px ' + UI_FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('×2', w * 0.5, h * 0.5 + 1);
      } else if (oneShot) {
        g.fillStyle = '#31245c'; g.font = 'bold 11px ' + UI_FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('1 HIT', w * 0.5, h * 0.5 + 1);
      }
    } else if (material === 'stump') {
      g.fillStyle = '#3c2b1e'; roundRect(g, 0, 0, w, h, 8); g.fill();
      g.fillStyle = '#80cb4a'; roundRect(g, 0, 0, w, Math.min(10, h), 8); g.fill();
      g.fillStyle = '#9de85c'; roundRect(g, 6, 2, Math.max(4, w - 12), Math.min(4, h), 4); g.fill();
    } else if (material === 'wall') {
      g.fillStyle = '#f1f3f4'; roundRect(g, 0, 0, w, h, 8); g.fill();
      g.strokeStyle = '#4a5577'; g.lineWidth = 3; g.strokeRect(2, 2, Math.max(0, w - 4), Math.max(0, h - 4));
    } else if (theme === 'forest' || theme === 'rural') {
      g.fillStyle = '#3c2b1e'; roundRect(g, 0, 0, w, h, 8); g.fill();
      g.fillStyle = theme === 'rural' ? '#d4b46f' : '#80cb4a'; roundRect(g, 0, 0, w, Math.min(10, h), 8); g.fill();
      g.fillStyle = theme === 'rural' ? '#f1d98f' : '#9de85c'; roundRect(g, 6, 2, Math.max(4, w - 12), Math.min(4, h), 4); g.fill();
    } else if (theme === 'cave') {
      g.fillStyle = '#57476d'; roundRect(g, 0, 0, w, h, 8); g.fill();
      g.strokeStyle = '#8a7aaa'; g.lineWidth = 2; g.strokeRect(2, 2, Math.max(0, w - 4), Math.max(0, h - 4));
    } else {
      g.fillStyle = '#f1f3f4'; roundRect(g, 0, 0, w, h, 8); g.fill();
      g.strokeStyle = '#4a5577'; g.lineWidth = 2; g.strokeRect(2, 2, Math.max(0, w - 4), Math.max(0, h - 4));
    }
    g.restore();
    art.pad = pad;
    staticArtCache[key] = art;
    return art;
  }

  function clamp(v, mn, mx) { return Math.max(mn, Math.min(mx, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { t = clamp(t, 0, 1); var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
  function normalizeAngle(rad) { var f = Math.PI * 2; return ((rad % f) + f) % f; }
  function nowSec() { return frameNowSec; }
  function lowEffects() { return performanceTier === 'low'; }
  function balancedEffects() { return performanceTier === 'balanced'; }
  // —————— [v311] 正式关总数（不含教学关），所有「第N关」文案的唯一来源 ——————
//   关卡包从 10 关扩到 12 关后，原先写死的「第10关完成 / 第1～10关」全部过时：
//   过完第 12 正式关（台北）时穿越门还显示「第10关完成」。
//   口径与 core 的 FORMAL_STAGE_COUNT = STAGES.length - MAIN_STAGE_START 完全一致，
//   以后增删关卡无需再改任何文案。
function formalStageTotal() {
  var total = (Number(cfg.stageCount) || 0) - (Number(cfg.MAIN_STAGE_START) || 0);
  if (!isFinite(total) || total < 1) total = 1;
  return Math.round(total);
}
// [v317] 换轮白幕用中文数字（「第一轮」比「第1轮」更像仪式感标题）；只覆盖 1~99，超出退回数字。
var ROUND_CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
function roundCnNumber(value) {
  var n = Math.max(1, Math.round(Number(value) || 1));
  if (n < 10) return ROUND_CN_DIGITS[n];
  if (n === 10) return '十';
  if (n < 20) return '十' + ROUND_CN_DIGITS[n - 10];
  if (n < 100) {
    var tens = Math.floor(n / 10), ones = n % 10;
    return ROUND_CN_DIGITS[tens] + '十' + (ones ? ROUND_CN_DIGITS[ones] : '');
  }
  return String(n);
}
function worldToScreenX(wx, fx) { if (fx === undefined) fx = cfg.cameraX; return wx - fx; }
  function editorViewport() { return (cfg.editorState && cfg.editorState.viewport) || { x: 136, y: 76, w: VIEW_W - 136, h: VIEW_H - 134 }; }
  function editorZoom() { return Math.max(0.025, (cfg.editorState && cfg.editorState.zoom) || 1); }
  function visibleWorldWidth() { return cfg.scene === 'editor' ? editorViewport().w / editorZoom() : VIEW_W; }
  function angleToFrame(rad) {
    var c = (cfg.sprite.manifest && cfg.sprite.manifest.frameCount) || 24;
    return Math.round(normalizeAngle(rad) / (Math.PI * 2) * c) % c;
  }

  function drawCoverImage(asset) {
    if (!asset || !asset.ready) return false;
    var iw = asset.image.naturalWidth || asset.image.width, ih = asset.image.naturalHeight || asset.image.height;
    if (!iw || !ih) return false;
    var s = Math.max(VIEW_W / iw, VIEW_H / ih), dw = iw * s, dh = ih * s;
    var dx = (VIEW_W - dw) * 0.5, dy = (VIEW_H - dh) * 0.5;
    ctx.drawImage(asset.image, dx, dy, dw, dh);
    return { dx: dx, dy: dy, dw: dw, dh: dh, scale: s };
  }

  function drawPlayerAvatar(avatarUrl, nickName, x, y, r, highlight) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    var asset = getAvatarAsset(avatarUrl);
    if (asset && asset.ready) {
      ctx.drawImage(asset.image, x - r, y - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = highlight ? '#2c6657' : '#33404f';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      var name = String(nickName || '微');
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + Math.max(12, Math.round(r * 0.92)) + 'px ' + UI_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(name.charAt(0) || '微', x, y + 1);
    }
    ctx.restore();
    ctx.strokeStyle = highlight ? '#6ef0a7' : 'rgba(255,255,255,.42)';
    ctx.lineWidth = highlight ? 3 : 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.textBaseline = 'alphabetic';
  }

  function drawUiSpriteButton(kind, x, y, w, h, pressed) {
    var frame = UI_BUTTON_FRAMES[kind];
    if (!frame) return false;
    var assets = cfg.uiButtonAssets || {};
    var asset = pressed ? assets.pressed : assets.normal;
    if (!asset || !asset.ready || !asset.image) asset = assets.normal;
    if (!asset || !asset.ready || !asset.image) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(asset.image, frame.x, frame.y, frame.w, frame.h, x - w * 0.5, y - h * 0.5, w, h);
    ctx.restore();
    return true;
  }

  // [V5.9.58] 左上角徽章「以头部为中心」裁剪焦点表。
  //   立绘都是全身像、头在上半部；若把整图 contain 进小圆，头会被挤到圆边缘并被弧线切掉。
  //   改为围绕头部裁一块正方形再填满圆 → 头部完整且居中。
  //   fx/fy = 头部中心在原图的相对坐标；span = 裁剪正方形边长 / 图短边。
  var BADGE_HEAD_FOCUS = {
    classic:    { fx: 0.50, fy: 0.30, span: 0.66 },  // 暖身帧 160x160，头中心约 (80,45)
    spider:     { fx: 0.52, fy: 0.21, span: 0.58 },  // 260x320，头中心约 (135,62)；span 放宽让整张脸不被切
    bat:        { fx: 0.54, fy: 0.32, span: 0.56 },  // 260x320，头(含耳)中心约 (140,100)
    potato:     { fx: 0.44, fy: 0.28, span: 0.52 },  // 260x320，玉米头中心约 (130,90)；[V5.9.63] fx 0.50→0.44 右移置中（用户：头像没置中偏左）
    bainiangzi: { fx: 0.50, fy: 0.27, span: 0.54 },  // 260x320，头中心约 (130,85)
    xiaoqing:   { fx: 0.52, fy: 0.28, span: 0.54 }   // 260x320，头中心约 (135,90)
  };
  // [V5.9.61] 5 皮肤头像 = 「面部居中的半身照」：沿用上表 fx/fy（脸中心），span 统一 0.83，
  //   比旧头部特写(0.52~0.58)取景更大——脸居中偏上、含肩和上身，头饰完整；比 V5.9.60 全身照脸更大更清楚。
  //   阿蜥走像素图整图 cover，不受此值影响。
  var BADGE_HALF_SPAN = 0.83;
  // [V5.9.64] 小青口径更新：用户要「小青大小与白娘子一样、半身照、头不要裁切」。
  //   V5.9.63 的「整图宽+scale 0.88 缩小」虽保住发辫但脸明显比白娘子小一圈 → 撤回。
  //   改回与白娘子完全相同的取景档位：span 0.83 填满圆、scale 1.0（不再缩小）、fy 0.30，
  //   脸/头视觉大小与白娘子一致、头顶发髻完整不裁（源框 sy=0 头顶留在圆内），是半身照。
  //   代价：左右发辫末梢轻微贴圆边（用户明确「头不要裁切」即可，发辫末梢贴边可接受）。
  //   其余 4 皮肤沿用 0.83；drawScale 代码保留（缺省 1）以兼容该机制。
  var BADGE_HALF_OVERRIDE = {
    xiaoqing: { fx: 0.50, fy: 0.30, span: 0.83, scale: 1.0 }
  };
  // 返回 true 表示已按「焦点取景」画好；false 时由调用方回退到整图 contain 逻辑。
  function drawBadgeHead(card, cx, cy, diam) {
    if (!card || !card.id) return false;
    var focus = BADGE_HEAD_FOCUS[card.id];
    if (!focus) return false;
    var img, iw, ih, sx, sy, side;
    if (card.id === 'classic') {
      // [V5.9.59] 用户指定：阿蜥徽章直接用像素肖像 axi_avatar_pixel.jpg（cfg.characterPortrait）
      //   的「整张全身照」——不裁头、不裁身。图为 720x720 正方形，整图 cover 填满圆，
      //   圆切掉的只是四角蓝底，头在正中上方完整保留。暖身图集降为未加载时的兜底。
      var pa = cfg.characterPortrait;
      if (pa && pa.ready && pa.image) {
        var pw = pa.image.naturalWidth || pa.image.width;
        var ph = pa.image.naturalHeight || pa.image.height;
        if (pw && ph) {
          var ps = Math.min(pw, ph);
          var psx = (pw - ps) * 0.5, psy = (ph - ps) * 0.5;
          ctx.drawImage(pa.image, psx, psy, ps, ps, cx - diam * 0.5, cy - diam * 0.5, diam, diam);
          return true;
        }
      }
      // 兜底：暖身图集（40 帧），帧内按头焦点裁。
      var spr = cfg.warmupSprite, wc = cfg.warmupConfig || {};
      if (!spr || !spr.ready || !spr.image) return false;
      img = spr.image;
      var fw = Number(wc.frameWidth) || 160, fh = Number(wc.frameHeight) || 160;
      var cols = Math.max(1, Number(wc.columns) || 8);
      var count = Math.max(1, Number(wc.frameCount) || 40);
      var fps = Math.max(1, Number(wc.fps) || 8);
      var frame = Math.floor(nowSec() * fps) % count;
      iw = fw; ih = fh;
      side = Math.min(iw, ih) * focus.span;
      sx = clamp(focus.fx * iw - side * 0.5, 0, Math.max(0, iw - side));
      sy = clamp(focus.fy * ih - side * 0.5, 0, Math.max(0, ih - side));
      ctx.drawImage(img, (frame % cols) * fw + sx, Math.floor(frame / cols) * fh + sy, side, side,
                    cx - diam * 0.5, cy - diam * 0.5, diam, diam);
      return true;
    }
    var own = cfg.skinPortraitAssets && cfg.skinPortraitAssets[card.id];
    if (!own || !own.ready || own.failed || !own.image) return false;
    img = own.image;
    iw = Number(img.width) || 260; ih = Number(img.height) || 320;
    // [V5.9.61] 其余皮肤头像「面部居中的半身照」——以脸中心(fx/fy)取景；阿蜥像素图整图 cover 不变。
    // [V5.9.63] 小青：源框取整图宽(span 1.0)、目标按 scale 缩小并居中 → 发辫完整留空隙；薯王 fx 右移置中。
    var hf = BADGE_HALF_OVERRIDE[card.id] || { fx: focus.fx, fy: focus.fy, span: BADGE_HALF_SPAN };
    side = Math.min(iw, ih) * hf.span;
    sx = clamp(hf.fx * iw - side * 0.5, 0, Math.max(0, iw - side));
    sy = clamp(hf.fy * ih - side * 0.5, 0, Math.max(0, ih - side));
    var drawScale = Number(hf.scale) > 0 ? Number(hf.scale) : 1;
    var drawDiam = diam * drawScale;
    ctx.drawImage(img, sx, sy, side, side, cx - drawDiam * 0.5, cy - drawDiam * 0.5, drawDiam, drawDiam);
    return true;
  }

  // [v81 用户需求] 顶栏左上角 = 玩家微信头像 + **右侧**昵称。
  //   头像改为与排行榜共用 getAvatarAsset 缓存（同 URL 只加载一次、不设 crossOrigin；
  //   crossOrigin='anonymous' 在微信头像 CDN（无 CORS 头）下必然 onerror → 永远回退阿蜥）。
  //   资料源：① 网页大屏 window.__kioskPlayerProfile；② 小游戏端 cfg.playerProfile（authorized=true）。
  //   两者都没有 → 回退角色肖像 + 角色名（现场一眼看出「资料未成功调用」）。
  function drawCharacterBadge() {
    var character = cfg.characterUi || {};
    var portrait = character.portrait || {};
    var asset = cfg.characterPortrait;
    var x = 36, y = 37, r = 27;

    // [v92] 小游戏端没有 window（全局是 GameGlobal），网页版才有 window。
    //   网页大屏靠 window.__kioskPlayerProfile（轮询写入）；小游戏端靠门禁授权后
    //   写进同一个全局键。这里两种运行时都能读到，顶栏才能换成玩家微信头像昵称。
    var rg = (typeof window !== 'undefined') ? window
      : (typeof GameGlobal !== 'undefined') ? GameGlobal
      : (typeof globalThis !== 'undefined') ? globalThis : null;
    var profile = (rg && rg.__kioskPlayerProfile) || null;
    var pName = profile && profile.nickname ? String(profile.nickname) : '';
    var pAvatar = profile && profile.avatarUrl ? String(profile.avatarUrl) : '';
    if (!pAvatar) {
      var lp = cfg.playerProfile || null;
      var lpAvatar = (lp && lp.authorized && lp.avatarUrl) ? String(lp.avatarUrl) : '';
      if (lpAvatar) {
        pAvatar = lpAvatar;
        if (!pName) pName = String(lp.nickName || lp.nickname || '');
      }
    }
    var avatarAsset = pAvatar ? getAvatarAsset(pAvatar) : null;
    var kioskAvatarImg = (avatarAsset && avatarAsset.ready && !avatarAsset.failed) ? avatarAsset.image : null;

    // 头像采用双层描边与轻阴影，既保留角色识别度，也不会抢夺分数视觉层级。
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#0b1215';
    ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#f1c453';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    // [V5.9.57] 新规则：左上角徽章显示「当前穿戴皮肤的立绘 + 皮肤名」，取代微信头像 + 昵称。
    //   立绘按需解码（穿戴皮肤时已触发），未就绪则用 360 精灵首帧/通用头像兜底；
    //   极端情况（无 activeSkin 且立绘全失败）才回退原微信头像/角色肖像/主精灵。
    var badgeSkin = (cfg.activeSkin && cfg.activeSkin.id) ? cfg.activeSkin : { id: 'classic', name: '阿蜥' };
    // [V5.9.58] 优先「以头部为中心」裁剪（头完整居中）；失败再退整图 contain / 精灵首帧。
    var drewSkin = drawBadgeHead(badgeSkin, x, y, r * 2)
                || drawSkinPortrait(badgeSkin, x, y, r * 2, r * 2)
                || drawSkinPortraitFallback(badgeSkin, x, y, r * 2, r * 2);
    if (!drewSkin) {
      if (kioskAvatarImg) {
        // 兜底：微信头像居中裁切成圆形（cover 效果）
        var kaw = kioskAvatarImg.naturalWidth || kioskAvatarImg.width;
        var kah = kioskAvatarImg.naturalHeight || kioskAvatarImg.height;
        if (kaw && kah) {
          var kaside = Math.min(kaw, kah);
          ctx.drawImage(kioskAvatarImg, (kaw - kaside) * 0.5, (kah - kaside) * 0.5, kaside, kaside, x - r, y - r, r * 2, r * 2);
        }
      } else if (asset && asset.ready && asset.image) {
        var iw = asset.image.naturalWidth || asset.image.width;
        var ih = asset.image.naturalHeight || asset.image.height;
        if (iw && ih) {
          var zoom = clamp(Number(portrait.zoom) || 1, 0.5, 5);
          var side = Math.min(iw, ih) / zoom;
          var focusX = clamp(Number(portrait.focusX), 0, 1);
          var focusY = clamp(Number(portrait.focusY), 0, 1);
          if (!isFinite(focusX)) focusX = 0.5;
          if (!isFinite(focusY)) focusY = 0.46;
          var sx = clamp(focusX * iw - side * 0.5, 0, Math.max(0, iw - side));
          var sy = clamp(focusY * ih - side * 0.5, 0, Math.max(0, ih - side));
          var portraitPixelated = !!portrait.pixelated;
          if (portraitPixelated) ctx.imageSmoothingEnabled = false;
          ctx.drawImage(asset.image, sx, sy, side, side, x - r, y - r, r * 2, r * 2);
          if (portraitPixelated) ctx.imageSmoothingEnabled = true;
        }
      } else if (cfg.sprite.ready && cfg.sprite.manifest) {
        ctx.drawImage(cfg.sprite.image, 0, 0, cfg.sprite.manifest.frameWidth, cfg.sprite.manifest.frameHeight, x - r, y - r, r * 2, r * 2);
      }
    }
    ctx.restore();

    ctx.strokeStyle = '#fff1a2';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r + 1, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#d89b25';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke();

    // [V5.9.57] 名称改为「当前皮肤名」（阿蜥/蛛侠/蝠侠/薯王/白娘子/小青）；不再是玩家微信昵称。
    //   位置沿用 V5.9.53：头像正下方居中，超宽缩号/截断，不侵入右侧三格番薯。
    var nameText = String((cfg.activeSkin && cfg.activeSkin.name) || '阿蜥');
    var nameX = x;                       // 头像圆心 x，水平居中
    var nameY = y + r + 14;              // 头像下缘再往下 14px
    var nameMaxW = 74;                   // 昵称带最大宽度（x≈-1~73），不碰到右侧番薯格(x≥74)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,.96)';
    ctx.shadowColor = 'rgba(0,0,0,.7)';
    ctx.shadowBlur = 3;
    var nameFontSize = 13;
    ctx.font = 'bold ' + nameFontSize + 'px ' + UI_FONT;
    while (nameFontSize > 10 && ctx.measureText(nameText).width > nameMaxW) {
      nameFontSize -= 1;
      ctx.font = 'bold ' + nameFontSize + 'px ' + UI_FONT;
    }
    if (ctx.measureText(nameText).width > nameMaxW) {
      while (nameText.length > 1 && ctx.measureText(nameText + '…').width > nameMaxW) {
        nameText = nameText.slice(0, nameText.length - 1);
      }
      nameText += '…';
    }
    ctx.fillText(nameText, nameX, nameY);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  function drawStageBackgroundImageOnce(focusX, asset, levelWidthOverride) {
    var iw = asset.image.naturalWidth || asset.image.width;
    var ih = asset.image.naturalHeight || asset.image.height;
    if (!iw || !ih) return false;

    var targetAspect = VIEW_W / VIEW_H;
    var imageAspect = iw / ih;
    var levelW = Math.max(VIEW_W, Number(levelWidthOverride) || Number(cfg.runtimeLevel.width) || VIEW_W);

    // [2026-12-14 用户定案] 背景钉死在世界坐标上、与场景 1:1 同速滚动（世界单位=屏幕px，worldToScreenX=wx-fx）。
    //   取景：图高等比铺满视口高（与旧版一致，backgroundTopOffset 下移不变）。
    //   关卡比背景「世界宽」长时用镜像平铺补足（奇数幅水平翻转，无接缝、无错速）；
    //   关卡不比背景长时天然只露第一幅，永远不会看到接缝。
    if (imageAspect > targetAspect) {
      var s = VIEW_H / ih;               // 图源px → 世界px 缩放
      var wd = Math.round(iw * s);       // 背景在世界坐标里的宽度（取整防拼接缝隙）
      var dy = clamp(Number(cfg.runtimeLevel.backgroundTopOffset) || 0, 0, VIEW_H * 0.5);
      var left = Number(focusX) || 0;    // 相机左缘的世界x
      var k0 = Math.floor(left / wd);
      var k1 = Math.floor((left + VIEW_W) / wd);
      var dx0 = Math.round(k0 * wd - left);
      for (var k = k0; k <= k1; k++) {
        var dx = dx0 + (k - k0) * wd;
        if (((k % 2) + 2) % 2 === 1) {   // 镜像幅：水平翻转
          ctx.save();
          ctx.translate(dx + wd, dy);
          ctx.scale(-1, 1);
          ctx.drawImage(asset.image, 0, 0, iw, ih, 0, 0, wd, VIEW_H);
          ctx.restore();
        } else {
          ctx.drawImage(asset.image, 0, 0, iw, ih, dx, dy, wd, VIEW_H);
        }
      }
      return true;
    }

    // 竖长图兜底：等比铺满宽度、垂直居中取景（静止）。
    var sx = 0, sy = 0, sw = iw, sh = ih;
    if (imageAspect < targetAspect) {
      sh = iw / targetAspect;
      sy = Math.max(0, (ih - sh) * 0.5);
    }
    var dy2 = clamp(Number(cfg.runtimeLevel.backgroundTopOffset) || 0, 0, VIEW_H * 0.5);
    ctx.drawImage(asset.image, sx, sy, sw, sh, 0, dy2, VIEW_W, VIEW_H);
    return true;
  }

  // [2026-12-07] 编辑器背景对齐：对「整图等比铺满关卡宽度」的关卡（广州关：2570×612 → 4031×960，
  //   宽高比 1.5685 与 960/612 完全一致，且带 backgroundTopOffset），把背景按关卡【世界坐标】绘制，
  //   与道具共用同一套 scale(z) 变换，消除旧版「背景 scale(vp.w/VIEW_W,vp.h/VIEW_H) 非等比压进视口、
  //   道具却按 scale(z) 绘制」两套坐标导致的上下错位。下移 dy 与游戏一致：天空完整、底部裁切。
  //   返回 null 表示不适用（其他关卡背景图并不铺满关卡宽度），编辑器自动回退到原视口填满方式。
  function editorWorldBgInfo() {
    var dy = clamp(Number(cfg.runtimeLevel && cfg.runtimeLevel.backgroundTopOffset) || 0, 0, VIEW_H * 0.5);
    if (dy <= 0) return null;
    var asset = stageBgAssetFor(cfg.runtimeLevel);   // [v312] 同上，cityId 优先
    if (!asset) return null;
    var iw = asset.image.naturalWidth || asset.image.width;
    var ih = asset.image.naturalHeight || asset.image.height;
    if (!iw || !ih) return null;
    var worldW = Math.max(VIEW_W, Number(cfg.runtimeLevel.width) || VIEW_W);
    var expectedW = iw * (VIEW_H / ih); // 等比铺满世界高 960 时对应的世界宽
    if (Math.abs(worldW - expectedW) >= expectedW * 0.02) return null; // 非整图铺满型 → 回退
    return { asset: asset, iw: iw, ih: ih, dy: dy, worldW: worldW };
  }
  function drawEditorBackgroundWorld(info) {
    if (!info) return;
    ctx.drawImage(info.asset.image, 0, 0, info.iw, info.ih, 0, info.dy, info.worldW, VIEW_H);
  }

  // —————— [v312] 背景资源统一取用：cityId 优先、位置名兜底 ——————
  //   v311 把资源表键从 L1..L12 改成 cityId 后，这里若仍按 runtimeLevel.name（="L12"）查就会全查不到，
  //   表现为「关卡背景图不见了、只剩程序化渐变」。新关卡只要 level_pack 填了 backgroundImage 也能显示。
  function stageBgAssetFor(lv) {
    var table = cfg.stageBackgroundAssets || {};
    var keys = [
      String((lv && (lv.cityId || lv.slug)) || ''),
      String((lv && lv.name) || '')
    ];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!k) continue;
      var a = table[k];
      if (a && a.ready && a.image) return a;
    }
    return null;
  }
  function drawStageBackgroundImage(focusX) {
    var asset = stageBgAssetFor(cfg.runtimeLevel);   // [v312] cityId 优先，别再按位置名 L12 查
    if (!asset) return false;

    var repeatDistance = Math.max(0, Number(cfg.runtimeLevel.roundBaseDistance) || 0);
    var firstFinishX = Number(cfg.runtimeLevel.firstRoundFinishX);
    var baseWidth = Math.max(VIEW_W, Number(cfg.runtimeLevel.roundBaseWidth) || 0);
    var roundNo = Math.max(1, Math.round(Number(cfg.runtimeLevel.roundNumber) || 1));
    if (roundNo <= 1 || repeatDistance <= 0 || !isFinite(firstFinishX) || baseWidth <= 0) {
      return drawStageBackgroundImageOnce(focusX, asset, 0);
    }

    var visibleStart = Number(focusX) || 0;
    var visibleEnd = visibleStart + VIEW_W;
    var firstCycle = visibleStart < firstFinishX ? 0 : Math.floor((visibleStart - firstFinishX) / repeatDistance) + 1;
    var lastCycle = visibleEnd <= firstFinishX ? 0 : Math.floor((visibleEnd - firstFinishX - 0.001) / repeatDistance) + 1;
    firstCycle = Math.max(0, firstCycle);
    lastCycle = Math.max(firstCycle, lastCycle);

    for (var cycle = firstCycle; cycle <= lastCycle; cycle++) {
      var segmentStart = cycle === 0 ? -1000000000 : firstFinishX + (cycle - 1) * repeatDistance;
      var segmentEnd = firstFinishX + cycle * repeatDistance;
      var clipLeft = clamp(segmentStart - visibleStart, 0, VIEW_W);
      var clipRight = clamp(segmentEnd - visibleStart, 0, VIEW_W);
      if (clipRight <= clipLeft) continue;
      ctx.save();
      ctx.beginPath(); ctx.rect(clipLeft, 0, clipRight - clipLeft, VIEW_H); ctx.clip();
      drawStageBackgroundImageOnce(visibleStart - cycle * repeatDistance, asset, baseWidth);
      ctx.restore();
    }
    return true;
  }

  function drawBackground(focusX) {
    // 正式关卡背景为不透明 JPG，成功绘制后无需再铺一层全屏渐变。
    if (drawStageBackgroundImage(focusX)) return;

    var themeKey = cfg.runtimeLevel.theme || 'forest';
    var theme = cfg.THEMES[themeKey] || cfg.THEMES.forest;
    var gradientKey = themeKey + ':' + VIEW_H;
    var g = stageGradientCache[gradientKey];
    if (!g) {
      g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      g.addColorStop(0, theme.skyTop);
      g.addColorStop(0.55, theme.skyMid);
      g.addColorStop(1, theme.skyBot);
      stageGradientCache[gradientKey] = g;
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    if (cfg.lowDevice && cfg.lowDeviceBgSkip) return;

    if (cfg.runtimeLevel.theme === 'forest') drawForestBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'cave') drawCaveBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'rural') drawRuralBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'city') drawCityBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'venice') drawVeniceBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'guangdong' || cfg.runtimeLevel.theme === 'hongkong' || cfg.runtimeLevel.theme === 'tokyo' || cfg.runtimeLevel.theme === 'paris' || cfg.runtimeLevel.theme === 'newyork') drawCityBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'egypt' || cfg.runtimeLevel.theme === 'dubai') drawEgyptBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'mexico') drawRuralBackdrop(focusX);
    else if (cfg.runtimeLevel.theme === 'taipei_night') drawTaiwanBackdrop(focusX);
    else drawTaiwanBackdrop(focusX);
  }

  function drawForestBackdrop(focusX) {
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    for (var i = 0; i < 7; i++) {
      var x = ((i * 150 - focusX * 0.08) % (VIEW_W + 180)) - 90;
      drawCloud(x, 110 + (i % 3) * 42, 88, 30);
    }
    ctx.fillStyle = 'rgba(108,157,118,.52)';
    ctx.beginPath();
    ctx.moveTo(0, 360);
    for (var x = 0; x <= VIEW_W; x += 36) {
      var y = 352 + Math.sin((x + focusX * 0.06) * 0.018) * 18 + Math.cos((x + focusX * 0.04) * 0.011) * 10;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(VIEW_W, VIEW_H); ctx.lineTo(0, VIEW_H); ctx.closePath(); ctx.fill();
  }

  function drawCaveBackdrop(focusX) {
    ctx.fillStyle = 'rgba(110,147,255,.06)';
    for (var i = 0; i < 7; i++) {
      var x = ((i * 130 - focusX * 0.08) % (VIEW_W + 160)) - 80;
      drawStalag(x, VIEW_H - 90, 120, 180);
    }
  }

  function drawTaiwanBackdrop(focusX) {
    ctx.fillStyle = 'rgba(255,248,224,.20)';
    for (var i = 0; i < 6; i++) {
      var x = ((i * 160 - focusX * 0.10) % (VIEW_W + 180)) - 90;
      drawCloud(x, 126 + (i % 2) * 30, 84, 26);
    }
  }

  function drawRuralBackdrop(focusX) {
    ctx.fillStyle = 'rgba(255,255,255,.74)';
    for (var i = 0; i < 6; i++) {
      var x = ((i * 140 - focusX * 0.08) % (VIEW_W + 170)) - 85;
      drawCloud(x, 118 + (i % 2) * 30, 88, 26);
    }
    ctx.fillStyle = 'rgba(111,171,89,.35)';
    ctx.beginPath();
    ctx.moveTo(0, 420);
    for (var x = 0; x <= VIEW_W; x += 30) {
      ctx.lineTo(x, 408 + Math.sin((x + focusX * 0.05) * 0.017) * 22);
    }
    ctx.lineTo(VIEW_W, VIEW_H); ctx.lineTo(0, VIEW_H); ctx.closePath(); ctx.fill();

    for (var i = 0; i < 5; i++) {
      var x = ((i * 170 - focusX * 0.16) % (VIEW_W + 220)) - 60;
      var baseY = 520 + (i % 2) * 30;
      ctx.fillStyle = '#6a4b31'; ctx.fillRect(x + 12, baseY - 48, 12, 48);
      ctx.fillStyle = '#d85a4e';
      ctx.beginPath(); ctx.moveTo(x - 8, baseY - 42); ctx.lineTo(x + 38, baseY - 72); ctx.lineTo(x + 84, baseY - 42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff1d4'; ctx.fillRect(x, baseY - 42, 76, 42);
      ctx.fillStyle = '#74a951'; ctx.fillRect(x + 28, baseY - 22, 18, 22);
    }
    ctx.fillStyle = 'rgba(230,198,93,.35)';
    for (var i = 0; i < 8; i++) {
      var x = ((i * 84 - focusX * 0.30) % (VIEW_W + 100)) - 40;
      ctx.fillRect(x, 650 + (i % 2) * 20, 58, 10);
    }
  }

  function drawCityBackdrop(focusX) {
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    for (var i = 0; i < 6; i++) {
      var x = ((i * 160 - focusX * 0.07) % (VIEW_W + 180)) - 90;
      drawCloud(x, 116 + (i % 2) * 34, 82, 24);
    }
    // 非高档设备降低窗户绘制密度与描边次数，缓解每帧 fillRect/stroke 开销（城市主题关卡逐帧绘制）。
    var winCols = lowEffects() ? 2 : (balancedEffects() ? 3 : 4);
    var winRowStep = lowEffects() ? 44 : (balancedEffects() ? 33 : 30);
    var winSkip = lowEffects() ? 2 : (balancedEffects() ? 1 : 0); // 0=全部, 越大越稀疏
    for (var i = 0; i < 8; i++) {
      var x = ((i * 96 - focusX * 0.16) % (VIEW_W + 120)) - 30;
      var h = 170 + (i % 4) * 55;
      var y = VIEW_H - h - 120;
      ctx.fillStyle = i % 2 ? '#4b567f' : '#5d6995';
      ctx.fillRect(x, y, 68, h);
      ctx.fillStyle = 'rgba(255,230,148,.68)';
      for (var wx = 0; wx < winCols; wx++) {
        for (var wy = 0; wy < Math.floor(h / winRowStep); wy++) {
          if (winSkip > 0 && ((wx + wy + i) % (winSkip + 1) !== 0)) continue;
          ctx.fillRect(x + 8 + wx * 14, y + 12 + wy * winRowStep, 7, 9);
        }
      }
    }
    ctx.fillStyle = 'rgba(33,42,67,.52)';
    ctx.fillRect(0, VIEW_H - 126, VIEW_W, 126);
    ctx.strokeStyle = 'rgba(255,223,118,.58)';
    ctx.lineWidth = 3;
    var laneStep = lowEffects() ? 240 : 120; // 低档减半道路标线绘制次数
    for (var x = -40 - (focusX * 0.48 % laneStep); x < VIEW_W + 60; x += laneStep) {
      ctx.beginPath(); ctx.moveTo(x, VIEW_H - 54); ctx.lineTo(x + 50, VIEW_H - 54); ctx.stroke();
    }
  }

  function waterHash(seed) {
    var x = Math.sin(seed * 91.733 + 17.17) * 43758.5453;
    return x - Math.floor(x);
  }

  function drawVeniceBackdrop(focusX) {
    var surface = Number(cfg.runtimeLevel.waterSurfaceY);
    if (!isFinite(surface)) surface = VIEW_H * 0.5;
    surface = clamp(surface, 220, VIEW_H - 180);
    var t = nowSec();

    ctx.fillStyle = 'rgba(255,255,255,.70)';
    for (var c = 0; c < 5; c++) {
      var cloudX = ((c * 165 - focusX * 0.06) % (VIEW_W + 200)) - 90;
      drawCloud(cloudX, 112 + (c % 2) * 42, 86, 25);
    }
    for (var b = 0; b < 7; b++) {
      var buildingX = ((b * 118 - focusX * 0.20) % (VIEW_W + 170)) - 55;
      var buildingH = 112 + (b % 4) * 34;
      var buildingY = surface - buildingH + 8;
      ctx.fillStyle = b % 3 === 0 ? '#d99772' : (b % 3 === 1 ? '#f0c07d' : '#c57f6c');
      ctx.fillRect(buildingX, buildingY, 88, buildingH);
      ctx.fillStyle = 'rgba(83,116,133,.78)';
      for (var wy = buildingY + 20; wy < surface - 26; wy += 31) {
        ctx.fillRect(buildingX + 13, wy, 14, 20);
        ctx.fillRect(buildingX + 50, wy, 14, 20);
      }
      ctx.fillStyle = '#9a5848';
      ctx.beginPath(); ctx.moveTo(buildingX - 5, buildingY); ctx.lineTo(buildingX + 44, buildingY - 27); ctx.lineTo(buildingX + 93, buildingY); ctx.closePath(); ctx.fill();
    }

    var water = ctx.createLinearGradient(0, surface, 0, VIEW_H);
    water.addColorStop(0, 'rgba(70,190,214,.58)');
    water.addColorStop(0.35, 'rgba(14,126,169,.72)');
    water.addColorStop(1, 'rgba(2,55,92,.90)');
    ctx.fillStyle = water;
    ctx.fillRect(0, surface, VIEW_W, VIEW_H - surface);

    ctx.strokeStyle = 'rgba(222,255,255,.92)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (var sx = -10; sx <= VIEW_W + 10; sx += 10) {
      var sy = surface + Math.sin((sx + focusX * 0.22) * 0.045 + t * 2.3) * 4;
      if (sx === -10) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(190,250,255,.35)';
    ctx.lineWidth = 1.5;
    for (var ray = 0; ray < 9; ray++) {
      var rx = ((ray * 83 - focusX * 0.08) % (VIEW_W + 100)) - 40;
      ctx.beginPath(); ctx.moveTo(rx, surface + 8); ctx.lineTo(rx + 42, VIEW_H - 42); ctx.stroke();
    }

    ctx.fillStyle = 'rgba(170,151,91,.72)';
    ctx.beginPath(); ctx.moveTo(0, VIEW_H - 56);
    for (var gx = 0; gx <= VIEW_W; gx += 24) ctx.lineTo(gx, VIEW_H - 54 + Math.sin((gx + focusX * 0.16) * 0.04) * 7);
    ctx.lineTo(VIEW_W, VIEW_H); ctx.lineTo(0, VIEW_H); ctx.closePath(); ctx.fill();

    for (var s = 0; s < 14; s++) {
      var seed = waterHash(s + Math.floor(focusX / 190) * 0.37);
      var seaX = ((s * 73 - focusX * 0.32) % (VIEW_W + 100)) - 30;
      var seaH = 42 + seed * 78;
      var sway = Math.sin(t * 1.7 + s * 0.83) * 9;
      ctx.strokeStyle = s % 3 === 0 ? '#3fb96f' : (s % 3 === 1 ? '#258f70' : '#63c66a');
      ctx.lineWidth = 5 + (s % 2);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(seaX, VIEW_H - 48); ctx.quadraticCurveTo(seaX + sway, VIEW_H - 48 - seaH * 0.55, seaX + sway * 0.55, VIEW_H - 48 - seaH); ctx.stroke();
      ctx.lineCap = 'butt';
    }

    for (var f = 0; f < 8; f++) {
      var speed = 16 + waterHash(f + 40) * 24;
      var dir = f % 2 === 0 ? 1 : -1;
      var span = VIEW_W + 180;
      var fishX = ((waterHash(f + 70) * span + dir * t * speed - focusX * 0.10) % span + span) % span - 90;
      var fishY = surface + 80 + waterHash(f + 90) * Math.max(90, VIEW_H - surface - 180);
      var size = 7 + waterHash(f + 110) * 8;
      ctx.save(); ctx.translate(fishX, fishY); ctx.scale(dir, 1);
      ctx.fillStyle = f % 3 === 0 ? '#ffd067' : (f % 3 === 1 ? '#8ee3e8' : '#ff9b83');
      ctx.beginPath(); ctx.ellipse(0, 0, size * 1.5, size, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-size * 1.3, 0); ctx.lineTo(-size * 2.2, -size); ctx.lineTo(-size * 2.2, size); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#20364d'; ctx.beginPath(); ctx.arc(size * 0.7, -size * 0.2, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    var depth = Math.max(120, VIEW_H - surface);
    for (var i = 0; i < 26; i++) {
      var bubbleSpeed = 18 + waterHash(i + 120) * 46;
      var startY = waterHash(i + 160) * depth;
      var travel = (startY - t * bubbleSpeed) % depth;
      if (travel < 0) travel += depth;
      var bubbleY = surface + travel;
      var bubbleX = ((waterHash(i + 200) * (VIEW_W + 80) - focusX * (0.03 + waterHash(i + 240) * 0.05)) % (VIEW_W + 80) + (VIEW_W + 80)) % (VIEW_W + 80) - 40;
      bubbleX += Math.sin(t * 1.4 + i) * 6;
      var radius = 2 + waterHash(i + 280) * 6;
      ctx.strokeStyle = 'rgba(225,255,255,' + (0.38 + waterHash(i + 300) * 0.42) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(bubbleX, bubbleY, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.beginPath(); ctx.arc(bubbleX - radius * 0.35, bubbleY - radius * 0.35, Math.max(1, radius * 0.22), 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawEgyptBackdrop(focusX) {
    ctx.fillStyle = 'rgba(227,174,75,.28)'; ctx.fillRect(0, VIEW_H * 0.64, VIEW_W, VIEW_H * 0.36);
    ctx.fillStyle = 'rgba(180,112,48,.35)';
    for (var i = 0; i < 4; i++) {
      var x = ((i * 230 - focusX * 0.12) % (VIEW_W + 280)) - 100;
      var base = VIEW_H - 120;
      ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x + 85, base - 150 - (i % 2) * 40); ctx.lineTo(x + 170, base); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,243,184,.24)';
    for (var s = 0; s < 20; s++) {
      var sx = ((s * 47 - focusX * 0.35) % (VIEW_W + 60)) - 20;
      var sy = 220 + (s % 7) * 82;
      ctx.fillRect(sx, sy, 3, 3);
    }
  }

  function drawCloud(x, y, w, h) {
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.28, h * 0.5, 0, 0, Math.PI * 2);
    ctx.ellipse(x + w * 0.25, y - 10, w * 0.26, h * 0.5, 0, 0, Math.PI * 2);
    ctx.ellipse(x + w * 0.48, y, w * 0.28, h * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStalag(x, y, w, h, top) {
    ctx.beginPath();
    if (top) {
      ctx.moveTo(x, 0); ctx.lineTo(x + w * 0.5, h); ctx.lineTo(x + w, 0);
    } else {
      ctx.moveTo(x, y); ctx.lineTo(x + w * 0.5, y - h); ctx.lineTo(x + w, y);
    }
    ctx.closePath(); ctx.fill();
  }

  function drawWalls(focusX) {
    var walls = cfg.runtimeLevel.walls || [];
    for (var i = 0; i < walls.length; i++) {
      var wall = walls[i];
      var x = worldToScreenX(wall.x, focusX);
      if (x + wall.w < -60 || x > visibleWorldWidth() + 60) continue;
      if (wall.spring && wall.removed) continue;

      var art = cachedWallArt(wall);
      var pad = Number(art.pad) || 0;
      if (wall.spring) {
        var springAnim = clamp(Number(wall.springAnim) || 0, -0.45, 1.35);
        var positive = Math.max(0, springAnim), negative = Math.max(0, -springAnim);
        var scaleX = 1, scaleY = 1;
        if (wall.axis === 'vertical') {
          scaleX = 1 - positive * 0.34 + negative * 0.18;
          scaleY = 1 + positive * 0.10 - negative * 0.06;
        } else {
          scaleX = 1 + positive * 0.10 - negative * 0.06;
          scaleY = 1 - positive * 0.38 + negative * 0.22;
        }
        var fade = wall.oneShot && wall.used ? clamp((wall.disappearTimer || 0) / 0.46, 0, 1) : 1;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(x + wall.w * 0.5, wall.y + wall.h * 0.5);
        ctx.scale(Math.max(0.28, scaleX), Math.max(0.28, scaleY));
        ctx.drawImage(art.canvas, -wall.w * 0.5 - pad, -wall.h * 0.5 - pad, art.w, art.h);
        ctx.restore();
      } else {
        ctx.drawImage(art.canvas, x - pad, wall.y - pad, art.w, art.h);
      }
    }
  }

  function drawBumpers(focusX) {
    var bumpers = cfg.runtimeLevel.bumpers || [];
    for (var i = 0; i < bumpers.length; i++) {
      var bumper = bumpers[i];
      var x = worldToScreenX(bumper.x, focusX);
      if (x + bumper.r < -50 || x - bumper.r > visibleWorldWidth() + 50) continue;
      var art = cachedBumperArt(bumper);
      var pad = Number(art.pad) || 0;
      ctx.drawImage(art.canvas, x - bumper.r - pad, bumper.y - bumper.r - pad, art.w, art.h);
    }
  }

  var ANCHOR_GUIDE_PINK = '#ff4f9a';

  function drawAnchorGraphic(x, y, highlight) {
    var forest = cfg.runtimeLevel.theme === 'forest';
    var art = cachedAnchorCore(cfg.runtimeLevel.theme);
    ctx.drawImage(art.canvas, x - art.cx, y - art.cy, art.w, art.h);
    if (highlight) {
      ctx.strokeStyle = ANCHOR_GUIDE_PINK; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(x, y, (forest ? 24 : 22) + Math.sin(nowSec() * (forest ? 8 : 7)) * 2, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawAnchors(focusX) {
    var candidate = cfg.scene === 'playing' ? cfg.getAnchorCandidate() : null;
    var anchors = cfg.runtimeLevel.anchors || [];
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var x = worldToScreenX(a.x, focusX);
      if (x < -60 || x > visibleWorldWidth() + 60) continue;
      drawAnchorGraphic(x, a.y, !!candidate && candidate.index === i && cfg.player.attachIndex === null);
    }
  }

  function drawFinishLine(focusX) {
    var finish = cfg.runtimeLevel.finish;
    var x = worldToScreenX(finish.x, focusX);
    if (x < -80 || x > visibleWorldWidth() + 80) return;
    var cell = 22;
    var startY = cfg.scene === 'editor' ? 0 : Math.min(0, Math.floor((cameraY - 80) / cell) * cell);
    var endY = finish.y + finish.h;
    for (var y = startY; y < endY; y += cell) {
      var parity = ((Math.floor(y / cell) % 2) + 2) % 2;
      ctx.fillStyle = parity ? '#111' : '#fff';
      ctx.fillRect(x, y, finish.w * 0.5, cell);
      ctx.fillStyle = parity ? '#fff' : '#111';
      ctx.fillRect(x + finish.w * 0.5, y, finish.w * 0.5, cell);
    }
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.fillRect(x - 5, startY, 5, endY - startY);
  }

  // —————— [v323] 地图段接缝「穿越门」光效 ——————
  // 取代 v321/v322 的绿线 + 「第N轮起点据点」竖排字（玩家反馈：挂字的线太像 bug）。
  // 现在这里只留一道很轻的接缝：一根呼吸的细光芯 + 向左右两侧飘散的粒子，
  //   观感＝世界之间的门缝，不解释规则、不写任何字。
  // [v323b] 配色改冷蓝（用户定案：底色偏蓝、科幻感）——原来的青绿太像草地上的提示线。
  // 位置：每段起点 = firstRoundFinishX + k × roundBaseDistance（k = 0 … 段数-2）。
  //   第2轮(×1.5) 1 道缝；第3轮(×2.0) 1 道；第4轮(×2.5) / 第5轮起(×3.0) 2 道。
  // 粒子必须确定性（按索引哈希出相位），绝不能用 Math.random 每帧抖，否则像雪花噪点。
  function seamRand(n) {
    var s = Math.sin(n * 12.9898) * 43758.5453;
    return s - Math.floor(s);
  }

  function drawPortalSeam(x, height, t, seedBase) {
    var px = Math.round(x);
    var breathe = 0.5 + 0.5 * Math.sin(t * 1.7 + seedBase);   // 0~1 缓慢呼吸
    ctx.save();
    // 1) 暗边分离：真实关卡背景是明亮的夜市/城市照，纯靠发光会糊在画面里读不出来，
    //    所以在光晕外缘压两道极窄的冷暗边，让缝跟背景「脱开」。
    ctx.fillStyle = 'rgba(6,18,56,0.20)';
    ctx.fillRect(px - 8, 0, 3, height);
    ctx.fillRect(px + 5, 0, 3, height);
    // 2) 外晕：横向渐隐的冷蓝柔光（窄，别糊成一片）
    var g = ctx.createLinearGradient(px - 34, 0, px + 34, 0);
    g.addColorStop(0, 'rgba(38,110,255,0)');
    g.addColorStop(0.35, 'rgba(84,158,255,' + (0.14 + 0.16 * breathe).toFixed(3) + ')');
    g.addColorStop(0.5, 'rgba(196,232,255,' + (0.34 + 0.30 * breathe).toFixed(3) + ')');
    g.addColorStop(0.65, 'rgba(84,158,255,' + (0.14 + 0.16 * breathe).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(38,110,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - 34, 0, 68, height);
    // 3) 双芯：4px 柔芯铺氛围 + 2px 亮芯定形（亮背景必须靠这根亮芯才看得见）
    ctx.fillStyle = 'rgba(150,205,255,' + (0.30 + 0.22 * breathe).toFixed(3) + ')';
    ctx.fillRect(px - 2, 0, 4, height);
    ctx.fillStyle = 'rgba(232,246,255,' + (0.52 + 0.34 * breathe).toFixed(3) + ')';
    ctx.fillRect(px - 1, 0, 2, height);
    // 4) 扫描光：一段 120px 的亮带沿缝缓慢上移，给「门在运转」的感觉（纯矩形，零额外开销）
    var scanY = ((t * 0.17 + seamRand(seedBase * 7.7)) % 1) * (height + 200) - 100;
    ctx.fillStyle = 'rgba(196,232,255,0.18)';
    ctx.fillRect(px - 3, scanY, 6, 120);
    // 5) 粒子：自缝向左右散开、越远越淡（穿越门的逸散感）
    var count = lowEffects() ? 10 : 20;
    var spread = 38 + 16 * breathe;
    for (var i = 0; i < count; i++) {
      var r1 = seamRand(seedBase * 31.7 + i * 3.1);
      var r2 = seamRand(seedBase * 17.3 + i * 7.7);
      var r3 = seamRand(seedBase * 11.1 + i * 5.3);
      var dir = (i % 2 === 0) ? 1 : -1;                  // 交替往两侧
      var life = (t * (0.34 + r3 * 0.26) + r1) % 1;      // 0→1 循环推进
      var baseY = r2 * height;
      var drift = life * spread;                          // 水平漂移距离
      var fade = 1 - life;
      var py = baseY + Math.sin((t * 1.3 + r1 * 6.28)) * 12;   // 轻微上下浮动
      var size = life < 0.3 ? 2 : 4;
      ctx.fillStyle = 'rgba(176,216,255,' + (fade * fade * 0.85).toFixed(3) + ')';
      ctx.fillRect(Math.round(px + dir * drift), Math.round(py), size, size);
    }
    ctx.restore();
  }

  // 缝的位置＝「段与段的拼接处」。[v323e] 用户终版定案：只要有拼接的地方就画光缝，
  //   半段的拼接也画（×1.5 的整段↔半段、×2.5 的反段↔半段都要亮）。
  //   缝数 = 拼接处个数 = ceil(倍率-1)，上限 2：×1.5 → 1 条，×2.0 → 1 条，×2.5 → 2 条，×3.0 → 2 条。
  //   背景镜像平铺硬边（k×wd，落在段中间）依旧不画 —— v323d 玩家实测它会把地图
  //   切成「卡了一段 0.5 长度」的观感，段中间一律无光效。
  function drawRoundBoundaryMarker(focusX) {
    var lv = cfg.runtimeLevel;
    if (!lv) return;
    var roundNo = Math.max(1, Math.round(Number(lv.roundNumber) || 1));
    if (roundNo <= 1) return;                                  // 第1轮只有一段，无拼接
    var baseX = Number(lv.firstRoundFinishX);
    var baseDistance = Number(lv.roundBaseDistance) || 0;
    if (!isFinite(baseX) || !(baseDistance > 0)) return;
    var multiplier = Number(lv.roundLengthMultiplier) || 1;
    var seamCount = Math.min(2, Math.max(0, Math.ceil(multiplier - 1 - 1e-3)));
    if (seamCount <= 0) return;
    var height = Math.max(1, Number(lv.height) || VIEW_H);
    var t = (typeof frameNowSec === 'number' && isFinite(frameNowSec)) ? frameNowSec
      : (cfg.nowSec ? Number(cfg.nowSec()) || 0 : Date.now() / 1000);
    for (var s = 0; s < seamCount; s++) {
      var wx = baseX + s * baseDistance;                       // 段 i 的尾 ↔ 段 i+1 的头（含半段）
      var x = worldToScreenX(wx, focusX);
      if (x < -40 || x > VIEW_W + 40) continue;
      // seed 由世界坐标推导（不能用循环序号，否则滚动时进出屏会让相位跳变）
      var seed = (Math.round(wx / 137) % 97) + 1;
      drawPortalSeam(x, height, t, seed);
    }
  }

  function drawCrows(focusX) {
    var crows = cfg.crows || [];
    var asset = cfg.crowSprite;
    var sc = cfg.crowSpriteConfig || { frameWidth: 352, frameHeight: 352, frameCount: 12, columns: 4, fps: 10 };
    var fw = Math.max(1, Number(sc.frameWidth) || 352);
    var fh = Math.max(1, Number(sc.frameHeight) || 352);
    var count = Math.max(1, Math.round(Number(sc.frameCount) || 12));
    var columns = Math.max(1, Math.round(Number(sc.columns) || 4));
    var fps = Math.max(1, Number(sc.fps) || 10);
    for (var i = 0; i < crows.length; i++) {
      var crow = crows[i];
      var x = worldToScreenX(crow.x, focusX);
      var size = Math.max(54, Number(crow.size) || 96);
      if (x < -size || x > visibleWorldWidth() + size) continue;
      var frame = Math.floor((Number(crow.animTime) || 0) * fps) % count;
      var col = frame % columns;
      var row = Math.floor(frame / columns);
      ctx.save();
      ctx.translate(Math.round(x), Math.round(crow.y));
      ctx.globalAlpha = crow.hitPlayer ? 0.78 : 1;
      ctx.imageSmoothingEnabled = false;
      if (asset && asset.ready && asset.image) {
        ctx.drawImage(asset.image, col * fw, row * fh, fw, fh, -size * 0.5, -size * 0.5, size, size);
      } else {
        ctx.fillStyle = '#20242c';
        ctx.strokeStyle = '#090b0e';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, 0, size * 0.34, size * 0.20, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-size * 0.1, 0); ctx.lineTo(-size * 0.48, -size * 0.26); ctx.lineTo(-size * 0.32, size * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(size * 0.30, -size * 0.03); ctx.lineTo(size * 0.48, size * 0.03); ctx.lineTo(size * 0.30, size * 0.10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.fillRect(size * 0.12, -size * 0.09, 7, 9);
      }
      ctx.restore();
    }
  }

  // 2026-10-09：小青吃乌鸦掉落的羽毛 —— 飘动 2 秒（不透明）→ 淡出 1 秒。
  // 位置/摇摆/倾角由 core 的 updateFeatherFx 权威驱动，这里只负责画。
  function drawFeathers(focusX) {
    var feathers = cfg.feathers || [];
    if (!feathers.length) return;
    var assets = { A: cfg.featherSpriteA, B: cfg.featherSpriteB };
    for (var i = 0; i < feathers.length; i++) {
      var f = feathers[i];
      if ((Number(f.delay) || 0) > 0) continue;   // 错落：还没到出场时间
      var asset = assets[f.sprite] || assets.A;
      if (!asset || !asset.ready || !asset.image) continue;
      var x = worldToScreenX(f.x, focusX);
      var size = Math.max(20, Number(f.size) || 54);
      if (x < -size * 2 || x > visibleWorldWidth() + size * 2) continue;
      var age = Number(f.age) || 0;
      var floatSec = 2.0;
      var alpha = age <= floatSec ? 1 : Math.max(0, 1 - (age - floatSec) / 1.0);
      if (alpha <= 0) continue;
      ctx.save();
      ctx.translate(Math.round(x), Math.round(f.y));
      ctx.rotate(Number(f.rot) || 0);
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = false;
      var iw = asset.image.width;
      var ih = asset.image.height;
      var dw = size;
      var dh = size * ih / Math.max(1, iw);
      ctx.drawImage(asset.image, -dw * 0.5, -dh * 0.5, dw, dh);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 2026-10-09：乌鸦被吃掉的消失特效 —— 乌鸦位置闪一组放射线条 1 秒：
  // 线条向外扩张（r 由 core 驱动）+ 高频闪烁，表示乌鸦已经消失。
  function drawCrowVanish(focusX) {
    var fxs = cfg.crowVanishFx || [];
    if (!fxs.length) return;
    ctx.save();
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (var i = 0; i < fxs.length; i++) {
      var v = fxs[i];
      var x = worldToScreenX(v.x, focusX);
      var y = Number(v.y) || 0;
      if (x < -140 || x > visibleWorldWidth() + 140) continue;
      var pt = (Number(v.age) || 0) / (Number(v.life) || 1);
      if (pt >= 1) continue;
      // 高频闪烁（约 4 次/秒）+ 后半程整体减弱
      var blink = 0.45 + 0.55 * Math.abs(Math.sin(v.age * Math.PI * 8));
      var alpha = blink * (pt < 0.7 ? 1 : 1 - (pt - 0.7) / 0.3);
      var r0 = Math.max(2, Number(v.r) || 6);
      ctx.strokeStyle = '#f2f6ff';
      ctx.globalAlpha = alpha * 0.95;
      var rays = v.rays || [];
      for (var k = 0; k < rays.length; k++) {
        var ray = rays[k];
        var ca = Math.cos(ray.ang);
        var sa = Math.sin(ray.ang);
        var x1 = x + ca * r0;
        var y1 = y + sa * r0;
        var x2 = x + ca * (r0 + ray.len);
        var y2 = y + sa * ray.len + r0;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      // 中心一点亮斑收尾
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, 5 * (1 - pt) + 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawFoods(focusX) {
    var foods = cfg.runtimeLevel.foods || [];
    // 2026-12-07 广州关食物放大 1.32 倍（1.2×1.1）：视觉尺寸与 core 拾取半径同步缩放。
    // 按 cityId 判定（广州 18 个食物全为 gz_ 前缀；其他关 cityId 不同，尺寸恒为 64，完全不受影响）。
    var foodScale = (cfg.runtimeLevel && cfg.runtimeLevel.cityId === 'guangzhou') ? 1.32 : 1;
    for (var i = 0; i < foods.length; i++) {
      var food = foods[i];
      if (food.collected) continue;
      var x = worldToScreenX(food.x, focusX);
      if (x < -60 || x > visibleWorldWidth() + 60) continue;
      var y = food.y + Math.sin(nowSec() * 4 + food.x * 0.02) * 4;
      if ((food.skillItem || food.kind === 'golden_sweet_potato') && !lowEffects()) {
        var pulse = (balancedEffects() ? 0.42 : 0.58) + Math.sin(nowSec() * 6 + food.x * 0.01) * (balancedEffects() ? 0.12 : 0.18);
        ctx.save();
        ctx.globalAlpha = pulse;
        var glowArt = cachedGoldenGlow();
        ctx.drawImage(glowArt.canvas, x - 54, y - 54, 108, 108);
        ctx.restore();
      }
      // 薯王·黄金番薯磁力吸附：吸附本身由 core 的 updatePotatoMagnet 处理（薯王靠近即自动吸过来）。
      // 2026-10-09：移除原来的「紫薯色牵引线」视觉线索——用户要求磁吸时不要出现中间那条线。
      // [v178] 黄金番薯在所有关卡统一 64px：广州关食物整体放大 1.32 倍时，唯独动态生成的
      //        黄金番薯（golden_sweet_potato_route）会被一起放到 84.5px，跟其它关卡大小不一致。
      //        道具图标保持全局统一尺寸，只有普通食物吃 foodScale。
      var isGolden = !!(food.skillItem || food.kind === 'golden_sweet_potato');
      var fs = isGolden ? 64 : 64 * foodScale;
      ctx.drawImage(getFoodIcon(food.kind, cfg.foodArtAssets), Math.round(x - fs / 2), Math.round(y - fs / 2), fs, fs);
    }
  }

  function drawTongue(focusX) {
    var mouth = cfg.getMouthWorld();
    var player = cfg.player;
    // 2026-10-13 红线修复：变蛇期间一律不画玩法舌头。小青贪吃舌/回收舌状态若残留，
    // 会从蛇头拖出一条横穿屏幕的粉红线；蛇形自身有 realSnake 的动态蛇信，不需要这条。
    // [v2 修复] core 传来的 isSnakeFormActive 是布尔值（r.isSnakeFormActive = isSnakeFormActive()），
    // 旧写法按函数调用导致守卫从未生效（红线复现）。三种形状全免疫：snakeForm.active / 布尔 / 函数。
    if ((cfg.snakeForm && cfg.snakeForm.active) ||
        cfg.isSnakeFormActive === true ||
        (typeof cfg.isSnakeFormActive === 'function' && cfg.isSnakeFormActive())) return;
    // 2026-10-01 修订：小青伸舌够食物时，这条就是当前唯一的一根舌头 —— 画完直接返回，
    // 避免它和锚点绳同时出现（用户明确要求：一次只能有一根舌头）。
    if (cfg.greedyShotActive && cfg.greedyShot) {
      var gs = cfg.greedyShot;
      drawTongueCurve(
        { x: worldToScreenX(mouth.x, focusX), y: mouth.y },
        { x: worldToScreenX(gs.tipX, focusX), y: gs.tipY },
        false, 0.92
      );
      return;
    }
    if (player.attachIndex !== null) {
      var anchor = cfg.runtimeLevel.anchors[player.attachIndex];
      if (!anchor) { player.attachIndex = null; }
      else {
        var snapPulse = player.attachSnapTimer > 0 && player.attachSnapDuration > 0
          ? Math.sin((1 - player.attachSnapTimer / player.attachSnapDuration) * Math.PI) : 0;
        // 轻微弯曲：模拟真实绳子的摆荡形变（参考悬链线/鞭甩力学）：
        // 弯曲集中在活动端＝靠近角色一侧，向自由端(锚点)渐直；
        // 弯曲方向跟随摆荡方向（从左往右荡则曲面朝右），弯曲幅度随
        // 绳子长度与垂直落差增大而增大（越过阈值后更明显）。
        var adx = anchor.x - player.x, ady = anchor.y - player.y;
        var ad = Math.hypot(adx, ady) || 1;
        var atx = -ady / ad, aty = adx / ad;            // 绳子法向（vx>0 时指向右下）
        var tangentVel = (player.vx || 0) * atx + (player.vy || 0) * aty;
        var ropeLen = player.ropeLength || ad;
        // 角度阈值：绳子偏离垂直方向超过 22.5° 才开始有弯曲（垂直悬挂=直）
        var angleFromVert = Math.abs(Math.atan2(Math.abs(adx), Math.abs(ady))); // 0=垂直, π/2=水平
        var ANGLE_THRESHOLD = Math.PI / 8; // 22.5°
        // 角度因子：22.5°以下=0，22.5~60°从0渐增到1
        var angleF = clamp((angleFromVert - ANGLE_THRESHOLD) / (Math.PI / 3 - ANGLE_THRESHOLD), 0, 1);
        // 长度阈值：约 120px 起弯，300px 后趋于满
        var lenF = clamp((ropeLen - 120) / 180, 0, 1);
        // 高度阈值：锚点相对口腔的垂直落差，约 90px 起、240px 后趋于满
        var heightF = clamp((Math.abs(ady) - 90) / 150, 0, 1);
        // 三项同时满足时弯曲才出现：角度够偏+绳长够长+落差够大
        var threshF = angleF * lenF * (0.35 + 0.65 * heightF);
        var baseBend = 4;
        var swingBend = clamp((baseBend + Math.abs(tangentVel) * 0.06) * threshF, 0, 24);
        var dirSign = tangentVel >= 0 ? 1 : -1;
        var bendVecX = atx * dirSign, bendVecY = aty * dirSign;
        drawTongueSwinging(
          { x: worldToScreenX(mouth.x, focusX), y: mouth.y },
          { x: worldToScreenX(anchor.x, focusX), y: anchor.y },
          1, snapPulse, bendVecX, bendVecY, swingBend
        );
        return;
      }
    }
    var tfx = cfg.tongueFx;
    if (tfx.mode === 'extend' || tfx.mode === 'retract') {
      var prog = tfx.duration > 0 ? clamp(1 - tfx.timer / tfx.duration, 0, 1) : 1;
      var tipP = tfx.mode === 'extend' ? prog : 1 - prog;
      var tipX = lerp(mouth.x, tfx.targetX, tipP);
      var tipY = lerp(mouth.y, tfx.targetY, tipP);
      drawTongueCurve(
        { x: worldToScreenX(mouth.x, focusX), y: mouth.y },
        { x: worldToScreenX(tipX, focusX), y: tipY },
        tfx.mode === 'retract' || tfx.invert, 0.92
      );
    } else if (tfx.mode === 'limp') {
      var remain = tfx.duration > 0 ? clamp(tfx.timer / tfx.duration, 0, 1) : 0;
      var limpProgress = 1 - remain;
      var limpTipX = lerp(mouth.x, tfx.targetX, remain);
      var limpTipY = lerp(mouth.y, tfx.targetY, remain);
      drawTongueLimp(
        { x: worldToScreenX(mouth.x, focusX), y: mouth.y },
        { x: worldToScreenX(limpTipX, focusX), y: limpTipY },
        limpProgress, 0.28 + remain * 0.72
      );
    } else if (tfx.mode === 'rebound') {
      var prog2 = clamp(1 - tfx.timer / tfx.duration, 0, 1);
      var bounce = Math.sin(prog2 * Math.PI);
      var tipX2 = mouth.x + Math.sin(tfx.aimAngle || 0) * 22 * bounce;
      var tipY2 = mouth.y - Math.cos(tfx.aimAngle || 0) * 22 * bounce;
      drawTongueCurve(
        { x: worldToScreenX(mouth.x, focusX), y: mouth.y },
        { x: worldToScreenX(tipX2, focusX), y: tipY2 },
        false, 0.88
      );
    }
  }

  function adjustTongueStartPoint(start, end) {
    // 舌根向人物口腔内缩 2.4px。以舌头延伸方向的反方向位移，
    // 让所有旋转角度都能与精灵图上的粉色舌根自然重合。
    var dx = end.x - start.x, dy = end.y - start.y;
    var len = Math.hypot(dx, dy) || 1;
    var inset = 2.4;
    return { x: start.x - dx / len * inset, y: start.y - dy / len * inset };
  }

  function drawTongueStraightTapered(start, end, alpha, pulse) {
    alpha = alpha || 1; pulse = pulse || 0;
    start = adjustTongueStartPoint(start, end);
    var dx = end.x - start.x, dy = end.y - start.y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var st = tongueStyle();
    var fillColor = st.fill;
    var oS = (3.2 + pulse * 0.8) * st.w, oM = (2.0 + pulse * 0.3) * st.w, oE = (3.0 + pulse * 0.7) * st.w;

    function polyForWidths(w0, w1, w2) {
      return [
        { x: start.x + nx * w0, y: start.y + ny * w0 },
        { x: start.x + dx * 0.5 + nx * w1, y: start.y + dy * 0.5 + ny * w1 },
        { x: end.x + nx * w2, y: end.y + ny * w2 },
        { x: end.x - nx * w2, y: end.y - ny * w2 },
        { x: start.x + dx * 0.5 - nx * w1, y: start.y + dy * 0.5 - ny * w1 },
        { x: start.x - nx * w0, y: start.y - ny * w0 }
      ];
    }
    function tracePoly(points) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (var i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath();
    }

    var body = polyForWidths(oS, oM, oE);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fillColor;
    tracePoly(body);
    ctx.fill();
    if (st.outline) {                       // 薯王：黑描边，匹配立绘风格
      ctx.strokeStyle = st.outline; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      tracePoly(body); ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(start.x, start.y, (2.2 + pulse * 0.25) * st.cap, 0, Math.PI * 2);
    ctx.fill();

    if (pulse > 0.02) {
      ctx.strokeStyle = 'rgba(255,255,255,.38)';
      ctx.lineWidth = 0.8 + pulse * 0.55;
      ctx.beginPath(); ctx.arc(end.x, end.y, 5.5 + pulse * 4.5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(end.x, end.y, (2.6 + pulse * 0.7) * st.cap, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 轻微弯曲舌头——三次贝塞尔曲线，弯曲集中在靠近角色(根部)一侧、向锚点(自由端)渐直，
  // 模拟真实绳子摆荡时的形变：活动端滞后、弯曲量随长度/摆速增大（参考悬链线/鞭甩力学，
  // 弯曲集中于被甩动的固定端附近，自由端近似沿自身轨迹保持直向）。
  function drawTongueSwinging(start, end, alpha, pulse, bendVecX, bendVecY, bendAmount) {
    alpha = alpha || 1; pulse = pulse || 0;
    start = adjustTongueStartPoint(start, end);
    var st = tongueStyle();
    var fillColor = st.fill;
    var oS = (3.2 + pulse * 0.8) * st.w, oM = (2.0 + pulse * 0.3) * st.w, oE = (3.0 + pulse * 0.7) * st.w;
    // 控制点：P1 靠近根(0.22)取满偏移，P2 靠近自由端(0.62)取 0.35 倍偏移
    // → 弯曲集中于根部、向尖端渐直，整体仍指向锚点
    var p1x = lerp(start.x, end.x, 0.22) + bendVecX * bendAmount;
    var p1y = lerp(start.y, end.y, 0.22) + bendVecY * bendAmount;
    var p2x = lerp(start.x, end.x, 0.62) + bendVecX * bendAmount * 0.35;
    var p2y = lerp(start.y, end.y, 0.62) + bendVecY * bendAmount * 0.35;
    var SEG = 14, left = [], right = [];
    for (var i = 0; i <= SEG; i++) {
      var t = i / SEG, mt = 1 - t;
      var bx = mt*mt*mt*start.x + 3*mt*mt*t*p1x + 3*mt*t*t*p2x + t*t*t*end.x;
      var by = mt*mt*mt*start.y + 3*mt*mt*t*p1y + 3*mt*t*t*p2y + t*t*t*end.y;
      var dxv = 3*mt*mt*(p1x-start.x) + 6*mt*t*(p2x-p1x) + 3*t*t*(end.x-p2x);
      var dyv = 3*mt*mt*(p1y-start.y) + 6*mt*t*(p2y-p1y) + 3*t*t*(end.y-p2y);
      var dl = Math.hypot(dxv, dyv) || 1;
      var nX = -dyv / dl, nY = dxv / dl;
      var w = t < 0.5 ? lerp(oS, oM, t / 0.5) : lerp(oM, oE, (t - 0.5) / 0.5);
      left.push({ x: bx + nX * w, y: by + nY * w });
      right.push({ x: bx - nX * w, y: by - nY * w });
    }
    var poly = left.concat(right.reverse());
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (var j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
    ctx.closePath();
    ctx.fill();
    if (st.outline) {
      ctx.strokeStyle = st.outline; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (var j2 = 1; j2 < poly.length; j2++) ctx.lineTo(poly[j2].x, poly[j2].y);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(start.x, start.y, (2.2 + pulse * 0.25) * st.cap, 0, Math.PI * 2); ctx.fill();
    if (pulse > 0.02) {
      ctx.strokeStyle = 'rgba(255,255,255,.38)';
      ctx.lineWidth = 0.8 + pulse * 0.55;
      ctx.beginPath(); ctx.arc(end.x, end.y, 5.5 + pulse * 4.5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(end.x, end.y, (2.6 + pulse * 0.7) * st.cap, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 根据精灵帧索引与缩放/旋转，计算嘴部在屏幕上的坐标（复用 sprite_manifest 的 mouthAnchors）。
  // 把 mouthAnchors 沿径向向帧中心内移一点，避免舌头从头顶/额头出来。
  function getDemoMouthPosition(cx, cy, frameIndex, scale, rot) {
    scale = scale || 1; rot = rot || 0;
    var m = (cfg.sprite && cfg.sprite.manifest) || {};
    var fw = m.logicalFrameWidth || m.frameWidth || 128;
    var fh = m.logicalFrameHeight || m.frameHeight || 128;
    var anchors = m.mouthAnchors || [];
    var count = m.frameCount || 24;
    frameIndex = ((Math.round(frameIndex) % count) + count) % count;
    var raw = anchors[frameIndex] || { x: fw * 0.5, y: fh * 0.24 };
    var centerX = fw * 0.5, centerY = fh * 0.5;
    var vx = raw.x - centerX, vy = raw.y - centerY;
    var dist = Math.hypot(vx, vy) || 1;
    // 教学动图「人物在下、舌头在上」，舌头起点必须精确落在嘴部开口处。
    // 用极小的内缩（4px）避免贴到精灵边缘像素，同时保留 mouthAnchors 校准的嘴部朝向。
    var inset = 4;
    var ratio = Math.max(0, (dist - inset) / dist);
    var anchor = { x: centerX + vx * ratio, y: centerY + vy * ratio };
    var dx = (anchor.x - centerX) * scale;
    var dy = (anchor.y - centerY) * scale;
    if (rot !== 0) {
      var c = Math.cos(rot), s = Math.sin(rot);
      return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
    }
    return { x: cx + dx, y: cy + dy };
  }

  function drawTongueLimp(start, end, progress, alpha) {
    progress = clamp(progress || 0, 0, 1); alpha = alpha === undefined ? 1 : alpha;
    start = adjustTongueStartPoint(start, end);
    var dx = end.x - start.x, dy = end.y - start.y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var sway = Math.min(52, len * 0.24 + 12) * (0.85 + progress * 0.35);
    var sag = Math.min(58, 16 + len * 0.12 + progress * 28);
    var cp1 = { x: start.x + dx * 0.28 + nx * sway, y: start.y + dy * 0.28 + ny * sway + sag * 0.35 };
    var cp2 = { x: start.x + dx * 0.68 - nx * sway, y: start.y + dy * 0.68 - ny * sway + sag };
    var st = tongueStyle();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, end.x, end.y);
    if (st.outline) { ctx.strokeStyle = st.outline; ctx.lineWidth = (3.0 - progress * 0.5) * st.w + 1.5; ctx.stroke(); }
    ctx.strokeStyle = st.fill; ctx.lineWidth = (3.0 - progress * 0.5) * st.w;
    ctx.stroke();
    ctx.fillStyle = st.fill;
    ctx.beginPath(); ctx.arc(start.x, start.y, 1.9 * st.cap, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(end.x, end.y + progress * 4, 3.0 * st.cap, 2.0 * st.cap, progress * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawTongueCurve(start, end, invert, alpha) {
    invert = invert || false; alpha = alpha === undefined ? 1 : alpha;
    start = adjustTongueStartPoint(start, end);
    var dx = end.x - start.x, dy = end.y - start.y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var sway = Math.min(34, len * 0.18 + 8);
    var sign = invert ? -1 : 1;
    var cp1 = { x: start.x + dx * 0.30 + nx * sway * sign, y: start.y + dy * 0.30 + ny * sway * sign };
    var cp2 = { x: start.x + dx * 0.72 - nx * sway * sign, y: start.y + dy * 0.72 - ny * sway * sign };
    var st = tongueStyle();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, end.x, end.y);
    if (st.outline) { ctx.strokeStyle = st.outline; ctx.lineWidth = 3.6 * st.w + 1.5; ctx.stroke(); }
    ctx.strokeStyle = st.fill; ctx.lineWidth = 3.6 * st.w;
    ctx.stroke();
    ctx.fillStyle = st.fill;
    ctx.beginPath(); ctx.arc(start.x, start.y, 2.0 * st.cap, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(end.x, end.y, 3.0 * st.cap, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawTutorialTargetGuides(focusX) {
    var state = cfg.tutorialFlow || {};
    var task = state.currentTask || {};
    if (!cfg.player || !cfg.isTutorialStage()) return;
    var tutorialGuideActive = state.phase === 'active' || state.phase === 'observe';
    if (!(cfg.player.tapGuideTimer > 0) && !tutorialGuideActive) return;
    var target = null;
    if ((cfg.player.tapGuideTimer || 0) > 0 && cfg.runtimeLevel.anchors[cfg.player.tapGuideIndex]) {
      var tapAnchor = cfg.runtimeLevel.anchors[cfg.player.tapGuideIndex];
      target = { x: tapAnchor.x, y: tapAnchor.y, r: 25 };
    } else if (task.id === 'auto_target' && ((state.tapGuideTimer || 0) > 0 || cfg.player.pressOpenTimer > 0)) {
      var idx = Number(state.tapGuideIndex);
      if (!isFinite(idx) || !cfg.runtimeLevel.anchors[idx]) {
        var cand = cfg.getAnchorCandidate(); idx = cand ? cand.index : -1;
      }
      if (idx >= 0 && cfg.runtimeLevel.anchors[idx]) {
        var anchor = cfg.runtimeLevel.anchors[idx]; target = { x: anchor.x, y: anchor.y, r: 25 };
      }
    } else if (task.id === 'props') {
      var routeStep = Math.max(0, Number(state.propRouteStep) || 0);
      var walls = cfg.runtimeLevel.walls || [], bumpers = cfg.runtimeLevel.bumpers || [], anchors = cfg.runtimeLevel.anchors || [];
      var springId = String(cfg.runtimeLevel.tutorialRouteSpringId || 'tutorial_spring');
      var hazardId = String(cfg.runtimeLevel.tutorialRouteHazardId || 'tutorial_hazard');
      var anchorId = String(cfg.runtimeLevel.tutorialRouteAnchorId || 'a3');
      if (routeStep <= 0) {
        for (var wi = 0; wi < walls.length && !target; wi++) if (String(walls[wi].id || '') === springId && !walls[wi].removed) target = { x: walls[wi].x + walls[wi].w * 0.5, y: walls[wi].y + walls[wi].h * 0.5, r: Math.max(28, Math.min(64, Math.max(walls[wi].w, walls[wi].h) * 0.42)) };
      } else if (routeStep === 1) {
        for (var bi = 0; bi < bumpers.length && !target; bi++) if (String(bumpers[bi].id || '') === hazardId) target = { x: bumpers[bi].x, y: bumpers[bi].y, r: bumpers[bi].r + 12 };
      } else {
        for (var ai = 0; ai < anchors.length && !target; ai++) if (String(anchors[ai].id || '') === anchorId) target = { x: anchors[ai].x, y: anchors[ai].y, r: 27 };
      }
    }
    if (!target) return;
    var px = worldToScreenX(cfg.player.x, focusX), py = cfg.player.y;
    var tx = worldToScreenX(target.x, focusX), ty = target.y;
    ctx.save();
    ctx.globalAlpha = 0.74 + Math.sin(nowSec() * 8) * 0.20;
    ctx.strokeStyle = '#ff4f67'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(tx, ty, target.r + Math.sin(nowSec() * 7) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // 2026-10-13 用户反馈：原版 7 团横向铺开（ox -34→+36）看着像「往左右两侧喷」。
  // 改为「团簇 + 柔边径向渐变」的云雾：云团聚拢在人物下方、彼此重叠，
  // 缓慢上浮 + 膨胀 + 极轻横向漂移，边缘用 radial gradient 化开成雾，整体像一朵蓬松的云。
  function drawMistPuff(px, py, r, alpha, warm) {
    var outerR = r * 1.75;
    var grad = ctx.createRadialGradient(px, py, r * 0.08, px, py, outerR);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.42, warm ? 'rgba(238,246,255,0.46)' : 'rgba(255,255,255,0.46)');
    grad.addColorStop(1, 'rgba(224,238,255,0)');
    ctx.fillStyle = grad;
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(px, py, outerR, 0, Math.PI * 2); ctx.fill();
  }

  function drawSnakeMaidCloudFart(focusX, player, progress) {
    var cx = worldToScreenX(player.x, focusX);
    var cy = player.y + player.r * 0.5;
    var t = nowSec();
    // 云团按「下-中-上」三层叠成团簇：底层撑起云体，中层向两侧自然蓬开（幅度收敛、彼此重叠），
    // 顶层蓬松；两翼（左右最外）最淡最柔，只作云雾轮廓，不再有「往两侧喷射」的实心球。
    var puffs = [
      { ox: -13, oy: 21, base: 15, seed: 0.4 },   // 底层·左
      { ox: 13, oy: 22, base: 15, seed: 1.1 },    // 底层·右
      { ox: -26, oy: 14, base: 14, seed: 1.8 },   // 中层·左（自然蓬开）
      { ox: 26, oy: 15, base: 14, seed: 2.5 },    // 中层·右
      { ox: 0, oy: 12, base: 18, seed: 3.2 },     // 中层·中（云体核心）
      { ox: -16, oy: 4, base: 12, seed: 3.9 },    // 顶层·左
      { ox: 15, oy: 5, base: 12, seed: 4.6 },     // 顶层·右
      { ox: -36, oy: 13, base: 13, seed: 5.3 },   // 两翼柔雾·左
      { ox: 36, oy: 14, base: 13, seed: 6.0 }     // 两翼柔雾·右
    ];
    ctx.save();
    for (var i = 0; i < puffs.length; i++) {
      var pf = puffs[i];
      var local = clamp(progress * 1.25 - i * 0.05, 0, 1);
      if (local <= 0) continue;
      var rise = local * 19;                                  // 云缓缓往上托
      var sway = Math.sin(t * 1.35 + pf.seed) * 3;            // 极轻横向漂移（不再左右甩）
      var r = pf.base * (0.6 + local * 0.8);                  // 慢慢蓬松开
      var edge = (pf.ox <= -36 || pf.ox >= 36) ? 0.55 : 1;    // 两翼更淡，做云雾柔边
      var a = (local < 0.25 ? local / 0.25 : Math.max(0, 1 - (local - 0.25) / 0.75)) * 0.82 * edge;
      drawMistPuff(cx + pf.ox + sway, cy + pf.oy - rise, r, a, i % 2 === 0);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawFartBurst(focusX) {
    var player = cfg.player;
    if (!player || !(player.fartTimer > 0)) return;
    // 蛇娘走独立的白云分支（整段放屁时长都要有云，不能只用旧的 0.48s 窗口）。
    if (cfg.activeSkinId === 'bainiangzi' || cfg.activeSkinId === 'xiaoqing') {
      var fxTotal = (Number(player.fartBoostDuration) || 0.62) + 0.18;
      drawSnakeMaidCloudFart(focusX, player, clamp(1 - player.fartTimer / fxTotal, 0, 1));
      return;
    }
    var progress = clamp(1 - player.fartTimer / 0.48, 0, 1);
    var boostAngle = clamp(Number(player.fartBoostAngle) || 0, -Math.PI / 4, Math.PI / 4);
    var exhaustX = -Math.sin(boostAngle);
    var exhaustY = Math.cos(boostAngle);
    var sideX = -exhaustY;
    var sideY = exhaustX;
    var baseX = worldToScreenX(player.x, focusX) + exhaustX * 28;
    var baseY = player.y + exhaustY * 28;
    ctx.save();
    for (var i = 0; i < 5; i++) {
      var local = clamp(progress * 1.25 - i * 0.12, 0, 1);
      if (local <= 0) continue;
      var distance = i * 14 + local * 22;
      var wobble = Math.sin(nowSec() * 9 + i) * 4;
      var puffX = baseX + exhaustX * distance + sideX * wobble;
      var puffY = baseY + exhaustY * distance + sideY * wobble;
      var r = 7 + i * 2 + local * 5;
      ctx.globalAlpha = (1 - local) * 0.72;
      ctx.fillStyle = i % 2 ? '#c8d477' : '#9fc66c';
      ctx.beginPath(); ctx.arc(puffX, puffY, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function getActiveSkinVisual() {
    var skin = cfg.activeSkin || {};
    if (!skin.id) skin = { id: 'classic', name: '阿蜥', accentA: '#6ef0a7', accentB: '#53b76d', accentC: '#d8ff85' };
    return skin;
  }

  // —— 2026-10-05 用户要求：薯王两处绘制缩放（只影响视觉，不影响碰撞/舌长等几何）——
  // 360 图（挂锚点/瞄准/吐舌回收的空中姿态）绘制时缩小为 90%。
  // 2026-10-10 用户要求：在 90% 基础上再缩 3% → 0.90 × 0.97 = 0.873。
  // 2026-12-07 用户要求：薯王整体缩小为 0.95 倍 → 0.873 × 0.95 = 0.829。
  //   ⚠️ 改这里必须同步 core 的 getMouthWorld() mouthK（potato 分支），否则舌根会缩进球里/飘出体外。
  function skin360DrawScale() {
    var skin = getActiveSkinVisual();
    return skin && skin.id === 'potato' ? 0.829 : 1;
  }
  // 翻滚图（平时滚动的团身球）绘制缩放。
  // 2026-10-05 晚（定稿）：薯王 1.3 倍 —— 视觉球径约 103px，比经典阿蜥(87px)大 18%、与蝠侠(104px)相当。
  // （历程 1.5 偏大 → 0.85 偏小 → 2.0 过大 → 1.4 仍略胖 → 1.3 定稿）
  // 蝠侠保持 1.2 倍。蝠侠的团身球还出现在死亡/放屁/空中(无360表回curl)分支，均乘本 helper 保持一致。
  function skinCurlDrawScale() {
    var skin = getActiveSkinVisual();
    if (!skin) return 1;
    // [2026-12-07] 薯王整体缩小为 0.95 倍：1.3 → 1.235（翻滚团身球）。
    if (skin.id === 'potato') return 1.235;
    if (skin.id === 'bat') return 1.2;
    // [2026-10-16] 白娘子团身球偏小：帧内容 142×120（扁形）、填充率最低，目检约为经典阿蜥的 75%
    //   → 绘制端放大 1.3 倍对齐经典阿蜥。素材端不能放大：最大帧已 142 / 160 格，再放大即越格串帧。
    // [2026-10-17 晚] 白娘子翻滚缩小约 5%（1.3 -> 1.235）。
    if (skin.id === 'bainiangzi') return 1.235;
    // [2026-10-17] 小青翻滚图比照白娘子大小：两表内容宽几乎一致（141 vs 142），
    //   白娘子有 1.3 补偿、小青没有导致屏上偏小 → 同给 1.3。
    if (skin.id === 'xiaoqing') return 1.3;
    return 1;
  }

  // [2026-10-17] 白娘子/小青放屁图调大 ~15%（此前沿用 2026-09-29 全皮肤 0.90 缩小，蛇娘专属图显小）。
  //   仅影响放屁姿态图，其余皮肤保持 1（即维持原 0.90）。
  function skinFartDrawScale() {
    var skin = getActiveSkinVisual();
    if (!skin) return 1;
    if (skin.id === 'bainiangzi' || skin.id === 'xiaoqing') return 1.15;
    return 1;
  }

  // 2026-10-09：过关（victory）表皮肤专属绘制缩放。图集内容已顶满 fit 高度，
  // 放大只能在绘制端做（改图会越格串帧）。薯王「放大一些些」= 1.15；
  // 蝠侠过关用滑翔图（16:29 用户要求）：2026-10-09 先缩到 0.5（实测偏小），
  // 2026-10-10 用户要求「放大些」→ 0.85（过关分支 0.62×0.85≈0.53，接近空中滑翔的观感）。
  function skinVictoryDrawScale() {
    var skin = getActiveSkinVisual();
    if (!skin) return 1;
    // [2026-12-07] 薯王整体缩小为 0.95 倍：1.15 → 1.0925（过关姿态）。
    if (skin.id === 'potato') return 1.0925;
    if (skin.id === 'bat') return 0.85;
    return 1;
  }

  // 2026-10-10 用户要求：蝠侠滑翔时的飞行图片太大 → 单独缩小。
  // 与 skinVictoryDrawScale 分开：过关画面（victory）与游玩中滑翔（glide）尺寸需求不同，
  // 不要互相牵连。bat 0.72 → 实际绘制 0.62 × 0.72 ≈ 0.45（约 28% 更小）。
  function skinGlideDrawScale() {
    var skin = getActiveSkinVisual();
    if (!skin) return 1;
    if (skin.id === 'bat') return 0.72;
    return 1;
  }

  // 2026-10-05 薯王：舌头＝从「头顶尖」伸出的一根紫薯色细线（用户要求「和外皮一样的颜色」）。
  // 薯王立绘整体是粗黑描边风格，所以这根线也带一层黑描边，才和身体画风一致。
  // 其它皮肤保持经典粉色舌头。w = 线宽系数（1 = 经典）。
  function tongueStyle() {
    var skin = getActiveSkinVisual();
    if (skin && skin.id === 'potato') {
      return { fill: '#c84860', outline: '#1a1016', w: 0.5, cap: 0.62 };
    }
    return { fill: '#ff6fa9', outline: null, w: 1, cap: 1 };
  }

  // 2026-09-30：改为数据驱动 —— 任何在 cfg.skinSpriteAssets 里登记过的皮肤自动走自己的美术，
  // 不必再为新皮肤加 if (id === 'xxx')。素材走 res_skins 分包按需解码，未 ready 时回退主精灵。
  function getSkinSpriteAsset(skinId) {
    var assets = cfg.skinSpriteAssets;
    if (!skinId || !assets) return null;
    var asset = assets[skinId];
    return (asset && asset.ready && !asset.failed) ? asset : null;
  }
  function getActiveSkinSpriteSource() {
    var skin = getActiveSkinVisual();
    var asset = getSkinSpriteAsset(skin && skin.id);
    if (asset) {
      return {
        asset: asset,
        manifest: (cfg.skinSpriteManifests && cfg.skinSpriteManifests[skin.id]) || (cfg.sprite && cfg.sprite.manifest) || {}
      };
    }
    return { asset: cfg.sprite, manifest: (cfg.sprite && cfg.sprite.manifest) || {} };
  }

  function getActiveAuxSpriteSource(kind, fallbackAsset, fallbackConfig) {
    var skin = getActiveSkinVisual();
    if (skin && skin.id) {
      var assets = cfg.skinAuxSpriteAssets && cfg.skinAuxSpriteAssets[skin.id];
      var configs = cfg.skinAuxConfigs && cfg.skinAuxConfigs[skin.id];
      var asset = assets && assets[kind];
      var config = configs && configs[kind];
      if (asset && asset.ready && !asset.failed && config) return { asset: asset, config: config, custom: true };
    }
    return { asset: fallbackAsset, config: fallbackConfig || {}, custom: false };
  }

  function drawSkinEmblem(type, size) {
    size = size || 14;
    ctx.save();
    if (type === 'crow_warning') {
      ctx.strokeStyle = '#101521'; ctx.lineWidth = Math.max(1.6, size * 0.12);
      for (var i = -1; i <= 1; i += 2) {
        ctx.beginPath(); ctx.moveTo(i * size * 0.75, -size * 0.15); ctx.lineTo(i * size * 0.22, size * 0.10); ctx.lineTo(i * size * 0.58, size * 0.55); ctx.stroke();
      }
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-size * 0.28, -size * 0.08, size * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(size * 0.28, -size * 0.08, size * 0.16, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'vertical_rebound') {
      ctx.fillStyle = '#f4d35e';
      ctx.beginPath(); ctx.moveTo(0, -size * 0.70); ctx.lineTo(size * 0.18, -size * 0.15); ctx.lineTo(size * 0.72, -size * 0.12); ctx.lineTo(size * 0.26, size * 0.18); ctx.lineTo(size * 0.42, size * 0.72); ctx.lineTo(0, size * 0.35); ctx.lineTo(-size * 0.42, size * 0.72); ctx.lineTo(-size * 0.26, size * 0.18); ctx.lineTo(-size * 0.72, -size * 0.12); ctx.lineTo(-size * 0.18, -size * 0.15); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#111722'; ctx.lineWidth = Math.max(1.6, size * 0.10); ctx.stroke();
    } else if (type === 'golden_phase') {
      ctx.fillStyle = '#79d65b'; ctx.beginPath(); ctx.ellipse(-size * 0.18, -size * 0.28, size * 0.25, size * 0.40, -0.55, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(size * 0.18, -size * 0.28, size * 0.25, size * 0.40, 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffbe55'; ctx.beginPath(); ctx.ellipse(0, 0, size * 0.46, size * 0.58, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#93511f'; ctx.lineWidth = Math.max(1.6, size * 0.10); ctx.stroke();
    } else if (type === 'flood_fountain') {
      // 白娘子·水漫金山：一朵向上喷起的大水柱（三股水箭 + 水花底座）
      ctx.strokeStyle = '#8fc9ff'; ctx.lineWidth = Math.max(1.6, size * 0.13); ctx.lineCap = 'round';
      for (var wj = -1; wj <= 1; wj++) {
        ctx.beginPath();
        ctx.moveTo(wj * size * 0.34, size * 0.52);
        ctx.quadraticCurveTo(wj * size * 0.46, -size * 0.10, wj * size * 0.20, -size * 0.74);
        ctx.stroke();
      }
      ctx.fillStyle = '#eaf6ff';
      ctx.beginPath(); ctx.ellipse(0, size * 0.62, size * 0.66, size * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3f7fbf'; ctx.lineWidth = Math.max(1.4, size * 0.09); ctx.stroke();
    } else if (type === 'greedy_tongue') {
      // 小青·超级贪吃：一条向外探出的长舌 + 舌尖卷住的小圆点
      ctx.strokeStyle = '#2f9e63'; ctx.lineWidth = Math.max(1.8, size * 0.16); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-size * 0.66, -size * 0.42);
      ctx.quadraticCurveTo(size * 0.06, -size * 0.10, size * 0.62, size * 0.30);
      ctx.stroke();
      ctx.fillStyle = '#7ce0a8';
      ctx.beginPath(); ctx.arc(size * 0.62, size * 0.30, size * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1f6f45'; ctx.lineWidth = Math.max(1.2, size * 0.08); ctx.stroke();
    }
    ctx.restore();
  }

  function drawSkinCostumeOverlay(visual, x, y) {
    var skin = getActiveSkinVisual();
    if (!skin || skin.id === 'classic') return;
    // 2026-09-29 用户要求：有完整专属美术的皮肤不再叠加矢量兜底装扮（蛛侠的红蓝兜底已移除）。
    // 现扩展到蛛侠 / 白娘子 / 小青 —— 四套美术（360/蜷缩/胜利/放屁）齐全，兜底层只会画蛇添足。
    // 素材尚在解码时也直接跳过，避免短暂闪出兜底色块。
    if (cfg.skinSpriteAssets && cfg.skinSpriteAssets[skin.id]) return;
    // 2026-10-05 蝠侠：已有专属翻滚/滑翔美术（SKIN_AUX_SPECS），同样不再叠加矢量兜底装扮
    // （此前空中姿态会在经典阿蜥身上再画一层矢量蝙蝠，正是「替代图」残留）。
    if (cfg.skinAuxConfigs && cfg.skinAuxConfigs[skin.id]) return;
    var mode = visual && visual.mode ? visual.mode : 'sprite';
    var scale = visual && visual.scale ? visual.scale : 0.6;
    var rot = 0;
    if (mode === 'curl') rot = Number(visual.curlRotationOffset) || 0;
    else rot = Number(visual.spriteRotationOffset) || 0;
    if (mode === 'victory') scale = 0.72;
    if (mode === 'dizzy') scale = Math.max(scale, 0.60);
    if (cfg.player && (Number(cfg.player.fartTimer) || 0) > 0) rot = 0;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(rot);
    ctx.globalAlpha *= 0.88;
    if (mode === 'curl') {
      var rr = 24 + scale * 7;
      ctx.fillStyle = skin.accentA || '#f25353'; ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = skin.accentB || '#3259ff'; ctx.beginPath(); ctx.arc(0, rr * 0.15, rr * 0.78, 0, Math.PI); ctx.fill();
      ctx.strokeStyle = 'rgba(12,14,20,.55)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, rr * 0.96, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.translate(0, -3); drawSkinEmblem(skin.abilityType, 12 + scale * 3); ctx.restore();
      ctx.restore();
      return;
    }
    ctx.scale(scale, scale);
    if (skin.id === 'bat') {
      ctx.fillStyle = 'rgba(31,36,48,.92)'; ctx.beginPath(); ctx.ellipse(0, 6, 31, 28, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(19,22,32,.74)'; ctx.beginPath(); ctx.moveTo(-28, -6); ctx.quadraticCurveTo(0, 44, 28, -6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(139,148,168,.62)'; ctx.beginPath(); ctx.ellipse(0, -18, 22, 16, 0, 0, Math.PI * 2); ctx.fill();
    } else if (skin.id === 'potato') {
      ctx.fillStyle = 'rgba(255,125,58,.92)'; ctx.beginPath(); ctx.ellipse(0, 4, 31, 28, -0.10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,190,85,.78)'; ctx.beginPath(); ctx.ellipse(2, 0, 22, 18, -0.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(121,214,91,.88)'; ctx.beginPath(); ctx.ellipse(-9, -28, 8, 14, -0.55, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.ellipse(8, -27, 8, 14, 0.55, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save(); ctx.translate(0, skin.id === 'bat' ? 0 : -1); drawSkinEmblem(skin.abilityType, 13); ctx.restore();
    ctx.restore();
  }

  function drawSkinPreviewAvatar(card, cx, cy, scale) {
    scale = scale || 1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#5fd569'; ctx.beginPath(); ctx.ellipse(0, 7, 33, 29, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#72eb77'; ctx.beginPath(); ctx.ellipse(0, -12, 24, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-10, -14, 4.6, 0, Math.PI * 2); ctx.arc(10, -14, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#18211c'; ctx.beginPath(); ctx.arc(-10, -14, 2.2, 0, Math.PI * 2); ctx.arc(10, -14, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff8aa3'; ctx.beginPath(); ctx.ellipse(0, -2, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
    if (card && card.id !== 'classic') {
      var pseudoVisual = { mode: 'sprite', scale: 1.0, spriteRotationOffset: 0 };
      var previousSkin = cfg.activeSkin;
      cfg.activeSkin = card;
      drawSkinCostumeOverlay(pseudoVisual, 0, 3);
      cfg.activeSkin = previousSkin;
    }
    ctx.restore();
  }

  // 2026-09-30 v4：侧卡缩略图优先使用该皮肤**自己的精灵美术**（蛛侠 / 白娘子 / 小青）。
  // 素材在 res_skins 分包里按需解码，未就绪时返回 false 由调用方回退通用头像。
  // 装进与普通头像相同尺寸的预览槽后再绘制，保证外接框一致。
  // 背景：有专属美术的皮肤 drawSkinCostumeOverlay 直接 return，
  // 若不特判，它们侧卡会退回通用绿身 → 和经典阿蜥长得一模一样。
  // 返回 true 表示已按专属美术绘制；false 时由调用方回退到通用头像。
  function drawSkinOwnSpritePreview(card, cx, cy, boxW, boxH) {
    if (!card) return false;
    // 关键：必须查 cfg.skinSpriteAssets[card.id] 本身。
    // 不能用 getActiveSkinSpriteSource() 的结果 —— 它会对没有专属精灵的皮肤**回退到主精灵**
    // （cfg.sprite 恒 ready），那样蝠侠/番薯侠会把阿蜥的精灵图当自己的缩略图。
    var own = cfg.skinSpriteAssets && cfg.skinSpriteAssets[card.id];
    if (!own || !own.ready || own.failed) {
      // 2026-10-05：无 360 表但有专属翻滚表的皮肤（bat）→ 用翻滚表第 0 帧当头像，
      // 立绘解码间隙也不回落成通用绿色小人（那也是一张「替代图」）。
      var auxAssets = cfg.skinAuxSpriteAssets && cfg.skinAuxSpriteAssets[card.id];
      var auxCfgs = cfg.skinAuxConfigs && cfg.skinAuxConfigs[card.id];
      var curlA = auxAssets && auxAssets.curl, curlC = auxCfgs && auxCfgs.curl;
      if (!(curlA && curlA.ready && !curlA.failed && curlC)) return false;
      var cfw = Number(curlC.frameWidth) || 160, cfh = Number(curlC.frameHeight) || 160;
      var clw = Number(curlC.logicalFrameWidth) || 115.2, clh = Number(curlC.logicalFrameHeight) || 115.2;
      var ck = Math.min(boxW / clw, boxH / clh);
      if (!(ck > 0.0001)) return false;
      ctx.drawImage(curlA.image, 0, 0, cfw, cfh, cx - clw * ck * 0.5, cy - clh * ck * 0.5, clw * ck, clh * ck);
      return true;
    }
    var manifest = (cfg.skinSpriteManifests && cfg.skinSpriteManifests[card.id]) || {};
    var lw = Number(manifest.logicalFrameWidth) || Number(manifest.frameWidth) || 128;
    var lh = Number(manifest.logicalFrameHeight) || Number(manifest.frameHeight) || 128;
    var k = Math.min(boxW / lw, boxH / lh);
    if (!(k > 0.0001)) return false;
    var previousSkin = cfg.activeSkin;
    try {
      cfg.activeSkin = card;
      // frame 0：蛛侠 360 表里正对镜头的一帧，适合当头像。
      drawSpriteFrame(0, cx, cy, k, 0, null);
    } catch (e) { cfg.activeSkin = previousSkin; return false; }
    cfg.activeSkin = previousSkin;
    return true;
  }

  // 2026-09-30 用户要求：皮肤面板改用「正面站姿图」表示角色（不再播 360° 旋转 / 翻滚预览）。
  //   · classic → 开机动图（assets/sprites/axi_warmup_40f_160.png，40 帧循环播放）
  //   · 其余     → 一张正面站姿 PNG（蛛侠/蝠侠/薯王 = 首页图去背；白娘子/小青 = 人物设定稿正面去背）
  // 所有立绘都由「内容高度」归一，因此面板里每个皮肤看起来一样大 —— 这是用户反复提过的点。
  var PORTRAIT_CONTENT_FILL = 0.9375;   // 立绘画布里内容高占比（300 / 320）
  var WARMUP_CONTENT_H = 124;           // 开机动图里「站姿」的内容高（帧 160 内实测；取常见站姿帧 122~128 的中位）
  // [v329] 未获得皮肤黑白化：用 'saturation' 混合把矩形内已画像素去饱和（饱和度 0 = 灰度）。
  //   只作用于传入矩形内的现有内容（保留明度层次）；若个别机型不支持该混合模式，
  //   会退化为覆盖一层中性灰 —— 视觉上仍是「未获得 = 变灰」，不会画错层或白屏。
  function skinDesaturateBox(x, y, w, h) {
    ctx.save();
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#808080';
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  // [v331] 皮肤立绘剪影层缓存（用户要求：发光/闪白必须只作用于人物剪影，不能出现方块）。
  //   按皮肤 id 缓存两张离屏图（以图片对象引用校验，热更换图自动重建）：
  //   · sil   = 人物 alpha 形状的纯白层（source-in 白填充）→ 供「轮廓发光」与「闪白盖线条」；
  //   · desat = 人物形状的灰度版（saturation 去饱和 + destination-in 用原图 alpha 裁形）→ 供黑白化。
  //   全部在离屏画布里合成，透明区域不会在主画布留下矩形灰块/白块。
  //   classic 走 warmup 动图无静态源，恒拥有也用不到，返回 null 走原逻辑。
  var _skinPortraitLayerCache = Object.create(null);
  function getSkinPortraitLayers(card) {
    if (!card) return null;
    var own = cfg.skinPortraitAssets && cfg.skinPortraitAssets[card.id];
    if (!own || !own.ready || own.failed || !own.image) return null;
    var img = own.image;
    var iw = Number(img.width) || 0, ih = Number(img.height) || 0;
    if (!(iw > 0 && ih > 0)) return null;
    var cache = _skinPortraitLayerCache[card.id];
    if (cache && cache.img === img) return cache;
    try {
      // [v340 云测优化] 剪影/灰度层按 640px 长边封顶降采样：面板立绘显示尺寸 ~300px 高，
      //   640 已是 2 倍超采样，肉眼无差；但一张 1024×1024 原图的两张离屏层要吃 ~8MB 位图，
      //   6 张皮肤全开 = 峰值省 ~30MB+，且 iOS 上位图内存直接计入进程内存峰值。
      var SIL_MAX_SIDE = 640;
      var silK = Math.min(1, SIL_MAX_SIDE / Math.max(iw, ih));
      var silW = Math.max(1, Math.round(iw * silK));
      var silH = Math.max(1, Math.round(ih * silK));
      var cvS = createOffscreenCanvas();
      cvS.width = silW; cvS.height = silH;
      var sc = cvS.getContext ? cvS.getContext('2d') : null;
      if (!sc) return null;
      sc.drawImage(img, 0, 0, silW, silH);
      sc.globalCompositeOperation = 'source-in';
      sc.fillStyle = '#ffffff';
      sc.fillRect(0, 0, silW, silH);
      var cvD = createOffscreenCanvas();
      cvD.width = silW; cvD.height = silH;
      var dc = cvD.getContext ? cvD.getContext('2d') : null;
      if (!dc) return null;
      dc.drawImage(img, 0, 0, silW, silH);
      dc.globalCompositeOperation = 'saturation';
      dc.fillStyle = '#808080';
      dc.fillRect(0, 0, silW, silH);
      dc.globalCompositeOperation = 'destination-in';
      dc.drawImage(img, 0, 0, silW, silH);   // 用原图 alpha 裁掉人物以外的灰块
      dc.globalCompositeOperation = 'source-over';
      cache = { img: img, sil: cvS, desat: cvD, iw: silW, ih: silH };
      _skinPortraitLayerCache[card.id] = cache;
      return cache;
    } catch (eSilLayer) { return null; }
  }

  // [v331] 人物形状黑白化：直接画灰度剪影缓存（与 drawSkinPortrait 同一套几何公式，逐像素对齐）。
  //   缓存未就绪（立绘未解码）时返回 false，调用方保持彩色一帧即可——绝不退化成矩形灰块。
  function drawSkinDesatPortrait(card, cx, cy, boxW, boxH) {
    var L = getSkinPortraitLayers(card);
    if (!L) return false;
    var kk = Math.min(boxW / L.iw, boxH / L.ih);
    if (!(kk > 0.0001)) return false;
    ctx.drawImage(L.desat, cx - L.iw * kk * 0.5, cy - L.ih * kk * 0.5, L.iw * kk, L.ih * kk);
    return true;
  }

  function drawSkinPortrait(card, cx, cy, boxW, boxH) {
    if (!card) return false;
    boxW = Math.max(1, Number(boxW) || 1);
    boxH = Math.max(1, Number(boxH) || 1);
    if (card.id === 'classic') {
      var spr = cfg.warmupSprite;
      var wc = cfg.warmupConfig || {};
      if (!spr || !spr.ready || !spr.image) return false;
      var fw = Number(wc.frameWidth) || 160;
      var fh = Number(wc.frameHeight) || 160;
      var count = Math.max(1, Number(wc.frameCount) || 40);
      var cols = Math.max(1, Number(wc.columns) || 8);
      var fps = Math.max(1, Number(wc.fps) || 8);
      var frame = Math.floor(nowSec() * fps) % count;
      // 只按「内容高度」归一：帧左上角有透明留白，按帧高缩放会让阿蜥明显比别的皮肤小一圈。
      var k = (boxH * PORTRAIT_CONTENT_FILL) / WARMUP_CONTENT_H;
      var dw = fw * k, dh = fh * k;
      ctx.drawImage(spr.image, (frame % cols) * fw, Math.floor(frame / cols) * fh, fw, fh,
                    cx - dw * 0.5, cy - dh * 0.5, dw, dh);
      return true;
    }
    var own = cfg.skinPortraitAssets && cfg.skinPortraitAssets[card.id];
    if (!own || !own.ready || own.failed || !own.image) return false;
    var iw = Number(own.image.width) || 260;
    var ih = Number(own.image.height) || 320;
    var kk = Math.min(boxW / iw, boxH / ih);
    if (!(kk > 0.0001)) return false;
    ctx.drawImage(own.image, cx - iw * kk * 0.5, cy - ih * kk * 0.5, iw * kk, ih * kk);
    return true;
  }

  // [2026-10-17 现场限定] 「杭州现场限定版 / 敬请期待」黄色毛笔字贴图（华文行楷），
  // 盖在锁定皮肤（白娘子/小青）的立绘上，中央卡与侧卡都盖。
  var EVENT_LOCK_STAMP_SRC = 'res_core/sprites/event_lock_stamp.png';
  function drawEventLockStamp(cx, cy, baseW) {
    var asset = getAvatarAsset(EVENT_LOCK_STAMP_SRC);
    if (!asset || !asset.ready || asset.failed || !asset.image) return false;
    var iw = Number(asset.image.width) || 794;
    var ih = Number(asset.image.height) || 229;
    var dw = Math.max(20, baseW);
    var dh = dw * ih / iw;
    ctx.save();
    ctx.globalAlpha = 0.96;
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.drawImage(asset.image, cx - dw * 0.5, cy - dh * 0.5, dw, dh);
    ctx.restore();
    return true;
  }

  // 立绘缺失（分包还没解码完）时的兜底：沿用老的 360 精灵首帧，最后再退到通用头像，
  // 保证面板任何时刻都不会出现空卡片。
  function drawSkinPortraitFallback(card, cx, cy, boxW, boxH) {
    if (drawSkinOwnSpritePreview(card, cx, cy, boxW, boxH)) return true;
    if (card && card.id === 'classic') return false;
    var avatarScale = Math.min(boxW / 66, boxH / ((card && card.id === 'potato') ? 75 : 66));
    drawSkinPreviewAvatar(card, cx, cy, avatarScale);
    return true;
  }

  function wrapTextLines(text, maxWidth, maxLines, font) {
    text = String(text || '');
    maxWidth = Math.max(10, Number(maxWidth) || 10);
    maxLines = Math.max(1, Number(maxLines) || 1);
    var oldFont = ctx.font;
    if (font) ctx.font = font;
    var lines = [];
    var current = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      var test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines - 1) break;
      } else current = test;
    }
    if (lines.length < maxLines && current) lines.push(current);
    var used = lines.join('').length;
    if (used < text.length && lines.length) lines[lines.length - 1] = lines[lines.length - 1].replace(/.$/, '') + '…';
    ctx.font = oldFont;
    return lines;
  }

  // 2026-09-30 起废弃：面板不再播 360° 旋转 / 翻滚预览，统一改走 drawSkinPortrait（正面站姿立绘）。
  // 原 drawSkinAnimatedPreview 保留在此仅作历史记录，已无调用点。
  // function drawSkinAnimatedPreview(card, cx, cy, scale) { ... }

  // 2026-09-30 三侠版：仿 3D 滚轮单张卡片。
  // 2026-09-30 修正：取消横向斜切（skew）——斜切会把卡片四角推出面板边框，
  // 且视觉上像"歪倒"，用户明确要求两侧卡片保持直立。现仅用 scale/alpha/下沉做纵深。
  // 卡面与文字在局部坐标系绘制（随 scale 整体缩放）；
  // 角色预览依赖内部绝对坐标，放在 restore 之后按世界坐标绘制。
  // side：0 = 中央卡；-1 / +1 = 左右侧卡。侧卡内缩在面板里、外侧会被中央卡压住，
  // 因此把文字与角色整体向卡片外侧偏移，使内容落在「可见区」中央，既不被遮挡也贴住面板内壁。
  function drawSkinWheelCard(card, cx, cy, scale, alpha, isCenter, side) {
    if (!card) return;
    scale = Math.max(0.05, Number(scale) || 1);
    var w = 236 * scale, h = 250 * scale;
    var sideShift = isCenter ? 0 : (Number(side) || 0) * w * 0.26;
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, Number(alpha) || 1));
    ctx.translate(cx, cy);

    if (isCenter) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 22 * scale; ctx.shadowOffsetY = 8 * scale; }
    roundRect(ctx, -w * 0.5, -h * 0.5, w, h, 26 * scale);
    ctx.fillStyle = isCenter ? 'rgba(16,31,47,.99)' : 'rgba(13,24,37,.94)';
    ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = isCenter
          ? (card.equipped ? 'rgba(110,240,167,.92)' : 'rgba(139,216,255,.58)')
          : 'rgba(139,216,255,.28)';
    ctx.lineWidth = (isCenter ? 3 : 2) * scale;
    ctx.stroke();
    if (isCenter) {
      roundRect(ctx, -w * 0.5 + 8 * scale, -h * 0.5 + 8 * scale, w - 16 * scale, h - 16 * scale, 20 * scale);
      ctx.strokeStyle = 'rgba(255,216,95,.28)'; ctx.lineWidth = 2 * scale; ctx.stroke();
    }

    ctx.textAlign = 'center';
    // 极淡的外侧环绕卡（alpha 很低）不画文字，避免与相邻卡片的名字叠成重影。
    var showText = isCenter || (Number(alpha) || 1) >= 0.32;
    if (showText && (isCenter || card.equipped)) {
      ctx.fillStyle = card.equipped ? '#6ef0a7' : '#8bd8ff';
      ctx.font = 'bold ' + Math.max(9, 13 * scale) + 'px ' + UI_FONT;
      ctx.fillText(isCenter ? (card.equipped ? '当前穿戴' : '皮肤预览') : '已穿戴',
                   sideShift, -h * 0.5 + 27 * scale);
    }
    if (showText) {
      ctx.fillStyle = isCenter ? '#ffffff' : 'rgba(255,255,255,.86)';
      ctx.font = 'bold ' + Math.max(11, 27 * scale) + 'px ' + UI_FONT;
      ctx.fillText(card.name, sideShift, -h * 0.5 + 57 * scale);
      if (isCenter) {
        ctx.fillStyle = '#8bd8ff';
        ctx.font = 'bold ' + Math.max(9, 13 * scale) + 'px ' + UI_FONT;
        ctx.fillText(card.title || '', 0, -h * 0.5 + 78 * scale);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,.42)';
        ctx.font = 'bold ' + Math.max(8, 11 * scale) + 'px ' + UI_FONT;
        ctx.fillText('点击切换', sideShift, h * 0.5 - 14 * scale);
      }
    }
    ctx.restore();

    // 角色预览：2026-09-30 起统一走「正面站姿立绘」。
    //   中央卡 → 大立绘（阿蜥播开机动图）
    //   侧卡   → 同一个立绘装进小预览槽
    // 立绘按内容高度归一，所以同屏所有卡片的角色高度完全一致。
    var SIDE_PREVIEW_W = 76;    // 预览槽宽（×scale）
    var SIDE_PREVIEW_H = 72;    // 预览槽高（×scale）
    var SIDE_PREVIEW_DY = 16;   // 槽中心相对卡片中心的偏移（×scale）
    var CENTER_PREVIEW_W = 112; // 中央卡立绘盒（×scale），宽高比与立绘画布 260:320 一致
    var CENTER_PREVIEW_H = 138;
    var CENTER_PREVIEW_DY = 40;
    if (isCenter) {
      var cBoxW = CENTER_PREVIEW_W * scale;
      var cBoxH = CENTER_PREVIEW_H * scale;
      var cCy = cy + CENTER_PREVIEW_DY * scale;
      if (!drawSkinPortrait(card, cx, cCy, cBoxW, cBoxH)) {
        drawSkinPortraitFallback(card, cx, cCy, cBoxW, cBoxH);
      }
      // [v329→v331] 未获得的皮肤 → 立绘黑白显示（人物形状，不再叠矩形灰块）；
      //   剪影缓存未就绪时保持彩色一帧，绝不退化成方块。
      if (card && card.owned === false) drawSkinDesatPortrait(card, cx, cCy, cBoxW, cBoxH);
      // [2026-10-17 现场限定] 限定字贴图已移到能力说明框顶部（见 drawSkinPanelOverlay），不再盖在人物立绘上。
    } else {
      var previewCx = cx + sideShift;
      var previewCy = cy + SIDE_PREVIEW_DY * scale;
      var boxW = SIDE_PREVIEW_W * scale;
      var boxH = SIDE_PREVIEW_H * scale;
      if (!drawSkinPortrait(card, previewCx, previewCy, boxW, boxH)) {
        drawSkinPortraitFallback(card, previewCx, previewCy, boxW, boxH);
      }
      if (card && card.owned === false) drawSkinDesatPortrait(card, previewCx, previewCy, boxW, boxH);   // [v331] 人物形状黑白化
    }
  }

  function drawSkinPanelOverlay() {
    if (!cfg.skinPanelOpen) return;
    var cards = cfg.skinCards || [];
    if (!cards.length) return;
    var selectedIndex = Math.max(0, Math.min(cards.length - 1, Math.round(Number(cfg.skinPanelIndex) || 0)));
    var selected = cards[selectedIndex] || cards[0];
    // 2026-09-30 三侠版：滚轮不再只取「左中右」三张，改为按连续滚动位置绘制整圈卡片。

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // 紧凑版皮肤弹窗：内容结束即收口，不保留大块空白。
    // 2026-09-30 三侠版 v2：去掉顶部「皮肤」大标题与小字说明，内容整体上移，
    // 面板高度同步压缩 610 → 548，使上下留白均匀（顶部 29px / 底部 27px）。
    // 2026-10-17 能力说明格子加高（infoH 174→196→234）容纳限定贴图+3 行正文 → 面板 548→570→608，
    // 圆点随 infoH 自动下移，底部留白仍约 26px 不变。
    var panel = { x: 24, y: 82, w: VIEW_W - 48, h: 608 };
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 30);
    ctx.fillStyle = 'rgba(8,17,28,.985)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,216,95,.84)'; ctx.lineWidth = 3; ctx.stroke();

    // 关闭钮刻意向左下避开微信右上系统操作区域；实际点击热区比图形更大。
    hotspots.skinPanelClose = { x: panel.x + panel.w - 48, y: panel.y + 43, r: 34 };
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.beginPath(); ctx.arc(hotspots.skinPanelClose.x, hotspots.skinPanelClose.y, 23, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.78)'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(hotspots.skinPanelClose.x - 7, hotspots.skinPanelClose.y - 7); ctx.lineTo(hotspots.skinPanelClose.x + 7, hotspots.skinPanelClose.y + 7);
    ctx.moveTo(hotspots.skinPanelClose.x + 7, hotspots.skinPanelClose.y - 7); ctx.lineTo(hotspots.skinPanelClose.x - 7, hotspots.skinPanelClose.y + 7);
    ctx.stroke();

    // 2026-09-30 三侠版 v2：按用户要求移除顶部「皮肤」大标题与「左右切换皮肤 · 点击穿戴确认使用」小字，
    // 让滚轮直接顶到面板上部，消除顶部空白。
    ctx.textAlign = 'center';

    // 2026-09-30 三侠版：仿 3D 滚轮。以连续滚动位置驱动 —— 中间卡片最大最亮，
    // 两侧按环绕距离连续缩小 / 变暗 / 下沉，形成横向纵深。
    // 2026-09-30 修正：去掉斜切；纵深系数加大（0.34→0.70）让外侧收缩更快，
    // 并加「包围盒硬边界」兜底 —— 侧卡一旦顶到面板内壁就不绘制，保证滚轮两侧永不越出边框。
    // 2026-09-30 三侠版 v2：滚轮上移 74px（原 panel.y+220 → +146），
    // 中央卡顶边距面板顶 29px，与底部留白对称。
    var wheelY = panel.y + 146;
    var wheelCx = VIEW_W * 0.5;
    var wheelCy = wheelY + 8;
    var wheelScroll = Number(cfg.skinWheelScroll);
    if (!isFinite(wheelScroll)) wheelScroll = selectedIndex;
    var wheelCount = cards.length;
    var WHEEL_STEP_X = 196;      // 相邻卡片基础横向间距（再乘透视权重压缩）
    var WHEEL_DEPTH_K = 0.70;    // 纵深衰减系数：越大 → 外侧收缩越快、越不容易顶到边框
    var WHEEL_MAX_DIST = 2.0;    // 超过该环绕距离不再绘制（4 张卡时全部参与环绕）
    var WHEEL_HALF_W = 118;      // 卡片基准半宽（236 / 2）
    var WHEEL_HALF_H = 125;      // 卡片基准半高（250 / 2）
    var WHEEL_INNER_L = panel.x + 6;              // 卡片包围盒硬边界（面板内壁，留 6px 呼吸位）
    var WHEEL_INNER_R = panel.x + panel.w - 6;

    // 先算每张卡的环绕距离，再由远及近绘制，保证中央卡片压在最上层。
    var wheelItems = [];
    for (var ci = 0; ci < wheelCount; ci++) {
      var rawD = ci - wheelScroll;
      var wheelD = rawD - wheelCount * Math.round(rawD / wheelCount);
      if (Math.abs(wheelD) <= WHEEL_MAX_DIST) wheelItems.push({ card: cards[ci], d: wheelD });
    }
    wheelItems.sort(function(a, b) { return Math.abs(b.d) - Math.abs(a.d); });

    // 地面椭圆投影：强化「卡片站在同一水平面上旋转」的假 3D 观感。
    // 2026-09-30 v3：左右箭头下移到 y=368 后，原本 rx=208 的椭圆左端(62,340)几乎贴到箭头，
    // 故收窄到 188/144，让弧线与圆钮之间留出呼吸位。
    ctx.strokeStyle = 'rgba(139,216,255,.16)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(wheelCx, wheelCy + 104, 188, 46, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(139,216,255,.07)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(wheelCx, wheelCy + 104, 144, 33, 0, Math.PI, Math.PI * 2); ctx.stroke();

    for (var wi = 0; wi < wheelItems.length; wi++) {
      var wheelItem = wheelItems[wi];
      var wheelAbs = Math.abs(wheelItem.d);
      var wheelDepth = 1 / (1 + wheelAbs * WHEEL_DEPTH_K);   // 透视权重：中心 1 → 越远越小
      var wheelScale = 0.30 + 0.70 * wheelDepth;
      // 压暗 + 越过第一张后快速淡出，避免卡片在边界处突兀消失。
      var wheelAlpha = Math.max(0, Math.min(1, 1 - wheelAbs * 0.22 - Math.max(0, wheelAbs - 1) * 0.45));
      if (wheelAlpha <= 0.02) continue;
      var wheelX = wheelCx + wheelItem.d * WHEEL_STEP_X * wheelDepth;
      var wheelCardY = wheelCy + wheelAbs * 22 * wheelDepth;
      var wheelHalfW = WHEEL_HALF_W * wheelScale;
      var wheelIsCenter = wheelAbs < 0.5;
      // 硬约束：包围盒越出面板内壁的卡片直接跳过（中央卡位置固定，不会触发）。
      if (!wheelIsCenter &&
          (wheelX - wheelHalfW < WHEEL_INNER_L || wheelX + wheelHalfW > WHEEL_INNER_R)) continue;
      var wheelSide = wheelIsCenter ? 0 : (wheelItem.d < 0 ? -1 : 1);
      drawSkinWheelCard(wheelItem.card, wheelX, wheelCardY, wheelScale, wheelAlpha, wheelIsCenter, wheelSide);
    }

    // [v329→v331] 购买庆祝过场 · 人物剪影发光（用户要求：只沿人物轮廓发光，禁止矩形/方块光）。
    //   金色光晕用「人物 alpha 白剪影 + shadowBlur」画出——发光形状完全跟随人物轮廓；
    //   闪白用同一张白剪影按 alpha 覆盖——峰值时整个人物变白盖住线条，淡出露出彩色立绘
    //   （黑白→彩色的切换瞬间藏在闪白峰值里）。禁 Math.random，光点走 sin 相位。
    var celebrateFx = cfg.skinCelebrate || null;
    if (celebrateFx && celebrateFx.skinId === (selected && selected.id)) {
      var celP = Math.max(0, Math.min(1, Number(celebrateFx.p) || 0));
      var celGlow = celP < 0.55
        ? Math.min(1, celP / 0.15) * (0.62 + 0.38 * Math.sin(celP * 26))
        : Math.max(0, 1 - (celP - 0.55) / 0.45);
      var celCx = wheelCx;
      var celCy = wheelCy + 40;                       // 中央卡立绘盒中心（CENTER_PREVIEW_DY × scale=1）
      var celLayers = getSkinPortraitLayers(selected);
      var celDW = 0, celDH = 0, celDX = 0, celDY = 0;
      if (celLayers) {
        var celK = Math.min(112 / celLayers.iw, 138 / celLayers.ih);   // 中央盒 CENTER_PREVIEW_W/H × scale=1
        celDW = celLayers.iw * celK; celDH = celLayers.ih * celK;
        celDX = celCx - celDW * 0.5; celDY = celCy - celDH * 0.5;
      }
      if (celGlow > 0.02) {
        if (celLayers) {
          // 轮廓发光两遍：内层亮金 + 外层大光晕，发光贴着人物边缘，无任何矩形底。
          ctx.save();
          ctx.globalAlpha = Math.min(1, 0.85 * celGlow);
          ctx.shadowColor = 'rgba(255,208,92,.95)'; ctx.shadowBlur = 24;
          ctx.drawImage(celLayers.sil, celDX, celDY, celDW, celDH);
          ctx.shadowColor = 'rgba(255,190,60,.75)'; ctx.shadowBlur = 44;
          ctx.globalAlpha = Math.min(1, 0.5 * celGlow);
          ctx.drawImage(celLayers.sil, celDX, celDY, celDW, celDH);
          ctx.restore();
        }
        for (var spi = 0; spi < 8; spi++) {
          var spPhase = (celP * 2.0 + spi / 8) % 1;
          var spX = celCx + Math.sin(spi * 2.399 + celP * 6) * (30 + 24 * Math.sin(spi + 1));
          var spY = celCy + 62 - spPhase * 118;
          var spA = (1 - spPhase) * celGlow * 0.85;
          ctx.fillStyle = 'rgba(255,238,172,' + spA.toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(spX, spY, 2.6 - 1.6 * spPhase, 0, Math.PI * 2); ctx.fill();
        }
      }
      // [v331] 闪白：人物形状的白剪影，峰值 alpha 0.95 完全盖住立绘线条，淡出后露出彩色立绘。
      var celFlash = celP < 0.10 ? celP / 0.10
        : celP < 0.50 ? 1
        : Math.max(0, 1 - (celP - 0.50) / 0.30);
      if (celFlash > 0.01 && celLayers) {
        ctx.save();
        ctx.globalAlpha = 0.95 * celFlash;
        ctx.drawImage(celLayers.sil, celDX, celDY, celDW, celDH);
        ctx.restore();
      }
    }

    // 点击热区：侧卡「点一下即滚到中间」；中央卡不注册热区，专留给跟手拖拽。
    // 热区只覆盖侧卡的「可见区」（中央卡左/右边界到侧卡外边），既不与中央卡抢点击，
    // 也不把中央卡区域的点按误判成翻页。
    var wheelD1Depth = 1 / (1 + WHEEL_DEPTH_K);
    var wheelSideX = WHEEL_STEP_X * wheelD1Depth;
    var wheelSideScale = 0.30 + 0.70 * wheelD1Depth;
    var wheelSideHalfW = WHEEL_HALF_W * wheelSideScale;
    var wheelSideY = wheelCy + 22 * wheelD1Depth;
    var wheelSideH = WHEEL_HALF_H * wheelSideScale * 2;
    var wheelVisibleInner = wheelCx - WHEEL_HALF_W;                       // 中央卡左边界
    var wheelSideOuter = wheelCx - wheelSideX - wheelSideHalfW;           // 侧卡左边界
    var wheelSideMid = (wheelSideOuter + wheelVisibleInner) * 0.5;
    var wheelSideVisW = Math.max(72, wheelVisibleInner - wheelSideOuter);
    hotspots.skinWheelLeftCard = { x: wheelSideMid, y: wheelSideY, w: wheelSideVisW, h: wheelSideH };
    hotspots.skinWheelRightCard = { x: VIEW_W - wheelSideMid, y: wheelSideY, w: wheelSideVisW, h: wheelSideH };

    // 左右箭头。
    // 2026-09-30 三侠版 v2：用户反馈「左右按钮出框了」。
    // 原圆心 x=47 / r=27 → 左外缘 20，而面板外边界 24、金框内缘 25.5，箭头整体压出弹窗。
    // v2 第一次修到 panel.x+33（外缘 30），距金框内缘仅 4.5px，视觉上仍像贴着边。
    // v2 第二次（当前）：内移到 panel.x+42=66 → 外缘 [39, 93]，距金框内缘 13.5px，
    // 右侧镜像 [447, 501]，左右完全对称，明确落在框内。
    // 与侧卡热区有约 22px 重叠，但 core 端 prev/next 与左/右侧卡是「或」判定且方向一致，
    // 不会产生歧义（见 core_runtime.js handlePress 中 skinWheelPrev || skinWheelLeftCard）。
    // 2026-09-30 v3（用户反馈「左右按键不要与选单重叠」）：
    // 原 y = wheelY+18 = wheelCy+10，正好落在侧卡垂直中心 → 圆钮压在卡片上。
    // 现整体下移到「滚轮最低点」与「能力框顶边(400)」之间的空白带里居中：
    //   侧卡最低点 = wheelCy + 22×0.588 + 125×0.712 ≈ 338，能力框顶 400 → 取 368（圆心）。
    // 半径 27→24（与右上角关闭钮同视觉量级），与卡片留 6px、与能力框留 8px 呼吸位。
    // 点击热区单独放大到 30（触控更友好）；core 端 prev 与左侧卡是「或」判定且方向一致，
    // 热区略大不会产生点击歧义（见 core_runtime.js handlePress）。
    var SKIN_WHEEL_ARROW_INSET = 42;
    var SKIN_WHEEL_ARROW_R = 24;
    var SKIN_WHEEL_ARROW_HIT_R = 30;
    var arrowY = wheelCy + 132;
    var arrowLeft = { x: panel.x + SKIN_WHEEL_ARROW_INSET, y: arrowY, r: SKIN_WHEEL_ARROW_R, dir: -1 };
    var arrowRight = { x: VIEW_W - panel.x - SKIN_WHEEL_ARROW_INSET, y: arrowY, r: SKIN_WHEEL_ARROW_R, dir: 1 };
    hotspots.skinWheelPrev = { x: arrowLeft.x, y: arrowY, r: SKIN_WHEEL_ARROW_HIT_R, drawR: SKIN_WHEEL_ARROW_R };
    hotspots.skinWheelNext = { x: arrowRight.x, y: arrowY, r: SKIN_WHEEL_ARROW_HIT_R, drawR: SKIN_WHEEL_ARROW_R };
    [arrowLeft, arrowRight].forEach(function(btn) {
      ctx.fillStyle = 'rgba(255,216,95,.15)'; ctx.beginPath(); ctx.arc(btn.x, btn.y, btn.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,216,95,.68)'; ctx.lineWidth = 2; ctx.stroke();
      // 白色箭头：按半径等比缩放，避免圆钮变小后箭头比例失真。
      var arm = btn.r * 0.36, half = btn.r * 0.22;
      var tipX = btn.x + btn.dir * half, backX = btn.x - btn.dir * (half + 2);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
      ctx.moveTo(backX, btn.y - arm); ctx.lineTo(tipX, btn.y); ctx.lineTo(backX, btn.y + arm);
      ctx.stroke();
    });

    // 能力说明：放大、居中；不显示解锁状态或自动保存说明。
    // 2026-09-30 三侠版 v2：随滚轮上移，infoY 374 → 318，使滚轮底与能力框保持 10px 呼吸位。
    // 2026-10-17 格子加高 174 → 196 → 234：现场限定黄字放大两倍（宽 160→320、高≈92）后，
    // 框内要同时容纳 大贴图 + 3 行正文 + 按钮 → 框体统一加高到 234（panel 570→608，底部留白仍 26px）。
    // 文字可用宽度 panel.w-96=396，白娘子/小青原文 51/46 字 @20px 均恰 3 行。
    var infoY = panel.y + 318;
    var infoH = 234;
    roundRect(ctx, panel.x + 34, infoY, panel.w - 68, infoH, 22);
    ctx.fillStyle = 'rgba(255,255,255,.055)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center';
    // [2026-10-17 现场限定] 锁定皮肤（白娘子/小青）时，框顶部显示「杭州现场限定版/敬请期待」
    // 毛笔字贴图（替代「能力」二字，放大两倍：宽 320 / 高≈92），不遮人物立绘；未锁定照常显示「能力」。
    var evtTitleStamp = !!(selected && selected.evtLocked);
    if (evtTitleStamp) {
      drawEventLockStamp(VIEW_W * 0.5, infoY + 52, 320);
    } else {
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 20px ' + UI_FONT;
      ctx.fillText('能力', VIEW_W * 0.5, infoY + 30);
    }
    // [2026-10-17] 能力说明 3 行居中 + 自动缩字号：先按 20px 排，若发生截断（join 后短于原文）
    // 就逐 px 降字号重排，最低 16px（再小可读性差，超长描述按 16px 排满 3 行即可）。
    var abilityText = String(selected.description || '');
    var abilityMaxW = panel.w - 96;
    var abilityFontPx = 20;
    var abilityLines = wrapTextLines(abilityText, abilityMaxW, 3, 'bold ' + abilityFontPx + 'px ' + UI_FONT);
    while (abilityFontPx > 16 && abilityLines.join('').length < abilityText.length) {
      abilityFontPx -= 1;
      abilityLines = wrapTextLines(abilityText, abilityMaxW, 3, 'bold ' + abilityFontPx + 'px ' + UI_FONT);
    }
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + abilityFontPx + 'px ' + UI_FONT;
    // 锁定皮肤时正文让出贴图空间整体下移（贴图底 infoY+98，字顶 infoY+100）。
    var abilityStartY = infoY + (evtTitleStamp ? 118 : 68);
    for (var li = 0; li < abilityLines.length; li++) {
      ctx.fillText(abilityLines[li], VIEW_W * 0.5, abilityStartY + li * 26);
    }

    // 居中的“穿戴”确认按钮（锁定皮肤时正文下移，按钮同步下移贴住框底）。
    var wearBtn = { x: VIEW_W * 0.5, y: infoY + (evtTitleStamp ? 206 : 176), w: 184, h: 42 };
    hotspots.skinWearButton = wearBtn;
    var evtLocked = !!(selected && selected.evtLocked);   // [2026-10-17 现场限定] 白娘子/小青：按钮置灰「未开放」，点击弹提示
    // [v328] 购买庆祝过场 · 按钮两段变化：前段「已解锁」金色亮起，后段「✓ 已穿戴」绿色落定。
    var celBtnFx = cfg.skinCelebrate || null;
    var celOnBtn = !!(celBtnFx && celBtnFx.skinId === (selected && selected.id));
    var celBtnP = celOnBtn ? Math.max(0, Math.min(1, Number(celBtnFx.p) || 0)) : 0;
    var celPhaseUnlock = celOnBtn && celBtnP < 0.55;   // 闪白峰值段：金色「已解锁」亮起
    var celPhaseWear = celOnBtn && celBtnP >= 0.55;    // 闪白淡出段：绿色「✓ 已穿戴」落定
    if (celPhaseUnlock || celPhaseWear) {
      var celPulse = 0.5 + 0.5 * Math.sin(celBtnP * 26);
      roundRect(ctx, wearBtn.x - wearBtn.w * 0.5 - 7, wearBtn.y - wearBtn.h * 0.5 - 7, wearBtn.w + 14, wearBtn.h + 14, 24);
      ctx.fillStyle = celPhaseUnlock
        ? 'rgba(255,214,95,' + (0.30 + 0.24 * celPulse).toFixed(3) + ')'
        : 'rgba(110,240,167,' + (0.24 + 0.18 * celPulse).toFixed(3) + ')';
      ctx.fill();
    }
    roundRect(ctx, wearBtn.x - wearBtn.w * 0.5, wearBtn.y - wearBtn.h * 0.5, wearBtn.w, wearBtn.h, 18);
    ctx.fillStyle = celPhaseUnlock ? '#ffd85f'
      : celPhaseWear ? 'rgba(68,178,122,.92)'
      : (evtLocked ? 'rgba(255,255,255,.13)' : (selected.owned ? (selected.equipped ? 'rgba(68,178,122,.84)' : '#ffbd32') : 'rgba(255,255,255,.13)'));
    ctx.fill();
    ctx.strokeStyle = celPhaseUnlock ? '#fff3b8'
      : celPhaseWear ? '#8dffc4'
      : (evtLocked ? 'rgba(255,255,255,.20)' : (selected.equipped ? '#6ef0a7' : (selected.owned ? '#fff0a5' : 'rgba(255,255,255,.20)')));
    ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = celPhaseUnlock ? '#3a2300'
      : celPhaseWear ? '#ffffff'
      : (evtLocked ? 'rgba(255,255,255,.52)' : (selected.equipped ? '#ffffff' : (selected.owned ? '#3a2300' : 'rgba(255,255,255,.52)')));
    ctx.font = 'bold 19px ' + UI_FONT;
    // 2026-09-29 用户要求：已穿戴时按钮显示「✓ 已穿戴」。
    // 2026-09-30 隐藏角色：按钮置为「未开放」（卡片本身 owned=false，走灰色样式）。
    // 2026-10-17 现场限定：白娘子/小青按钮置灰「未开放」，点击由 core 弹「杭州开心宇宙现场限定版/敬请期待」。
    // 2026-11-15：未获得的皮肤按钮文案改为「查看条件」——点它弹的是获得条件说明，不是直接穿戴，
    // 文案与行为一致（原来写「穿戴」但点了没反应，玩家会以为是 bug）。
    // [v327] 番薯购买型皮肤改为「未解锁」——点击弹「消耗 X 颗番薯解锁？」确认框，不再直接扣费。
    // [v328] 购买过场：按钮先亮起「已解锁」，再过渡成「✓ 已穿戴」（打勾）。
    ctx.fillText(celPhaseUnlock ? '已解锁'
      : celPhaseWear ? '✓ 已穿戴'
      : (evtLocked ? '未开放' : (selected.equipped ? '✓ 已穿戴' : (selected.owned ? '穿戴' : (selected.buyCost ? '未解锁' : '查看条件')))), wearBtn.x, wearBtn.y + 7);

    // 圆点紧贴内容区，不在弹窗底部留下大面积空白。
    var dotY = infoY + infoH + 24;
    var dotStart = VIEW_W * 0.5 - (cards.length - 1) * 13;
    for (var di = 0; di < cards.length; di++) {
      ctx.fillStyle = di === selectedIndex ? '#ffd85f' : 'rgba(255,255,255,.24)';
      ctx.beginPath(); ctx.arc(dotStart + di * 26, dotY, di === selectedIndex ? 6 : 4, 0, Math.PI * 2); ctx.fill();
    }

    // [2026-11-15] 未获得的皮肤：能力框内提示「点击查看获得条件」，
    // 让玩家先知道可以点，再去看弹出的条件说明（不额外占高度，画在穿戴按钮上方）。
    if (!evtLocked && selected && !selected.owned) {
      ctx.fillStyle = 'rgba(139,216,255,.78)';
      ctx.font = 'bold 13px ' + UI_FONT;
      ctx.fillText('点击卡片查看获得条件', VIEW_W * 0.5, wearBtn.y - 46);
    }

    // [2026-11-15] 「获得条件」弹出说明（用户要求：在皮肤栏位点击时弹出文字说明条件）。
    // 由 core 下发 { title, text, remain, total }；remain 递减即淡出，无需额外状态机。
    // 传入按钮上沿 - 14 作为浮层下边界：条件说明必须完整可见，但不能压住玩家接下来要点的按钮。
    drawSkinUnlockTipOverlay(panel, infoY, infoH, wearBtn.y - wearBtn.h * 0.5 - 14);

    // [v327] 番薯购买确认弹窗：遮罩 + 「消耗 X 颗黄金番薯解锁？」 + 是/否。
    // 只有按「是」才真正扣费解锁（core executeSkinBuyAfterConfirm），「否」仅收起弹窗。
    hotspots.skinBuyYes = null; hotspots.skinBuyNo = null;
    var buyConfirm = cfg.skinBuyConfirm || null;
    if (buyConfirm) {
      ctx.fillStyle = 'rgba(4,10,26,.62)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      var bcW = 340, bcH = 168, bcX = (VIEW_W - bcW) / 2, bcY = (VIEW_H - bcH) / 2 - 40;
      roundRect(ctx, bcX, bcY, bcW, bcH, 18);
      ctx.fillStyle = 'rgba(16,26,54,.96)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,216,95,.85)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 21px ' + UI_FONT;
      ctx.fillText(String(buyConfirm.name || '该皮肤'), VIEW_W * 0.5, bcY + 44);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 17px ' + UI_FONT;
      ctx.fillText('消耗 ' + buyConfirm.cost + ' 颗黄金番薯解锁？', VIEW_W * 0.5, bcY + 76);
      var bw = 128, bh = 44, bGap = 36;
      var yesBox = { x: VIEW_W * 0.5 - bGap / 2 - bw, y: bcY + 102, w: bw, h: bh };
      var noBox  = { x: VIEW_W * 0.5 + bGap / 2,     y: bcY + 102, w: bw, h: bh };
      hotspots.skinBuyYes = { x: yesBox.x + bw / 2, y: yesBox.y + bh / 2, w: bw, h: bh };
      hotspots.skinBuyNo  = { x: noBox.x + bw / 2,  y: noBox.y + bh / 2,  w: bw, h: bh };
      if (cfg.uiPressVisual === 'skin_buy_yes') yesBox.y += 3;
      if (cfg.uiPressVisual === 'skin_buy_no') noBox.y += 3;
      roundRect(ctx, yesBox.x, yesBox.y, bw, bh, 14);
      ctx.fillStyle = '#ffbd32'; ctx.fill();
      ctx.strokeStyle = '#fff0a5'; ctx.lineWidth = 2; ctx.stroke();
      roundRect(ctx, noBox.x, noBox.y, bw, bh, 14);
      ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.30)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = 'bold 19px ' + UI_FONT;
      ctx.fillStyle = '#3a2300';
      ctx.fillText('是', yesBox.x + bw / 2, yesBox.y + bh / 2 + 7);
      ctx.fillStyle = 'rgba(255,255,255,.82)';
      ctx.fillText('否', noBox.x + bw / 2, noBox.y + bh / 2 + 7);
    }

    ctx.restore();
  }

  // [2026-11-15] 皮肤「获得条件」浮层：居中盖在能力说明框上，金边 + 深底 + 居中白字。
  // 文本里用 \n 分段；每段再按可用宽度自动折行，保证「累计登入 7 天 / 当前 0/7」这类长句不溢出。
  function drawSkinUnlockTipOverlay(panel, infoY, infoH, maxBottom) {
    var tip = cfg.skinUnlockTip;
    if (!tip || !tip.text) return;
    var remain = Number(tip.remain) || 0;
    if (remain <= 0) return;
    var total = Math.max(0.1, Number(tip.total) || 3.6);
    var elapsed = Math.max(0, total - remain);
    var alpha = 1;
    if (remain < 0.5) alpha = remain / 0.5;            // 淡出
    if (elapsed < 0.16) alpha = Math.min(alpha, elapsed / 0.16);  // 淡入
    alpha = Math.max(0, Math.min(1, alpha));
    if (alpha <= 0.01) return;

    var maxTextW = panel.w - 132;
    var bodyFont = 'bold 19px ' + UI_FONT;
    var titleFont = 'bold 20px ' + UI_FONT;
    // 先按 \n 拆段，再逐段折行（每段最多 2 行，避免极端长文案把框撑出屏幕）。
    var rawParas = String(tip.text).split('\n');
    var lines = [];
    for (var pi = 0; pi < rawParas.length; pi++) {
      var para = String(rawParas[pi] || '');
      if (!para) continue;
      var wrapped = wrapTextLines(para, maxTextW, 2, bodyFont);
      for (var wi2 = 0; wi2 < wrapped.length; wi2++) lines.push(wrapped[wi2]);
    }
    if (!lines.length) return;

    var titleText = String(tip.title || '获得条件');
    // [2026-11-15 修「字超出格子」] 旧实现是「先按行数算一个框高，再把文字用固定偏移画进去」，
    //   两个问题叠在一起：
    //   ① 文字没有显式设置 ctx.textBaseline，继承了上游（能力说明/按钮）留下的值；
    //      边框用绝对坐标、文字却按基线模式浮动，一旦上游把基线设成 middle/bottom，
    //      文字相对金框就会整体位移 5~10px，最后一行直接压到边框外（现场截图 y=525 > 框底 520）。
    //   ② 框高公式里的 -6 是拍脑袋的魔法数，行数一多就没有余量。
    //   现改为「框高撑满可用区 + 文字按行槽居中」：
    //     · 顶边固定贴能力框上沿之上 8px（不顶到滚轮箭头），底边固定贴按钮上沿 -14（不压按钮）；
    //     · 每行文字占一个 lineH 高的槽，画在槽的垂直中心；
    //     · 数学上最后一行槽底 = 框内内容底边，文字永远落在槽内 → 不可能出框。
    var padTop = 18, padBottom = 18, titleH = 30, lineH = 28;
    var contentH = titleH + lines.length * lineH;
    var topLimit = infoY - 8;
    var bottomLimit = isFinite(Number(maxBottom)) ? Number(maxBottom) : (infoY + infoH);
    var availH = Math.max(96, bottomLimit - topLimit);
    // 极端长文案（3 行以上）时压缩行距，保证内容仍能完整放进可用高度。
    while (contentH + padTop + padBottom > availH && lineH > 22) {
      lineH -= 1;
      contentH = titleH + lines.length * lineH;
    }
    var boxW = panel.w - 88;
    var boxX = VIEW_W * 0.5;
    var boxTop = Math.max(panel.y + 12, topLimit);
    // 常规情况框高撑满可用区（视觉上是一块完整遮罩，不会露出半截「能力」标题）；
    // 内容确实比可用区还高时以内容为准，并由下面一行把框整体上移，保证不出面板、不压按钮。
    var boxH = Math.max(contentH + padTop + padBottom, availH);
    if (boxTop + boxH > bottomLimit) boxTop = Math.max(panel.y + 12, bottomLimit - boxH);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,.66)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    roundRect(ctx, boxX - boxW * 0.5, boxTop, boxW, boxH, 20);
    ctx.fillStyle = 'rgba(6,14,24,.97)'; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,216,95,.92)'; ctx.lineWidth = 2.5; ctx.stroke();
    // 内描边增加一点厚度，和游戏内其它金框保持一致。
    roundRect(ctx, boxX - boxW * 0.5 + 5, boxTop + 5, boxW - 10, boxH - 10, 16);
    ctx.strokeStyle = 'rgba(255,216,95,.20)'; ctx.lineWidth = 1.5; ctx.stroke();

    // [2026-11-15] 关键：显式声明基线，绝不继承上游状态（出框问题的真凶）。
    //   之后所有 fillText 的 y 都是「行槽垂直中心」，与框体用同一套绝对坐标 → 相对关系恒定。
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var contentTop = boxTop + (boxH - contentH) * 0.5;
    ctx.fillStyle = '#ffd85f'; ctx.font = titleFont;
    ctx.fillText(titleText, boxX, contentTop + titleH * 0.5);
    ctx.fillStyle = '#ffffff'; ctx.font = bodyFont;
    for (var li2 = 0; li2 < lines.length; li2++) {
      ctx.fillText(lines[li2], boxX, contentTop + titleH + lineH * (li2 + 0.5));
    }
    ctx.restore();
  }

  // [2026-11-16] 现场扫码「你已获得 X」弹窗：皮肤立绘在上方，文案在下方，居中金框卡片。
  //   数据来自 core 的 cfg.venueReward（skinId/skinName/index/count），立绘取 cfg.skinPortraitAssets[skinId]。
  function drawVenueRewardPopup() {
    var pop = cfg.venueReward;
    if (!pop || !pop.skinId) return;
    var sid = String(pop.skinId);
    var sName = String(pop.skinName || '皮肤');
    var cx = VIEW_W * 0.5;
    var cardW = Math.min(VIEW_W - 96, 360);
    var cardH = 400;
    var cardY = Math.round((VIEW_H - cardH) * 0.5);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
    roundRect(ctx, cx - cardW * 0.5, cardY, cardW, cardH, 26);
    ctx.fillStyle = 'rgba(8,28,29,.98)'; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,216,95,.92)'; ctx.lineWidth = 3; ctx.stroke();
    roundRect(ctx, cx - cardW * 0.5 + 6, cardY + 6, cardW - 12, cardH - 12, 20);
    ctx.strokeStyle = 'rgba(255,216,95,.22)'; ctx.lineWidth = 1.5; ctx.stroke();

    // 立绘（复用皮肤面板同一份 portrait 资源，260×320 画布内容高 300）。
    var portraitY = cardY + 26;
    var portraitBox = { w: cardW - 60, h: 244 };
    var drawn = false;
    var own = cfg.skinPortraitAssets && cfg.skinPortraitAssets[sid];
    if (own && own.ready && !own.failed && own.image) {
      var iw = Number(own.image.width) || 260;
      var ih = Number(own.image.height) || 320;
      var kk = Math.min(portraitBox.w / iw, portraitBox.h / ih);
      if (kk > 0.0001) {
        ctx.drawImage(own.image, cx - iw * kk * 0.5, portraitY + (portraitBox.h - ih * kk) * 0.5, iw * kk, ih * kk);
        drawn = true;
      }
    }
    if (!drawn) {
      // 立绘未解码完成时的代码兜底：用皮肤主题色画一个圆，避免空白卡。
      var def = null;
      if (cfg.skinCards) for (var di = 0; di < cfg.skinCards.length; di++) {
        if (cfg.skinCards[di] && cfg.skinCards[di].id === sid) { def = cfg.skinCards[di]; break; }
      }
      ctx.beginPath(); ctx.arc(cx, portraitY + portraitBox.h * 0.5, 78, 0, Math.PI * 2);
      ctx.fillStyle = (def && def.accentB) || '#8fc9ff'; ctx.fill();
    }

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 21px ' + UI_FONT;
    ctx.fillText('杭州开心宇宙现场', cx, cardY + 292);
    // 主标题按卡片可用宽度自动缩字号：窄屏（320pt → 卡宽 224）上「你已获得 白娘子」用 33px 会顶出卡边。
    var nameText = '你已获得 ' + sName;
    var nameSize = 33;
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + nameSize + 'px ' + UI_FONT;
    if (ctx.measureText) {
      var maxNameW = cardW - 28;
      while (nameSize > 18 && ctx.measureText(nameText).width > maxNameW) {
        nameSize -= 1;
        ctx.font = 'bold ' + nameSize + 'px ' + UI_FONT;
      }
    }
    ctx.fillText(nameText, cx, cardY + 334);
    ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '17px ' + UI_FONT;
    var tip = Number(pop.count) > 1 ? ('点击继续 · ' + (Number(pop.index) + 1) + '/' + Number(pop.count)) : '点击关闭';
    ctx.fillText(tip, cx, cardY + 374);
    ctx.restore();
  }

  function drawCrowWarningOverlay() {
    var warning = cfg.crowWarning || {};
    if (!(warning.timer > 0) || cfg.scene !== 'playing') return;
    // 2026-09-29 二次调整（按用户标注图）：
    //  ① 红框只框游戏场景区：顶边贴 HUD(98px) 下缘、底部留出屏幕底缘，左右小内缩；
    //  ② 框线内外双向红色渐层模糊（向外窄晕 + 向内宽晕）+ 辉光；
    //  ③ 「危险靠近」居中放在红框顶边上方（骑线）；
    //  ④ 新增：闪烁箭头指向乌鸦将出现的一侧与其高度。
    var fadeIn = clamp(Number(warning.timer) / 0.28, 0, 1);
    var blinkPhase = (nowSec() % 0.42) / 0.42;   // 0.42s 周期警报式闪烁
    var blink = blinkPhase < 0.62 ? 1 : 0.22;
    var alpha = fadeIn * blink;

    // 2026-09-29 三次调整（用户反馈）：红框实线紧贴场景区边缘；模糊渐层只保留红框内圈，取消外侧晕与线体外扩辉光。
    var FX = 0;               // 左右紧贴屏幕边缘
    var FT = 98;              // 顶边：贴 HUD(98px) 下缘
    var FB = VIEW_H;          // 底边：贴屏幕底缘
    var IN_GLOW = 70;         // 向内渐层宽度（唯一的模糊效果，只在内圈）
    var fw2 = VIEW_W - FX * 2, fh2 = FB - FT;

    ctx.save();
    var gaIn = (0.34 * alpha).toFixed(3);
    function warnGrad(x0, y0, x1, y1, a0) {
      var g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(255,44,44,' + a0 + ')');
      g.addColorStop(1, 'rgba(255,44,44,0)');
      return g;
    }
    // —— 向内宽渐层（只画框内）——
    ctx.fillStyle = warnGrad(0, FT, 0, FT + IN_GLOW, gaIn);
    ctx.fillRect(FX, FT, fw2, IN_GLOW);
    ctx.fillStyle = warnGrad(0, FB, 0, FB - IN_GLOW, gaIn);
    ctx.fillRect(FX, FB - IN_GLOW, fw2, IN_GLOW);
    ctx.fillStyle = warnGrad(FX, 0, FX + IN_GLOW, 0, gaIn);
    ctx.fillRect(FX, FT, IN_GLOW, fh2);
    ctx.fillStyle = warnGrad(VIEW_W - FX, 0, VIEW_W - FX - IN_GLOW, 0, gaIn);
    ctx.fillRect(VIEW_W - FX - IN_GLOW, FT, IN_GLOW, fh2);

    // —— 红框实线（紧贴边缘、锐利无外扩辉光）——
    ctx.strokeStyle = 'rgba(255,60,60,' + (0.9 * alpha).toFixed(3) + ')';
    ctx.lineWidth = 3;
    ctx.strokeRect(FX, FT, fw2, fh2);

    // —— 「危险靠近」：红框顶边中央、骑线 ——
    var title = String(warning.title || '危险靠近');
    var fs = 25, tracking = 7;
    ctx.font = 'bold ' + fs + 'px ' + UI_FONT;
    var widths = [], total = 0, i;
    for (i = 0; i < title.length; i++) { widths.push(ctx.measureText(title.charAt(i)).width); total += widths[i] + tracking; }
    total -= tracking;
    var boxPadX = 12, boxPadY = 8;
    var boxW = total + boxPadX * 2 + 10;
    var boxH = fs + boxPadY * 2;
    var boxCx = VIEW_W * 0.5;
    var boxTop = FT - boxH * 0.5;
    // 平行四边形暗色 HUD 底板（斜角与文字斜切一致）
    ctx.beginPath();
    ctx.moveTo(boxCx - boxW * 0.5 + 8, boxTop);
    ctx.lineTo(boxCx + boxW * 0.5 + 2, boxTop);
    ctx.lineTo(boxCx + boxW * 0.5 - 8, boxTop + boxH);
    ctx.lineTo(boxCx - boxW * 0.5 - 2, boxTop + boxH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(12,10,16,' + (0.62 * alpha).toFixed(3) + ')';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,86,86,' + (0.6 * alpha).toFixed(3) + ')';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    var ty = boxTop + boxH * 0.5 + 1;
    var k = 0.16;
    ctx.transform(1, 0, -k, 1, 0, 0);
    var tx = boxCx - total * 0.5 + k * ty;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    function warnDrawChars(fillStyle, strokeStyle) {
      var x = tx;
      for (i = 0; i < title.length; i++) {
        if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fillText(title.charAt(i), x, ty); }
        if (strokeStyle) { ctx.strokeStyle = strokeStyle; ctx.lineWidth = 1.2; ctx.strokeText(title.charAt(i), x, ty); }
        x += widths[i] + tracking;
      }
    }
    warnDrawChars('rgba(255,236,236,' + alpha.toFixed(3) + ')', null);
    warnDrawChars(null, 'rgba(255,222,64,' + (0.9 * alpha).toFixed(3) + ')');
    ctx.restore();

    // —— 指向乌鸦出现位置的闪烁箭头（不受文字斜切 transform 影响，单独 save/restore）——
    ctx.save();
    var ay = clamp(Number(warning.y) || VIEW_H * 0.35, FT + 70, FB - 70);
    var fromRight = String(warning.side || 'right') === 'right';
    var ax = fromRight ? (VIEW_W - FX - 34) : (FX + 34);
    var dir = fromRight ? -1 : 1;   // -1：箭头朝左（乌鸦从右侧进入）
    ctx.translate(ax, ay);
    ctx.scale(dir, 1);
    ctx.shadowColor = 'rgba(255,44,44,' + (0.95 * alpha).toFixed(3) + ')';
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(255,64,64,' + alpha.toFixed(3) + ')';
    ctx.beginPath();               // 箭头 = 三角头 + 短箭杆
    ctx.moveTo(-30, 0);
    ctx.lineTo(-2, -19);
    ctx.lineTo(-2, -7);
    ctx.lineTo(30, -7);
    ctx.lineTo(30, 7);
    ctx.lineTo(-2, 7);
    ctx.lineTo(-2, 19);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,222,64,' + (0.75 * alpha).toFixed(3) + ')';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // —— 皮肤能力特效（画在角色之前，作为背景层，不遮挡角色本身）——

  // 2026-10-05 蝠侠·滑翔：身后金色速度线，呼应展翼滑翔的姿态（无文字提示，按用户要求）。
  function drawBatGlideAura(sx, py, alpha) {
    if (!isFinite(sx) || !isFinite(py)) return;
    var t = (typeof cfg.nowSec === 'function' ? Number(cfg.nowSec()) : 0) || 0;
    var dir = (Number(cfg.player.faceDir) || 1) >= 0 ? 1 : -1;
    ctx.save();
    ctx.globalAlpha = alpha * 0.5;
    ctx.strokeStyle = '#f4d35e';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      var phase = (t * 2.4 + i * 0.5) % 1;
      var len = 26 - phase * 18;
      var off = 14 + phase * 30;
      var yy = py + (i - 1) * 9;
      var x0 = sx - dir * off, x1 = x0 - dir * len;
      ctx.globalAlpha = alpha * 0.5 * (1 - phase);
      ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy); ctx.stroke();
    }
    ctx.restore();
  }

  // 2026-10-01 白娘子·水漫金山：脚下升起的大喷泉（竖向水柱 + 四散水花）。
  function drawFloodFountain(fx) {
    if (!fx || !fx.active) return;
    var life = Math.max(0.001, Number(fx.duration) || 1);
    var p = clamp(Number(fx.timer) / life, 0, 1);
    var sx = worldToScreenX(fx.x);
    var baseY = fx.y;
    var height = 300 * (1 - Math.pow(1 - p, 2));
    ctx.save();
    ctx.globalAlpha = 0.85 * (1 - p * 0.55);
    var grad = ctx.createLinearGradient(0, baseY, 0, baseY - height);
    grad.addColorStop(0, 'rgba(143,201,255,.95)');
    grad.addColorStop(0.55, 'rgba(223,243,255,.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx - 30, baseY);
    ctx.quadraticCurveTo(sx - 16, baseY - height * 0.6, sx - 6, baseY - height);
    ctx.lineTo(sx + 6, baseY - height);
    ctx.quadraticCurveTo(sx + 16, baseY - height * 0.6, sx + 30, baseY);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(63,127,191,.55)'; ctx.lineWidth = 1.6; ctx.stroke();
    // 底座水花
    ctx.fillStyle = 'rgba(234,246,255,.85)';
    ctx.beginPath(); ctx.ellipse(sx, baseY - 4, 46 + p * 26, 14 + p * 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 2026-10-01 杭州彩蛋：漫画风可爱蛇形（蛇头由手指驱动，蛇身跟随摆动）。
  function drawSnakeForm(state) {
    if (!state || !state.active) return;
    // 【真蛇 V1】优先用真实白/青蛇 PNG 做分段蒙皮渲染（S 型摆动 + 蛇信 + 头部刚性）；
    // 素材未加载/失败时返回 false，下方原卡通蛇兜底绘制，绝不黑屏。
    if (realSnake.drawWithStatus(ctx, state, worldToScreenX)) return;
    var qing = state.kind === 'qing';
    var bodyA = qing ? '#2f9e63' : '#dff0fb';
    var bodyB = qing ? '#7ce0a8' : '#ffffff';
    var outline = qing ? '#155c37' : '#4b7fa6';
    var sx = worldToScreenX(state.headX);
    var hy = state.headY;
    var t = Number(state.phase) || 0;
    var facing = Number(state.facing) || 1;

    // 收集蛇身关节点：头 + 各节
    var pts = [{ x: sx, y: hy }];
    var segs = state.segments || [];
    for (var i = 0; i < segs.length; i++) {
      pts.push({ x: worldToScreenX(segs[i].x), y: segs[i].y });
    }
    // 蛇身做正弦摆动，看起来像在游
    for (var w = 1; w < pts.length; w++) {
      var amp = 5 + w * 0.9;
      pts[w].y += Math.sin(t * 7 - w * 0.7) * amp * 0.35;
    }

    ctx.save();
    // 蛇身：由粗到细
    for (var s = pts.length - 1; s >= 1; s--) {
      var a = pts[s], b = pts[s - 1];
      var ratio = 1 - (s - 1) / Math.max(1, pts.length - 1);
      var rad = 4 + 11 * ratio;
      ctx.strokeStyle = outline;
      ctx.lineWidth = rad * 2 + 3;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = (s % 2 === 0) ? bodyB : bodyA;
      ctx.lineWidth = rad * 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    // 蛇头
    var headR = 17;
    ctx.save();
    ctx.translate(sx, hy);
    ctx.scale(facing, 1);
    // 头顶呆毛（小青一片叶、白娘子一朵小花）
    ctx.fillStyle = qing ? '#49c39e' : '#ffd6ea';
    ctx.beginPath();
    ctx.ellipse(-2, -headR - 7, 5.5, 4.5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // 头轮廓
    ctx.fillStyle = bodyB;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(0, 0, headR, headR * 0.88, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 眼睛（漫画大眼）
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(4, -4, 6.2, 6.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-6, -4, 5.2, 6.0, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b2430';
    ctx.beginPath(); ctx.arc(5.6, -3.4, 3.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-4.8, -3.4, 2.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(6.8, -5.0, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-3.8, -4.8, 0.9, 0, Math.PI * 2); ctx.fill();
    // 腮红
    ctx.fillStyle = qing ? 'rgba(255,140,170,.45)' : 'rgba(255,150,180,.5)';
    ctx.beginPath(); ctx.ellipse(9, 3.6, 4.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-10, 3.0, 3.6, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    // 嘴（微笑）
    ctx.strokeStyle = outline; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(2, 6); ctx.quadraticCurveTo(7, 9.5, 12, 5.5); ctx.stroke();
    ctx.restore();

    // 剩余时间小徽章
    var remain = Math.max(0, Number(state.timer) || 0);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = 'rgba(16,21,33,.72)';
    var bw = 62, bh = 20;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(sx - bw / 2, hy - 46, bw, bh, 10);
    else ctx.rect(sx - bw / 2, hy - 46, bw, bh);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('蛇形 ' + remain.toFixed(1) + 's · 点击转向', sx, hy - 35.5);
    ctx.restore();
  }

  function drawPlayer(focusX) {
    var visual = cfg.getPlayerVisual();
    var player = cfg.player;
    var portal = cfg.portalState || {};
    var enteringPortal = !!portal.entryActive;
    var playerAlpha = enteringPortal ? clamp(Number(portal.playerAlpha), 0, 1) : 1;
    if ((Number(player.crowBlinkTimer) || 0) > 0) {
      var blinkDuration = Math.max(0.1, Number(player.crowBlinkDuration) || 0.56);
      var blinkElapsed = blinkDuration - Number(player.crowBlinkTimer);
      var blinkPhase = Math.floor(Math.max(0, blinkElapsed) / (blinkDuration / 4));
      if (blinkPhase % 2 === 1) playerAlpha *= 0.16;
    }
    var hitDuration = Math.max(0.001, Number(player.hitDuration) || 0.18);
    var hitRemaining = clamp((Number(player.hitTimer) || 0) / hitDuration, 0, 1);
    var hitElapsed = 1 - hitRemaining;
    var hitWobble = hitRemaining > 0 ? Math.sin(hitElapsed * Math.PI * 4.5) * hitRemaining * 0.045 : 0;
    var hitDeform = null;
    if (hitRemaining > 0) {
      var hitWave = Math.sin(hitElapsed * Math.PI * 3.5 + Math.PI * 0.5) * hitRemaining;
      var hitAmount = clamp(hitWave * 0.075 * clamp(Number(player.hitIntensity) || 1, 0.55, 1.35), -0.065, 0.09);
      hitDeform = {
        amount: hitAmount,
        angle: Math.atan2(Number(player.hitNormalY) || 0, Number(player.hitNormalX) || 1)
      };
    }
    var sx = worldToScreenX(player.x, focusX);

    if (enteringPortal) {
      var entryT = clamp((Number(portal.entryTimer) || 0) / Math.max(0.001, Number(portal.entryDuration) || 0.88), 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var glowR = 32 + entryT * 34;
      var pg = ctx.createRadialGradient(sx, player.y, 0, sx, player.y, glowR);
      pg.addColorStop(0, 'rgba(255,255,255,' + (0.76 * playerAlpha) + ')');
      pg.addColorStop(0.28, 'rgba(255,222,120,' + (0.44 * playerAlpha) + ')');
      pg.addColorStop(0.62, 'rgba(255,109,225,' + (0.27 * playerAlpha) + ')');
      pg.addColorStop(1, 'rgba(96,230,255,0)');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(sx, player.y, glowR, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 2026-10-01：变蛇期间不画人形态，改画漫画风蛇形（画完直接返回）。
    if (cfg.isSnakeFormActive && cfg.snakeForm) {
      if (!enteringPortal) drawSnakeForm(cfg.snakeForm);
      return;
    }
    // 能力特效：进传送门时角色在发光，叠加特效会糊成一团，故直接跳过。
    if (!enteringPortal && playerAlpha > 0.01) {
      // 蝠侠·滑翔：身后三道金色速度线（纯视觉提示，不画任何文字）
      if (Number(player.gliding) > 0) drawBatGlideAura(sx, player.y, playerAlpha);
    }

    if (playerAlpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= playerAlpha;
    if (enteringPortal && playerAlpha > 0.7) {
      ctx.shadowColor = 'rgba(255,255,255,.95)';
      ctx.shadowBlur = 10;
    }
    if ((Number(player.fartTimer) || 0) > 0) {
      // 2026-10-05：没有专属 fart 图的皮肤（蝠侠）不回落经典阿蜥放屁图 → 画自己的翻滚表（新图）。
      // 2026-10-05 修正：classic 的放屁图走 cfg.fartSprite 兜底（drawFartPoseFrame 内部解析），必须照常画。
      var _fartSrc = getActiveAuxSpriteSource('fart', null, null);
      var _fartSkin = getActiveSkinVisual();
      if (_fartSrc.custom || !_fartSkin || _fartSkin.id === 'classic') {
        // 2026-09-29 用户要求：放屁图整体缩小为 90%。
        drawFartPoseFrame(sx, player.y, visual.scale * 0.97 * 0.90 * skinFartDrawScale(), Number(player.fartDirection) || Number(player.faceDir) || -1);
      } else {
        drawCurlFrame(visual.curlFrame, sx, player.y, 0.644 * 1.03 * 0.90 * skinCurlDrawScale(), hitWobble + (Number(visual.curlRotationOffset) || 0), Number(player.faceDir) || 1, hitDeform, Number(player.curlBlinkState) || 0);
      }
      // 2026-09-30 用户要求：翻滚（蜷缩）图整体缩小为 90%（与放屁图同一套写法：末尾乘 0.90）。
      // 想还原就把 0.90 改回 1.0。
    } else if (visual.mode === 'glide') drawGlideFrame(sx, player.y, 0.62 * skinGlideDrawScale(), Number(player.faceDir) || 1, player.animTime);   // 2026-10-10：蝠侠滑翔图缩小（skinGlideDrawScale bat 0.72）
    else if (visual.mode === 'curl') drawCurlFrame(visual.curlFrame, sx, player.y, 0.644 * 1.03 * 0.90 * skinCurlDrawScale(), hitWobble + (Number(visual.curlRotationOffset) || 0), Number(player.faceDir) || 1, hitDeform, Number(player.curlBlinkState) || 0);
    else if (visual.mode === 'victory') {
      // 2026-10-05：没有专属 victory 图但有滑翔立绘的皮肤（蝠侠）→ 用滑翔图（展翼=庆祝），不回落经典阿蜥。
      var _victorySrc = getActiveAuxSpriteSource('victory', null, null);
      if (_victorySrc.custom) drawVictoryPoseFrame(cfg.finishState.poseIndex || 0, sx, player.y, 0.74 * skinVictoryDrawScale(), 1);
      else if (getActiveAuxSpriteSource('glide', null, null).custom) drawGlideFrame(sx, player.y, 0.62 * skinVictoryDrawScale(), Number(player.faceDir) || 1, player.animTime);   // 蝠侠过关=滑翔图（0.62×0.85，2026-10-10 放大）
      else drawVictoryPoseFrame(cfg.finishState.poseIndex || 0, sx, player.y, 0.74 * skinVictoryDrawScale(), 1);
    }
    else if (visual.mode === 'dizzy') {
      // 2026-10-05：无专属 360 表的皮肤（bat）死亡眩晕不回落经典阿蜥眩晕图 → 画自己的翻滚表（新图）。
      // 尺寸沿用平时翻滚的视觉尺寸（死亡时大小突变会显得突兀），加 hitWobble 轻微晃动。
      // 2026-10-05 修正：classic 用 axi_dizzy 眩晕图（其 360 表在 sprite.manifest，不在 skinSpriteManifests），必须恢复原判断。
      var _dizzySkin = getActiveSkinVisual();
      // 2026-10-09：蝠侠接入真实 360 表后，上面「有 360 表 → 共用经典眩晕图」的约定会把它切成
      // 经典阿蜥的眩晕图（绿色阿蜥）＝死亡画面串皮。蝠侠死亡继续画自己的团身球，
      // 与它平时滚动的形象一致（它平时就是团成一球的，不是站着的人形）。
      if (!_dizzySkin || _dizzySkin.id === 'classic'
          || (_dizzySkin.id !== 'bat' && cfg.skinSpriteManifests && cfg.skinSpriteManifests[_dizzySkin.id])) {
        drawDizzyFrame(sx, player.y, visual.scale, hitWobble);
      } else {
        drawCurlFrame(visual.curlFrame, sx, player.y, 0.644 * 1.03 * 0.90 * skinCurlDrawScale(), hitWobble + (Number(visual.curlRotationOffset) || 0), Number(player.faceDir) || 1, null, 0);
      }
    }
    else drawSpriteFrame(visual.frameIndex, sx, player.y, visual.scale * 0.97 * skin360DrawScale(), hitWobble + (Number(visual.spriteRotationOffset) || 0), hitDeform);
    drawSkinCostumeOverlay(visual, sx, player.y);
    if (player.pressOpenTimer > 0 && player.attachIndex === null) {
      // 2026-10-05：张嘴贴层按 360 表锚点定位；无专属 360 表的皮肤（bat，空中姿态走翻滚表）不画，避免错位悬空。
      // 2026-10-05 修正：classic 的 360 表在 sprite.manifest（非 skinSpriteManifests），张嘴贴层必须照常绘制。
      var _pressSkin = getActiveSkinVisual();
      // 2026-10-09：蝠侠接入真实 360 表后本会开始画张嘴贴层，但两层原因都不该画 ——
      //   ① 蝠侠戴全罩面头盔，没有「张开的嘴」这个画面可贴；
      //   ② 该贴层内部用的是 cfg.sprite.manifest（经典阿蜥表）的锚点定位，对任何非 classic
      //      皮肤都是错位的绿椭圆（既有实现，改动面大，另案处理）。
      // 故蝠侠显式跳过，维持 2026-10-05「蝠侠不画张嘴贴层」的行为。
      if (_pressSkin && _pressSkin.id !== 'bat'
          && (_pressSkin.id === 'classic' || (cfg.skinSpriteManifests && cfg.skinSpriteManifests[_pressSkin.id]))) {
        drawPressOpenOverlay(sx, player.y, visual);
      }
    }
    ctx.restore();
  }

  function drawSoulSprite(focusX) {
    var soul = cfg.soulState;
    if (!soul || !soul.active) return;
    var duration = Math.max(0.001, soul.duration || 1.5);
    var progress = clamp((soul.timer || 0) / duration, 0, 1);
    var eased = 1 - Math.pow(1 - progress, 2);
    var x = worldToScreenX(soul.x, focusX) + Math.sin(progress * Math.PI * 4) * 5;
    var y = soul.y - eased * 150;
    var alpha = progress < 0.78 ? 0.96 : clamp((1 - progress) / 0.22, 0, 1) * 0.96;
    var pulse = 1 + Math.sin(progress * Math.PI * 8) * 0.055;
    var sc = cfg.soulConfig || { frameWidth: 64, frameHeight: 64, logicalFrameWidth: 64, logicalFrameHeight: 64, frameCount: 4 };
    var fw = sc.frameWidth || 64, fh = sc.frameHeight || 64;
    var lw = sc.logicalFrameWidth || fw, lh = sc.logicalFrameHeight || fh;
    var count = sc.frameCount || 4;
    var frame = Math.floor((soul.timer || 0) * 8) % count;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(pulse, pulse);

    ctx.strokeStyle = '#ffe99b';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -31, 19, 6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = alpha * 0.34;
    ctx.fillStyle = '#fff5b8';
    ctx.beginPath(); ctx.arc(0, -4, 40 + Math.sin(progress * Math.PI * 6) * 4, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = alpha;

    if (cfg.soulSprite && cfg.soulSprite.ready) {
      ctx.drawImage(cfg.soulSprite.image, frame * fw, 0, fw, fh, -lw * 0.5, -lh * 0.5, lw, lh);
    } else {
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#dffcff';
      ctx.fillRect(-18, -21, 36, 30);
      ctx.fillRect(-14, 9, 8, 10); ctx.fillRect(-2, 9, 8, 14); ctx.fillRect(10, 9, 8, 8);
      ctx.fillStyle = '#73e6c8'; ctx.fillRect(-10, -7, 7, 7); ctx.fillRect(5, -7, 7, 7);
      ctx.fillStyle = '#173b46'; ctx.fillRect(-8, -5, 3, 3); ctx.fillRect(7, -5, 3, 3);
      ctx.fillStyle = '#ff91b8'; ctx.fillRect(-4, 4, 8, 3);
    }
    ctx.restore();
  }

  function drawSoulDepartureOverlay() {
    var soul = cfg.soulState;
    if (!soul || !soul.active) return;
    var progress = clamp((soul.timer || 0) / Math.max(0.001, soul.duration || 1.5), 0, 1);
    ctx.save();
    var g = ctx.createRadialGradient(VIEW_W * 0.5, VIEW_H * 0.56, 20, VIEW_W * 0.5, VIEW_H * 0.56, VIEW_H * 0.62);
    g.addColorStop(0, 'rgba(255,248,190,' + (0.10 + progress * 0.08) + ')');
    g.addColorStop(1, 'rgba(4,8,16,' + (0.18 + progress * 0.22) + ')');
    ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.68 * Math.sin(progress * Math.PI)) + ')';
    ctx.font = 'bold 20px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText('灵魂升天……', VIEW_W * 0.5, 150);
    ctx.restore();
  }

  function drawPressOpenOverlay(screenX, screenY, visual) {
    var player = cfg.player;
    var t = 1 - clamp(player.pressOpenTimer / Math.max(0.001, player.pressOpenDuration || 0.085), 0, 1);
    var open = 0.35 + t * 0.65;
    var fw = (cfg.sprite.manifest && (cfg.sprite.manifest.logicalFrameWidth || cfg.sprite.manifest.frameWidth)) || 128;
    var fh = (cfg.sprite.manifest && (cfg.sprite.manifest.logicalFrameHeight || cfg.sprite.manifest.frameHeight)) || 128;
    var anchors = (cfg.sprite.manifest && cfg.sprite.manifest.mouthAnchors) || [];
    var anchor = anchors[visual.frameIndex] || { x: fw * 0.5, y: fh * 0.24 };
    var ox = (anchor.x - fw * 0.5) * visual.scale, oy = (anchor.y - fh * 0.5) * visual.scale;
    var rr = Number(visual.spriteRotationOffset) || 0, rc = Math.cos(rr), rs = Math.sin(rr);
    var mouthX = screenX + rc*ox - rs*oy;
    var mouthY = screenY + rs*ox + rc*oy;
    ctx.save();
    ctx.translate(mouthX, mouthY);
    ctx.rotate(visual.angle);
    ctx.scale(visual.scale, visual.scale);
    // 2026-10-13：移除原本的绿色椭圆（#65d74f 外圈 + #7df062 内圈）。
    // 那是张嘴贴层的程序化占位色：按住出舌的第一帧舌头尚未伸出、口腔空着，
    // 绿椭圆裸露在舌根位置，看起来就是一个绿色圆球（用户实测反馈）。
    // 嘴腔本就该是暗红，这里只保留深红口腔，并随按住进度淡入，
    // 首帧不再有任何突发色块。
    ctx.globalAlpha = clamp(t / 0.35, 0, 1);
    ctx.fillStyle = '#7a0622';
    ctx.beginPath(); ctx.ellipse(0, 3 + open * 2, 5 + open * 1.6, 2.4 + open * 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function applyHitDeformation(deform) {
    if (!deform) return;
    var amount = clamp(Number(deform.amount) || 0, -0.08, 0.10);
    if (Math.abs(amount) < 0.0001) return;
    var angle = Number(deform.angle) || 0;
    ctx.rotate(angle);
    ctx.scale(1 - amount, 1 + amount * 0.55);
    ctx.rotate(-angle);
  }

  function drawSpriteFrame(frameIndex, x, y, scale, rot, deform) {
    scale = scale || 1; rot = rot || 0;
    var skinSpriteSource = getActiveSkinSpriteSource();
    var activeSpriteAsset = skinSpriteSource.asset || cfg.sprite;
    var manifest = skinSpriteSource.manifest || { frameWidth: 128, frameHeight: 128, logicalFrameWidth: 128, logicalFrameHeight: 128, frameCount: 24 };
    var fw = manifest.frameWidth || 128, fh = manifest.frameHeight || 128;
    var lw = manifest.logicalFrameWidth || fw, lh = manifest.logicalFrameHeight || fh;
    var count = manifest.frameCount || 24;
    var frame = ((Math.round(frameIndex) % count) + count) % count;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    applyHitDeformation(deform);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    if (activeSpriteAsset && activeSpriteAsset.ready) {
      var columns = Math.max(1, Number(manifest.columns || manifest.sheetColumns) || count);
      var sourceX = (frame % columns) * fw;
      var sourceY = Math.floor(frame / columns) * fh;
      ctx.drawImage(activeSpriteAsset.image, sourceX, sourceY, fw, fh, -lw * 0.5, -lh * 0.5, lw, lh);
    } else {
      ctx.fillStyle = '#61df58';
      ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawFartPoseFrame(x, y, scale, faceDir) {
    scale = scale || 1;
    var source = getActiveAuxSpriteSource('fart', cfg.fartSprite, cfg.fartConfig || { frameWidth: 110, frameHeight: 110, logicalFrameWidth: 110, logicalFrameHeight: 110 });
    var fc = source.config || {};
    var fw = fc.frameWidth || 134, fh = fc.frameHeight || 128;
    var lw = fc.logicalFrameWidth || fw, lh = fc.logicalFrameHeight || fh;
    var fartAsset = source.asset;
    // 原图用于向左飞；向右飞时只做水平镜像，技能期间保持静态、不旋转。
    var mirrorX = Number(faceDir) > 0 ? -1 : 1;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale * mirrorX, scale);
    if (fartAsset && fartAsset.ready) {
      // 单帧图若实际像素略有差异（例如导出时裁掉透明边），读取真实像素做源裁剪，逻辑显示尺寸保持不变。
      var sourceW = fartAsset.image && fartAsset.image.width ? fartAsset.image.width : fw;
      var sourceH = fartAsset.image && fartAsset.image.height ? fartAsset.image.height : fh;
      ctx.drawImage(fartAsset.image, 0, 0, sourceW, sourceH, -lw * 0.5, -lh * 0.5, lw, lh);
    } else {
      ctx.scale(mirrorX, 1);
      drawSpriteFrame(0, 0, 0, 1, 0);
    }
    ctx.restore();
  }

  // 2026-10-09 白娘子/小青：翻滚表未定稿 → 用代码画的圆球代替（配色来自 SKIN_DEFS.curlBall）。
  // 在 drawCurlFrame 的变换空间内绘制（ctx 已含位移/hitDeform/滚动 rot/镜像/scale）。
  // r = curl 帧逻辑宽 × 0.43 —— 与经典阿蜥团身球在帧内的占比（138/160 ≈ 0.86 直径）一致，
  // 因此球径自动与经典阿蜥滚动时一样大；_SKIN_DEFS 里删掉 curlBall 字段即可恢复精灵图。
  function drawSkinCurlBall(b, frameLogical) {
    var r = frameLogical * 0.43;
    ctx.fillStyle = b.base;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    // 下侧暗面（体积感）
    ctx.fillStyle = b.shade;
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.15, Math.PI * 0.85);
    ctx.arc(0, -r * 0.18, r * 0.985, Math.PI * 0.85, Math.PI * 0.15, true);
    ctx.closePath(); ctx.fill();
    // 两段弧形斑纹 —— ctx 已按滚动角 rot 旋转，滚动时斑纹跟着转，球「滚得动」
    ctx.strokeStyle = b.band;
    ctx.lineWidth = r * 0.16;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.52, -Math.PI * 0.28, Math.PI * 0.42); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.52, Math.PI * 0.72, Math.PI * 1.42); ctx.stroke();
    // 高光
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.ellipse(-r * 0.34, -r * 0.40, r * 0.16, r * 0.10, -0.6, 0, Math.PI * 2); ctx.fill();
    // 描边
    ctx.strokeStyle = b.outline;
    ctx.lineWidth = Math.max(1.2, r * 0.075);
    ctx.beginPath(); ctx.arc(0, 0, r - ctx.lineWidth * 0.5, 0, Math.PI * 2); ctx.stroke();
  }

  function drawCurlFrame(frameIndex, x, y, scale, rot, faceDir, deform, blinkState) {
    scale = (scale || 1) * 0.96; rot = rot || 0; // 2026-09-07：翻滚精灵整体缩至 0.96 倍
    var source = getActiveAuxSpriteSource('curl', cfg.curlSprite, cfg.curlConfig || {});
    var cc = source.config || {};
    var fw = cc.frameWidth || 144, fh = cc.frameHeight || 144;
    var lw = cc.logicalFrameWidth || 128, lh = cc.logicalFrameHeight || 128;
    var count = cc.frameCount || 24;
    var frame = ((Math.round(frameIndex) % count) + count) % count;
    // 2026-09-07：翻滚精灵仅用主图；蛛侠启用时自动切到同规格的专属36帧图集。
    var activeCurlSprite = source.asset;
    // 图1原始朝向为向右；向左移动时对整张离散旋转帧做水平镜像。
    var mirrorX = Number(faceDir) < 0 ? -1 : 1;
    // 子帧旋转 rot 在镜像坐标系下方向与底图帧步进相反，会在每个 cf 边界与 rot 同向跳变（净跳 ~20°）造成回跳卡顿。
    // 镜像时把 rot 反向，使子帧平滑方向与帧步进一致，左向翻滚同样连续。
    if (mirrorX < 0) rot = -rot;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    applyHitDeformation(deform);
    ctx.rotate(rot);
    ctx.scale(scale * mirrorX, scale);
    // 2026-10-09：SKIN_DEFS.curlBall 优先 —— 白娘子/小青翻滚表未定稿，先画代码圆球。
    var _ballSkin = getActiveSkinVisual();
    if (_ballSkin && _ballSkin.curlBall) {
      drawSkinCurlBall(_ballSkin.curlBall, Math.min(lw, lh));
    } else if (activeCurlSprite && activeCurlSprite.ready) {
      var columns = Math.max(1, Number(cc.columns) || count);
      var sourceX = (frame % columns) * fw;
      var sourceY = Math.floor(frame / columns) * fh;
      ctx.drawImage(activeCurlSprite.image, sourceX, sourceY, fw, fh, -lw * 0.5, -lh * 0.5, lw, lh);
    } else {
      ctx.fillStyle = '#61df58';
      ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 2026-10-05 蝠侠·滑翔：展翼平飞专用立绘（4 帧扇翅循环），底图朝右，向左飞时水平镜像。
  // 与 curl 的差别：不按 player.angle 旋转（滑翔是平飞姿态，旋转反而奇怪），只做镜像 + 帧动画。
  function drawGlideFrame(x, y, scale, faceDir, time) {
    var source = getActiveAuxSpriteSource('glide', cfg.glideSprite, cfg.glideConfig || {});
    var gc = source.config || {};
    var fw = gc.frameWidth || 320, fh = gc.frameHeight || 320;
    var lw = gc.logicalFrameWidth || 320, lh = gc.logicalFrameHeight || 320;
    var count = Math.max(1, Number(gc.frameCount) || 4);
    var columns = Math.max(1, Number(gc.columns) || count);
    var fps = Number(gc.fps) || 7;
    var frame = ((Math.floor((time || 0) * fps) % count) + count) % count;
    var mirrorX = Number(faceDir) < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale * mirrorX, scale);
    if (source.asset && source.asset.ready) {
      var sourceX = (frame % columns) * fw;
      var sourceY = Math.floor(frame / columns) * fh;
      ctx.drawImage(source.asset.image, sourceX, sourceY, fw, fh, -lw * 0.5, -lh * 0.5, lw, lh);
    } else {
      // 图未就绪时的兜底：深色小圆，绝不显示成空气
      ctx.fillStyle = '#3b3b46';
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawSprite(name, time, x, y, scale, flip, rot) {
    scale = scale || 1; flip = flip || false; rot = rot || 0;
    var manifest = cfg.sprite.manifest || { animations: {}, frameCount: 24 };
    var animations = manifest.animations || {};
    var anim = animations[name] || animations.air_curl || animations.idle || { start: 0, frames: 1, fps: 1 };
    var localFrame = Math.floor(time * (anim.fps || 1)) % Math.max(1, anim.frames || 1);
    var frame = (anim.start || 0) + localFrame;
    if (flip) frame = ((manifest.frameCount || 24) - frame) % (manifest.frameCount || 24);
    drawSpriteFrame(frame, x, y, scale, rot);
  }

  function drawVictoryPoseFrame(frameIndex, x, y, scale, alpha) {
    scale = scale || 2.2; alpha = alpha === undefined ? 1 : alpha;
    var source = getActiveAuxSpriteSource('victory', cfg.victorySprite, cfg.victoryConfig || {});
    var vc = source.config || {};
    var fw = vc.frameWidth || 180, fh = vc.frameHeight || 180;
    var lw = vc.logicalFrameWidth || fw, lh = vc.logicalFrameHeight || fh;
    var count = vc.frameCount || 5;
    var frame = ((Math.round(frameIndex) % count) + count) % count;
    var victoryAsset = source.asset;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale, scale);
    if (victoryAsset && victoryAsset.ready) {
      ctx.drawImage(victoryAsset.image, frame * fw, 0, fw, fh, -lw * 0.5, -lh * 0.5, lw, lh);
    } else {
      drawSpriteFrame(0, 0, 0, 1.8, 0);
    }
    ctx.restore();
  }

  function drawDizzyFrame(x, y, scale, rot) {
    scale = scale || 0.448; rot = rot || 0;
    var dc = cfg.dizzyConfig || { frameWidth: 247, frameHeight: 128, logicalFrameWidth: 247, logicalFrameHeight: 128, frameCount: 1 };
    var fw = dc.frameWidth || 247, fh = dc.frameHeight || 128;
    var lw = dc.logicalFrameWidth || fw, lh = dc.logicalFrameHeight || fh;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y - 24));
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    if (cfg.dizzySprite && cfg.dizzySprite.ready) {
      ctx.drawImage(cfg.dizzySprite.image, 0, 0, fw, fh, -lw * 0.5, -lh * 0.5, lw, lh);
    } else {
      ctx.fillStyle = '#65d74f';
      ctx.beginPath(); ctx.ellipse(0, 0, 90, 36, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe066';
      ctx.beginPath(); ctx.ellipse(20, 4, 50, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#173b46';
      ctx.font = 'bold 22px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('X', 60, 8); ctx.fillText('X', 100, 8);
      ctx.fillStyle = '#ff6fa9';
      ctx.beginPath(); ctx.ellipse(-78, 6, 16, 6, 0.3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawParticles(focusX) {
    ctx.save();
    var particles = cfg.particles || [];
    var step = lowEffects() ? (particles.length > 24 ? 3 : 2) : (balancedEffects() && particles.length > 36 ? 2 : 1);
    for (var i = 0; i < particles.length; i += step) {
      var p = particles[i];
      var pt = p.age / p.life;
      // 2026-10-08：soft 粒子（蛇娘云雾）——先快速淡入再缓慢消散，边缘柔和不生硬。
      var alpha = p.soft
        ? (pt < 0.16 ? pt / 0.16 : Math.max(0, 1 - (pt - 0.16) / 0.84))
        : 1 - pt;
      var pr = p.r + (Number(p.grow) || 0) * p.age;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.soft) {
        // 云朵：外圈淡雾 + 内圈实心的两层叠加，不用渐变（省性能）。
        var sx0 = worldToScreenX(p.x, focusX);
        ctx.globalAlpha = alpha * 0.30;
        ctx.beginPath(); ctx.arc(sx0, p.y, pr * 1.5, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = alpha * 0.88;
        ctx.beginPath(); ctx.arc(sx0, p.y, pr, 0, Math.PI * 2); ctx.fill();
        continue;
      }
      if (p.confetti) {
        ctx.save();
        ctx.translate(worldToScreenX(p.x, focusX), p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(worldToScreenX(p.x, focusX), p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawFloatingTexts(focusX) {
    ctx.save();
    ctx.font = 'bold 20px ' + UI_FONT;
    ctx.textAlign = 'center';
    var texts = cfg.floatingTexts || [];
    for (var i = 0; i < texts.length; i++) {
      var t = texts[i];
      var progress = t.age / t.life;
      ctx.globalAlpha = progress < 0.6 ? 1 : Math.max(0, 1 - (progress - 0.6) / 0.4);
      ctx.fillStyle = t.negative ? '#ff6b6b' : '#fff3a3';
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      ctx.lineWidth = 4;
      var x = worldToScreenX(t.x, focusX);
      var text = t.customText || (t.label ? (t.label + '+' + t.value) : ('+' + t.value));
      ctx.strokeText(text, x, t.y);
      ctx.fillText(text, x, t.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // [V5.9.53] 本命番薯复活额度三格：头像「右侧」横排（与昵称再次对调，用户要求）。
  // 只在对局/暂停/死亡等游戏内场景由 drawTopBar 调用；首页不显示，避免干扰。
  function drawReviveQuotaSlots() {
    var quotaTotal = Math.max(1, Math.round(Number(cfg.reviveQuotaPerLife) || 3));
    var used = Math.max(0, Math.round(Number(cfg.runStats && cfg.runStats.revivePotatoUsed) || 0));
    var slotW = 30, slotH = 30, gap = 9;          // 放大：30px 格（原 19px）
    var startX = 74, startY = 22;                  // 头像右侧（头像右缘 x≈63），垂直居中于头像(y=37)
    var icon = getFoodIcon('golden_sweet_potato', cfg.foodArtAssets);
    ctx.save();
    for (var i = 0; i < quotaTotal; i++) {
      var sx = startX + i * (slotW + gap);
      var spent = i < used;
      // 槽底：未用为深色描边，已用为纯黑填充并画叉，表达「空格」。
      ctx.fillStyle = spent ? '#0a0d0e' : 'rgba(8,14,16,.62)';
      roundRect(ctx, sx, startY, slotW, slotH, 8);
      ctx.fill();
      ctx.strokeStyle = spent ? 'rgba(255,255,255,.20)' : 'rgba(255,214,110,.85)';
      ctx.lineWidth = 2; ctx.stroke();
      if (!spent && icon) {
        ctx.drawImage(icon, sx + 2, startY + 2, slotW - 4, slotH - 4);
      } else if (!spent) {
        ctx.fillStyle = '#f6c14e';
        ctx.font = 'bold 19px ' + UI_FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('薯', sx + slotW * 0.5, startY + slotH * 0.5 + 0.5);
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(sx + 9, startY + 9); ctx.lineTo(sx + slotW - 9, startY + slotH - 9);
        ctx.moveTo(sx + slotW - 9, startY + 9); ctx.lineTo(sx + 9, startY + slotH - 9);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawTopBar() {
    var h = 98;
    var topBarArt = cachedTopBarArt(h);
    ctx.drawImage(topBarArt.canvas, 0, 0, topBarArt.w, topBarArt.h);

    drawCharacterBadge();
    // [V5.9.50] 头像下方绘制本命番薯复活额度三格：可用=金色番薯，已用=黑色空格。
    drawReviveQuotaSlots();

    // HUD 使用开放式排版：不绘制半透明卡片或外框，以字号、色彩和留白建立层级。
    // [v78 用户要求移除] 顶栏三颗心（血量）不再显示——左上角只保留玩家微信头像+昵称。
    //   runStats.hearts 数据保留（救援/复活逻辑不受影响），仅去掉绘制。
    // [V5.9.50] 三格番薯额度（HUD）取代心形，作为「本命可复活几次」的可视化。

    // 中央主信息：星星 + 本局分数，并明确标注“本局得分”。
    var scoreCenterX = 286;
    drawStar(217, 25, 13, '#ffd95c');
    drawDigits(cfg.runStats.score, scoreCenterX, 28, 43, '#ffffff', 'center');

    var scoreLabelW = 98, scoreLabelH = 24, scoreLabelY = 56;
    ctx.save();
    var scoreLabelArt = cachedScoreLabelArt(scoreLabelW, scoreLabelH);
    ctx.drawImage(scoreLabelArt.canvas,
      scoreCenterX - scoreLabelW * 0.5 - scoreLabelArt.pad,
      scoreLabelY - scoreLabelH * 0.5 - scoreLabelArt.pad,
      scoreLabelArt.w, scoreLabelArt.h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px ' + UI_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('本局得分', scoreCenterX, scoreLabelY + 0.5);
    ctx.restore();

    // 累计分数加大，并让“累计”与数字作为一个整体居中。
    var totalScoreText = String(Math.max(0, cfg.progress.totalScore || 0));
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 16px ' + UI_FONT;
    var totalLabel = '累计';
    var totalLabelW = ctx.measureText(totalLabel).width;
    ctx.font = 'bold 28px ' + UI_NUM;
    var totalNumberW = ctx.measureText(totalScoreText).width;
    var totalGap = 9;
    var totalStartX = scoreCenterX - (totalLabelW + totalGap + totalNumberW) * 0.5;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd95c';
    ctx.font = 'bold 16px ' + UI_FONT;
    ctx.fillText(totalLabel, totalStartX, 82);
    ctx.fillStyle = '#ffe276';
    ctx.font = 'bold 28px ' + UI_NUM;
    ctx.fillText(totalScoreText, totalStartX + totalLabelW + totalGap, 82);
    ctx.restore();

    // 连击倍率保留为轻量文字提示，不再增加额外边框。
    var comboActive = cfg.runStats.multiplier > 1 && cfg.runStats.comboTimer > 0;
    if (comboActive) {
      ctx.save();
      ctx.fillStyle = '#ff9eb8';
      ctx.font = 'bold 13px ' + UI_FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('×' + cfg.runStats.multiplier, 337, 55);
      ctx.restore();
    }

    // 技能区：番薯图标与数量同步放大，数量保持更强的视觉优先级。
    var skillIcon = getFoodIcon('golden_sweet_potato', cfg.foodArtAssets);
    ctx.drawImage(skillIcon, 368, 30, 34, 34);
    // [v5.9.21] 显示口径改为「口袋番薯」= 云端库存 + 本局临时加成（core 的 skillCharges()），
    // 不再显示每局硬发的 1 次本地次数，避免「首页 124 颗、进游戏 1 颗」的观感 bug。
    drawDigits(typeof cfg.goldenSkillCharges === 'number' ? cfg.goldenSkillCharges : ((cfg.goldenSkillState && cfg.goldenSkillState.points) || 0), 408, 46, 40, '#ffd85f', 'left');

    if (cfg.isTutorialStage()) {
      var skip = { x: VIEW_W - 56, y: 146, w: 76, h: 46, r: 36 };
      hotspots.skip = skip;
      if (!drawUiSpriteButton('next', skip.x, skip.y, skip.w, skip.h, cfg.uiPressVisual === 'next')) {
        ctx.fillStyle = 'rgba(17,25,38,.72)';
        ctx.beginPath(); ctx.arc(skip.x, skip.y, 24, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.24)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(skip.x, skip.y, 24, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.moveTo(skip.x - 11, skip.y - 8); ctx.lineTo(skip.x - 2, skip.y); ctx.lineTo(skip.x - 11, skip.y + 8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(skip.x - 1, skip.y - 8); ctx.lineTo(skip.x + 8, skip.y); ctx.lineTo(skip.x - 1, skip.y + 8); ctx.closePath(); ctx.fill();
        ctx.fillRect(skip.x + 10, skip.y - 9, 3, 18);
      }
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = 'bold 14px ' + UI_FONT;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,.55)';
      ctx.shadowBlur = 6;
      ctx.fillText('跳过', skip.x, skip.y + 30);
      ctx.restore();
    }
  }

  function drawHeart(x, y, color, scale, active) {
    scale = Number(scale) || 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    if (active && !lowEffects()) {
      ctx.shadowColor = 'rgba(255,91,139,.38)';
      ctx.shadowBlur = balancedEffects() ? 4 : 7;
    }
    ctx.beginPath(); ctx.moveTo(0, 10);
    ctx.bezierCurveTo(-16, -4, -24, 6, 0, 28);
    ctx.bezierCurveTo(24, 6, 16, -4, 0, 10);
    ctx.fill();
    if (active) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,221,231,.30)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStar(x, y, r, color) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + i * (Math.PI * 2 / 5);
      var a2 = a + Math.PI / 5;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a2) * (r * 0.45), Math.sin(a2) * (r * 0.45));
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function drawDigits(value, x, y, size, color, align) {
    size = size || 28; color = color || '#fff'; align = align || 'center';
    ctx.save();
    ctx.font = 'bold ' + size + 'px ' + UI_NUM;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    var str = String(Math.max(0, value));
    var padLen = align === 'center' ? 4 : 2;
    while (str.length < padLen) str = '0' + str;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function portalDistanceFrame(screenX, frameCount) {
    frameCount = Math.max(2, Number(frameCount) || 8);
    if (screenX > VIEW_W) return frameCount - 1;
    var centerX = VIEW_W * 0.5;
    var normalized = clamp((screenX - centerX) / Math.max(1, VIEW_W - centerX), 0, 1);
    return clamp(Math.round(normalized * Math.max(1, frameCount - 2)), 0, frameCount - 2);
  }

  function drawPortal(focusX) {
    var p = cfg.portalState;
    if (!p || !p.active) return;

    var duration = Math.max(0.1, Number(p.spawnDuration) || 0.35);
    var rawGrow = clamp((Number(p.spawnTimer) || 0) / duration, 0, 1);
    var halfW = Math.max(42, Number(p.halfWidth) || Number(p.radius) || 60);
    var halfH = Math.max(64, Number(p.halfHeight) || 95);
    var x = worldToScreenX(Number(p.x) || 0, focusX);
    var y = Number(p.y) || VIEW_H * 0.5;
    var spriteCfg = cfg.portalSpriteConfig || { frameWidth: 256, frameHeight: 409, frameCount: 8 };
    var frameCount = Math.max(2, Number(spriteCfg.frameCount) || 8);
    var frame = portalDistanceFrame(x, frameCount);
    var entryT = p.entryActive
      ? clamp((Number(p.entryTimer) || 0) / Math.max(0.001, Number(p.entryDuration) || 0.88), 0, 1)
      : 0;

    if (x > VIEW_W + halfW * 2.2 || x < -halfW * 2.2) return;

    ctx.save();
    ctx.translate(x, y);
    var appearScale = 0.88 + easeOutBack(rawGrow) * 0.12;
    var impactScale = entryT > 0 ? 1 + Math.sin(entryT * Math.PI) * 0.055 : 1;
    ctx.scale(appearScale * impactScale, appearScale * impactScale);
    ctx.globalAlpha = clamp(rawGrow * 1.45, 0, 1);

    // 穿越门外围金黄色光晕：只保留单圈柔光，不恢复雾层、粒子流或入门爆光。
    var haloPulse = 0.96 + Math.sin(nowSec() * 4.2 + (Number(p.pulse) || 0) * Math.PI * 2) * 0.04;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= 0.78;
    ctx.scale(haloPulse, haloPulse);
    ctx.strokeStyle = 'rgba(255,210,88,.62)';
    ctx.lineWidth = Math.max(5, halfW * 0.095);
    ctx.shadowColor = 'rgba(255,177,38,.95)';
    ctx.shadowBlur = Math.max(18, halfW * 0.34);
    ctx.beginPath();
    ctx.ellipse(0, 0, halfW * 0.91, halfH * 0.95, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 6;
    ctx.strokeStyle = 'rgba(255,236,164,.72)';
    ctx.lineWidth = Math.max(1.5, halfW * 0.028);
    ctx.beginPath();
    ctx.ellipse(0, 0, halfW * 0.91, halfH * 0.95, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (cfg.portalSprite && cfg.portalSprite.ready) {
      var fw = Math.max(1, Number(spriteCfg.frameWidth) || 256);
      var fh = Math.max(1, Number(spriteCfg.frameHeight) || 409);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        cfg.portalSprite.image,
        frame * fw, 0, fw, fh,
        -halfW, -halfH, halfW * 2, halfH * 2
      );
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = 'rgba(255,184,62,.80)';
      ctx.shadowBlur = 24;
      var fallback = ctx.createRadialGradient(0, 0, halfW * 0.10, 0, 0, halfH * 0.88);
      fallback.addColorStop(0, 'rgba(8,5,2,.96)');
      fallback.addColorStop(0.46, 'rgba(44,20,3,.92)');
      fallback.addColorStop(0.72, 'rgba(255,150,34,.72)');
      fallback.addColorStop(1, 'rgba(255,222,113,0)');
      ctx.fillStyle = fallback;
      ctx.beginPath();
      ctx.ellipse(0, 0, halfW * 0.84, halfH * 0.94, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();


    var target = cfg.portalTarget;
    if (target && rawGrow > 0.72 && !p.entryActive && x < VIEW_W + halfW * 0.75) {
      var alpha = clamp((rawGrow - 0.72) / 0.28, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(7,15,34,.82)';
      roundRect(ctx, x - 112, y - halfH - 61, 224, 44, 15); ctx.fill();
      ctx.strokeStyle = 'rgba(255,194,79,.86)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT;
      ctx.fillText('穿越至 第' + target.formalNumber + '关 · ' + target.title, x, y - halfH - 45);
      ctx.fillStyle = 'rgba(255,255,255,.67)'; ctx.font = '10px ' + UI_FONT;
      ctx.fillText(String(target.titleEn || ''), x, y - halfH - 29);
      ctx.restore();
    }
  }

  function drawPortalTransitionOverlay() {
    var state = cfg.scene === 'portal_preview' ? (cfg.portalPreviewState || {}) : (cfg.portalTransitionState || {});
    var t = Math.max(0, Number(state.timer) || 0);
    var travelDuration = Math.max(0.1, Number(state.travelDuration) || 2);
    var whiteDuration = Math.max(0.1, Number(state.whiteDuration) || 1);
    var targetNo = Math.max(1, Math.round(Number(state.formalNumber) || 1));
    var targetTitle = String(state.title || '');
    var targetTitleEn = String(state.titleEn || '');
    var roundAdvance = state.roundAdvance === true;
    var nextRound = Math.max(1, Math.round(Number(state.nextRound) || 1));

    // 传送完成后的白幕：先用柔和彩光洗白，再显示目的地。
    if (t >= travelDuration) {
      var whiteT = clamp((t - travelDuration) / whiteDuration, 0, 1);
      var textIn = easeOutCubic(clamp(whiteT / 0.24, 0, 1));
      var haloFade = clamp(1 - whiteT * 1.25, 0, 1);

      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      if (haloFade > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = haloFade * 0.48;
        var halo = ctx.createRadialGradient(VIEW_W * 0.5, VIEW_H * 0.46, 0, VIEW_W * 0.5, VIEW_H * 0.46, VIEW_H * 0.55);
        halo.addColorStop(0, 'rgba(255,255,255,1)');
        halo.addColorStop(0.22, 'rgba(100,235,255,.90)');
        halo.addColorStop(0.48, 'rgba(187,103,255,.70)');
        halo.addColorStop(0.72, 'rgba(255,94,189,.44)');
        halo.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = textIn;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (roundAdvance) {
        // —————— [v317] 换轮白幕：标题两行 + 说明两行 ——————
        // 倍率一律取 core 下发的 state 值（唯一公式源）；老存档/预览没带值时退回同一套公式。
        var completedRoundNo = Math.max(1, Math.round(Number(state.completedRound) || (nextRound - 1)));
        var lenRate = Number(state.nextRoundLengthMultiplier) > 0
          ? Number(state.nextRoundLengthMultiplier)
          : Math.min(3, 1 + (nextRound - 1) * 0.5);   // [v318] 兜底同 core：3 倍封顶
        var phyRate = Number(state.nextRoundPhysicsMultiplier) > 0
          ? Number(state.nextRoundPhysicsMultiplier)
          : 1 + Math.max(0, nextRound - 1) * 0.05;
        var crowRate = Number(state.nextRoundCrowMultiplier) > 0
          ? Number(state.nextRoundCrowMultiplier)
          : (nextRound <= 2 ? 1 : 1 + Math.max(0, nextRound - 2) * 0.10);
        var lenPct = Math.round((lenRate - 1) * 100);
        var crowText = nextRound <= 2 ? '乌鸦全关' : ('乌鸦速度 ×' + crowRate.toFixed(2));

        // 标题第一行：上一轮完成
        ctx.fillStyle = 'rgba(32,38,56,.70)';
        ctx.font = 'bold 24px ' + UI_FONT;
        ctx.fillText('第' + roundCnNumber(completedRoundNo) + '轮关卡已完成', VIEW_W * 0.5, VIEW_H * 0.395);

        // 标题第二行：重生在新一轮（本屏主角）
        ctx.fillStyle = '#0f1730';
        ctx.font = 'bold 48px ' + UI_FONT;
        ctx.fillText('重生在第' + roundCnNumber(nextRound) + '轮', VIEW_W * 0.5, VIEW_H * 0.468);

        // 细分隔线，把标题与说明分开
        ctx.strokeStyle = 'rgba(15,23,48,.16)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(VIEW_W * 0.5 - 54, VIEW_H * 0.516);
        ctx.lineTo(VIEW_W * 0.5 + 54, VIEW_H * 0.516);
        ctx.stroke();

        // 说明两行：关卡长度加多少 / 难度增加
        ctx.fillStyle = 'rgba(32,38,56,.62)';
        ctx.font = 'bold 17px ' + UI_FONT;
        ctx.fillText('关卡长度 ×' + lenRate.toFixed(1) + '（+' + lenPct + '%）', VIEW_W * 0.5, VIEW_H * 0.558);
        ctx.fillText('难度增加：移动速度 ×' + phyRate.toFixed(2) + ' · ' + crowText, VIEW_W * 0.5, VIEW_H * 0.606);
        // [v318] 第三行：地图编排（正·反·正）。只有出现镜像段（长度 ≥2 倍）才画；
        //   文案由 core roundMirrorPatternLabelFor 下发，render 不自己推断段数。
        var mirrorLabel = String(state.nextRoundMirrorPattern || '');
        if (mirrorLabel) {
          ctx.fillStyle = 'rgba(32,38,56,.46)';
          ctx.font = 'bold 15px ' + UI_FONT;
          ctx.fillText('地图编排：' + mirrorLabel + '（反段由后往前镜像）', VIEW_W * 0.5, VIEW_H * 0.648);
        }
        ctx.restore();
        return;
      }

      ctx.fillStyle = '#202638';
      ctx.font = 'bold 30px ' + UI_FONT;
      ctx.fillText('即将进入第' + targetNo + '关', VIEW_W * 0.5, VIEW_H * 0.44);

      ctx.fillStyle = '#0f1730';
      ctx.font = 'bold 44px ' + UI_FONT;
      ctx.fillText(targetTitle || ('第' + targetNo + '关'), VIEW_W * 0.5, VIEW_H * 0.52);

      ctx.fillStyle = 'rgba(32,38,56,.58)';
      ctx.font = 'bold 13px ' + UI_FONT;
      if (targetTitleEn) ctx.fillText(targetTitleEn, VIEW_W * 0.5, VIEW_H * 0.575);
      ctx.restore();
      return;
    }

    // 穿越阶段由独立 portal_effect.js 绘制；可强制 WebGL / Canvas，并在失败时自动回退。
    var progress = clamp(t / travelDuration, 0, 1);
    var effectResult = portalEffect.render(ctx, {
      time: t,
      duration: travelDuration,
      progress: progress,
      width: VIEW_W,
      height: VIEW_H,
      mode: state.renderMode || portalEffectConfig.mode || 'auto'
    });
    state.lastMode = effectResult && effectResult.mode ? effectResult.mode : 'none';
    state.lastError = effectResult && effectResult.error ? effectResult.error : '';

    ctx.save();
    // 上下边缘仅做轻度压暗；主要明暗可在 portal_effect_config.js 调整。
    var overlayShade = clamp(Number(portalEffectConfig.edgeShade) || 0.10, 0, 0.8);
    var edgeShade = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    edgeShade.addColorStop(0, 'rgba(0,0,0,' + Math.min(0.28, overlayShade + 0.06) + ')');
    edgeShade.addColorStop(0.22, 'rgba(0,0,0,0)');
    edgeShade.addColorStop(0.72, 'rgba(0,0,0,0)');
    edgeShade.addColorStop(1, 'rgba(0,0,0,' + Math.min(0.34, overlayShade + 0.16) + ')');
    ctx.fillStyle = edgeShade;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // 结尾闪白参数集中在 portal_effect_config.js。
    var flashStart = clamp(Number(portalEffectConfig.flashStart) || 0.84, 0.5, 0.98);
    var flashStrength = clamp(Number(portalEffectConfig.flashStrength) || 0.92, 0, 1);
    var flash = clamp((progress - flashStart) / Math.max(0.001, 1 - flashStart), 0, 1);
    if (flash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (flash * flash * flashStrength) + ')';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    if (portalEffectConfig.showTransitText !== false) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,.68)';
      ctx.fillStyle = 'rgba(255,255,255,.96)';
      ctx.font = 'bold 20px ' + UI_FONT;
      ctx.strokeText('穿越异空间', VIEW_W * 0.5, VIEW_H - 82);
      ctx.fillText('穿越异空间', VIEW_W * 0.5, VIEW_H - 82);
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(255,255,255,.76)';
      ctx.font = 'bold 11px ' + UI_FONT;
      ctx.strokeText('PORTAL TRANSIT', VIEW_W * 0.5, VIEW_H - 58);
      ctx.fillText('PORTAL TRANSIT', VIEW_W * 0.5, VIEW_H - 58);
    }
    ctx.restore();
  }

  function drawPortalPreviewControls() {
    var state = cfg.portalPreviewState || {};
    var modeLabel = state.renderMode === 'webgl' ? '仅 WebGL' : (state.renderMode === 'canvas' ? '仅 Canvas' : '自动模式');
    var actualMode = String(state.lastMode || 'none').toUpperCase();

    ctx.save();
    ctx.fillStyle = 'rgba(4,11,22,.76)';
    roundRect(ctx, 18, 18, VIEW_W - 36, 66, 16); ctx.fill();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px ' + UI_FONT;
    ctx.fillText('穿越动效预览', 34, 42);
    ctx.fillStyle = 'rgba(255,255,255,.70)'; ctx.font = 'bold 11px ' + UI_NUM;
    ctx.fillText(actualMode + ' · ' + modeLabel + (state.lastError ? ' · 编译失败' : ''), 34, 65);

    var exit = { x: VIEW_W - 62, y: 51, w: 92, h: 42 };
    hotspots.portalPreviewExit = exit;
    roundRect(ctx, exit.x - exit.w / 2, exit.y - exit.h / 2, exit.w, exit.h, 12);
    ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText('退出', exit.x, exit.y + 1);

    ctx.fillStyle = 'rgba(4,11,22,.84)';
    roundRect(ctx, 18, VIEW_H - 116, VIEW_W - 36, 98, 18); ctx.fill();
    var pause = { x: 76, y: VIEW_H - 69, w: 100, h: 48 };
    var restart = { x: 190, y: VIEW_H - 69, w: 100, h: 48 };
    var speed = { x: 304, y: VIEW_H - 69, w: 100, h: 48 };
    var mode = { x: 438, y: VIEW_H - 69, w: 126, h: 48 };
    hotspots.portalPreviewPause = pause;
    hotspots.portalPreviewRestart = restart;
    hotspots.portalPreviewSpeed = speed;
    hotspots.portalPreviewMode = mode;
    [pause, restart, speed, mode].forEach(function(btn) {
      roundRect(ctx, btn.x - btn.w / 2, btn.y - btn.h / 2, btn.w, btn.h, 13);
      ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.stroke();
    });
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText(state.paused ? '播放' : '暂停', pause.x, pause.y + 1);
    ctx.fillText('重播', restart.x, restart.y + 1);
    ctx.fillText((Number(state.speed) || 1).toFixed(2).replace(/\.00$/, '') + '×', speed.x, speed.y + 1);
    ctx.font = 'bold 13px ' + UI_FONT; ctx.fillText(modeLabel, mode.x, mode.y + 1);
    ctx.restore();
  }

  function drawUnlockGateConfetti(gate) {
    var list = gate && Array.isArray(gate.confetti) ? gate.confetti : [];
    if (!list.length) return;
    ctx.save();
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var age = Number(p.age) || 0;
      var life = Math.max(0.01, Number(p.life) || 1);
      if (age < 0 || age >= life) continue;
      var fadeIn = Math.min(1, age / 0.10);
      var fadeOut = Math.min(1, (life - age) / 0.55);
      ctx.globalAlpha = Math.max(0, Math.min(fadeIn, fadeOut));
      ctx.save();
      ctx.translate(Number(p.x) || 0, Number(p.y) || 0);
      ctx.rotate(Number(p.rot) || 0);
      ctx.fillStyle = p.color || '#ffffff';
      ctx.fillRect(-(Number(p.w) || 7) * 0.5, -(Number(p.h) || 4) * 0.5, Number(p.w) || 7, Number(p.h) || 4);
      if (i % 5 === 0) {
        ctx.strokeStyle = p.color || '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-(Number(p.w) || 7), 0);
        ctx.quadraticCurveTo(0, (i % 2 ? 6 : -6), Number(p.w) || 7, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawMetalStageWheel(gate) {
    var options = gate && Array.isArray(gate.wheelOptions) ? gate.wheelOptions : [];
    var wheel = { x: VIEW_W / 2, y: 558, w: 314, h: 184 };
    hotspots.unlockGateWheel = wheel;

    ctx.save();
    var outer = ctx.createLinearGradient(wheel.x - wheel.w / 2, 0, wheel.x + wheel.w / 2, 0);
    outer.addColorStop(0, '#59636d');
    outer.addColorStop(0.14, '#dce4e8');
    outer.addColorStop(0.34, '#7d8992');
    outer.addColorStop(0.50, '#f7fafb');
    outer.addColorStop(0.66, '#7d8992');
    outer.addColorStop(0.86, '#dce4e8');
    outer.addColorStop(1, '#59636d');
    roundRect(ctx, wheel.x - wheel.w / 2, wheel.y - wheel.h / 2, wheel.w, wheel.h, 28);
    ctx.fillStyle = outer; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.78)'; ctx.lineWidth = 2; ctx.stroke();

    var inner = { x: wheel.x, y: wheel.y, w: wheel.w - 26, h: wheel.h - 24 };
    roundRect(ctx, inner.x - inner.w / 2, inner.y - inner.h / 2, inner.w, inner.h, 21);
    var slot = ctx.createLinearGradient(0, inner.y - inner.h / 2, 0, inner.y + inner.h / 2);
    slot.addColorStop(0, '#111923');
    slot.addColorStop(0.22, '#28323c');
    slot.addColorStop(0.50, '#46535e');
    slot.addColorStop(0.78, '#28323c');
    slot.addColorStop(1, '#101821');
    ctx.fillStyle = slot; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.76)'; ctx.lineWidth = 3; ctx.stroke();

    ctx.save();
    roundRect(ctx, inner.x - inner.w / 2, inner.y - inner.h / 2, inner.w, inner.h, 21);
    ctx.clip();

    var centerBand = ctx.createLinearGradient(0, wheel.y - 31, 0, wheel.y + 31);
    centerBand.addColorStop(0, 'rgba(255,255,255,.05)');
    centerBand.addColorStop(0.44, 'rgba(255,225,126,.18)');
    centerBand.addColorStop(0.50, 'rgba(255,239,177,.28)');
    centerBand.addColorStop(0.56, 'rgba(255,225,126,.18)');
    centerBand.addColorStop(1, 'rgba(0,0,0,.08)');
    ctx.fillStyle = centerBand;
    ctx.fillRect(inner.x - inner.w / 2, wheel.y - 31, inner.w, 62);
    ctx.strokeStyle = 'rgba(255,229,143,.44)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(inner.x - inner.w / 2, wheel.y - 31); ctx.lineTo(inner.x + inner.w / 2, wheel.y - 31); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(inner.x - inner.w / 2, wheel.y + 31); ctx.lineTo(inner.x + inner.w / 2, wheel.y + 31); ctx.stroke();

    var optionCount = options.length;
    var position = Number(gate.wheelPosition) || 0;
    if (optionCount > 0) position = ((position % optionCount) + optionCount) % optionCount;
    var itemGap = 55;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var i = 0; i < optionCount; i++) {
      var rel = i - position;
      if (optionCount > 1) {
        if (rel > optionCount / 2) rel -= optionCount;
        else if (rel < -optionCount / 2) rel += optionCount;
      }
      if (Math.abs(rel) > 2.7) continue;
      var d = Math.abs(rel);
      var y = wheel.y + rel * itemGap;
      var opt = options[i] || {};
      var label = '第' + Math.max(1, Number(opt.formalNumber) || 1) + '关 · ' + String(opt.title || '');
      if (d < 0.52) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff2b1';
        ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
        ctx.font = 'bold 25px ' + UI_FONT;
      } else if (d < 1.55) {
        ctx.globalAlpha = 0.68;
        ctx.fillStyle = '#f1f4f6';
        ctx.shadowColor = 'rgba(0,0,0,.72)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
        ctx.font = 'bold 16px ' + UI_FONT;
      } else {
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = '#d8dee2';
        ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
        ctx.font = '12px ' + UI_FONT;
      }
      ctx.fillText(label, wheel.x, y);
      if (d < 0.52 && opt.titleEn) {
        ctx.globalAlpha = 0.66;
        ctx.fillStyle = '#ffffff'; ctx.shadowBlur = 0;
        ctx.font = '10px ' + UI_FONT;
        ctx.fillText(String(opt.titleEn), wheel.x, y + 21);
      }
    }
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.globalAlpha = 1;

    var topShade = ctx.createLinearGradient(0, inner.y - inner.h / 2, 0, inner.y - 6);
    topShade.addColorStop(0, 'rgba(0,0,0,.92)');
    topShade.addColorStop(0.48, 'rgba(0,0,0,.55)');
    topShade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topShade;
    ctx.beginPath();
    ctx.moveTo(inner.x - inner.w / 2, inner.y - inner.h / 2);
    ctx.lineTo(inner.x + inner.w / 2, inner.y - inner.h / 2);
    ctx.lineTo(inner.x + inner.w / 2, inner.y - 20);
    ctx.quadraticCurveTo(inner.x, inner.y + 8, inner.x - inner.w / 2, inner.y - 20);
    ctx.closePath(); ctx.fill();

    var bottomShade = ctx.createLinearGradient(0, inner.y + 6, 0, inner.y + inner.h / 2);
    bottomShade.addColorStop(0, 'rgba(0,0,0,0)');
    bottomShade.addColorStop(0.52, 'rgba(0,0,0,.55)');
    bottomShade.addColorStop(1, 'rgba(0,0,0,.92)');
    ctx.fillStyle = bottomShade;
    ctx.beginPath();
    ctx.moveTo(inner.x - inner.w / 2, inner.y + 20);
    ctx.quadraticCurveTo(inner.x, inner.y - 8, inner.x + inner.w / 2, inner.y + 20);
    ctx.lineTo(inner.x + inner.w / 2, inner.y + inner.h / 2);
    ctx.lineTo(inner.x - inner.w / 2, inner.y + inner.h / 2);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.font = 'bold 17px ' + UI_FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(gate.wheelAutoSpin ? '随机滚动中 · 滑动后固定关卡' : '上下滑动选择已解锁关卡', wheel.x, wheel.y + wheel.h / 2 + 21);
    ctx.restore();
  }

  function drawCenteredGateScoreLine(label, valueText, y, valueColor) {
    var labelFont = 'bold 18px ' + UI_FONT;
    var valueFont = 'bold 26px ' + UI_FONT;
    var gap = 7;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = labelFont;
    var labelWidth = ctx.measureText(label).width;
    ctx.font = valueFont;
    var valueWidth = ctx.measureText(valueText).width;
    var startX = (VIEW_W - labelWidth - gap - valueWidth) * 0.5;

    ctx.font = labelFont;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, startX, y);

    ctx.font = valueFont;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,.96)';
    ctx.strokeText(valueText, startX + labelWidth + gap, y);
    ctx.fillStyle = valueColor;
    ctx.fillText(valueText, startX + labelWidth + gap, y);
    ctx.restore();
  }

  function drawUnlockGateOverlay() {
    var gate = cfg.unlockGateState || {};
    var score = Math.max(0, Math.round(Number(gate.currentScore) || 0));
    var threshold = Math.max(0, Math.round(Number(gate.threshold) || 0));
    var remaining = Math.max(0, Math.round(Number(gate.remaining) || Math.max(0, threshold - score)));
    var unlocked = gate.unlocked === true || (threshold > 0 && score >= threshold);
    var gateRound = Math.max(1, Math.round(Number(gate.roundNumber) || 1));
    var accent = unlocked ? '#6ef0a7' : '#ffd96a';
    var accentDark = unlocked ? '#103326' : '#3a2c08';

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.66)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    roundRect(ctx, 42, 150, VIEW_W - 84, 650, 30);
    ctx.fillStyle = 'rgba(8,15,27,.97)'; ctx.fill();
    ctx.strokeStyle = unlocked ? 'rgba(110,240,167,.78)' : 'rgba(255,223,112,.72)';
    ctx.lineWidth = 2; ctx.stroke();

    if (gate.celebrating) drawUnlockGateConfetti(gate);

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = accent; ctx.font = 'bold 27px ' + UI_FONT;
    ctx.fillText(unlocked ? ('第' + gateRound + '轮 · 解锁第' + (gate.formalNumber || 4) + '关') : ('第' + gateRound + '轮 · 前方尚未解锁'), VIEW_W / 2, 202);
    ctx.fillStyle = 'rgba(255,255,255,.52)'; ctx.font = '11px ' + UI_FONT;
    ctx.fillText(unlocked ? ('LEVEL ' + (gate.formalNumber || 4) + ' UNLOCKED') : 'NEW DESTINATION LOCKED', VIEW_W / 2, 232);

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px ' + UI_FONT;
    ctx.fillText(unlocked ? ('即将前往城市「' + String(gate.title || '') + '」') : ('目标：第' + (gate.formalNumber || 4) + '关 · ' + String(gate.title || '')), VIEW_W / 2, 278);
    ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '12px ' + UI_FONT;
    ctx.fillText(String(gate.titleEn || ''), VIEW_W / 2, 304);

    if (unlocked) {
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      roundRect(ctx, 78, 344, VIEW_W - 156, 112, 18); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.76)'; ctx.font = 'bold 16px ' + UI_FONT;
      ctx.fillText('本轮累计分', VIEW_W / 2, 370);
      ctx.font = 'bold 36px ' + UI_FONT;
      ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.96)';
      ctx.strokeText(score + ' 分', VIEW_W / 2, 410);
      ctx.fillStyle = '#62f09a';
      ctx.fillText(score + ' 分', VIEW_W / 2, 410);
      ctx.fillStyle = accent; ctx.font = 'bold 16px ' + UI_FONT;
      ctx.fillText('本关解锁条件已达成', VIEW_W / 2, 440);

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      roundRect(ctx, 70, 478, VIEW_W - 140, 116, 18); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = '14px ' + UI_FONT;
      ctx.fillText('第' + (gate.formalNumber || 4) + '关「' + String(gate.title || '') + '」解锁分数', 92, 508);
      ctx.textAlign = 'right'; ctx.fillStyle = accent; ctx.font = 'bold 16px ' + UI_NUM;
      ctx.fillText(threshold + ' 分', VIEW_W - 92, 508);

      var hasNext = Number(gate.nextFormalNumber) > 0 && Number(gate.nextThreshold) > 0;
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = '14px ' + UI_FONT;
      if (hasNext) {
        ctx.fillText('下一关 第' + gate.nextFormalNumber + '关「' + String(gate.nextTitle || '') + '」', 92, 554);
        ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px ' + UI_NUM;
        ctx.fillText(Math.max(0, Math.round(Number(gate.nextThreshold) || 0)) + ' 分', VIEW_W - 92, 554);
      } else {
        ctx.fillText('已是目前最后一关', 92, 554);
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.68)'; ctx.font = '14px ' + UI_FONT;
      ctx.fillText('点击下一关后，正式开始该关卡', VIEW_W / 2, 630);
      ctx.fillStyle = 'rgba(255,255,255,.44)'; ctx.font = '11px ' + UI_FONT;
      ctx.fillText('目的地已准备完成', VIEW_W / 2, 656);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      roundRect(ctx, 76, 320, VIEW_W - 152, 122, 18); ctx.fill();
      drawCenteredGateScoreLine('本轮累计分', score + ' 分', 348, '#62f09a');
      drawCenteredGateScoreLine('尚需', remaining + ' 分', 389, '#ff78aa');
      ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.font = 'bold 14px ' + UI_FONT;
      ctx.fillText('本轮合计需 ' + threshold + ' 分解锁关卡', VIEW_W / 2, 423);
      ctx.fillStyle = accent; ctx.font = 'bold 14px ' + UI_FONT;
      ctx.fillText('先从已解锁关卡继续累积本轮分数', VIEW_W / 2, 454);
      drawMetalStageWheel(gate);
    }

    var btn = { x: VIEW_W / 2, y: 746, w: 250, h: 64 };
    hotspots.unlockGateConfirm = btn;
    roundRect(ctx, btn.x - btn.w / 2, btn.y - btn.h / 2, btn.w, btn.h, 20);
    ctx.fillStyle = accent; ctx.fill();
    ctx.fillStyle = accentDark; ctx.font = 'bold 20px ' + UI_FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(unlocked ? '下一关' : '确认跳关', btn.x, btn.y + 1);
    ctx.restore();
  }

  function drawPauseButton() {
    var isPaused = cfg.scene === 'paused';
    var kind = isPaused ? 'play' : 'pause';
    var pressed = cfg.uiPressVisual === kind;
    // 暂停按钮在横幅内垂直居中并适度放大，增强触控识别与视觉稳定性。
    var btn = { x: VIEW_W - 39, y: 49, w: 76, h: 60, r: 38 };
    // 视觉按钮保持紧凑，触控热区独立放大，降低高分屏与单手操作时的漏按率。
    hotspots.pause = { x: btn.x, y: btn.y, w: 94, h: 82, r: 47 };
    ctx.save();
    if (pressed) { ctx.translate(btn.x, btn.y); ctx.scale(0.92, 0.92); ctx.translate(-btn.x, -btn.y); }
    ctx.shadowColor = 'rgba(0,0,0,.48)';
    ctx.shadowBlur = pressed ? 3 : 8;
    ctx.shadowOffsetY = pressed ? 1 : 3;
    if (!drawUiSpriteButton(kind, btn.x, btn.y, btn.w, btn.h, pressed)) {
      roundRect(ctx, btn.x - btn.w * 0.5, btn.y - btn.h * 0.5, btn.w, btn.h, 14);
      var grad = ctx.createLinearGradient(btn.x, btn.y - btn.h * 0.5, btn.x, btn.y + btn.h * 0.5);
      grad.addColorStop(0, '#ffc74a');
      grad.addColorStop(1, '#f09c18');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = '#7a4312';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#5b351c';
      ctx.lineWidth = 2;
      if (isPaused) {
        ctx.beginPath(); ctx.moveTo(btn.x - 6, btn.y - 10); ctx.lineTo(btn.x + 11, btn.y); ctx.lineTo(btn.x - 6, btn.y + 10); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillRect(btn.x - 8, btn.y - 10, 5, 20);
        ctx.fillRect(btn.x + 3, btn.y - 10, 5, 20);
        ctx.strokeRect(btn.x - 8, btn.y - 10, 5, 20);
        ctx.strokeRect(btn.x + 3, btn.y - 10, 5, 20);
      }
    }
    ctx.restore();
  }

  function drawEditorEnterButton() {
    hotspots.editorEnter = null;
    if (!cfg.editorButtonVisible || cfg.scene === 'loading' || cfg.scene === 'editor') return;
    // 二十四节气图鉴打开时不画：编辑按钮会压住图鉴右上 ✕ 和标题区，且此时不该编辑地图。
    if (cfg.jieqi && cfg.jieqi.opened) return;
    var pressed = cfg.uiPressVisual === 'editor_enter';
    var btn = { x: VIEW_W - 78, y: 102, w: 126, h: 44 };
    hotspots.editorEnter = btn;
    ctx.save();
    if (pressed) { ctx.translate(btn.x, btn.y); ctx.scale(0.94, 0.94); ctx.translate(-btn.x, -btn.y); }
    ctx.shadowColor = 'rgba(0,0,0,.52)'; ctx.shadowBlur = pressed ? 4 : 11; ctx.shadowOffsetY = pressed ? 2 : 5;
    roundRect(ctx, btn.x - btn.w * 0.5, btn.y - btn.h * 0.5, btn.w, btn.h, 18);
    var grad = ctx.createLinearGradient(btn.x - btn.w * 0.5, btn.y, btn.x + btn.w * 0.5, btn.y);
    grad.addColorStop(0, '#173b42'); grad.addColorStop(1, '#0d252d');
    ctx.fillStyle = grad; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#6ef0a7'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffd85f'; ctx.beginPath(); ctx.arc(btn.x - 42, btn.y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#15323a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(btn.x - 48, btn.y - 5); ctx.lineTo(btn.x - 42, btn.y - 9); ctx.lineTo(btn.x - 36, btn.y - 5); ctx.lineTo(btn.x - 36, btn.y + 7); ctx.lineTo(btn.x - 48, btn.y + 7); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('编辑地图', btn.x + 14, btn.y + 1);
    ctx.restore();
  }

  function drawEditorGuides(focusX) {
    var selected = cfg.editorState && cfg.editorState.selected;
    var z = editorZoom();
    var line = clamp(2 / z, 1.5, 22);
    var selectedLine = clamp(4 / z, 3, 38);
    var labelR = clamp(11 / z, 8, 96);
    var labelFont = clamp(11 / z, 9, 96);
    function isSelected(kind, index) { return !!selected && selected.kind === kind && selected.index === index; }
    function guideCircle(x, y, r, kind, index, label) {
      ctx.save();
      ctx.strokeStyle = isSelected(kind, index) ? '#6ef0a7' : 'rgba(255,255,255,.76)';
      ctx.lineWidth = isSelected(kind, index) ? selectedLine : line;
      if (!isSelected(kind, index)) ctx.setLineDash([clamp(6 / z, 4, 30), clamp(5 / z, 4, 26)]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(5,14,24,.82)'; ctx.beginPath(); ctx.arc(x, y - r - labelR * 1.1, labelR, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + labelFont + 'px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y - r - labelR * 1.1);
      ctx.restore();
    }
    var lv = cfg.runtimeLevel;
    guideCircle(worldToScreenX(lv.start.x, focusX), lv.start.y, 34, 'start', 0, 'S');
    lv.anchors.forEach(function(o, i) { guideCircle(worldToScreenX(o.x, focusX), o.y, 25, 'anchor', i, 'A'); });
    lv.foods.forEach(function(o, i) { guideCircle(worldToScreenX(o.x, focusX), o.y, 25, 'food', i, 'F'); });
    lv.bumpers.forEach(function(o, i) { guideCircle(worldToScreenX(o.x, focusX), o.y, o.r + 7, 'bumper', i, o.hazard ? 'H' : 'B'); });
    lv.walls.forEach(function(o, i) {
      var x = worldToScreenX(o.x, focusX);
      ctx.save(); ctx.strokeStyle = isSelected('wall', i) ? '#6ef0a7' : 'rgba(255,255,255,.76)';
      ctx.lineWidth = isSelected('wall', i) ? selectedLine : line;
      if (!isSelected('wall', i)) ctx.setLineDash([clamp(6 / z, 4, 30), clamp(5 / z, 4, 26)]);
      ctx.strokeRect(x - 5, o.y - 5, o.w + 10, o.h + 10); ctx.setLineDash([]);
      var badgeW = clamp(22 / z, 18, 190), badgeH = clamp(18 / z, 15, 155);
      ctx.fillStyle = 'rgba(5,14,24,.82)'; ctx.fillRect(x + 4, o.y - badgeH - 5, badgeW, badgeH);
      ctx.fillStyle = '#fff'; ctx.font = 'bold ' + labelFont + 'px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var wallBadge = o.powerSpring ? '2X' : (o.oneShot ? (o.axis === 'vertical' ? '1V' : '1H') : (o.spring ? (o.axis === 'vertical' ? 'PV' : 'PH') : (o.material === 'stump' ? (o.axis === 'vertical' ? '竖桩' : '横桩') : (o.axis === 'vertical' ? '竖墙' : '横墙'))));
      ctx.fillText(wallBadge, x + 4 + badgeW * 0.5, o.y - badgeH * 0.5 - 5); ctx.restore();
    });
    var finishX = worldToScreenX(lv.finish.x, focusX);
    ctx.save(); ctx.strokeStyle = isSelected('finish', 0) ? '#6ef0a7' : 'rgba(255,255,255,.72)'; ctx.lineWidth = isSelected('finish', 0) ? selectedLine : line;
    ctx.setLineDash([clamp(8 / z, 5, 40), clamp(6 / z, 4, 30)]); ctx.beginPath(); ctx.moveTo(finishX, 0); ctx.lineTo(finishX, lv.height); ctx.stroke(); ctx.setLineDash([]); ctx.restore();

    // [删除选中·就地删除] 2026-10-12：选中物体/道具后，在其右上角画一颗红色 ✕ 徽标，点它即删除该物体。
    // 目的：左侧固定「删除选中」按钮在真机/大屏上不好点、易漏点 → 就地删除彻底解决。
    if (selected && selected.kind !== 'start' && selected.kind !== 'finish') {
      var selC = null;
      if (selected.kind === 'anchor') { var oga = lv.anchors[selected.index]; if (oga) selC = { x: oga.x, y: oga.y }; }
      else if (selected.kind === 'food') { var ogf = lv.foods[selected.index]; if (ogf) selC = { x: ogf.x, y: ogf.y }; }
      else if (selected.kind === 'bumper') { var ogb = lv.bumpers[selected.index]; if (ogb) selC = { x: ogb.x, y: ogb.y }; }
      else if (selected.kind === 'wall') { var ogw = lv.walls[selected.index]; if (ogw) selC = { x: ogw.x + ogw.w * 0.5, y: ogw.y + ogw.h * 0.5 }; }
      if (selC) {
        var vpI = editorViewport(), zI = editorZoom();
        var camYI = (cfg.editorState && cfg.editorState.cameraY) || 0;
        var offXI = Math.max(0, (vpI.w - cfg.runtimeLevel.width * zI) * 0.5);
        var offYI = Math.max(0, (vpI.h - cfg.runtimeLevel.height * zI) * 0.5);
        var brI = 22;   // 屏幕半径（逻辑像素，恒定）
        var scrXI = vpI.x + offXI + (selC.x - cfg.cameraX) * zI + 34;
        var scrYI = vpI.y + offYI + (selC.y - camYI) * zI - 34;
        // 夹在视口内，确保任何位置都看得见、点得到
        scrXI = clamp(scrXI, vpI.x + brI + 6, vpI.x + vpI.w - brI - 6);
        scrYI = clamp(scrYI, vpI.y + brI + 6, vpI.y + vpI.h - brI - 6);
        var localXI = (scrXI - vpI.x - offXI) / zI;
        var localYI = (scrYI - vpI.y - offYI) / zI + camYI;
        var rWI = brI / zI;
        ctx.save();
        ctx.beginPath(); ctx.arc(localXI, localYI, rWI, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,60,82,.96)'; ctx.fill();
        ctx.lineWidth = clamp(3 / zI, 2, 26); ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.stroke();
        var kkI = rWI * 0.40;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = clamp(4 / zI, 2.5, 30); ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(localXI - kkI, localYI - kkI); ctx.lineTo(localXI + kkI, localYI + kkI);
        ctx.moveTo(localXI + kkI, localYI - kkI); ctx.lineTo(localXI - kkI, localYI + kkI);
        ctx.stroke();
        ctx.restore();
        hotspots.editorDeleteInline = { x: scrXI, y: scrYI, r: brI + 12 };   // 热区略大，逻辑像素
      }
    }
  }

  function selectedEditorLabel() {
    var sel = cfg.editorState && cfg.editorState.selected;
    if (!sel) return '未选择物品';
    if (sel.kind === 'start') return '起始点（不可删除）';
    if (sel.kind === 'finish') return '终点（不可删除）';
    var obj = null;
    if (sel.kind === 'anchor') obj = cfg.runtimeLevel.anchors[sel.index];
    else if (sel.kind === 'food') obj = cfg.runtimeLevel.foods[sel.index];
    else if (sel.kind === 'bumper') obj = cfg.runtimeLevel.bumpers[sel.index];
    else if (sel.kind === 'wall') obj = cfg.runtimeLevel.walls[sel.index];
    if (sel.kind === 'anchor') return '锚点 ' + ((obj && obj.id) || '');
    if (sel.kind === 'food') return '食物 ' + ((obj && obj.id) || '');
    if (sel.kind === 'bumper') return (obj && obj.hazard ? '危险球 ' : '弹球 ') + ((obj && obj.id) || '');
    if (sel.kind === 'wall') {
      if (obj && obj.powerSpring) return '增强横弹簧垫 ' + (obj.id || '');
      if (obj && obj.oneShot) return (obj.axis === 'vertical' ? '一次竖弹簧垫 ' : '一次横弹簧垫 ') + (obj.id || '');
      if (obj && obj.spring) return (obj.axis === 'vertical' ? '竖向反弹垫 ' : '横向反弹垫 ') + (obj.id || '');
      if (obj && obj.material === 'stump') return (obj.axis === 'vertical' ? '竖的树桩 ' : '横的树桩 ') + (obj.id || '');
      return (obj && obj.axis === 'vertical' ? '竖的墙体 ' : '横的墙体 ') + (obj.id || '');
    }
    return '已选择物品';
  }

  function drawEditorOverlay(focusX) {
    var vp = editorViewport();
    ctx.save();
    ctx.fillStyle = 'rgba(5,14,24,.94)'; ctx.fillRect(0, 0, VIEW_W, 76);
    ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 24px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('地图编辑器', 18, 29);
    ctx.fillStyle = '#dbe7ef'; ctx.font = '13px ' + UI_FONT; ctx.fillText(selectedEditorLabel(), 18, 57);
    var save = { x: VIEW_W - 86, y: 38, w: 158, h: 48 };
    hotspots.editorSave = save;
    roundRect(ctx, save.x - save.w * 0.5, save.y - save.h * 0.5, save.w, save.h, 15);
    ctx.fillStyle = '#6ef0a7'; ctx.fill();
    ctx.fillStyle = '#103326'; ctx.font = 'bold 18px ' + UI_FONT; ctx.textAlign = 'center'; ctx.fillText('保存/载入', save.x, save.y + 1);
    var portalPreview = { x: VIEW_W - 250, y: 38, w: 142, h: 42 };
    hotspots.editorPortalPreview = portalPreview;
    roundRect(ctx, portalPreview.x - portalPreview.w * 0.5, portalPreview.y - portalPreview.h * 0.5, portalPreview.w, portalPreview.h, 13);
    ctx.fillStyle = 'rgba(128,93,255,.86)'; ctx.fill();
    ctx.strokeStyle = 'rgba(206,190,255,.74)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center'; ctx.fillText('穿越预览', portalPreview.x, portalPreview.y + 1);
    if (cfg.editorState && cfg.editorState.dirty) { ctx.fillStyle = '#ffd95c'; ctx.beginPath(); ctx.arc(148, 29, 5, 0, Math.PI * 2); ctx.fill(); }

    ctx.fillStyle = 'rgba(7,18,29,.96)'; ctx.fillRect(0, 76, vp.x, VIEW_H - 76);
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.moveTo(vp.x - 1, 76); ctx.lineTo(vp.x - 1, VIEW_H); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'left'; ctx.fillText('新增物品', 14, 101);
    var addDefs = [
      ['anchor', '锚点', 'A'], ['food', '食物', 'F'], ['bumper', '弹球', 'B'], ['hazard', '危险球', 'H'],
      ['springH', '横反弹垫', '↥'], ['springV', '竖反弹垫', '→'],
      ['powerSpringH', '增强横弹簧', '2×'], ['oneShotSpringV', '一次竖弹簧垫', '1V'],
      ['oneShotSpringH', '一次横弹簧垫', '1H'],
      ['wallH', '横的墙体', '横墙'], ['wallV', '竖的墙体', '竖墙'],
      ['stumpH', '横的树桩', '横桩'], ['stumpV', '竖的树桩', '竖桩']
    ];
    hotspots.editorAdd = [];
    for (var i = 0; i < addDefs.length; i++) {
      var y = 123 + i * 29;
      var btn = { x: 68, y: y, w: 116, h: 27, kind: addDefs[i][0] };
      hotspots.editorAdd.push(btn);
      roundRect(ctx, btn.x - btn.w * 0.5, btn.y - btn.h * 0.5, btn.w, btn.h, 10);
      ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center'; ctx.fillText(addDefs[i][2], 27, y + 1);
      ctx.fillStyle = '#ffffff'; ctx.font = '14px ' + UI_FONT; ctx.textAlign = 'left'; ctx.fillText(addDefs[i][1], 43, y + 1);
    }

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px ' + UI_FONT; ctx.textAlign = 'left'; ctx.fillText('地图缩放', 14, 515);
    var zoomOut = { x: 31, y: 548, w: 40, h: 34 }, zoomIn = { x: 105, y: 548, w: 40, h: 34 };
    hotspots.editorZoomOut = zoomOut; hotspots.editorZoomIn = zoomIn;
    [zoomOut, zoomIn].forEach(function(btn) { roundRect(ctx, btn.x-btn.w/2, btn.y-btn.h/2, btn.w, btn.h, 9); ctx.fillStyle='rgba(255,255,255,.12)';ctx.fill(); });
    ctx.fillStyle='#fff';ctx.font='bold 22px ' + UI_FONT;ctx.textAlign='center';ctx.fillText('−',zoomOut.x,zoomOut.y);ctx.fillText('+',zoomIn.x,zoomIn.y);
    ctx.fillStyle='#9fd9bc';ctx.font='bold 13px ' + UI_NUM;ctx.fillText(Math.round(editorZoom()*100)+'%',68,548);
    var fit = { x: 68, y: 590, w: 116, h: 34 }; hotspots.editorFit = fit;
    roundRect(ctx, fit.x-fit.w/2, fit.y-fit.h/2, fit.w, fit.h, 9);ctx.fillStyle='rgba(110,240,167,.16)';ctx.fill();ctx.strokeStyle='rgba(110,240,167,.5)';ctx.stroke();
    ctx.fillStyle='#baf8d4';ctx.font='bold 14px ' + UI_FONT;ctx.fillText('显示整张地图',fit.x,fit.y+1);

    var selected = cfg.editorState && cfg.editorState.selected;
    var selectedObj = null;
    if (selected && selected.kind === 'wall') selectedObj = cfg.runtimeLevel.walls[selected.index];
    var deletable = !!selected && selected.kind !== 'start' && selected.kind !== 'finish';
    var del = { x: 68, y: 642, w: 132, h: 50 }; hotspots.editorDelete = del;
    roundRect(ctx, del.x-del.w/2, del.y-del.h/2, del.w, del.h, 10);ctx.fillStyle=deletable?'rgba(255,91,111,.86)':'rgba(255,255,255,.08)';ctx.fill();
    ctx.fillStyle=deletable?'#ffffff':'rgba(255,255,255,.35)';ctx.font='bold 15px ' + UI_FONT;ctx.fillText('删除选中',del.x,del.y+1);

    var mainStart = Math.max(0, Number(cfg.MAIN_STAGE_START) || 0);
    var stageCount = Math.max(1, Number(cfg.stageCount) || 1);
    var rawJumpStage = Number(cfg.editorState && cfg.editorState.jumpStage);
    if (!isFinite(rawJumpStage)) rawJumpStage = Math.max(mainStart, Number(cfg.stageIndex) || mainStart);
    var jStage = Math.max(mainStart, Math.min(stageCount - 1, Math.round(rawJumpStage)));
    var totalStages = Math.max(1, stageCount - mainStart);  // 正式关总数（不含教学）
    var jNum = Math.max(1, Math.min(totalStages, jStage - mainStart + 1));  // 逻辑关号：森林=1 … 台湾夜市=10
    var jNumStr = ('0' + jNum).slice(-2);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('选关跳关', 14, 672);
    var jMinus = { x: 24, y: 706, w: 46, h: 46 };
    var jPlus = { x: 112, y: 706, w: 46, h: 46 };
    // 热区略大于图形，改善真机窄屏点击命中率，但不覆盖中间关卡数字。
    hotspots.editorJumpMinus = { x: 24, y: 706, w: 52, h: 68 };
    hotspots.editorJumpPlus = { x: 112, y: 706, w: 52, h: 68 };
    [jMinus, jPlus].forEach(function(b) {
      roundRect(ctx, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 10);
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.stroke();
    });
    ctx.fillStyle = '#fff'; ctx.font = 'bold 24px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('−', jMinus.x, jMinus.y); ctx.fillText('+', jPlus.x, jPlus.y);
    ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 18px ' + UI_NUM; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(jNumStr + ' / ' + totalStages, 68, 706);
    var jConfirm = { x: 68, y: 766, w: 120, h: 46 }; hotspots.editorJumpConfirm = jConfirm;
    roundRect(ctx, jConfirm.x - jConfirm.w / 2, jConfirm.y - jConfirm.h / 2, jConfirm.w, jConfirm.h, 12);
    ctx.fillStyle = '#ffb627'; ctx.fill();
    ctx.fillStyle = '#5c2c0e'; ctx.font = 'bold 17px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('跳关 ▶', jConfirm.x, jConfirm.y + 1);

    var totalScore = Math.max(0, Math.round(Number(cfg.progress && cfg.progress.totalScore) || 0));
    var editorRound = Math.max(1, Math.round(Number(cfg.progress && cfg.progress.round) || 1));
    var editorRoundBase = Math.max(0, Math.min(totalScore, Math.round(Number(cfg.progress && cfg.progress.roundUnlockBaseScore) || 0)));
    var editorRoundScore = Math.max(0, totalScore - editorRoundBase);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 13px ' + UI_FONT; ctx.textAlign = 'left';
    ctx.fillText('解锁分数测试 · 第' + editorRound + '轮 · 本轮累计', 14, 812);
    ctx.fillStyle = '#ffd96a'; ctx.font = 'bold 14px ' + UI_NUM; ctx.textAlign = 'center';
    ctx.fillText(editorRoundScore + ' 分', 68, 836);
    var scoreMinus = { x: 29, y: 872, w: 46, h: 38 };
    var scorePlus = { x: 107, y: 872, w: 46, h: 38 };
    hotspots.editorScoreMinus = scoreMinus; hotspots.editorScorePlus = scorePlus;
    [scoreMinus, scorePlus].forEach(function(b) {
      roundRect(ctx, b.x-b.w/2, b.y-b.h/2, b.w, b.h, 10); ctx.fillStyle='rgba(255,255,255,.12)';ctx.fill();ctx.strokeStyle='rgba(255,255,255,.18)';ctx.stroke();
    });
    ctx.fillStyle='#ffffff';ctx.font='bold 12px ' + UI_FONT;ctx.textAlign='center';
    ctx.fillText('−1000',scoreMinus.x,scoreMinus.y);ctx.fillText('+1000',scorePlus.x,scorePlus.y);
    var scoreReset = { x: 35, y: 924, w: 58, h: 38 };
    var roundReset = { x: 101, y: 924, w: 58, h: 38 };
    hotspots.editorScoreReset = scoreReset; hotspots.editorRoundReset = roundReset;
    roundRect(ctx, scoreReset.x-scoreReset.w/2, scoreReset.y-scoreReset.h/2, scoreReset.w, scoreReset.h, 10);
    ctx.fillStyle='rgba(255,91,111,.78)';ctx.fill();
    roundRect(ctx, roundReset.x-roundReset.w/2, roundReset.y-roundReset.h/2, roundReset.w, roundReset.h, 10);
    ctx.fillStyle='rgba(255,182,39,.86)';ctx.fill();
    ctx.fillStyle='#ffffff';ctx.font='bold 11px ' + UI_FONT;ctx.textAlign='center';
    ctx.fillText('分数归零',scoreReset.x,scoreReset.y+1);
    ctx.fillStyle='#5c2c0e';ctx.fillText('回第1轮',roundReset.x,roundReset.y+1);

    ctx.fillStyle = 'rgba(5,14,24,.90)'; ctx.fillRect(vp.x, VIEW_H - 58, VIEW_W - vp.x, 58);
    ctx.fillStyle = '#ffffff'; ctx.font = '13px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText('点击选择 · 拖动移动 · 滚轮缩放 · 空白处拖动浏览', vp.x + vp.w * 0.5, VIEW_H - 34);
    ctx.restore();
  }

  function editorFileDialogText(value, maxChars) {
    var text = String(value || '');
    maxChars = Math.max(8, Number(maxChars) || 30);
    if (text.length <= maxChars) return text;
    return '…' + text.slice(-(maxChars - 1));
  }

  function drawEditorFileDialog() {
    var state = cfg.editorState && cfg.editorState.fileDialog;
    if (!state || !state.open) return;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    var view = state.view || 'menu';
    var card = view === 'load'
      ? { x: 46, y: 92, w: VIEW_W - 92, h: 772 }
      : { x: 54, y: view === 'save' ? 142 : 180, w: VIEW_W - 108, h: view === 'save' ? 648 : 566 };
    roundRect(ctx, card.x, card.y, card.w, card.h, 24);
    ctx.fillStyle = 'rgba(8,18,31,.985)'; ctx.fill();
    ctx.strokeStyle = 'rgba(110,240,167,.55)'; ctx.lineWidth = 2; ctx.stroke();

    var close = { x: card.x + card.w - 30, y: card.y + 30, r: 17 };
    hotspots.editorFileClose = close;
    ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.beginPath(); ctx.arc(close.x, close.y, close.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 22px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('×', close.x, close.y - 1);

    ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 25px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(view === 'save' ? '另存新檔' : (view === 'load' ? '载入地图' : '保存 / 载入'), card.x + 24, card.y + 37);

    if (view === 'menu') {
      ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '13px ' + UI_FONT;
      ctx.fillText('完整地图包格式：level_pack.json', card.x + 24, card.y + 76);

      var saveAs = { x: VIEW_W * 0.5, y: card.y + 142, w: card.w - 52, h: 72 };
      var loadMap = { x: VIEW_W * 0.5, y: card.y + 238, w: card.w - 52, h: 72 };
      var quickCopy = { x: VIEW_W * 0.5, y: card.y + 334, w: card.w - 52, h: 72 };
      hotspots.editorFileSaveAs = saveAs; hotspots.editorFileLoadMap = loadMap; hotspots.editorFileQuickCopy = quickCopy;
      [saveAs, loadMap, quickCopy].forEach(function(btn, index) {
        roundRect(ctx, btn.x - btn.w * 0.5, btn.y - btn.h * 0.5, btn.w, btn.h, 18);
        ctx.fillStyle = index === 0 ? 'rgba(110,240,167,.20)' : (index === 1 ? 'rgba(128,93,255,.22)' : 'rgba(255,182,39,.16)'); ctx.fill();
        ctx.strokeStyle = index === 0 ? 'rgba(110,240,167,.70)' : (index === 1 ? 'rgba(190,172,255,.70)' : 'rgba(255,213,114,.68)'); ctx.lineWidth = 1.5; ctx.stroke();
      });
      ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px ' + UI_FONT;
      ctx.fillText('另存新檔', saveAs.x - saveAs.w * 0.5 + 25, saveAs.y - 10);
      ctx.fillStyle = 'rgba(255,255,255,.60)'; ctx.font = '13px ' + UI_FONT;
      ctx.fillText('保存全部地图、导出到电脑或复制完整 JSON', saveAs.x - saveAs.w * 0.5 + 25, saveAs.y + 18);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px ' + UI_FONT;
      ctx.fillText('载入地图', loadMap.x - loadMap.w * 0.5 + 25, loadMap.y - 10);
      ctx.fillStyle = 'rgba(255,255,255,.60)'; ctx.font = '13px ' + UI_FONT;
      ctx.fillText('从 TOOLS 或外部 level_pack.json 载入全部地图', loadMap.x - loadMap.w * 0.5 + 25, loadMap.y + 18);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px ' + UI_FONT;
      ctx.fillText(state.busy ? '复制中…' : '复制 JSON', quickCopy.x - quickCopy.w * 0.5 + 25, quickCopy.y - 10);
      ctx.fillStyle = 'rgba(255,255,255,.60)'; ctx.font = '13px ' + UI_FONT;
      ctx.fillText('复制目前全部地图的完整 level_pack.json 代码', quickCopy.x - quickCopy.w * 0.5 + 25, quickCopy.y + 18);

      var exit = { x: VIEW_W * 0.5, y: card.y + card.h - 50, w: 210, h: 46 };
      hotspots.editorFileExit = exit;
      roundRect(ctx, exit.x - exit.w * 0.5, exit.y - exit.h * 0.5, exit.w, exit.h, 13);
      ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.stroke();
      ctx.fillStyle = '#dbe7ef'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center'; ctx.fillText('保存并离开编辑器', exit.x, exit.y + 1);
    } else if (view === 'save') {
      ctx.fillStyle = 'rgba(255,255,255,.58)'; ctx.font = '13px ' + UI_FONT; ctx.textAlign = 'left';
      ctx.fillText('游戏内地图目录（固定）', card.x + 24, card.y + 103);
      var pathBtn = { x: VIEW_W * 0.5, y: card.y + 145, w: card.w - 48, h: 64 };
      hotspots.editorFilePath = null;
      roundRect(ctx, pathBtn.x - pathBtn.w * 0.5, pathBtn.y - pathBtn.h * 0.5, pathBtn.w, pathBtn.h, 13);
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '13px ' + UI_NUM; ctx.textAlign = 'left';
      ctx.fillText('TOOLS', pathBtn.x - pathBtn.w * 0.5 + 14, pathBtn.y + 1);
      ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 13px ' + UI_FONT; ctx.textAlign = 'right'; ctx.fillText('统一目录', pathBtn.x + pathBtn.w * 0.5 - 14, pathBtn.y + 1);

      ctx.fillStyle = 'rgba(255,255,255,.58)'; ctx.font = '13px ' + UI_FONT; ctx.textAlign = 'left';
      ctx.fillText('文件名', card.x + 24, card.y + 225);
      var nameBtn = { x: VIEW_W * 0.5, y: card.y + 267, w: card.w - 48, h: 64 };
      hotspots.editorFileName = nameBtn;
      roundRect(ctx, nameBtn.x - nameBtn.w * 0.5, nameBtn.y - nameBtn.h * 0.5, nameBtn.w, nameBtn.h, 13);
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '14px ' + UI_NUM; ctx.textAlign = 'left';
      ctx.fillText(editorFileDialogText(state.filename || 'level.json', 34), nameBtn.x - nameBtn.w * 0.5 + 14, nameBtn.y + 1);
      ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 13px ' + UI_FONT; ctx.textAlign = 'right'; ctx.fillText('修改', nameBtn.x + nameBtn.w * 0.5 - 14, nameBtn.y + 1);

      ctx.fillStyle = 'rgba(255,255,255,.50)'; ctx.font = '12px ' + UI_FONT; ctx.textAlign = 'left';
      ctx.fillText('保存到游戏固定写入 wx.env.USER_DATA_PATH/TOOLS。', card.x + 24, card.y + 324);
      if (state.message) {
        ctx.fillStyle = state.error ? '#ff8ca5' : '#aeeecb'; ctx.font = '13px ' + UI_FONT;
        ctx.fillText(editorFileDialogText(state.message, 48), card.x + 24, card.y + 366);
      }

      var exportPc = { x: card.x + card.w * 0.31, y: card.y + 446, w: card.w * 0.49, h: 56 };
      var copyJson = { x: card.x + card.w * 0.75, y: card.y + 446, w: card.w * 0.35, h: 56 };
      hotspots.editorFileExportPc = exportPc; hotspots.editorFileCopyJson = copyJson;
      roundRect(ctx, exportPc.x - exportPc.w * 0.5, exportPc.y - exportPc.h * 0.5, exportPc.w, exportPc.h, 14);
      ctx.fillStyle = 'rgba(128,93,255,.28)'; ctx.fill(); ctx.strokeStyle = 'rgba(190,172,255,.72)'; ctx.lineWidth = 1.5; ctx.stroke();
      roundRect(ctx, copyJson.x - copyJson.w * 0.5, copyJson.y - copyJson.h * 0.5, copyJson.w, copyJson.h, 14);
      ctx.fillStyle = 'rgba(110,240,167,.16)'; ctx.fill(); ctx.strokeStyle = 'rgba(110,240,167,.58)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText(state.busy ? '稍等…' : '导出到电脑', exportPc.x, exportPc.y + 1);
      ctx.fillText('复制 JSON', copyJson.x, copyJson.y + 1);
      ctx.fillStyle = 'rgba(255,255,255,.48)'; ctx.font = '11px ' + UI_FONT; ctx.textAlign = 'left';
      ctx.fillText('导出与复制均包含教学关及第1～' + formalStageTotal() + '关的全部设定。', card.x + 24, card.y + 492);

      var back = { x: card.x + 92, y: card.y + card.h - 62, w: 112, h: 48 };
      var confirm = { x: card.x + card.w - 105, y: card.y + card.h - 62, w: 150, h: 52 };
      hotspots.editorFileBack = back; hotspots.editorFileConfirmSave = confirm;
      roundRect(ctx, back.x - back.w * 0.5, back.y - back.h * 0.5, back.w, back.h, 13); ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill();
      roundRect(ctx, confirm.x - confirm.w * 0.5, confirm.y - confirm.h * 0.5, confirm.w, confirm.h, 14); ctx.fillStyle = '#6ef0a7'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center'; ctx.fillText('返回', back.x, back.y + 1);
      ctx.fillStyle = '#103326'; ctx.font = 'bold 17px ' + UI_FONT; ctx.fillText(state.busy ? '保存中…' : '保存到游戏', confirm.x, confirm.y + 1);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.58)'; ctx.font = '13px ' + UI_FONT; ctx.textAlign = 'left';
      ctx.fillText('游戏内地图目录（固定）', card.x + 24, card.y + 89);
      var loadPath = { x: VIEW_W * 0.5, y: card.y + 127, w: card.w - 48, h: 58 };
      hotspots.editorFilePath = null;
      roundRect(ctx, loadPath.x - loadPath.w * 0.5, loadPath.y - loadPath.h * 0.5, loadPath.w, loadPath.h, 12);
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '12px ' + UI_NUM; ctx.textAlign = 'left';
      ctx.fillText('TOOLS', loadPath.x - loadPath.w * 0.5 + 13, loadPath.y + 1);
      ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 12px ' + UI_FONT; ctx.textAlign = 'right'; ctx.fillText('统一目录', loadPath.x + loadPath.w * 0.5 - 13, loadPath.y + 1);

      var browse = { x: card.x + 96, y: card.y + 190, w: 138, h: 40 };
      var refresh = { x: card.x + card.w - 84, y: card.y + 190, w: 108, h: 40 };
      hotspots.editorFileBrowse = browse; hotspots.editorFileRefresh = refresh;
      [browse, refresh].forEach(function(btn) { roundRect(ctx, btn.x-btn.w/2, btn.y-btn.h/2, btn.w, btn.h, 11); ctx.fillStyle='rgba(255,255,255,.09)';ctx.fill();ctx.strokeStyle='rgba(255,255,255,.18)';ctx.stroke(); });
      ctx.fillStyle='#ffffff';ctx.font='bold 13px ' + UI_FONT;ctx.textAlign='center';ctx.fillText('选择外部 JSON',browse.x,browse.y+1);ctx.fillText('重新读取',refresh.x,refresh.y+1);

      var files = Array.isArray(state.files) ? state.files : [];
      var pageSize = 6, page = Math.max(0, Number(state.page) || 0);
      var maxPage = Math.max(0, Math.ceil(files.length / pageSize) - 1);
      if (page > maxPage) page = maxPage;
      state.page = page;
      var start = page * pageSize;
      hotspots.editorFileRows = [];
      for (var i = 0; i < pageSize; i++) {
        var idx = start + i;
        var row = { x: VIEW_W * 0.5, y: card.y + 258 + i * 63, w: card.w - 48, h: 52, fileIndex: idx };
        hotspots.editorFileRows.push(row);
        roundRect(ctx, row.x-row.w/2,row.y-row.h/2,row.w,row.h,11);
        var selected = idx === Number(state.selected);
        ctx.fillStyle = selected ? 'rgba(110,240,167,.22)' : 'rgba(255,255,255,.065)'; ctx.fill();
        ctx.strokeStyle = selected ? 'rgba(110,240,167,.72)' : 'rgba(255,255,255,.13)'; ctx.stroke();
        if (idx < files.length) {
          var entry = files[idx] || {};
          ctx.fillStyle = '#ffffff'; ctx.font = '13px ' + UI_NUM; ctx.textAlign = 'left';
          ctx.fillText(editorFileDialogText(entry.name || entry.path || '', 36), row.x - row.w/2 + 14, row.y - 6);
          ctx.fillStyle = 'rgba(255,255,255,.46)'; ctx.font = '11px ' + UI_FONT;
          ctx.fillText(entry.source === 'native' ? '外部电脑文件' : 'TOOLS 地图目录', row.x - row.w/2 + 14, row.y + 15);
        }
      }

      var prev = { x: card.x + 76, y: card.y + card.h - 112, w: 84, h: 38 };
      var next = { x: card.x + card.w - 76, y: card.y + card.h - 112, w: 84, h: 38 };
      hotspots.editorFilePrev = prev; hotspots.editorFileNext = next;
      [prev,next].forEach(function(btn){roundRect(ctx,btn.x-btn.w/2,btn.y-btn.h/2,btn.w,btn.h,10);ctx.fillStyle='rgba(255,255,255,.08)';ctx.fill();});
      ctx.fillStyle='#ffffff';ctx.font='bold 13px ' + UI_FONT;ctx.textAlign='center';ctx.fillText('上一页',prev.x,prev.y+1);ctx.fillText('下一页',next.x,next.y+1);
      ctx.fillStyle='rgba(255,255,255,.50)';ctx.font='12px ' + UI_NUM;ctx.fillText((page+1)+' / '+(maxPage+1),VIEW_W*0.5,prev.y+1);

      if (state.message) {
        ctx.fillStyle = state.error ? '#ff8ca5' : '#aeeecb'; ctx.font = '12px ' + UI_FONT; ctx.textAlign='left';
        ctx.fillText(editorFileDialogText(state.message, 48), card.x + 24, card.y + card.h - 72);
      }
      var backLoad = { x: card.x + 84, y: card.y + card.h - 36, w: 104, h: 44 };
      var confirmLoad = { x: card.x + card.w - 105, y: card.y + card.h - 36, w: 150, h: 48 };
      hotspots.editorFileBack = backLoad; hotspots.editorFileConfirmLoad = confirmLoad;
      roundRect(ctx,backLoad.x-backLoad.w/2,backLoad.y-backLoad.h/2,backLoad.w,backLoad.h,12);ctx.fillStyle='rgba(255,255,255,.09)';ctx.fill();
      roundRect(ctx,confirmLoad.x-confirmLoad.w/2,confirmLoad.y-confirmLoad.h/2,confirmLoad.w,confirmLoad.h,13);ctx.fillStyle=Number(state.selected)>=0?'#6ef0a7':'rgba(255,255,255,.12)';ctx.fill();
      ctx.fillStyle='#ffffff';ctx.font='bold 14px ' + UI_FONT;ctx.textAlign='center';ctx.fillText('返回',backLoad.x,backLoad.y+1);
      ctx.fillStyle=Number(state.selected)>=0?'#103326':'rgba(255,255,255,.38)';ctx.font='bold 16px ' + UI_FONT;ctx.fillText(state.busy?'载入中…':'载入地图',confirmLoad.x,confirmLoad.y+1);
    }

    ctx.restore();
  }

  function drawLoadingScene() {
    var state = cfg.loadingState || { timer: 0, duration: 5 };
    var t = Math.max(0, Number(state.timer) || 0);
    var warmup = cfg.warmupSprite;
    var config = cfg.warmupConfig || {};
    var frameWidth = Math.max(1, Math.round(Number(config.frameWidth) || 160));
    var frameHeight = Math.max(1, Math.round(Number(config.frameHeight) || 160));
    var frameCount = Math.max(1, Math.round(Number(config.frameCount) || 40));
    var columns = Math.max(1, Math.round(Number(config.columns) || 8));
    var fps = Math.max(1, Number(config.fps) || 8);
    // 热身动作只完整播放一遍；播放完后停在最后一帧，直到资源真正就绪。
    var frameIndex = Math.min(frameCount - 1, Math.floor(t * fps));
    var realProgress = clamp(Number(state.progress) || 0, 0, 1);
    var completedFrames = realProgress >= 1 ? frameCount : Math.floor(realProgress * frameCount);
    var percent = realProgress >= 1 ? 100 : Math.floor(realProgress * 100);

    var g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, '#83c9ff');
    g.addColorStop(0.58, '#bdeab0');
    g.addColorStop(1, '#f8f0c1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.beginPath(); ctx.ellipse(94, 112, 56, 23, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(282, 82, 66, 25, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(472, 136, 58, 23, 0, 0, Math.PI * 2); ctx.fill();

    var displaySize = Math.min(VIEW_W - 72, Math.max(160, Number(config.displaySize) || 320));
    var drawX = Math.round((VIEW_W - displaySize) * 0.5);
    var drawY = Math.round((VIEW_H - displaySize) * 0.5);

    // 动画本体严格置于加载页正中央，并以最近邻方式放大，保持像素边缘。
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (warmup && warmup.ready && warmup.image) {
      var sourceX = (frameIndex % columns) * frameWidth;
      var sourceY = Math.floor(frameIndex / columns) * frameHeight;
      ctx.drawImage(warmup.image, sourceX, sourceY, frameWidth, frameHeight, drawX, drawY, displaySize, displaySize);
    }
    // 不再回退到 axi_curl：指定暖身图未准备好时宁可等待，也绝不播放错误精灵。
    ctx.restore();

    var titleY = Math.min(VIEW_H - 220, drawY + displaySize + 64);
    ctx.fillStyle = '#153a2b';
    ctx.font = 'bold 46px ' + UI_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('\u963f\u8725\u6696\u8eab\u4e2d', VIEW_W * 0.5, titleY);

    var barX = 48;
    var barY = titleY + 54;
    var barW = VIEW_W - barX * 2;
    var barH = 28;
    ctx.fillStyle = '#153a2b';
    roundRect(ctx, barX, barY, barW, barH, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillRect(barX + 4, barY + 4, barW - 8, barH - 8);

    // 进度格仅显示真实资源加载比例，不再与当前动作帧绑定。
    var gap = 1;
    var blockW = 9;
    var runW = frameCount * blockW + (frameCount - 1) * gap;
    var blockX = Math.round(barX + (barW - runW) * 0.5);
    for (var i = 0; i < frameCount; i++) {
      ctx.fillStyle = i < completedFrames ? '#54e69a' : 'rgba(21,58,43,.12)';
      ctx.fillRect(blockX + i * (blockW + gap), barY + 7, blockW, barH - 14);
    }

    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 20px ' + UI_NUM;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#153a2b';
    ctx.fillText('LOADING', barX, barY + 62);
    ctx.textAlign = 'right';
    ctx.fillText(('000' + percent).slice(-3) + '%', barX + barW, barY + 62);

    // 2026-09-29 新增：启动页底部固定展示「健康游戏忠告 + 适龄提示」。
    // 依据《关于防止未成年人沉迷网络游戏的通知》及微信小游戏上架规范，
    // 游戏须在启动界面显著位置展示健康忠告与适龄提示；软著文档鉴别材料亦要求截图体现。
    drawHealthNotice();
  }

  // 健康游戏忠告 + 适龄提示（启动页 / 主界面共用）
  // 说明：适龄等级常量 HEALTH_NOTICE_AGE_RATING 可整处替换，便于后续按审核要求调整。
  var HEALTH_NOTICE_LINES = [
    '抵制不良游戏，拒绝盗版游戏。',
    '适度游戏益脑，沉迷游戏伤身。',
    '合理安排时间，享受健康生活。'
  ];
  var HEALTH_NOTICE_AGE_RATING = '8+';
  function drawHealthNotice(opts) {
    opts = opts || {};
    var bottomPad = Number(opts.bottomPad) || 14;
    var fontSize = Number(opts.fontSize) || 12;
    var badgeSize = Number(opts.badgeSize) || 30;
    var lineGap = fontSize + 3;
    var totalH = HEALTH_NOTICE_LINES.length * lineGap;
    var startY = VIEW_H - bottomPad - totalH + lineGap * 0.5;

    ctx.save();
    ctx.textBaseline = 'middle';

    // 半透明暗底，保证浅色背景（蓝天/白云）上文字仍清晰可读
    var padY = 9;
    ctx.fillStyle = 'rgba(8,22,18,.42)';
    ctx.fillRect(0, VIEW_H - bottomPad - totalH - padY, VIEW_W, totalH + padY * 2);

    // 适龄提示标：圆角方框 + 等级文字，置于整块左侧
    var badgeX = 16;
    var badgeY = VIEW_H - bottomPad - totalH * 0.5 - badgeSize * 0.5;
    ctx.beginPath();
    roundRect(ctx, badgeX, badgeY, badgeSize, badgeSize, 7);
    ctx.fillStyle = '#2f9e6b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold ' + Math.round(badgeSize * 0.5) + 'px ' + UI_NUM;
    ctx.textAlign = 'center';
    ctx.fillText(HEALTH_NOTICE_AGE_RATING, badgeX + badgeSize * 0.5, badgeY + badgeSize * 0.5 + 1);

    // 忠告正文（三行）
    ctx.textAlign = 'left';
    ctx.font = fontSize + 'px ' + UI_FONT;
    ctx.fillStyle = 'rgba(255,255,255,.94)';
    var textX = badgeX + badgeSize + 9;
    for (var i = 0; i < HEALTH_NOTICE_LINES.length; i++) {
      ctx.fillText(HEALTH_NOTICE_LINES[i], textX, startY + i * lineGap);
    }
    ctx.restore();
  }

  function drawDailyLoginPopup() {
    var popup = cfg.dailyLoginPopup || {};
    if (!popup.active || cfg.scene !== 'menu') return;

    var fadeSeconds = Math.max(0.1, Number(popup.fadeSeconds) || 0.45);
    var alpha = Number(popup.timer) < fadeSeconds ? Math.max(0, Number(popup.timer) / fadeSeconds) : 1;
    var title = String(popup.title || '口袋里尚有 0 颗黄金番薯');
    var subtitle = String(popup.subtitle || '');

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,.46)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    var panelH = subtitle ? 230 : 180;
    var panel = { x: 58, y: Math.round((VIEW_H - panelH) * 0.5), w: VIEW_W - 116, h: panelH };
    ctx.shadowColor = 'rgba(0,0,0,.46)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 28);
    ctx.fillStyle = 'rgba(8,28,29,.97)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,216,95,.90)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 31px ' + UI_FONT;
    ctx.fillText(title, VIEW_W * 0.5, panel.y + (subtitle ? 76 : 90));

    if (subtitle) {
      if (subtitle.indexOf('黄金番薯') === 0) {
        var goldText = '黄金番薯';
        var tailText = subtitle.substring('黄金番薯'.length); // ' N颗'（数量跟随实际奖励值）
        var icon = cfg.dailyRewardIcon || (cfg.foodArtAssets && cfg.foodArtAssets.golden_sweet_potato) || null;
        var iconReady = !!(icon && icon.ready && icon.image);
        var iconGap = iconReady ? 7 : 0;
        var iconSize = 29;
        ctx.fillStyle = '#ffd85f';
        ctx.font = 'bold 36px ' + UI_FONT;
        var goldW = ctx.measureText(goldText).width;
        var tailW = ctx.measureText(tailText).width;
        var totalW = goldW + tailW + (iconReady ? iconSize + iconGap * 2 : 0);
        var startX = VIEW_W * 0.5 - totalW * 0.5;
        var lineY = panel.y + 145;
        ctx.textAlign = 'left';
        ctx.fillText(goldText, startX, lineY);
        var cursorX = startX + goldW;
        if (iconReady) {
          var iw = icon.image.naturalWidth || icon.image.width || 1;
          var ih = icon.image.naturalHeight || icon.image.height || 1;
          var scale = Math.min(iconSize / iw, iconSize / ih);
          var dw = iw * scale, dh = ih * scale;
          ctx.drawImage(icon.image, cursorX + iconGap, lineY - dh * 0.5, dw, dh);
          cursorX += iconGap * 2 + iconSize;
        }
        ctx.fillText(tailText, cursorX, lineY);
      } else {
        ctx.fillStyle = '#ffd85f';
        ctx.font = 'bold 27px ' + UI_FONT;
        ctx.textAlign = 'center';
        ctx.fillText(subtitle, VIEW_W * 0.5, panel.y + 145);
      }
    }

    ctx.restore();
  }

  function drawMenuScene() {
    var cover = drawCoverImage(cfg.homePoster);
    if (!cover) {
      drawBackground(0);
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    hotspots.play = { x: VIEW_W * 0.5, y: VIEW_H * 0.808, r: 116 };
    if (!cfg.menuIntroOpen) {
      // 首页排行榜使用新封面底部左侧奖杯图标位置的隐形热区，不额外绘制实体按钮。
      // 按实际 941×1672 封面缩放到 540×960 后，奖杯中心约位于 (172, 888)。
      hotspots.menuLeaderboard = { x: 172, y: 888, r: 60 };

      roundRect(ctx, 18, 16, 214, 52, 18); ctx.fillStyle = 'rgba(5,14,24,.78)'; ctx.fill();
      ctx.fillStyle = '#ffd95c'; ctx.font = 'bold 13px ' + UI_FONT; ctx.textAlign = 'left'; ctx.fillText('永久累计', 38, 34);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px ' + UI_NUM; ctx.fillText(String(Math.max(0, cfg.progress.totalScore || 0)), 38, 57);
      var eco = cfg.economy || {};
      roundRect(ctx, VIEW_W - 210, 16, 192, 52, 18); ctx.fillStyle = 'rgba(5,14,24,.78)'; ctx.fill();
      // 2026-09-29 用户要求：右上角只有两种状态——恢复中（倒计时）/ 满血复活!（绿字，20 分钟恢复一到就直接变绿）。
      ctx.fillStyle = '#ffd95c'; ctx.font = 'bold 13px ' + UI_FONT; ctx.textAlign = 'left'; ctx.fillText('目前体力', VIEW_W - 192, 36);
      ctx.textAlign = 'right';
      if ((eco.availablePlays || 0) > 0 || eco.recoveryDone) {
        ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 19px ' + UI_FONT;
        ctx.fillText('满血复活!', VIEW_W - 30, 56);
      } else {
        var recSec = (eco.recoverSeconds || 0) > 0 ? eco.recoverSeconds : Math.round((Number(cfg.recoveryFullSeconds) || 1200));
        var mm2 = Math.floor(recSec / 60), ss2 = recSec % 60;
        ctx.fillStyle = '#ff9a6b'; ctx.font = 'bold 22px ' + UI_NUM;
        ctx.fillText(String(mm2).padStart(2,'0') + ':' + String(ss2).padStart(2,'0'), VIEW_W - 30, 57);
      }
      ctx.textAlign = 'left';
      // 使用封面底部中央已经存在的「皮肤」图标，不额外绘制按钮。
      hotspots.menuSkin = { x: 270, y: 895, r: 58 };
      // [24节气图鉴] 封面底部最右侧「图鉴」图标（见封面底部三连：排行榜 172 / 皮肤 270 / 图鉴 368）。
      hotspots.menuJieqi = { x: 368, y: 895, r: 58 };
      // 图鉴图标常驻极淡的黄色呼吸光（不打扰）+ 进首页时从右侧飞入的引导气泡「查看本日节气」。
      var jp = 0.5 + 0.5 * Math.sin(Date.now() / 900);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,215,106,' + (0.10 + 0.14 * jp).toFixed(3) + ')';
      ctx.lineWidth = 1.5 + jp;
      ctx.shadowColor = '#ffd76a'; ctx.shadowBlur = 4 + 5 * jp;
      ctx.beginPath(); ctx.arc(368, 895, 40 + 2 * jp, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      var JH = cfg.jieqi;
      if (JH && JH.hintActive) {
        var ht = Number(JH.hintT) || 0;
        var hf = ht > 6 ? Math.max(0, 1 - (ht - 6) / 1.2) : 1;
        if (hf > 0) {
          // 漫画对话框：白底黑描边（3px #171717 零阴影，与全局漫画框风格一致），
          // 悬在图鉴右上方（不叠图鉴 UI），尖尖从底部指向图鉴；从尖尖锚点弹出（back ease）。
          var bw = 150, bh = 46;
          var bx = 378, by = 806;                  // 气泡主体：图鉴正上方偏右，底缘不压图鉴圈
          var tipX = 386, tipY = 866;              // 尖尖：指向图鉴 (368,895)
          var pop = Math.min(1, ht / 0.45);
          var pc = 1.70158, pk = pop - 1;
          var ps = pop <= 0 ? 0 : 1 + (pk * pk * ((pc + 1) * pk + pc)); // easeOutBack
          ctx.save();
          ctx.globalAlpha = Math.min(1, ht / 0.3) * hf;
          ctx.translate(tipX, tipY); ctx.scale(ps, ps); ctx.translate(-tipX, -tipY);
          // 气泡主体+尾巴一整条闭合路径成型：fill/stroke 各一次，描边连续无接缝破面。
          var r = 14, yB = by + bh;
          ctx.beginPath();
          ctx.moveTo(bx + r, by);
          ctx.lineTo(bx + bw - r, by);
          ctx.arcTo(bx + bw, by, bx + bw, by + r, r);          // 右上圆角
          ctx.lineTo(bx + bw, yB - r);
          ctx.arcTo(bx + bw, yB, bx + bw - r, yB, r);          // 右下圆角
          ctx.lineTo(434, yB);                                 // 底边走到尾巴右根
          ctx.lineTo(tipX, tipY);                              // 下探到尖尖（指向图鉴）
          ctx.lineTo(404, yB);                                 // 回到尾巴左根
          ctx.lineTo(bx + r, yB);
          ctx.arcTo(bx, yB, bx, yB - r, r);                    // 左下圆角
          ctx.lineTo(bx, by + r);
          ctx.arcTo(bx, by, bx + r, by, r);                    // 左上圆角
          ctx.closePath();
          ctx.fillStyle = 'rgba(255,255,255,.97)'; ctx.fill();
          ctx.strokeStyle = '#171717'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
          ctx.stroke();
          // 文字：白底上直接深墨粗体，清晰醒目
          ctx.fillStyle = '#171717'; ctx.font = 'bold 19px ' + UI_FONT;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('查看本日节气', bx + bw / 2, by + bh / 2 + 1);
          ctx.restore();
        }
      }
    }
    if (cfg.menuIntroOpen) drawMenuTutorialPopup();
  }

  // ===== [24节气图鉴] 3×8 节气画廊 + 左上→右下扫光 + 今日节气白色相框满屏 =====
  // 阶段由 core 的 jieqi.phase 驱动：gridIn（翻入）→ sweep（扫光）→ focus（放大）→ hold（停留）。
  var JIEQI_NAMES = [
    '立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑',
    '立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至','小寒','大寒'
  ];
  function JIEQI_NAME(i) { return JIEQI_NAMES[i] || ''; }
  function jieqiEaseOut(u) { return 1 - Math.pow(1 - u, 3); }

  // 右上角 ✕（位置由 core 下发 closeX/closeY：右上角、跑马灯横杠下方、避开微信胶囊）。
  function drawJieqiCloseButton(J) {
    var jx = Number(J.closeX) || (VIEW_W - 34), jy = Number(J.closeY) || 68;
    if (typeof hotspots !== 'undefined') hotspots.jieqiClose = { x: jx, y: jy, r: 34 };
    ctx.save();
    // 紧凑实体按钮：深底 + 金圈 + 白 X。
    ctx.fillStyle = 'rgba(10,18,34,.9)';
    ctx.beginPath(); ctx.arc(jx, jy, 20, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(jx, jy, 20, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(jx - 7, jy - 7); ctx.lineTo(jx + 7, jy + 7);
    ctx.moveTo(jx + 7, jy - 7); ctx.lineTo(jx - 7, jy + 7);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.restore();
  }

  // [v296] 标题两侧盘长结纹（用户从两批候选中选定中式图腾 O，中国结意象：回环连贯、无终无始）：
  //        双菱嵌套（外 1.7 / 内 1.1 线宽）+ 四顶点外挑耳环 + 中心金珠；金色（与标题同族）。
  //        dir=-1 经 scale(-1,1) 镜像，天然左右对称。三个板块标题统一共用本函数。
  //        历史沿革：v279 菱形卷草 → v294 月桂枝（被否「像两根草」）→ v295 桂冠侧枝（被否「太单一」）→ 本版。
  function drawTitleFlourish(cx, cy, dir) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir, 1);
    ctx.strokeStyle = '#d9b45f';
    ctx.fillStyle = '#ffd76a';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.9;
    // 外菱形骨架。
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(16, -14); ctx.lineTo(28, -2); ctx.lineTo(16, 10); ctx.lineTo(4, -2);
    ctx.closePath(); ctx.stroke();
    // 内菱形嵌套。
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(16, -8); ctx.lineTo(22, -2); ctx.lineTo(16, 4); ctx.lineTo(10, -2);
    ctx.closePath(); ctx.stroke();
    // 四顶点外挑耳环（盘长结的「耳」，顺时针一圈）。
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(16, -14, 3.5, Math.PI * 1.15, Math.PI * 1.95); ctx.stroke();
    ctx.beginPath(); ctx.arc(28, -2, 3.5, Math.PI * 1.65, Math.PI * 2.45); ctx.stroke();
    ctx.beginPath(); ctx.arc(16, 10, 3.5, Math.PI * 0.15, Math.PI * 0.95); ctx.stroke();
    ctx.beginPath(); ctx.arc(4, -2, 3.5, Math.PI * 0.65, Math.PI * 1.45); ctx.stroke();
    // 中心金珠。
    ctx.beginPath(); ctx.arc(16, -2, 2.0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd76a'; ctx.fill();
    ctx.restore();
  }

  // 时间跑马灯彩带：一条带滚动文字的飘带。wave>0 时按正弦起伏成“彩带”，并在两端渐隐。
  // 顶部跑马灯时钟横杠（唯一画法）：飞入阶段与落定后共用同一函数，只差横向平移 dx，
  // 保证落地瞬间零跳变；dx=0 时满画面贴满 0..VIEW_W，左右到角。
  function drawJieqiClockBar(dx) {
    var J = cfg.jieqi || {};
    var clock = J.clock || {};
    var segs = [
      { text: '公历 ' + (clock.gregorian || ''), color: '#ffd76a' },
      { text: '农历 ' + (clock.lunar || ''), color: '#8fd6ff' },
      { text: '当前节气 ' + (clock.term || ''), color: '#ff9db4' },
      { text: '距 ' + (clock.nextName || '') + ' 还有 ' + (clock.days || 0) + ' 天', color: '#ffd76a' }
    ];
    ctx.save();
    ctx.translate(dx || 0, 0);
    ctx.fillStyle = 'rgba(6,12,26,.86)'; ctx.fillRect(0, 0, VIEW_W, 34);
    ctx.fillStyle = 'rgba(255,215,106,.35)'; ctx.fillRect(0, 33, VIEW_W, 1);
    ctx.font = 'bold 15px ' + UI_FONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#58709e';
    var sep = '  ◆  ', sepW = measureTextW(ctx, sep, 'bold 15px ' + UI_FONT), oneW = 0;
    for (var si = 0; si < segs.length; si++) {
      segs[si].w = measureTextW(ctx, segs[si].text, 'bold 15px ' + UI_FONT);
      oneW += segs[si].w + sepW;
    }
    if (oneW > 0) {
      // 满画面无缝循环：从左边缘到右边缘整条跑，文字队列入队首在右侧补位。
      var scroll = (Date.now() / 1000 * 60) % oneW;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, VIEW_W, 34); ctx.clip();
      for (var rep = 0; rep < 3; rep++) {
        var tx = -scroll + rep * oneW;
        for (var sj = 0; sj < segs.length; sj++) {
          ctx.fillStyle = segs[sj].color; ctx.fillText(segs[sj].text, tx, 17);
          tx += segs[sj].w;
          ctx.fillStyle = '#58709e'; ctx.fillText(sep, tx, 17);
          tx += sepW;
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // 新过渡 v5：enter 跑马灯从右上飞入铺成横杠 → reveal 翻牌亮灯。全程首页仍可见，
  // 阶段结束由 core 切到 reveal 才画黑背景。
  function drawJieqiRibbonFlight(J, phase) {
    var pt = Math.max(0, Number(J.phaseT) || 0);
    var enterT = Number(J.enterT) || 0.95;
    if (phase === 'enter') {
      // 新过渡 v7：飞的就是落定后的那条满画面横杠（同一个 drawJieqiClockBar），
      // 只差横向平移，从右上平移滑到左上贴角落地，无变形无跳变。
      var u3 = Math.min(1, pt / enterT), e3 = jieqiEaseOut(u3);
      var dx = VIEW_W * 0.98 * (1 - e3); // 从画面右外侧一路平移到 0（贴满全宽）
      drawJieqiClockBar(dx);
      // [v124] ✕ 由长卷 wrapper 统一绘制，此处不再单独画。
    }
  }

  // ===== [v115] 阿蜥的美食相册：下滑 12 城像素食物，点击随机角度放大 =====
  // [v119] 手刻古风圆章：未得=墨黑，已得=朱砂红。外圈分段短弧+半径抖动+断口，章面略盖歪，非制式印章。
  function drawFoodSeal(cx, cy, r, owned, seed, fontCss, asset) {
    var key = String(seed || 'x');
    var hash = 0;
    for (var hi = 0; hi < key.length; hi++) hash = (hash * 31 + key.charCodeAt(hi)) % 100000;
    function jit(i) {
      var v = Math.sin((i + 1) * 12.9898 + hash * 0.0173) * 43758.5453;
      return v - Math.floor(v);
    }
    var ink = owned ? '#c62f26' : '#141414';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((jit(0) - 0.5) * 0.26);   // 手工盖歪，不做正圆制式章
    // [v123] 优先用高分辨率手刻印章图片（印泥颗粒+刻痕缺口），不再用canvas矢量画章。
    if (asset && asset.ready && asset.image) {
      try {
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
        var ss = r * 2.12;
        ctx.drawImage(asset.image, -ss / 2, -ss / 2, ss, ss);
        ctx.restore();
        return;
      } catch (eSealImg) {}
    }
    // 淡印泥底 + 细白 halo：黑白灰度照片上黑章也看得清
    ctx.globalAlpha = owned ? 0.16 : 0.13;
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.90, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.34)'; ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2); ctx.stroke();
    // 外圈 28 段短弧：跳 3 段留刻痕缺口，半径/线宽/浓淡都抖
    var SEG = 28;
    for (var i = 0; i < SEG; i++) {
      if (i === 3 || i === 4 || i === 17) continue;
      var a0 = i / SEG * Math.PI * 2 + (jit(i + 2) - 0.5) * 0.035;
      var a1 = (i + 1) / SEG * Math.PI * 2 + (jit(i + 3) - 0.5) * 0.035;
      var rr = r * (0.96 + (jit(i + 11) - 0.5) * 0.11);
      ctx.beginPath(); ctx.arc(0, 0, rr, a0, a1);
      ctx.strokeStyle = ink; ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(0.8, r * (0.07 + jit(i + 19) * 0.05));
      ctx.globalAlpha = 0.75 + jit(i + 23) * 0.25;
      ctx.stroke();
    }
    // 内细圈断续，更接近老刻章
    for (var j2 = 0; j2 < 20; j2++) {
      if (j2 === 6 || j2 === 14) continue;
      var b0 = j2 / 20 * Math.PI * 2 + (jit(j2 + 41) - 0.5) * 0.04;
      var b1 = (j2 + 1) / 20 * Math.PI * 2 + (jit(j2 + 42) - 0.5) * 0.04;
      ctx.beginPath(); ctx.arc(0, 0, r * (0.70 + (jit(j2 + 51) - 0.5) * 0.06), b0, b1);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(0.6, r * 0.032);
      ctx.globalAlpha = 0.6 + jit(j2 + 61) * 0.35;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = ink;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // [v191] 矢量兜底（图片未加载时）也用「已品尝」三字，缩小字号确保落在外圈内。
    ctx.font = 'bold ' + Math.round(r * 0.40) + 'px ' + (fontCss || UI_FONT);
    ctx.fillText(owned ? '已品尝' : '未得', 0, r * 0.02);
    ctx.restore();
  }

  // [v120] 像素图内容居中：按 bbox 裁掉透明留白，等比缩放居中放入目标框。
  // 源图多为 128×128 但内容不居中（凤梨酥 bbox 中心 x=52 而图心 x=64），整张拉伸会偏左且变形。
  // [v136] 判断式定位：box 一律为 [x,y,w,h]（源图 alpha 内容 bbox，由程序扫描生成）。
  // 传入值先 clamp 到图片内，再按内容宽高等比缩放并在目标框内居中，杜绝 bbox 格式导致的偏左。
  function drawFoodPixel(img, box, dx, dy, dw, dh) {
    if (!img) return false;
    var iw = Math.round(Number(img.width) || Number(img.naturalWidth) || 128) || 128;
    var ih = Math.round(Number(img.height) || Number(img.naturalHeight) || 128) || 128;
    var bx = 0, by = 0, bw = iw, bh = ih;
    if (box && box.length >= 4) {
      bx = Math.max(0, Math.min(iw - 1, Number(box[0]) || 0));
      by = Math.max(0, Math.min(ih - 1, Number(box[1]) || 0));
      bw = Math.max(1, Math.min(iw - bx, Number(box[2]) || bw));
      bh = Math.max(1, Math.min(ih - by, Number(box[3]) || bh));
    }
    var scale = Math.min(dw / bw, dh / bh);
    var w = bw * scale, h = bh * scale;
    var x = dx + (dw - w) / 2, y = dy + (dh - h) / 2;
    try { ctx.drawImage(img, bx, by, bw, bh, x, y, w, h); return true; } catch (eFP) { return false; }
  }

  // ===== [v257] 城市相册（长卷顶部一屏，节气→城市→美食）：横版网格 + 点开放大拍立得 =====
  // 与 core 的 CITY_GRID 同公式；未解锁走灰度、已解锁彩色；城市名左下 + 英文小字，右侧三句介绍。
  function drawCityAlbumPage(J) {
    var CA = J.cityAlbum;
    if (!CA) return;
    var cards = CA.cards || [];
    // 黑底 / 时钟条 / 标题由 drawFoodAlbum 的固定层统一绘制（文案随 scrollY 切换），这里只画长卷第一屏的网格。
    var brushCss = (J.foodAlbum && J.foodAlbum.foodFont) ? ('"' + J.foodAlbum.foodFont + '"')
                 : ((cfg.jieqi && cfg.jieqi.titleFont) ? ('"' + cfg.jieqi.titleFont + '"') : UI_FONT);

    // 本函数运行在 drawFoodAlbum 的滚动裁剪 + translate(-scrollY) 内，画 y=0..VIEW_H 这一屏。
    // [v258] 几何由 core 下发：3 列、行数随卡片数自动增加、卡片高度自适应铺满，与点击热区共用同一份。
    var G = CA.grid || null;
    var rowInset = G ? (G.lastRowInset || 0) : 0;  // [v261] 末行不足 cols 张时的居中偏移（命中同源）
    var rows = G ? G.rows : Math.max(1, Math.ceil(cards.length / 3));
    var cols = G ? G.cols : 3, gx = G ? G.gx : 26, top = G ? G.gy : 150;  // [v278] 兜底与 core CITY_GRID.gy 同步（170→150）
    var gapX = G ? G.gap : 6, gapY = G ? G.gap : 6;
    var cw = G ? G.cw : (VIEW_W - gx * 2 - gapX * (cols - 1)) / cols;
    var cellH = G ? G.ch : 172;
    var noteY = G ? G.noteY : VIEW_H - 30;
    // [v278] 「城市相册」标题块已移出本函数：与美食页同构（分隔线底 34 → 标题 80 → 小字 120），
    //   在长卷 restore 之后的固定层按 内容y-scrollY 绘制（滚动时不再被固定头部带切片）。
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var r = Math.floor(i / cols), col = i % cols;
      // [v261] 末行单卡居中：最后一行套用 core 下发的 lastRowInset，与点击热区同一份几何。
      var x = gx + (r === (rows - 1) ? rowInset : 0) + col * (cw + gapX);
      var y = top + r * (cellH + gapY);
      // 白卡 + 柔和落影：[v297] 离屏烘焙底图（含落影）drawImage 一次出，替换每帧 shadowBlur 现画
      if (!drawBakedCardBase(ctx, x, y, cw, cellH, 6)) {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
        ctx.fillStyle = '#ffffff'; roundRect(ctx, x, y, cw, cellH, 6); ctx.fill();
        ctx.restore();
      }
      // [v278 用户] 网格卡不再描黑边——与 24 节气相册一致：白卡直接落在长卷上，无深色描边。
      // [v262] 横版相片区：彩色 asset 按 crop 裁特色区；灰度图已被 cityGrayFor 按 crop 裁好并缩放成一张完整小图，
      //   源区必须用整张 [0,0,iw,ih]，绝不能再套原 crop——否则 crop 的 x（如东京300/上海560）会超出小图宽度，
      //   只剩几像素竖条或空白（用户截图「城市截图都不完整」的根因）。两处（网格+大相片）同步修。
      // [v281 用户] 方形相册卡：白区高度 = 卡宽-图高 ≈53px（此前 0.64*ch 白区过多、卡近竖版）。
      var pad = 5, imgH = Math.round((G ? G.cw : 158) - 53);
      // [v262] 相片区底色与卡片下方信息区统一为白色：横图上下留白与下方白区连成一体，
      //   不再出现「灰底图块 + 白底信息区」两段割裂（用户「排版不完整」观感）。
      ctx.fillStyle = '#ffffff'; roundRect(ctx, x + pad, y + pad, cw - pad * 2, imgH - pad, 4); ctx.fill();
      // [v278→v278] 彩色必须解包 asset.image（传资产对象真机画不出）；未解锁恢复**黑白图**（用户 2026-12-13 定案改回）：
      //   gray 是 cityGrayFor 已按 crop 裁好并缩放的整张灰度图，源区取整张，绝不能再套原 crop（v262 教训）。
      //   [v281] 网格卡优先用 gridCrop/gridGray（杭州超宽主 crop 在方形画面区会成细条）。
      var src = null, sx = 0, sy = 0, sw = 1, sh = 1, iw = 0, ih = 0;
      if (c.owned && c.asset && c.asset.image) {
        src = c.asset.image;
        iw = Number(src.width) || Number(src.naturalWidth) || 1;
        ih = Number(src.height) || Number(src.naturalHeight) || 1;
        var crop = c.gridCrop || c.crop || [0, 0, iw, ih];
        sx = Math.max(0, Math.min(iw - 1, Number(crop[0]) || 0));
        sy = Math.max(0, Math.min(ih - 1, Number(crop[1]) || 0));
        sw = Math.max(1, Math.min(iw - sx, Number(crop[2]) || iw));
        sh = Math.max(1, Math.min(ih - sy, Number(crop[3]) || ih));
      } else if (!c.owned && (c.gridGray || c.gray)) {
        src = c.gridGray || c.gray;
        iw = Number(src.width) || Number(src.naturalWidth) || 1;
        ih = Number(src.height) || Number(src.naturalHeight) || 1;
        sx = 0; sy = 0; sw = iw; sh = ih;   // [v262] 灰度图已按 crop 裁好，取整张
      }
      var boxW = cw - pad * 2 - 6, boxH = imgH - pad - 4;
      // [v281] cover 铺满方形画面区（中心裁切）：不再 contain 上下留白——杭州超宽条「上下像被裁」的根因。
      //   彩色/黑白同规则；网格卡尺寸小，中心裁切不损识别度；放大相片仍完整展示主 crop。
      ctx.save();
      ctx.beginPath(); ctx.rect(x + pad, y + pad, cw - pad * 2, imgH - pad); ctx.clip();
      if (src) {
        var scale = Math.max(boxW / sw, boxH / sh);
        var dw = sw * scale, dh = sh * scale;
        var dx = x + pad + 3 + (boxW - dw) / 2, dy = y + pad + 2 + (boxH - dh) / 2;
        try { ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh); } catch (eCityImg) {}
      }
      ctx.restore();
      // 未解锁：右上角小金锁。[v287 用户] 22×20/11px 太小看不清「锁」字 → 放大到 30×27/16px。
      if (!c.owned) {
        var lkx = x + cw - 36, lky = y + 6;
        ctx.fillStyle = 'rgba(0,0,0,.66)'; roundRect(ctx, lkx, lky, 30, 27, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(255,215,106,.55)'; ctx.lineWidth = 1; roundRect(ctx, lkx, lky, 30, 27, 6); ctx.stroke();
        ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 16px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('锁', lkx + 15, lky + 14);
      }
      // [v281 用户] 名称条重排：白区减半后不再左右分行/量宽换行——中文、英文都靠白色区**左上**堆叠
      //   （中文上、英文紧贴其下）。字号 39→32 / 17→12（用户：稍微小一点）；墨西哥城→墨西哥防出框。
      var _nm = String(c.name || ''), _en = String(c.en || '');
      var _bandTop = y + imgH;
      // [v284 用户] 小图名称条居中：中文、英文各自水平居中在白色区域
      //   （放大相片仍保持 v282「英文右缘对齐中文名最后一个字」的规则不变）。
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillStyle = c.owned ? '#171717' : 'rgba(23,23,23,.55)';
      ctx.font = '32px ' + brushCss;
      ctx.fillText(_nm, x + cw / 2, _bandTop + 3);
      ctx.fillStyle = c.owned ? 'rgba(23,23,23,.72)' : 'rgba(23,23,23,.42)';
      ctx.font = '12px ' + UI_FONT;
      ctx.fillText(_en, x + cw / 2, _bandTop + 37);
    }
    // [v261] 城市页不再写「下一座城市/敬请期待」——用户要求这句只放在整个图鉴最后（美食相册末尾），
    //        城市相册完就直接接美食相册，中间不留落款空白。noteY 变量保留仅为兼容仿真桩。
    void noteY;
  }

  // [v278] 放大/收回动画插值：k=1 完全放大（画面中央），k=0 完全在卡片原位。
  //   open 用 easeOutCubic（快出缓停），close 用 (1-p)^2（缓起加速缩回）。
  function zoomAnimK(anim, nowT) {
    if (!anim || !anim.mode || !anim.rect) return 1;
    var p = Math.max(0, Math.min(1, (nowT - (anim.t0 || 0)) / (anim.dur || 240)));
    return anim.mode === 'open' ? (1 - Math.pow(1 - p, 3)) : Math.pow(1 - p, 2);
  }
  function drawCityZoomCard(CA, titleCss) {
    var info = CA.selInfo;
    var tilt = Number(CA.tilt) || 0;
    var brushCss = (cfg.jieqi && cfg.jieqi.titleFont) ? ('"' + cfg.jieqi.titleFont + '"') : UI_FONT;
    var fw = Math.round(VIEW_W * 0.86);
    // [v280 用户] 杭州源区 900×399（比 2.256 超宽）：旧版 contain 上下留底边＝「没满版、上下像被裁」。
    //   改为超宽源区按自身比例压扁相片画面区（imgH = fw/比，比封顶 3:1、高不低于 fw*0.3），
    //   整张铺满画面区、不再上下留边，桥+塔同框保留；其余城市仍 760:428 标准拍立得比例。
    var _cr = info.crop || null;
    var _crRatio = (_cr && Number(_cr[3]) > 0) ? (Number(_cr[2]) / Number(_cr[3])) : (760 / 428);
    var imgH = _crRatio > 2
      ? Math.max(Math.round(fw / Math.min(_crRatio, 3)), Math.round(fw * 0.3))
      : Math.round(fw * 428 / 760);
    var capH = 150;
    var totalH = imgH + capH;
    var fx = Math.round((VIEW_W - fw) / 2);
    var fy = Math.round((VIEW_H - totalH) / 2);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    // [v278] 放大动画：照片从卡片原位（点击时的屏幕矩形）放大飞到画面中央，角度从 0 随机倾斜到 tilt；
    //   收回（滚出可视范围/点按）反向缩回原位。动画结束（k=1）与旧版静态放大完全一致。
    var _anim = CA.zoomAnim, _k = zoomAnimK(_anim, Date.now());
    if (_k < 1) {
      var _r = _anim.rect;
      var _tcx = VIEW_W / 2, _tcy = fy + totalH / 2;
      var _cx = _r.x + _r.w / 2 + (_tcx - (_r.x + _r.w / 2)) * _k;
      var _cy = _r.y + _r.h / 2 + (_tcy - (_r.y + _r.h / 2)) * _k;
      var _s0 = Math.max(0.04, Math.min(1, (_r.w + 20) / (fw + 20)));
      var _s = _s0 + (0.88 - _s0) * _k;
      ctx.translate(_cx, _cy);
      ctx.rotate(tilt * _k);
      ctx.scale(_s, _s);
      ctx.translate(-_tcx, -_tcy);
    } else {
      ctx.translate(VIEW_W / 2, fy + totalH / 2);
      ctx.rotate(tilt);
      ctx.scale(0.88, 0.88);
      ctx.translate(-VIEW_W / 2, -(fy + totalH / 2));
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#ffffff'; roundRect(ctx, fx - 10, fy - 10, fw + 20, totalH + 20, 16); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    // [v278 用户] 放大相片不再描深色外框与金线外圈——与 24 节气相册一致：白框 + 底部投影即可。
    // 相片画面：按 crop 裁切铺满（cover），未解锁灰度
    ctx.save();
    ctx.beginPath(); ctx.rect(fx + 4, fy + 4, fw - 8, imgH - 4); ctx.clip();
    ctx.fillStyle = '#d8dde8'; ctx.fillRect(fx + 4, fy + 4, fw - 8, imgH - 4);
    // [v278] 大相片同样解包 asset.image；未解锁恢复黑白图（gray 已按 crop 裁好，取整张）。
    var src = null;
    if (info.owned && info.asset && info.asset.image) src = info.asset.image;
    else if (!info.owned && info.gray) src = info.gray;
    var crop = info.crop || [0, 0, 1, 1];
    if (src) {
      var iw = Number(src.width) || Number(src.naturalWidth) || crop[2];
      var ih = Number(src.height) || Number(src.naturalHeight) || crop[3];
      var sx, sy, sw, sh;
      if (info.owned) {
        sx = Math.max(0, Math.min(iw - 1, Number(crop[0]) || 0));
        sy = Math.max(0, Math.min(ih - 1, Number(crop[1]) || 0));
        sw = Math.max(1, Math.min(iw - sx, Number(crop[2]) || iw));
        sh = Math.max(1, Math.min(ih - sy, Number(crop[3]) || ih));
      } else {
        sx = 0; sy = 0; sw = iw; sh = ih;   // [v262] 灰度图已按 crop 裁好，取整张，不再套原 crop
      }
      var cw2 = fw - 8, chh = imgH - 4;
      // [v260] 杭州为「桥+雷峰塔」超宽整段（宽高比>2），cover 会把塔裁掉 → 用 contain 完整显示、上下留底边；其余城市仍 cover 铺满。
      // [v262] 判定改用源区本身宽高比（灰度图与彩色裁切比一致），保证未解锁杭州也走 contain、桥塔都在。
      var ultraWide = (sw / sh) > 2;
      var sc = ultraWide ? Math.min(cw2 / sw, chh / sh) : Math.max(cw2 / sw, chh / sh);
      var dw = sw * sc, dh = sh * sc;
      ctx.drawImage(src, sx, sy, sw, sh, fx + 4 + (cw2 - dw) / 2, fy + 4 + (chh - dh) / 2, dw, dh);
    }
    ctx.restore();
    // 白边：细金线
    var infoY = fy + imgH;
    ctx.strokeStyle = 'rgba(180,150,90,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(fx + 16, infoY + 12); ctx.lineTo(fx + fw - 16, infoY + 12); ctx.stroke();
    // [v282 用户] 左下：中文名（毛笔大字）+ 英文小字。45px/18px（v280 放大 1.5 倍），
    //   英文 y 76 防 45px 大字底部压字；英文右缘对齐中文名最后一个字（巴黎→PARIS 对齐「黎」右缘），
    //   与网格卡同一条对齐规则（全部城市统一）。
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = '#171717'; ctx.font = '45px ' + brushCss;
    ctx.fillText(String(info.name || ''), fx + 16, infoY + 22);
    var _zNmW = ctx.measureText(String(info.name || '')).width;   // 同 font 状态下量宽
    ctx.fillStyle = '#8a7a60'; ctx.font = '18px ' + UI_FONT;
    ctx.textAlign = 'right';
    ctx.fillText(String(info.en || ''), fx + 16 + _zNmW, infoY + 76);
    // [v259] 右侧三句介绍：统一用系统常规字体 UI_FONT（与节气相片右侧两句介绍同一套字）。
    //   旧版用 brushCss=jieqi_title.ttf（仅62字、只覆盖节气标题），城市介绍用字大量缺失 →
    //   逐字回退成系统字体，出现同一句里「有的毛笔、有的宋体」混杂（用户截图）。UI_FONT 字库全、风格一致、不新增资源。
    var lines = info.intro || [];
    ctx.fillStyle = 'rgba(23,23,23,.82)'; ctx.font = '18px ' + UI_FONT;
    ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    var maxLen = Math.max(1, (String(lines[0] || '')).length, (String(lines[1] || '')).length, (String(lines[2] || '')).length);
    var avail = Math.round(fw * 0.54);
    var fsz = Math.min(18, Math.floor(avail / maxLen)); if (fsz < 13) fsz = 13;
    ctx.font = fsz + 'px ' + UI_FONT;
    for (var li = 0; li < lines.length && li < 3; li++) {
      ctx.fillText(String(lines[li] || ''), fx + fw - 14, infoY + 24 + li * 30);
    }
    ctx.restore();
  }

  function drawFoodAlbum(J) {
    var FA = J.foodAlbum;
    if (!FA || !FA.active) return;
    var cities = FA.cities || [];
    var L = FA.layout || { items: [] };
    var cell = L.cell || 76;
    var scrollY = Number(FA.scrollY) || 0;
    var enterK = FA.hasOwnProperty('enterK') ? Math.max(0, Math.min(1, Number(FA.enterK))) : 1;
    var enterEase = 1 - Math.pow(1 - enterK, 3);  // [v116] easeOutCubic：入场先快后慢，不生硬
    var enterOffset = (1 - enterEase) * VIEW_H; // 自动下滑入场：从屏幕下方滑上来
    enterOffset = 0; // [v118] 入场改由 core 的 pageT 连续长卷承担，避免二次平移
    var clipTop = 0, clipBottom = VIEW_H;   // [v293 用户] 取消顶部固定带（原 96）：标题/跑马灯已全部随长卷滚动，
    //   固定带只剩花纹贴片盖住上滑的卡片＝「横版底图遮住预览图」。现在内容直通屏幕边缘、底图整层在最底下。

    // 纯黑底 + 顶部时钟条，与节气图鉴同风格。
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // [v293 用户] 删除 v204 的「标题区补铺 food_pattern.png」横版底图：该贴片当年是给
    //   钉死在顶部的美食相册标题补纹路（v204），v276 起标题已随长卷滚动、贴片失去意义；
    //   真机上它表现为一条不随滚动、盖在内容上方的横版底图（从城市相册往上拖时盖住卡片）。
    //   删除后顶部固定带为纯黑，内容从裁剪线以下正常显示。
    // [v278] 用户定案：跑马灯只做两个相册区块之间的分隔线，不再钉死屏幕顶——
    //   顶部时钟条改为随长卷滚动（scrollY=0 城市页顶时与原固定位置完全一致；
    //   上滑后跟着页面一起出框，不会再与交界隔断同屏出现两条）。
    try { ctx.save(); ctx.translate(0, -scrollY); drawJieqiClockBar(0); ctx.restore(); } catch (eCLK) {}

    // [v278] 用户定案：顶部操作提示小字（点卡片放大/上下滑动浏览/再点一下收回…）整体删除——
    //        图鉴顶部只留时钟条；三个板块标题（城市相册/美食相册）印在长卷各自板块顶部随滚动。
    var titleFont = (J.titleFont && String(J.titleFont).length) ? String(J.titleFont) : '';
    var titleCss = titleFont ? ('"' + titleFont + '"') : UI_FONT;
    var brushFont = (FA && FA.foodFont) ? ('"' + FA.foodFont + '"') : titleCss;   // [v123] 美食相册毛笔字

    // 滚动区：裁剪到内容视窗（顶部 96，底部 12）。clipTop/clipBottom 已在函数开头定义（v204，v278 上移）。
    ctx.save();
    ctx.beginPath(); ctx.rect(0, clipTop, VIEW_W, clipBottom - clipTop); ctx.clip();
    ctx.translate(0, -scrollY + enterOffset);

    // [v188] 用户反馈「正式版看不到花纹，太暗」：底图从原始素材重生成提亮版。
    //        均值 RGB 1.9/1.3/0.5 → 11.3/8.3/4.1，峰值 29 → 127（暖金，不抢食物卡片）。
    //        480×1394 RGB PNG / 360,770B；旧图备份 _bak_foodalbum_20261210/v188/。
    //        尺寸与平铺参数不变（PW/PH 480/1394、alpha 1），四边近黑无缝。
    // [v192] 用户反馈「花纹又有点太明显，再调暗一点点」：gain 1.15→1.05（gamma/色调/尺寸不变），
    //        均值 R 11.3→10.5、峰值 R 127→116，降幅约 7%；仍看得见、不抢卡片。旧图备份 v192/。
    // [v193] 用户「可以再调暗一点点」：gain 1.05→1.00，均值 R 10.5→9.6、峰值 R 116→108。旧图备份 v193/。
    try {
      var pat = FA.patternAsset;
      if (pat && pat.ready && pat.image) {
        var PW = 480, PH = 1394;   // 与 res_ui/ui/food_pattern.png 实际像素一致
        var patBottom = Number(L.contentH) || VIEW_H;
        ctx.save();
        ctx.globalAlpha = 1;
        // [v304 云测优化] 底纹只铺「当前可见窗口」的两三行：此前从 y=0 一路平铺到长卷总高（contentH 上万像素），
        //   每帧要执行十几行 ×2 列的大图 drawImage（480×1394），而其中 90% 都被上面的 clip 裁掉、纯属白画。
        //   这是中低端机（vivo S12 / Mate10 stutter 2.1~2.3）图鉴滚动卡顿的主要来源之一。
        //   相位不变：仍按 PH 网格对齐、随 scrollY 移动，视觉与之前逐像素一致。
        var _py = Math.floor(Math.max(0, Math.min(patBottom, scrollY - PH)) / PH) * PH;
        var _pyEnd = Math.min(patBottom, scrollY + VIEW_H + PH);
        for (; _py < _pyEnd; _py += PH) {
          for (var _px = 0; _px < VIEW_W; _px += PW) {
            ctx.drawImage(pat.image, _px, _py, PW, PH);
          }
        }
        ctx.restore();
      }
    } catch (ePat) {}

    // [v257] 长卷第一屏：城市相册横版网格（第2页）。画在 y=0..VIEW_H，随滚动一起上移。
    drawCityAlbumPage(J);

    // 逐城绘制：标题贴图（隶书白字+英文，关卡开场同款）+ 食物格子。
    // [v278] 「美食相册」标题块与交界跑马灯隔断**移出滚动裁剪区**（固定头部带 0..96 会把它们裁掉），
    //   改在 restore 之后按 屏幕y = 内容y - scrollY 绘制，仍随长卷滚动。
    //   标题块整体下移拉开与隔断的距离：标题 62→80、小字 89→120（标题与小字也隔开一档）。

    var GRID = { gx: 30, top: 128, cell: 76, gap: 10, labelH: 30, cityHeadH: 96, cityGap: 18 };
    var TITLE_H = 58;   // [v181] 用户要求城市名再放大：贴图标题 52→58，文字标题 28→32
    // [v290 用户] 美食网格起点必须与 core cityPageOffset 同源（CITY_PAGE_H≈823，非整屏 VIEW_H=960）：
    //   v285 只把标题块改成了 cityPageH 基准、网格循环仍写死 VIEW_H → 网格比标题低 ~137px
    //   （「美食相册」与森林/农村间隔巨大）+ 内容超出滚动上限（底部「下一个城市」被裁）。
    var cityPageH = (J.cityAlbum && Number(J.cityAlbum.pageH)) || VIEW_H;
    var y = cityPageH + 120;  // [v289 用户] 150→120（与 core FOOD_PAGE_TITLE_H 同值）；[v290] 基准 VIEW_H→cityPageH 与标题块同源
    for (var ci = 0; ci < cities.length; ci++) {
      var city = cities[ci];
      // 城市标题贴图：宽约 VIEW_W*0.62，居中；高度按比例。
      var ta = city.titleAsset;
      var drawHead = false;
      if (city.textTitle) {
        // [v278] 文字标题城市（森林/农村）三行拉开：名字 32→26、英文 56→52（行距统一 6px，
        //        原来 4px/2px 太挤）；黄色说明行仍 y+72（与贴图标题版一致）。
        ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff'; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 8;
        ctx.font = '28px ' + brushFont;
        ctx.fillText(city.name, VIEW_W / 2, y + 26);
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(234,242,255,.72)'; ctx.font = '12px ' + UI_FONT;
        ctx.fillText(city.en, VIEW_W / 2, y + 52);
        ctx.restore();
        drawHead = true;
      } else if (ta && ta.ready && ta.image) {
        try {
          var iw = ta.image.naturalWidth || ta.image.width || 512;
          var ih = ta.image.naturalHeight || ta.image.height || 148;
          var hh = Math.min(TITLE_H, ih * 0.45);  // [v181] 52→58，城市标题再放大
          var hw = hh * iw / ih;
          if (hw > VIEW_W - 48) { hw = VIEW_W - 48; hh = hw * ih / iw; }
          ctx.drawImage(ta.image, (VIEW_W - hw) / 2, y + 4, hw, hh);   // [v181] y+8→y+4，底边仍在 y+62
          drawHead = true;
        } catch (eHead) { drawHead = false; }
      }
      if (!drawHead) {
        ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 8;
        ctx.font = '19px ' + titleCss;   // [v181] 无贴图兜底标题 17→19px
        ctx.fillText(city.name, GRID.gx, y + 24);
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(234,242,255,.72)'; ctx.font = '13px ' + UI_FONT;
        ctx.fillText(city.en, GRID.gx + measureTextW(ctx, city.name, '13px ' + UI_FONT) + 14, y + 40);
        ctx.restore();
      }
      if (city.note) {
        // [v180] 黄色说明行 13px→16px、透明度 .78→.92；位置从 y+88 上移到 y+72，
        //        夹在城市标题与卡片中间，和卡片留 24px 间距不再贴边。
        ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,215,106,.92)'; ctx.font = '16px ' + UI_FONT;
        ctx.fillText(city.note, VIEW_W / 2, y + GRID.cityHeadH - 24);
        ctx.restore();
      }
      y += GRID.cityHeadH;

      var foods = city.foods || [];
      var cols = 6;
      var rowsN = Math.ceil(foods.length / cols);
      for (var fi = 0; fi < foods.length; fi++) {
        var f = foods[fi];
        var col = fi % cols, row = Math.floor(fi / cols);
        var rowN = Math.min(cols, foods.length - row * cols);
        var rowW = rowN * cell + (rowN - 1) * GRID.gap;
        var rowX = Math.floor((VIEW_W - rowW) / 2);  // [v116] 每行按实际数量居中
        var ix = rowX + col * (cell + GRID.gap);
        var iy = y + row * (cell + GRID.labelH + GRID.gap);
        // [v304 云测优化] 屏外剔除：美食长卷共 ~140 张卡，一屏只看得见 4~6 行（24~36 张），
        //   此前每帧都把全部卡片走一遍（每张 save/clip/drawImage/fillText），屏外的只是被 clip 裁掉，
        //   绘制调用照样发生 → 中低端机 draw 时间被吃满、滚动掉帧。这里整张卡完全在可视窗口外就直接跳过，
        //   循环内无状态依赖（y 的累加在 fi 循环之后），跳过不影响几何与命中区。
        if (iy + cell + GRID.labelH < scrollY - 8 || iy > scrollY + VIEW_H + 8) continue;
        // [v173] 格子底板改白色卡片：[v297] 改离屏烘焙底图（含落影）drawImage 一次出，
        //        替换每帧 shadowBlur 现画（长卷 ~90 张/帧＝每帧 90 次模糊）。
        if (!drawBakedCardBase(ctx, ix, iy, cell, cell + GRID.labelH, 6)) {
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
          ctx.fillStyle = '#ffffff';
          roundRect(ctx, ix, iy, cell, cell + GRID.labelH, 6); ctx.fill();
          ctx.restore();
        }
        ctx.strokeStyle = 'rgba(42,38,34,.85)'; ctx.lineWidth = 1;
        roundRect(ctx, ix + 0.5, iy + 0.5, cell - 1, cell + GRID.labelH - 1, 6); ctx.stroke();
        // [v179] 图片区浅灰托底加深一档（#f4f2ee → #e8e6e1）：原来太接近白色，
        //        食物边缘衬不出来；现在白卡边 + 灰相纸内衬对比清楚，食物轮廓更立体。
        ctx.fillStyle = '#e8e6e1';
        roundRect(ctx, ix + 2, iy + 2, cell - 4, cell - 4, 4); ctx.fill();
        // 像素图：吃过→彩色原件，没吃→灰度
        var img = null;
        if (f.owned) img = (f.asset && f.asset.ready && f.asset.image) ? f.asset.image : null;
        else img = f.gray;
        // [v167] 未得灰度图已在 foodGrayFor 内按 box 裁好，二次套 box 会越界成竖线；已得原图仍需 box 裁。
        var drawBox = f.owned ? f.box : null;
        // [v177] 像素图离白卡边缘太近（原 inset 只有 2px，几乎贴边）：每边内缩到 8px，
        //        图片约缩到 79%，浅灰托底保留满铺当相框内衬，视觉上「白卡→浅灰衬→食物图」层次更松。
        //        drawFoodPixel 内部 contain 居中，所以目标区缩小即等比缩小，不会拉伸变形。
        var IMG_INSET = 8;
        if (!drawFoodPixel(img, drawBox, ix + IMG_INSET, iy + IMG_INSET, cell - IMG_INSET * 2, cell - IMG_INSET * 2)) {
          ctx.fillStyle = '#e8e8e8';
          ctx.fillRect(ix + 2, iy + 2, cell - 4, cell - 4);
        }
        // [v196] 浏览页格子不再盖章：已得=彩色原件 / 未得=灰度图，靠彩色黑白即可区分。
        //        放大卡片（drawFoodZoomCard）左下角仍保留「已品尝」/「未得」圆章。
        // [v179] 名称：白底上深色毛笔字，未得略淡。长名字不再硬截断（原来 >6 字直接
        //        slice(0,6)，「广式腊味煲仔饭」会丢字），改成先量宽自适应：14px 放不下
        //        降 12px；仍放不下就拆两行（3+3 / 4+3），整名完整落在 30px 名称条内，
        //        解决「老上海葱油饼」出框、「苏式绿豆汤」贴边。
        ctx.fillStyle = f.owned ? '#171717' : 'rgba(23,23,23,.55)';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var nm = String(f.label || '');
        var nameCx = ix + cell / 2;
        var nameCy = iy + cell + GRID.labelH / 2 + 1;
        var nameMaxW = cell - 8;
        ctx.font = '14px ' + brushFont;
        if (measureTextW(ctx, nm, '14px ' + brushFont) > nameMaxW) ctx.font = '12px ' + brushFont;
        if (measureTextW(ctx, nm, '12px ' + brushFont) > nameMaxW) {
          var cut = Math.ceil(nm.length / 2);
          var line1 = nm.slice(0, cut), line2 = nm.slice(cut);
          ctx.fillText(line1, nameCx, nameCy - 7);
          if (line2) ctx.fillText(line2, nameCx, nameCy + 7);
        } else {
          ctx.fillText(nm, nameCx, nameCy);
        }
      }
      y += rowsN * (cell + GRID.labelH + GRID.gap) + GRID.cityGap;
    }
    // [v146] 全部城市之后：下一个城市（白色毛笔字）+ 敬请期待（下方小字），随长卷滚到底可见。
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 10;
    ctx.font = '38px ' + brushFont;
    ctx.fillText('下一个城市', VIEW_W / 2, y + 34);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(234,242,255,.72)'; ctx.font = '15px ' + UI_FONT;
    ctx.fillText('敬请期待', VIEW_W / 2, y + 76);
    ctx.restore();
    ctx.restore(); // 滚动裁剪

    // [v285 用户] 城市/美食交界（隔断 + 「美食相册」标题块）随城市页实际高度走：
    //   CITY_PAGE_H 已收缩到城市网格底+20px（原整屏 960 的页尾黑地＝「间隔太多」）。
    //   [v290] cityPageH 已在美食网格循环前定义（网格起点同源），此处不再重复声明。
    // [v278] 交界跑马灯隔断：占内容 y=cityPageH..cityPageH+34，屏幕 y = cityPageH - scrollY，
    //   随长卷滚动、滑过屏幕顶即出框——它只是两个相册区块的分隔线（复用 drawJieqiClockBar 同款）。
    //   [v293 用户澄清] 隔断本身没问题，保留；用户指的是另一层横版底图遮住图面（另查）。
    try {
      ctx.save();
      ctx.translate(0, cityPageH - scrollY);
      drawJieqiClockBar(0);
      ctx.restore();
    } catch (eSepCLK) {}
    // [v278] 「美食相册」标题 + 小字「点亮你的城市美食」：同样随长卷滚动；整体下移后
    //   与隔断留出适中间距（隔断底 34 → 标题中 80），标题与小字之间也隔开一档（80→120）。
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd76a'; ctx.font = '38px ' + brushFont;   // 板块标题毛笔字黄色（food_brush 全覆盖）
    ctx.fillText('美食相册', VIEW_W / 2, cityPageH + 80 - scrollY);
    // [v294] 标题两侧同款月桂枝叶纹（与节气页统一）。
    try {
      var foodTitleW = measureTextW(ctx, '美食相册', '38px ' + brushFont);
      drawTitleFlourish(VIEW_W / 2 - foodTitleW / 2 - 12, cityPageH + 80 - scrollY, -1);
      drawTitleFlourish(VIEW_W / 2 + foodTitleW / 2 + 12, cityPageH + 80 - scrollY, 1);
    } catch (eFoodFl) {}
    ctx.fillStyle = 'rgba(255,215,106,.8)'; ctx.font = '13px ' + UI_FONT;
    ctx.fillText('点亮你的城市美食', VIEW_W / 2, cityPageH + 120 - scrollY);
    ctx.restore();

    // [v278] 「城市相册」标题 + 小字「点亮你的城市」：与美食页标题块同构（分隔线底 34 → 标题 80 →
    //   小字 120 → 网格 150），移出滚动裁剪区随长卷滚动，滚动时不再被固定头部带切片。
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd76a'; ctx.font = '38px ' + brushFont;   // 板块标题毛笔字黄色（food_brush 全覆盖）
    ctx.fillText('城市相册', VIEW_W / 2, 80 - scrollY);
    // [v294] 标题两侧同款月桂枝叶纹（与节气页统一）。
    try {
      var cityTitleW = measureTextW(ctx, '城市相册', '38px ' + brushFont);
      drawTitleFlourish(VIEW_W / 2 - cityTitleW / 2 - 12, 80 - scrollY, -1);
      drawTitleFlourish(VIEW_W / 2 + cityTitleW / 2 + 12, 80 - scrollY, 1);
    } catch (eCityFl) {}
    ctx.fillStyle = 'rgba(255,215,106,.8)'; ctx.font = '13px ' + UI_FONT;
    ctx.fillText('点亮你的城市', VIEW_W / 2, 120 - scrollY);
    ctx.restore();

    // [v289 用户] 底部「向下滑到底再上滑 · 回到节气图鉴」提示整行删除（用户：拿走、去除）。

    // 放大的食物卡片：随机角度、左下白区名称、右下两行介绍。
    if (FA.sel >= 0 && FA.selInfo) drawFoodZoomCard(FA);
    // [v257] 放大的城市拍立得大相片（固定屏幕坐标，不受滚动裁剪）。
    if (J.cityAlbum && J.cityAlbum.sel >= 0 && J.cityAlbum.selInfo) drawCityZoomCard(J.cityAlbum, titleCss);
    // [v124] ✕ 由长卷 wrapper 统一绘制，相册页不再单独画。
  }

  function drawFoodZoomCard(FA) {
    var info = FA.selInfo;
    var tilt = Number(FA.tilt) || 0;
    var img = info.owned ? ((info.asset && info.asset.ready && info.asset.image) ? info.asset.image : null) : info.gray;
    var fw = Math.round(VIEW_W * 0.62);   // 335
    var imgH = 336;   // [v123] 上半段占卡片 3/5（336 / 560）
    var capH = 190;   // [v135] 下半段白色说明区高度减少一行（224→190）
    var totalH = imgH + capH;
    var fx = Math.round((VIEW_W - fw) / 2);
    var fy = Math.round((VIEW_H - totalH) / 2) + 40;
    var brushCss = (FA.foodFont) ? ('"' + FA.foodFont + '"') : ((cfg.jieqi && cfg.jieqi.titleFont) ? ('"' + cfg.jieqi.titleFont + '"') : UI_FONT);
    var px = fx + Math.round((fw - imgH) / 2), py = fy;   // 上半段方形区
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    // [v278] 放大动画（与城市大相片同款）：从食物卡片原位飞到画面中央，角度随机；滚出可视范围/点按缩回原位。
    var _anim = FA.zoomAnim, _k = zoomAnimK(_anim, Date.now());
    if (_k < 1) {
      var _r = _anim.rect;
      var _tcx = VIEW_W / 2, _tcy = fy + totalH / 2;
      var _cx = _r.x + _r.w / 2 + (_tcx - (_r.x + _r.w / 2)) * _k;
      var _cy = _r.y + _r.h / 2 + (_tcy - (_r.y + _r.h / 2)) * _k;
      var _s0 = Math.max(0.04, Math.min(1, (_r.w + 20) / (fw + 24)));
      var _s = _s0 + (0.8 - _s0) * _k;
      ctx.translate(_cx, _cy);
      ctx.rotate(tilt * _k);
      ctx.scale(_s, _s);
      ctx.translate(-_tcx, -_tcy);
    } else {
      ctx.translate(VIEW_W / 2, fy + totalH / 2);
      ctx.rotate(tilt);
      ctx.scale(0.8, 0.8);   // [v132] 整卡缩放 0.8：卡片偏大、四周留白过多
      ctx.translate(-VIEW_W / 2, -(fy + totalH / 2));
    }
    // [v123] 卡片外框：平滑圆角 + 柔和墨线 + 内细金线，不用锯齿刻痕
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, fx - 12, fy - 12, fw + 24, totalH + 24, 18); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#2a2622'; ctx.lineWidth = 2.6;
    roundRect(ctx, fx - 12, fy - 12, fw + 24, totalH + 24, 18); ctx.stroke();
    ctx.strokeStyle = 'rgba(176,132,42,.62)'; ctx.lineWidth = 1.2;
    roundRect(ctx, fx - 5, fy - 5, fw + 10, totalH + 10, 12); ctx.stroke();
    // 上半段：浅灰托底；像素图 216×216 放在 3/5 区域正中，四周留白 60px
    ctx.fillStyle = '#f4f2ee';
    roundRect(ctx, px + 2, py + 2, imgH - 4, imgH - 4, 10); ctx.fill();
    var pw = 216, ph = 216;
    var pxx = px + Math.round((imgH - pw) / 2), pyy = py + Math.round((imgH - ph) / 2) + 12;   // [v132] 下移 12px 减少图区下方留白
    // [v167] 未得灰度图已按 box 裁好，不再二次套 box；已得原图仍需 box。
    if (!drawFoodPixel(img, info.owned ? info.box : null, pxx, pyy, pw, ph)) {
      ctx.fillStyle = '#e8e8e8'; ctx.fillRect(pxx, pyy, pw, ph);
    }
    // 分隔细线（留边，不贴齐）
    var infoY = fy + imgH;
    ctx.strokeStyle = 'rgba(38,38,38,.16)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(fx + 26, infoY + 16); ctx.lineTo(fx + fw - 26, infoY + 16); ctx.stroke();
    ctx.textBaseline = 'top';
    // [v129] 下半段左上：食物名称（毛笔字，距边 30）；说明不再与标题同高
    ctx.fillStyle = '#171717'; ctx.textAlign = 'left';
    ctx.font = '36px ' + brushCss;   // [v135] 食物名称放大
    ctx.fillText(String(info.label || ''), fx + 20, infoY + 22);   // [v135] 名称放大后靠左
    // [v129] 下半段右下：三行介绍整体下移，避开标题同一高度
    ctx.fillStyle = 'rgba(23,23,23,.82)';
    ctx.font = '21px ' + brushCss;
    var lines = info.desc || ['', ''];
    var l1 = String(lines[0] || ''), l2 = String(lines[1] || ''), l3 = String(lines[2] || '');
    // [v176] 长行自适应字号：13 字一行（黄金番薯第二行）固定 21px 会顶到卡片金线、
    // 并压到左下印章，视觉上像被裁切。按最长行字数压字号，三行统一，完整落在印章右侧可用宽内。
    var descMaxLen = Math.max(l1.length, l2.length, l3.length, 1);
    var descAvail = fw - 111;   // 右边距10 + 印章 fx+50 半径43 + 8px 间隙
    var descFont = Math.min(21, Math.floor(descAvail / descMaxLen));
    if (descFont < 14) descFont = 14;
    ctx.font = descFont + 'px ' + brushCss;
    ctx.textAlign = 'right';
    ctx.fillText(l1, fx + fw - 10, infoY + 84);
    ctx.fillText(l2, fx + fw - 10, infoY + 112);
    if (l3) ctx.fillText(l3, fx + fw - 10, infoY + 140);
    // 下半段左下：手刻印章图片，距边 28
    // [v137] 印章放大1.2倍(36→43)，左移fx+50下移infoY+136，避免与长说明相撞
    // [v191] 再放大到 r50 并右移到 fx+58：三字圆章在放大卡上更醒目，左缘 fx+58-53=fx+5 仍在卡片内。
    drawFoodSeal(fx + 58, infoY + 136, 50, !!info.owned, info.kind, brushCss, info.owned ? FA.sealOwned : FA.sealNone);
    ctx.restore();
  }
  function drawJieqiOverlayBase() {
    var J = cfg.jieqi;
    if (!J || !J.opened) return;
    var today = J.today || { term: 1, name: '立春', days: 0, nextName: '雨水' };
    var assets = J.assets || [];
    var phase = J.phase;
    var phaseT = J.phaseT;
    var mode = J.mode || 'show';
    var zoom = Number(J.zoom);
    if (!(zoom > 0)) zoom = 0;
    var selected = Math.max(0, Math.min(23, Number(J.selected) || 0));
    var photoK = Number(J.photoK) || 0;
    var G = J.grid || { cols: 3, rows: 8, gx: 26, gy: 150, gap: 6, gw: VIEW_W - 52, gh: VIEW_H - 210, noteY: VIEW_H - 30, cw: (VIEW_W - 64) / 3, ch: (VIEW_H - 252) / 8 };  // [v278] 兜底与 core JIEQI_GRID.gy 同步（126→150）

    // 新过渡 v5：enter 阶段首页仍可见，只画飞行的跑马灯，提前返回。
    if (phase === 'enter') {
      drawJieqiRibbonFlight(J, phase);
      return;
    }
    // [v118] 节气页与相册页合成同一条竖版长卷，由外层 wrapper 按 pageT 平移，不再覆盖 return。

    ctx.save();
    // 收尾缩回图鉴：仅 closeOut 阶段做统一缩放平移（打开时已不再放大）。
    if (phase === 'closeOut') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, zoom / 0.25);
      ctx.fillStyle = 'rgba(255,215,106,.24)';
      ctx.beginPath(); ctx.arc(368, 895, 30 + (1 - Math.min(1, zoom / 0.25)) * 34, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      if (zoom < 1) {
        var s = 0.055 + 0.945 * zoom;
        ctx.translate(368, 895);
        ctx.scale(s, s);
        ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
      }
    }
    // reveal 黑底（v5，2026-12-07 用户定案）：整段「布帘落幕」动效已删除——不再有下摆曲线、折影、边缘描边，
    // 也不再按翻牌进度下落。改为**纯黑（#000000）淡入**：0.45s 内 alpha 0→1，之后整屏纯黑，
    // 节气格照原位翻出；view / viewPhoto 等后续阶段沿用同一块纯黑底（不是原来的深蓝夜色渐变）。
    var revealAlpha = 1;
    if (phase === 'reveal') {
      revealAlpha = jieqiEaseOut(Math.max(0, Math.min(1, (Number(phaseT) || 0) / 0.45)));
    }
    ctx.save();
    ctx.globalAlpha = revealAlpha;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // [v298 用户] 节气页背景贴上与城市/美食长卷同款的无缝底纹（food_pattern 480×1394 平铺）：
    //   相位与长卷一致（y 从 0 起步），随 reveal 一起淡入；资产未就绪时保持纯黑兜底不报错。
    //   [v302 用户] 底纹要在节气页**翻牌一开始**就在：此前 patternAsset 藏在美食长卷快照里，
    //   节气页阶段 foodAlbum=null 取不到 → 图片播完底纹才冒出来。core 已把资产提升到 J.albumPattern
    //   并在图鉴打开瞬间预热（主包 res_ui 本地文件，即时 ready），此处优先取顶层、旧路径兜底。
    try {
      var jPat = J.albumPattern || (J.foodAlbum && J.foodAlbum.patternAsset) || null;
      if (jPat && jPat.ready && jPat.image) {
        var PWj = 480, PHj = 1394;   // 与 res_ui/ui/food_pattern.png 实际像素一致（同 drawFoodAlbum 平铺参数）
        for (var pyj = 0; pyj < VIEW_H; pyj += PHj) {
          for (var pxj = 0; pxj < VIEW_W; pxj += PWj) {
            ctx.drawImage(jPat.image, pxj, pyj, PWj, PHj);
          }
        }
      }
      } catch (ePatJ) {}
      // [v301 云测#3 启动瘦身] res_jieqi 改为首次点开图鉴才下载：包未就绪期间在黑底上给
      //   一个轻量加载提示，避免首次打开图鉴的下载等待看起来像卡死。
      if (!J.pkgReady && phase !== 'closeOut') {
        ctx.globalAlpha = revealAlpha * 0.72;
        ctx.fillStyle = 'rgba(255,215,106,.9)';
        ctx.font = '15px ' + UI_FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('图鉴资源加载中…', VIEW_W / 2, VIEW_H * 0.42);
        ctx.globalAlpha = revealAlpha;
      }
      ctx.restore();

      // 顶部跑马灯时钟：与飞入阶段共用 drawJieqiClockBar（dx=0 落定满画面），落地零跳变。
      drawJieqiClockBar(0);

    // 顶部标题 + 退出提示：reveal 阶段随黑背景铺下淡入，避免浮在还没变黑的首页上。
    var titleAlpha = 1;
    if (phase === 'reveal') titleAlpha = Math.max(0, Math.min(1, (phaseT / ((Number(J.revealT) || 1.9) * 0.55))));
    ctx.save();
    ctx.globalAlpha = titleAlpha;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // [2026-12-08 用户] 标题换「阿里妈妈东方大楷」（core 用 wx.loadFont 加载子集，family 从 J.titleFont 下发）：
    //   32px、**不加 bold**——大楷本身笔画厚，再让 canvas 合成粗体会糊成一团；
    //   字宽 32*5=160（旧黑体 30px bold 是 150），视觉分量相当，略有余量。
    //   [v110] family 名带空格（"Alimama DongFangDaKai"）**必须加引号**：v109 直接拼
    //   `32px Alimama DongFangDaKai` 在真机渲染层解析失败 → 静默回落黑体，用户看到的还是黑体。
    //   字体没加载成功时 titleCss 退回 UI_FONT（整套字体栈不能加引号），标题不会丢。
    var titleFont = (J.titleFont && String(J.titleFont).length) ? String(J.titleFont) : '';
    var titleCss = titleFont ? ('"' + titleFont + '"') : UI_FONT;
    ctx.fillStyle = '#ffd76a'; ctx.font = '32px ' + titleCss;
    // 一次性自检：量同一句话在「自定义字体 / UI_FONT」下的宽度，差值为 0 说明没真正套上（写进诊断对象）。
    if (titleFont && !jieqiTitleFontProbeDone) {
      jieqiTitleFontProbeDone = true;
      try {
        var wCustom = ctx.measureText('二十四节气').width;
        ctx.font = '32px ' + UI_FONT;
        var wUi = ctx.measureText('二十四节气').width;
        ctx.font = '32px ' + titleCss;
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__jieqiTitleFontProbe = { family: titleFont, customW: Math.round(wCustom * 100) / 100, uiW: Math.round(wUi * 100) / 100, applied: Math.abs(wCustom - wUi) > 0.5 };
        }
      } catch (eTitleProbe) {}
    }
    // [v278] 用户定案重新排版：大标题「图鉴」+ 副标题「二十四节气」，毛笔字黄色（jieqi_title 子集含全部用字）；
    //        二十四节气下方那排操作提示小字（点卡片放大/长按存相册…）整体删除，标题区只留两层标题。
    // [v278] 「图鉴」与跑马灯之间拉开一个身位（用户：离跑马灯太近）：标题块整体下移，58→70 / 102→114。
    // [v279] 副标题 26→30px（用户：稍微大一些），左右加对称花纹。
    // [v294] 纹样整体换成自然系「月桂枝叶纹」（用户：菱形+卷草不好看，要桂冠/树枝这类）；
    //        绘制逻辑提升为公用 drawTitleBranchFlourish（三页标题统一），此处仅保留同名薄壳调用。
    ctx.font = '36px ' + titleCss;
    ctx.fillText('图鉴', VIEW_W / 2, 70);
    ctx.font = '30px ' + titleCss;
    ctx.fillText('二十四节气', VIEW_W / 2, 114);
    var subW = 150;
    try { subW = measureTextW(ctx, '二十四节气', '30px ' + titleCss); } catch (eSubW) {}
    function drawTcFlourish(cx, cy, dir) { drawTitleFlourish(cx, cy, dir); }
    drawTcFlourish(VIEW_W / 2 - subW / 2 - 12, 114, -1);
    drawTcFlourish(VIEW_W / 2 + subW / 2 + 12, 114, 1);
    ctx.restore();

    // 3 列 × 8 行网格（几何由 core 下发，观赏模式点击热区完全一致）。
    var cols = G.cols, rows = G.rows;
    var gx = G.gx, gy = G.gy;
    var gw = G.gw, gh = G.gh;
    var gap = G.gap;
    var cw = G.cw, ch = G.ch;
    // [2026-12-08] 彩色解锁：已解锁的节气号集合。没解锁的格子画**灰度图**、右上角挂小锁；
    //   灰度 canvas 由 core 的 grayFor 提供（按格号缓存，同步返回）。
    var ownedMap = (J.ownedMap && typeof J.ownedMap === 'object') ? J.ownedMap : null;
    if (!ownedMap) {
      var ownedList = (J.owned && J.owned.length) ? J.owned : [];
      ownedMap = {};
      for (var oi = 0; oi < ownedList.length; oi++) ownedMap[Math.round(Number(ownedList[oi]) || 0)] = 1;
    }
    var grayCellW = Math.max(160, Math.round(cw * 1.2));
    function jieqiImgFor(i, maxW) {
      var a = assets[i];
      if (!a || !a.ready || !a.image) return null;
      if (ownedMap[i + 1]) return a.image;
      if (typeof J.grayFor === 'function') {
        try { var g = J.grayFor(i, maxW); if (g) return g; } catch (eGrayForCell) {}
      }
      return a.image;
    }

    var gridAlpha = 1, focusScale = 0;
    if (phase === 'gridIn') gridAlpha = Math.min(1, phaseT / (J.gridT || 1.5));
    if (phase === 'focus') focusScale = Math.min(1, phaseT / (J.focusT || 0.9));
    else if (phase === 'hold') focusScale = 1; // hold 保持满幅，不再从 0 重放第二次弹窗

    function cellRect(i) {
      var r = Math.floor(i / cols), c = i % cols;
      return { x: gx + c * (cw + gap), y: gy + r * (ch + gap), w: cw, h: ch };
    }
    // 单格绘制（i: 0..23，对应节气 i+1）。今日格在 focus/hold 阶段不再放大本体，
    // 由下面的满屏相框承接；网格本身淡出。
    function drawCell(i) {
      var R = cellRect(i);
      var termNo = i + 1;
      var isToday = termNo === today.term;
      // 扫光：左上→右下依次亮起。用「连续位置」而不是整数 sweepIndex：
      // 整数窗口 `idx-i<=4` 会在尾段让最后四格同时点亮、并在下一阶段切换时被硬切 → 看起来就是「闪一下」
      // （用户 2026-12-07 报的正是这个）。改成 sweepPos 连续推进 + 4 格尾部线性衰减，
      // 尾光会自己走完全部 24 格退出，任何一帧都不会同时点亮四张卡。
      ctx.save();
      ctx.globalAlpha = gridAlpha;
      // 翻入动画：gridIn 阶段按 i 错峰从上方落下。
      if (phase === 'gridIn') {
        var delay = i * (J.gridT || 1.5) / 24 * 0.55;
        var local = Math.max(0, Math.min(1, (phaseT - delay) / 0.45));
        ctx.globalAlpha = local * gridAlpha;
        ctx.translate(0, -(1 - local) * 26);
      }
      // reveal 阶段：完全照网页版（jieqi.html .flip）的翻页方式——以格子上边缘为轴 rotateX(-92deg) → 0，
      // 像挂历纸往下翻开；transform-origin: 50% 0 对应这里的轴 = R.y（顶边），不是中线。
      // 单张时长 J.flipT（默认 0.55s），起翻时刻按 i 在 revealT 内均分（左上→右下错峰）。
      var flipShade = 0, flipPRaw = -1;
      if (phase === 'reveal') {
        var revealT2 = Number(J.revealT) || 3.2;
        var flipT2 = Number(J.flipT) || 0.55;
        var t0 = i * (revealT2 / 24);
        var pRaw = (Number(phaseT) || 0) - t0;
        if (pRaw <= 0) { ctx.restore(); return; }
        flipPRaw = pRaw;
        var fp = pRaw >= flipT2 ? 1 : pRaw / flipT2;
        var fe = jieqiEaseOut(fp);                                  // ≈ cubic-bezier(.3,.75,.3,1)
        var theta = -1.6057 + 1.6057 * fe;                          // -92° → 0°
        var csT = Math.cos(theta), snT = Math.abs(Math.sin(theta));
        var syT = csT < 0.02 ? 0.02 : csT;                          // 立起来的一瞬压成 0.02，不会倒着画
        var sxT = 1 + 0.05 * snT;                                   // 透视：近边朝观者，略微放大
        ctx.globalAlpha = Math.min(1, fp / 0.55) * gridAlpha;       // 网页版 opacity 到 55% 才满
        ctx.translate(R.x + R.w / 2, R.y);                          // 轴在顶边中点
        ctx.scale(sxT, syT);
        ctx.translate(-(R.x + R.w / 2), -R.y);
        flipShade = 0.34 * snT;                                     // 立起来时受光少 → 轻微压暗，翻平复原
      }
      roundRect(ctx, R.x, R.y, R.w, R.h, 8);
      ctx.fillStyle = '#0e1626'; ctx.fill();
      var asset = assets[i];
      if (asset && asset.ready && asset.image) {
        var cellImg = jieqiImgFor(i, grayCellW);
        try { ctx.drawImage(cellImg || asset.image, R.x, R.y, R.w, R.h); } catch (eDrawJieqiCell) {}
      }
      // 翻页立体感：越接近立起来（sinθ 越大）受光越少 → 压一层暗，翻平后完全复原（网页版靠 3D 透视+投影）。
      if (flipShade > 0.004) {
        ctx.fillStyle = 'rgba(2,4,10,' + flipShade.toFixed(3) + ')';
        ctx.fillRect(R.x, R.y, R.w, R.h);
      }
      // 图片叠加暗角，保证序号/名称可读。
      var grad = ctx.createLinearGradient(0, R.y + R.h - 44, 0, R.y + R.h);
      grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,.86)');
      ctx.fillStyle = grad; ctx.fillRect(R.x, R.y + R.h - 44, R.w, 44);
      // 序号。
      ctx.fillStyle = 'rgba(0,0,0,.58)';
      roundRect(ctx, R.x + 5, R.y + 5, 30, 23, 5); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 14px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(String(termNo), R.x + 12, R.y + 17);
      // 名称。[v187 2026-12-10 用户] 卡片名改毛笔字贴图：真机 18px wx.loadFont 会静默回退宋体
      //   （用户截图：标题毛笔、24 张卡片宋体）。贴图是白字透明底 6×4 sheet，不依赖字体加载时序。
      //   贴图没就绪时退回 titleCss 打字，标题也不会丢。
      var ns = J.cardNamesSheet;
      if (ns && ns.ready && ns.image) {
        var nx = (i % 6) * 120, ny = Math.floor(i / 6) * 60;
        ctx.drawImage(ns.image, nx, ny, 120, 60, R.x + R.w / 2 - 33, R.y + R.h - 31, 66, 33);
      } else {
        ctx.fillStyle = '#fff'; ctx.font = '18px ' + titleCss; ctx.textAlign = 'center';
        ctx.fillText(String(JIEQI_NAME(i)), R.x + R.w / 2, R.y + R.h - 14);
      }
      // [2026-12-08] 黑白卡（还没解锁）：右上角小金锁，一眼看出「这张点开是解锁而不是放大」。
      if (!ownedMap[termNo]) {
        var lkx = R.x + R.w - 27, lky = R.y + 5;
        ctx.fillStyle = 'rgba(0,0,0,.66)';
        roundRect(ctx, lkx, lky, 22, 20, 5); ctx.fill();
        ctx.strokeStyle = 'rgba(255,215,106,.55)'; ctx.lineWidth = 1;
        roundRect(ctx, lkx, lky, 22, 20, 5); ctx.stroke();
        ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 11px ' + UI_FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('锁', lkx + 11, lky + 10.5);
        ctx.textBaseline = 'middle';
      }
      // 今日格：金色呼吸外框（扫光结束后常亮）。
      if (isToday && (phase === 'focus' || phase === 'hold')) { // 扫光阶段不提前点亮今日格
        ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3;
        ctx.shadowColor = '#ffd76a'; ctx.shadowBlur = 16;
        roundRect(ctx, R.x - 2, R.y - 2, R.w + 4, R.h + 4, 10); ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // 翻出亮灯：卡片「落平」那一刻灯到最亮，再渐隐（起翻时先亮起、开口过程中变亮）。
      // 灯按 i 错峰 → 整片灯从左上往右下依次亮起、又依次熄灭，右下角那一盏最后灭；
      // core 的 reveal 收尾时刻就是按这个灯灭时刻算的（用户 2026-12-07 定案）。
      var glowK = 0;
      if (phase === 'reveal' && flipPRaw > 0) {
        var gExpT = Number(J.flipT) || 0.55;
        var gFadeT = Number(J.glowT) || 0.42;
        if (flipPRaw <= gExpT) glowK = flipPRaw / (gExpT * 0.72);           // 起翻 → 落平：0→1（略早点亮）
        else glowK = 1 - Math.min(1, (flipPRaw - gExpT) / gFadeT);          // 落平后渐隐 → 0
        if (glowK > 1) glowK = 1;
        if (glowK < 0.002) glowK = 0;
      }
      // [2026-12-07 用户] 只留「边缘亮」：删掉整块米黄填充（fill），否则翻牌时相邻几格同时亮起会连成
      //   一整块发光的白板（用户：「一开始出来的那个亮光它会变成一整块，不好看取消」）。
      //   现在只描边 + 外发光，灯像沿着卡片边缘依次亮过去。
      if (glowK > 0) {
        ctx.strokeStyle = 'rgba(255,215,106,' + (0.95 * glowK).toFixed(3) + ')';
        ctx.lineWidth = 4;
        ctx.shadowColor = '#ffe9a8'; ctx.shadowBlur = 22 * glowK + 6;
        roundRect(ctx, R.x - 2, R.y - 2, R.w + 4, R.h + 4, 10); ctx.stroke();
        ctx.shadowBlur = 0;
      }
      // 扫光格：白色闪光边框（只描边，不盖画面）。sweepA=1 是正被扫到的那张，向后 4 格线性衰减到 0；
      // 尾光（sweepTotal 里预留的 0.45s）让 sweepPos 继续往前走，最后一格也能自然淡掉。
      var sweepA = 0;
      if (phase === 'sweep') {
        var sweepPos = (Number(phaseT) || 0) / (Number(J.sweepStep) || 0.11);
        var sweepDist = sweepPos - i;
        if (sweepDist >= 0 && sweepDist < 4) sweepA = 1 - sweepDist / 4;
      }
      if (sweepA > 0.01) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * sweepA).toFixed(3) + ')';
        ctx.lineWidth = 5;
        ctx.shadowColor = '#ffe9a8'; ctx.shadowBlur = 20 * sweepA;
        roundRect(ctx, R.x - 2, R.y - 2, R.w + 4, R.h + 4, 10); ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.restore();
    }
    for (var i = 0; i < 24; i++) drawCell(i);

    // [2026-12-08 用户] 图鉴最下面一排反白说明：「节气期间登入可解锁节气相册」。
    //   讲清「彩色＝在本节气日期窗口内登入过」的规则，免得玩家把黑白卡当成图鉴坏了。
    //   位置取 core 下发的 G.noteY（=VIEW_H-30，网格下方预留 60px 的正中），
    //   reveal 阶段随黑底一起淡入，其余阶段常亮；满屏相框底边只到 0.7 屏高附近，压不到这行字。
    //   [v298] 底部新增交界跑马灯（占 VIEW_H-34..VIEW_H），脚注上移到 VIEW_H-47 避让——
    //   无论 core 下发什么 noteY 都不压到跑马灯上（网格底 900，字 907..919，跑马灯顶 926）。
    var noteY = Math.min(Number(G.noteY) || (VIEW_H - 30), VIEW_H - 47);
    var noteText = '节气期间登入可解锁节气相册';
    ctx.save();
    ctx.globalAlpha = (phase === 'reveal' ? titleAlpha : 1);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = '16px ' + UI_FONT;
    ctx.fillText(noteText, VIEW_W / 2, noteY);
    // 两侧一条极细白短线把这一行框成「脚注」而不是按钮（1px、22% 白，不抢卡片）。
    var noteW = ctx.measureText(noteText).width;
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(VIEW_W / 2 - noteW / 2 - 34, noteY + 0.5); ctx.lineTo(VIEW_W / 2 - noteW / 2 - 12, noteY + 0.5);
    ctx.moveTo(VIEW_W / 2 + noteW / 2 + 12, noteY + 0.5); ctx.lineTo(VIEW_W / 2 + noteW / 2 + 34, noteY + 0.5);
    ctx.stroke();
    ctx.restore();

    // [v298 用户] 「二十四节气｜城市相册」交界跑马灯：占节气页底部 VIEW_H-34..VIEW_H，随节气页
    //   整体平移（外层 wrapper 按 pageT 上移）。pageT 过渡中它与长卷顶部的时钟条（随 scrollY 滚动）
    //   首尾相接，正好在两页之间的缝上形成分隔带；pt=1 时随节气页完全出框，长卷顶时钟条接管屏顶。
    //   画法与顶部时钟条完全同款（drawJieqiClockBar 复用），与城市→美食交界隔断同一套视觉。
    try {
      ctx.save();
      ctx.translate(0, VIEW_H - 34);
      drawJieqiClockBar(0);
      ctx.restore();
    } catch (eBottomCLK) {}

    // 节气相片：跑马灯放今日；观赏模式放用户点中的那张。统一从所在格放大成白色拍立得。
    var showPhoto = (mode === 'show' && (phase === 'focus' || phase === 'hold'))
      || (mode === 'view' && ((phase === 'viewPhotoIn' || phase === 'viewPhoto' || phase === 'viewPhotoOut')
        || (phase === 'viewGrid' && J.photoAutoClosing && photoK > 0))); // [v156] 音乐播完下滑时，今日相片随长卷同步收回
    if (showPhoto) {
      var idx = mode === 'view' ? selected : Math.max(0, today.term - 1);
      var info = (mode === 'view' && J.photoInfo) ? J.photoInfo : today;
      var rawE = mode === 'view' ? photoK : focusScale;
      var R0 = cellRect(idx);
      // [v278] 收回阶段（viewPhotoOut / photoAutoClosing 随长卷收回）改用城市相册同款缓动 k²：
      //   立刻开始缩、越缩越慢、缩向所在格原位。旧式对递减 K 套 easeOutCubic 会
      //   「前 60% 停在原大、最后一瞬才缩完」（用户反馈不像城市相册那样往位置缩小）。
      //   放大阶段仍 easeOutCubic，k=1 处两条曲线连续、切换零跳变。
      var _photoClosing = (mode === 'view')
        && (phase === 'viewPhotoOut' || (phase === 'viewGrid' && J.photoAutoClosing && photoK > 0));
      var e = _photoClosing ? (rawE * rawE) : (rawE < 1 ? (1 - Math.pow(1 - rawE, 3)) : 1);
      // 相框整体缩到 0.85：随机 ±3° 倾斜时四角也远离屏幕边缘，不会被裁切。
      var photoScale = 0.85;
      var fw = Math.round((VIEW_W - 44) * photoScale), fh = Math.round(fw * 428 / 760);
      var fx = Math.round((VIEW_W - fw) / 2);
      var capH = Math.round(120 * photoScale), ox = Math.round(12 * photoScale), ot = ox;  // [v288 用户] 97 太挤：白边再加一行说明的高度（97+23=120），题字区透气
      var fy = (VIEW_H - fh - capH + ot) / 2;                        // 照片+白边整体居中
      var dx = R0.x + R0.w / 2, dy = R0.y + R0.h / 2;
      var cw2 = R0.w + (fw - R0.w) * e, chh = R0.h + (fh - R0.h) * e;
      var cx = dx + (fx + fw / 2 - dx) * e, cy = dy + (fy + fh / 2 - dy) * e;
      var px = cx - cw2 / 2, py = cy - chh / 2;
      ctx.save();
      // 不做淡入淡出（用户 2026-12-07 定案「从它的位置放大出来，不要用淡入淡出」）：
      // 相片第一帧就是满不透明、只占那一格大小，靠尺寸/位置插值把它撑到满屏——
      // 全程 alpha=1，"从格子长成相片"的路径才看得见；加透明度会变成幻灯淡入。
      ctx.globalAlpha = 1;
      // 白色相框（拍立得风）：上/左/右窄白边 + 底部宽白边写字 + 投影，像一张实体照片。
      var pad = Math.round(16 * photoScale);  // 白边内文字留白
      // 底部白边也跟着一起长：否则第一帧相框就比格子高出 capH，看起来像"突然出现一张大照片"。
      var capHe = Math.round(capH * e);
      // 每次打开随机轻微倾斜（±3° 内），整轮稳定不抖；围绕相框中心旋转。
      // [v278] 倾斜随 e 回正（tilt*e，城市相册同款）：缩回原格时角度归零，不再歪着落位。
      var tilt = Number(J.tilt) || 0;
      if (tilt) {
        var pcx = px + cw2 / 2, pcy = py + (chh + capHe - ot) / 2;
        ctx.translate(pcx, pcy); ctx.rotate(tilt * e); ctx.translate(-pcx, -pcy);
      }
      ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, px - ox, py - ot, cw2 + ox * 2, chh + ot + capHe, 8); ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = 'rgba(0,0,0,.16)'; ctx.lineWidth = 1;
      roundRect(ctx, px - ox, py - ot, cw2 + ox * 2, chh + ot + capHe, 8); ctx.stroke();
      // 相片画面（裁切到照片内框）。
      ctx.save();
      ctx.beginPath(); ctx.rect(px, py, cw2, chh); ctx.clip();
      ctx.fillStyle = '#d8dde8'; ctx.fillRect(px, py, cw2, chh);
      var fa = assets[idx];
      if (fa && fa.ready && fa.image) {
        // 黑白卡放大时同样是灰度（432 宽足够铺满 421px 的相框，且不会每帧重建）。
        var photoImg = fa.image;
        if (!ownedMap[idx + 1] && typeof J.grayFor === 'function') {
          try { var gPhoto = J.grayFor(idx, 432); if (gPhoto) photoImg = gPhoto; } catch (eGrayPhoto) {}
        }
        try { ctx.drawImage(photoImg, px, py, cw2, chh); } catch (eDrawJieqiFull) {}
      } else {
        ctx.fillStyle = '#8894ad'; ctx.font = 'bold 20px ' + UI_FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('节气图加载中…', px + cw2 / 2, py + chh / 2);
      }
      ctx.restore();
      // [v257] 节气相片两句介绍（传说/民俗/物候）。
      // [v278 用户] 说明文字**不放照片上**：移入底部白色边区、靠右；字体**楷体**约17px。
      // [v278 用户三调] ①右缘再靠右：距照片右边 16→约7px；②顶部不再贴照片下缘——
      //   整块下移、与左侧节气名（小雪贴图）**垂直居中对齐**（同一中线），两行向下堆叠；
      //   与底部一行「保存提示/倒计时」分层互不遮挡；不加底框、不加描边。
      if (e > 0.72) {
        var storyList = J.jieqiStories || [];
        var storyTerm = Math.max(1, Math.min(24, Number((info && info.term) || idx + 1) || 1));
        var story = storyList[storyTerm - 1];
        if (story && story.lines && story.lines.length) {
          var sA = Math.min(1, (e - 0.72) / 0.28);
          ctx.save(); ctx.globalAlpha = sA;
          var sFont = Math.round(20 * photoScale);
          var kaiCss = '"Kaiti SC","STKaiti","KaiTi","KaiTi_GB2312",serif';
          ctx.font = sFont + 'px ' + kaiCss;
          var l0 = String(story.lines[0] || ''), l1 = String(story.lines[1] || '');
          var sRight = px + cw2 - Math.round(8 * photoScale);   // 靠右：距照片右缘约 7px
          var sCenter = py + chh + pad + Math.round(44 * photoScale) / 2;  // 与节气名同一中线
          var sTop = sCenter - sFont - 3;                       // 两行块(2*sFont+6)按中线居中
          ctx.fillStyle = '#5f5040';
          ctx.textAlign = 'right'; ctx.textBaseline = 'top';
          ctx.fillText(l0, sRight, sTop);
          ctx.fillText(l1, sRight, sTop + sFont + 6);
          ctx.restore();
        }
      }
      if (e > 0.72) {
        var capA = Math.min(1, (e - 0.72) / 0.28);
        ctx.globalAlpha = capA;
        // 白边与照片之间一条细金线，题字区干净利落。
        ctx.strokeStyle = 'rgba(180,150,90,.35)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + pad, py + chh + 7); ctx.lineTo(px + cw2 - pad, py + chh + 7); ctx.stroke();
        // [v200 用户] 白边左下节气名回到毛笔字**贴图**：手机预览 wx.loadFont 在冷启动/小字号会静默回退，
        //   截图里「白露/寒露/秋分」掉成宋体。现直接复用网格卡已有的 24 字白字透明 sheet，在画布上染成
        //   原来同一个深棕色 #2a2218；字形与网格卡完全一致，不新增资源、不依赖字体加载。贴图异常才退回打字。
        var termNameY = py + chh + pad + Math.round(44 * photoScale) / 2;
        // [v290 用户] 保存提示与节气名左缘对齐：贴图函数内部按「格内墨迹左缘 33px」补偿
        //   （dx = glyphLeft - 33*scale），但生成脚本实际把字形**水平居中**排（2 字名墨迹左缘
        //   实测 24px，PIL 量过 4 个格子）→ 墨迹真实落在 glyphLeft - 9*scale，比保存提示
        //   （px+pad+2）偏左约 9px。调用侧补 9*scale，让「处暑」等墨迹精确落在 px+pad+2，
        //   与下方「长按保存到相册」同左缘（截图实测两行差 6px/294 宽 ≈ 11px 画布）。
        var nmGlyphH = Math.round(44 * photoScale);
        var brushDone = drawJieqiPhotoBrushName(ctx, J.cardNamesBrown || J.cardNamesSheet, (info && info.term) || idx + 1,
          px + pad + 2 + Math.round(9 * nmGlyphH / 36), termNameY, nmGlyphH);
        if (!brushDone) {
          var termCss = titleFont ? ('"' + titleFont + '"') : UI_FONT;
          ctx.fillStyle = '#2a2218';
          ctx.font = Math.round(44 * photoScale) + 'px ' + termCss;
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(info.name, px + pad + 2, termNameY);
        }
        // 白边右下：距离下一节气小字。[v282] 只在「当下节气」的相片上显示；
        //   [v288 用户] 保存提示对齐左下节气名 → 倒计时再对调回右下（两角各一行互不遮挡）。
        if ((info && info.term) === today.term) {
          var tip = '距离下一个节气「' + info.nextName + '」还有 ' + info.days + ' 天';
          ctx.fillStyle = '#6b5c46'; ctx.font = Math.round(15 * photoScale) + 'px ' + UI_FONT;
          ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
          ctx.fillText(tip, px + cw2 - pad, py + chh + capHe - 10);
        }
        // 白边左下：长按保存提示。[v288 用户] 与左下节气名贴图（px+pad+2）同左缘对齐；
        //   字号仍是与说明一致的 20×photoScale 黑体（v286 定案不变）。
        ctx.fillStyle = '#a08e6e';
        ctx.font = Math.round(20 * photoScale) + 'px ' + UI_FONT;
        ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText('长按保存到相册', px + pad + 2, py + chh + capHe - 10);
      }
      ctx.restore();
    }
    ctx.restore();

    // [v229] 解锁对话框已移出本函数：本函数整体在 drawJieqiOverlay 的 translate(0,-pt*VIEW_H) 内绘制，
    //   弹窗跟着节气页上移、而点击热区仍是固定屏幕坐标 → 滑到一半就「看得见、点不到」（用户 20:02 截图）。
    //   ⚠ 禁止再把它挪回这里，必须留在 drawJieqiOverlay 尾部（固定屏幕坐标）。

    // [v124] ✕ 由长卷 wrapper 统一绘制，此处不再单独画（也不清 hotspot）。
  }

  // [v118] 同一竖版长卷：顶部＝二十四节气，下面＝美食相册。pageT 0→1 连续过渡，
  //        上滑先让节气页整体上移、相册页从下方跟进；上滑到顶不退出，下滑回节气也不跳页。
  function drawJieqiOverlay() {
    var J = cfg.jieqi;
    if (!J || !J.opened) return;
    var FA = J.foodAlbum;
    var pt = (FA && FA.active) ? Math.max(0, Math.min(1, Number(FA.pageT) || 0)) : 0;
    if (FA && FA.active && pt >= 0.999) {   // [v124] 唯一 ✕
      drawFoodAlbum(J); drawJieqiCloseButton(J);
      // [v229] 弹窗永远最上层：相册页（长卷滑到底）也必须能点按钮
      if (J.unlock) drawJieqiUnlockDialog(J.unlock);
      return;
    }
    ctx.save();
    if (pt > 0) ctx.translate(0, -pt * VIEW_H);
    drawJieqiOverlayBase();
    ctx.restore();
    if (FA && FA.active && pt > 0.001) {
      ctx.save();
      ctx.translate(0, (1 - pt) * VIEW_H);
      drawFoodAlbum(J);
      ctx.restore();
    }
    // [v124] 唯一退出按钮：无论节气页、过渡中还是相册页，均在固定屏幕坐标只画一次，点击返回首页。
    drawJieqiCloseButton(J);
    // [v229] 解锁弹窗最后画一次，坐标固定屏幕中心，不受节气页上移量 pt 影响。
    //   规则：只要弹窗弹出来，长卷滚到任何位置（含滑到一半、滑到相册页）都必须能点到「否/是」。
    //   热区由 core 的 jieqiUnlockLayout() 算、与 U.card 是同一份常量坐标，两边永远一致。
    if (J.unlock) drawJieqiUnlockDialog(J.unlock);
  }

  // [2026-12-08] 节气解锁对话框（用户定案的两段确认）：
  //   step1「愿意花费 10 颗番薯解锁吗？」是/否 → 否则退回网格；
  //   step2 二次确认「解锁「大雪」将花费 10 颗番薯」确认/取消 → 按「确认」才真正扣云端番薯；
  //   step3 失败提示（番薯不足 / 网络）→ 知道了。
  //   几何全部取自 core 下发的 U.card，点击判定也用同一份，渲染与热区不会错位。
  function drawJieqiUnlockDialog(U) {
    if (!U || !U.card) return;
    var C = U.card;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
    roundRect(ctx, C.x, C.y, C.w, C.h, 26);
    ctx.fillStyle = 'rgba(9,17,28,.98)'; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,215,106,.78)'; ctx.lineWidth = 2;
    roundRect(ctx, C.x, C.y, C.w, C.h, 26); ctx.stroke();

    var cx = C.x + C.w / 2;
    // [v212] 广告看完整、云端 +1 到账后的动画进度（0~1，>0 且 <1 表示动画进行中）。
    var gainP = 0;
    if (Number(U.gainAt) > 0) {
      gainP = (Date.now() - Number(U.gainAt)) / 1500;
      if (gainP < 0 || gainP > 1) gainP = 0;
    }
    var gainFlash = gainP > 0 && gainP < 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 21px ' + UI_FONT;
    // [v207] 余额不足是「明确结论」不是「解锁未完成」：标题就直接说清，别让玩家以为卡住/失败。
    // [v213] 广告已看完但回包未达：标题说明「已看完 · 待到账」，绝不说失败、更不诱导重看。
    ctx.fillText(U.step === 3
      ? (U.code === 'ad_done' ? '到账成功'                      // [v218] 明确的到账完成态
        : (U.code === 'ad_pending' ? '马上就好'
          // [v222] 购买扣费结果未知时也是「正在确认」：标题不能说「稍后再试」，
          //   那会让玩家以为已经失败（其实云端多半已扣成功，泵正在确认）。
          : (U.code === 'unlocking' ? '正在为你确认'
            : (U.code === 'reconcile_pending' ? '马上就好'
              : (U.code === 'insufficient' ? '番薯不足' : (U.code === 'ad_later' ? '番薯正在路上' : '稍后再试'))))))
      // [v219] 点「确认」的同一帧就切成「正在解锁」，给玩家即时反馈（原来要等 5 秒以上才有变化）。
      : (U.step === 2 ? (U.code === 'unlocking' ? '正在解锁' : '再确认一次') : '解锁节气'), cx, C.y + 40);

    if (U.step === 3) {
      ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = 'bold 17px ' + UI_FONT;
      ctx.fillText(String(U.err || '稍等一下，再试试'), cx, C.y + 100);
      // [v216] 体验铁律：画面只显示自然文案，绝不把服务端 errMsg / 云调用 fail 原文透给玩家。
      var det = String(U.detail || '').replace(/\s+/g, ' ').trim();
      // [v215] ad_pending 的 detail 与下方说明行、err 行三处语义重复（真机截图连画三行），此处只在非待到账态显示。
      if (det && U.code !== 'ad_pending') {
        if (det.length > 26) det = det.slice(0, 26) + '…';
        ctx.fillStyle = 'rgba(255,196,120,.82)'; ctx.font = '12px ' + UI_FONT;
        ctx.fillText(det, cx, C.y + 126);
      }
      if (U.code === 'ad_pending') det = '';   // 说明行上移，避免留空行
      ctx.fillStyle = 'rgba(234,242,255,.55)'; ctx.font = '14px ' + UI_FONT;
      // [v216] 全部改为自然等待语；等待类状态由后台自动处理，不提示任何机制词/事务按钮。
      ctx.fillText(U.code === 'ad_done' ? '番薯已经放进你的口袋啦'   // [v218] 到账成功说明
        : U.code === 'ad_later' ? ''   // [v223] 标题已说「番薯正在路上」，不再重复第三行
        : U.code === 'ad_pending' ? '请稍候，不用重看广告'
        : U.code === 'reconcile_pending' ? '稍等一下，不用重复操作'
        : U.code === 'timeout' ? '马上就好，请稍候'
        : (U.code === 'insufficient'
            ? '番薯不够 · 看一次广告就能 +1 颗'
            : '稍等一下，再试试'),
        cx, C.y + (det ? 150 : 140));
      // [v212] step3 也显示余额（原来只在 step1/2 显示，广告 +1 后玩家看不到数字变化）。
      var bank3 = Math.max(0, Math.round(Number(U.bank) || 0));
      // [v221] 到账动画升级：余额数字从旧值**逐个跳**到新值（9→10），数字轻微弹一下，
      //   并在数字右侧飘出「+1」。用户口径：不要数字直接变，要看到「跳成 10」和右边出现的 +1。
      var gainAge3 = Number(U.gainAt) > 0 ? (Date.now() - Number(U.gainAt)) : -1;
      var gainActive3 = gainAge3 >= 0 && gainAge3 < 1600;
      var shown3 = bank3;
      if (gainActive3) {
        var p3 = Math.min(1, gainAge3 / 1100);
        var e3 = 1 - Math.pow(1 - p3, 3);            // easeOutCubic：先快后慢，像数字在跳
        var from3 = Math.max(0, Math.round(Number(U.gainFrom) || 0));
        shown3 = from3 + Math.round((bank3 - from3) * e3);
        if (shown3 > bank3) shown3 = bank3;
      }
      ctx.fillStyle = '#ffd76a';
      ctx.font = 'bold 15px ' + UI_FONT;
      var bankLabel3 = '您尚有 ' + shown3 + ' 颗番薯';
      // 到账瞬间数字放大一点点再回落（只在最初 260ms 内），让「跳成 10」有手感。
      var pop3 = gainActive3 ? (1 + 0.26 * Math.max(0, 1 - gainAge3 / 260)) : 1;
      if (pop3 > 1.001) {
        ctx.save();
        ctx.translate(cx, C.y + 170);
        ctx.scale(pop3, pop3);
        ctx.fillText(bankLabel3, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(bankLabel3, cx, C.y + 170);
      }
      // 金色「+1」出现在余额数字右侧，上飘并淡出。
      if (gainActive3) {
        var a3 = Math.max(0, 1 - gainAge3 / 1500);
        var tw3 = ctx.measureText(bankLabel3).width;
        var px3 = cx + tw3 / 2 + 12;
        ctx.save();
        ctx.globalAlpha = a3;
        ctx.fillStyle = '#ffd54a'; ctx.font = 'bold 20px ' + UI_FONT;
        ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 4;
        ctx.textAlign = 'left';
        var fy3 = C.y + 170 - 26 * Math.min(1, gainAge3 / 1200);
        ctx.strokeText('+1', px3, fy3); ctx.fillText('+1', px3, fy3);
        ctx.restore();
        ctx.textAlign = 'center';
      }
    } else {
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 36px ' + UI_FONT;
      ctx.fillText(String(U.name || ''), cx, C.y + 82);
      ctx.fillStyle = 'rgba(234,242,255,.92)'; ctx.font = 'bold 17px ' + UI_FONT;
      ctx.fillText(U.step === 2
        ? ('解锁「' + U.name + '」将花费 ' + U.cost + ' 颗番薯')
        : ('愿意花费 ' + U.cost + ' 颗番薯解锁吗？'), cx, C.y + 126);
      // [v175] 「是/否」「确认/取消」按钮正上方醒目显示云端账本余额：
      //   U.bank 来自 refreshGiftState().potatoBank —— 进游戏时已被云端 get 覆盖为权威值
      //   （core 4649 行），每笔收支也以云端为准，所以这里就是真实可用来解锁的番薯数。
      //   原来这行是暗色小字「当前番薯 X 颗 · 解锁后永久彩色」，用户反馈看不清、无法据此判断够不够。
      var bank = Math.max(0, Math.round(Number(U.bank) || 0));
      ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 16px ' + UI_FONT;
      // [v221] step2 同步升级：数字逐跳到新值 + 右侧出现 +1（广告后余额够了会回到此页）。
      var gainAge2 = Number(U.gainAt) > 0 ? (Date.now() - Number(U.gainAt)) : -1;
      var gainActive2 = gainAge2 >= 0 && gainAge2 < 1600;
      var shown2 = bank;
      if (gainActive2) {
        var p2 = Math.min(1, gainAge2 / 1100);
        var e2 = 1 - Math.pow(1 - p2, 3);
        var from2 = Math.max(0, Math.round(Number(U.gainFrom) || 0));
        shown2 = from2 + Math.round((bank - from2) * e2);
        if (shown2 > bank) shown2 = bank;
      }
      var bankLabel2 = '您尚有 ' + shown2 + ' 颗番薯';
      var pop2 = gainActive2 ? (1 + 0.26 * Math.max(0, 1 - gainAge2 / 260)) : 1;
      if (pop2 > 1.001) {
        ctx.save();
        ctx.translate(cx, C.y + 158);
        ctx.scale(pop2, pop2);
        ctx.fillText(bankLabel2, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(bankLabel2, cx, C.y + 158);
      }
      if (gainActive2) {
        var a2 = Math.max(0, 1 - gainAge2 / 1500);
        var tw2 = ctx.measureText(bankLabel2).width;
        ctx.save();
        ctx.globalAlpha = a2;
        ctx.fillStyle = '#ffd54a'; ctx.font = 'bold 20px ' + UI_FONT;
        ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 4;
        ctx.textAlign = 'left';
        var px2 = cx + tw2 / 2 + 12;
        var fy2 = C.y + 158 - 26 * Math.min(1, gainAge2 / 1200);
        ctx.strokeText('+1', px2, fy2); ctx.fillText('+1', px2, fy2);
        ctx.restore();
        ctx.textAlign = 'center';
      }
    }

    // [v215] 等待中的转点动画：凡是 busy（购买 / 广告到账 / 确认），按钮显示等待语 + 循环圆点。
    // [v222] 按用户明确要求：只要在云端数据途中，按钮必须是「处理中…」的动画按钮（循环点数），
    //   而不是只留一个「关闭」——玩家要能一眼看出「还在处理，不是卡死」。
    var busyDots = (function () {
      var n = Math.floor(Date.now() / 300) % 4;    // 0/1/2/3 → 循环点数
      return n === 0 ? '·' : (n === 1 ? '··' : (n === 2 ? '···' : ''));
    })();
    var drawBtn = function (r, label, primary, busy) {
      if (!r) return;
      roundRect(ctx, r.x, r.y, r.w, r.h, r.h / 2);
      if (primary) {
        ctx.fillStyle = busy ? 'rgba(255,215,106,.52)' : '#ffd76a';
        ctx.fill();
        ctx.fillStyle = '#20180a';
      } else {
        ctx.fillStyle = 'rgba(255,255,255,.10)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1.5;
        roundRect(ctx, r.x, r.y, r.w, r.h, r.h / 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.88)';
      }
      ctx.font = 'bold 20px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(busy ? ('处理中' + busyDots) : label, r.x + r.w / 2, r.y + r.h / 2 + 1);
    };
    // [v216] 体验铁律：画面不出现暴露内部机制/事务的文辞与按钮
    //   （旧版「重试到账 / 重试核对 / 重试解锁 / 补发中 / 核对中」全部移除）。
    // [v222] 唯一的等待指示就是「处理中…」动画按钮：云端任务没定论期间它一直在动，
    //   玩家点它不会触发任何事务（job 自己跑完就有结论），也绝不诱导重看广告/重复扣费。
    // [v210] 余额不足：左「否」关闭、右「是·看广告」播 30 秒广告得 1 颗（可无限次）。
    if (U.step === 3 && U.busy
      && (U.code === 'ad_pending' || U.code === 'reconcile_pending' || U.code === 'timeout' || U.code === 'unlocking')) {
      drawBtn(C.ok, '处理中', true, true);     // 云端途中：主色按钮 + 循环点
    }
    else if (U.step === 3 && U.code === 'insufficient') {
      // [v225] 番薯不足：左「否」关闭、右「是·看广告 +1」播一次激励视频得 1 颗（可无限次）。
      //   播放中 busy=true 时 drawBtn 自动显示「处理中…」循环点，玩家一眼看出没卡死。
      drawBtn(C.no, '否', false, false);
      drawBtn(C.retry, U.adAvailable === false ? '广告暂不可用' : '是·看广告 +1', true, !!U.busy);
    }
    else if (U.step === 3 && (U.code === 'ad_pending' || U.code === 'reconcile_pending' || U.code === 'timeout'
      || U.code === 'ad_done' || U.code === 'ad_later')) {
      drawBtn(C.ok, '关闭', false, false);   // 后台自动处理 / 到账完成，玩家无需操作
    }
    else if (U.step === 3) { drawBtn(C.ok, '关闭', false, false); }
    else if (U.step === 2) { drawBtn(C.no, '取消', false, false); drawBtn(C.yes, '确认', true, !!U.busy); }
    else { drawBtn(C.no, '否', false, false); drawBtn(C.yes, '是', true, false); }
    ctx.restore();
  }


  function drawStageSelectOverlay() {
    if (!cfg.stageSelectOpen) return;
    var info = cfg.stageSelectInfo || {};
    var selectedNo = Math.max(1, Math.round(Number(info.formalNumber) || 1));
    var minNo = Math.max(1, Math.round(Number(cfg.stageSelectMinFormal) || 1));
    var maxNo = Math.max(minNo, Math.round(Number(cfg.stageSelectMaxFormal) || selectedNo));
    var sequential = !!cfg.stageSelectSequential;
    var roundNo = Math.max(1, Math.round(Number(cfg.stageSelectRound) || 1));

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.66)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    var panel = { x: 38, y: 214, w: VIEW_W - 76, h: 526 };
    ctx.shadowColor = 'rgba(0,0,0,.58)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 10;
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 28);
    ctx.fillStyle = 'rgba(7,18,28,.97)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,216,95,.82)';
    ctx.lineWidth = 3;
    ctx.stroke();

    hotspots.stageSelectClose = { x: panel.x + panel.w - 34, y: panel.y + 34, r: 25 };
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    ctx.beginPath(); ctx.arc(hotspots.stageSelectClose.x, hotspots.stageSelectClose.y, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.62)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hotspots.stageSelectClose.x - 7, hotspots.stageSelectClose.y - 7);
    ctx.lineTo(hotspots.stageSelectClose.x + 7, hotspots.stageSelectClose.y + 7);
    ctx.moveTo(hotspots.stageSelectClose.x + 7, hotspots.stageSelectClose.y - 7);
    ctx.lineTo(hotspots.stageSelectClose.x - 7, hotspots.stageSelectClose.y + 7);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd85f';
    ctx.font = 'bold 34px ' + UI_FONT;
    ctx.fillText('选择关卡', VIEW_W * 0.5, panel.y + 62);
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.font = 'bold 14px ' + UI_FONT;
    ctx.fillText(sequential
      ? ('首次挑战须依序通关 · 当前仅开放第' + selectedNo + '关')
      : ('进度已自动保存 · 可选择第' + minNo + '关至第' + maxNo + '关'), VIEW_W * 0.5, panel.y + 91);

    var card = { x: panel.x + 34, y: panel.y + 124, w: panel.w - 68, h: 210 };
    roundRect(ctx, card.x, card.y, card.w, card.h, 24);
    ctx.fillStyle = 'rgba(255,255,255,.075)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,240,167,.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#6ef0a7';
    ctx.font = 'bold 18px ' + UI_NUM;
    ctx.fillText('ROUND ' + roundNo + '  ·  LEVEL ' + selectedNo, VIEW_W * 0.5, card.y + 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px ' + UI_FONT;
    ctx.fillText(String(info.title || ('第' + selectedNo + '关')), VIEW_W * 0.5, card.y + 105);
    ctx.fillStyle = '#8bd8ff';
    ctx.font = 'bold 16px ' + UI_NUM;
    ctx.fillText(String(info.titleEn || ('LEVEL ' + selectedNo)), VIEW_W * 0.5, card.y + 137);
    ctx.fillStyle = 'rgba(255,255,255,.56)';
    ctx.font = 'bold 14px ' + UI_FONT;
    ctx.fillText(sequential
      ? ('完成第 ' + selectedNo + ' 关后，自动解锁下一关')
      : ('第 ' + selectedNo + ' 关 / 已解锁至第 ' + maxNo + ' 关'), VIEW_W * 0.5, card.y + 177);

    var prev = { x: panel.x + 70, y: panel.y + 382, r: 34 };
    var next = { x: panel.x + panel.w - 70, y: panel.y + 382, r: 34 };
    hotspots.stageSelectPrev = prev;
    hotspots.stageSelectNext = next;
    [prev, next].forEach(function(btn, idx) {
      var enabled = !sequential && (idx === 0 ? selectedNo > minNo : selectedNo < maxNo);
      ctx.globalAlpha = enabled ? 1 : 0.28;
      ctx.fillStyle = 'rgba(255,216,95,.18)';
      ctx.beginPath(); ctx.arc(btn.x, btn.y, btn.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd85f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(btn.x, btn.y, btn.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      if (idx === 0) {
        ctx.moveTo(btn.x + 7, btn.y - 12); ctx.lineTo(btn.x - 8, btn.y); ctx.lineTo(btn.x + 7, btn.y + 12);
      } else {
        ctx.moveTo(btn.x - 7, btn.y - 12); ctx.lineTo(btn.x + 8, btn.y); ctx.lineTo(btn.x - 7, btn.y + 12);
      }
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    });

    var dotCount = Math.max(1, maxNo - minNo + 1);
    var dotStart = VIEW_W * 0.5 - (dotCount - 1) * 13;
    for (var i = minNo; i <= maxNo; i++) {
      var dx = dotStart + (i - minNo) * 26;
      ctx.fillStyle = i === selectedNo ? '#ffd85f' : 'rgba(255,255,255,.28)';
      ctx.beginPath(); ctx.arc(dx, panel.y + 382, i === selectedNo ? 7 : 5, 0, Math.PI * 2); ctx.fill();
    }

    var startBtn = { x: VIEW_W * 0.5, y: panel.y + 470, w: 316, h: 68 };
    hotspots.stageSelectStart = startBtn;
    roundRect(ctx, startBtn.x - startBtn.w * 0.5, startBtn.y - startBtn.h * 0.5, startBtn.w, startBtn.h, 20);
    ctx.fillStyle = '#ffbd32';
    ctx.fill();
    ctx.strokeStyle = '#fff0a5'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#3a2300';
    ctx.font = 'bold 26px ' + UI_FONT;
    ctx.fillText((sequential ? '按顺序进入第' : '进入第') + selectedNo + '关', startBtn.x, startBtn.y + 9);

    ctx.fillStyle = 'rgba(255,255,255,.52)';
    ctx.font = '12px ' + UI_FONT;
    ctx.fillText(sequential
      ? 'L1、L2、L3首次挑战不可跳关，须依序通关解锁'
      : '左右切换已解锁关卡，未解锁关卡无法指定', VIEW_W * 0.5, panel.y + 515);
    ctx.restore();
  }

  function drawMenuTutorialPopup() {
    var popup = drawCoverImage(cfg.tutorialPoster);
    if (!popup) return;
    hotspots.menuClose = { x: VIEW_W * 0.904, y: VIEW_H * 0.147, r: 84 };
    hotspots.menuStartTutorial = { x: VIEW_W * 0.5, y: VIEW_H * 0.892, w: VIEW_W * 0.62, h: VIEW_H * 0.12 };
  }

  function drawTutorialComicScene() {
    var comic = cfg.tutorialComicState || {};
    var assets = cfg.tutorialComicAssets || [];
    var total = Math.max(1, Number(comic.totalPages) || Math.max(1, assets.length || 4));
    var page = Math.max(0, Math.min(total - 1, Number(comic.page) || 0));
    // 新布局：不要漫画窗口，直接展示漫画；底部只留圆点与镂空的「直接开始」按钮
    var footerH = 94;
    var dotY = VIEW_H - 68;
    var btnH = 40;
    var btn = { x: 70, y: VIEW_H - 54, w: VIEW_W - 140, h: btnH };
    hotspots.tutorialComicSkip = { x: btn.x + btn.w * 0.5, y: btn.y + btn.h * 0.5, w: btn.w, h: btn.h };

    drawBackground(0);
    var asset = assets[page] || null;
    if (asset && asset.ready) {
      var iw = asset.image.naturalWidth || asset.image.width;
      var ih = asset.image.naturalHeight || asset.image.height;
      if (iw && ih) {
        // 漫画直接全屏 contain 展示，完整不被裁切，尽量放大
        var baseScale = Math.min(VIEW_W / iw, (VIEW_H - footerH) / ih);
        var dw = iw * baseScale;
        var dh = ih * baseScale;
        var dx = (VIEW_W - dw) * 0.5;
        var dy = (VIEW_H - footerH - dh) * 0.5;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(asset.image, dx, dy, dw, dh);
      }
    } else {
      var g = ctx.createLinearGradient(0, 0, 0, VIEW_H - footerH);
      g.addColorStop(0, '#2b4d78');
      g.addColorStop(1, '#14243b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H - footerH);
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.font = 'bold 24px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('教学漫画载入中…', VIEW_W * 0.5, (VIEW_H - footerH) * 0.5);
    }

    // 底部黑色渐变遮罩，让圆点与按钮在浅色漫画上仍然可读
    var footerGrad = ctx.createLinearGradient(0, VIEW_H - footerH - 40, 0, VIEW_H);
    footerGrad.addColorStop(0, 'rgba(0,0,0,0)');
    footerGrad.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = footerGrad;
    ctx.fillRect(0, VIEW_H - footerH - 40, VIEW_W, footerH + 40);

    for (var i = 0; i < total; i++) {
      var dotX = VIEW_W * 0.5 + (i - (total - 1) * 0.5) * 24;
      ctx.beginPath();
      ctx.arc(dotX, dotY, i === page ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = i === page ? '#ffd85f' : 'rgba(255,255,255,.35)';
      ctx.fill();
    }

    // 镂空「直接开始」按钮：半透明黑底 + 白边框 + 白字
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 20);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.82)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px ' + UI_FONT;
    ctx.textAlign = 'center';
    ctx.fillText('直接开始', VIEW_W * 0.5, btn.y + 27);
  }

  function drawWrappedTutorialText(text, x, y, maxWidth, lineHeight, maxLines, align) {
    text = String(text || '');
    align = align || 'left';
    var chars = text.split('');
    var lines = [], line = '';
    for (var i = 0; i < chars.length; i++) {
      var test = line + chars[i];
      if (line && ctx.measureText(test).width > maxWidth) { lines.push(line); line = chars[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines.length - 1;
      while (lines[last].length > 1 && ctx.measureText(lines[last] + '…').width > maxWidth) lines[last] = lines[last].slice(0, -1);
      lines[last] += '…';
    }
    ctx.textAlign = align;
    for (var li = 0; li < lines.length; li++) ctx.fillText(lines[li], x, y + li * lineHeight);
    return lines.length;
  }

  function tutorialDemoDirectionAngle(dx, dy) { return normalizeAngle(Math.atan2(dx, -dy)); }

  function drawTutorialDemoDashedLine(ax, ay, bx, by, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.strokeStyle = '#ff4f67'; ctx.lineWidth = 4; ctx.setLineDash([11, 8]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ff4f67'; ctx.beginPath(); ctx.arc(bx, by, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawTutorialDemoArrowLine(ax, ay, bx, by, alpha) {
    var dx = bx - ax, dy = by - ay;
    var len = Math.hypot(dx, dy) || 1;
    var ux = dx / len, uy = dy / len;
    var endX = bx - ux * 27, endY = by - uy * 27;
    var head = 15, wing = 8;
    var baseX = endX - ux * head, baseY = endY - uy * head;
    var nx = -uy, ny = ux;
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.strokeStyle = '#ff4f67'; ctx.fillStyle = '#ff4f67';
    ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(endX, endY); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(baseX + nx * wing, baseY + ny * wing);
    ctx.lineTo(baseX - nx * wing, baseY - ny * wing);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawTutorialDemoSpring(cx, cy, power) {
    ctx.save(); ctx.translate(cx, cy);
    ctx.fillStyle = power ? '#ff8be4' : '#ffe28a';
    roundRect(ctx, -46, -11, 92, 22, 7); ctx.fill();
    ctx.strokeStyle = '#20354a'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = power ? '#4b1746' : '#ffffff';
    ctx.font = 'bold 12px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(power ? '×2' : 'SPRING', 0, 1);
    ctx.restore();
  }

  function drawTutorialDemoBumper(cx, cy, hazard) {
    ctx.save(); ctx.translate(cx, cy);
    if (hazard) {
      ctx.fillStyle = '#7b4a61'; ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff7f96';
      for (var j = 0; j < 10; j++) {
        var a = j / 10 * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(a - 0.13) * 25, Math.sin(a - 0.13) * 25);
        ctx.lineTo(Math.cos(a) * 37, Math.sin(a) * 37);
        ctx.lineTo(Math.cos(a + 0.13) * 25, Math.sin(a + 0.13) * 25); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#ffdbe5'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#fff0a0'; ctx.beginPath(); ctx.arc(0, 0, 29, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff7f91'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5c401b'; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.restore();
  }

  function drawTutorialAnimatedFrame(task, x, y, w, h) {
    task = task || {};
    var assets = cfg.tutorialAnimationAssets || {};
    var asset = assets[task.id];
    if (asset && asset.ready && asset.image && task.sheet) {
      var frameCount = Math.max(1, Number(task.frameCount) || 12);
      var frameW = Math.max(1, Number(task.frameWidth) || 480);
      var frameH = Math.max(1, Number(task.frameHeight) || 270);
      var fps = Math.max(1, Number(task.fps) || 9);
      var frame = Math.floor(nowSec() * fps) % frameCount;
      var columns = Math.max(1, Number(task.sheetColumns) || 4);
      var sourceX = (frame % columns) * frameW;
      var sourceY = Math.floor(frame / columns) * frameH;
      ctx.save();
      roundRect(ctx, x, y, w, h, 20); ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(asset.image, sourceX, sourceY, frameW, frameH, x, y, w, h);
      ctx.restore();
      return true;
    }
    var id = String(task.demo || task.id || '');
    var loop = (nowSec() * 0.55) % 1;
    ctx.save();
    roundRect(ctx, x, y, w, h, 20); ctx.clip();
    ctx.fillStyle = '#102235'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = 1;
    for (var gx = x; gx <= x + w; gx += 48) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke(); }
    for (var gy = y; gy <= y + h; gy += 42) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }
    var floorY = y + h - 33;
    ctx.fillStyle = 'rgba(112,154,108,.48)'; ctx.fillRect(x, floorY, w, 33);
    ctx.fillStyle = 'rgba(166,215,139,.60)'; ctx.fillRect(x, floorY, w, 5);

    if (id === 'auto_target') {
      var left = { x: x + w * 0.31, y: y + 74 }, right = { x: x + w * 0.72, y: y + 84 };
      var px = x + 75 + loop * (w - 150), py = floorY - 39;
      var selected = Math.abs(px - left.x) <= Math.abs(px - right.x) ? left : right;
      drawAnchorGraphic(left.x, left.y, selected === left);
      drawAnchorGraphic(right.x, right.y, selected === right);
      var demoCurlCount = Math.max(1, Number(cfg.curlConfig && cfg.curlConfig.frameCount) || 24);
      drawCurlFrame(Math.floor(loop * demoCurlCount * 2) % demoCurlCount, px, py, 0.62, 0, 1, null);
      drawTutorialDemoArrowLine(px + 10, py - 8, selected.x, selected.y, 0.96);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('靠近锚点时，箭头会指向最近的锁定目标', x + w / 2, y + h - 9);
    } else if (id === 'connect_release') {
      var anchor = { x: x + w * 0.47, y: y + 65 };
      drawAnchorGraphic(anchor.x, anchor.y, true);
      var phase = (nowSec() * 0.42) % 1;
      if (phase < 0.64) {
        var swing = -1.05 + (phase / 0.64) * 1.72;
        var radius = 105;
        var sx = anchor.x + Math.sin(swing) * radius, sy = anchor.y + Math.cos(swing) * radius;
        var frame = angleToFrame(tutorialDemoDirectionAngle(anchor.x - sx, anchor.y - sy));
        var mouth = getDemoMouthPosition(sx, sy, frame, 0.62, 0);
      // 先画人物（在下层），再画舌头（在上层），让舌头叠加在人物前面一层
      drawSpriteFrame(frame, sx, sy, 0.62, 0);
      drawTongueStraightTapered(mouth, anchor, 1, 0);
      } else {
        var q = (phase - 0.64) / 0.36;
        var fx = x + w * 0.62 + q * w * 0.28, fy = y + 92 - q * 45 + q * q * 55;
        drawSpriteFrame(angleToFrame(-0.85), fx, fy, 0.62, q * 1.5);
        ctx.fillStyle = '#8bd8ff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center';
        ctx.fillText('放手后保持空中 1 秒', x + w * 0.69, y + h - 13);
      }
    } else if (id === 'shrink') {
      var sa = { x: x + w * 0.72, y: y + 67 };
      drawAnchorGraphic(sa.x, sa.y, true);
      var pull = 0.5 + 0.5 * Math.sin(loop * Math.PI * 2 - Math.PI / 2);
      var spx = x + w * 0.23 + pull * w * 0.25, spy = floorY - 44 - pull * 40;
      var frame = angleToFrame(tutorialDemoDirectionAngle(sa.x - spx, sa.y - spy));
      var mouth = getDemoMouthPosition(spx, spy, frame, 0.62, 0);
      // 先画人物（在下层），再画舌头（在上层），让舌头叠加在人物前面一层
      drawSpriteFrame(frame, spx, spy, 0.62, 0);
      drawTongueStraightTapered(mouth, sa, 1, 0);
      ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 16px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('持续长按，舌头会逐渐缩短', x + w / 2, y + h - 10);
    } else if (id === 'life_rescue') {
      var lr = (nowSec() * 0.36) % 1;
      if (lr < 0.46) {
        var fallQ = lr / 0.46;
        var fallY = y + 58 + fallQ * fallQ * (floorY - y - 92);
        drawSpriteFrame(Math.floor(fallQ * 18), x + w * 0.42, fallY, 0.62, fallQ * Math.PI * 3);
        for (var lhi = 0; lhi < 3; lhi++) {
          var lhx = x + w - 112 + lhi * 33;
          ctx.fillStyle = fallQ < 0.82 || lhi < 2 ? '#ff688f' : '#535963';
          ctx.beginPath(); ctx.arc(lhx - 5, y + 54, 7, 0, Math.PI * 2); ctx.arc(lhx + 5, y + 54, 7, 0, Math.PI * 2);
          ctx.lineTo(lhx, y + 72); ctx.closePath(); ctx.fill();
        }
      } else {
        var rescueQ = (lr - 0.46) / 0.54;
        if (rescueQ < 0.48) {
          var pullQ = rescueQ / 0.48;
          var pullY2 = y + 102 + pullQ * 76;
          ctx.fillStyle = '#ffd85f'; ctx.beginPath(); ctx.ellipse(x + w * 0.48, y + 73, 31, 22, -0.25, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fff3a3'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x + w * 0.48, y + 82); ctx.lineTo(x + w * 0.48, pullY2); ctx.stroke();
          drawSpriteFrame(0, x + w * 0.48, pullY2, 0.52, 0);
        } else {
          var launchQ = (rescueQ - 0.48) / 0.52;
          var launchX2 = x + w * 0.48 + launchQ * w * 0.31;
          var launchY2 = y + 178 - launchQ * 122 + launchQ * launchQ * 30;
          drawSpriteFrame(angleToFrame(-0.7), launchX2, launchY2, 0.60, launchQ * 2.2);
          for (var lpi = 0; lpi < 5; lpi++) {
            ctx.globalAlpha = 0.55 - lpi * 0.08; ctx.fillStyle = lpi % 2 ? '#c8d477' : '#9fc66c';
            ctx.beginPath(); ctx.arc(launchX2 - 35 - lpi * 15, launchY2 + 25 + lpi * 3, 8 + lpi, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }
    } else if (id === 'life') {
      var fall = Math.min(1, (loop * 1.45) % 1);
      var ly = y + 62 + fall * fall * (floorY - y - 100);
      drawSpriteFrame(Math.floor(loop * 24), x + w * 0.43, ly, 0.62, loop * Math.PI * 3);
      for (var hi = 0; hi < 3; hi++) {
        var hx = x + w - 112 + hi * 33, active = fall < 0.82 || hi < 2;
        ctx.fillStyle = active ? '#ff688f' : '#535963';
        ctx.beginPath(); ctx.arc(hx - 5, y + 54, 7, 0, Math.PI * 2); ctx.arc(hx + 5, y + 54, 7, 0, Math.PI * 2);
        ctx.lineTo(hx, y + 72); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#ff9baa'; ctx.font = 'bold 16px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('落地后生命 -1', x + w / 2, y + h - 10);
    } else if (id === 'rescue') {
      var rp = (nowSec() * 0.46) % 1;
      if (rp < 0.48) {
        var pullY = y + 105 + (rp / 0.48) * 72;
        ctx.fillStyle = '#ffd85f'; ctx.beginPath(); ctx.ellipse(x + w * 0.50, y + 75, 31, 22, -0.25, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff3a3'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x + w * 0.50, y + 83); ctx.lineTo(x + w * 0.50, pullY); ctx.stroke();
        drawSpriteFrame(0, x + w * 0.50, pullY, 0.52, 0);
      } else {
        var rq = (rp - 0.48) / 0.52;
        var rx = x + w * 0.50 + rq * w * 0.30, ry = y + 174 - rq * 118 + rq * rq * 28;
        drawSpriteFrame(angleToFrame(-0.7), rx, ry, 0.60, rq * 2.2);
        for (var pi = 0; pi < 5; pi++) {
          ctx.globalAlpha = 0.55 - pi * 0.08; ctx.fillStyle = pi % 2 ? '#c8d477' : '#9fc66c';
          ctx.beginPath(); ctx.arc(rx - 35 - pi * 15, ry + 25 + pi * 3, 8 + pi, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('弹射出去后观察 1 秒', x + w / 2, y + h - 10);
    } else if (id === 'props') {
      var springX = x + w * 0.24, springY = floorY - 16;
      var hazardX = x + w * 0.60, hazardY = floorY - 60;
      var anchorX = x + w * 0.87, anchorY = y + 72;
      drawTutorialDemoSpring(springX, springY, true);
      drawTutorialDemoBumper(hazardX, hazardY, true);
      drawAnchorGraphic(anchorX, anchorY, true);
      var routePhase = (nowSec() * 0.42) % 1;
      var routeX, routeY;
      var tongueAlpha = 0;
      var routeRot = routePhase * Math.PI * 4;
      if (routePhase < 0.30) {
        var q1 = routePhase / 0.30;
        routeX = x + 42 + q1 * (springX - x - 42);
        routeY = floorY - 50 - Math.sin(q1 * Math.PI) * 12;
        drawTutorialDemoDashedLine(routeX, routeY, springX, springY, 1);
      } else if (routePhase < 0.72) {
        var q2 = (routePhase - 0.30) / 0.42;
        routeX = springX + q2 * (hazardX + 58 - springX);
        routeY = springY - 34 - Math.sin(q2 * Math.PI) * 128;
        drawTutorialDemoDashedLine(routeX, routeY, hazardX, hazardY, 0.82);
      } else {
        var q3 = (routePhase - 0.72) / 0.28;
        routeX = hazardX + 58 + q3 * (anchorX - hazardX - 83);
        routeY = floorY - 84 - q3 * 38;
        drawTutorialDemoDashedLine(routeX, routeY, anchorX, anchorY, 1);
        tongueAlpha = q3 > 0.56 ? Math.min(1, (q3 - 0.56) / 0.18) : 0;
      }
      var routeFrame = Math.floor(routePhase * 24);
      var mouth = getDemoMouthPosition(routeX, routeY, routeFrame, 0.50, routeRot);
      // 先画人物（在下层），再画舌头（在上层），让舌头叠加在人物前面一层
      drawSpriteFrame(routeFrame, routeX, routeY, 0.50, routeRot);
      if (tongueAlpha > 0) drawTongueStraightTapered(mouth, { x: anchorX, y: anchorY }, tongueAlpha, 0);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('弹力垫起跳 → 越过危险球 → 连接任意锚点', x + w / 2, y + h - 10);
    } else if (id === 'tongue_fail') {
      var tfAnchor = { x: x + w * 0.5, y: y + 56 };
      drawAnchorGraphic(tfAnchor.x, tfAnchor.y, true);
      var tfPeriod = 3.6, tfT = (nowSec() % tfPeriod), tfHold = tfT < 3.0;
      var tfProg = Math.min(1, tfT / 3.0);
      var tfp = { x: tfAnchor.x, y: floorY - 96 };
      var tfFrame = angleToFrame(tutorialDemoDirectionAngle(tfAnchor.x - tfp.x, tfAnchor.y - tfp.y));
      var tfMouth = getDemoMouthPosition(tfp.x, tfp.y, tfFrame, 0.62, 0);
      // ±25° 允许范围扇形提示（自锚点向下 ±25°）
      ctx.save();
      ctx.fillStyle = 'rgba(110,240,167,.16)';
      ctx.beginPath(); ctx.moveTo(tfAnchor.x, tfAnchor.y);
      ctx.arc(tfAnchor.x, tfAnchor.y, 132, Math.PI / 2 - 25 * Math.PI / 180, Math.PI / 2 + 25 * Math.PI / 180);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      if (tfHold) {
        drawSpriteFrame(tfFrame, tfp.x, tfp.y, 0.62, 0);
        drawTongueStraightTapered(tfMouth, tfAnchor, 1, 0);
        // 3 秒倒计时进度环
        ctx.strokeStyle = '#ffd85f'; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(tfp.x, tfp.y, 48, -Math.PI / 2, -Math.PI / 2 + tfProg * Math.PI * 2);
        ctx.stroke();
      } else {
        var tfq = (tfT - 3.0) / 0.6;
        var tfdx = tfp.x + tfq * 4, tfdy = tfp.y + tfq * tfq * 130;
        drawSpriteFrame(Math.floor(tfq * 16), tfdx, tfdy, 0.62, tfq * 2);
        // 脱落后软塌的舌头
        ctx.strokeStyle = '#ff9bb0'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(tfAnchor.x, tfAnchor.y + 6); ctx.quadraticCurveTo(tfAnchor.x + 10, tfAnchor.y + 50, tfAnchor.x + 4, tfAnchor.y + 88); ctx.stroke();
      }
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('±25°内持续按住 3 秒，舌头失效一次', x + w / 2, y + h - 10);
    } else {
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 30px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('教学 ' + String(task.no || ''), x + w / 2, y + h / 2);
    }
    ctx.restore();
    return true;
  }

  function drawTutorialOverlay() {
    if (!cfg.isTutorialStage()) return;
    var state = cfg.tutorialFlow || {};
    var task = state.currentTask || null;
    var completed = Array.isArray(state.completedIds) ? state.completedIds.length : 0;
    var total = Math.max(1, Number(state.totalTasks) || 1);

    if (Number(state.finishPromptTimer || 0) > 0) {
      var blockedTask = state.finishPromptTask || task || null;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.78)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      var blockedCard = { x: 36, y: (VIEW_H - 520) * 0.5, w: VIEW_W - 72, h: 520 };
      roundRect(ctx, blockedCard.x, blockedCard.y, blockedCard.w, blockedCard.h, 30);
      ctx.fillStyle = 'rgba(16,15,24,.985)'; ctx.fill();
      ctx.strokeStyle = '#ff667a'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#ff8293'; ctx.font = 'bold 20px ' + UI_NUM; ctx.textAlign = 'center';
      ctx.fillText('FINISH LOCKED', VIEW_W / 2, blockedCard.y + 42);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 29px ' + UI_FONT;
      ctx.fillText(String(blockedTask && blockedTask.title || '教学尚未完成'), VIEW_W / 2, blockedCard.y + 84);
      if (blockedTask) drawTutorialAnimatedFrame(blockedTask, blockedCard.x + 20, blockedCard.y + 108, blockedCard.w - 40, 286);
      var blockedButton = { x: blockedCard.x + 72, y: blockedCard.y + 426, w: blockedCard.w - 144, h: 58 };
      roundRect(ctx, blockedButton.x, blockedButton.y, blockedButton.w, blockedButton.h, 18);
      ctx.fillStyle = 'rgba(255,102,122,.30)'; ctx.fill();
      ctx.fillStyle = '#ffd8de'; ctx.font = 'bold 18px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('返回教学', VIEW_W / 2, blockedButton.y + 37);
      hotspots.tutorialFinishBlocked = { x: VIEW_W / 2, y: VIEW_H / 2, w: VIEW_W, h: VIEW_H };
      ctx.restore();
      return;
    }

    if ((state.phase === 'active' || state.phase === 'observe') && task) {
      var pill = { x: 18, y: 108, w: 326, h: 58 };
      roundRect(ctx, pill.x, pill.y, pill.w, pill.h, 18);
      ctx.fillStyle = 'rgba(7,14,24,.82)'; ctx.fill();
      ctx.strokeStyle = 'rgba(110,240,167,.30)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 14px ' + UI_NUM; ctx.textAlign = 'left';
      ctx.fillText('教学 ' + (completed + 1) + ' / ' + total, pill.x + 16, pill.y + 21);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 17px ' + UI_FONT;
      var activeText = task.shortTitle || task.title || '';
      if (state.phase === 'observe') activeText = '观察效果… ' + Math.max(0, 1 - Number(state.observeTimer || 0)).toFixed(1) + ' 秒';
      else if (task.id === 'life') activeText = state.lifeLost ? '操作黄金番薯救援' : '自动落地中…';
      else if (task.id === 'props') {
        var routeLabels = ['1/3 踩到指定弹力垫', '2/3 从危险球上方越过', '3/3 连接任意锚点'];
        activeText = routeLabels[Math.min(2, Math.max(0, Number(state.propRouteStep) || 0))];
      } else if (task.id === 'rescue_only') activeText = '拖拽黄金番薯，调整角度与力度';
      else if (task.id === 'rescue_manual') {
        var rmSteps = ['1/3 下拉黄金番薯到底', '2/3 左右拖动调整角度', '3/3 松手放屁弹射'];
        var rmStep = 0;
        if (tutorialFlow.rescuePulled) rmStep = 1;
        if (tutorialFlow.rescueAimed) rmStep = 2;
        activeText = rmSteps[rmStep];
      } else if (task.id === 'tongue_fail') {
        if (state.phase === 'observe') activeText = '舌头已失效，观察效果…';
        else {
          var tfRemain = Math.max(0, (Number(cfg.tongueFailSeconds) || 3) - Number((cfg.player && cfg.player.tongueFailTimer) || 0));
          activeText = '保持按住 ' + tfRemain.toFixed(1) + ' 秒';
        }
      }
      ctx.fillText(activeText, pill.x + 16, pill.y + 45);
      return;
    }

    if (state.phase !== 'intro' && state.phase !== 'check') return;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.78)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    if (state.phase === 'check') {
      var pop = 1 + Math.sin(Math.min(1, Number(state.phaseTimer) || 0) * Math.PI) * 0.08;
      ctx.translate(VIEW_W / 2, VIEW_H / 2); ctx.scale(pop, pop);
      ctx.fillStyle = 'rgba(8,25,22,.96)'; ctx.beginPath(); ctx.arc(0, 0, 122, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6ef0a7'; ctx.lineWidth = 8; ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 15; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-54, 0); ctx.lineTo(-14, 42); ctx.lineTo(62, -48); ctx.stroke();
      ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 30px ' + UI_FONT; ctx.textAlign = 'center';
      ctx.fillText('教学完成', 0, 174);
      ctx.restore();
      return;
    }

    var card = { x: 32, y: (VIEW_H - 486) * 0.5, w: VIEW_W - 64, h: 486 };
    roundRect(ctx, card.x, card.y, card.w, card.h, 30);
    ctx.fillStyle = 'rgba(8,14,24,.985)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,216,95,.72)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 20px ' + UI_NUM; ctx.textAlign = 'center';
    ctx.fillText('LEARNING ' + String(task && task.no || ''), VIEW_W / 2, card.y + 38);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 29px ' + UI_FONT;
    ctx.fillText(String(task && task.title || '教学内容'), VIEW_W / 2, card.y + 78);

    drawTutorialAnimatedFrame(task || {}, card.x + 18, card.y + 100, card.w - 36, 286);

    var pulse = 0.76 + (Math.sin(nowSec() * 4.2) + 1) * 0.12;
    var startButton = { x: card.x + 72, y: card.y + 410, w: card.w - 144, h: 56 };
    roundRect(ctx, startButton.x, startButton.y, startButton.w, startButton.h, 18);
    ctx.fillStyle = 'rgba(110,240,167,' + pulse.toFixed(2) + ')'; ctx.fill();
    ctx.fillStyle = '#092b20'; ctx.font = 'bold 19px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText('开始', VIEW_W / 2, startButton.y + 36);
    hotspots.tutorialContinue = { x: startButton.x + startButton.w * 0.5, y: startButton.y + startButton.h * 0.5, w: startButton.w, h: startButton.h };
    ctx.restore();
  }

  function drawHazardIcon(x, y, r) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#7b4a61'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff7f96';
    for (var i = 0; i < 8; i++) {
      var a = i / 8 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.14) * (r - 2), Math.sin(a - 0.14) * (r - 2));
      ctx.lineTo(Math.cos(a) * (r + 8), Math.sin(a) * (r + 8));
      ctx.lineTo(Math.cos(a + 0.14) * (r - 2), Math.sin(a + 0.14) * (r - 2));
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawPauseAudioIcon(kind, x, y, enabled) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = enabled ? 'rgba(255,216,95,.18)' : 'rgba(255,107,136,.16)';
    ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = enabled ? '#ffd85f' : '#ff7892';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (kind === 'music') {
      ctx.beginPath(); ctx.moveTo(-5, -12); ctx.lineTo(-5, 10); ctx.moveTo(-5, -12); ctx.lineTo(12, -16); ctx.lineTo(12, 5); ctx.stroke();
      ctx.beginPath(); ctx.arc(-11, 12, 7, 0, Math.PI * 2); ctx.arc(6, 7, 7, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(-14, -7); ctx.lineTo(-6, -7); ctx.lineTo(3, -15); ctx.lineTo(3, 15); ctx.lineTo(-6, 7); ctx.lineTo(-14, 7); ctx.closePath(); ctx.fill();
      if (enabled) {
        ctx.beginPath(); ctx.arc(3, 0, 12, -0.8, 0.8); ctx.stroke();
        ctx.beginPath(); ctx.arc(3, 0, 20, -0.75, 0.75); ctx.stroke();
      }
    }
    if (!enabled) {
      ctx.strokeStyle = '#ff6688'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-18, -18); ctx.lineTo(18, 18); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPauseSlider(slider, value, enabled, accent) {
    value = clamp(Number(value) || 0, 0, 1);
    var x0 = slider.x - slider.w * 0.5;
    var y = slider.y;
    ctx.fillStyle = 'rgba(255,255,255,.13)';
    roundRect(ctx, x0, y - 7, slider.w, 14, 7); ctx.fill();
    if (value > 0) {
      ctx.fillStyle = enabled ? accent : 'rgba(255,255,255,.28)';
      roundRect(ctx, x0, y - 7, Math.max(14, slider.w * value), 14, 7); ctx.fill();
    }
    var knobX = x0 + slider.w * value;
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.fillStyle = enabled ? '#ffffff' : '#9ba4b2';
    ctx.beginPath(); ctx.arc(knobX, y, 14, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = enabled ? accent : '#6e7786'; ctx.lineWidth = 4; ctx.stroke();
  }

  function drawPauseOverlay() {
    var audio = cfg.audioSettings || {};
    var roundNo = Math.max(1, Math.round(Number(cfg.progress && cfg.progress.round) || 1));
    var roundLength = 1 + Math.max(0, roundNo - 1) * 0.5;
    var formalCount = Math.max(1, (Number(cfg.stageCount) || 1) - (Number(cfg.MAIN_STAGE_START) || 0));
    var levelNo = Math.max(1, Math.min(formalCount, (Number(cfg.stageIndex) || 0) - (Number(cfg.MAIN_STAGE_START) || 0) + 1));
    var isTutorial = cfg.isTutorialStage && cfg.isTutorialStage();

    ctx.fillStyle = 'rgba(0,0,0,.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    var panel = { x: 38, y: 96, w: VIEW_W - 76, h: 838 }; // [v140] 上移加高，容纳第 5 个按钮
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.62)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 12;
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 30);
    ctx.fillStyle = 'rgba(8,14,24,.97)'; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,216,95,.72)'; ctx.lineWidth = 3; ctx.stroke();
    roundRect(ctx, panel.x + 8, panel.y + 8, panel.w - 16, panel.h - 16, 24);
    ctx.strokeStyle = 'rgba(110,240,167,.20)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 34px ' + UI_FONT;
    ctx.fillText('游戏暂停', VIEW_W / 2, 148);
    ctx.fillStyle = 'rgba(255,255,255,.54)'; ctx.font = 'bold 13px ' + UI_FONT;
    ctx.fillText('成绩自动保存 · 换手机也不会丢', VIEW_W / 2, 174);

    var leftCard = { x: 72, y: 192, w: 184, h: 72 };
    var rightCard = { x: 284, y: 192, w: 184, h: 72 };
    [leftCard, rightCard].forEach(function(card) {
      roundRect(ctx, card.x, card.y, card.w, card.h, 17);
      ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 2; ctx.stroke();
    });
    ctx.fillStyle = 'rgba(255,255,255,.56)'; ctx.font = 'bold 14px ' + UI_FONT;
    ctx.fillText(isTutorial ? '模式' : '目前轮次', leftCard.x + leftCard.w / 2, 216);
    ctx.fillText('目前关卡', rightCard.x + rightCard.w / 2, 216);
    ctx.fillStyle = '#6ef0a7'; ctx.font = isTutorial ? ('bold 26px ' + UI_NUM) : ('bold 17px ' + UI_FONT);
    ctx.fillText(isTutorial ? '教学' : ('第 ' + roundNo + ' 轮 · 长度 ×' + roundLength.toFixed(1)), leftCard.x + leftCard.w / 2, 248);
    ctx.fillStyle = '#8bd8ff';
    ctx.fillText(isTutorial ? String((cfg.runtimeLevel && cfg.runtimeLevel.name) || 'T') : ('第 ' + levelNo + ' 关'), rightCard.x + rightCard.w / 2, 248);

    // —— 2026-10-09 二次改版（Q 版统一规格）：皮肤选择 / 背景音乐选曲 / 排行榜 / 继续游戏
    // 四个主按钮全部同宽同高（292×64 圆角 20），消除大大小小的按钮；缩图贴左、文字紧跟不留大空白。
    var BTN_W = 292, BTN_H = 64, BTN_R = 20;
    var skinBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 276, w: BTN_W, h: BTN_H };
    // 热区为「中心点」基准（pointInRect 按 x±w/2 命中），与绘制用的左上角矩形区分开。
    hotspots.pauseSkin = { x: VIEW_W / 2, y: skinBtn.y + BTN_H / 2, w: BTN_W, h: BTN_H };
    var pressedSkin = cfg.uiPressVisual === 'skin';
    roundRect(ctx, skinBtn.x, skinBtn.y, skinBtn.w, skinBtn.h, BTN_R);
    ctx.fillStyle = pressedSkin ? 'rgba(255,216,95,.24)' : 'rgba(255,216,95,.14)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,216,95,.78)'; ctx.lineWidth = 2.5; ctx.stroke();
    // 缩图槽（按钮内最前面，44×44 圆角，紧贴左缘）
    var thumbCx = skinBtn.x + 32;
    var thumbCy = skinBtn.y + skinBtn.h / 2;
    roundRect(ctx, thumbCx - 24, thumbCy - 24, 48, 48, 12);
    ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    roundRect(ctx, thumbCx - 22, thumbCy - 22, 44, 44, 10); ctx.clip();
    var _skinCardDef = cfg.activeSkin;
    if (!_skinCardDef || !_skinCardDef.id) _skinCardDef = { id: 'classic', name: '阿蜥' };
    if (!drawSkinPortrait(_skinCardDef, thumbCx, thumbCy, 40, 42)) {
      drawSkinPortraitFallback(_skinCardDef, thumbCx, thumbCy, 40, 42);
    }
    ctx.restore();
    // 单行文字紧跟缩图：目前皮肤:XXX（左） + 去换装（右），同一行居中、字体加大
    var tx = thumbCx + 32;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 17px ' + UI_FONT;
    ctx.fillText('目前皮肤:' + String((cfg.activeSkin && cfg.activeSkin.name) || '阿蜥'), tx, thumbCy + 1);
    // 右端「去换装 ›」
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 16px ' + UI_FONT;
    ctx.fillText('去换装 ›', skinBtn.x + skinBtn.w - 14, thumbCy + 1);
    ctx.textBaseline = 'alphabetic';

    function sectionTitle(text, y) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 18px ' + UI_FONT;
      ctx.fillText(text, 70, y);
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(70, y + 10, 400, 2);
    }

    sectionTitle('声音设置', 379);
    var musicToggle = { x: 92, y: 435, w: 60, h: 60 };
    var musicSlider = { x: 326, y: 442, w: 244, h: 42 };
    var sfxToggle = { x: 92, y: 527, w: 60, h: 60 };
    var sfxSlider = { x: 326, y: 534, w: 244, h: 42 };
    hotspots.pauseMusicToggle = musicToggle;
    hotspots.pauseMusicSlider = musicSlider;
    hotspots.pauseSfxToggle = sfxToggle;
    hotspots.pauseSfxSlider = sfxSlider;

    drawPauseAudioIcon('music', musicToggle.x, musicToggle.y, audio.musicOn !== false);
    drawPauseAudioIcon('sfx', sfxToggle.x, sfxToggle.y, audio.sfxOn !== false);
    ctx.textAlign = 'left'; ctx.font = 'bold 17px ' + UI_FONT; ctx.fillStyle = '#ffffff';
    ctx.fillText('音乐', 132, 422); ctx.fillText('音效', 132, 514);
    ctx.textAlign = 'right'; ctx.font = 'bold 14px ' + UI_NUM; ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.fillText(Math.round(clamp(Number(audio.musicVolume) || 0, 0, 1) * 100) + '%', 468, 422);
    ctx.fillText(Math.round(clamp(Number(audio.sfxVolume) || 0, 0, 1) * 100) + '%', 468, 514);
    drawPauseSlider(musicSlider, audio.musicVolume, audio.musicOn !== false, '#ffd85f');
    drawPauseSlider(sfxSlider, audio.sfxVolume, audio.sfxOn !== false, '#6ef0a7');

    sectionTitle('背景音乐', 592);
    // 统一按钮栈：选曲 / 排行榜 / 继续游戏 / 回到首页保存进度 —— 与皮肤按钮同宽同高（292×64），左右箭头内置进选曲按钮。
    var trackBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 604, w: BTN_W, h: BTN_H };
    var previous = { x: trackBtn.x + 34, y: trackBtn.y + BTN_H / 2, w: 60, h: BTN_H };
    var next = { x: trackBtn.x + BTN_W - 34, y: trackBtn.y + BTN_H / 2, w: 60, h: BTN_H };
    var leaderboardBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 682, w: BTN_W, h: BTN_H };
    // [v140] 第 5 个按钮：回到首页保存进度（本地落盘 + 云端存档 + 回首页）。
    // [v142] 「回到首页保存进度」放最下面，继续游戏上移到倒数第二。
    var continueBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 760, w: BTN_W, h: BTN_H };
    var saveHomeBtn = { x: VIEW_W / 2 - BTN_W / 2, y: 838, w: BTN_W, h: BTN_H };
    hotspots.pauseTrackPrevious = { x: previous.x, y: previous.y, w: previous.w, h: previous.h };
    hotspots.pauseTrackNext = { x: next.x, y: next.y, w: next.w, h: next.h };
    hotspots.pauseLeaderboard = { x: VIEW_W / 2, y: leaderboardBtn.y + BTN_H / 2, w: BTN_W, h: BTN_H };
    hotspots.pauseSaveHome = { x: VIEW_W / 2, y: saveHomeBtn.y + BTN_H / 2, w: BTN_W, h: BTN_H };
    hotspots.pauseContinue = { x: VIEW_W / 2, y: continueBtn.y + BTN_H / 2, w: BTN_W, h: BTN_H };

    // 选曲按钮：中间曲名 + 序号，两端箭头（热区在按钮内部左右两端）
    roundRect(ctx, trackBtn.x, trackBtn.y, trackBtn.w, trackBtn.h, BTN_R);
    ctx.fillStyle = 'rgba(139,216,255,.10)'; ctx.fill();
    ctx.strokeStyle = 'rgba(139,216,255,.45)'; ctx.lineWidth = 2.5; ctx.stroke();
    var trackName = String(audio.trackName || '未配置背景音乐');
    if (trackName.length > 11) trackName = trackName.slice(0, 10) + '…';
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px ' + UI_FONT;
    ctx.fillText(trackName, VIEW_W / 2, trackBtn.y + 27);
    ctx.fillStyle = 'rgba(255,255,255,.54)'; ctx.font = 'bold 12px ' + UI_FONT;
    var trackCount = Math.max(0, Math.round(Number(audio.trackCount) || 0));
    var trackIndex = Math.max(0, Math.round(Number(audio.trackIndex) || 0));
    ctx.fillText(trackCount ? ((trackIndex + 1) + ' / ' + trackCount) : '请在 bgm_manifest.js 配置 tracks', VIEW_W / 2, trackBtn.y + 48);
    if (!drawUiSpriteButton('previous', previous.x, previous.y, 56, 44, cfg.uiPressVisual === 'previous')) {
      ctx.strokeStyle = cfg.uiPressVisual === 'previous' ? '#ffd85f' : '#eaf6ff';
      ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(previous.x + 10, previous.y - 12); ctx.lineTo(previous.x - 7, previous.y); ctx.lineTo(previous.x + 10, previous.y + 12); ctx.stroke();
    }
    if (!drawUiSpriteButton('next', next.x, next.y, 56, 44, cfg.uiPressVisual === 'next')) {
      ctx.strokeStyle = cfg.uiPressVisual === 'next' ? '#ffd85f' : '#eaf6ff';
      ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(next.x - 10, next.y - 12); ctx.lineTo(next.x + 7, next.y); ctx.lineTo(next.x - 10, next.y + 12); ctx.stroke();
    }

    // 排行榜（同宽同高）
    roundRect(ctx, leaderboardBtn.x, leaderboardBtn.y, leaderboardBtn.w, leaderboardBtn.h, BTN_R);
    ctx.fillStyle = 'rgba(139,216,255,.14)'; ctx.fill();
    ctx.strokeStyle = 'rgba(139,216,255,.72)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = '#d9f5ff'; ctx.font = 'bold 18px ' + UI_FONT;
    ctx.fillText('排行榜', leaderboardBtn.x + BTN_W / 2, leaderboardBtn.y + BTN_H / 2 + 7);

    // [v140] 回到首页保存进度（金色描边，与主按钮绿色、其它蓝色形成层级区分）
    // [v144] 两步确认：第一下上传后按钮就地变确认态（位置/尺寸不变，仅文案与配色变化）。
    // [v150] 三态：未点=「回到首页保存进度」→ 上传中=「保存中…」（点点点循环动画）→ 云端完成=「保存完成。再点一次回首页」。
    var saveHomeArmed = !!cfg.pauseSaveHomeArmed;
    var saveHomeSaving = !!cfg.pauseSaveHomeSaving && !cfg.pauseSaveHomeSaveDone;
    roundRect(ctx, saveHomeBtn.x, saveHomeBtn.y, saveHomeBtn.w, saveHomeBtn.h, BTN_R);
    ctx.fillStyle = saveHomeArmed
      ? (cfg.uiPressVisual === 'save_home' ? 'rgba(110,240,167,.34)' : 'rgba(110,240,167,.18)')
      : (cfg.uiPressVisual === 'save_home' ? 'rgba(255,216,95,.30)' : 'rgba(255,216,95,.13)'); ctx.fill();
    ctx.strokeStyle = saveHomeArmed ? 'rgba(110,240,167,.95)' : 'rgba(255,216,95,.85)'; ctx.lineWidth = 2.5; ctx.stroke();
    var saveHomeLabel = '回到首页保存进度';
    if (saveHomeSaving) {
      var dotN = Math.floor(Date.now() / 320) % 4, saveDots = '';
      for (var sdi = 0; sdi < dotN; sdi++) saveDots += '.';
      saveHomeLabel = '保存中' + saveDots;
    } else if (saveHomeArmed) saveHomeLabel = '保存完成。再点一次回首页';
    // [v305] 失败态：按钮就地变「没存好，点此重试」（橙红），再点＝重新保存，
    //   不再出现「文案写保存完成、提示写没存好」的自相矛盾。
    else if (cfg.pauseSaveHomeFailed) saveHomeLabel = '没存好，点此重试';
    ctx.textAlign = 'center'; ctx.fillStyle = saveHomeArmed ? '#b6ffcf' : (cfg.pauseSaveHomeFailed ? '#ffb3a7' : '#ffe690'); ctx.font = 'bold 18px ' + UI_FONT;
    ctx.fillText(saveHomeLabel, VIEW_W / 2, saveHomeBtn.y + BTN_H / 2 + 7);

    // 继续游戏（主按钮，同宽同高；图标在左、文字在右，互不重叠）
    roundRect(ctx, continueBtn.x, continueBtn.y, continueBtn.w, continueBtn.h, BTN_R);
    ctx.fillStyle = cfg.uiPressVisual === 'play' ? 'rgba(79,188,126,.88)' : 'rgba(50,151,103,.94)'; ctx.fill();
    ctx.strokeStyle = '#6ef0a7'; ctx.lineWidth = 3; ctx.stroke();
    if (!drawUiSpriteButton('play', continueBtn.x + 52, continueBtn.y + BTN_H / 2, 64, 44, cfg.uiPressVisual === 'play')) {
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(continueBtn.x + 38, continueBtn.y + BTN_H / 2 - 13); ctx.lineTo(continueBtn.x + 64, continueBtn.y + BTN_H / 2); ctx.lineTo(continueBtn.x + 38, continueBtn.y + BTN_H / 2 + 13); ctx.closePath(); ctx.fill();
    }
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px ' + UI_FONT;
    ctx.fillText('继续游戏', continueBtn.x + 142, continueBtn.y + BTN_H / 2 + 7);
  }


  function drawGoldenSkillOverlay() {
    var state = cfg.goldenSkillState || {};
    var originX = Number(state.originX) || VIEW_W * 0.5;
    var originY = Number(state.originY) || VIEW_H * 0.56;
    var targetX = Number(state.targetX);
    var targetY = Number(state.targetY);
    if (!isFinite(targetX)) targetX = originX;
    if (!isFinite(targetY)) targetY = originY + Math.max(96, Number(state.dockDistance) || 158);

    var phase = String(state.phase || 'ready');
    var lowering = phase === 'lowering';
    var aiming = phase === 'aiming';
    var dockProgress = aiming ? 1 : clamp(Number(state.dockProgress) || 0, 0, 1);
    var dockDistance = Math.max(96, Number(state.dockDistance) || Math.hypot(targetX - originX, targetY - originY) || 158);
    var aim = clamp(Number(state.aimAngle) || 0, -Math.PI / 4, Math.PI / 4);
    var power = clamp(Number(state.power) || 0, 0, 1);
    var armed = !!state.armed;

    // 第一步：按钮从起始位移到人物；第二步：按钮固定在人物，整组上方 UI 沿弧线反向调整。
    var controlX = aiming ? targetX : lerp(originX, targetX, dockProgress);
    var controlY = aiming ? targetY : lerp(originY, targetY, dockProgress);
    var launchDirX = Math.sin(aim);
    var launchDirY = -Math.cos(aim);
    var groupX = aiming ? targetX + launchDirX * dockDistance : originX;
    var groupY = aiming ? targetY + launchDirY * dockDistance : originY;

    var cancelSide = groupX > VIEW_W * 0.62 ? -1 : 1;
    var cancel = { x: groupX + cancelSide * 126, y: groupY + 104, r: 42 };
    var launch = { x: controlX, y: controlY, r: 66 };
    hotspots.goldenLaunch = launch;
    hotspots.goldenNone = cancel;

    ctx.fillStyle = 'rgba(0,0,0,.48)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // 步骤提示。
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 13px ' + UI_FONT;
    ctx.fillStyle = aiming ? '#fff3a3' : 'rgba(255,255,255,.82)';
    ctx.fillText(
      aiming ? '步骤 2 · 左右拖动调整方向，松手发射' : '步骤 1 · 向下拖动圆形，直到与角色重叠',
      clamp(groupX, 150, VIEW_W - 150),
      Math.max(94, groupY - 126)
    );
    ctx.restore();

    var headerTop = groupY - 82;
    var titleText = state.trigger === 'vertical' ? '垂吊救援' : '蕃薯救援';
    ctx.font = 'bold 26px ' + UI_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeText(titleText, groupX, headerTop);
    ctx.fillStyle = '#5ef58c';
    ctx.fillText(titleText, groupX, headerTop);

    var seconds = Math.max(0, Number(state.timer) || 0);
    if (!state.countdownLocked) {
      ctx.font = 'bold 22px ' + UI_NUM;
      ctx.fillStyle = seconds <= 1 ? '#ff91a8' : '#ffffff';
      ctx.fillText(seconds.toFixed(1) + 's', groupX, headerTop + 31);
    }

    // 弓形 UI：弧形弓身 + 两条弓弦，人物位置是固定锚点。
    ctx.save();
    var sideX = -launchDirY;
    var sideY = launchDirX;
    var bowHalf = aiming ? 44 : 36;
    var bowBend = aiming ? 30 : 22;
    var bowA = { x: groupX + sideX * bowHalf, y: groupY + sideY * bowHalf };
    var bowB = { x: groupX - sideX * bowHalf, y: groupY - sideY * bowHalf };
    var bendX = groupX + launchDirX * bowBend;
    var bendY = groupY + launchDirY * bowBend;

    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = 'rgba(255,216,95,.76)';
    ctx.shadowBlur = aiming ? 12 : 7;
    ctx.strokeStyle = aiming ? '#ffd85f' : 'rgba(255,216,95,.72)';
    ctx.lineWidth = aiming ? 5 : 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bowA.x, bowA.y);
    ctx.quadraticCurveTo(bendX, bendY, bowB.x, bowB.y);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = aiming ? 'rgba(255,255,255,.82)' : 'rgba(255,255,255,.55)';
    ctx.lineWidth = aiming ? 2.6 : 2;
    ctx.beginPath();
    ctx.moveTo(bowA.x, bowA.y);
    ctx.lineTo(controlX, controlY);
    ctx.lineTo(bowB.x, bowB.y);
    ctx.stroke();
    ctx.restore();

    // 第一步的下拉轨道与进度。
    if (!aiming) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,216,95,.48)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 8]);
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(targetX, targetY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(255,216,95,.16)';
      ctx.beginPath();
      ctx.arc(targetX, targetY, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,216,95,.64)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(targetX, targetY, 48, 0, Math.PI * 2);
      ctx.stroke();

      var pct = Math.round(dockProgress * 100);
      ctx.fillStyle = '#fff3a3';
      ctx.font = 'bold 12px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lowering ? ('靠近角色 ' + pct + '%') : '下拉到角色', targetX, targetY + 60);
      ctx.restore();
    }

    // 发射方向与轨迹预览，只在第二步出现。
    if (aiming) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,216,95,.96)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(targetX, targetY);
      ctx.lineTo(targetX + launchDirX * 82, targetY + launchDirY * 82);
      ctx.stroke();

      var arrowX = targetX + launchDirX * 90;
      var arrowY = targetY + launchDirY * 90;
      var arrowSideX = -launchDirY;
      var arrowSideY = launchDirX;
      ctx.fillStyle = '#ffd85f';
      ctx.beginPath();
      ctx.moveTo(arrowX, arrowY);
      ctx.lineTo(arrowX - launchDirX * 18 + arrowSideX * 9, arrowY - launchDirY * 18 + arrowSideY * 9);
      ctx.lineTo(arrowX - launchDirX * 18 - arrowSideX * 9, arrowY - launchDirY * 18 - arrowSideY * 9);
      ctx.closePath();
      ctx.fill();

      var previewSpeed = 9 + power * 8;
      for (var i = 1; i <= 8; i++) {
        var tt = i * 0.36;
        var px = targetX + launchDirX * previewSpeed * i * 3.2;
        var py = targetY + launchDirY * previewSpeed * i * 3.2 + 2.1 * tt * tt * 12;
        ctx.globalAlpha = 0.82 - i * 0.075;
        ctx.fillStyle = '#fff3a3';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.5, 6 - i * 0.38), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 圆形按钮：第一步跟随下拉；第二步锁定并覆盖人物位置，不再绘制重复角色。
    ctx.save();
    var fixedPulse = state.gestureActive ? 1 : (1 + Math.sin(nowSec() * 5) * 0.045);
    ctx.translate(controlX, controlY);
    ctx.scale(fixedPulse, fixedPulse);
    ctx.fillStyle = aiming ? 'rgba(7,18,27,.34)' : (state.gestureActive ? 'rgba(7,18,27,.82)' : 'rgba(255,216,95,.16)');
    ctx.strokeStyle = aiming ? '#ffffff' : '#ffd85f';
    ctx.lineWidth = aiming ? 4.5 : 4;
    ctx.shadowColor = aiming ? 'rgba(255,216,95,.82)' : 'rgba(255,216,95,.45)';
    ctx.shadowBlur = aiming ? 16 : 8;
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (!aiming) {
      drawSprite('idle', nowSec(), 0, 0, 0.76, false, 0);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lowering ? '继续下拉' : '按住下拉', 0, 50);
    } else {
      ctx.fillStyle = '#fff3a3';
      ctx.font = 'bold 12px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('角色已锁定', 0, 52);
    }
    ctx.restore();

    // 未操作时的手指动画只演示第一步。
    if (!state.gestureActive && !aiming) {
      var handCycle = (nowSec() % 1.8) / 1.8;
      var handMove;
      var handAlpha;
      if (handCycle < 0.18) {
        handMove = 0;
        handAlpha = handCycle / 0.18;
      } else if (handCycle < 0.34) {
        handMove = 0;
        handAlpha = 1;
      } else if (handCycle < 0.76) {
        var handT = (handCycle - 0.34) / 0.42;
        handT = handT * handT * (3 - 2 * handT);
        handMove = handT * Math.min(dockDistance * 0.82, 136);
        handAlpha = 1;
      } else {
        handMove = Math.min(dockDistance * 0.82, 136);
        handAlpha = Math.max(0, 1 - (handCycle - 0.76) / 0.24);
      }

      var fingerAsset = cfg.fingerPullDownAsset;
      if (fingerAsset && fingerAsset.ready) {
        ctx.save();
        ctx.globalAlpha = handAlpha * 0.94;
        // 素材带透明边距，纵向放大以避免手指 UI 显得扁平。
        var fingerW = 86, fingerH = 120;
        ctx.drawImage(fingerAsset.image, originX - fingerW * 0.5, originY + handMove - fingerH * 0.38, fingerW, fingerH);
        ctx.restore();
      }
    }

    ctx.save();
    ctx.fillStyle = state.selected === 'none' ? '#ff9baa' : 'rgba(8,20,30,.90)';
    ctx.beginPath();
    ctx.arc(cancel.x, cancel.y, cancel.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = state.selected === 'none' ? '#ffffff' : '#ff9baa';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px ' + UI_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('不使用', cancel.x, cancel.y);
    ctx.restore();

    ctx.textBaseline = 'alphabetic';
  }

  function drawGoldenSkillAdOverlay() {
    ctx.fillStyle = 'rgba(0,0,0,.52)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    roundRect(ctx, 94, VIEW_H / 2 - 80, VIEW_W - 188, 160, 24);
    ctx.fillStyle = 'rgba(8,18,26,.94)'; ctx.fill();
    ctx.drawImage(getFoodIcon('golden_sweet_potato', cfg.foodArtAssets), VIEW_W / 2 - 24, VIEW_H / 2 - 55, 48, 48);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText('等待广告选择…', VIEW_W / 2, VIEW_H / 2 + 28);
    ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '14px ' + UI_FONT;
    ctx.fillText('开发模式会自动模拟完整观看', VIEW_W / 2, VIEW_H / 2 + 56);
  }

  function drawRewardDialogOverlay() {
    var state = cfg.rewardDialog || {};
    if (!state.active) return;
    var mode = state.mode === 'play' ? 'play' : 'revive';
    var claimed = mode === 'revive' && !!state.claimed;
    var adAvailable = !claimed && !!state.adAvailable;
    var shareAvailable = !claimed && mode === 'revive' && !!state.shareAvailable;
    var energyAvailable = !claimed && mode === 'revive' && !!state.energyAvailable;
    var potatoAvailable = !claimed && mode === 'revive' && !!state.potatoAvailable;
    var potatoShortAdAvailable = !claimed && mode === 'revive' && !!state.potatoShortAdAvailable;
    var potatoLongAdAvailable = !claimed && mode === 'revive' && !!state.potatoLongAdAvailable;
    var freeReviveAvailable = !claimed && mode === 'revive' && !!state.freeReviveAvailable;
    var quotaLeft = Math.max(0, Math.round(Number(state.quotaLeft) || 0));
    var quotaPerLife = Math.max(1, Math.round(Number(state.quotaPerLife) || 3));
    // [v326] 每局主动复活剩余次数（core syncRewardDialogAvailability 下发）。
    var runRevivesCap = Math.max(1, Math.round(Number(state.runRevivesCap) || 3));
    var runRevivesLeft = Math.max(0, Math.round(Number(state.runRevivesLeft)));
    if (state.runRevivesLeft === undefined) runRevivesLeft = runRevivesCap;   // 旧快照兜底
    var runRevivesExhausted = mode === 'revive' && runRevivesLeft <= 0;
    var availablePlays = Math.max(0, Math.round(Number(state.availablePlays) || 0));
    var primaryAvailable = adAvailable || shareAvailable || potatoAvailable || potatoShortAdAvailable || potatoLongAdAvailable;
    var fallbackMode = mode === 'revive' && !primaryAvailable;
    var cardCount = (adAvailable ? 1 : 0) + (shareAvailable ? 1 : 0) + (energyAvailable ? 1 : 0)
      + (potatoAvailable ? 1 : 0) + (potatoShortAdAvailable ? 1 : 0) + (potatoLongAdAvailable ? 1 : 0)
      + (freeReviveAvailable ? 1 : 0);
    // 面板高度按实际内容动态计算，避免卡片/冷却/按钮重叠。
    // 头部区(徽章+标题+副标题+chips)≈228px；每个optionCard=88px+间距14px=102px；
    // 冷却区(仅revive)=72px+间距30px≈102px；取消按钮区≈106px（含底部留白）。
    // 冷却倒计时区：revive 恒有；play（次数不足）玩家必然已无次数、必然有冷却钟，同样预留，
    // 否则「或等待 20:00 自动恢复」这条路径玩家根本看不到。
    var reviveCooldownH = 102;
    var cancelAreaH = 106;
    var headerH = 228;
    var calculatedH = headerH + (cardCount * 102) + reviveCooldownH + cancelAreaH;
    // play 模式可能还有 fallback 提示区(~72px)，预留余量
    var panelH = claimed ? 520 : Math.max(480, Math.round(calculatedH) + (mode === 'play' ? 20 : 0));
    var panel = { x: 32, y: Math.round((VIEW_H - panelH) * 0.5), w: VIEW_W - 64, h: panelH };
    var pressed = String(cfg.uiPressVisual || '');
    hotspots.rewardAd = null;
    hotspots.rewardShare = null;
    hotspots.rewardEnergy = null;
    hotspots.rewardPotato = null;
    hotspots.rewardPotatoShortAd = null;
    hotspots.rewardPotatoLongAd = null;
    hotspots.rewardCooldown = null;
    hotspots.rewardFreeRevive = null;
    hotspots.rewardCancel = null;
    hotspots.rewardContinue = null;

    // [v237] 卡片文字自适应：在可用宽度内逐级缩字号（20→15 / 13→10），仍放不下才截断加省略号。
    //   旧实现把「看完短广告 → 回到落地状态 → 用 1 颗番薯弹射复活（不足自动补 1 颗）」这种长句
    //   原样 13px 画出去，右侧直接冲出卡片边界、压到下一张卡上，看起来像画面错位。
    function fitCardText(text, maxW, baseSize, minSize) {
      var raw = String(text == null ? '' : text);
      var size = Math.max(minSize, baseSize);
      while (size > minSize) {
        ctx.font = 'bold ' + size + 'px ' + UI_FONT;
        if (ctx.measureText(raw).width <= maxW) return { size: size, text: raw };
        size -= 1;
      }
      ctx.font = 'bold ' + minSize + 'px ' + UI_FONT;
      if (ctx.measureText(raw).width <= maxW) return { size: minSize, text: raw };
      var clipped = raw;
      while (clipped.length > 1 && ctx.measureText(clipped + '…').width > maxW) clipped = clipped.slice(0, clipped.length - 1);
      return { size: minSize, text: clipped + '…' };
    }
    function optionCard(id, y, accentA, accentB, iconKind, title, reward, badge) {
      var x = panel.x + 34, w = panel.w - 68, h = 88;
      var isPressed = pressed === id;
      if (isPressed) y += 4;
      var key = id === 'reward_ad' ? 'rewardAd'
        : (id === 'reward_share' ? 'rewardShare'
        : (id === 'reward_cooldown' ? 'rewardCooldown'
        : (id === 'reward_free_revive' ? 'rewardFreeRevive'
        : (id === 'reward_potato' ? 'rewardPotato'
        : (id === 'reward_potato_short_ad' ? 'rewardPotatoShortAd'
        : (id === 'reward_potato_long_ad' ? 'rewardPotatoLongAd' : 'rewardEnergy'))))));
      hotspots[key] = { x: x + w * 0.5, y: y + h * 0.5, w: w, h: h };
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.38)'; ctx.shadowBlur = isPressed ? 4 : 10; ctx.shadowOffsetY = isPressed ? 2 : 5;
      roundRect(ctx, x, y, w, h, 19);
      var grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, accentA); grad.addColorStop(1, accentB);
      ctx.fillStyle = grad; ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = 'rgba(255,255,255,.46)'; ctx.lineWidth = 2; ctx.stroke();

      var ix = x + 45, iy = y + h * 0.5;
      ctx.fillStyle = 'rgba(6,16,22,.30)'; ctx.beginPath(); ctx.arc(ix, iy, 27, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.72)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.fillStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (iconKind === 'ad') {
        roundRect(ctx, ix - 15, iy - 11, 30, 22, 5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ix - 4, iy - 7); ctx.lineTo(ix + 8, iy); ctx.lineTo(ix - 4, iy + 7); ctx.closePath(); ctx.fill();
      } else if (iconKind === 'share') {
        ctx.beginPath(); ctx.arc(ix - 11, iy + 7, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ix + 11, iy - 10, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ix + 13, iy + 13, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(ix - 6, iy + 4); ctx.lineTo(ix + 6, iy - 7); ctx.moveTo(ix - 6, iy + 9); ctx.lineTo(ix + 8, iy + 12); ctx.stroke();
      } else if (iconKind === 'potato') {
        // [V5.9.50] 番薯图标：椭圆番薯 + 两道切痕，配色金黄，与其他图标区分。
        ctx.beginPath(); ctx.ellipse(ix, iy + 1, 15, 11, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(120,58,10,.85)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(ix - 7, iy - 2); ctx.lineTo(ix - 2, iy + 4); ctx.moveTo(ix + 2, iy - 5); ctx.lineTo(ix + 7, iy + 1); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      } else {
        roundRect(ctx, ix - 16, iy - 12, 32, 24, 6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ix - 3, iy - 8); ctx.lineTo(ix + 6, iy - 8); ctx.lineTo(ix + 1, iy - 1); ctx.lineTo(ix + 8, iy - 1); ctx.lineTo(ix - 4, iy + 10); ctx.lineTo(ix, iy + 2); ctx.lineTo(ix - 7, iy + 2); ctx.closePath(); ctx.fill();
      }

      // [v237] 先量徽标宽度，标题在「徽标左侧」的剩余宽度内自适应，绝不压标、绝不溢出卡片。
      var bw = 0;
      if (badge) {
        ctx.font = 'bold 11px ' + UI_FONT;
        bw = Math.max(72, ctx.measureText(badge).width + 20);
      }
      var textX = x + 86;
      var textMaxW = Math.max(120, x + w - 14 - textX);
      var titleMaxW = bw ? Math.max(96, textMaxW - bw - 8) : textMaxW;
      var hasReward = String(reward == null ? '' : reward).replace(/\s+/g, '') !== '';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      var tf = fitCardText(title, titleMaxW, 20, 15);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + tf.size + 'px ' + UI_FONT;
      ctx.fillText(tf.text, textX, hasReward ? y + 31 : y + h * 0.5);
      if (hasReward) {
        var rf = fitCardText(reward, textMaxW, 13, 10);
        ctx.fillStyle = 'rgba(255,255,255,.84)'; ctx.font = 'bold ' + rf.size + 'px ' + UI_FONT;
        ctx.fillText(rf.text, textX, y + 61);
      }
      if (badge) {
        roundRect(ctx, x + w - bw - 12, y + 10, bw, 26, 13);
        ctx.fillStyle = 'rgba(5,15,20,.34)'; ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 11px ' + UI_FONT;
        ctx.textAlign = 'center'; ctx.fillText(badge, x + w - bw * 0.5 - 12, y + 23);
      }
      ctx.restore();
    }

    function statusChip(x, y, w, text, activeColor, dimmed) {
      roundRect(ctx, x, y - 15, w, 30, 15);
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill();
      ctx.fillStyle = dimmed ? 'rgba(255,255,255,.46)' : activeColor;
      ctx.font = 'bold 12px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w * 0.5, y);
    }

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    var vignette = ctx.createRadialGradient(VIEW_W * 0.5, VIEW_H * 0.45, 80, VIEW_W * 0.5, VIEW_H * 0.5, 560);
    vignette.addColorStop(0, 'rgba(27,70,68,.12)'); vignette.addColorStop(1, 'rgba(0,0,0,.38)');
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.shadowColor = 'rgba(0,0,0,.68)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 30);
    var panelGrad = ctx.createLinearGradient(panel.x, panel.y, panel.x, panel.y + panel.h);
    panelGrad.addColorStop(0, '#17333a'); panelGrad.addColorStop(0.25, '#10252d'); panelGrad.addColorStop(1, '#09171e');
    ctx.fillStyle = panelGrad; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#e1a834'; ctx.lineWidth = 4; ctx.stroke();
    roundRect(ctx, panel.x + 8, panel.y + 8, panel.w - 16, panel.h - 16, 24);
    ctx.strokeStyle = 'rgba(111,240,169,.28)'; ctx.lineWidth = 2; ctx.stroke();

    [panel.x + 22, panel.x + panel.w - 22].forEach(function(rx) {
      ctx.fillStyle = '#76501e'; ctx.beginPath(); ctx.arc(rx, panel.y + 22, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f4cc65'; ctx.beginPath(); ctx.arc(rx - 1, panel.y + 20, 2, 0, Math.PI * 2); ctx.fill();
    });

    // 徽章与标题拉开距离；阿蜥图使用 contain 绘制，不再用圆形裁切。
    var badgeX = VIEW_W * 0.5, badgeY = panel.y + 66, badgeR = 42;
    ctx.fillStyle = 'rgba(111,240,169,.14)'; ctx.beginPath(); ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2); ctx.fill();
    if (mode === 'revive' && cfg.dizzySprite && cfg.dizzySprite.ready) {
      var dc = cfg.dizzyConfig || { frameWidth: 247, frameHeight: 128 };
      ctx.drawImage(cfg.dizzySprite.image, 0, 0, Number(dc.frameWidth) || 247, Number(dc.frameHeight) || 128, badgeX - 42, badgeY - 22, 84, 44);
    } else {
      var badgeFood = getFoodIcon('golden_sweet_potato', cfg.foodArtAssets);
      if (badgeFood) ctx.drawImage(badgeFood, badgeX - 25, badgeY - 25, 50, 50);
      else drawSpriteFrame(0, badgeX, badgeY, 0.36, -0.08, null);
    }
    ctx.strokeStyle = '#6ef0a7'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2); ctx.stroke();

    if (claimed) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 27px ' + UI_FONT;
      ctx.fillText('黄金番薯已到账！', VIEW_W * 0.5, panel.y + 137);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px ' + UI_FONT;
      ctx.fillText((state.claimSource === 'share' ? '分享' : '广告') + '奖励领取成功', VIEW_W * 0.5, panel.y + 169);

      var pulse = 1 + Math.sin((cfg.nowSec ? cfg.nowSec() : 0) * 7) * 0.035;
      var foodIcon = getFoodIcon('golden_sweet_potato', cfg.foodArtAssets);
      ctx.save();
      ctx.translate(VIEW_W * 0.5, panel.y + 252); ctx.scale(pulse, pulse);
      ctx.shadowColor = 'rgba(255,216,95,.85)'; ctx.shadowBlur = 24;
      ctx.fillStyle = 'rgba(255,216,95,.12)'; ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.fill();
      if (foodIcon) ctx.drawImage(foodIcon, -43, -43, 86, 86);
      ctx.shadowBlur = 0;
      roundRect(ctx, 35, -52, 58, 30, 15); ctx.fillStyle = '#e98b22'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 17px ' + UI_FONT; ctx.fillText('+1', 64, -37);
      ctx.restore();

      ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = 'bold 14px ' + UI_FONT;
      ctx.fillText('持有数量  ' + Math.max(0, Number(state.rewardBefore) || 0) + '  →  ' + Math.max(0, Number(state.rewardAfter) || 0), VIEW_W * 0.5, panel.y + 329);
      ctx.fillStyle = 'rgba(255,255,255,.56)'; ctx.font = '12px ' + UI_FONT;
      ctx.fillText('按继续后进入黄金番薯技能，不会自动开局', VIEW_W * 0.5, panel.y + 357);

      var cont = { x: VIEW_W * 0.5, y: panel.y + 415, w: panel.w - 88, h: 58 };
      hotspots.rewardContinue = cont;
      if (pressed === 'reward_continue') cont.y += 4;
      roundRect(ctx, cont.x - cont.w * 0.5, cont.y - cont.h * 0.5, cont.w, cont.h, 18);
      var cgrad = ctx.createLinearGradient(cont.x - cont.w * 0.5, cont.y, cont.x + cont.w * 0.5, cont.y);
      cgrad.addColorStop(0, '#31b889'); cgrad.addColorStop(1, '#1e8791');
      ctx.fillStyle = cgrad; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px ' + UI_FONT;
      ctx.fillText('继续游戏', cont.x, cont.y + 1);
      ctx.fillStyle = 'rgba(255,255,255,.44)'; ctx.font = '11px ' + UI_FONT;
      ctx.fillText('继续后启动黄金番薯救援技能', VIEW_W * 0.5, panel.y + panel.h - 18);
      ctx.restore();
      return;
    }

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd85f'; ctx.font = 'bold 27px ' + UI_FONT;
    ctx.fillText(mode === 'revive' ? '阿蜥还能再战！' : '游戏次数不足', VIEW_W * 0.5, panel.y + 132);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px ' + UI_FONT;
    var subtitle = mode === 'revive'
      ? (runRevivesExhausted
        ? '本局主动复活已用完 · 等待冷却结束自动复活（之后恢复 ' + runRevivesCap + ' 次）'
        : '看广告 → 回到落地状态 → 用番薯弹射复活')
      : '看完广告获得 1 次，或等待冷却自动恢复';
    ctx.fillText(subtitle, VIEW_W * 0.5, panel.y + 164);

    var chipY = panel.y + 198;
    if (mode === 'revive') {
      // [v326] 状态条 4 格：番薯额度 / 库存 / 次数 / 本局复活剩余
      var chipGap = 8, chipX = panel.x + 34, chipW = (panel.w - 68 - chipGap * 3) / 4;
      statusChip(chipX, chipY, chipW, '番薯额度 ' + quotaLeft + '/' + quotaPerLife, '#ffd45e', quotaLeft <= 0);
      statusChip(chipX + (chipW + chipGap), chipY, chipW, '库存 ' + Math.max(0, Math.round(Number(state.potatoBank) || 0)) + ' 颗', '#6ef0a7', (Number(state.potatoBank) || 0) <= 0);
      statusChip(chipX + (chipW + chipGap) * 2, chipY, chipW, '次数 ' + availablePlays, '#84d9ff', availablePlays <= 0);
      statusChip(chipX + (chipW + chipGap) * 3, chipY, chipW, '本局复活 ' + runRevivesLeft + '/' + runRevivesCap, '#ffb27a', runRevivesExhausted);
    } else {
      var playChipW = (panel.w - 76) * 0.5;
      statusChip(panel.x + 34, chipY, playChipW, adAvailable ? '广告可用' : '广告不可用', '#ffcf57', !adAvailable);
      statusChip(panel.x + 42 + playChipW, chipY, playChipW, '当前次数 ' + availablePlays, '#84d9ff', availablePlays <= 0);
    }

    var y = panel.y + 228;
    // [V5.9.51] 复活必须先看广告 → 恢复落地状态 → 用 1 颗番薯弹射复活；短广告不赠送、库存=0 走长广告送 1 颗。
    //   局内落地 10 秒窗口的番薯救援直接扣格（applyGoldenSkill），不在此弹窗。
    if (potatoShortAdAvailable) {
      // [v237] 用户要求：「看短广告」卡片下面那行说明小字去掉，只留标题 + 右上角标签。
      optionCard('reward_potato_short_ad', y, '#d98f1b', '#b85a16', 'ad',
        '看短广告 · 用番薯复活',
        '',
        '复活主路径');
      y += 102;
    }
    if (potatoLongAdAvailable) {
      optionCard('reward_potato_long_ad', y, '#c2431f', '#8c2f18', 'potato',
        '看广告领 1 颗 · 弹射复活',
        '番薯已用完 · 看完整广告送 1 颗 → 回到落地状态弹射',
        '唯一出口');
      y += 102;
    }
    if (adAvailable) {
      optionCard('reward_ad', y, '#f6b731', '#d86a1e', 'ad', mode === 'revive' ? '看广告复活' : '看广告获得 1 次', mode === 'revive' ? '领取 +1 条命与 +1 个黄金番薯' : '完整观看后立即开始游戏', mode === 'revive' ? '可重复使用' : '可重复使用');
      y += 102;
    }
    if (shareAvailable) {
      optionCard('reward_share', y, '#29b987', '#18788f', 'share', '分享给微信好友 / 群', '返回后原地复活 +1 黄金番薯 · 勿选文件传输助手', mode === 'revive' ? '今日剩余 ' + state.shareRemaining + '/' + state.shareMax + ' 次' : '每日限 3 次');
      y += 102;
    }
    if (energyAvailable && !state.cooldownText) {
      optionCard('reward_energy', y, '#3689b5', '#3154a2', 'energy', '消耗 1 次游戏机会', '立即复活 +1 条命，不赠送黄金番薯', '剩余 ' + availablePlays + ' 次');
      y += 102;
    }
    if (mode === 'revive' || mode === 'play') {
      // 冷却 20 分钟已自动启动（开窗即计时），此处只读显示倒计时，无按钮
      roundRect(ctx, panel.x + 34, y, panel.w - 68, 72, 18);
      ctx.fillStyle = 'rgba(124,111,214,.14)'; ctx.fill();
      ctx.strokeStyle = 'rgba(124,111,214,.45)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#c9b8ff'; ctx.font = 'bold 16px ' + UI_FONT;
      var cdLabel = state.cooldownText
        ? ((mode === 'play' ? '或等待 ' : '冷却中 ') + state.cooldownText)
        : '冷却启动中…';
      ctx.fillText(cdLabel, VIEW_W * 0.5, y + 27);
      ctx.fillStyle = 'rgba(255,255,255,.50)'; ctx.font = '12px ' + UI_FONT;
      ctx.fillText(mode === 'play' ? '到时自动恢复 1 次（可返回首页等待，右上角有倒计时）' : '到时自动复活 +1 命（可返回首页等待）', VIEW_W * 0.5, y + 50);
      y += 102;
    }
    if (freeReviveAvailable) {
      y += 0;
    }
    if (mode === 'revive' && fallbackMode && !energyAvailable) {
      y += 0;
    } else if (mode === 'play' && !adAvailable) {
      y += 0;
    }

    var cancel = { x: VIEW_W * 0.5, y: panel.y + panel.h - 62, w: panel.w - 88, h: 50 };
    hotspots.rewardCancel = cancel;
    if (pressed === 'reward_cancel') cancel.y += 4;
    roundRect(ctx, cancel.x - cancel.w * 0.5, cancel.y - cancel.h * 0.5, cancel.w, cancel.h, 16);
    var safeReturn = mode === 'play' || fallbackMode;
    ctx.fillStyle = safeReturn ? 'rgba(57,101,88,.34)' : 'rgba(145,63,54,.32)'; ctx.fill();
    ctx.strokeStyle = safeReturn ? 'rgba(110,240,167,.62)' : 'rgba(255,137,116,.64)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px ' + UI_FONT;
    var cancelText = mode === 'play' ? '返回首页' : (fallbackMode ? '返回首页（保留本局分数）' : '放弃复活（本局分数不计入）');
    ctx.fillText(cancelText, cancel.x, cancel.y + 1);

    if (state.busy || state.message) {
      ctx.fillStyle = state.busy ? '#ffe68a' : '#ffb6a6'; ctx.font = 'bold 12px ' + UI_FONT;
      ctx.fillText(String(state.message || '稍等，马上就好…'), VIEW_W * 0.5, cancel.y - 34);
    }

    ctx.fillStyle = 'rgba(255,255,255,.44)'; ctx.font = '11px ' + UI_FONT;
    ctx.fillText(mode === 'revive' ? '每命 3 格番薯 · 用尽看短广告复活（主路径）· 冷却自动复活兜底' : '今日仅 1 次游戏机会（含 1 命）', VIEW_W * 0.5, panel.y + panel.h - 17);
    ctx.restore();
  }

  function drawDeathOverlay() {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.52)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    var hearts = Math.max(0, Math.round(Number(cfg.runStats && cfg.runStats.hearts) || 0));
    var assets = cfg.overlayUiAssets || {};
    var art = hearts <= 1 ? assets.deathOneLife : assets.deathTwoLives;

    // 原始美术为 1254 x 1254 透明 PNG；完整等比缩放，不重新绘制木框和生命状态。
    var panelW = Math.min(VIEW_W - 30, 680);
    var panelH = panelW;
    var panelX = (VIEW_W - panelW) * 0.5;
    var panelY = Math.max(72, (VIEW_H - panelH) * 0.45);
    var pressed = cfg.uiPressVisual === 'play';

    if (art && art.ready) {
      ctx.drawImage(art.image, panelX, panelY, panelW, panelH);

      // 木板中央动态写入本局累计分数。字号会自动缩小，保证不超过木板范围。
      var sx = panelW / 1254;
      var sy = panelH / 1254;
      var score = String(Math.max(0, Math.round(Number(cfg.runStats && cfg.runStats.score) || 0)));
      var label = '本局累计 ';
      var boardCenterX = panelX + 627 * sx;
      var boardCenterY = panelY + 760 * sy;
      var maxTextW = 610 * sx;
      var fontSize = Math.max(18, Math.round(58 * sx));
      var labelW, scoreW, totalW;
      do {
        ctx.font = 'bold ' + fontSize + 'px ' + UI_FONT;
        labelW = ctx.measureText(label).width;
        ctx.font = 'bold ' + fontSize + 'px ' + UI_NUM;
        scoreW = ctx.measureText(score).width;
        totalW = labelW + scoreW;
        if (totalW <= maxTextW || fontSize <= 18) break;
        fontSize -= 2;
      } while (fontSize > 18);

      var textX = boardCenterX - totalW * 0.5;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.font = 'bold ' + fontSize + 'px ' + UI_FONT;
      ctx.lineWidth = Math.max(2, 5 * sx);
      ctx.strokeStyle = '#2f1607';
      ctx.fillStyle = '#ffffff';
      ctx.strokeText(label, textX, boardCenterY);
      ctx.fillText(label, textX, boardCenterY);
      ctx.font = 'bold ' + fontSize + 'px ' + UI_NUM;
      ctx.strokeStyle = '#2f1607';
      ctx.fillStyle = '#ffd11a';
      ctx.strokeText(score, textX + labelW, boardCenterY);
      ctx.fillText(score, textX + labelW, boardCenterY);

      // 播放按钮真实热区，对应素材内黄色按钮。
      var btnLeft = panelX + 395 * sx;
      var btnTop = panelY + 850 * sy;
      var btnW = 464 * sx;
      var btnH = 176 * sy;
      hotspots.play = {
        x: btnLeft + btnW * 0.5,
        y: btnTop + btnH * 0.5,
        w: btnW,
        h: btnH,
        r: btnW * 0.5
      };

      if (pressed) {
        // 按下时增加内阴影，并把按钮本体向下移动，模拟实体按键被压入。
        ctx.save();
        roundRect(ctx, btnLeft + 5 * sx, btnTop + 10 * sy, btnW - 10 * sx, btnH - 6 * sy, 22 * sx);
        ctx.fillStyle = 'rgba(38,18,3,.36)';
        ctx.fill();
        ctx.globalAlpha = 0.98;
        ctx.drawImage(
          art.image,
          395, 850, 464, 176,
          btnLeft, btnTop + 10 * sy, btnW, btnH
        );
        roundRect(ctx, btnLeft + 4 * sx, btnTop + 8 * sy, btnW - 8 * sx, btnH - 6 * sy, 22 * sx);
        ctx.fillStyle = 'rgba(72,35,4,.14)';
        ctx.fill();
        ctx.restore();
      }
    } else {
      // 资源尚未完成时的轻量后备，避免出现空白。
      roundRect(ctx, 74, VIEW_H * 0.34, VIEW_W - 148, 310, 26);
      ctx.fillStyle = '#17191b';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#9a571c';
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px ' + UI_FONT;
      ctx.fillText('失去一条命', VIEW_W / 2, VIEW_H * 0.34 + 72);
      ctx.font = 'bold 20px ' + UI_FONT;
      ctx.fillText('本局累计 ' + Math.max(0, Math.round(Number(cfg.runStats && cfg.runStats.score) || 0)), VIEW_W / 2, VIEW_H * 0.34 + 160);
      hotspots.play = { x: VIEW_W / 2, y: VIEW_H * 0.34 + 245, w: 190, h: 86, r: 95 };
      drawUiSpriteButton('play', hotspots.play.x, hotspots.play.y, hotspots.play.w, hotspots.play.h, pressed);
    }
    ctx.restore();
  }

  function drawStatRow(x, y, color, icon, value) {
    ctx.fillStyle = color;
    ctx.font = 'bold 24px ' + UI_FONT;
    ctx.textAlign = 'left';
    ctx.fillText(icon, x, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px ' + UI_NUM;
    var str = String(Math.max(0, Math.round(Number(value) || 0)));
    while (str.length < 4) str = '0' + str;
    ctx.fillText(str, x + 42, y + 2);
  }

  // 2026-10-10 每日过关飘字：play_run 任务 +1 到账时在结算画面底部弹出两行金色横幅。
  // 由 core 的 activatePlayRewardBanner() 触发，持续约 6 秒自动淡出。
  function drawPlayRewardBanner() {
    var b = cfg.playRewardBanner;
    if (!b || !b.active) return;
    var now = Date.now();
    if (now >= (b.until || 0)) { b.active = false; return; }
    var fadeIn = clamp((now - (b.startedAt || now)) / 320, 0, 1);
    var fadeOut = clamp(((b.until || now) - now) / 480, 0, 1);
    var alpha = Math.min(fadeIn, fadeOut);
    if (alpha <= 0) return;
    var cx = VIEW_W * 0.5;
    var cy = VIEW_H - 34;
    var pop = 0.92 + 0.08 * easeOutBack(fadeIn);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    roundRect(ctx, -112, -27, 224, 54, 18);
    ctx.fillStyle = 'rgba(24,16,4,.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,64,.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd95c';
    ctx.font = 'bold 20px ' + UI_FONT;
    ctx.fillText('每日游戏完成', 0, -12);
    ctx.fillStyle = '#fff6d8';
    ctx.font = 'bold 16px ' + UI_FONT;
    ctx.fillText('赠送1颗番薯', 0, 13);
    ctx.restore();
  }

  // 2026-10-10：番薯奖励彩带特效（计分/结算页）。每张奖励横幅激活时喷一发彩带，
  // 用绝对时间驱动（不依赖 render dt），screen 空间绘制，自动随寿命消散。
  var scoreConfetti = [];
  var _confettiBannerStart = 0;
  var CONFETTI_COLORS = ['#ff5c8a', '#ffd95c', '#6ef0a7', '#5cc8ff', '#c08aff', '#ff9a6b', '#ff6f79'];
  function spawnScoreConfetti(now) {
    scoreConfetti = [];
    var n = 52;
    for (var i = 0; i < n; i++) {
      var ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;
      var spd = 220 + Math.random() * 360;
      scoreConfetti.push({
        x0: VIEW_W * 0.5 + (Math.random() - 0.5) * 140,
        y0: VIEW_H * 0.40 + (Math.random() - 0.5) * 30,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        rot: Math.random() * Math.PI * 2,
        rotV: (Math.random() - 0.5) * 11,
        size: 5 + Math.random() * 7,
        color: CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0],
        bornAt: now,
        life: 1.5 + Math.random() * 0.9,
        sway: Math.random() * Math.PI * 2
      });
    }
  }
  function maybeSpawnScoreConfetti() {
    var b = cfg.playRewardBanner;
    if (b && b.active && Number(b.startedAt) !== Number(_confettiBannerStart)) {
      _confettiBannerStart = Number(b.startedAt) || 0;
      spawnScoreConfetti(Date.now());
    }
  }
  function updateAndDrawScoreConfetti(now) {
    if (!scoreConfetti.length) return;
    var alive = [];
    ctx.save();
    for (var i = 0; i < scoreConfetti.length; i++) {
      var p = scoreConfetti[i];
      var age = (now - p.bornAt) / 1000;
      if (age < 0 || age >= p.life) continue;
      var x = p.x0 + p.vx * age + Math.sin(p.sway + age * 6) * 34 * age;
      var y = p.y0 + p.vy * age + 0.5 * 540 * age * age; // 重力
      var rot = p.rot + p.rotV * age;
      var a = 1 - age / p.life;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
      ctx.restore();
      alive.push(p);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    scoreConfetti = alive;
  }

  // 2026-10-10 切换皮肤弹层：可爱圆体、画面顶部 1/3、黄色半透明、无外框。
  // 出现后停留 holdMs(1s)，随后在 riseMs(1s) 内向上移动并淡出。由 core 的 activateSkinSwitchBanner 触发。
  // 字体优先「圆体」系（Yuanti SC / 华文圆体），偏可爱风格；无圆体时回退黑体。
  var SKIN_BANNER_FONT = 'bold 24px "Yuanti SC","YuanTi SC","Hiragino Sans GB","PingFang SC","Microsoft YaHei",sans-serif';
  function drawSkinSwitchBanner() {
    var b = cfg.skinSwitchBanner;
    if (!b || !b.active) return;
    var now = Date.now();
    var t = now - (b.startedAt || now);
    var total = (b.holdMs || 1000) + (b.riseMs || 1000);
    if (t < 0 || t >= total) { b.active = false; return; }
    var hold = b.holdMs || 1000;
    var rise = b.riseMs || 1000;
    // 停留阶段：满透明度；上浮阶段：线性淡出 + 上移。
    var fade, dy;
    if (t <= hold) { fade = 1; dy = 0; }
    else {
      var k = (t - hold) / rise;
      fade = Math.max(0, 1 - k);
      dy = -(b.riseDist || 70) * k;
    }
    if (fade <= 0) { b.active = false; return; }
    var cx = VIEW_W * 0.5;
    var cy = VIEW_H / 3 + dy; // 顶部 1/3 处
    ctx.save();
    ctx.globalAlpha = 0.82 * fade;   // 半透明
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d98a00';        // 深黄色
    ctx.font = SKIN_BANNER_FONT;
    ctx.fillText(b.text, cx, cy);     // 无外框、无描边
    ctx.restore();
  }

  function drawGameOverOverlay() {
    maybeSpawnScoreConfetti();
    var state = cfg.gameOverState || { timer: 0, hold: 3 };
    var hold = Math.max(0, Number(state.hold) || 3);
    var timer = Math.max(0, Number(state.timer) || 0);
    var art = cfg.overlayUiAssets && cfg.overlayUiAssets.gameOver;
    var panel = { x: 28, y: 104, w: VIEW_W - 56, h: (VIEW_W - 56) * 760 / 611 };
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.50)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (art && art.ready) ctx.drawImage(art.image, panel.x, panel.y, panel.w, panel.h);
    else { roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 24); ctx.fillStyle = '#7b4319'; ctx.fill(); }
    var sx = panel.w / 611, sy = panel.h / 760;
    function px(v) { return panel.x + v * sx; }
    function py(v) { return panel.y + v * sy; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, 5 * sx); ctx.strokeStyle = '#6d241d'; ctx.fillStyle = '#ff6f79';
    ctx.font = 'bold ' + Math.round(70 * sx) + 'px ' + UI_NUM;
    var scoreText = String(Math.max(0, Number(cfg.runStats.score) || 0));
    ctx.strokeText(scoreText, px(306), py(314)); ctx.fillText(scoreText, px(306), py(314));
    ctx.lineWidth = Math.max(2, 4 * sx); ctx.strokeStyle = '#18572b'; ctx.fillStyle = '#62d665';
    ctx.font = 'bold ' + Math.round(42 * sx) + 'px ' + UI_NUM;
    var bestText = String(Math.max(0, Number(cfg.progress.bestScore) || 0));
    ctx.strokeText(bestText, px(306), py(414)); ctx.fillText(bestText, px(306), py(414));
    var rankBtn = { x: px(306), y: py(508), w: 390 * sx, h: 76 * sy };
    var restartBtn = { x: px(306), y: py(602), w: 390 * sx, h: 76 * sy };
    var homeBtn = { x: px(306), y: py(691), w: 390 * sx, h: 76 * sy };
    hotspots.gameOverLeaderboard = rankBtn; hotspots.gameOverRestart = restartBtn; hotspots.gameOverHome = homeBtn;
    // [2026-12-08 游戏圈推荐] 破纪录结算页在「最高分」与「排行榜」之间自绘一枚金色推荐按钮，
    // 不触碰贴图上的三个原生按钮位置。仅在破纪录 + 组件可用 + 未冷却时显示。
    var recView = cfg.recommendView || {};
    var recBtn = null;
    if (state.recommendEligible && recView.apiReady && !recView.cooling) {
      recBtn = { x: px(306), y: py(468), w: 340 * sx, h: 62 * sy };
      hotspots.gameOverRecommend = recBtn;
      ctx.save();
      roundRect(ctx, recBtn.x - recBtn.w / 2, recBtn.y - recBtn.h / 2, recBtn.w, recBtn.h, 16 * sx);
      ctx.fillStyle = '#ffcf4d'; ctx.fill();
      ctx.lineWidth = Math.max(2, 3 * sx); ctx.strokeStyle = '#a35c00'; ctx.stroke();
      ctx.fillStyle = '#6b3405'; ctx.font = 'bold ' + Math.round(30 * sx) + 'px ' + UI_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('推荐游戏 +10番薯', recBtn.x, recBtn.y + 1);
      ctx.restore();
    } else {
      hotspots.gameOverRecommend = null;
    }
    var remain = Math.max(0, Math.ceil(hold - timer));
    ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.strokeStyle = 'rgba(70,35,12,.92)'; ctx.lineWidth = 3;
    ctx.font = 'bold 13px ' + UI_FONT;
    var hint = timer < hold ? (remain + ' 秒后自动开启排行榜') : '排行榜开启中…';
    var hintY = Math.min(VIEW_H - 24, panel.y + panel.h + 18);
    ctx.strokeText(hint, VIEW_W / 2, hintY); ctx.fillText(hint, VIEW_W / 2, hintY);
    drawPlayRewardBanner();
    updateAndDrawScoreConfetti(Date.now());
    ctx.restore();
  }

  function drawSlowmoOverlay() {
    var g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, 'rgba(255,255,255,.04)');
    g.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (cfg.isTutorialStage()) {
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(VIEW_W / 2 - 28, 112); ctx.lineTo(VIEW_W / 2 - 8, 132); ctx.lineTo(VIEW_W / 2 + 34, 88); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.86)';
      ctx.font = 'bold 24px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('CLEAR!', VIEW_W / 2, 112);
    }
  }

  function drawTutorialStageSummary() {
    var tasks = Array.isArray(cfg.tutorialStageTasks) ? cfg.tutorialStageTasks : [];
    var n = Math.max(1, tasks.length);

    // 统一排版：面板垂直居中、上下内边距收紧；每个任务只保留一行大字标题；按钮与卡片/文字保持一行间隔。
    var PANEL_PAD_X = 48;
    var PANEL_PAD_Y = 16;        // 上下内边距收紧，减少无意义留白
    var TITLE_BASELINE = 32;     // 标题基线相对面板顶部内边距（标题顶部贴内顶）
    var SUBTITLE_BASELINE = 18;  // 副标题相对标题
    var HEADER_GAP = 16;         // 副标题到第一个卡片的距离
    var TASK_CARD_H = 54;        // 单行标题卡片高度
    var TASK_GAP = 12;           // 卡片默认间距
    var BTN_W = 154, BTN_H = 88; // 与 drawReplayIcon/drawNextIcon 内部精灵图尺寸一致
    var BTN_GAP = 32;            // 两个按钮之间的水平间距
    var BTN_TOP_GAP = 18;        // 最后一个卡片底部到按钮顶部（约一行间隔）
    var FOOTER_TEXT_H = 74;      // 按钮中心到面板底部内边距的距离（含按钮半径+两行文字，英文几乎贴底）

    var taskGap = TASK_GAP;
    if (n >= 5) taskGap = 8;     // 任务多时略压缩间距

    var taskAreaH = n * TASK_CARD_H + (n - 1) * taskGap;
    var contentH = TITLE_BASELINE + SUBTITLE_BASELINE + HEADER_GAP + taskAreaH + BTN_TOP_GAP + BTN_H / 2 + FOOTER_TEXT_H;
    var panelH = contentH + PANEL_PAD_Y * 2;
    var PANEL_TOP = Math.max(48, (VIEW_H - panelH) / 2);

    var titleY = PANEL_TOP + PANEL_PAD_Y + TITLE_BASELINE;
    var subtitleY = titleY + SUBTITLE_BASELINE;
    var taskTop = subtitleY + HEADER_GAP;
    var btnY = taskTop + taskAreaH + BTN_TOP_GAP + BTN_H / 2; // 按钮中心 y

    ctx.fillStyle = 'rgba(0,0,0,.66)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    roundRect(ctx, PANEL_PAD_X, PANEL_TOP, VIEW_W - PANEL_PAD_X * 2, panelH, 28);
    ctx.fillStyle = 'rgba(8,14,24,.97)'; ctx.fill();
    ctx.strokeStyle = 'rgba(110,240,167,.54)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#6ef0a7'; ctx.font = 'bold 32px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText('教学关完成', VIEW_W / 2, titleY);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '13px ' + UI_FONT;
    ctx.fillText(String((cfg.runtimeLevel && cfg.runtimeLevel.name) || 'T') + ' · 本关学习重点', VIEW_W / 2, subtitleY);

    for (var i = 0; i < n; i++) {
      var task = tasks[i] || {};
      var cardY = taskTop + i * (TASK_CARD_H + taskGap);
      var cy = cardY + TASK_CARD_H * 0.5;
      roundRect(ctx, PANEL_PAD_X + 16, cardY, VIEW_W - (PANEL_PAD_X + 16) * 2, TASK_CARD_H, 16);
      ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffd85f'; ctx.beginPath(); ctx.arc(PANEL_PAD_X + 48, cy, 19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#152033'; ctx.font = 'bold 16px ' + UI_NUM; ctx.textAlign = 'center';
      ctx.fillText(String(task.no || (i + 1)), PANEL_PAD_X + 48, cy + 5);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 18px ' + UI_FONT; ctx.textAlign = 'left';
      ctx.fillText(String(task.title || ''), PANEL_PAD_X + 82, cy + 6);
    }

    var replay = { x: VIEW_W / 2 - (BTN_W + BTN_GAP) / 2, y: btnY, w: BTN_W, h: BTN_H, r: BTN_H / 2 };
    var next = { x: VIEW_W / 2 + (BTN_W + BTN_GAP) / 2, y: btnY, w: BTN_W, h: BTN_H, r: BTN_H / 2 };
    hotspots.replay = replay; hotspots.nextLevel = next;
    drawReplayIcon(replay.x, replay.y, replay.r);
    drawNextIcon(next.x, next.y, next.r);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 15px ' + UI_FONT; ctx.textAlign = 'center';
    ctx.fillText('重新开始', replay.x, btnY + 56);
    ctx.fillText('下一关', next.x, btnY + 56);
    ctx.fillStyle = 'rgba(255,255,255,.44)'; ctx.font = '11px ' + UI_FONT;
    ctx.fillText('RESTART', replay.x, btnY + 74);
    ctx.fillText('NEXT', next.x, btnY + 74);
  }

  function drawScoreTallyLaurelFallback(cx, cy, side, progress) {
    progress = clamp(progress, 0, 1);
    if (progress <= 0) return;
    var p = easeOutBack(progress);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(side * p, p);
    ctx.rotate(-0.18);
    ctx.strokeStyle = '#d99a22';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.quadraticCurveTo(18, 8, 38, -26);
    ctx.stroke();
    for (var i = 0; i < 6; i++) {
      var t = i / 5;
      var bx = 5 + t * 31;
      var by = 22 - t * 47;
      var a = -0.74 + t * 0.25;
      var leafScale = 0.72 + t * 0.22;
      var leafGrad = ctx.createLinearGradient(bx - 8, by - 7, bx + 8, by + 7);
      leafGrad.addColorStop(0, '#fff2a0');
      leafGrad.addColorStop(0.48, '#ffc64d');
      leafGrad.addColorStop(1, '#a86308');
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(a);
      ctx.scale(leafScale, leafScale);
      ctx.fillStyle = leafGrad;
      ctx.strokeStyle = '#784109';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(bx - 2, by + 8);
      ctx.rotate(a + 1.12);
      ctx.scale(leafScale * 0.92, leafScale * 0.92);
      ctx.fillStyle = leafGrad;
      ctx.strokeStyle = '#784109';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawScoreTallyLaurel(cx, cy, side, progress) {
    progress = clamp(progress, 0, 1);
    if (progress <= 0) return;
    var ui = cfg.scoreTallyUiAssets || {};
    var asset = side < 0 ? ui.laurelLeft : ui.laurelRight;
    if (asset && asset.ready && asset.image) {
      var p = easeOutBack(progress);
      var turn = (1 - progress) * (side < 0 ? -0.18 : 0.18);
      var w = 70;
      var h = 80;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(p, p);
      ctx.rotate(turn);
      ctx.globalAlpha = clamp(progress * 1.35, 0, 1);
      ctx.imageSmoothingEnabled = true;
      ctx.shadowColor = 'rgba(255,185,45,.52)';
      ctx.shadowBlur = 8 * clamp((progress - 0.2) / 0.8, 0, 1);
      ctx.drawImage(asset.image, -w / 2, -h / 2, w, h);
      ctx.restore();
      return;
    }
    drawScoreTallyLaurelFallback(cx, cy, side, progress);
  }

  function drawScoreTallySparkle(x, y, size, alpha) {
    alpha = clamp(alpha, 0, 1);
    if (alpha <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff6b2';
    ctx.shadowColor = '#ffd85f';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.22, -size * 0.22);
    ctx.lineTo(size, 0);
    ctx.lineTo(size * 0.22, size * 0.22);
    ctx.lineTo(0, size);
    ctx.lineTo(-size * 0.22, size * 0.22);
    ctx.lineTo(-size, 0);
    ctx.lineTo(-size * 0.22, -size * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawScoreTallyTitle(timer) {
    var flipP = easeOutBack(clamp(timer / 0.58, 0, 1));
    var settle = clamp((timer - 0.46) / 0.28, 0, 1);
    var scaleY = Math.max(0.06, flipP);
    var skew = (1 - clamp(timer / 0.58, 0, 1)) * -0.22;
    var laurelP = clamp((timer - 0.12) / 0.48, 0, 1);

    drawScoreTallyLaurel(VIEW_W / 2 - 108, 89, -1, laurelP);
    drawScoreTallyLaurel(VIEW_W / 2 + 108, 89, 1, laurelP);

    ctx.save();
    ctx.translate(VIEW_W / 2, 94);
    ctx.transform(1, 0, skew, scaleY, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 31px ' + UI_FONT;
    for (var d = 7; d >= 2; d--) {
      ctx.fillStyle = d > 4 ? '#67300a' : '#a95408';
      ctx.fillText('过关计分板', d * 0.22, d * 0.55);
    }
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#44210a';
    ctx.strokeText('过关计分板', 0, 0);
    var titleGrad = ctx.createLinearGradient(0, -18, 0, 18);
    titleGrad.addColorStop(0, '#fff8c9');
    titleGrad.addColorStop(0.30, '#ffe36e');
    titleGrad.addColorStop(0.66, '#ffb321');
    titleGrad.addColorStop(1, '#d56a08');
    ctx.fillStyle = titleGrad;
    ctx.shadowColor = 'rgba(255,184,33,.70)';
    ctx.shadowBlur = 10 * settle;
    ctx.fillText('过关计分板', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,225,118,' + (0.34 + 0.46 * settle) + ')';
    ctx.font = 'bold 10px ' + UI_FONT;
    ctx.fillText('SCORE TALLY', VIEW_W / 2, 123);
    var pulse = (Math.sin(nowSec() * 5.5) + 1) * 0.5;
    drawScoreTallySparkle(VIEW_W / 2 + 72, 68, 5 + pulse * 2, settle * (0.45 + pulse * 0.55));
    drawScoreTallySparkle(VIEW_W / 2 - 67, 115, 3.5 + (1 - pulse) * 1.5, settle * 0.72);
    ctx.restore();
  }

  function drawScoreTallyIconFallback(item, index, x, y, progress) {
    progress = clamp(progress, 0, 1);
    if (progress <= 0) return;
    var pop = easeOutBack(progress);
    var flipX = Math.max(0.08, Math.sin(progress * Math.PI * 0.5));
    var isPenalty = !!item.penalty;
    var isTotal = !!item.total;
    var iconName = String(item.icon || ['food','flight','tongue','height','difficulty','time','crow','fart','total'][index] || 'star');
    var r = isTotal ? 19 : 17;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flipX * pop, pop);
    ctx.rotate((1 - progress) * -0.32);

    ctx.fillStyle = 'rgba(0,0,0,.42)';
    ctx.beginPath();
    ctx.arc(0, 3, r + 3, 0, Math.PI * 2);
    ctx.fill();
    var badge = ctx.createRadialGradient(-5, -7, 2, 0, 0, r + 4);
    badge.addColorStop(0, isTotal ? '#237947' : (isPenalty ? '#60252b' : '#17365d'));
    badge.addColorStop(1, isTotal ? '#0b2f1e' : (isPenalty ? '#241017' : '#071526'));
    ctx.fillStyle = badge;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isTotal ? '#6ef0a7' : (isPenalty ? '#ff786f' : '#eab33b');
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (iconName === 'food') {
      var kinds = (cfg.runStats && cfg.runStats.collectedFoodKinds) || [];
      var foodKind = kinds.length ? kinds[0] : 'pineapple_cake';
      var foodIcon = getFoodIcon(foodKind, cfg.foodArtAssets);
      if (foodIcon) ctx.drawImage(foodIcon, -14, -14, 28, 28);
    } else if (iconName === 'flight') {
      ctx.fillStyle = '#f5f7ff';
      ctx.strokeStyle = '#5f88c9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-12, 2); ctx.lineTo(12, -7); ctx.lineTo(5, 1); ctx.lineTo(12, 7); ctx.lineTo(-12, 2); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8bd8ff'; ctx.fillRect(-8, 0, 11, 3);
    } else if (iconName === 'tongue') {
      ctx.fillStyle = '#fff4ef';
      ctx.beginPath(); ctx.ellipse(0, -3, 12, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff5b83';
      ctx.beginPath(); ctx.ellipse(0, 5, 6, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#a91f47'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(0, 11); ctx.stroke();
    } else if (iconName === 'height') {
      ctx.fillStyle = '#dcefff';
      ctx.beginPath(); ctx.moveTo(-13, 10); ctx.lineTo(-3, -9); ctx.lineTo(4, 1); ctx.lineTo(9, -7); ctx.lineTo(14, 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7db8df';
      ctx.beginPath(); ctx.moveTo(-13, 10); ctx.lineTo(-3, -9); ctx.lineTo(1, 2); ctx.lineTo(14, 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffd85f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(6, -12); ctx.lineTo(6, -1); ctx.stroke();
      ctx.fillStyle = '#ff5c5c'; ctx.fillRect(6, -12, 8, 5);
    } else if (iconName === 'difficulty') {
      ctx.fillStyle = '#ffd85f';
      ctx.beginPath(); ctx.moveTo(-9,-10); ctx.lineTo(9,-10); ctx.lineTo(7,2); ctx.quadraticCurveTo(0,10,-7,2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#fff2ad'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-9,-7); ctx.quadraticCurveTo(-15,-4,-9,2); ctx.moveTo(9,-7); ctx.quadraticCurveTo(15,-4,9,2); ctx.stroke();
      ctx.fillStyle = '#ffd85f'; ctx.fillRect(-2, 7, 4, 5); ctx.fillRect(-7, 11, 14, 3);
    } else if (iconName === 'time') {
      ctx.fillStyle = '#f7fbff'; ctx.beginPath(); ctx.arc(0,1,11,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#ffd85f'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#274467'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0,1); ctx.lineTo(0,-6); ctx.moveTo(0,1); ctx.lineTo(6,4); ctx.stroke();
      ctx.fillStyle = '#ffd85f'; ctx.fillRect(-5,-14,10,3);
    } else if (iconName === 'crow') {
      var cAsset = cfg.crowSprite;
      var cCfg = cfg.crowSpriteConfig || { frameWidth: 352, frameHeight: 352 };
      if (cAsset && cAsset.ready && cAsset.image) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(cAsset.image, 0, 0, cCfg.frameWidth || 352, cCfg.frameHeight || 352, -15, -15, 30, 30);
      } else {
        ctx.fillStyle = '#222831'; ctx.beginPath(); ctx.ellipse(0,1,11,7,0,0,Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-2,0); ctx.lineTo(-13,-7); ctx.lineTo(-8,5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f7f7f7'; ctx.beginPath(); ctx.arc(5,-2,2.2,0,Math.PI*2); ctx.fill();
      }
    } else if (iconName === 'fart') {
      ctx.fillStyle = '#f4e7c6';
      ctx.beginPath(); ctx.arc(-7,2,6,0,Math.PI*2); ctx.arc(0,-3,7,0,Math.PI*2); ctx.arc(7,2,6,0,Math.PI*2); ctx.arc(1,7,7,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#bb9a68'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.strokeStyle = '#fff8e8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-13,7); ctx.lineTo(-18,10); ctx.moveTo(-11,11); ctx.lineTo(-16,15); ctx.stroke();
    } else if (iconName === 'total') {
      ctx.fillStyle = '#88ffad';
      ctx.beginPath();
      for (var sp = 0; sp < 10; sp++) {
        var sa = -Math.PI / 2 + sp * Math.PI / 5;
        var sr = sp % 2 ? 6 : 13;
        var sx = Math.cos(sa) * sr, sy = Math.sin(sa) * sr;
        if (sp === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#123d27'; ctx.font = 'bold 13px ' + UI_NUM; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Σ', 0, 1);
    }
    ctx.restore();
    ctx.restore();
  }

  function drawScoreTallyIcon(item, index, x, y, progress) {
    progress = clamp(progress, 0, 1);
    if (progress <= 0) return;
    var iconName = String(item.icon || ['food','flight','tongue','height','difficulty','time','crow','fart','total'][index] || 'total');
    var ui = cfg.scoreTallyUiAssets || {};
    var icons = ui.icons || {};
    var asset = icons[iconName];
    if (asset && asset.ready && asset.image) {
      var pop = easeOutBack(progress);
      var flipX = Math.max(0.08, Math.sin(progress * Math.PI * 0.5));
      var size = item.total ? 40 : 38;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(flipX * pop, pop);
      ctx.rotate((1 - progress) * -0.22);
      ctx.globalAlpha = clamp(progress * 1.45, 0, 1);
      ctx.imageSmoothingEnabled = true;
      ctx.shadowColor = item.penalty ? 'rgba(255,80,80,.30)' : (item.total ? 'rgba(90,255,145,.35)' : 'rgba(255,191,48,.28)');
      ctx.shadowBlur = 6 * clamp((progress - 0.25) / 0.75, 0, 1);
      ctx.drawImage(asset.image, -size / 2, -size / 2, size, size);
      ctx.restore();
      return;
    }
    drawScoreTallyIconFallback(item, index, x, y, progress);
  }

  function drawScoreTally() {
    if (cfg.isTutorialStage && cfg.isTutorialStage()) { drawTutorialStageSummary(); return; }
    maybeSpawnScoreConfetti();

    var PANEL_X = 38;
    var PANEL_Y = 54;
    var PANEL_H = 864;
    var PANEL_W = VIEW_W - PANEL_X * 2;
    var tallyTimer = Math.max(0, Number(cfg.finishState.tallyTimer) || 0);

    ctx.fillStyle = 'rgba(0,0,0,.60)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    roundRect(ctx, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 28);
    var panelGrad = ctx.createLinearGradient(PANEL_X, PANEL_Y, PANEL_X, PANEL_Y + PANEL_H);
    panelGrad.addColorStop(0, 'rgba(8,18,35,.98)');
    panelGrad.addColorStop(0.58, 'rgba(7,14,27,.97)');
    panelGrad.addColorStop(1, 'rgba(5,11,21,.98)');
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,64,.30)';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawScoreTallyTitle(tallyTimer);

    var items = cfg.finishState.scoreItems || [];
    var values = cfg.finishState.tallyValues || [];
    var startY = 164;
    var rowH = 50;
    var iconX = 74;
    var labelX = 103;
    var valueX = VIEW_W - 64;
    var introDelay = 0.64;
    var itemDelay = 0.58;
    var iconDuration = 0.22;
    var textDelay = 0.08;
    var textDuration = 0.24;
    var scoreDelay = 0.28;
    var scoreDuration = 0.46;

    for (var i = 0; i < items.length; i++) {
      var item = items[i] || {};
      var y = startY + i * rowH;
      var isPenalty = !!item.penalty;
      var rawValue = Math.round(values[i] || 0);
      var shown = isPenalty ? Math.min(0, rawValue) : Math.max(0, rawValue);
      var rowStart = introDelay + i * itemDelay;
      var iconP = clamp((tallyTimer - rowStart) / iconDuration, 0, 1);
      var textP = easeOutCubic(clamp((tallyTimer - rowStart - textDelay) / textDuration, 0, 1));
      var scoreP = easeOutCubic(clamp((tallyTimer - rowStart - scoreDelay) / scoreDuration, 0, 1));
      if (cfg.finishState.tallyComplete) iconP = textP = scoreP = 1;
      if (iconP <= 0 && !cfg.finishState.tallyComplete) continue;

      if (item.total) {
        roundRect(ctx, 58, y - 26, VIEW_W - 116, 54, 14);
        var totalGrad = ctx.createLinearGradient(58, y - 26, VIEW_W - 58, y + 28);
        totalGrad.addColorStop(0, 'rgba(26,133,76,.22)');
        totalGrad.addColorStop(0.5, 'rgba(37,174,93,.16)');
        totalGrad.addColorStop(1, 'rgba(19,91,57,.22)');
        ctx.fillStyle = totalGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(110,240,167,.58)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (i > 0) {
        ctx.save();
        ctx.globalAlpha = textP * 0.90;
        ctx.strokeStyle = 'rgba(255,255,255,.075)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(58, y - 28);
        ctx.lineTo(VIEW_W - 58, y - 28);
        ctx.stroke();
        ctx.restore();
      }

      // 每行采用明确的三条水平基线：图标/中文标题共用一条中线，英文说明独立一条，分数使用整行中线。
      // 不再用字体默认 alphabetic baseline 猜测视觉中心，避免 PNG 图标看起来比项目名称偏低。
      var rowTop = y - rowH * 0.5;
      var titleCenterY = rowTop + (item.total ? 18 : 17);
      var subtitleCenterY = rowTop + (item.total ? 39 : 37);
      var valueCenterY = rowTop + rowH * 0.5;
      drawScoreTallyIcon(item, i, iconX, titleCenterY, iconP);

      ctx.save();
      ctx.globalAlpha = textP;
      ctx.translate((1 - textP) * -9, 0);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = item.total ? '#80ffab' : (isPenalty ? '#ff8585' : '#ffffff');
      ctx.font = item.total ? 'bold 24px ' + UI_FONT : 'bold 21px ' + UI_FONT;
      ctx.shadowColor = item.total ? 'rgba(110,240,167,.42)' : 'rgba(0,0,0,.55)';
      ctx.shadowBlur = item.total ? 7 : 2;
      ctx.fillText(String(item.cn || ''), labelX, titleCenterY);

      ctx.shadowBlur = 0;
      ctx.fillStyle = item.total ? 'rgba(136,255,177,.72)' : (isPenalty ? 'rgba(255,150,150,.66)' : 'rgba(255,255,255,.53)');
      ctx.font = '11px ' + UI_FONT;
      ctx.fillText(String(item.en || ''), labelX, subtitleCenterY);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = scoreP;
      var scoreBounce = 0.94 + 0.06 * easeOutBack(scoreP);
      ctx.translate(valueX, valueCenterY);
      ctx.scale(scoreBounce, scoreBounce);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = item.total ? '#83ffae' : (isPenalty ? '#ff6666' : '#ffd85f');
      ctx.font = item.total ? 'bold 33px ' + UI_NUM : 'bold 25px ' + UI_NUM;
      ctx.lineWidth = item.total ? 3 : 2;
      ctx.strokeStyle = item.total ? '#0c4b2a' : (isPenalty ? '#5e1720' : '#6a3c00');
      var prefix = item.total ? '' : (isPenalty ? '' : '+');
      ctx.strokeText(prefix + shown, 0, 0);
      ctx.shadowColor = item.total ? 'rgba(91,255,149,.62)' : (isPenalty ? 'rgba(255,80,80,.45)' : 'rgba(255,201,57,.45)');
      ctx.shadowBlur = 8;
      ctx.fillText(prefix + shown, 0, 0);
      ctx.restore();

      if (scoreP > 0 && scoreP < 1) {
        var sparkleP = Math.sin(scoreP * Math.PI);
        drawScoreTallySparkle(valueX + 4, valueCenterY - 20, 4 + sparkleP * 3, sparkleP);
      }
    }

    var usedKinds = (cfg.runStats && cfg.runStats.collectedFoodKinds) || [];
    if (usedKinds.length) {
      var showKinds = usedKinds.slice(0, 6);
      var iconSize = 39;
      var step = Math.min(52, (VIEW_W - 116) / Math.max(1, showKinds.length));
      var totalW = (showKinds.length - 1) * step;
      var startX = VIEW_W / 2 - totalW / 2;
      var iconY = 626 + Math.sin(nowSec() * 2.2) * 3;
      ctx.save();
      ctx.globalAlpha = 0.97;
      for (var ik = 0; ik < showKinds.length; ik++) {
        var fkx = startX + ik * step;
        ctx.fillStyle = 'rgba(255,255,255,.10)';
        ctx.beginPath();
        ctx.arc(fkx, iconY, iconSize * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(getFoodIcon(showKinds[ik], cfg.foodArtAssets), Math.round(fkx - iconSize / 2), Math.round(iconY - iconSize / 2), iconSize, iconSize);
      }
      ctx.restore();
    }

    var nextView = cfg.nextUnlock || {};
    if (cfg.finishState.tallyComplete && nextView.wrap) {
      ctx.fillStyle = '#ffd95c';
      ctx.font = 'bold 20px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('第' + formalStageTotal() + '关完成，穿越门即将开启', VIEW_W / 2, 688);
      ctx.fillStyle = 'rgba(255,255,255,.68)';
      ctx.font = '14px ' + UI_FONT;
      ctx.fillText('过场结束后从第1关开始，并进入下一轮', VIEW_W / 2, 718);
      ctx.fillStyle = '#6ef0a7';
      ctx.font = 'bold 15px ' + UI_FONT;
      var upcomingRound = Math.max(1, Math.round(Number(cfg.progress && cfg.progress.round) || 1)) + 1;
      var upcomingPhysicsRate = 1 + Math.max(0, upcomingRound - 1) * 0.05;
      var upcomingCrowRate = upcomingRound <= 2 ? 1 : 1 + Math.max(0, upcomingRound - 2) * 0.10;
      var upcomingCrowText = upcomingRound === 2 ? '乌鸦全关' : ('乌鸦速度×' + upcomingCrowRate.toFixed(2));
      // [v318] 长度倍率 3 倍封顶（1.0/1.5/2.0/2.5/3.0），与 core roundLengthMultiplierFor 同口径
      ctx.fillText('长度×' + Math.min(3, 1 + Math.max(0, upcomingRound - 1) * 0.5).toFixed(1) + ' · 物理×' + upcomingPhysicsRate.toFixed(2) + ' · ' + upcomingCrowText, VIEW_W / 2, 746);
    } else if (cfg.finishState.tallyComplete) {
      var replay = { x: VIEW_W / 2 - 92, y: 690, w: 154, h: 88, r: 77 };
      var next = { x: VIEW_W / 2 + 92, y: 690, w: 154, h: 88, r: 77 };
      hotspots.replay = replay;
      hotspots.nextLevel = next;
      drawReplayIcon(replay.x, replay.y, replay.r);
      drawNextIcon(next.x, next.y, next.r);

      ctx.fillStyle = 'rgba(255,255,255,.90)';
      ctx.font = 'bold 15px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('再玩一次', replay.x, replay.y + 61);
      ctx.fillText(nextView.locked ? '尚未解锁' : '下一关', next.x, next.y + 61);
      ctx.fillStyle = 'rgba(255,255,255,.42)';
      ctx.font = '10px ' + UI_FONT;
      ctx.fillText('REPLAY', replay.x, replay.y + 78);
      ctx.fillText(nextView.locked ? 'LOCKED' : 'NEXT LEVEL', next.x, next.y + 78);

      roundRect(ctx, 62, 786, VIEW_W - 124, 64, 16);
      ctx.fillStyle = nextView.locked ? 'rgba(255,216,95,.10)' : 'rgba(110,240,167,.10)';
      ctx.fill();
      ctx.strokeStyle = nextView.locked ? 'rgba(255,216,95,.36)' : 'rgba(110,240,167,.32)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (nextView.locked) {
        ctx.fillStyle = 'rgba(255,255,255,.88)';
        ctx.font = 'bold 16px ' + UI_FONT;
        ctx.fillText('第' + nextView.formalNumber + '关 ' + nextView.title, VIEW_W / 2, 809);
        ctx.fillStyle = '#ffd85f';
        ctx.font = 'bold 23px ' + UI_FONT;
        ctx.fillText('尚需 ' + nextView.remaining + ' 分解锁', VIEW_W / 2, 835);
      } else {
        ctx.fillStyle = '#6ef0a7';
        ctx.font = 'bold 19px ' + UI_FONT;
        ctx.fillText('第' + nextView.formalNumber + '关 ' + nextView.title + ' 已解锁', VIEW_W / 2, 812);
        ctx.fillStyle = 'rgba(255,255,255,.68)';
        ctx.font = '13px ' + UI_FONT;
        ctx.fillText('点击三角形「下一关」按钮进入下一关', VIEW_W / 2, 836);
      }

      // [v225] 计分板最下方「保存进度」：与暂停面板那个保存是同一套动作（本地落盘 + 云端备份），
      //   但不做「再点一次回首页」—— [v254] 只有三角形「下一关」按钮负责进下一关，这里只负责备份。
      //   [v230] 页面只说玩家语言：未点=「保存进度」→ 保存中=「保存中…」→ 成功=「已保存」/ 失败=「没存好，点此重试」。
      var tallySaveBox = { x: 62, y: 858, w: VIEW_W - 124, h: 48 };
      hotspots.tallySave = { x: VIEW_W / 2, y: tallySaveBox.y + tallySaveBox.h / 2, w: tallySaveBox.w, h: tallySaveBox.h };
      var tallySaving = !!cfg.tallySaveBusy;
      var tallyDone = !tallySaving && !!cfg.tallySaveDone;
      var tallyFailed = !tallySaving && !tallyDone && !!cfg.tallySaveFailed;
      roundRect(ctx, tallySaveBox.x, tallySaveBox.y, tallySaveBox.w, tallySaveBox.h, 14);
      ctx.fillStyle = tallyDone ? 'rgba(110,240,167,.18)' : (tallyFailed ? 'rgba(255,138,110,.16)' : 'rgba(255,216,95,.13)');
      ctx.fill();
      ctx.strokeStyle = tallyDone ? 'rgba(110,240,167,.90)' : (tallyFailed ? 'rgba(255,138,110,.90)' : 'rgba(255,216,95,.80)');
      ctx.lineWidth = 2;
      ctx.stroke();
      var tallySaveLabel = '保存进度';
      if (tallySaving) {
        var tallyDots = '', tallyN = Math.floor(Date.now() / 320) % 4;
        for (var tdi = 0; tdi < tallyN; tdi++) tallyDots += '.';
        tallySaveLabel = '保存中' + tallyDots;
      } else if (tallyDone) tallySaveLabel = '已保存 · 回到首页';   // [v304] 保存完成后就地变成回首页出口
      else if (tallyFailed) tallySaveLabel = '没存好，点此重试';
      ctx.textAlign = 'center'; ctx.fillStyle = tallyDone ? '#b6ffcf' : (tallyFailed ? '#ffc0ac' : '#ffe690'); ctx.font = 'bold 18px ' + UI_FONT;
      ctx.fillText(tallySaveLabel, VIEW_W / 2, tallySaveBox.y + tallySaveBox.h / 2 + 6);

      // [v338 用户 2026-12-14] 结算页不再提供「看广告 +1 命」——看广告补命只属于死亡复活场景，
      //   过关计分板不放广告入口。v326 的细按钮已整体撤除，热区恒为空防止残留误触。
      hotspots.tallyAdHeart = null;
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.64)';
      ctx.font = '13px ' + UI_FONT;
      ctx.textAlign = 'center';
      ctx.fillText('点击三角形「下一关」按钮进入下一关', VIEW_W / 2, 704);
      ctx.fillStyle = 'rgba(255,255,255,.38)';
      ctx.font = '10px ' + UI_FONT;
      ctx.fillText('ICON FIRST · SCORE NEXT', VIEW_W / 2, 724);
    }
    ctx.restore();
    drawPlayRewardBanner();
    updateAndDrawScoreConfetti(Date.now());
  }

  function drawCuteCircleButton(x, y, r, topColor, shadowColor, pressed) {
    pressed = pressed || false;
    var offset = pressed ? 10 : 0;
    ctx.fillStyle = shadowColor;
    ctx.beginPath(); ctx.arc(x, y + 12, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = topColor;
    ctx.beginPath(); ctx.arc(x, y + offset, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.26)';
    ctx.beginPath(); ctx.arc(x - r * 0.28, y - r * 0.24 + offset, r * 0.38, 0, Math.PI * 2); ctx.fill();
    return offset;
  }

  function drawReplayIcon(x, y, r) {
    if (drawUiSpriteButton('restart', x, y, 154, 88, cfg.uiPressVisual === 'restart')) return;
    var off = drawCuteCircleButton(x, y, r, '#9deaff', '#4db4cf', cfg.uiPressVisual === 'restart');
    ctx.strokeStyle = '#0c3340'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y + off, r * 0.42, Math.PI * 0.1, Math.PI * 1.62); ctx.stroke();
    ctx.fillStyle = '#0c3340';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.32, y - r * 0.16 + off);
    ctx.lineTo(x - r * 0.01, y - r * 0.36 + off);
    ctx.lineTo(x - r * 0.08, y - r * 0.02 + off);
    ctx.closePath(); ctx.fill();
  }

  function drawNextIcon(x, y, r) {
    if (drawUiSpriteButton('play', x, y, 154, 88, cfg.uiPressVisual === 'next')) return;
    var off = drawCuteCircleButton(x, y, r, '#82f5ad', '#3fb96b', cfg.uiPressVisual === 'next');
    ctx.fillStyle = '#0c3340';
    ctx.beginPath(); ctx.moveTo(x - 16, y - 24 + off); ctx.lineTo(x + 16, y + off); ctx.lineTo(x - 16, y + 24 + off); ctx.closePath(); ctx.fill();
    ctx.fillRect(x + 20, y - 20 + off, 10, 40);
  }

  function drawLeaderboardOverlay() {
    var slotCount = 10;
    var activeTab = cfg.leaderboardTab === 'personal' ? 'personal' : 'total';
    var currentProfile = cfg.playerProfile || { playerId: '', nickName: '微信玩家', avatarUrl: '' };
    var art = cfg.overlayUiAssets && cfg.overlayUiAssets.leaderboard;
    var panel = { x: 14, y: 42, w: VIEW_W - 28, h: (VIEW_W - 28) * 1536 / 1024 };
    if (panel.y + panel.h > VIEW_H - 10) { panel.h = VIEW_H - panel.y - 10; panel.w = panel.h * 1024 / 1536; panel.x = (VIEW_W - panel.w) * 0.5; }
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (art && art.ready) ctx.drawImage(art.image, panel.x, panel.y, panel.w, panel.h);
    else { roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 24); ctx.fillStyle = '#9a5c24'; ctx.fill(); }

    var sx = panel.w / 1024, sy = panel.h / 1536;
    function px(v) { return panel.x + v * sx; }
    function py(v) { return panel.y + v * sy; }
    var close = { x: px(930), y: py(205), r: 42 * sx };
    hotspots.leaderboardClose = close;
    hotspots.leaderboardReturn = { x: px(512), y: py(1452), w: 350 * sx, h: 92 * sy };
    hotspots.leaderboardList = { x: px(520), y: py(810), w: 820 * sx, h: 1050 * sy };

    // 底图 ranking_panel.png 已烙印：顶部黄/绿两个 tab 格子、10 行槽位（皇冠/名次徽章/分数木牌）、
    // 底部“排行榜每5分钟更新一次”与“返回”按钮。Canvas 只补：tab 文字与选中态、行内头像/昵称/分数、
    // 个人榜内容。坐标全部按底图实测（1024x1536 设计空间）对齐，不再自绘格子，避免两层错位。
    var tabCells = {
      total:    { cx: 344, cy: 207, w: 288, h: 74 },  // 底图黄格实测 x 200-488, y 172-242
      personal: { cx: 679, cy: 207, w: 272, h: 74 }   // 底图绿格实测 x 543-815, y 172-242
    };
    function drawTabLabel(id, label) {
      var cell = tabCells[id];
      var selected = activeTab === id;
      var pressed = cfg.uiPressVisual === ('leaderboard_' + id);
      // 只在底图格子上写字，不画任何方框；按下时文字整体下沉，呈现“按下去”的效果
      var down = pressed ? 6 * sy : 0;
      var y = py(cell.cy - cell.h / 2) + down;
      var h = cell.h * sy;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.round(36 * sx) + 'px ' + UI_FONT;
      ctx.lineWidth = Math.max(2, 5 * sx);
      ctx.strokeStyle = pressed ? 'rgba(74,40,15,.55)' : '#4a280f';
      ctx.fillStyle = selected ? (pressed ? 'rgba(255,255,255,.82)' : '#ffffff') : (pressed ? 'rgba(255,255,255,.62)' : 'rgba(255,255,255,.88)');
      ctx.strokeText(label, px(cell.cx), y + h * 0.52);
      ctx.fillText(label, px(cell.cx), y + h * 0.52);
    }
    drawTabLabel('total', '总榜单');
    drawTabLabel('personal', '个人榜');
    // 热点必须用“中心点 + 宽高”语义（pointInRect 按 r.x±w/2 判定），正对底图烙印格子
    hotspots.leaderboardTotalTab = { x: px(tabCells.total.cx), y: py(tabCells.total.cy), w: 330 * sx, h: 112 * sy };
    hotspots.leaderboardPersonalTab = { x: px(tabCells.personal.cx), y: py(tabCells.personal.cy), w: 310 * sx, h: 112 * sy };

    // [v197] 查询中：点击当帧立刻出字，点点点随帧循环（每 1/3 秒增一个，1~3 循环），
    //   后台异步拉云端榜，二者完全解耦。此分支不画榜单行，避免半旧半新数据闪现。
    //   注意：关闭按钮 / tab / 列表热点在上面已登记完成，等待期间仍可正常点击与退出。
    // [v292 用户] 查询提速体感：本地已有榜单数据时不再整块转圈遮榜——先用本地数据渲染
    //   （右上角一行小字「云端更新中…」），云端返回后自动刷新；只有本地完全没数据才出「查询中」。
    var hasLbCacheRows = ((cfg.leaderboard || []).length > 0) ||
      !!(cfg.globalLeaderboardView && cfg.globalLeaderboardView.top100 && cfg.globalLeaderboardView.top100.length);
    if (cfg.leaderboardLoading && !hasLbCacheRows) {
      roundRect(ctx, px(119), py(272), px(927) - px(119), py(1340) - py(272), 18 * sx);
      ctx.fillStyle = '#f7e6c4'; ctx.fill();
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = Math.max(2, 3 * sx); ctx.stroke();
      var dotPhase = Math.floor((typeof frameNowSec === 'number' ? frameNowSec : Date.now() / 1000) * 3) % 4;
      var loadingDots = '';
      for (var di = 0; di < dotPhase; di++) loadingDots += '.';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4a280f';
      ctx.font = 'bold ' + Math.round(52 * sx) + 'px ' + UI_FONT;
      ctx.fillText('排行榜查询中' + loadingDots, px(523), py(790));
      ctx.font = 'bold ' + Math.round(26 * sx) + 'px ' + UI_FONT;
      ctx.fillStyle = 'rgba(90,58,26,.72)';
      ctx.fillText('正在获取最新战绩，请稍候…', px(523), py(860));
      ctx.restore();
      return;
    }
    if (cfg.leaderboardLoading) {
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(90,58,26,.6)'; ctx.font = Math.round(22 * sx) + 'px ' + UI_FONT;
      ctx.fillText('云端更新中…', px(920), py(312));
    }

    var top10 = (cfg.globalLeaderboardView && cfg.globalLeaderboardView.top10) ? cfg.globalLeaderboardView.top10 : ((cfg.leaderboard || []).slice(0, slotCount));
    var beatPercent = cfg.globalLeaderboardView ? Math.max(0, Math.min(100, Math.round(Number(cfg.globalLeaderboardView.beatPercent) || 0))) : 0;
    var myScore = cfg.globalLeaderboardView ? Math.max(0, Math.round(Number(cfg.globalLeaderboardView.myScore) || 0)) : Math.max(0, Math.round(Number(currentProfile && currentProfile.score) || 0));
    // [v242] hasSelf=false：本机没有上榜成绩，整块「我的战绩」改显示尚未上榜
    var hasSelf = cfg.globalLeaderboardView ? !!cfg.globalLeaderboardView.hasSelf : true;
    var myRank = cfg.globalLeaderboardView ? Math.max(0, Math.round(Number(cfg.globalLeaderboardView.myRank) || 0)) : (hasSelf ? 1 : 0);
    var totalPlayers = cfg.globalLeaderboardView ? Math.max(1, Math.round(Number(cfg.globalLeaderboardView.totalPlayers) || 1)) : Math.max(1, top10.length);

    // 主体内容区：行槽中心按底图实测（第 1 行高亮条约 y 328，行距 ~105）
    var rowCenters = [330, 435, 540, 646, 752, 858, 963, 1067, 1172, 1276];
      if (activeTab === 'total') {
      // [v250] 总榜单：前 100 名，支持下滑滚动。静止时直接画进底图烙印的 10 个槽位；
      // 一旦滚动，铺奶油画板盖住底图槽位，100 行裁剪滚动绘制。
      var rows100 = (cfg.globalLeaderboardView && cfg.globalLeaderboardView.top100 && cfg.globalLeaderboardView.top100.length)
        ? cfg.globalLeaderboardView.top100
        : (top10.length ? top10 : (cfg.leaderboard || []).slice(0, slotCount));
      var listTop = py(272), listBottom = py(1340);
      var rowSpacing = 52.5; // 105 设计px × sy(0.5)
      var extraRows = cfg.leaderboardNotOnList ? 1 : 0; // 未上榜时末尾多一行提示文字
      var maxScroll = Math.max(0, (rows100.length + extraRows) * rowSpacing - (listBottom - listTop));
      var scrollY = clamp(Number(cfg.leaderboardScrollY) || 0, 0, maxScroll);
      function drawTotalRow(entry, cy, showRank, rankNo) {
        var isCurrent = !!entry.isCurrent || (!!entry.playerId && entry.playerId === currentProfile.playerId);
        if (isCurrent) {
          roundRect(ctx, px(132), cy - 44 * sy, px(914) - px(132), 88 * sy, 12 * sx);
          ctx.fillStyle = 'rgba(255,205,92,.32)'; ctx.fill();
        }
        if (showRank) {
          var badgeColor = rankNo === 1 ? '#f6b93b' : (rankNo === 2 ? '#c8cdd4' : (rankNo === 3 ? '#d9a066' : 'rgba(122,84,44,.22)'));
          ctx.fillStyle = badgeColor;
          // [v251] 徽章半径 21→32（1.5倍），配套名次数字放大，避免名次溢出圆圈
          ctx.beginPath(); ctx.arc(px(215), cy, 32 * sx, 0, Math.PI * 2); ctx.fill();
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = rankNo <= 3 ? '#ffffff' : '#6b4a26';
          ctx.font = 'bold ' + Math.round(36 * sx) + 'px ' + UI_NUM;
          ctx.fillText(String(rankNo), px(215), cy + 1 * sy);
        }
        drawPlayerAvatar(entry.avatarUrl, entry.nickName, px(326), cy, 30 * sx, isCurrent);
        var displayName = String(entry.nickName || '微信玩家');
        if (displayName.length > 9) displayName = displayName.slice(0, 8) + '…';
        var nameText = displayName + (isCurrent ? '（我）' : '');
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#2d1b0d';
        ctx.font = 'bold ' + Math.round(30 * sx) + 'px ' + UI_FONT;
        // [v251] 字号放大后动态测宽：名字超宽就逐字截断，绝不压到右侧分数木牌
        var nameMaxW = (712 - 390) * sx;
        while (nameText.length > 1 && ctx.measureText(nameText).width > nameMaxW) {
          var nameCore = nameText.replace(/…$/, '');
          nameText = nameCore.slice(0, nameCore.length - 1) + '…';
        }
        ctx.fillText(nameText, px(390), cy);
        // [v254] 分数必须整个落在底图木牌里：木牌实测 x=757~893（中心 825），原 px(800) 偏左 25px；
        //   5 位数在 44px 下比木牌还宽，左端压进凹口。改为对齐木牌中心 + 逐档缩到安全宽度内。
        var scoreText = String(Math.max(0, Number(entry.score) || 0));
        var scoreFontPx = 44;
        ctx.textAlign = 'center'; ctx.fillStyle = '#4a210b';
        ctx.font = 'bold ' + Math.round(44 * sx) + 'px ' + UI_NUM;
        var scoreMaxW = 128 * sx;   // 木牌宽 136px，两端描边/凹口留 8px 余量
        while (scoreFontPx > 28 && ctx.measureText(scoreText).width > scoreMaxW) {
          scoreFontPx -= 2;
          ctx.font = 'bold ' + Math.round(scoreFontPx * sx) + 'px ' + UI_NUM;
        }
        ctx.fillText(scoreText, px(825), cy + 2 * sy);
      }
      if (scrollY <= 0.5) {
        for (var i = 0; i < slotCount; i++) {
          var entry = rows100[i];
          if (!entry) break;
          drawTotalRow(entry, py(rowCenters[i]));
        }
        if (rows100.length > slotCount && !cfg.leaderboardNotOnList) {
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(90,58,26,.62)';
          ctx.font = 'bold ' + Math.round(29 * sx) + 'px ' + UI_FONT;
          ctx.fillText('↓ 下滑查看前 ' + Math.min(100, rows100.length) + ' 名', px(523), py(1318));
        }
      } else {
        // 滚动态：奶油画板盖住底图槽位 + 裁剪滚动绘制 100 行
        var plateX = px(119), plateW = px(927) - plateX;
        roundRect(ctx, plateX, listTop, plateW, listBottom - listTop, 18 * sx);
        ctx.fillStyle = '#f7e6c4'; ctx.fill();
        ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = Math.max(2, 3 * sx); ctx.stroke();
        ctx.save();
        ctx.beginPath(); ctx.rect(plateX, listTop, plateW, listBottom - listTop); ctx.clip();
        for (var r = 0; r < rows100.length; r++) {
          var rowCy = listTop + 29 + r * rowSpacing - scrollY; // 首行中心 29 视图px，与静止态 py(330) 对齐
          if (rowCy < listTop - 50 || rowCy > listBottom + 50) continue;
          drawTotalRow(rows100[r], rowCy, true, r + 1);
        }
        // 未上榜：最后一页（第 100 名之后）显示提示
        if (cfg.leaderboardNotOnList) {
          var tipCy = listTop + 29 + rows100.length * rowSpacing - scrollY;
          if (tipCy > listTop - 50 && tipCy < listBottom + 50) {
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = '#8a5a2b';
            ctx.font = 'bold ' + Math.round(45 * sx) + 'px ' + UI_FONT;
            ctx.fillText('你还没有上榜噢', px(523), tipCy);
            ctx.fillStyle = 'rgba(122,84,44,.75)';
            ctx.font = 'bold ' + Math.round(30 * sx) + 'px ' + UI_FONT;
            ctx.fillText('再吃几个圈就能上榜啦', px(523), tipCy + 40 * sy);
          }
        }
        ctx.restore();
      }
    } else {
      // 个人榜：底图的 10 行槽位是总榜单用的，先铺一块与槽位区同宽的奶油画板盖住格子，
      // 再在其上排版「你已击败XX%的美食家」+ 总分 + 名次，避免文字与底图格子叠在一起。
      var plateX = px(119), plateY = py(272), plateW = px(927) - plateX, plateH = py(1340) - plateY;
      roundRect(ctx, plateX, plateY, plateW, plateH, 18 * sx);
      ctx.fillStyle = '#f7e6c4'; ctx.fill();
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = Math.max(2, 3 * sx); ctx.stroke();
      var cx = px(520);
      // 头像（与本机玩家一致），置于上方
      drawPlayerAvatar(currentProfile.avatarUrl, currentProfile.nickName || '微信玩家', cx, py(400), 50 * sx, true);
      // 奖牌装饰（仅在玩家进过前 3 时显示）
      var isTop3 = myRank > 0 && myRank <= 3;
      if (isTop3) {
        ctx.fillStyle = '#ffd14a';
        ctx.beginPath();
        ctx.moveTo(cx - 32 * sx, py(452));
        ctx.lineTo(cx + 32 * sx, py(452));
        ctx.lineTo(cx, py(486));
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#a86907'; ctx.lineWidth = 2; ctx.stroke();
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#7a3a04'; ctx.font = 'bold ' + Math.round(30 * sx) + 'px ' + UI_FONT;
        ctx.fillText('TOP ' + myRank, cx, py(471));
      }
      // [v242] 未上榜：本机没有有效成绩，不显示 0% / 第 N 名，换成一句实话
      if (!hasSelf) {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#4a280f';
        ctx.font = 'bold ' + Math.round(45 * sx) + 'px ' + UI_FONT;
        ctx.fillText('本机还没有上榜成绩', cx, py(588));
        ctx.fillStyle = '#8c633e';
        ctx.font = 'bold ' + Math.round(30 * sx) + 'px ' + UI_FONT;
        ctx.fillText('先吃一局，成绩就会出现在榜上', cx, py(716));
        ctx.fillStyle = '#73512f'; ctx.font = 'bold ' + Math.round(33 * sx) + 'px ' + UI_FONT;
        ctx.fillText('你的总分数', cx, py(952));
        ctx.fillStyle = '#2d1b0d';
        ctx.font = 'bold ' + Math.round(72 * sx) + 'px ' + UI_NUM;
        ctx.fillText('0', cx, py(1022));
        hotspots.leaderboardList = { x: 0, y: 0, w: 0, h: 0 };
      } else {
      // 大字「你已击败 XX% 的美食家」
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4a280f';
      ctx.font = 'bold ' + Math.round(45 * sx) + 'px ' + UI_FONT;
      ctx.fillText('你已击败', cx, py(588));
      // 百分数：超大号高亮 [v251] 92→138（1.5倍）；[v251b] 百分号改用常规黑体单独绘制（原艺术数字字体的 % 像两个圈，看不懂）
      ctx.fillStyle = '#d72a18';
      ctx.strokeStyle = 'rgba(74,40,15,.4)'; ctx.lineWidth = Math.max(2, 3 * sx);
      var pctNum = String(beatPercent);
      ctx.font = 'bold ' + Math.round(138 * sx) + 'px ' + UI_NUM;
      var pctNumW = ctx.measureText(pctNum).width;
      ctx.font = 'bold ' + Math.round(96 * sx) + 'px ' + UI_FONT;
      var pctSignW = ctx.measureText('%').width;
      var pctStartX = cx - (pctNumW + pctSignW) * 0.5;
      ctx.textAlign = 'left';
      ctx.font = 'bold ' + Math.round(138 * sx) + 'px ' + UI_NUM;
      ctx.strokeText(pctNum, pctStartX, py(716)); ctx.fillText(pctNum, pctStartX, py(716));
      ctx.font = 'bold ' + Math.round(96 * sx) + 'px ' + UI_FONT;
      ctx.strokeText('%', pctStartX + pctNumW, py(716)); ctx.fillText('%', pctStartX + pctNumW, py(716));
      ctx.textAlign = 'center';
      // 「美食家」后缀
      ctx.fillStyle = '#4a280f';
      ctx.font = 'bold ' + Math.round(51 * sx) + 'px ' + UI_FONT;
      ctx.fillText('的美食家', cx, py(830));
      // 当前累计总分行
      ctx.fillStyle = '#73512f'; ctx.font = 'bold ' + Math.round(33 * sx) + 'px ' + UI_FONT;
      ctx.fillText('你的总分数', cx, py(952));
      ctx.fillStyle = '#2d1b0d';
      ctx.font = 'bold ' + Math.round(72 * sx) + 'px ' + UI_NUM;
      ctx.fillText(String(myScore), cx, py(1022));
      // 排名副标：基于全部玩家
      ctx.fillStyle = '#73512f'; ctx.font = 'bold ' + Math.round(29 * sx) + 'px ' + UI_FONT;
      var rankText = isTop3 ? ('你目前排在第 ' + myRank + ' 名') : ('全部 ' + totalPlayers + ' 位美食家中排在第 ' + myRank + ' 名');
      ctx.fillText(rankText, cx, py(1108));
      // 鼓励文案（按击败率分段）
      ctx.fillStyle = '#8c633e'; ctx.font = 'bold ' + Math.round(27 * sx) + 'px ' + UI_FONT;
      var cheer;
      if (beatPercent >= 90) cheer = '你已超越绝大多数美食家！';
      else if (beatPercent >= 60) cheer = '继续吃，美食家！';
      else if (beatPercent >= 30) cheer = '加油，再多吃几个圈！';
      else cheer = '舌尖的力量正在觉醒！';
      ctx.fillText(cheer, cx, py(1160));
      // 个人榜不启用列表滚动
      hotspots.leaderboardList = { x: 0, y: 0, w: 0, h: 0 };
      }
    }

    // 底部“排行榜每5分钟更新一次”与“返回”按钮均已烙印在底图中；
    // 仅在没有底图（兜底纯色面板）时才需要补画文字。
    if (!art || !art.ready) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3a2412';
      ctx.font = 'bold ' + Math.round(20 * sx) + 'px ' + UI_FONT;
      ctx.fillText('排行榜每5分钟更新一次', px(512), py(1395));
    }

    ctx.restore();
  }

  function drawPlayerAboveIndicator(focusX) {
    if (!cfg.player || cfg.scene === 'editor') return;
    if (cfg.player.y + cfg.player.r >= 0) return;
    var x = clamp(worldToScreenX(cfg.player.x, focusX), 30, VIEW_W - 30);
    var y = 88;
    var pulse = 1 + Math.sin(nowSec() * 8) * 0.08;
    ctx.save();
    ctx.translate(x, y); ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(5,14,24,.78)';
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd85f';
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(-10, 4); ctx.lineTo(10, 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(0, 16); ctx.stroke();
    ctx.restore();
  }


  // [2026-12-07] 关卡开场城市名字幕：画面中央偏上，华文隶书预渲染贴图
  // （纯白字无黑描边 + 柔和投影 + 字间距，英文已一并烤进图内）。
  // alpha 由逻辑层给出（1.5 秒停留 + 1 秒淡出）。贴图未就绪时回退到系统字体绘制。
  function drawStageIntro(cfg) {
    var si = cfg.stageIntro;
    if (!si || !si.title) return;
    var alpha = Math.max(0, Math.min(1, Number(si.alpha) || 0));
    if (alpha <= 0) return;
    var g = ctx;
    var w = VIEW_W, h = VIEW_H;
    var cx = w * 0.5;
    var cy = h * 0.40;
    var title = String(si.title);
    var en = String(si.titleEn || '');
    var titleSize = Math.max(20, Math.round(Math.min(w * 0.048, 34)));
    var titleBottom = cy + titleSize * 0.62;
    g.save();
    g.globalAlpha = alpha;
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    var asset = si.titleAsset;
    var drewImage = false;
    if (asset && asset.ready && asset.image) {
      // 预渲染基准：中文 62px × 超采样 3（=186），图内已含英文行与投影留白。
      // 目标：中文显示约 titleSize 高；宽度不超过画面 88%，整体高度不超过画面 46%。
      var img = asset.image;
      var iw = img.naturalWidth || img.width || 186;
      var ih = img.naturalHeight || img.height || 116;
      var scale = titleSize / 62;
      var dw = iw * scale, dh = ih * scale;
      var maxW = w * 0.88;
      var maxH = h * 0.46;
      if (dw > maxW) { var k = maxW / dw; dw = maxW; dh *= k; }
      if (dh > maxH) { var k2 = maxH / dh; dw *= k2; dh = maxH; }
      try {
        g.drawImage(img, cx - dw * 0.5, cy - dh * 0.5, dw, dh);
        titleBottom = cy + dh * 0.5;
        drewImage = true;
      } catch (eImg) { drewImage = false; }
    }
    if (!drewImage) {
      // 回退（无贴图）：系统字体纯白 + 柔和投影，不再画黑描边
      g.font = 'normal ' + titleSize + 'px ' + UI_FONT;
      g.lineJoin = 'round';
      g.shadowColor = 'rgba(0,0,0,0.5)';
      g.shadowBlur = 14;
      g.shadowOffsetY = 3;
      g.fillStyle = '#ffffff';
      g.fillText(title, cx, cy);
      g.shadowColor = 'transparent';
      g.shadowBlur = 0; g.shadowOffsetY = 0;
      titleBottom = cy + titleSize * 0.62;
      if (en) {
        var fbEnSize = Math.max(12, Math.round(titleSize * 0.28));
        g.font = fbEnSize + 'px ' + UI_FONT;
        g.fillText(en, cx, titleBottom + fbEnSize * 1.1);
      }
    }
    g.restore();
  }

  function drawFrame(nextCfg) {
    cfg = nextCfg || {};
    VIEW_W = cfg.VIEW_W || 540;
    VIEW_H = cfg.VIEW_H || 960;
    dpr = cfg.dpr || 1;
    fitScale = cfg.fitScale || 1;
    offX = cfg.offX || 0;
    offY = cfg.offY || 0;
    cameraY = Number(cfg.cameraY) || 0;
    performanceTier = String(cfg.performanceTier || (cfg.lowDevice ? 'low' : 'high'));
    if (performanceTier !== 'low' && performanceTier !== 'balanced' && performanceTier !== 'high') performanceTier = 'high';
    frameNowSec = cfg.nowSec ? Number(cfg.nowSec()) || 0 : Date.now() / 1000;
    hotspots = {};
    refreshArtScale();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  var canvasChanged = canvas.width !== lastCanvasWidth || canvas.height !== lastCanvasHeight;
  var fullCanvasReset = !canvasFrameInitialized || canvasChanged || cfg.forceCanvasReset || lastFrameScene !== cfg.scene;
  if (fullCanvasReset) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    canvasFrameInitialized = true;
    lastCanvasWidth = canvas.width;
    lastCanvasHeight = canvas.height;
  }
  lastFrameScene = cfg.scene;

  ctx.setTransform(dpr * fitScale, 0, 0, dpr * fitScale, dpr * offX, dpr * offY);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_W, VIEW_H);
  ctx.clip();

  if (cfg.scene === 'loading') {
    drawLoadingScene();
    ctx.restore();
    cfg.setUiHotspots(hotspots);
    return;
  }
  if (cfg.scene === 'menu') {
    try {
      drawMenuScene();
      if (cfg.stageSelectOpen) drawStageSelectOverlay();
      if (cfg.skinPanelOpen) drawSkinPanelOverlay();
      if (cfg.leaderboardOpen) drawLeaderboardOverlay();
      if (cfg.rewardDialog && cfg.rewardDialog.active) drawRewardDialogOverlay();
      if (cfg.dailyLoginPopup && cfg.dailyLoginPopup.active) drawDailyLoginPopup();
      // [24节气图鉴] 图鉴层盖在首页所有弹窗之上（冷启动自动播放 / 点图鉴入口）。
      if (cfg.jieqi && cfg.jieqi.opened) drawJieqiOverlay();
      drawEditorEnterButton();
      drawSkinSwitchBanner();
      if (cfg.venueReward) drawVenueRewardPopup();   // [2026-11-16] 现场扫码获得弹窗（最上层）
    } catch(menuDrawErr) {
      // [v5.9.24] 菜单绘制在热路径上，异常必须走 warn：console.error 会进微信 errorReport，
      // 开发者工具在 shouldIgnoreError 里递归爆栈，真实错误反而看不到。
      if (!menuDrawErrorShown) {
        menuDrawErrorShown = true;
        console.warn('[caught] menu draw → ' + (menuDrawErr && menuDrawErr.message));
      }
    }
    ctx.restore();
    cfg.setUiHotspots(hotspots);
    return;
  }
  if (cfg.scene === 'tutorial_comic') {
    drawTutorialComicScene();
    drawEditorEnterButton();
    ctx.restore();
    cfg.setUiHotspots(hotspots);
    return;
  }

  var slowmoZoom = cfg.scene === 'finish_slowmo' ? cfg.finishState.zoom : 1;
  var focusX = cfg.scene === 'finish_slowmo'
    ? clamp(cfg.player.x - VIEW_W * 0.50, 0, cfg.runtimeLevel.width - VIEW_W)
    : cfg.cameraX;
  var shakeX = 0;
  var shakeY = 0;

  if (cfg.scene === 'editor') {
    var vp = editorViewport(), z = editorZoom();
    var mapOffsetX = Math.max(0, (vp.w - cfg.runtimeLevel.width * z) * 0.5);
    var mapOffsetY = Math.max(0, (vp.h - cfg.runtimeLevel.height * z) * 0.5);
    var worldBg = editorWorldBgInfo();
    ctx.save();
    ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();
    if (worldBg) {
      // [2026-12-07] 背景与道具同一套世界坐标：编辑器所见 = 游戏所得（天空完整、上下对齐）。
      ctx.translate(vp.x + mapOffsetX, vp.y + mapOffsetY);
      ctx.scale(z, z);
      ctx.translate(0, -((cfg.editorState && cfg.editorState.cameraY) || 0));
      drawEditorBackgroundWorld(worldBg);
      ctx.translate(0, ((cfg.editorState && cfg.editorState.cameraY) || 0));
      ctx.scale(1 / z, 1 / z);
      ctx.translate(-(vp.x + mapOffsetX), -(vp.y + mapOffsetY));
    } else {
      ctx.translate(vp.x, vp.y); ctx.scale(vp.w / VIEW_W, vp.h / VIEW_H);
      drawBackground(cfg.cameraX);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();
    ctx.translate(vp.x + mapOffsetX, vp.y + mapOffsetY);
    ctx.scale(z, z);
    ctx.translate(0, -((cfg.editorState && cfg.editorState.cameraY) || 0));
    var worldW = vp.w / z, worldH = vp.h / z;
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = clamp(1 / z, 0.8, 8);
    var grid = 100, gx0 = Math.floor(cfg.cameraX / grid) * grid, gy0 = Math.floor((((cfg.editorState && cfg.editorState.cameraY) || 0)) / grid) * grid;
    for (var gx = gx0; gx <= cfg.cameraX + worldW + grid; gx += grid) { var sx = gx - cfg.cameraX; ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, cfg.runtimeLevel.height); ctx.stroke(); }
    for (var gy = gy0; gy <= ((cfg.editorState && cfg.editorState.cameraY) || 0) + worldH + grid; gy += grid) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(worldW, gy); ctx.stroke(); }
    ctx.restore();
    drawRoundBoundaryMarker(focusX);
    drawWalls(focusX);
    drawBumpers(focusX);
    drawFinishLine(focusX);
    drawAnchors(focusX);
    drawFoods(focusX);
    drawPlayer(focusX);
    drawEditorGuides(focusX);
    ctx.restore();
  } else {
    drawBackground(focusX);
    ctx.save();
    if (slowmoZoom !== 1) {
      var playerScreenX = worldToScreenX(cfg.player.x, focusX);
      var playerScreenY = cfg.player.y - cameraY;
      var focusScreenY = VIEW_H * 0.56;
      ctx.translate(VIEW_W * 0.5, focusScreenY);
      ctx.scale(slowmoZoom, slowmoZoom);
      ctx.translate(-playerScreenX, -playerScreenY);
    }
    ctx.translate(shakeX, shakeY);
    ctx.translate(0, -cameraY);
    drawRoundBoundaryMarker(focusX);
    drawWalls(focusX);
    drawBumpers(focusX);
    drawFinishLine(focusX);
    drawAnchors(focusX);
    drawFoods(focusX);
    drawCrows(focusX);
    drawFeathers(focusX);
    drawCrowVanish(focusX);
    drawTutorialTargetGuides(focusX);
    drawFartBurst(focusX);
    drawPortal(focusX);
    drawFloodFountain(cfg.floodFountainFx);   // 2026-10-01 白娘子·水漫金山：画在角色之下
    drawPlayer(focusX);
    if (cfg.scene === 'soul_departure') drawSoulSprite(focusX);
    drawTongue(focusX);
    drawParticles(focusX);
    drawFloatingTexts(focusX);
    ctx.restore();
  }

  drawPlayerAboveIndicator(focusX);

  if (cfg.scene === 'editor') { drawEditorOverlay(focusX); drawEditorFileDialog(); }
  else if (cfg.scene !== 'portal_transition' && cfg.scene !== 'portal_preview') {
    drawTopBar();
    if (cfg.scene === 'playing') drawPauseButton();
  }

  if (cfg.scene === 'playing') drawCrowWarningOverlay();

  if (cfg.isTutorialStage() && cfg.scene === 'playing') drawTutorialOverlay();
  if (cfg.scene === 'paused') { drawPauseOverlay(); drawPauseButton(); }
  if (cfg.scene === 'golden_skill') drawGoldenSkillOverlay();
  if (cfg.scene === 'golden_skill_ad') drawGoldenSkillAdOverlay();
  if (cfg.scene === 'death') drawDeathOverlay();
  if (cfg.scene === 'game_over') drawGameOverOverlay();
  if (cfg.scene === 'soul_departure') drawSoulDepartureOverlay();
  if (cfg.scene === 'finish_slowmo') drawSlowmoOverlay();
  if (cfg.scene === 'score_tally') drawScoreTally();
  if (cfg.scene === 'unlock_gate') drawUnlockGateOverlay();
  if (cfg.scene === 'portal_transition' || cfg.scene === 'portal_preview') drawPortalTransitionOverlay();
  if (cfg.scene === 'portal_preview') drawPortalPreviewControls();
  if (cfg.leaderboardOpen) drawLeaderboardOverlay();
  if (cfg.rewardDialog && cfg.rewardDialog.active) drawRewardDialogOverlay();
  if (cfg.skinPanelOpen && cfg.scene !== 'menu') drawSkinPanelOverlay();
  drawEditorEnterButton();
  drawSkinSwitchBanner();
  drawStageIntro(cfg);  // [2026-12-07] 关卡开场城市名（最上层）

  ctx.restore(); // 移除裁剪
  cfg.setUiHotspots(hotspots);
  }
  return drawFrame;
}

var cachedRenderer = null;
var cachedRendererContext = null;
var cachedRendererCanvas = null;
function draw(ctx, canvas, cfg) {
  if (!cachedRenderer || cachedRendererContext !== ctx || cachedRendererCanvas !== canvas) {
    cachedRendererContext = ctx;
    cachedRendererCanvas = canvas;
    cachedRenderer = createRenderer(ctx, canvas);
  }
  cachedRenderer(cfg);
}


module.exports = {
  foodIconCache: foodIconCache,
  draw: draw,
  getFoodIcon: getFoodIcon
};

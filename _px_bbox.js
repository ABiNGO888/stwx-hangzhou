// [_util] 极简 PNG 解码 + 颜色包围盒测量（无第三方依赖）
//   用途：验收「虚线提示圈是否套正角色」这类需要像素级对齐的问题 —— 不靠肉眼估坐标。
//   CLI：node _px_bbox.js <png> [--region x1,y1,x2,y2]
//   模块：const { decodePNG, measure, TESTS } = require('./_px_bbox');
const fs = require('fs');
const zlib = require('zlib');

function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not png');
  let off = 8, w = 0, h = 0, bd = 0, ct = 0;
  const idat = [];
  let plte = null, trns = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bd = data[8]; ct = data[9]; }
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bd !== 8) throw new Error('only bitDepth 8, got ' + bd);
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : ct === 0 ? 1 : ct === 4 ? 2 : ct === 3 ? 1 : -1;
  if (ch < 0) throw new Error('unsupported colorType ' + ct);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = Buffer.alloc(h * stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[p++];
    const cur = raw.slice(p, p + stride); p += stride;
    const dst = out.slice(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.slice((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? dst[i - ch] : 0, b = prev[i], c = i >= ch ? prev[i - ch] : 0, x = cur[i];
      let v;
      if (ft === 0) v = x;
      else if (ft === 1) v = x + a;
      else if (ft === 2) v = x + b;
      else if (ft === 3) v = x + ((a + b) >> 1);
      else { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v = x + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c)); }
      dst[i] = v & 255;
    }
  }
  // 调色板图（colorType 3）：展开成 RGBA，方便外部统一按 RGB/alpha 判色
  if (ct === 3) {
    if (!plte) throw new Error('palette png without PLTE');
    const n = plte.length / 3;
    const rgba = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const idx = out[i];
      rgba[i * 4] = plte[idx * 3] || 0;
      rgba[i * 4 + 1] = plte[idx * 3 + 1] || 0;
      rgba[i * 4 + 2] = plte[idx * 3 + 2] || 0;
      rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
    return { w, h, ch: 4, data: rgba };
  }
  return { w, h, ch, data: out };
}

// 颜色判定（CLI 与外部 require 共用）
const TESTS = {
  green: (r, g, b) => g > 130 && r < 130 && b < 130,
  frog: (r, g, b) => g > 145 && (g - r) > 75 && (g - b) > 75,
  gold: (r, g, b) => r > 205 && g > 155 && b < 135 && (r - b) > 90,
  ringgold: (r, g, b) => r > 238 && g > 190 && g < 238 && b > 65 && b < 130,
  pink: (r, g, b) => r > 200 && b > 120 && g < 120
};

// 统计某色域在 region 内的像素数 / 包围盒 / 中心 / 坐标（pts 为 x,y 平铺）
function measure(img, test, reg) {
  const X1 = reg ? reg.x1 : 0, Y1 = reg ? reg.y1 : 0, X2 = reg ? reg.x2 : img.w - 1, Y2 = reg ? reg.y2 : img.h - 1;
  let n = 0, x1 = 1e9, x2 = -1, y1 = 1e9, y2 = -1;
  const pts = [];
  for (let y = Y1; y <= Y2; y++) {
    for (let x = X1; x <= X2; x++) {
      const o = (y * img.w + x) * img.ch;
      if (test(img.data[o], img.data[o + 1], img.data[o + 2])) {
        n++; pts.push(x, y);
        if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
      }
    }
  }
  if (!n) return { n: 0 };
  return {
    n, x1, x2, y1, y2, w: x2 - x1 + 1, h: y2 - y1 + 1,
    cx: Math.round((x1 + x2) / 2), cy: Math.round((y1 + y2) / 2), pts
  };
}

module.exports = { decodePNG, measure, TESTS };

if (require.main === module) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--region');
  const reg = i < 0 ? null : (function () { const p = args[i + 1].split(',').map(Number); return { x1: p[0], y1: p[1], x2: p[2], y2: p[3] }; })();
  const img = decodePNG(fs.readFileSync(args[0]));
  console.log('image: ' + img.w + 'x' + img.h + ' ch=' + img.ch + (reg ? '  region=' + JSON.stringify(reg) : ''));
  Object.keys(TESTS).forEach(function (k) {
    const r = measure(img, TESTS[k], reg);
    if (!r.n) { console.log(k.padEnd(9) + ' none'); return; }
    console.log(k.padEnd(9) + ' n=' + String(r.n).padEnd(7) +
      ' bbox x[' + r.x1 + '..' + r.x2 + '] y[' + r.y1 + '..' + r.y2 + ']' +
      ' size=' + r.w + 'x' + r.h + ' center=(' + r.cx + ',' + r.cy + ')');
  });
}

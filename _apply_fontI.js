// 把待机卖点字从「站酷庆科黄油体」换成方案 I：Noto Sans SC 900（特粗黑）+ 间距 .05em + 深粉浓橘渐变
const fs = require('fs');
const path = require('path');
const DIR = __dirname;
const man = require('../super_tongue_wx/_design_preview/fonts/manifest.json');
const faces = man.noto900.faces.map(function (f) {
  return f.replace(/font-family:'noto900'/g, "font-family:'NotoSansSC900 QR'")
          .replace(/url\('fonts\//g, "url('assets/fonts/")
          .replace(/font-weight:400/g, 'font-weight:900')
          .replace(/font-display:block/g, 'font-display:swap');
});
if (faces.length !== 5) throw new Error('noto900 faces != 5');

let h = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
fs.writeFileSync(path.join(DIR, 'index.html.bak_before_fontI_20261128'), h);
const NL = h.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
const nl = s => s.split('\n').join(NL);

// 1) 5 条 @font-face 整块替换（按行定位：从 zcool-qk-1 那条到 zcool-qk-5 那条结尾）
const lines = h.split('\n');
const start = lines.findIndex(l => l.trim().indexOf("@font-face{font-family:'ZcoolQingKe QR';src:url('assets/fonts/zcool-qk-1.woff2')") === 0);
if (start < 0) throw new Error('zcool face-1 not found');
for (let i = start; i < start + 5; i++) {
  if (lines[i].indexOf("zcool-qk-" + (i - start + 1) + ".woff2") < 0) throw new Error('face block mismatch at ' + i);
}
lines.splice(start, 5,
  '  /* [2026-11-28 用户选定方案 I] 字体改 Noto Sans SC 900（现代特粗黑，OFL），5 个 woff2 子集共 144KB */',
  ...faces.map(f => '  ' + f));
h = lines.join('\n');

// 2) 类注释同步
h = h.replace(
  "/* [2026-11-28 用户要求] 中央扫码二维码（#gateQr）上方两行卖点字：\n     字体改用「站酷庆科黄油体」ZCOOL QingKe HuangYou（SIL OFL 1.1，圆润卡通、潮流海报感，ttf 480KB）。",
  "/* [2026-11-28 用户选定方案 I] 中央扫码二维码（#gateQr）上方两行卖点字：\n     字体 = Noto Sans SC 900 特粗黑（SIL OFL 1.1，现代有力）+ 字间距 .05em + 深粉→浓橘渐变。");

// 3) .slogan 字体族 / 字重 / 字间距
const oldSlogan = "  #gate .slogan{order:-1;font-family:'ZcoolQingKe QR','站酷庆科黄油体',system-ui,\"Microsoft YaHei\",sans-serif;\n    font-weight:400;text-align:center;white-space:nowrap;\n    font-size:clamp(20px,3vw,40px);line-height:1.12;letter-spacing:.015em;";
const newSlogan = "  #gate .slogan{order:-1;font-family:'NotoSansSC900 QR','Noto Sans SC',system-ui,\"Microsoft YaHei\",sans-serif;\n    font-weight:900;text-align:center;white-space:nowrap;\n    font-size:clamp(20px,3vw,40px);line-height:1.12;letter-spacing:.05em;";
const OS = nl(oldSlogan), NS = nl(newSlogan);
if (h.indexOf(OS) < 0) throw new Error('slogan rule not found');
h = h.replace(OS, NS);

// 4) 渐变加深（方案 I 用的 deep 配色）
const oldGrad = "background:linear-gradient(180deg,#ff5fa8 0%,#ff6f92 32%,#ff8c45 68%,#ffa21f 100%);";
const newGrad = "background:linear-gradient(180deg,#ff2d7a 0%,#ff3f6b 28%,#ff6a1f 68%,#ff8a00 100%);";
if (h.indexOf(oldGrad) < 0) throw new Error('gradient not found');
h = h.replace(oldGrad, newGrad);

fs.writeFileSync(path.join(DIR, 'index.html'), h);
console.log('OK faces=', faces.length, 'size=', h.length);

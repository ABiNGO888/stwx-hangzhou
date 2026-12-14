// 临时脚本：收窄 _verify_jieqi_exit 的 source-in 全局禁令（v331 单图剪影层例外），跑完即删
const fs = require('fs');
let s = fs.readFileSync('_verify_jieqi_exit.js', 'utf8');

const re = /ok\('运行时 source-in 现染函数已移除（杜绝整图重绘脏点）', !\/function jieqiTintedBrushCanvas\\\(\)\/\.test\(render\)\s*\n\s*&& !\/globalCompositeOperation = 'source-in'\/\.test\(render\)\);/;
const rep = [
  "// [v331] 剪影缓存层例外：皮肤立绘是单张独立图（非多格 sheet），source-in 白填充无相邻格脏点风险；",
  "//   节气多格 sheet 的运行时现染仍然全局禁止（其余区域出现 source-in 依旧 FAIL）。",
  "const _silSeg = render.slice(render.indexOf('function getSkinPortraitLayers'), render.indexOf('function drawSkinDesatPortrait'));",
  "ok('运行时 source-in 现染函数已移除（杜绝整图重绘脏点；v331 单图剪影层例外）', !/function jieqiTintedBrushCanvas\\(/.test(render)",
  "  && !/globalCompositeOperation = 'source-in'/.test(render.replace(_silSeg, '')));"
].join('\n');

if (!re.test(s)) { console.error('断言定位失败'); process.exit(1); }
s = s.replace(re, rep);
fs.writeFileSync('_verify_jieqi_exit.js', s);
console.log('断言已收窄');

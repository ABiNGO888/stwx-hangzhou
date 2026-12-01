// [v67] 验收：前三关 HUD 从中央移到右上角 + 开始提示从中央移到底部
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const DIR = __dirname;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '')); } };

const rr = fs.readFileSync(path.join(DIR, 'runtime/render_runtime.js'), 'utf8');
const idx = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
const sources = fs.readFileSync(path.join(DIR, 'runtime-sources.js'), 'utf8');

console.log('\n[静态] HUD 位置');
ok('不再以屏幕正中为计分锚点', rr.indexOf('scoreCenterX') < 0);
ok('新增右上角右边界 HUD_R', /var HUD_R = VIEW_W - 34;/.test(rr));
ok('新增行中心 HUD_Y=66（避开 44px 返回按钮）', /var HUD_Y = 66;/.test(rr));
ok('分数右对齐并固定 4 位', /drawDigits\(cfg\.runStats\.score, HUD_R, HUD_Y, scoreSize, '#ffffff', 'right', 'rgba\(10,16,24,\.9\)', 8, 4\);/.test(rr));
ok('drawDigits 支持指定位数', /function drawDigits\(value, x, y, size, color, align, strokeColor, strokeWidth, padLen\)/.test(rr));
ok('星星在数字左侧', /var hudStarX = HUD_R - scoreW - 18;/.test(rr));
ok('「本局得分」胶囊在星星左侧', /var labelRight = hudStarX - 12 - 14;/.test(rr));
ok('番薯数量在同一行最左', /var skillRight = labelRight - scoreLabelW - 16;/.test(rr));
ok('连击倍率移到数字下方（右对齐）', /ctx\.fillText\('×' \+ cfg\.runStats\.multiplier, HUD_R, HUD_Y \+ 30\);/.test(rr));
ok('未再出现把计分画在 VIEW_W*0.5 的旧代码',
  !/drawDigits\(cfg\.runStats\.score, Math\.round\(VIEW_W \* 0\.5\)/.test(rr));

console.log('\n[静态] 开始提示位置');
ok('提示改为 bottom 定位', /#__d3StartHint\{position:fixed;left:0;right:0;bottom:6vh;/.test(idx));
ok('不再用 top:44% 居中', idx.indexOf("top:44%;transform:translateY(-50%)") < 0);
ok('提示主字号收一档（<=62px）', /#__d3StartHint \.t\{font:900 clamp\(26px,5\.2vh,62px\)/.test(idx));

console.log('\n[静态] 版本与打包');
ok('sw V67 标记', sw.includes('[D3-V67-HUD-TOPRIGHT]'));
const m = /runtime-sources\.js\?v=([a-f0-9]{10})/.exec(idx);
ok('运行时版本键存在', !!m, m && m[1]);
ok('runtime-sources 内含新 HUD 代码', sources.indexOf('HUD_R') > 0 && sources.indexOf('scoreCenterX') < 0);
ok('render_runtime 语法', (() => { try { new vm.Script(rr); return true; } catch (e) { return false; } })());

console.log('\n结果  PASS=' + pass + '  FAIL=' + fail);
process.exit(fail ? 1 : 0);

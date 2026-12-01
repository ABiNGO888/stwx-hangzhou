// 用 _new_tally.js 替换 render_runtime.js 里的 drawScoreTally 整个函数
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, 'runtime/render_runtime.js');
const src = fs.readFileSync(F, 'utf8');
const neu = fs.readFileSync(path.join(__dirname, '_new_tally.js'), 'utf8');

const startMark = '  function drawScoreTally() {';
const endMark = '    drawPlayRewardBanner();\n    updateAndDrawScoreConfetti(Date.now());\n  }\n';

const a = src.indexOf(startMark);
if (a < 0) throw new Error('start not found');
const b = src.indexOf('    drawPlayRewardBanner();', a);
if (b < 0) throw new Error('end not found');
const tailMark = 'updateAndDrawScoreConfetti(Date.now());';
const c = src.indexOf(tailMark, b);
if (c < 0) throw new Error('tail not found');
const d = src.indexOf('}', c);
if (d < 0) throw new Error('brace not found');
const endPos = d + 1;

const oldBlock = src.slice(a, endPos);
console.log('old block lines =', oldBlock.split('\n').length);

const out = src.slice(0, a) + neu + src.slice(endPos);
fs.writeFileSync(F + '.bak_v18tally', src);
fs.writeFileSync(F, out);
console.log('ok, new size', out.length, 'old', src.length);

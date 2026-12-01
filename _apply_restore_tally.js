// 把 drawScoreTallyTitle + drawScoreTally 恢复成原版（v18 横屏版回滚），只保留「不居中」
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, 'runtime/render_runtime.js');
let src = fs.readFileSync(F, 'utf8');
const neu = fs.readFileSync(path.join(__dirname, '_restore_tally.js'), 'utf8');

// 1) 标题函数：从 v18 注释头开始，到 drawScoreTallyIconFallback 之前
const tStartMark = '  // [HZ-LANDSCAPE v18 2026-11-29] 记分板标题横屏化';
const tEndMark = '  function drawScoreTallyIconFallback(item, index, x, y, progress) {';
const a1 = src.indexOf(tStartMark);
if (a1 < 0) throw new Error('title start not found');
const a2 = src.indexOf(tEndMark, a1);
if (a2 < 0) throw new Error('title end not found');

// 2) drawScoreTally：从函数头到 drawPlayRewardBanner 后的收尾
const b1 = src.indexOf('  function drawScoreTally() {');
if (b1 < 0) throw new Error('tally start not found');
const b2 = src.indexOf('    drawPlayRewardBanner();', b1);
if (b2 < 0) throw new Error('tally end not found');
const c2 = src.indexOf('}', src.indexOf('updateAndDrawScoreConfetti(Date.now());', b2));
if (c2 < 0) throw new Error('tally brace not found');
const bEnd = c2 + 1;

// neu 里第一段是标题、第二段是 drawScoreTally
const split = neu.indexOf('  function drawScoreTally() {');
const neuTitle = neu.slice(0, split);
const neuTally = neu.slice(split);

const out = src.slice(0, a1) + neuTitle + src.slice(a2);          // 先换标题
const b1b = out.indexOf('  function drawScoreTally() {');
const b2b = out.indexOf('    drawPlayRewardBanner();', b1b);
const c2b = out.indexOf('}', out.indexOf('updateAndDrawScoreConfetti(Date.now());', b2b));
const out2 = out.slice(0, b1b) + neuTally + out.slice(c2b + 1);

fs.writeFileSync(F + '.bak_v18b', src);
fs.writeFileSync(F, out2);
console.log('ok  size', src.length, '->', out2.length);

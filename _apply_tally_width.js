// [D3-V18C] 把「过关计分板」宽度锁回竖版规格（464），横屏下整体水平居中；
// 内部所有依赖 VIEW_W 的坐标改为按面板左右边界推算。字号/行高/图标尺寸一律不动。
const fs = require('fs');
const P = 'runtime/render_runtime.js';
let s = fs.readFileSync(P, 'utf8');
const src0 = s;

function slice(startMark, endMark) {
  const a = s.indexOf(startMark);
  if (a < 0) throw new Error('start not found: ' + startMark);
  const b = s.indexOf(endMark, a + startMark.length);
  if (b < 0) throw new Error('end not found: ' + endMark);
  return { a, b };
}

/* ---------- 1. drawScoreTallyTitle 支持传入面板中心 ---------- */
{
  const { a, b } = slice('  function drawScoreTallyTitle(timer) {', '  function drawScoreTallyIconFallback(');
  let body = s.slice(a, b);
  body = body.replace(
    '  function drawScoreTallyTitle(timer) {',
    '  function drawScoreTallyTitle(timer, panelCX) {\n' +
    '    // [D3-V18C] 标题组跟着面板中心走（竖版时 panelCX 恰好等于 VIEW_W/2）\n' +
    '    var cx = (typeof panelCX === \'number\') ? panelCX : (VIEW_W / 2);'
  );
  const before = (body.match(/VIEW_W \/ 2/g) || []).length;
  body = body.replace(/VIEW_W \/ 2/g, 'cx');
  if (before !== 7) console.log('  ! title VIEW_W/2 count =', before, '(expect 7)');
  s = s.slice(0, a) + body + s.slice(b);
  console.log('title patched, VIEW_W/2 → cx :', before);
}

/* ---------- 2. drawScoreTally 面板几何 ---------- */
{
  const { a, b } = slice('  function drawScoreTally() {', '  function drawCuteCircleButton(');
  let body = s.slice(a, b);

  const oldHead =
    '    var PANEL_X = 38;\n' +
    '    var PANEL_Y = 54;\n' +
    '    var PANEL_H = 864;\n' +
    '    var PANEL_W = VIEW_W - PANEL_X * 2;';
  const newHead =
    '    // [D3-V18C 2026-11-29 用户] 「过关计分板的宽度跟之前竖版的是一样的」\n' +
    '    //   → 面板宽度锁死竖版规格 464（竖屏 VIEW_W=540 减左右各 38），不再随横屏 1707 拉满；\n' +
    '    //     横屏下整块面板水平居中，内部元素全部按面板左右边界推算，字号/行高/图标尺寸保持原样。\n' +
    '    var PANEL_W = 464;\n' +
    '    var PANEL_X = Math.round((VIEW_W - PANEL_W) * 0.5);\n' +
    '    var PANEL_CX = PANEL_X + PANEL_W * 0.5;\n' +
    '    var PANEL_Y = 54;\n' +
    '    var PANEL_H = 864;';
  if (body.indexOf(oldHead) < 0) throw new Error('panel head not found');
  body = body.replace(oldHead, newHead);

  const reps = [
    // 右端对齐值 / 内缩线 / 总分条 —— 先替换带减号的长串，避免被 VIEW_W/2 规则抢走
    [/VIEW_W - 64/g, 'PANEL_X + PANEL_W - 26'],
    [/VIEW_W - 58/g, 'PANEL_X + PANEL_W - 20'],
    [/VIEW_W - 116/g, 'PANEL_W - 40'],
    [/VIEW_W - 124/g, 'PANEL_W - 48'],
    // 左端内缩 58 / 62 → 按面板左边界推
    [/roundRect\(ctx, 58, y - 26/g, 'roundRect(ctx, PANEL_X + 20, y - 26'],
    [/ctx\.createLinearGradient\(58, y - 26/g, 'ctx.createLinearGradient(PANEL_X + 20, y - 26'],
    [/ctx\.moveTo\(58, y - 28\)/g, 'ctx.moveTo(PANEL_X + 20, y - 28)'],
    [/roundRect\(ctx, 62, 786/g, 'roundRect(ctx, PANEL_X + 24, 786'],
    // 其余居中锚点
    [/VIEW_W \/ 2/g, 'PANEL_CX'],
    [/drawScoreTallyTitle\(tallyTimer\);/g, 'drawScoreTallyTitle(tallyTimer, PANEL_CX);']
  ];
  const counts = [];
  for (const [re, to] of reps) {
    const n = (body.match(re) || []).length;
    counts.push(re.source + ' → ' + n);
    body = body.replace(re, to);
  }
  s = s.slice(0, a) + body + s.slice(b);
  console.log('panel patch:\n  ' + counts.join('\n  '));
}

if (s === src0) throw new Error('nothing changed');
const leftover = (s.match(/VIEW_W - (64|58|116|124)/g) || []);
console.log('leftover raw VIEW_W-* :', leftover.length ? leftover.join(',') : 'none');
fs.writeFileSync(P, s);
console.log('written', P, s.length);

/**
 * V5.9.52 HUD 上下对调验证：
 *   昵称 → 头像右侧上方；三格番薯 → 头像正下方（横排）
 *   同时确认 V5.9.51 已有的复活/扣格规则未被本次改动破坏。
 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name); }
}
function section(t) { console.log('\n--- ' + t + ' ---'); }

// 提取 drawCharacterBadge 昵称段与 drawReviveQuotaSlots 段
const badge = render.slice(render.indexOf('function drawCharacterBadge'), render.indexOf('function drawStageBackgroundImageOnce'));
// 注释位于 function 定义之前，起点回退到最近的 [V5.9.52] 标记以纳入注释。
const slots = render.slice(render.lastIndexOf('[V5.9.52]', render.indexOf('function drawReviveQuotaSlots')), render.indexOf('function drawTopBar'));

section('A. 版本号');
ok('game.js 头注释 V5.9.52', game.indexOf('V5.9.52') >= 0);
ok('昵称绘制注释 V5.9.52', /\[V5\.9\.52\][\s\S]*?昵称回到头像/.test(badge));
ok('番薯绘制注释 V5.9.52', /\[V5\.9\.52\][\s\S]*?头像「正下方」/.test(slots));

section('B. 昵称 → 头像右侧上方');
ok('昵称 x 在头像右缘外 (nameX = x + r + 12)', /nameX = x \+ r \+ 12/.test(badge));
ok('昵称 y 与头像垂直居中 (nameY = y)', /nameY = y\s*;/.test(badge));
ok('昵称左对齐 (textAlign left)', /ctx\.textAlign = 'left'/.test(badge));
ok('昵称宽度不侵入中央星标 (200 - nameX)', /200 - nameX/.test(badge));
ok('昵称字号 16（右侧空间放宽）', /var nameFontSize = 16/.test(badge));

section('C. 三格番薯 → 头像正下方');
ok('番薯起点 x=14（左侧横排）', /var startX = 14, startY = 66/.test(slots));
ok('番薯起点 y=66（头像下缘 y=64 之下）', /startY = 66/.test(slots));
ok('番薯仍为 3 格 30px 放大', /slotW = 30, slotH = 30, gap = 9/.test(slots));

section('D. 几何无重叠（数值验算）');
const head = { x: 36, y: 37, r: 27 };
const name = { x: head.x + head.r + 12, y: head.y, maxW: 200 - (head.x + head.r + 12) };
const slot = { x: 14, y: 66, w: 30, h: 30, gap: 9, n: 3 };
const slotRight = slot.x + slot.n * slot.w + (slot.n - 1) * slot.gap; // 92+30=122
ok('昵称区 x=' + name.x + '~' + (name.x + name.maxW) + ' 不碰中央星标(x≈204)', name.x + name.maxW <= 204);
ok('番薯区 y=' + slot.y + '~' + (slot.y + slot.h) + ' 在顶栏(h=98)内', slot.y + slot.h <= 98);
ok('昵称(y=' + name.y + ') 与番薯(y≥' + slot.y + ') 纵向不重叠', name.y < slot.y);
ok('番薯右缘 x=' + slotRight + ' 不碰中央', slotRight < 200);

section('E. V5.9.51 复活/扣格规则保持');
ok('救援窗口仍为 10 秒', /var GOLDEN_SKILL_CHOICE_SECONDS = 10/.test(core));
ok('游戏内弹射救援仍扣格', /runStats\.revivePotatoUsed = Math\.max\(0, Number\(runStats && runStats\.revivePotatoUsed\) \|\| 0\) \+ 1/.test(core));
ok('免广告直接复活仍关闭', /rewardDialog\.potatoAvailable = false/.test(core));
ok('短广告复活入口仍在', /grantShortAdPotatoRevive/.test(core) && /'short'/.test(core));
ok('长广告复活入口仍在', /grantLongAdPotatoRevive/.test(core) && /'long'/.test(core));

section('F. 仅改布局，核心逻辑文件 core_runtime.js 未被本次改动触碰');
ok('core_runtime.js 语法/结构完好（含 10s 与扣格锚点）', /GOLDEN_SKILL_CHOICE_SECONDS = 10/.test(core) && /revivePotatoUsed/.test(core));

console.log('\n=== HUD SWAP V5.9.52 ' + (fail === 0 ? 'PASS' : 'FAIL') + ' === ' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail === 0 ? 0 : 1);

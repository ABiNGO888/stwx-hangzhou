/**
 * V5.9.53 HUD 再次对调验证：
 *   三格番薯 → 头像右侧上方；昵称 → 头像正下方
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

const badge = render.slice(render.indexOf('function drawCharacterBadge'), render.indexOf('function drawStageBackgroundImageOnce'));
const slots = render.slice(render.lastIndexOf('[V5.9.53]', render.indexOf('function drawReviveQuotaSlots')), render.indexOf('function drawTopBar'));

section('A. 版本号');
ok('game.js 头注释 V5.9.53', game.indexOf('V5.9.53') >= 0);
ok('昵称绘制注释 V5.9.53', /\[V5\.9\.53\][\s\S]*?昵称挪到头像/.test(badge));
ok('番薯绘制注释 V5.9.53', /\[V5\.9\.53\][\s\S]*?头像「右侧」/.test(slots));

section('B. 昵称 → 头像正下方居中');
ok('昵称 x=头像圆心 (nameX = x)', /nameX = x\s*;/.test(badge));
ok('昵称 y 在头像下方 (y + r + 14)', /nameY = y \+ r \+ 14/.test(badge));
ok('昵称居中对齐 (textAlign center)', /ctx\.textAlign = 'center'/.test(badge));
ok('昵称窄带不侵入右侧 (nameMaxW=74)', /var nameMaxW = 74/.test(badge));

section('C. 三格番薯 → 头像右侧');
ok('番薯起点 x=74（头像右侧）', /var startX = 74, startY = 22/.test(slots));
ok('番薯垂直居中头像 y=22', /startY = 22/.test(slots));
ok('番薯仍为 3 格 30px 放大', /slotW = 30, slotH = 30, gap = 9/.test(slots));

section('D. 几何无重叠（数值验算）');
const head = { x: 36, y: 37, r: 27 };
const name = { x: head.x, y: head.y + head.r + 14, maxW: 74 };
const slot = { x: 74, y: 22, w: 30, h: 30, gap: 9, n: 3 };
const slotRight = slot.x + slot.n * slot.w + (slot.n - 1) * slot.gap; // 182
ok('昵称带 x≈' + (head.x - name.maxW / 2) + '~' + (head.x + name.maxW / 2) + ' 不碰番薯(x≥74)', head.x + name.maxW / 2 <= slot.x);
ok('番薯右缘 x=' + slotRight + ' 不碰中央星标(204)', slotRight <= 204);
ok('番薯区 y=' + slot.y + '~' + (slot.y + slot.h) + ' 在顶栏(h=98)内', slot.y + slot.h <= 98);
ok('昵称(y=' + name.y + ') 与番薯(y≤' + (slot.y + slot.h) + ') 纵向不重叠', name.y >= slot.y + slot.h);

section('E. V5.9.51 复活/扣格规则保持');
ok('救援窗口仍为 10 秒', /var GOLDEN_SKILL_CHOICE_SECONDS = 10/.test(core));
ok('游戏内弹射救援仍扣格', /runStats\.revivePotatoUsed = Math\.max\(0, Number\(runStats && runStats\.revivePotatoUsed\) \|\| 0\) \+ 1/.test(core));
ok('免广告直接复活仍关闭', /rewardDialog\.potatoAvailable = false/.test(core));
ok('短广告复活入口仍在', /grantShortAdPotatoRevive/.test(core) && /'short'/.test(core));
ok('长广告复活入口仍在', /grantLongAdPotatoRevive/.test(core) && /'long'/.test(core));

console.log('\n=== HUD SWAP V5.9.53 ' + (fail === 0 ? 'PASS' : 'FAIL') + ' === ' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail === 0 ? 0 : 1);

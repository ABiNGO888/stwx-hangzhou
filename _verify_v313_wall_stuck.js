// v313 验收：跳跃撞墙/弹簧后卡死（圆心陷进墙矩形内部 d===0 直接 return + 窄缝夹死无自救）
const fs = require('fs');
const path = require('path');

const root = __dirname;
const core = fs.readFileSync(path.join(root, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  → ' + extra : '')); }
}

console.log('\n== A. collideWall 不再对「圆心在墙内」直接 return ==');
ok('A1 旧的 d===0 直接 return 已删除', !/if \(d >= player\.r \|\| d === 0\) return;/.test(core));
ok('A2 有 d === 0 独立分支', /if \(d === 0\) \{[\s\S]{0,900}edgeMin/.test(core));
ok('A3 四边推出齐全（edgeL/edgeR/edgeT/edgeB）',
  /var edgeL = player\.x - wall\.x, edgeR = wall\.x \+ wall\.w - player\.x;/.test(core) &&
  /var edgeT = player\.y - wall\.y, edgeB = wall\.y \+ wall\.h - player\.y;/.test(core));
ok('A4 取最近一条边（Math.min 四值）', /Math\.min\(edgeL, edgeR, edgeT, edgeB\)/.test(core));
ok('A5 推出位置留 0.01 余量避免同帧再判定', /player\.x = wall\.x - player\.r - 0\.01/.test(core));
ok('A6 已删除 landedOnTop 之后那行重复赋值（会用墙内旧 nX 塞回玩家）',
  !/var appliedWallBounceSpeed = 0;\s*\n\s*player\.x = nX\+nx\*player\.r; player\.y = nY\+ny\*player\.r;/.test(core));

console.log('\n== B. collideBumper 同病同治 ==');
ok('B1 旧的 d===0 return 已删除', !/if \(d >= min \|\| d === 0\) return;/.test(core));
ok('B2 重合时给默认法线', /if \(d === 0\) \{\s*\n\s*\/\/ \[v313\][\s\S]{0,160}nx = 0; ny = -1;/.test(core));

console.log('\n== C. 被挡住动不了的自愈 ==');
ok('C1 playerPinnedByWalls 已定义', /function playerPinnedByWalls\(\)/.test(core));
ok('C2 判定为「任意墙贴身（r+9 内）」', /var walls = runtimeLevel\.walls, reach = player\.r \+ 9;/.test(core));
ok('C3 makePlayer 带 escapeTimer / escapeCooldown', /escapeTimer: 0, escapeCooldown: 0/.test(core));
ok('C4 update 里累计 escapeTimer（0.5s 阈值）', /player\.escapeTimer >= 0\.5 && player\.escapeCooldown <= 0/.test(core));
ok('C5 脱困冲量向上 + 前进', /player\.vy = -780;/.test(core) && /player\.vx = Math\.max\(0, Number\(player\.vx\) \|\| 0\) \+ 220;/.test(core));
ok('C6 冷却 0.9s 防抖', /player\.escapeCooldown = 0\.9;/.test(core));
ok('C7 触发条件含位移≈0 与速度≈0', /frameDistance < 0\.5 && escapeSpeed < 26/.test(core));
ok('C8 挂在锚点/薯王/水漫时不触发', /player\.attachIndex === null && !isPotatoPhaseActive\(\) && !isFloodRising\(\)/.test(core));

console.log('\n== D. 实跑 collideWall：圆心陷进墙内必须被推出来 ==');
const stub = {
  player: { x: 0, y: 0, vx: 0, vy: 0, r: 29.9 },
  runtimeLevel: { underwater: false, walls: [] },
  WALL_BOUNCE: 0.62, WALL_TANGENTIAL_DAMPING: 0.86, STUMP_TANGENTIAL_DAMPING: 0.7,
  SOLID_MIN_CONTACT_SPEED: 60, STUMP_BOUNCE: 0.9, HORIZONTAL_STUMP_BOUNCE: 0.9,
  STUMP_MIN_BOUNCE_SPEED: 520, HORIZONTAL_STUMP_MIN_BOUNCE_SPEED: 520,
  VERTICAL_WALL_BOUNCE_SCALE: 1.05, HORIZONTAL_WALL_BOUNCE_SCALE: 1.02,
  VERTICAL_WALL_MIN_BOUNCE_SPEED: 320, HORIZONTAL_WALL_MIN_BOUNCE_SPEED: 300,
  VERTICAL_SPRING_SCALE: 0.42, VERTICAL_SPRING_MIN_SPEED: 420, VERTICAL_SPRING_MAX_SPEED: 1500,
  HORIZONTAL_SPRING_SCALE: 0.55, HORIZONTAL_SPRING_MIN_SPEED: 480, HORIZONTAL_SPRING_MAX_SPEED: 1750,
  POWER_SPRING_MULTIPLIER: 1.35, HORIZONTAL_SPRING_PUSH: 60,
  clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
  isPotatoPhaseActive: function () { return false; },
  isUnderwaterAt: function () { return false; },
  markHit: function () {},
  playCollisionSound: function () {},
  triggerHaptic: function () {},
  spawnParticle: function () {},
  noteTutorialPropInteraction: function () {}
};
const wallSrc = core.slice(core.indexOf('function collideWall(wall) {'), core.indexOf('function collideBumper(bumper) {'));
const collideWall = new Function('S', 'with(S){' + wallSrc + '\nreturn collideWall;}')(stub);
const squeezeSrc = core.slice(core.indexOf('function playerPinnedByWalls()'), core.indexOf('function collectFood(food) {'));
const playerPinnedByWalls = new Function('S', 'with(S){' + squeezeSrc + '\nreturn playerPinnedByWalls;}')(stub);

function mkWall(o) {
  return Object.assign({ id: 'w', x: 100, y: 100, w: 34, h: 150, bounce: 0.62, spring: false,
    axis: 'vertical', powerSpring: false, oneShot: false, material: 'wall', used: false, removed: false,
    disappearTimer: 0, springAnim: 0, springAnimVelocity: 0, tutorialPropType: '' }, o || {});
}
function insideWall(w) {
  return stub.player.x > w.x && stub.player.x < w.x + w.w && stub.player.y > w.y && stub.player.y < w.y + w.h;
}
function overlapsWall(w) {
  const nx = Math.min(Math.max(stub.player.x, w.x), w.x + w.w);
  const ny = Math.min(Math.max(stub.player.y, w.y), w.y + w.h);
  return Math.hypot(stub.player.x - nx, stub.player.y - ny) < stub.player.r - 0.5;
}

// D1：正中间（四边等距，最近边是 left 优先）→ 必须出墙
stub.player = { x: 110, y: 170, vx: 0, vy: 0, r: 29.9 };
let w1 = mkWall();
collideWall(w1);
ok('D1 圆心在墙中部 → 被推出墙外', !insideWall(w1), 'x=' + stub.player.x.toFixed(1) + ' y=' + stub.player.y.toFixed(1));
ok('D1b 推出后不与墙重叠', !overlapsWall(w1));

// D2：贴近顶部内侧 → 应被推到墙上方
stub.player = { x: 117, y: 104, vx: 0, vy: 0, r: 29.9 };
let w2 = mkWall();
collideWall(w2);
ok('D2 贴近顶边 → 推到墙上方', stub.player.y <= w2.y - stub.player.r + 0.5, 'y=' + stub.player.y.toFixed(2) + ' 期望<=' + (w2.y - stub.player.r).toFixed(2));

// D3：贴近右侧内侧 → 推到右侧
stub.player = { x: 131, y: 200, vx: 0, vy: 0, r: 29.9 };
let w3 = mkWall();
collideWall(w3);
ok('D3 贴近右边 → 推到右侧', stub.player.x >= w3.x + w3.w + stub.player.r - 0.5, 'x=' + stub.player.x.toFixed(2));

// D4：远处不接触 → 位置不变
stub.player = { x: 900, y: 900, vx: 0, vy: 0, r: 29.9 };
let w4 = mkWall();
collideWall(w4);
ok('D4 未接触 → 位置不变', stub.player.x === 900 && stub.player.y === 900);

// D5：正常外侧接触（d<r）→ 推到正好相切
stub.player = { x: 100 - 25, y: 200, vx: 100, vy: 0, r: 29.9 };
let w5 = mkWall();
collideWall(w5);
ok('D5 外侧接触 → 推到相切距离', Math.abs(stub.player.x - (w5.x - stub.player.r)) < 0.6, 'x=' + stub.player.x.toFixed(2));

// D6：薄弹簧（宽 30 < 直径 59.8）圆心陷进去 → 也要能推出并触发弹射
stub.player = { x: 115, y: 170, vx: 0, vy: 400, r: 29.9 };
let w6 = mkWall({ w: 30, spring: true, axis: 'vertical' });
collideWall(w6);
ok('D6 薄弹簧内部 → 被推出且拿到水平弹射速度', Math.abs(stub.player.vx) > 300 && !insideWall(w6), 'vx=' + stub.player.vx.toFixed(0) + ' x=' + stub.player.x.toFixed(1));

console.log('\n== E. 实跑 playerPinnedByWalls ==');
// 台北关真实形态：两堵 34px 树桩墙，缝 40px（< 直径 59.8），玩家骑在缝口上方
stub.runtimeLevel.walls = [mkWall({ x: 100, y: 100, w: 34, h: 150 }), mkWall({ x: 174, y: 100, w: 34, h: 150 })];
stub.player = { x: 154, y: 70, vx: 0, vy: 0, r: 29.9 };
ok('E1 骑在缝口、贴着墙顶角 → true', playerPinnedByWalls() === true);

stub.player = { x: 154, y: 20, vx: 0, vy: 0, r: 29.9 };
ok('E2 远离所有墙 → false', playerPinnedByWalls() === false);

// 站在平台顶上：本作球一直在滚（vx 每帧 +7*dt），静止贴平台同样属于被挡住 → 应触发脱困
stub.runtimeLevel.walls = [mkWall({ x: 80, y: 300, w: 200, h: 28, axis: 'horizontal' })];
stub.player = { x: 180, y: 300 - 29.9, vx: 0, vy: 0, r: 29.9 };
ok('E3 贴着平台顶 → true', playerPinnedByWalls() === true);

stub.runtimeLevel.walls = [];
stub.player = { x: 154, y: 170, vx: 0, vy: 0, r: 29.9 };
ok('E4 无墙 → false', playerPinnedByWalls() === false);

stub.runtimeLevel.walls = [mkWall({ x: 100, y: 100, w: 34, h: 150 })];
stub.player = { x: 100 - 29.9, y: 170, vx: 0, vy: 0, r: 29.9 };
ok('E5 单侧贴墙（沿墙下滑）→ true', playerPinnedByWalls() === true);

console.log('\n== F. 不回归 ==');
ok('F1 弹簧逻辑仍在（spring 分支）', /if \(wall\.spring\) \{/.test(wallSrc));
ok('F2 落地判定仍在', /var landedOnTop = ny < -0\.55 && player\.vy >= 0;/.test(core));
ok('F3 水下减速仍在', /isUnderwaterAt\(player\.y\)/.test(wallSrc));
ok('F4 触觉/音效仍在', /triggerHaptic\(wall\.powerSpring/.test(wallSrc) && /playCollisionSound\(wall\.spring/.test(wallSrc));
ok('F5 safeCloudCall 仍在（v310）', /function safeCloudCall\(/.test(core));
ok('F6 关号位置推导仍在（v311）', /function formalStageNumber\(|FORMAL_STAGE_COUNT/.test(core));
ok('F7 背景 cityId 取用仍在（v312）', /function stageBgAssetFor\(/.test(fs.readFileSync(path.join(root, 'runtime/render_runtime.js'), 'utf8')));
ok('F8 角标为 v 数字', /fillText\('v\d+', 8, h - 8\)/.test(game));
ok('F9 角标为三位版本号', /fillText\('v\d{3}', 8, h - 8\)/.test(game));

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

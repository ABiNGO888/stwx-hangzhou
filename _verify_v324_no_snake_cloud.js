// [v324] 删除白娘子（白蛇）皮肤的「脚下白云」放屁特效 —— 用户实测云雾会涌到头部上方
//   （发射点 exhaustFx 跟玩家姿态方向走，倒挂/贴墙时正好落在头顶），观感像「头部出现白雾」。
// 口径：
//   1) core 不再有 soft: true 的白色云雾粒子发射（全工程唯一发射源已删）；
//   2) isSnakeMaidSkinActive 定义与调用一并移除（无死代码）；
//   3) 白娘子/小青放屁回退到与其它皮肤一致的通用粒子路径（黄绿尘土）；
//   4) render 侧 soft 柔雾渲染分支保留兜底（无害），但没有任何发射源会再设置 soft；
//   5) 首页/卡面立绘脚下的 drawMistPuff 云朵装饰不在本次范围（那是静态立绘装饰，不在游戏场景）。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
}

console.log('\n== A. 白色云雾发射源已删 ==');
ok('A1 core 全文不再有 soft: true 发射', !/soft\s*:\s*true/.test(core));
ok('A2 云雾专属白色系颜色已删（#f4f9ff/#e8f2ff/#dcebff；#ffffff 是皮肤/纸屑等通用色，不查）',
  !/#f4f9ff|#e8f2ff|#dcebff/.test(core));
ok('A3 云雾专属物理参数（grow:30 / grav:-30 / drag:2.2）已删',
  !/grow\s*:\s*30/.test(core) && !/grav\s*:\s*-30/.test(core) && !/drag\s*:\s*2\.2/.test(core));
ok('A4 isSnakeMaidSkinActive 已移除（函数本体与调用；注释里的历史说明不算）',
  !/isSnakeMaidSkinActive/.test(core.replace(/\/\/[^\n]*/g, '')));

console.log('\n== B. 通用粒子路径保留 ==');
ok('B1 放屁通用粒子仍在（黄绿尘土 #a9d66f / #d7c77b）',
  /#a9d66f/.test(core) && /#d7c77b/.test(core));
ok('B2 蛇娘皮肤判断函数仍保留其它用途（isBainiangziSkinActive / isXiaoqingSkinActive）',
  /function isBainiangziSkinActive\(\)/.test(core) && /function isXiaoqingSkinActive\(\)/.test(core));
ok('B3 PARTICLE_LIMIT 上限逻辑未被连带改动', /particles\.length < PARTICLE_LIMIT/.test(core));

console.log('\n== C. render 侧兜底与无关区域 ==');
ok('C1 drawParticles 的 soft 柔雾渲染分支保留（无发射源即永不触发）', /p\.soft/.test(render));
ok('C2 首页/卡面立绘云朵 drawMistPuff 不受影响', /function drawMistPuff\(/.test(render));
ok('C3 游戏内普通粒子渲染路径仍在', /function drawParticles\(focusX\)/.test(render));

console.log('\n== D. 版本与门禁 ==');
ok('D1 角标 >= v324（v325 起放宽为不低于本版本）', /ctx\.fillText\('v3\d\d', 8, h - 8\)/.test(game));
ok('D2 门禁已收录本脚本',
  /_verify_v324_no_snake_cloud\.js/.test(fs.readFileSync(path.join(ROOT, '_preflight_publish.js'), 'utf8')));

console.log('\n================ ' + pass + ' PASS / ' + fail + ' FAIL ================');
process.exit(fail ? 1 : 0);

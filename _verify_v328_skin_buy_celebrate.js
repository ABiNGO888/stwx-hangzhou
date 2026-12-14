// [v328] 皮肤购买庆祝过场验收（用户 2026-12-14 口径）
//   购买成功 → 停在皮肤页 → 立绘发光 → 按钮「未解锁→已解锁→✓已穿戴」动画，过场后回落常规样式。
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (note ? ' —— ' + note : '')); }
}

// A. core 端：庆祝状态机
ok('A1 定义 skinCelebrate 状态（active/skinId/t/dur）', /var skinCelebrate = \{ active: false, skinId: '', t: 0, dur: 2\.0 \};/.test(core));
ok('A2 startSkinCelebrate 重置计时', /function startSkinCelebrate\(skinId\) \{[\s\S]{0,120}skinCelebrate\.t = 0;/.test(core));
ok('A3 stopSkinCelebrate 清空状态', /function stopSkinCelebrate\(\) \{[\s\S]{0,120}skinCelebrate\.skinId = '';/.test(core));
ok('A4 购买成功后启动庆祝（不再进选关）', /activateSkinSwitchBanner\(def\.name \+ '登场'\);[\s\S]{0,160}startSkinCelebrate\(def\.id\);/.test(core));
ok('A5 购买成功路径不再关闭面板/进选关', !/activateSkinSwitchBanner\(def\.name \+ '登场'\);[\s\S]{0,200}enterGameAfterSkinConfirm\(def\);/.test(core));
ok('A6 过场计时帧率无关（dt 累加 + 播完自动收尾）', /skinCelebrate\.t = Math\.min\(skinCelebrate\.dur, skinCelebrate\.t \+ Math\.max\(0, Number\(dt\) \|\| 0\)\);[\s\S]{0,90}if \(skinCelebrate\.t >= skinCelebrate\.dur\) stopSkinCelebrate\(\);/.test(core));
ok('A7 关面板时收尾过场', /closeSkinBuyConfirm\(\);   \/\/ \[v327\][\s\S]{0,90}stopSkinCelebrate\(\);     \/\/ \[v328\]/.test(core));
ok('A8 快照下发 skinCelebrate（skinId + p 进度 0→1）', /r\.skinCelebrate = skinCelebrate\.active\s*\? \{ skinId: skinCelebrate\.skinId, p: Math\.max\(0, Math\.min\(1, skinCelebrate\.t \/ Math\.max\(0\.001, skinCelebrate\.dur\)\)\) \} : null;/.test(core));
ok('A9 过场期间穿戴钮不响应（防中途跳进选关）', (core.match(/if \(pointInHotspot\(px, py, uiHotspots\.skinWearButton\)\) \{ if \(skinCelebrate\.active\) return; equipSelectedSkinFromPanel\(\); return; \}/g) || []).length === 2);

// B. render 端：立绘光晕
ok('B1 立绘金色径向光晕（中央卡立绘区）', /var celGrad = ctx\.createRadialGradient\(celCx, celCy, 6, celCx, celCy, celR\);/.test(render));
ok('B2 光晕只在庆祝卡是当前选中卡时绘制', /celebrateFx\.skinId === \(selected && selected\.id\)/.test(render));
ok('B3 前段呼吸脉冲 + 后段线性淡出', /Math\.min\(1, celP \/ 0\.15\) \* \(0\.62 \+ 0\.38 \* Math\.sin\(celP \* 26\)\)/.test(render) && /Math\.max\(0, 1 - \(celP - 0\.55\) \/ 0\.45\)/.test(render));
ok('B4 8 颗上升光点（禁 Math.random，sin 相位）', /for \(var spi = 0; spi < 8; spi\+\+\)/.test(render) && !/Math\.random\(\)/.test(render.slice(render.indexOf('v329] 购买庆祝过场 · 立绘发亮'), render.indexOf('v329] 购买庆祝过场 · 立绘发亮') + 1600)));

// C. render 端：按钮两段变化
ok('C1 前段「已解锁」金色亮起（带外圈光晕）', /var celPhaseUnlock = celOnBtn && celBtnP < 0\.55;/.test(render) && /celPhaseUnlock \? '#ffd85f'/.test(render));
ok('C2 后段「✓ 已穿戴」绿色落定', /var celPhaseWear = celOnBtn && celBtnP >= 0\.55;/.test(render) && /celPhaseWear \? '✓ 已穿戴'/.test(render));
ok('C3 按钮外圈呼吸光晕（金/绿两色）', /'rgba\(255,214,95,' \+ \(0\.30 \+ 0\.24 \* celPulse\)\.toFixed\(3\)/.test(render) && /'rgba\(110,240,167,' \+ \(0\.24 \+ 0\.18 \* celPulse\)\.toFixed\(3\)/.test(render));
ok('C4 过场后回落常规「✓ 已穿戴」样式（owned/equipped 链保留）', /evtLocked \? '未开放' : \(selected\.equipped \? '✓ 已穿戴' : \(selected\.owned \? '穿戴' : \(selected\.buyCost \? '未解锁' : '查看条件'\)\)\)/.test(render));

// D. 角标与语法
ok('D1 角标 v329+', /ctx\.fillText\('v32[8-9]', 8, h - 8\)/.test(game));
ok('D2 庆祝时长 2.0 秒（v329 闪白加长）', /dur: 2\.0/.test(core));

console.log('\n==== v328 结果: ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);

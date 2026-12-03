const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name); } }

const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');

console.log('=== V5.9.62 小青头发修复 验证 ===');

// 1. 小青专属覆盖表
const ovStart = render.indexOf('var BADGE_HALF_OVERRIDE = {');
ok('BADGE_HALF_OVERRIDE 表存在', ovStart > -1);
const ovSeg = render.slice(ovStart, ovStart + 250);
ok('含 xiaoqing', /xiaoqing\s*:/.test(ovSeg));
ok('小青 span=0.95', /span: 0\.95/.test(ovSeg));
ok('小青 fx=0.50 fy=0.30', /fx: 0\.50, fy: 0\.30/.test(ovSeg));
ok('只有小青一项（其余皮肤不覆盖）', (ovSeg.match(/\w+\s*:\s*\{/g) || []).length === 1);

// 2. 绘制段用 hf 覆盖逻辑
const ownIdx = render.indexOf('var own = cfg.skinPortraitAssets');
const ownSeg = render.slice(ownIdx, ownIdx + 900);
ok('读取 override（有则用，无则默认）', /BADGE_HALF_OVERRIDE\[card\.id\]\s*\|\|/.test(ownSeg));
ok('默认回退到 focus+BADGE_HALF_SPAN', /fx: focus\.fx, fy: focus\.fy, span: BADGE_HALF_SPAN/.test(ownSeg));
ok('用 hf.span 算取景', /side = Math\.min\(iw, ih\) \* hf\.span/.test(ownSeg));
ok('用 hf.fx/hf.fy 算中心', /hf\.fx \* iw/.test(ownSeg) && /hf\.fy \* ih/.test(ownSeg));

// 3. 默认 span 与其它表仍在
ok('BADGE_HALF_SPAN 仍 0.83（其余皮肤不变）', /var BADGE_HALF_SPAN = 0\.83/.test(render));
ok('BADGE_HEAD_FOCUS 表仍在', /var BADGE_HEAD_FOCUS = \{/.test(render));

// 4. 阿蜥像素图分支未动
const ci = render.indexOf("card.id === 'classic'");
const classicSeg = render.slice(ci, ci + 700);
ok('阿蜥仍整图 cover（未变）', /cfg\.characterPortrait/.test(classicSeg) && /Math\.min\(pw, ph\)/.test(classicSeg));

// 5. 其它逻辑未动
ok('三格番薯绘制仍在', /drawReviveQuotaSlots/.test(render));
ok('皮肤名绘制仍在', /cfg\.activeSkin && cfg\.activeSkin\.name/.test(render));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);

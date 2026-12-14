// [v342] 素材压缩防回归：15 张已压缩素材必须保持调色板编码且不大于压缩后基准
// （若有人重新导出大图覆盖这些文件，门禁会拦下提醒重新压缩）
const fs = require('fs');
let fails = 0;
function ok(name, cond) { console.log((cond ? 'PASS' : 'FAIL') + ' ' + name); if (!cond) fails++; }

// 文件: [压缩后基准KB, 期望编码 palette|jpeg]
const EXPECT = [
  ['res_core/sprites/crow_flight_12_352.png', 266, 'palette'],
  ['res_ui_extra/ui/death_2_lives.png', 145, 'palette'],
  ['res_ui_extra/ui/death_1_life.png', 144, 'palette'],
  ['res_ui/ui/food_pattern.png', 188, 'rgb'],
  ['res_ui_extra/ui/tutorial/tutorial_01_auto_target_sheet.png', 69, 'palette'],
  ['res_jieqi/jieqi_titles/sheet.png', 84, 'palette'],
  ['res_ui_extra/ui/tutorial/tutorial_06_props_sheet.png', 50, 'palette'],
  ['res_ui_extra/ui/tutorial/tutorial_03_shrink_sheet.png', 33, 'palette'],
  ['res_ui_extra/ui/tutorial/tutorial_02_connect_release_sheet.png', 39, 'palette'],
  ['res_core/sprites/axi_dizzy_1_128.png', 12, 'palette'],
  ['res_ui_extra/ui/finger_pull_down.png', 23, 'palette'],
  ['res_ui/ui/food_seal_owned.png', 21, 'palette'],
  ['res_ui/ui/jieqi_logo.png', 14, 'palette'],
  ['res_ui/ui/food_seal_none.png', 18, 'palette'],
  ['res_ui/ui/axi_avatar_pixel.jpg', 21, 'jpeg'],
];

ok('V1 15 张已压缩素材存在且不超基准', EXPECT.every(([f, kb]) => {
  if (!fs.existsSync(f)) return false;
  return fs.statSync(f).size <= kb * 1024 + 4096; // +4KB 容差
}));

// 编码抽查：PNG 调色板(colortype=3) / JPG SOI
let encOk = true;
for (const [f, , enc] of EXPECT) {
  const b = fs.readFileSync(f);
  if (enc === 'palette') { if (!(b.readUInt32BE(0) === 0x89504e47 && b[25] === 3)) { encOk = false; console.log('编码异常:', f); } }
  else if (enc === 'rgb') { if (!(b.readUInt32BE(0) === 0x89504e47 && b[25] === 2)) { encOk = false; console.log('编码异常(需RGB底图):', f); } }
  else if (enc === 'jpeg') { if (!(b[0] === 0xff && b[1] === 0xd8)) { encOk = false; console.log('编码异常:', f); } }
}
ok('V2 编码保持（palette PNG / JPEG）', encOk);

ok('V3 角标 ≥v342', /ctx\.fillText\('v34[2-9]', 8, h - 8\)/.test(fs.readFileSync('game.js', 'utf8')));

process.exit(fails ? 1 : 0);

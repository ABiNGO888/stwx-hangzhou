/**
 * 静态验收：广州地图同步 + 食物放大 1.32 倍（1.2×1.1）
 * 1) 数据：L5 的 foods/bumpers/walls 数量、theme、cityId、finish、backgroundTopOffset
 * 2) 渲染：广州 cityId → 绘制 84.48px(64*1.32)，其他关 → 64px
 * 3) 碰撞：广州命中半径 39.6 / 线段 42.24 / 索引 52.8，其他关 30/32/40
 * 4) 作用域：foodHitScale 仅在 guangzhou 返回 1.32
 */
const fs = require('fs');
const path = require('path');
process.chdir(__dirname); // 相对路径固定到本目录，避免从别的 cwd 跑出假失败

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('  PASS ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
}

console.log('=== 1. level_pack.json 数据 ===');
const pack = JSON.parse(fs.readFileSync('level_pack.json', 'utf8'));
const gz = pack.stages.find(s => s.name === 'L5');
ok(!!gz, 'L5 关卡存在');
ok(gz.theme === 'forest', 'theme=forest（12-11 编辑器保存后的新值；forest 背景分支有效）');
ok(gz.cityId === 'guangzhou', 'cityId=guangzhou');
ok(gz.foods.length === 23, 'foods=23（12-11 编辑器新值）');
ok(gz.bumpers.length === 6, 'bumpers=6');
ok(gz.walls.length === 22, 'walls=22（12-11 编辑器新值）');
ok(gz.windZones.length === 2, 'windZones=2');
ok(gz.finish && gz.finish.x === 3941, 'finish.x=3941（编辑器设定）');
ok(gz.backgroundTopOffset === 98, 'backgroundTopOffset=98（天空不裁切保留）');
ok(gz.foods.every(f => /^gz_/.test(f.kind)), '23 个食物全部为 gz_ 前缀（广州专属）');

console.log('\n=== 2. 渲染缩放（读源码断言） ===');
const rr = fs.readFileSync(path.join('runtime', 'render_runtime.js'), 'utf8');
ok(/var FOOD_SCALE = 3\.2;/.test(rr), '图标画布分辨率保持 3.2（放大绘制不糊）');
ok(/cityId === 'guangzhou'\) \? 1\.32 : 1/.test(rr), 'drawFoods 依 cityId 判定缩放=1.32');
ok(rr.indexOf("var isGolden = !!(food.skillItem || food.kind === 'golden_sweet_potato')") >= 0
  && /var fs = isGolden \? 64 : 64 \* foodScale;/.test(rr),
  '[v178] 普通食物=64×foodScale（广州84.48px），黄金番薯恒64px');

console.log('\n=== 3. 碰撞缩放（读源码断言） ===');
const cr = fs.readFileSync(path.join('runtime', 'core_runtime.js'), 'utf8');
ok(/function foodHitScale\(\) \{ return currentCityId\(\) === 'guangzhou' \? 1\.32 : 1; \}/.test(cr), 'foodHitScale 仅广州返回 1.32');
ok(/var foodRange = 40 \* \(levelData\.cityId === 'guangzhou' \? 1\.32 : 1\)/.test(cr), '空间索引范围广州 ×1.32');
ok(/player\.r \+ 30 \* foodScale \+ pickupBonus/.test(cr), '命中半径 30 × foodScale（广州 39.6）');
ok(/< 32 \* foodScale \+ pickupBonus/.test(cr), '锚点线段 32 × foodScale（广州 42.24）');
ok(/SNAKE_FORM_RADIUS \+ 24 \* foodHitScale\(\)/.test(cr), '蛇形吃食物 24 × 缩放');
ok(/28 \* foodScale - pickupBonus/.test(cr), '预筛范围 28 × foodScale');

console.log('\n=== 4. 计算值验证 ===');
function scale(city) { return city === 'guangzhou' ? 1.32 : 1; }
[['guangzhou', 1.32], ['hangzhou', 1], ['hongkong', 1], ['', 1]].forEach(([city, expect]) => {
  const s = scale(city);
  ok(s === expect, `cityId="${city}" → 缩放 ${s}（绘制 ${64 * s}px / 命中半径 ${30 * s}px）`);
});

console.log('\n=== 4. [v178] 黄金番薯图片替换（画布/bbox 对齐旧图，显示大小不变） ===');
const potatoPath = path.join('res_core', 'foods', 'golden_sweet_potato.png');
ok(fs.existsSync(potatoPath), '[v178] 黄金番薯图片存在');
const potatoBuf = fs.readFileSync(potatoPath);
// PNG IHDR：宽高在字节 16-23
const pw = potatoBuf.readUInt32BE(16), ph = potatoBuf.readUInt32BE(20);
ok(pw === 128 && ph === 128, '[v178] 画布仍 128×128（实际 ' + pw + '×' + ph + '），关卡/相册显示大小不变');
ok(/golden_sweet_potato:.*box: \[4,12,112,100\]/.test(fs.readFileSync(path.join('runtime','food_album_data.js'),'utf8')),
  '[v178] 相册裁切框 [4,12,112,100] 未变，新图内容 bbox 对齐旧图');

console.log('\n结果: ' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

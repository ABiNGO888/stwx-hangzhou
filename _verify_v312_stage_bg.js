// v312 验收：关卡背景图按 cityId 取（修复「台北背景不见了」）
const fs = require('fs');
const path = require('path');

const root = __dirname;
const render = fs.readFileSync(path.join(root, 'runtime/render_runtime.js'), 'utf8');
const core = fs.readFileSync(path.join(root, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  → ' + extra : '')); }
}

console.log('\n== A. 取图函数存在且 cityId 优先 ==');
ok('A1 定义了 stageBgAssetFor', /function stageBgAssetFor\s*\(/.test(render));
ok('A2 先查 cityId/slug', /var keys = \[[\s\S]{0,200}cityId \|\| lv\.slug/.test(render));
ok('A3 name 仅作兜底（在 keys 第二位）', /String\(\(lv && lv\.name\) \|\| ''\)/.test(render));
ok('A4 要求 ready 且 image 才算取到', /if \(a && a\.ready && a\.image\) return a;/.test(render));

console.log('\n== B. 渲染层不再按位置名查背景表 ==');
ok('B1 drawStageBackgroundImage 走 stageBgAssetFor', /function drawStageBackgroundImage\(focusX\) \{[\s\S]{0,300}stageBgAssetFor\(cfg\.runtimeLevel\)/.test(render));
ok('B2 编辑器取景也走 stageBgAssetFor', /function editorWorldBgInfo[\s\S]{0,700}stageBgAssetFor\(cfg\.runtimeLevel\)/.test(render));
ok('B3 没有残留 stageBackgroundAssets[levelName]', !/stageBackgroundAssets\[levelName\]/.test(render));
ok('B4 没有残留按 runtimeLevel.name 直接查表', !/stageBackgroundAssets\[[^\]]*runtimeLevel\.name/.test(render));

console.log('\n== C. core 侧同口径（cityId 优先） ==');
ok('C1 ensureStageBackgroundAsset 用 cityId||name', /var key = String\(\(levelData && \(levelData\.cityId \|\| levelData\.name\)\) \|\| ''\);/.test(core));
ok('C2 未登记时用 level_pack 的 backgroundImage 兜底', /if \(!asset && levelData && levelData\.backgroundImage\)/.test(core));
ok('C3 食物池 cityId 优先', /STAGE_FOOD_POOLS\[level\.cityId\][\s\S]{0,60}STAGE_FOOD_POOLS\[level\.name\]/.test(core) || /STAGE_FOOD_POOLS\[targetLevel\.cityId\] \|\| STAGE_FOOD_POOLS\[targetLevel\.name\]/.test(core));

console.log('\n== D. 资源表键全是 cityId，无 L1..L12 ==');
ok('D1 core 无 L 位置键', !/\bL(1[0-2]|[1-9])\s*:\s*[\[{'"]/.test(core));
ok('D2 render 无 L 位置键', !/\bL(1[0-2]|[1-9])\s*:\s*[\[{'"]/.test(render));
ok('D3 game.js 无 L 位置键', !/\bL(1[0-2]|[1-9])\s*:\s*[\[{'"]/.test(game));
const bgBlock = core.slice(core.indexOf('var stageBackgroundAssets'), core.indexOf('function ensureStageBackgroundAsset'));
['forest', 'rural', 'shanghai', 'hangzhou', 'guangzhou', 'hongkong', 'dubai', 'tokyo', 'paris', 'newyork', 'mexicocity', 'taipei_night']
  .forEach(function (k) {
    ok('D4 背景表含 ' + k, new RegExp('\\b' + k + ':\\s*makeOnDemandImageAsset').test(bgBlock));
  });

console.log('\n== E. level_pack 与表键对齐（实际跑一遍取图） ==');
const lpRaw = fs.readFileSync(path.join(root, 'level_pack.json'), 'utf8').replace(/^\uFEFF/, '');
const lp = JSON.parse(lpRaw);
const formal = lp.stages.filter(function (s) { return !s.isTutorial; });
ok('E1 正式关 12 关', formal.length === 12, 'got ' + formal.length);

// 抽出 stageBgAssetFor 实跑：伪造 cfg.stageBackgroundAssets
const fnStart = render.indexOf('function stageBgAssetFor(');
const fnEnd = render.indexOf('  function drawStageBackgroundImage(', fnStart);
let fnSrc = render.slice(fnStart, fnEnd);
const sandbox = { cfg: { stageBackgroundAssets: {} } };
const factory = new Function('cfg', fnSrc + '\n return stageBgAssetFor;');
const stageBgAssetFor = factory(sandbox.cfg);

formal.forEach(function (s) {
  const fake = { ready: true, image: { width: 1, height: 1 }, src: s.backgroundImage };
  sandbox.cfg.stageBackgroundAssets[s.cityId] = fake;
});
let allHit = true, miss = [];
formal.forEach(function (s) {
  // 真实运行态：name 是位置名 L1..L12，cityId 才是资源键
  const got = stageBgAssetFor({ name: s.name, cityId: s.cityId });
  if (!got) { allHit = false; miss.push(s.title + '(' + s.name + '/' + s.cityId + ')'); }
});
ok('E2 12 关按 cityId 全部取到背景（含台北 L12）', allHit, miss.join(', '));

const taipei = formal.filter(function (s) { return s.cityId === 'taipei_night'; })[0];
ok('E3 台北 name 是位置名 L12', taipei && taipei.name === 'L12', taipei && taipei.name);
ok('E4 台北 title 已改为「台北」', taipei && taipei.title === '台北', taipei && taipei.title);
ok('E5 台北背景图文件存在', fs.existsSync(path.join(root, taipei.backgroundImage)), taipei.backgroundImage);
ok('E6 台北按 name 查不到、按 cityId 查得到（证明修复有效）',
  stageBgAssetFor({ name: 'L12' }) === null && !!stageBgAssetFor({ name: 'L12', cityId: 'taipei_night' }));

console.log('\n== F. 不回归 ==');
ok('F1 世界锁定绘制仍在（worldToScreenX 1:1）', /背景钉死在世界坐标上/.test(render) || /k \* wd - left/.test(render));
ok('F2 镜像平铺仍在', /镜像幅：水平翻转/.test(render));
ok('F3 formalStageTotal 仍在', /function formalStageTotal\(/.test(render));
ok('F4 safeCloudCall 仍在（v310）', /function safeCloudCall\(/.test(core));
ok('F5 角标为 v 数字', /fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

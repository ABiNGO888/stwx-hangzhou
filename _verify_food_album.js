/**
 * 静态验收：v115 24节气图鉴下滑·像素美食相册
 * 1) 数据结构：12 城、每城食物有像素图、文案两句、前两关去重
 * 2) 核心接入：require 数据、本地吃食物持久化、灰度、状态机、输入、下发
 * 3) 渲染接入：drawFoodAlbum + 覆盖分支
 * 4) 资源：城市隶书贴图 12 张、食物像素图齐全
 * 5) 格式：CRLF 一致 + node --check（由外部跑）
 */
const fs = require('fs');
const path = require('path');
process.chdir(__dirname);

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('  PASS ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
}

// ---------- 1. 数据 ----------
console.log('=== 1. 美食相册数据 ===');
const data = require('./runtime/food_album_data.js');
const CITIES = data.CITIES, FOODS = data.FOODS;
const boxTruth = require('./_verify_data/_food_box_truth.json');
const fontTruth = require('./_verify_data/_food_font_chars.json');
ok(Array.isArray(CITIES) && CITIES.length === 11, '[v126] CITIES=11 个城市（森林+农村合并）');
const expected = ['森林/农村','上海','杭州','广州','香港','迪拜','东京','巴黎','纽约','墨西哥','台北'];
ok(expected.every((n, i) => CITIES[i] && CITIES[i].name === n), '[v281] 城市顺序：森林/农村→上海→杭州→广州→香港→迪拜→东京→巴黎→纽约→墨西哥→台北（墨西哥城→墨西哥、台北夜市→台北）');
ok(CITIES.every(c => c.en && c.slug && Array.isArray(c.foods) && c.foods.length > 0), '每城含 en/slug/foods');
ok(CITIES.every(c => c.foods.length > 0 && c.foods.length <= 12), '每城食物按「有几样放几样」排列（每行6格，超出自然换行）');

// [v126] 森林/农村合并区块 + 用户指定分配
const fr = CITIES[0];
ok(fr.textTitle === true, '[v126] 森林/农村用毛笔字标题（无现成贴图）');
const wantFR = ['fruit_apple','fruit_orange','fruit_grapes','fruit_watermelon','tofu_pudding','roast_chicken','golden_sweet_potato','red_braised_pork'];
ok(JSON.stringify(fr.foods) === JSON.stringify(wantFR), '[v128] 森林/农村=苹果/橙子/葡萄/西瓜/豆腐脑/烤鸡/黄金番薯/红烧肉');
ok(JSON.stringify(CITIES[1].foods) === JSON.stringify(['cake','shengjian_bao','old_shanghai_scallion_pancake','scallion_oil_noodles']), '[v126] 上海=蛋糕/生煎包/老上海葱油饼/葱油拌面');
ok(CITIES[2].foods.indexOf('tofu_pudding') < 0 && CITIES[2].foods.indexOf('cake') < 0, '[v126] 杭州移走豆腐脑/蛋糕');
ok(CITIES[2].foods.indexOf('xionghuangjiu') >= 0 && foodOwners('xionghuangjiu').length === 1 && foodOwners('xionghuangjiu')[0] === '杭州', '[v133] 雄黄酒归属杭州且唯一');
ok(JSON.stringify(data.FOODS.xionghuangjiu.desc) === JSON.stringify(['相传能驱赶邪物','纯阳酒类饮品','在白蛇传中让白娘子现身']), '[v133] 雄黄酒说明改为驱邪/纯阳/白蛇传神话');
ok(JSON.stringify(data.FOODS.xionghuangjiu.box) === JSON.stringify([186,45,882,1171]), '[v134] 雄黄酒 box 为 [x,y,w,h] 而非 bbox，避免裁成竖条');
ok(CITIES[10].foods.indexOf('bubble_tea') >= 0, '[v126] 台北含珍珠奶茶');
function foodOwners(kind) { return CITIES.filter(function (c) { return c.foods.indexOf(kind) >= 0; }).map(function (c) { return c.name; }); }
ok(JSON.stringify(foodOwners('bubble_tea')) === JSON.stringify(['台北']), '[v280] 珍珠奶茶只在台北，不出现在其他城市');
ok(JSON.stringify(foodOwners('cake')) === JSON.stringify(['上海']), '[v130] 蛋糕只在上海，不出现在其他城市');
ok(!CITIES.some((c,i) => i>0 && (c.foods.indexOf('fruit_grapes')>=0 || c.foods.indexOf('roast_chicken')>=0 || c.foods.indexOf('golden_sweet_potato')>=0 || c.foods.indexOf('red_braised_pork')>=0)), '[v128] 新增田园食物只在森林/农村');

// 每城都有中文名 + 两句介绍 + 像素图存在
let missingImg = [], badDesc = [], badLabel = [];
CITIES.forEach(c => c.foods.forEach(k => {
  const f = FOODS[k];
  if (!f) { badLabel.push(k); return; }
  if (!f.label) badLabel.push(k);
  if (!Array.isArray(f.desc) || f.desc.length < 2 || f.desc.length > 3 || f.desc.some(function (x) { return !x || String(x).length > 13; })) badDesc.push(k);
  const img = f.image || ('res_core/foods/' + k + '.png');
  if (!fs.existsSync(path.join(__dirname, img))) missingImg.push(img);
}));
ok(badLabel.length === 0, '所有食物有中文名（缺=' + badLabel.join(',') + '）');
ok(badDesc.length === 0, '所有食物两句介绍齐全（缺=' + badDesc.join(',') + '）');
ok(missingImg.length === 0, '所有食物像素图存在（缺=' + missingImg.join(',') + '）');

// 城市隶书贴图 = 关卡开场同款
let missTitle = [];
CITIES.forEach(c => {
  if (c.textTitle) return;  // [v126] 合并城市用文字标题，不需要贴图
  const p = path.join(__dirname, 'stage_intro', 'title_' + c.slug + '.png');
  if (!fs.existsSync(p)) missTitle.push(c.slug);
});
ok(missTitle.length === 0 && CITIES[0].textTitle === true, '[v126] 10 城贴图齐全 + 森林/农村用文字标题（缺=' + missTitle.join(',') + '）');

// ---------- 2. core 接入 ----------
console.log('\n=== 2. core_runtime 接入 ===');
const core = fs.readFileSync(path.join(__dirname, 'runtime/core_runtime.js'), 'utf8');
ok(/require\('\.\/food_album_data'\)/.test(core), 'core require food_album_data');
ok(/var FOOD_EATEN_KEY = 'super_tongue_axi_v115_food_eaten'/.test(core), '本地吃食物持久化 KEY');
ok(/function foodEatenLoad\(\)/.test(core) && /function foodEatenMark\(kind\)/.test(core), '吃食物读写函数');
ok(/wx\.getStorageSync\(FOOD_EATEN_KEY\)/.test(core) && /wx\.setStorageSync\(FOOD_EATEN_KEY, set\)/.test(core), '本地存储 get/set');
ok(/function foodGrayFor\(kind, maxW, asset, box\)/.test(core), '[v167] 食物灰度函数带 box 参数');
ok(/c\.drawImage\(img, bx, by, cw, ch, 0, 0, w, h\)/.test(core), '[v167] 灰度图按 box 裁内容再缩放（修雄黄酒竖条）');
ok(/foodGrayFor\(kind, 152, asset, fi\.box \|\| null\)/.test(core) && /foodGrayFor\(selItem\.kind, 320, foodAssetFor\(selItem\.kind\), sf\.box \|\| null\)/.test(core), '[v167] 两处灰度生成都传 box');
ok(/function foodAssetFor\(kind\)/.test(core), '食物图片资产按需加载');
ok(/try \{ foodEatenMark\(food\.kind\); \}/.test(core), 'collectFood 吃到即标记');
ok(/var jieqiFood = \{ active: false/.test(core), '美食相册子状态');
ok(/function jieqiFoodEnter\(auto\)/.test(core) && /function jieqiFoodExit\(\)/.test(core), '进入/退出函数');
ok(/function jieqiFoodScroll\(dy(, fromInertia)?\)/.test(core) && /function jieqiFoodHit\(px, py\)/.test(core), '滚动/命中函数');
ok(/function jieqiFoodOpen\(i\)/.test(core) && /function jieqiFoodClose\(\)/.test(core), '放大/缩小函数');
ok(/function jieqiFoodSnapshot\(\)/.test(core), '状态下发快照');
ok(/foodAlbum: \(jieqiOpened && jieqiFood\.active\) \? jieqiFoodSnapshot\(\)/.test(core), 'r.jieqi.foodAlbum 下发给渲染层');
ok(/jieqiFoodReset\(\); \/\/ \[v115\]/.test(core), '状态重置接入');
// 输入接入
ok(/jieqiFood\.active && jieqiPhase === 'viewGrid'/.test(core), 'handlePress 美食相册分支');
ok(/\(jieqiPhase === 'viewGrid' \|\| _photoPhase\) && jieqiFood\.active\) \{[\s\S]{0,240}?jieqiFoodScroll\(-_fdy\)/.test(core), '[v154/v278] onTouchMove 跟手滚动（v278 照片态共用同一路径）');
ok(core.indexOf('_fdy < -46') >= 0 && core.indexOf('if (jieqiFoodEnter()) lastTouchStartY = ty;') >= 0, '[v154] onTouchMove 上滑进入/下滑打断');
ok(/jieqiOpened && jieqiFood\.active && \(nowMs\(\) - jieqiFood\.justEntered\) > 300/.test(core), 'onTouchEnd 点击判定');
ok(/jieqiFood\.tilt = \(Math\.random\(\) \* 2 - 1\) \* 0\.085/.test(core), '随机角度 ±5°');
// ✕ 优先级
const idxClose = core.indexOf('if (jieqiCloseHitNow(px, py))', core.indexOf("if (jieqiOpened) {", core.indexOf('function handlePress')));
const idxFood = core.indexOf('jieqiFood.active && jieqiPhase', core.indexOf('function handlePress'));
ok(idxClose >= 0 && idxFood >= 0 && idxClose < idxFood, '右上角 ✕ 判定在美食相册分支之前（能退出）');

// ---------- 3. 渲染接入 ----------
console.log('\n=== 3. render_runtime 接入 ===');
const render = fs.readFileSync(path.join(__dirname, 'runtime/render_runtime.js'), 'utf8');
ok(/function drawFoodAlbum\(J\)/.test(render), 'drawFoodAlbum 渲染函数');
ok(/function drawFoodZoomCard\(FA\)/.test(render), '放大卡片渲染');
ok(/function drawFoodPixel\(img, box, dx, dy, dw, dh\)/.test(render), '[v120] 像素内容居中绘制助手');
ok(/drawFoodPixel\(img, drawBox, ix \+ IMG_INSET/.test(render) && /var drawBox = f\.owned \? f\.box : null;/.test(render), '[v167] 网格未得灰度不再二次套 box（v177 坐标改 IMG_INSET）');
ok(/drawFoodPixel\(img, info\.owned \? info\.box : null, pxx/.test(render), '[v167] 放大卡未得灰度不再二次套 box');
ok(/var imgH = 336/.test(render) && /var pw = 216, ph = 216/.test(render), '[v123] 上半段3/5=336，像素图仍为216方形');
ok(/drawFoodPixel\(img, info\.owned \? info\.box : null, pxx, pyy, pw, ph\)/.test(render) && /pxx = px \+ Math\.round\(\(imgH - pw\) \/ 2\)/.test(render), '[v123/v167] 像素图按内容 bbox 居中于上半段（未得灰度已预裁不再套 box）');
ok(/drawFoodSeal\(fx \+ 58, infoY \+ 136, 50/.test(render), '[v137/v191] 放大卡章 r50、fx+58、infoY+136（三字更醒目）');
ok(!/drawFoodSeal\(ix \+ IMG_INSET/.test(render), '[v196] 浏览页格子不再盖章（已得彩色/未得黑白区分即可）');
ok(/box: fi\.box \|\| null/.test(core) && /box: sf\.box \|\| null/.test(core), '[v120] 快照透传 box');
ok(Object.keys(require('./runtime/food_album_data').FOODS).every(function (k) { var f = require('./runtime/food_album_data').FOODS[k]; return Array.isArray(f.box) && f.box.length === 4; }), '[v120] 42 种食物均有内容 bbox');
ok(/function drawFoodSeal\(cx, cy, r, owned, seed, fontCss, asset\)/.test(render), '[v123] 手刻圆章函数支持图片资源');
ok(/var ink = owned \? '#c62f26' : '#141414'/.test(render), '[v119] 已得朱砂红 / 未得墨黑');
ok(/var SEG = 28/.test(render) && /i === 3 \|\| i === 4 \|\| i === 17\) continue/.test(render), '[v119] 外圈分段短弧+刻痕缺口');
ok(/ctx\.rotate\(\(jit\(0\) - 0\.5\) \* 0\.26\)/.test(render), '[v119] 手工盖歪非制式');
ok(/asset && asset\.ready && asset\.image/.test(render) && /ctx\.drawImage\(asset\.image, -ss \/ 2/.test(render), '[v123] 章面用高清图片，非矢量像素章');
ok(/if \(f\.owned\) img =/.test(render) && /else img = f\.gray/.test(render), '[v196] 浏览页仅靠彩色/黑白区分，不依赖印章');
ok(/drawFoodSeal\(fx \+ \d+, infoY \+ \d+, \d+, !!info\.owned, info\.kind, brushCss, info\.owned \? FA\.sealOwned : FA\.sealNone\)/.test(render), '[v123] 放大卡章用同一套图片资源');
ok(!/ctx\.fillText\('锁'/.test(render.slice(render.indexOf('function drawFoodAlbum(J) {'), render.indexOf('function drawFoodZoomCard(FA) {'))), '[v119] 相册页旧右上角小锁绘制已移除');
ok(/selInfo = \{ kind: selItem\.kind/.test(core), '[v119] 快照携带 kind 供印章做稳定种子');
ok(/FA && FA\.active && pt >= 0\.999\)[\s\S]{0,400}drawFoodAlbum\(J\); drawJieqiCloseButton\(J\);[\s\S]{0,400}return;/.test(render), '[v124] 相册独立成页时直接绘制 + 唯一 ✕');
ok(/titleAsset/.test(render) && /city\.name/.test(render) && /city\.en/.test(render), '城市名+英文渲染');
ok(/if \(f\.owned\) img =/.test(render) && /else img = f\.gray/.test(render), '黑白/彩色按 owned');
ok(/ctx\.rotate\(tilt\)/.test(render), '放大卡片随机角度旋转');
ok(/ctx\.fillText\(l1, fx \+ fw - 10/.test(render) && /ctx\.fillText\(l2, fx \+ fw - 10/.test(render) && /ctx\.fillText\(l3, fx \+ fw - 10/.test(render), '[v137] 放大卡片三行介绍靠右下，右距10');
ok(/var fw = Math\.round\(VIEW_W \* 0\.62\)/.test(render) && /var capH = 190/.test(render) && /imgH = 336/.test(render), '[v135] 竖版卡：下半段说明区减一行高度至190');
ok(/infoY \+ 84/.test(render) && /infoY \+ 112/.test(render) && /infoY \+ 140/.test(render), '[v137] 介绍三行靠右下基线84/112/140，减少底部留白');
ok(/ctx\.scale\(0\.8, 0\.8\)/.test(render), '[v132] 放大卡整体缩放 0.8，卡片四周留白随之缩小');
ok(/pyy = py \+ Math\.round\(\(imgH - ph\) \/ 2\) \+ 12/.test(render), '[v132] 像素图下移 12px 减少图区下方留白');
ok(/ctx\.font = '36px ' \+ brushCss/.test(render) && /ctx\.fillText\(String\(info\.label \|\| ''\), fx \+ 20, infoY \+ 22\)/.test(render) && /drawFoodSeal\(fx \+ 58, infoY \+ 136, 50/.test(render), '[v137/v191] 名称靠左、说明靠右下，印章 r50');
ok(/VIEW_H - totalH\) \/ 2\) \+ 40/.test(render), '[v122] 卡片整体下移 40px');
ok(/roundRect\(ctx, fx - 12, fy - 12, fw \+ 24, totalH \+ 24, 18\); ctx\.stroke\(\)/.test(render) && /rgba\(176,132,42,\.62\)/.test(render), '[v123] 平滑圆角外框+内金线');
ok(/ctx\.lineJoin = 'round'/.test(render) && !/var qx = fx - 9/.test(render), '[v123] 去掉锯齿刻痕，改用圆角平滑外框');
ok(/ctx\.font = '21px ' \+ brushCss/.test(render) && !/function fitLine/.test(render), '[v123] 说明毛笔字21px、无截断');
ok(/function drawJieqiOverlayBase\(\)/.test(render) && /function drawJieqiOverlay\(\)/.test(render) && /ctx\.translate\(0, -pt \* VIEW_H\)/.test(render), '[v118] 节气与相册同一长卷连续过渡');
ok(/pageT: jieqiFood\.pageT/.test(core) && /jieqiFood\.pageT = 0; \/\/ \[v118\]/.test(core) && !/jieqiFood\.pageT >= 0\.55/.test(core), '[v118/v263] pageT 状态保留、命中门槛已取消（过渡期即可点）');


// ---------- [v123] 毛笔字体 / 印章资源 ----------
ok(/var FOOD_BRUSH_FONT_PATH = 'fonts\/food_brush\.ttf'/.test(core) && /wx\.loadFont\(FOOD_BRUSH_FONT_PATH\)/.test(core), '[v123] 专用毛笔字体主包加载');
ok(/foodFont: ensureFoodBrushFont\(\), sealOwned: foodSealAsset\(true\), sealNone: foodSealAsset\(false\)/.test(core), '[v123] 快照下发字体与印章资源');
ok(fs.existsSync(path.join(__dirname, 'fonts/food_brush.ttf')), '[v123] 毛笔字体文件存在');
ok(fs.existsSync(path.join(__dirname, 'res_ui/ui/food_seal_owned.png')) && fs.existsSync(path.join(__dirname, 'res_ui/ui/food_seal_none.png')), '[v123] 两枚手刻印章 PNG 存在');
// [v191] 「已得」章改「已品尝」：矢量兜底章面文字同步 + 章放大
ok(/ctx\.fillText\(owned \? '已品尝' : '未得'/.test(render), '[v191] 矢量兜底章面文字：已得→已品尝（未得不变）');


// [v195] 广州城市附注改文案
var _albumSrc = require('fs').readFileSync(path.join(__dirname, 'runtime/food_album_data.js'), 'utf8');
ok(/note: '日常但不平常的老广味道'/.test(_albumSrc), '[v195] 广州附注改为「日常但不平常的老广味道」');
ok(_albumSrc.indexOf('西关街巷的老广味道') < 0, '[v195] 旧附注「西关街巷的老广味道」已移除');

// [v194] 已点亮印章换成用户提供的红色毛笔「已品尝」圆章（透明底、章身占比~85%、显示尺寸不变）
var _sealP = path.join(__dirname, 'res_ui/ui/food_seal_owned.png');
var _sealInfo = require('child_process').execFileSync('python', ['-c',
  'from PIL import Image;import sys,numpy as np;i=Image.open(sys.argv[1]).convert("RGBA");a=np.array(i);al=a[:,:,3];op=a[:,:,:3][al>60];ys,xs=np.where(al>40);' +
  'print(i.size[0],i.size[1],round(xs.max()-xs.min()+1),round(op[:,0].mean()),round(op[:,1].mean()),round(int(((al==0).sum()>0))))', _sealP],
  {encoding:'utf8'}).trim().split(' ').map(Number);
ok(_sealInfo[0] === 256 && _sealInfo[1] === 256, '[v194] 已品尝印章 256×256 规格不变');
ok(_sealInfo[2] >= 200 && _sealInfo[2] <= 230, '[v194] 章身占比~85%（bbox=' + _sealInfo[2] + 'px），显示大小与原章一致');
ok(_sealInfo[3] > 150 && _sealInfo[4] < 80, '[v194] 章为红色毛笔章（R=' + _sealInfo[3] + '、G=' + _sealInfo[4] + '），非旧版暗红矢量');
ok(_sealInfo[5] === 1, '[v194] 印章透明底（四角 alpha=0，不盖白块）');

(function () {
  var buf = require('fs').readFileSync(path.join(__dirname, 'res_ui/ui/food_seal_owned.png'));
  ok(buf.length > 5000, '[v191] 已品尝印章 PNG 已重画（非占位，字节数=' + buf.length + '）');
})();
ok(/ctx\.imageSmoothingEnabled = true/.test(render) && /imageSmoothingQuality = 'high'/.test(render), '[v123] 卡片与印章平滑渲染，无锯齿');


// ---------- [v124] 唯一退出按钮 ----------
var _faBody = render.slice(render.indexOf('function drawFoodAlbum(J) {'), render.indexOf('function drawFoodZoomCard(FA) {'));
ok(!/drawJieqiCloseButton/.test(_faBody), '[v124] 相册页不再单独画 ✕');
var _gridBody = render.slice(render.indexOf('function drawJieqiOverlayBase() {'), render.indexOf('// [v118]'));
ok(!/drawJieqiCloseButton/.test(_gridBody), '[v124] 节气页不再单独画 ✕');
ok(!/hotspots\.jieqiClose/.test(_gridBody), '[v124] 不再清掉按钮热区');
ok((render.match(/drawJieqiCloseButton\(J\);/g) || []).length === 2, '[v124] 全局两处 wrapper 调用（含早退分支），同屏只见一枚');

// ---------- 4. 格式 ----------
console.log('\n=== 4. 文件格式 ===');
[['core_runtime.js', core], ['render_runtime.js', render]].forEach(([n, s]) => {
  const crlf = (s.match(/\r\n/g) || []).length, lf = (s.match(/\n/g) || []).length;
  ok(crlf === lf, n + ' CRLF 一致（' + crlf + '/' + lf + '）');
});

// ---------- 5. 自动下滑 + 常驻 ✕ ----------
console.log('\n=== 5. 自动下滑 + 右上角常驻 ✕ ===');
ok(/autoTriggered: false, autoHold: 0/.test(core) && /autoPhase: '', autoT: 0, autoFirst: false, autoDone: false/.test(core), '[v143] 自动导览状态字段');
ok(/function jieqiAutoTourBegin\(first\)/.test(core) && /function jieqiAutoTourUpdate\(dt\)/.test(core) && /function jieqiAutoTourCancel\(\)/.test(core), '[v143] 导览启动/推进/让出控制权三函数');
ok(/jieqiPhaseT >= JIEQI_FIRST_PHOTO_HOLD_SEC/.test(core) && /JIEQI_FIRST_PHOTO_HOLD_SEC = 4\.0/.test(core) &&
  /JIEQI_FOOD_HOLD_SEC = 3\.0/.test(core), '[v165] 首次今日相片停 4 秒即下滑；第二次仍 3 秒');
ok(/jieqiAutoTourBegin\(true\)/.test(core), '[v143] 相片停完直接进入相册导览（不再等歌曲结束）');
ok(/jieqiSecondAutoPhoto = true;[\s\S]{0,120}jieqiPhotoOpen\(_t - 1\)/.test(core) && /jieqiPhase === 'viewPhoto'[\s\S]{0,200}jieqiSecondAutoPhoto && jieqiPhaseT >= JIEQI_FOOD_HOLD_SEC[\s\S]{0,80}jieqiPhotoClose\(\)/.test(core) && /if \(jieqiTourAfterPhotoClose\) \{ jieqiTourAfterPhotoClose = false; jieqiAutoTourBegin\(false\); \}/.test(core), '[v163] 第二次扫光完弹今日相片，停 3 秒自动收起后下滑');
ok(/JIEQI_FOOD_SLIDE_SEC = 2\.4/.test(core) && /JIEQI_FOOD_SCROLL_SEC = 14\.0/.test(core), '[v143] 长卷过渡 2.4s + 相册匀速滑到底 14s');
ok(/jieqiFood\.scrollY = Math\.max\(0, Math\.min\(jieqiFood\.maxScroll, p \* jieqiFood\.maxScroll\)\)/.test(core), '[v143] 滑到底以 maxScroll 为终点');
ok(/jieqiFood\.autoT >= JIEQI_FOOD_BOTTOM_HOLD_SEC/.test(core) && /JIEQI_FOOD_BOTTOM_HOLD_SEC = 3\.0/.test(core) && /jieqiBeginClose\(\);   \/\/ 收回图鉴 → 首页/.test(core), '[v158] 到底停 3 秒后收回图鉴回首页');
ok(/jieqiAutoTourCancel\(\)/.test(core) && /jieqiFood\.autoDone = true;   \/\/ 本次不再自动收回/.test(core), '[v143] 手动触摸让出控制权，不再自动收回');
ok(/jieqiFood\.autoTriggered = true/.test(core), '进入后标记已触发（避免反复下滑）');
ok(/function jieqiFoodEnter\(auto\)/.test(core) && /jieqiFood\.enterK = auto \? 0 : 1/.test(core), '自动进入用 enterK=0 平滑滑入');
ok(/enterK = Math\.min\(1, jieqiFood\.enterK \+ d \/ JIEQI_FOOD_SLIDE_SEC\)/.test(core), '[v143] 长卷过渡按 2.4 秒推进');
ok(/jieqiFood\.pageT = ek < 0\.5 \? 4 \* ek \* ek \* ek : 1 - Math\.pow\(-2 \* ek \+ 2, 3\) \/ 2/.test(core), '[v143] 长卷仍用 easeInOutCubic 缓入缓出');
ok(/function jieqiTourEase\(u\)/.test(core) && /r = 0\.12, d = 1 - r/.test(core), '[v143] 相册滚动中段匀速、两端缓入缓出');
ok(/function jieqiFoodScroll\(dy, fromInertia\)/.test(core), '[v116] 滚动支持惯性通道');
ok(/jieqiFood\.vel = jieqiFood\.vel \* 0\.45 \+ _inst \* 0\.55/.test(core), '[v116] 跟手速度低通平滑');
ok(/jieqiFood\.flinging = Math\.abs\(jieqiFood\.vel\) > 90/.test(core), '[v116] 松手启动惯性阈值');
ok(/jieqiFood\.vel \*= Math\.pow\(0\.045, vdt\)/.test(core), '[v116] 惯性指数衰减');
ok(/jieqiFood\.flinging = false; jieqiFood\.vel = 0; jieqiFood\.dragging = true/.test(core), '[v116] 按下取消惯性');
ok(/var FOOD_TITLE_H = 60/.test(core) && /var TITLE_H = 58/.test(render), '[v116/v181] 关卡标题仍 60，相册城市贴图放大为 58');
ok(/cityHeadH: 96/.test(core) && /cityHeadH: 96/.test(render), '[v116] 城市名与食物靠近');
ok(/var rowX = Math\.floor\(\(VIEW_W - rowW\) \/ 2\)/.test(render) && /var x = Math\.floor\(\(VIEW_W - rowW\) \/ 2\)/.test(core), '[v116] 食物每行按实际数量居中（core/render 同坐标）');
ok(/enterEase = 1 - Math\.pow\(1 - enterK, 3\)/.test(render), '[v116] 入场缓出曲线');
ok(/translate\(0, -scrollY \+ enterOffset\)/.test(render) && /enterOffset = \(1 - enter(Ease|K)\) \* VIEW_H/.test(render), '渲染按 enterK(缓出) 从屏幕下方滑入');
ok(/pt >= 0\.999\)[\s\S]{0,400}drawFoodAlbum\(J\); drawJieqiCloseButton\(J\);/.test(render) && /    drawJieqiCloseButton\(J\);[\s\S]{0,700}\n  \}/.test(render), '[v124] ✕ 由 wrapper 统一绘制（常驻可退出）');
ok(/唯一退出按钮/.test(render), '✕ 常驻注释标记（v124 统一）');

// [v136] 程序判定位置：每个食物 box 必须等于源图 alpha>=40 内容 bbox [x,y,w,h]
console.log('=== 12. 食物图 box 程序校验 ===');
var boxKeys = Object.keys(boxTruth);
var boxChecked = 0;
boxKeys.forEach(function(k){
  var f = FOODS[k];
  if (!f) { ok(false, '[v136] 校验表项缺失于 FOODS: '+k); return; }
  var t = boxTruth[k].box;
  ok(JSON.stringify(f.box) === JSON.stringify(t), '[v136] '+f.label+' box='+JSON.stringify(t)+'（程序扫描 alpha bbox）');
  boxChecked++;
});
ok(boxChecked >= 48, '[v136] 全部 '+boxChecked+' 张食物图 box 均经程序判定');
console.log('\n=== 11. 毛笔字体覆盖图鉴全部文字 ===');
var fontChars = {};
for (var fc = 0; fc < fontTruth.chars.length; fc++) fontChars[fontTruth.chars.charAt(fc)] = true;
var fontMissing = [];
function fontCheck(ch) { if (ch && ch.charCodeAt(0) > 127 && !fontChars[ch] && fontMissing.indexOf(ch) < 0) fontMissing.push(ch); }
CITIES.forEach(function(c){ String(c.name || '').split('').forEach(fontCheck); });
Object.keys(FOODS).forEach(function(k){ var f = FOODS[k]; String(f.label || '').split('').forEach(fontCheck); (f.desc || []).forEach(function(d){ String(d).split('').forEach(fontCheck); }); });
'已得未得'.split('').forEach(fontCheck);
ok(fontMissing.length === 0, '[v138] 毛笔字体覆盖图鉴全部文字（含拌/熬/条），缺失: ' + (fontMissing.join('') || '无'));
ok(fs.existsSync(path.join(__dirname, 'fonts/food_brush.ttf')) && fontTruth.count >= 560, '[v138] 字库 ' + fontTruth.count + ' 字，覆盖全部图鉴文案');
ok(data.FOODS.gz_boat_congee.desc[0] === '渔家人在小艇上售卖', '[v138] 原字体无「疍」字形，艇仔粥说明改「渔家人」避免回退字体');
console.log('\n=== 12. 相册末尾落款「下一个城市 / 敬请期待」 ===');
var renderSrc = fs.readFileSync(path.join(__dirname, 'runtime/render_runtime.js'), 'utf8');
var coreSrc = fs.readFileSync(path.join(__dirname, 'runtime/core_runtime.js'), 'utf8');
ok(renderSrc.indexOf("ctx.fillText('下一个城市', VIEW_W / 2, y + 34)") >= 0, '[v146] 白色毛笔字「下一个城市」居中绘制在全部城市之后');
ok(/ctx\.font = '38px ' \+ brushFont/.test(renderSrc) && /ctx\.fillStyle = '#ffffff'; ctx\.shadowColor = 'rgba\(0,0,0,\.55\)'; ctx\.shadowBlur = 10/.test(renderSrc), '[v146] 落款用白色毛笔字 + 阴影');
ok(renderSrc.indexOf("ctx.fillText('敬请期待', VIEW_W / 2, y + 76)") >= 0, '[v146] 「敬请期待」小字在「下一个城市」正下方');
ok(/ctx\.font = '15px ' \+ UI_FONT/.test(renderSrc) && /rgba\(234,242,255,\.72\)/.test(renderSrc), '[v146] 敬请期待为浅色小字');
ok(/var contentH = y \+ 150;/.test(coreSrc), '[v146] 滚动高度预留落款区，滑到底可见落款');
'下一个城市敬请期待'.split('').forEach(fontCheck);
ok(fontMissing.length === 0, '[v146] 毛笔字库覆盖落款四字（个/敬/请/期），缺失: ' + (fontMissing.join('') || '无'));
console.log('\n=== 13. 标题下方提示小字 ===');
ok(renderSrc.indexOf("'上下滑动浏览城市，查看解锁美食卡片'") < 0 && renderSrc.indexOf("FA.sel >= 0 ? '再点一下收回 · ✕ 退出' : '上下滑动浏览城市，查看解锁美食卡片'") < 0,
  '[v278] 顶部操作提示小字已整体删除（用户定案：图鉴只留时钟条+板块标题，不再出现操作提示行）');
console.log('\n=== 14. 猪血糕介绍文案 ===');
var pigDesc = data.FOODS.taipei_pig_blood_cake.desc;
ok(pigDesc[0] === '糯米与猪血混合制作的蒸糕' && pigDesc[1] === '外皮撒满香菜和花生粉' && pigDesc[2] === '令人难忘的古早味',
  '[v153] 猪血糕介绍改糯米猪血蒸糕 / 香菜花生粉 / 古早味三行');
'糯米与猪血混合制作的蒸糕外皮撒满香菜和花生粉令人难忘的古早味'.split('').forEach(fontCheck);
ok(fontMissing.length === 0, '[v153] 毛笔字库覆盖猪血糕新文案（混/和/难/忘），缺失: ' + (fontMissing.join('') || '无'));
ok(fontTruth.count >= 593, '[v153] 字库 ' + fontTruth.count + ' 字');
console.log('\n=== 15. [v173] 相册网格格子白色卡片 ===');
var _faBody2 = renderSrc.slice(renderSrc.indexOf('function drawFoodAlbum(J) {'), renderSrc.indexOf('function drawFoodZoomCard(FA) {'));
ok(/\[v173\] 格子底板改白色卡片/.test(_faBody2) && /ctx\.fillStyle = '#ffffff';\s*roundRect\(ctx, ix, iy, cell, cell \+ GRID\.labelH, 6\); ctx\.fill\(\)/.test(_faBody2), '[v173] 整格（含底部名称条）底板改白纸 #ffffff');
ok(!/ctx\.fillStyle = '#111a2b'/.test(_faBody2), '[v173] 旧的深蓝底板 #111a2b 已移除');
ok(/shadowColor = 'rgba\(0,0,0,\.55\)'; ctx\.shadowBlur = 6; ctx\.shadowOffsetY = 3/.test(_faBody2) && /strokeStyle = 'rgba\(42,38,34,\.85\)'/.test(_faBody2), '[v173] 白卡加深色细边+柔和落影，从黑底浮出');
ok(/ctx\.fillStyle = '#e8e6e1';\s*roundRect\(ctx, ix \+ 2, iy \+ 2, cell - 4, cell - 4, 4\); ctx\.fill\(\)/.test(_faBody2), '[v179] 图片区浅灰托底加深到 #e8e6e1（原 #f4f2ee 太白）');
ok(/ctx\.fillStyle = f\.owned \? '#171717' : 'rgba\(23,23,23,\.55\)'/.test(_faBody2), '[v173] 名称文字改深色，白底可见（已得 #171717/未得 .55）');
ok(/ctx\.fillStyle = '#e8e8e8';\s*ctx\.fillRect\(ix \+ 2, iy \+ 2, cell - 4, cell - 4\)/.test(_faBody2), '[v173] 图片缺失兜底占位改浅灰，不再深蓝上叠白 6%');
console.log('\n=== 16. [v174/v186] 相册背景纹样 ===');
var _patPath = path.join(__dirname, 'res_ui', 'ui', 'food_pattern.png');
ok(fs.existsSync(_patPath), '[v174] 纹样资源 res_ui/ui/food_pattern.png 存在');
ok(/function foodPattern\(\)/.test(coreSrc) && /makeOnDemandImageAsset\('res_ui\/ui\/food_pattern\.png'\)/.test(coreSrc), '[v174] core 按需加载纹样资源');
ok(/patternAsset: foodPattern\(\)/.test(coreSrc), '[v174] 快照透传 patternAsset 给渲染层');
ok(/var pat = FA\.patternAsset;/.test(renderSrc) && /pat && pat\.ready && pat\.image/.test(renderSrc), '[v174] 渲染层取纹样资产并等加载完成');
ok(/ctx\.globalAlpha = 1;/.test(renderSrc) && /ctx\.drawImage\(pat\.image, _px, _py, PW, PH\)/.test(renderSrc), '[v182] 新黑金底图已够淡，平铺 alpha 0.13→1');
ok(/var PW = 480, PH = 1394;/.test(renderSrc), '[v182] tile 尺寸改为 480×1394（与资源一致）');
var _patBuf = fs.readFileSync(_patPath);
ok(_patBuf.readUInt32BE(16) === 480 && _patBuf.readUInt32BE(20) === 1394, '[v182] 底图实际像素 480×1394');
ok(_patBuf[25] === 2, '[v186] 底图必须是 RGB PNG（colorType=2），P 模式在微信端不显示');
ok(_patBuf.length < 2000000, '[v188] 提亮底图 ' + _patBuf.length + 'B（原素材 757,137B，v186 暗版 215,286B）');
ok(/\[v188\]/.test(renderSrc) && /均值 RGB 1\.9\/1\.3\/0\.5/.test(renderSrc), '[v188] 渲染层标注底图提亮版');
// v188：用 PIL 检查实际亮度——均值 R>8、峰值 R>100，确保真机看得见又不抢卡片
var _patBright = require('child_process').execFileSync('python', ['-c',
  'from PIL import Image,ImageStat;import sys;i=Image.open(sys.argv[1]).convert("RGB");' +
  's=ImageStat.Stat(i);print(round(s.mean[0],2),i.getextrema()[0][1])', _patPath],
  {encoding:'utf8'}).trim().split(' ').map(Number);
ok(_patBright[0] > 8 && _patBright[0] < 20, '[v188] 底图均值 R=' + _patBright[0] + '（>8 看得见，<20 不抢眼）');
ok(_patBright[1] > 100 && _patBright[1] < 160, '[v188] 底图峰值 R=' + _patBright[1] + '（100~160 暖金质感）');
// [v192] 再调暗一点点：均值/峰值不得回到 v188 的偏亮档（v188 均值11.3 峰值127，v192 10.5/116）
ok(_patBright[0] <= 11 && _patBright[1] <= 120,
  '[v192] 底图比 v188 略暗（均值 R=' + _patBright[0] + '<=11、峰值 R=' + _patBright[1] + '<=120，看得见但不抢眼）');
ok(/\[v192\]/.test(renderSrc) && /gain 1\.15→1\.05/.test(renderSrc), '[v192] 渲染层标注底图调暗版');
// [v193] 再调暗一点点：峰值 <=112（v192=116、v188=127），仍 >100 看得见
ok(_patBright[1] <= 112 && _patBright[1] > 100,
  '[v193] 底图峰值 R=' + _patBright[1] + '（100<峰值<=112，比 v192 更暗一点）');
ok(/\[v193\]/.test(renderSrc) && /gain 1\.05→1\.00/.test(renderSrc), '[v193] 渲染层标注再调暗版');
// [v304] 底纹改为只铺可见窗口：仍按 PH 网格对齐、随 scrollY 移动（相位不变），但不再从 0 平铺到长卷总高
ok(/for \(; _py < _pyEnd; _py \+= PH\)/.test(renderSrc) &&
   /var _py = Math\.floor\(Math\.max\(0, Math\.min\(patBottom, scrollY - PH\)\) \/ PH\) \* PH;/.test(renderSrc) &&
   /patBottom = Number\(L\.contentH\)/.test(renderSrc),
  '[v304] 底纹只铺可见窗口（v174 全量平铺长卷高度＝每帧白画十几行大图，中低端机图鉴滚动卡顿主因）');
// [v304] 美食卡屏外剔除：~140 张卡每帧只画可见的 4~6 行，屏外跳过（循环内无状态依赖）
ok(/if \(iy \+ cell \+ GRID\.labelH < scrollY - 8 \|\| iy > scrollY \+ VIEW_H \+ 8\) continue;/.test(renderSrc),
  '[v304] 美食卡屏外剔除（此前每帧把全部卡片走一遍 save/clip/drawImage/fillText）');
console.log('\n=== 17. [v176] 黄金番薯三行解说文案 + 长行自适应字号 ===');
var gp = data.FOODS.golden_sweet_potato.desc;
ok(gp[0] === '番薯又称红薯地瓜' && gp[1] === '富含淀粉纤维可促进肠道蠕动' && gp[2] === '阿蜥起飞的特殊道具',
  '[v176] 黄金番薯三行改为用户指定文案（第二行13字）');
var _zoomBody = renderSrc.slice(renderSrc.indexOf('function drawFoodZoomCard(FA) {'), renderSrc.indexOf('function drawJieqiOverlayBase()'));
ok(/var descMaxLen = Math\.max\(l1\.length, l2\.length, l3\.length, 1\)/.test(_zoomBody)
  && /var descAvail = fw - 111/.test(_zoomBody)
  && /var descFont = Math\.min\(21, Math\.floor\(descAvail \/ descMaxLen\)\)/.test(_zoomBody)
  && /ctx\.font = descFont \+ 'px ' \+ brushCss/.test(_zoomBody),
  '[v176] 三行说明按最长行字数自适应字号，不再固定21px顶边/压印章');
ok(/if \(descFont < 14\) descFont = 14/.test(_zoomBody) && /ctx\.fillText\(l1, fx \+ fw - 10/.test(_zoomBody),
  '[v176] 字号下限14px、三行仍靠右下 fx+fw-10');
'促蠕飞殊具'.split('').forEach(fontCheck);
ok(fontMissing.length === 0, '[v176] 毛笔字库覆盖新文案（促/蠕/飞/殊/具），缺失: ' + (fontMissing.join('') || '无'));
ok(fontTruth.count >= 599, '[v176] 字库 ' + fontTruth.count + ' 字（原593+新5）');
console.log('\n=== 17. [v177] 网格像素图离白卡边缘内缩 ===');
ok(/var IMG_INSET = 8;/.test(_faBody2)
  && /drawFoodPixel\(img, drawBox, ix \+ IMG_INSET, iy \+ IMG_INSET, cell - IMG_INSET \* 2, cell - IMG_INSET \* 2\)/.test(_faBody2),
  '[v177] 食物图像素图每边内缩 8px（原 2px 太贴白卡边缘）');
ok(/ctx\.fillStyle = '#e8e6e1';\s*roundRect\(ctx, ix \+ 2, iy \+ 2, cell - 4, cell - 4, 4\); ctx\.fill\(\)/.test(_faBody2),
  '[v179] 浅灰托底仍满铺当相框内衬，白卡→灰衬→食物图层次保留');
ok(!/drawFoodSeal\(ix \+ IMG_INSET/.test(_faBody2),
  '[v196] 浏览页格子内已无印章调用（放大卡才有）');
console.log('\n=== 18. [v179] 长名称自适应（不出框、不截断） ===');
ok(!/nm\.slice\(0, ?6\)/.test(_faBody2) && !/if \(nm\.length > 6\)/.test(_faBody2),
  '[v179] 旧的 6 字硬截断已移除（广式腊味煲仔饭不再丢字）');
ok(/var nameMaxW = cell - 8;/.test(_faBody2) && (/ctx\.measureText\(nm\)\.width > nameMaxW/.test(_faBody2) || /measureTextW\(ctx, nm, '[^']+' \+ brushFont\) > nameMaxW/.test(_faBody2)),
  '[v179] 名称按单元格可用宽实测，不再靠字数猜（[v297] 实测可走 measureTextW 每帧缓存，语义不变）');
ok(/ctx\.font = '14px ' \+ brushFont;/.test(_faBody2) && /ctx\.font = '12px ' \+ brushFont;/.test(_faBody2),
  '[v179] 放不下先由 14px 降到 12px（苏式绿豆汤不再贴边）');
ok(/var cut = Math\.ceil\(nm\.length \/ 2\);/.test(_faBody2)
  && /ctx\.fillText\(line1, nameCx, nameCy - 7\);/.test(_faBody2)
  && /ctx\.fillText\(line2, nameCx, nameCy \+ 7\);/.test(_faBody2),
  '[v179] 仍放不下拆两行（3+3 / 4+3），老上海葱油饼完整落在 30px 名称条内');
console.log('\n=== 19. [v180/v181] 城市标题 / 黄色说明行排版 ===');
ok(/ctx\.font = '28px ' \+ brushFont;/.test(_faBody2)
  && /ctx\.fillText\(city\.name, VIEW_W \/ 2, y \+ 26\);/.test(_faBody2),
  '[v278] 森林/农村毛笔字 28px、位置 y+26（三行拉开：行距统一 6px，原 4px/2px 太挤）');
ok(/ctx\.font = '12px ' \+ UI_FONT;/.test(_faBody2)
  && /ctx\.fillText\(city\.en, VIEW_W \/ 2, y \+ 52\);/.test(_faBody2),
  '[v278] 合并城市英文 12px、位置 y+52（说明行仍 y+72，与贴图标题版一致）');
ok(/var TITLE_H = 58;/.test(_faBody2)
  && /ctx\.drawImage\(ta\.image, \(VIEW_W - hw\) \/ 2, y \+ 4, hw, hh\);/.test(_faBody2),
  '[v181] 贴图城市标题高 52→58、上移到 y+4，底边仍 y+62');
ok(/ctx\.font = '19px ' \+ titleCss;/.test(_faBody2),
  '[v181] 无贴图兜底城市名 17px→19px');
ok(/rgba\(255,215,106,\.92\)/.test(_faBody2)
  && /ctx\.font = '16px ' \+ UI_FONT;/.test(_faBody2)
  && /y \+ GRID\.cityHeadH - 24/.test(_faBody2),
  '[v180] 黄色说明行 13px→16px、透明度 .78→.92、位置 y+88→y+72 离卡片 24px');
console.log('\n=== 20. [v293] 取消顶部固定带：底图归最底层，内容直通屏幕边缘 ===');
const _faBody3 = renderSrc.slice(
  renderSrc.indexOf('function drawFoodAlbum(J) {'),
  renderSrc.indexOf('function drawFoodZoomCard(FA) {'));
ok(/var clipTop = 0, clipBottom = VIEW_H;/.test(_faBody3)
  && !/var clipTop = 96/.test(_faBody3),
  '[v293] clipTop 96→0 / clipBottom→VIEW_H：固定头部带整段取消，卡片可滚出屏幕顶，不再被横版底图盖住');
ok(!/patHead/.test(_faBody3) && !/ctx\.rect\(0, 0, VIEW_W, clipTop\)/.test(_faBody3),
  '[v293] v204 标题区花纹贴片（patHead）整段删除：标题已随长卷滚动，贴片失去意义且在真机遮住上滑内容');
ok(/ctx\.beginPath\(\); ctx\.rect\(0, clipTop, VIEW_W, clipBottom - clipTop\); ctx\.clip\(\);/.test(_faBody3),
  '[v293] 滚动裁剪区改为全屏（0..VIEW_H），花纹 tile 仍是内容之下唯一的底图层');
console.log('\n结果: ' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

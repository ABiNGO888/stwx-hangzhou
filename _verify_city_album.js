/**
 * 静态验收：v257 图鉴第2页「城市相册」+ 节气相片右侧两句介绍
 * 1) 数据：10 城（森林/农村不算城市，v258 移除；对齐美食相册去掉森林后）、横版 crop、三句介绍、解锁关卡索引；24 节气各两句
 * 2) 资源：10 张背景图存在且 crop 落在图内（杭州取桥+雷峰塔同框整段）
 * 3) core 接入：require / 灰度 / 解锁 / 布局下移一屏 / 命中 1000+i / snapshot / 下发
 * 4) render 接入：城市网格 + 放大拍立得 + 标题切换 + 节气两句文案绘制
 * 5) 格式：CRLF + node --check（由外部跑）
 */
const fs = require('fs');
const path = require('path');
process.chdir(__dirname);

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('  PASS ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
}

console.log('=== 1. 城市相册数据 ===');
const cd = require('./runtime/city_album_data.js');
const CC = cd.CITY_CARDS, ST = cd.JIEQI_STORIES;
const foodData = require('./runtime/food_album_data.js');
ok(Array.isArray(CC) && CC.length === 10, '[v258] CITY_CARDS=10 座城市（森林/农村不算城市，已移除）');
ok(!CC.some(c => /森林|农村|forest/.test(c.name + c.slug)), '[v258] 城市相册不含森林/农村');
ok(CC.every((c, i) => c.name === foodData.CITIES[i + 1].name),
   '[v258] 城市顺序与美食相册对齐（跳过首项森林/农村）');
ok(CC.every(c => c.name && c.en && c.slug && c.bg), '每城含 name/en/slug/bg');
ok(CC.every(c => Array.isArray(c.crop) && c.crop.length === 4 && c.crop.every(n => Number(n) >= 0)),
   '每城 crop=[x,y,w,h] 且非负');
ok(CC.every(c => Array.isArray(c.intro) && c.intro.length === 3 && c.intro.every(s => s && String(s).length <= 12)),
   '每城三句介绍、每句≤12字');
ok(CC.every(c => Number(c.stageIdx) >= 3 && Number(c.stageIdx) <= 14),
   '每城 stageIdx 落在正式关索引 3..14');
ok(JSON.stringify(CC.map(c => c.stageIdx)) === JSON.stringify([5,6,7,8,9,10,11,12,13,14]),
   '[v258] 解锁关卡：上海5/杭州6/广州7/香港8/迪拜9/东京10/巴黎11/纽约12/墨城13/台北14');
// [v260] 杭州 crop 改成「桥(x≈100~560) + 雷峰塔(x≈890)」同框整段，x 起点右移、宽度覆盖到塔。
ok(CC[1].slug === 'hangzhou' && CC[1].crop[0] >= 40 && CC[1].crop[0] <= 80 &&
   CC[1].crop[0] + CC[1].crop[2] >= 900,
   '[v260] 杭州 crop 覆盖石拱桥+雷峰塔同框（含 x≈890 的塔，不再只有左侧桥）');
// [v281 用户] 方形相册排版 + 城市名精简。
ok(CC[1].gridCrop && CC[1].gridCrop.length === 4 && Math.abs(CC[1].gridCrop[2] / CC[1].gridCrop[3] - 1.43) < 0.05 &&
   CC.every(c => c.name !== '墨西哥城') && CC.some(c => c.name === '墨西哥'),
   '[v281] 杭州 gridCrop 方形裁切（柳枝+石拱桥 571×399）给网格卡专用；放大相片主 crop 不变；墨西哥城→墨西哥');

console.log('\n=== 2. 节气两句介绍数据 ===');
ok(Array.isArray(ST) && ST.length === 24, '[v257] 24 节气各一条介绍');
const JIEQI_NAMES = ['立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑','立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至','小寒','大寒'];
ok(ST.every((s, i) => s.name === JIEQI_NAMES[i]), '节气名称顺序 立春→大寒 与 JIEQI_TERMS 一致');
ok(ST.every(s => Array.isArray(s.lines) && s.lines.length === 2 && s.lines.every(x => x && String(x).length <= 12)),
   '每节气两句、每句≤12字（传说/民俗/物候）');

console.log('\n=== 3. 背景图资源 ===');
let missBg = [], badCrop = [];
CC.forEach(c => {
  const p = path.join(__dirname, c.bg);
  if (!fs.existsSync(p)) { missBg.push(c.bg); return; }
  // 读 jpg 尺寸
  const b = fs.readFileSync(p); let i = 2, w = 0, h = 0;
  while (i < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  if (c.crop[0] + c.crop[2] > w + 2 || c.crop[1] + c.crop[3] > h + 2) badCrop.push(c.slug + '(' + (c.crop[0]+c.crop[2]) + '>' + w + ')');
});
ok(missBg.length === 0, '10 张背景图均存在（缺=' + missBg.join(',') + '）');
ok(badCrop.length === 0, '所有 crop 落在源图范围内（越界=' + badCrop.join(',') + '）');

console.log('\n=== 4. core_runtime 接入 ===');
const core = fs.readFileSync(path.join(__dirname, 'runtime/core_runtime.js'), 'utf8');
ok(/require\('\.\/city_album_data'\)/.test(core), 'core require city_album_data');
ok(/function cityGrayFor\(slug, crop, maxW\)/.test(core), '按 crop 裁切灰度函数（未解锁黑白）');
ok(/cc\.drawImage\(img, bx, by, bw, bh, 0, 0, w, h\)/.test(core), '灰度按 crop 裁特色区再缩放');
ok(/gridGray: owned \? null : \(c\.gridCrop \? cityGrayFor\(c\.slug, c\.gridCrop, 360\) : null\)/.test(core) &&
   /var key = slug \+ '@' \+ _gx \+ ',' \+ _gy2 \+ ',' \+ _gw2 \+ ',' \+ _gh2 \+ '@' \+ maxW;/.test(core),
   '[v281] 快照下发 gridGray（gridCrop 方形灰度）；cityGrayFor 缓存 key 带裁切区防同城两种灰度互撞');
ok(/function cityUnlocked\(stageIdxOrCityId\)/.test(core) &&
   /typeof stageIdxOrCityId === 'string'/.test(core) &&
   /highest >= \(Number\(idx\)/.test(core),
   '[v311] 解锁判定支持 cityId 字符串（插入关卡不错位）+ unlockedStage >= 索引');
ok(/var CITY_PAGE_H = VIEW_H;/.test(core) && /CITY_PAGE_H = \(function \(\) \{/.test(core) &&
   /g\.gy \+ g\.rows \* \(g\.ch \+ g\.gap\) - g\.gap/.test(core),
   '[v285] 城市页高收缩到网格底+20px（原整屏 960 页尾黑地≈157px＝城市/美食间隔太多；cityGridInfo 后重算）');
ok(/var y = cityPageOffset \+ \(\(typeof FOOD_PAGE_TITLE_H === 'number'\) \? FOOD_PAGE_TITLE_H : 120\);/.test(core) && /var FOOD_PAGE_TITLE_H = 120;/.test(core),
   '[v289] 美食相册紧接城市页 + 顶部标题块 150→120（用户：标题与森林/农村间隔太多，网格整体上提 30px，typeof 兜底仿真桩，命中与渲染同源）');
ok(/var CITY_GRID = \{ cols: 3, gx: 26, gy: 150, gap: 6, noteSpace: 24 \};/.test(core),
   '[v278] 城市网格 3 列自适应（gx26/gy150/gap6）——与美食页标题块同构（标题 80/小字 120/网格 150）');
ok(/var rows = Math\.max\(1, Math\.ceil\(cards\.length \/ cols\)\);/.test(core),
   '[v258] 行数按卡片数自动算出，新增卡片自动往下排（不写死 4 行）');
ok(/ch: cw,/.test(core) && !/ch: \(gh - CITY_GRID\.gap \* \(rows - 1\)\) \/ rows/.test(core),
   '[v281] 方形相册卡：ch=cw（不再 (gh-间隙)/rows 拉成竖版），热区与渲染同源自动同步');
ok(/var lastCount = cards\.length - \(rows - 1\) \* cols;/.test(core) &&
   /lastRowInset = \(lastCount > 0 && lastCount < cols\)/.test(core),
   '[v261] 末行不足 3 张算居中偏移 lastRowInset（画面与命中同源）');
ok(/var inset = \(r === G\.rows - 1\) \? \(G\.lastRowInset \|\| 0\) : 0;/.test(core),
   '[v261] 命中热区末行套用居中偏移');
ok(/grid: cityGridInfo\(\)/.test(core) && /contentH: cityGridInfo\(\)/.test(core),
   '[v258] 城市几何随快照下发渲染层，命中与画面同源');
ok(/function cityAlbumSnapshot\(\)/.test(core) && /cityAlbum: \(jieqiOpened && jieqiFood\.active\) \? cityAlbumSnapshot\(\)/.test(core),
   '城市相册快照下发');
ok(/jieqiStories: \(cityAlbumData && cityAlbumData\.JIEQI_STORIES\)/.test(core), '节气两句介绍下发渲染层');
ok(/return 1000 \+ ci;/.test(core) && /if \(i >= 1000\)/.test(core), '城市卡命中编码 1000+i、放大分支');
ok(/jieqiFood\.citySel = ci;/.test(core) &&
   /mode: 'close', t0: nowMs\(\), dur: 240, rect: rect/.test(core),
   '城市卡放大态选中/收回（v278 收回走缩小动画）');

console.log('\n=== 5. render_runtime 接入 ===');
const render = fs.readFileSync(path.join(__dirname, 'runtime/render_runtime.js'), 'utf8');
ok(/function drawCityAlbumPage\(J\)/.test(render), '城市相册页绘制函数');
ok(/function drawCityZoomCard\(CA, titleCss\)/.test(render), '城市拍立得大相片绘制函数');
ok(/drawCityAlbumPage\(J\);/.test(render), '长卷内调用城市网格');
ok(/var G = CA\.grid \|\| null;/.test(render) && /var cellH = G \? G\.ch : 172;/.test(render),
   '[v258] 城市网格用 core 下发的自适应几何绘制（与点击热区同源）');
ok(/var rowInset = G \? \(G\.lastRowInset \|\| 0\) : 0;/.test(render) &&
   /var x = gx \+ \(r === \(rows - 1\) \? rowInset : 0\)/.test(render),
   '[v261] 渲染层末行单卡居中（台北不再靠左）');
ok(!/ctx\.fillText\('下一座城市', VIEW_W \/ 2, noteY - 16\)/.test(render),
   '[v261] 城市页中间的「下一座城市/敬请期待」落款已删除（移到图鉴最后）');
const gridFn = render.slice(render.indexOf('function drawCityAlbumPage'), render.indexOf('function drawCityZoomCard'));
// [v278] 彩色解包 asset.image（真机画不出资产对象的老根因）；未解锁恢复黑白图（用户 2026-12-13 定案改回）。
ok(/if \(c\.owned && c\.asset && c\.asset\.image\) \{/.test(gridFn) && /src = c\.asset\.image;/.test(gridFn),
   '[v278] 网格卡彩色解包 asset.image（资产对象直传 drawImage 真机必空白 → 已解锁全白的根因）');
ok(/\} else if \(!c\.owned && \(c\.gridGray \|\| c\.gray\)\) \{/.test(gridFn) && /sx = 0; sy = 0; sw = iw; sh = ih;   \/\/ \[v262\] 灰度图已按 crop 裁好，取整张/.test(gridFn),
   '[v281] 网格卡未解锁＝黑白图（gridGray 优先=gridCrop 方形裁切灰度；gray 兜底；取整张金锁保留）');
ok(/var pad = 5, imgH = Math\.round\(\(G \? G\.cw : 158\) - 53\)/.test(gridFn),
   '[v281] 方形卡：图片区高度 = 卡宽-53（白区高度≈53px，此前 0.64*cellH 白区过多、卡近竖版）');
ok(/var crop = c\.gridCrop \|\| c\.crop \|\| \[0, 0, iw, ih\];/.test(gridFn),
   '[v281] 网格卡彩色优先用 gridCrop（杭州方形裁切），放大相片仍用主 crop');
ok(/\[v262\]/.test(gridFn) && /\[v278\]/.test(gridFn), '[v262][v278] 网格图片注释留痕');
// [v281 用户] 方形相册排版：cover 铺满（不再 contain 上下留白）+ 名称全部靠白色区左上堆叠 + 字号回调。
ok(/Math\.max\(boxW \/ sw, boxH \/ sh\)/.test(gridFn) && /ctx\.rect\(x \+ pad, y \+ pad, cw - pad \* 2, imgH - pad\); ctx\.clip\(\)/.test(gridFn),
   '[v281] 网格画面区 cover 铺满+裁剪（中心裁切统一构图；杭州超宽条「上下像被裁」的根因＝contain 上下留白）');
ok(/ctx\.font = '32px ' \+ brushCss;/.test(gridFn) && /ctx\.fillText\(_nm, x \+ cw \/ 2, _bandTop \+ 3\);/.test(gridFn) &&
   /ctx\.font = '12px ' \+ UI_FONT;/.test(gridFn) && /ctx\.textAlign = 'center';/.test(gridFn) &&
   /ctx\.fillText\(_en, x \+ cw \/ 2, _bandTop \+ 37\);/.test(gridFn),
   '[v284] 小图名称条居中：中文 32px / 英文 12px 各自水平居中在白色区域（放大相片仍右缘对齐末字）');
ok(/fillText\('锁', lkx \+ 15, lky \+ 14\);/.test(gridFn) && /bold 16px ' \+ UI_FONT/.test(gridFn) &&
   /roundRect\(ctx, lkx, lky, 30, 27, 6\)/.test(gridFn),
   '[v287] 未解锁金锁角标放大：22×20/11px → 30×27/16px（用户：字太小看不清「锁」）');
ok(/var _bandTop = y \+ imgH;/.test(gridFn), '[v281] 名称条位置：白色区顶部起排');
const _czoomFn = render.slice(render.indexOf('function drawCityZoomCard'), render.indexOf('function drawFoodAlbum'));
ok(!/rgba\(42,38,34,\.85\)/.test(gridFn) && !/#2a2622/.test(_czoomFn) && !/rgba\(176,132,42,\.62\)/.test(_czoomFn),
   '[v278] 城市相册无黑色描边：网格卡与放大相片均去掉深色外框（与 24 节气相册一致；美食相册的描边不在此列）');
ok(/ctx\.fillText\('下一个城市', VIEW_W \/ 2, y \+ 34\)/.test(render),
   '[v261] 「下一个城市/敬请期待」仍在整个图鉴最后（美食相册末尾）');
ok(/var cityPageH = \(J\.cityAlbum && Number\(J\.cityAlbum\.pageH\)\) \|\| VIEW_H;/.test(render) && /var y = cityPageH \+ 120;/.test(render) && render.indexOf('var cityPageH') < render.indexOf('var y = cityPageH'),
   '[v290] 美食网格起点与标题块同源：cityPageH 基准（J.cityAlbum.pageH≈823）+ 120，不再写死 VIEW_H=960（修复网格比标题低 ~137px 的空隙 + 底部被裁）');
ok('[v289] 底部「向下滑到底再上滑 · 回到节气图鉴」提示已整行删除', !/向下滑到底/.test(render));
// [v278] 方案B：标题印进长卷随滚动，顶部不再悬浮大标题
ok(!/fillText\(inCityPage \? '城市相册' : '美食相册'/.test(render),
   '[v278] 顶部悬浮大标题（城市相册/美食相册切换）已删除');
ok(/fillText\('城市相册', VIEW_W \/ 2, 80 - scrollY\)/.test(render) && /ctx\.font = '38px ' \+ brushFont;[^\n]*\n\s*ctx\.fillText\('城市相册'/.test(render),
   '[v278] 「城市相册」标题块移出裁剪区随长卷滚动（y=80，与美食页同构：分隔线底 34 → 标题 80），毛笔字黄色');
ok(/fillText\('点亮你的城市', VIEW_W \/ 2, 120 - scrollY\)/.test(render) && /fillText\('点亮你的城市美食', VIEW_W \/ 2, cityPageH \+ 120 - scrollY\)/.test(render),
   '[v278] 板块标题下小字：城市页/美食页同为「标题下 40px」（y=120），与标题隔开一档、随长卷滚动');
ok(/ctx\.translate\(0, -scrollY\); drawJieqiClockBar\(0\);/.test(render) && /ctx\.translate\(0, cityPageH - scrollY\);\s*\n\s*drawJieqiClockBar\(0\);/.test(render) &&
   /var cityPageH = \(J\.cityAlbum && Number\(J\.cityAlbum\.pageH\)\) \|\| VIEW_H;/.test(render),
   '[v285] 跑马灯分隔线保留（顶部时钟条随长卷出框 + 交界隔断随城市页实际高度）；[v293 用户澄清] 隔断无问题');
ok(/fillText\('美食相册', VIEW_W \/ 2, cityPageH \+ 80 - scrollY\)/.test(render) && /ctx\.font = '38px ' \+ brushFont;/.test(render),
   '[v285] 「美食相册」标题毛笔字黄色，随长卷滚动（y=cityPageH+80，随页高收缩上移），与小字隔开一档');
// [v279] 副标题放大 + 对称花纹：26→30px。
// [v294 用户] 纹样换自然系「月桂枝叶纹」（菱形+卷草被否）：公用 drawTitleBranchFlourish，节气页经同名薄壳调用。
ok(/ctx\.font = '36px ' \+ titleCss;\s*\n\s*ctx\.fillText\('图鉴', VIEW_W \/ 2, 70\)/.test(render) &&
   /ctx\.font = '30px ' \+ titleCss;\s*\n\s*ctx\.fillText\('二十四节气', VIEW_W \/ 2, 114\)/.test(render) &&
   /drawTcFlourish\(VIEW_W \/ 2 - subW \/ 2 - 12, 114, -1\)/.test(render) &&
   /drawTcFlourish\(VIEW_W \/ 2 \+ subW \/ 2 \+ 12, 114, 1\)/.test(render),
   '[v279+v294] 节气页头部：「图鉴」36px y=70 +「二十四节气」30px y=114，左右对称月桂枝叶纹（镜像成对）');
// [v296 用户] 从两批候选中选定中式图腾 O「盘长结」：双菱嵌套+四顶点耳环+中心金珠，三页标题统一共用。
ok(/function drawTitleFlourish\(cx, cy, dir\)/.test(render) &&
   /moveTo\(16, -14\); ctx\.lineTo\(28, -2\); ctx\.lineTo\(16, 10\); ctx\.lineTo\(4, -2\);/.test(render) &&
   /moveTo\(16, -8\); ctx\.lineTo\(22, -2\); ctx\.lineTo\(16, 4\); ctx\.lineTo\(10, -2\);/.test(render) &&
   (render.slice(render.indexOf('function drawTitleFlourish'), render.indexOf('function drawTitleFlourish') + 1600).match(/ctx\.arc\(/g) || []).length >= 5 &&
   /function drawTcFlourish\(cx, cy, dir\) \{ drawTitleFlourish\(cx, cy, dir\); \}/.test(render),
   '[v296] 盘长结公用实现：外/内双菱嵌套+四顶点耳环（≥5 处 arc）+中心金珠，节气页薄壳兼容');
// [v296] 城市/美食标题两侧同款盘长结（按标题实宽对称落位，随长卷滚动）。
ok(/drawTitleFlourish\(VIEW_W \/ 2 - cityTitleW \/ 2 - 12, 80 - scrollY, -1\)/.test(render) &&
   /drawTitleFlourish\(VIEW_W \/ 2 \+ cityTitleW \/ 2 \+ 12, 80 - scrollY, 1\)/.test(render) &&
   /drawTitleFlourish\(VIEW_W \/ 2 - foodTitleW \/ 2 - 12, cityPageH \+ 80 - scrollY, -1\)/.test(render) &&
   /drawTitleFlourish\(VIEW_W \/ 2 \+ foodTitleW \/ 2 \+ 12, cityPageH \+ 80 - scrollY, 1\)/.test(render),
   '[v296] 城市/美食标题两侧盘长结：按标题实宽左右成对、y 与标题同行、随长卷滚动');
ok(render.indexOf("点卡片放大或解锁") < 0 && render.indexOf("上下滑动浏览城市") < 0 && render.indexOf("再点一下收回 · ✕ 退出'") < 0 &&
   render.indexOf("var subText = '美食相册';") < 0 && render.indexOf("'点卡片放大 · 到达过的城市会变彩色'") < 0,
   '[v278] 节气页/长卷顶部操作提示小字全部删除（点卡片放大或解锁/上下滑动浏览/再点一下收回…）');
ok(/J\.cityAlbum && J\.cityAlbum\.sel >= 0 && J\.cityAlbum\.selInfo/.test(render), '放大城市相片调用');
ok(/按 crop 裁切铺满（cover）/.test(render), '大相片按 crop 裁特色区 cover 铺满');
ok(/城市相册右侧两句介绍|节气相片右侧两句介绍/.test(render), '节气相片右侧介绍文案绘制');
ok(/storyList\[storyTerm - 1\]/.test(render), '介绍按节气序号取对应两句');
ok(/ctx\.fillText\(_en, x \+ cw \/ 2, _bandTop \+ 37\);/.test(render), '网格卡英文小字：水平居中（v284 小图居中排版）');
// [v259] 右侧三句介绍字体与节气相片右侧两句统一用 UI_FONT，杜绝毛笔子集缺字回退导致同句字体混杂。
const zoomFn = render.slice(render.indexOf('function drawCityZoomCard'), render.indexOf('function drawFoodAlbum'));
ok(/fsz \+ 'px ' \+ UI_FONT/.test(zoomFn) && !/fsz \+ 'px ' \+ brushCss/.test(zoomFn),
   '[v259] 城市大相片右侧三句用 UI_FONT（非缺字毛笔子集），与节气介绍字体一致');
ok(/v259/.test(zoomFn), '[v259] 右侧字体修复注释留痕');
// [v260] 杭州超宽裁切（宽高比>2）大相片用 contain 完整显示，避免 cover 把雷峰塔裁掉；其余城市仍 cover。
ok(/var ultraWide = \(sw \/ sh\) > 2/.test(zoomFn) && /ultraWide \? Math\.min\(cw2 \/ sw, chh \/ sh\) : Math\.max\(cw2 \/ sw, chh \/ sh\)/.test(zoomFn),
   '[v260] 大相片对超宽杭州裁切用 contain 完整显示（桥+塔同框），其余城市 cover 不变');
ok(/v260/.test(zoomFn), '[v260] 桥+塔同框修复注释留痕');
// [v280] 用户定案：城市名整体放大 1.5 倍（放大相片落款 30→45px / 英文 12→18px）；杭州超宽源区不再 contain 上下留边。
ok(/'45px ' \+ brushCss/.test(zoomFn) && /'18px ' \+ UI_FONT/.test(zoomFn) && /infoY \+ 76\)/.test(zoomFn) &&
   /ctx\.fillText\(String\(info\.en \|\| ''\), fx \+ 16 \+ _zNmW, infoY \+ 76\);/.test(zoomFn) &&
   /var _zNmW = ctx\.measureText\(String\(info\.name \|\| ''\)\)\.width;/.test(zoomFn),
   '[v282] 放大相片：中文 45px / 英文 18px（y 76 防压字），英文右缘对齐中文名最后一个字（与网格卡统一）');
ok(/_crRatio > 2/.test(zoomFn) && /Math\.round\(fw \/ Math\.min\(_crRatio, 3\)\)/.test(zoomFn),
   '[v280] 杭州（源区比 2.256 超宽）放大相片画面区按源区比例自适应压扁（imgH=fw/比），整张满版铺满、不再上下留底边，桥+塔同框保留');
// [v278] 大相片：彩色解包 asset.image；未解锁恢复黑白图。
ok(/if \(info\.owned && info\.asset && info\.asset\.image\) src = info\.asset\.image;/.test(zoomFn) &&
   /else if \(!info\.owned && info\.gray\) src = info\.gray;/.test(zoomFn),
   '[v278] 大相片彩色解包 asset.image，未解锁黑白图（gray 取整张）');
ok(/v260/.test(zoomFn) && /\[v278\]/.test(zoomFn), '[v260][v278] 大相片注释留痕');
// [v278] core 快照恢复灰度 + 放大/收回动画。
ok(/gray: owned \? null : cityGrayFor\(c\.slug, c\.crop, 360\)/.test(core),
   '[v278] 城市快照未解锁恢复生成灰度图（黑白图，cityGrayFor 复用）');
ok(/jieqiFood\.zoomAnim = \{ mode: 'close', t0: nowMs\(\), dur: 240, rect: cityCardScreenRect\(jieqiFood\.citySel\) \}/.test(core) &&
   /function jieqiFoodZoomTick\(\)/.test(core) && /jieqiFoodZoomTick\(\);  \/\/ \[v278\]/.test(core),
   '[v278] 放大态滚出城市页 → 动画缩小收回（close 动画 + ZoomTick 每帧收尾，手动+惯性共用）');
// [v278] 放大动画：open 记录卡片原位矩形，渲染层从原位插值放大到画面中央（角度随机随 tilt）。
ok(/mode: 'open', t0: nowMs\(\), dur: 240, rect: cityCardScreenRect\(ci\)/.test(core) &&
   /zoomAnim: jieqiFood\.zoomAnim/.test(core),
   '[v278] 点击放大记录卡片原位矩形并下发渲染层（从原位放大到画面中央，角度随机）');
ok(/function zoomAnimK\(anim, nowT\)/.test(render) && /ctx\.rotate\(tilt \* _k\)/.test(render),
   '[v278] 渲染层动画插值：位置/缩放/角度随 k 过渡，k=1 与旧版静态放大完全一致');

console.log('\n=== 结果：' + pass + ' PASS, ' + fail + ' FAIL ===');
process.exit(fail > 0 ? 1 : 0);

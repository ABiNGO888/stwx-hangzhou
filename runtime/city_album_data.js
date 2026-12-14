'use strict';
// [v258 · 2026-12-13] 阿蜥的城市相册 —— 图鉴第 2 页（二十四节气 → 城市相册 → 美食相册）。
// 版面与节气一致：3 列自适应网格，卡片铺满一屏，点开放大成横版拍立得相片。
// 每城：中文名 / 英文小字 / 背景图 / 从横版全景里裁出的横版特色区 crop=[x,y,w,h]（源图像素，约 1.78:1）/
//       到达该城所需关卡索引 stageIdx（progress.unlockedStage >= stageIdx 即解锁彩色）/ 三句介绍（据公开资料，不杜撰）。
// 顺序与 food_album_data.CITIES 对齐（森林/农村不算城市，v258 移除）；中文/英文与关卡开场 title 贴图同源。
//
// ★ 图片统一取 res_scene/backgrounds 下已有背景图，不新增资源、不增包体。
// ★ 未解锁时同一 crop 走灰度缓存；解锁后彩色原件。
// ★ 杭州 crop（v260 改）：取「石拱桥(左, x≈100~560) + 雷峰塔(右, x≈890)」整段，宽超 2:1；
//   大相片对这种超宽裁切用完整显示（contain 上下留底边），保证桥和塔同框（用户 2026-12-13 指定）。

var CITY_CARDS = [
  {
    name: '上海', en: 'SHANGHAI', slug: 'shanghai',
    bg: 'res_scene/backgrounds/bg_city.jpg', crop: [560, 0, 812, 457], stageIdx: 5,
    intro: ['黄浦江畔的摩登都会', '东方明珠映着外滩', '石库门里藏着海派味']
  },
  {
    name: '杭州', en: 'HANGZHOU', slug: 'hangzhou',
    bg: 'res_scene/backgrounds/bg_hangzhou.jpg', crop: [60, 0, 900, 399], stageIdx: 6,
    // [v281] 网格卡专用方形裁切（源图 2165×399 全高超宽，主 crop 在方形画面区里会变成细条）：
    //   取「柳枝+石拱桥+桃林」1.43:1 区段铺满网格画面区；放大相片仍用主 crop 保桥+塔同框。
    gridCrop: [140, 0, 571, 399],
    intro: ['西湖山水甲天下', '断桥残雪伴着雷峰塔', '龙井茶香飘满城']
  },
  {
    name: '广州', en: 'GUANGZHOU', slug: 'guangzhou',
    bg: 'res_scene/backgrounds/bg_guangzhou.jpg', crop: [980, 0, 1217, 685], stageIdx: 7,
    intro: ['千年商都珠江畔', '小蛮腰点亮夜色', '一盅两件叹早茶']
  },
  {
    name: '香港', en: 'HONG KONG', slug: 'hongkong',
    bg: 'res_scene/backgrounds/bg_hongkong.jpg', crop: [650, 0, 866, 487], stageIdx: 8,
    intro: ['维多利亚港两岸', '霓虹灯映着叮叮车', '东方之珠不夜城']
  },
  {
    name: '迪拜', en: 'DUBAI', slug: 'dubai',
    bg: 'res_scene/backgrounds/bg_dubai.jpg', crop: [880, 0, 866, 487], stageIdx: 9,
    intro: ['沙漠中崛起的城', '哈利法塔直插云霄', '帆船酒店闻名世界']
  },
  {
    name: '东京', en: 'TOKYO', slug: 'tokyo',
    bg: 'res_scene/backgrounds/bg_tokyo.jpg', crop: [300, 0, 1212, 682], stageIdx: 10,
    intro: ['传统与霓虹交织', '东京塔夜色温柔', '樱花落满街巷']
  },
  {
    name: '巴黎', en: 'PARIS', slug: 'paris',
    bg: 'res_scene/backgrounds/bg_paris.jpg', crop: [560, 0, 1212, 682], stageIdx: 11,
    intro: ['塞纳河畔的浪漫', '铁塔映着落日余晖', '咖啡香飘满街头']
  },
  {
    name: '纽约', en: 'NEW YORK', slug: 'newyork',
    bg: 'res_scene/backgrounds/bg_newyork.jpg', crop: [700, 0, 1212, 682], stageIdx: 12,
    intro: ['不眠的曼哈顿', '霓虹广告彻夜闪烁', '街角披萨香气四溢']
  },
  {
    name: '墨西哥', en: 'MEXICO', slug: 'mexicocity',
    bg: 'res_scene/backgrounds/bg_mexicocity.jpg', crop: [750, 0, 1212, 682], stageIdx: 13,
    intro: ['高原上的古老都城', '教堂钟声悠扬回荡', '玛雅遗风仍在']
  },
  {
    name: '台北', en: 'TAIPEI', slug: 'taipei_night',
    bg: 'res_scene/backgrounds/bg_taipei_night.jpg', crop: [700, 0, 1088, 612], stageIdx: 14,
    intro: ['灯火通明的夜市', '牌楼之下人声鼎沸', '小吃香气扑面而来']
  }
];

// [v257] 二十四节气各两句介绍（传说 / 民俗 / 物候，据公开资料，按 term 1..24 索引）。
var JIEQI_STORIES = [
  { name: '立春', lines: ['东风解冻，蛰虫始振', '打春牛，咬春饼迎新'] },
  { name: '雨水', lines: ['獭祭鱼，鸿雁来', '回娘家送罐罐肉接寿'] },
  { name: '惊蛰', lines: ['桃始华，仓庚鸣', '祭白虎，炒豆驱虫害'] },
  { name: '春分', lines: ['昼夜均分，燕子北归', '竖蛋祈福，岭南吃春菜'] },
  { name: '清明', lines: ['气清景明，万物皆显', '扫墓踏青，插柳放纸鸢'] },
  { name: '谷雨', lines: ['雨生百谷，茶香正好', '赏牡丹，祭仓颉祈丰收'] },
  { name: '立夏', lines: ['蝼蝈鸣，蚯蚓出', '立夏称人，挂蛋吃蛋'] },
  { name: '小满', lines: ['麦粒渐满，尚未全熟', '小满动三车，祭蚕神'] },
  { name: '芒种', lines: ['有芒之谷，可以播种', '送花神，煮青梅饯春'] },
  { name: '夏至', lines: ['日北至，昼最长', '吃过夏至面，一天短一线'] },
  { name: '小暑', lines: ['温风至，蟋蟀居壁', '食新米，黄鳝赛人参'] },
  { name: '大暑', lines: ['腐草为萤，土润溽暑', '饮伏茶，晒伏姜吃仙草'] },
  { name: '立秋', lines: ['一叶知秋，凉风白露', '贴秋膘，啃秋吃西瓜'] },
  { name: '处暑', lines: ['鹰乃祭鸟，天地始肃', '处暑送鸭，无病各家'] },
  { name: '白露', lines: ['鸿雁来，群鸟养羞', '收清露，喝白露米酒'] },
  { name: '秋分', lines: ['雷收声，昼夜均分', '祭月赏桂，庆丰收节'] },
  { name: '寒露', lines: ['露气寒冷，将凝结也', '登高赏菊，吃芝麻润燥'] },
  { name: '霜降', lines: ['豺乃祭兽，草木黄落', '吃柿子，补冬不如补霜降'] },
  { name: '立冬', lines: ['水始冰，地始冻', '立冬补冬，补嘴空'] },
  { name: '小雪', lines: ['虹藏不见，闭塞成冬', '小雪腌菜，冬腊风腌'] },
  { name: '大雪', lines: ['鹖鴠不鸣，虎始交', '大雪腌肉，封河赏雪'] },
  { name: '冬至', lines: ['日南至，昼短夜长', '冬至大如年，吃饺子汤圆'] },
  { name: '小寒', lines: ['雁北乡，鹊始巢', '踏雪探梅，九九消寒'] },
  { name: '大寒', lines: ['鸡始乳，水泽腹坚', '除旧饰新，腌年肴迎岁'] }
];

module.exports = { CITY_CARDS: CITY_CARDS, JIEQI_STORIES: JIEQI_STORIES };

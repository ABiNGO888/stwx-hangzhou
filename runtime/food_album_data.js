'use strict';
// [v115 · 2026-12-09] 阿蜥的美食相册 —— 12 关城市像素美食数据。
// 每关：城市中文名 / 英文（复用 stage_intro 隶书贴图）/ 贴图 slug / 食物 kind 列表。
// [v118] 食物介绍改为最多三行、每行不超过 13 字：缘起/传说在前，口感在后，均据公开资料撰写不杜撰。
// [v126] 森林+农村合并为「森林/农村」：田园时令（水果/豆腐脑/烤鸡/黄金番薯）；上海=蛋糕+上海小吃；台湾=珍珠奶茶。
//
// 说明：城市名贴图沿用进入关卡时的隶书白字图 stage_intro/title_<slug>.png（图内已含英文），
// 因此相册里城市名称与英文小字不需要另做字体，直接复用该贴图即可与关卡开场完全一致。

var CITIES = [
  {
    name: '森林/农村', en: 'FOREST / COUNTRY', slug: 'forest', theme: 'forest',
    note: '田园里的时令滋味',
    textTitle: true,   // [v126] 合并关无现成贴图，直接用毛笔字画「森林/农村」
    foods: ['fruit_apple', 'fruit_orange', 'fruit_grapes', 'fruit_watermelon', 'tofu_pudding', 'roast_chicken', 'golden_sweet_potato', 'red_braised_pork']
  },
  {
    name: '上海', en: 'SHANGHAI', slug: 'shanghai', theme: 'city',
    note: '弄堂口的海派味道',
    foods: ['cake', 'shengjian_bao', 'old_shanghai_scallion_pancake', 'scallion_oil_noodles']
  },
  {
    name: '杭州', en: 'HANGZHOU', slug: 'hangzhou', theme: 'hangzhou',
    note: '西湖边的江南名菜',
    foods: ['dongpo_pork', 'dingsheng_gao', 'longjing_xiaren', 'xihu_cuyu', 'sushi_lvdoutang', 'xionghuangjiu']
  },
  {
    name: '广州', en: 'GUANGZHOU', slug: 'guangzhou', theme: 'guangzhou',
    note: '西关街巷的老广味道',
    foods: ['gz_claypot_rice', 'gz_boat_congee', 'gz_chicken_biscuit', 'gz_beef_offal', 'gz_rice_noodle_roll', 'gz_herbal_tea']
  },
  {
    name: '香港', en: 'HONG KONG', slug: 'hongkong', theme: 'hongkong',
    note: '茶餐厅里的港式经典',
    foods: ['char_siu_bao', 'roast_goose', 'hk_yuanyang_milk_tea']
  },
  {
    name: '迪拜', en: 'DUBAI', slug: 'dubai', theme: 'dubai',
    note: '沙漠城市的街头小吃',
    foods: ['shawarma', 'samosa', 'kebab']
  },
  {
    name: '东京', en: 'TOKYO', slug: 'tokyo', theme: 'tokyo',
    note: '东京街头的日式风味',
    foods: ['tokyo_sushi', 'tokyo_takoyaki', 'tokyo_taiyaki']
  },
  {
    name: '巴黎', en: 'PARIS', slug: 'paris', theme: 'paris',
    note: '塞纳河畔的法式甜点',
    foods: ['paris_croissant', 'paris_macaron', 'paris_crepe']
  },
  {
    name: '纽约', en: 'NEW YORK', slug: 'newyork', theme: 'newyork',
    note: '曼哈顿的街头经典',
    foods: ['newyork_pizza', 'newyork_hotdog', 'newyork_cheesecake']
  },
  {
    name: '墨西哥城', en: 'MEXICO CITY', slug: 'mexicocity', theme: 'mexico',
    note: '烈日下的拉美风味',
    foods: ['mexico_taco', 'mexico_churro', 'mexico_tamale']
  },
  {
    name: '台北夜市', en: 'TAIPEI NIGHT', slug: 'taipeinight', theme: 'taipei_night',
    note: '夜市灯下的台湾小吃',
    foods: ['bubble_tea', 'gua_bao', 'pineapple_cake', 'taipei_stinky_tofu', 'lurou_fan', 'taipei_pig_blood_cake']
  }
];

// 每种食物的中文名与两句介绍。image 缺省时按 res_core/foods/<kind>.png 拼。
var FOODS = {
  // —— 台湾 / 通用 ——
  bubble_tea:       { label: '珍珠奶茶', box: [24,8,76,108], image: 'res_core/foods/bubble_tea.png', desc: ['源自台湾的珍珠茶饮', '茶香裹弹牙粉圆', '甜而不腻嚼劲足'] },
  pineapple_cake:   { label: '凤梨酥', box: [8,24,88,80], image: 'res_core/foods/pineapple_cake.png', desc: ['台湾节庆待客糕点', '酥皮裹酸甜凤梨馅', '一口满嘴果香'] },
  scallion_pancake: { label: '葱抓饼', box: [8,20,108,88], image: 'res_core/foods/scallion_pancake.png', desc: ['台湾夜市经典面食', '外皮焦脆内里柔韧', '撕开葱香扑面'] },
  oyster_omelet:    { label: '蚵仔煎', box: [8,20,108,84], image: 'res_core/foods/oyster_omelet.png', desc: ['闽南沿海经典小吃', '鲜蚵配粉浆煎制', '软糯鲜甜蘸辣酱'] },
  lurou_fan:        { label: '卤肉饭', box: [8,20,108,88], image: 'res_core/foods/lurou_fan.png', desc: ['台湾家常主食', '五花肉丁慢卤浇饭', '油亮入味不腻'] },
  gua_bao:          { label: '刈包', box: [12,8,104,88], image: 'res_core/foods/gua_bao.png', desc: ['又称割包的夜市主食', '软韧面皮夹卤肉', '咸香带点酸甜'] },
  cake:             { label: '蛋糕', box: [8,8,108,108], image: 'res_core/foods/cake.png', desc: ['西式甜点生日最常见', '松软蛋香入口绵密'] },
  fruit_apple:      { label: '苹果', box: [12,8,100,108], image: 'res_core/foods/fruit_apple.png', desc: ['温带果树果实', '脆嫩多汁甜中带酸'] },
  fruit_orange:     { label: '橙子', box: [8,8,108,108], image: 'res_core/foods/fruit_orange.png', desc: ['柑橘类原产亚洲', '果瓣饱满汁水丰盈'] },
  fruit_grapes:     { label: '葡萄', box: [8,12,108,104], image: 'res_core/foods/fruit_grapes.png', desc: ['古老藤本果树果实', '果串颗颗饱满', '酸甜多汁带果香'] },
  fruit_watermelon: { label: '西瓜', box: [8,16,108,96], image: 'res_core/foods/fruit_watermelon.png', desc: ['夏日消暑瓜果', '瓜瓤沙脆汁水足', '清甜解渴透心凉'] },
  roast_chicken:    { label: '烤鸡', box: [8,16,108,92], image: 'res_core/foods/roast_chicken.png', desc: ['整鸡腌制后烤制', '外皮焦脆油亮', '肉质鲜嫩多汁'] },
  red_braised_pork: { label: '红烧肉', box: [4,20,120,87], image: 'res_core/foods/red_braised_pork.png', desc: ['五花肉慢火红烧', '色如琥珀油亮', '肥而不腻入口即化'] },
  golden_sweet_potato: { label: '黄金番薯', box: [4,12,112,100], image: 'res_core/foods/golden_sweet_potato.png', desc: ['番薯又称红薯地瓜', '富含淀粉纤维可促进肠道蠕动', '阿蜥起飞的特殊道具'] },
  shengjian_bao:    { label: '生煎包', box: [8,12,108,104], image: 'res_core/foods/shengjian_bao.png', desc: ['上海弄堂经典点心', '平底锅煎至底脆', '皮薄汤鲜撒芝麻'] },
  old_shanghai_scallion_pancake: { label: '老上海葱油饼', box: [8,20,108,84], image: 'res_core/foods/old_shanghai_scallion_pancake.png', desc: ['上海街头老味道', '面团叠葱油烙制', '层层酥脆葱香浓'] },
  scallion_oil_noodles: { label: '葱油拌面', box: [8,16,108,96], image: 'res_core/foods/scallion_oil_noodles.png', desc: ['上海家常面食', '葱熬油拌面条', '咸鲜香滑葱味足'] },

  // —— 杭州 ——
  dongpo_pork:      { label: '东坡肉', box: [4,13,120,101], image: 'res_core/foods/dongpo_pork.png', desc: ['相传苏东坡疏浚西湖得名', '慢火少水多酒焖成', '酥烂不碎肥而不腻'] },
  dingsheng_gao:    { label: '定胜糕', box: [2,8,124,110], image: 'res_core/foods/dingsheng_gao.png', desc: ['南宋为出征将士特制', '米粉蒸制内藏豆沙', '松软香甜讨吉利'] },
  longjing_xiaren:  { label: '龙井虾仁', box: [2,18,124,92], image: 'res_core/foods/longjing_xiaren.png', desc: ['龙井新茶与鲜虾同炒', '虾仁玉白芽叶清香', '茶香裹虾鲜回甘'] },
  xihu_cuyu:        { label: '西湖醋鱼', box: [2,26,124,76], image: 'res_core/foods/xihu_cuyu.png', desc: ['南宋临安杭帮名菜', '草鱼氽熟浇糖醋汁', '肉质鲜嫩酸甜适口'] },
  sushi_lvdoutang:  { label: '苏式绿豆汤', box: [2,10,124,106], image: 'res_core/foods/sushi_lvdoutang.png', desc: ['苏州传统消暑甜汤', '绿豆糯米兑薄荷水', '清凉甜润透爽意'] },
  tofu_pudding:     { label: '豆腐脑', box: [8,16,108,92], image: 'res_core/foods/tofu_pudding.png', desc: ['石膏或卤水点浆凝成', '质地嫩滑入口即化', '浇卤汁或糖水皆宜'] },
  xionghuangjiu:    { label: '雄黄酒', box: [186,45,882,1171], image: 'res_core/foods/xionghuangjiu.png', desc: ['相传能驱赶邪物', '纯阳酒类饮品', '在白蛇传中让白娘子现身'] },

  // —— 广州 ——
  gz_claypot_rice:  { label: '广式腊味煲仔饭', box: [7,17,112,96], image: 'res_core/foods/gz_claypot_rice.png', desc: ['腊肠腊肉与米同煲', '瓦煲边淋油焖锅巴', '开盖香气扑面'] },
  gz_boat_congee:   { label: '荔湾艇仔粥', box: [21,28,88,81], image: 'res_core/foods/gz_boat_congee.png', desc: ['渔家人在小艇上售卖', '粥底冲入鱼片海蜇', '鲜甜爽脆层次丰富'] },
  gz_chicken_biscuit:{ label: '鸡仔饼', box: [17,27,96,79], image: 'res_core/foods/gz_chicken_biscuit.png', desc: ['清末西关婢女创制', '肥肉果仁入馅烤成', '外脆内软咸甜交织'] },
  gz_beef_offal:    { label: '萝卜牛杂', box: [20,19,94,88], image: 'res_core/foods/gz_beef_offal.png', desc: ['清光绪年间西关起源', '牛杂萝卜香料慢煨', '软烂清甜蘸辣酱'] },
  gz_rice_noodle_roll:{ label: '西关布拉肠', box: [18,33,92,72], image: 'res_core/foods/gz_rice_noodle_roll.png', desc: ['米浆在白布上蒸成', '粉皮白薄透光微韧', '浇豉油香气十足'] },
  gz_herbal_tea:    { label: '广式凉茶', box: [32,20,80,83], image: 'res_core/foods/gz_herbal_tea.png', desc: ['岭南草药煎煮数百年', '入口微苦回甘悠长', '老广街头的咖啡'] },

  // —— 香港 ——
  char_siu_bao:     { label: '叉烧包', box: [4,12,112,100], image: 'res_core/foods/char_siu_bao.png', desc: ['粤式早茶四大天王', '叉烧包入面团蒸制', '皮软裂开如笑脸'] },
  roast_goose:      { label: '烧鹅', box: [8,24,108,80], image: 'res_core/foods/roast_goose.png', desc: ['粤菜经典烧味', '上皮水入炉烤枣红', '皮脆肉嫩蘸酸梅酱'] },
  hk_yuanyang_milk_tea:{ label: '港式鸳鸯奶茶', box: [8,16,88,96], image: 'res_core/foods/hk_yuanyang_milk_tea.png', desc: ['茶餐厅首创饮品', '丝袜奶茶兑咖啡', '香滑醇苦提神顺口'] },

  // —— 迪拜 ——
  shawarma:         { label: '沙威玛', box: [8,12,108,100], image: 'res_core/foods/shawarma.png', desc: ['中东街头经典', '肉片立轴旋转烤制', '外焦里嫩配蒜酱'] },
  samosa:           { label: '三角炸饺', box: [8,8,108,108], image: 'res_core/foods/samosa.png', desc: ['中东与南亚小食', '面皮包土豆或肉馅', '外酥内软微辣趁热'] },
  kebab:            { label: '烤肉串', box: [4,12,112,104], image: 'res_core/foods/kebab.png', desc: ['中东烤肉代表', '肉块串起炭烤', '焦香多汁撒孜然'] },

  // —— 东京 ——
  tokyo_sushi:      { label: '寿司', box: [24,20,76,84], image: 'res_core/foods/tokyo_sushi.png', desc: ['日本传统料理', '醋饭配生鲜鱼料', '清爽鲜甜重本味'] },
  tokyo_takoyaki:   { label: '章鱼烧', box: [8,12,112,100], image: 'res_core/foods/tokyo_takoyaki.png', desc: ['大阪经典街头小吃', '面糊包弹牙章鱼', '淋酱汁撒柴鱼片'] },
  tokyo_taiyaki:    { label: '鲷鱼烧', box: [20,28,92,72], image: 'res_core/foods/tokyo_taiyaki.png', desc: ['日式鱼形点心', '面糊烤壳填红豆沙', '外软内绵趁热吃'] },

  // —— 巴黎 ——
  paris_croissant:  { label: '牛角面包', box: [4,12,112,100], image: 'res_core/foods/paris_croissant.png', desc: ['法式经典早餐', '发酵黄油层叠烘烤', '层层酥脆黄油香'] },
  paris_macaron:    { label: '马卡龙', box: [8,12,108,100], image: 'res_core/foods/paris_macaron.png', desc: ['法国甜点代表', '杏仁粉做薄脆圆壳', '外壳酥脆内里绵密'] },
  paris_crepe:      { label: '法式可丽饼', box: [8,12,108,100], image: 'res_core/foods/paris_crepe.png', desc: ['源自布列塔尼薄饼', '稀面糊摊成薄片', '薄韧柔软甜咸皆宜'] },

  // —— 纽约 ——
  newyork_pizza:    { label: '纽约披萨', box: [16,8,100,108], image: 'res_core/foods/newyork_pizza.png', desc: ['意大利移民传入纽约', '大张薄底折起来吃', '芝士拉丝酱汁浓郁'] },
  newyork_hotdog:   { label: '热狗', box: [4,12,112,100], image: 'res_core/foods/newyork_hotdog.png', desc: ['纽约街头经典', '香肠夹面包配芥末', '面包松软香肠弹嫩'] },
  newyork_cheesecake:{ label: '纽约芝士蛋糕', box: [8,20,108,88], image: 'res_core/foods/newyork_cheesecake.png', desc: ['纽约代表性甜点', '奶油芝士配饼干底', '厚实绵密奶香浓'] },

  // —— 墨西哥城 ——
  mexico_taco:      { label: '塔可', box: [20,20,92,84], image: 'res_core/foods/mexico_taco.png', desc: ['墨西哥国民美食', '玉米薄饼包肉与菜', '酸辣鲜香层次分明'] },
  mexico_churro:    { label: '吉拿棒', box: [28,8,76,112], image: 'res_core/foods/mexico_churro.png', desc: ['源自西班牙的油炸面点', '外酥内软裹肉桂糖', '蘸热巧克力最经典'] },
  mexico_tamale:    { label: '墨西哥粽', box: [4,16,112,92], image: 'res_core/foods/mexico_tamale.png', desc: ['玛雅阿兹特克节庆食物', '玉米叶包面与肉馅', '软糯带辣玉米香浓'] },

  // —— 台北夜市 ——
  taipei_stinky_tofu:{ label: '臭豆腐', box: [8,20,100,84], image: 'res_core/foods/taipei_stinky_tofu.png', desc: ['台湾夜市名物', '发酵豆腐下油锅', '外酥内嫩配泡菜'] },
  taipei_pig_blood_cake:{ label: '猪血糕', box: [12,20,104,96], image: 'res_core/foods/taipei_pig_blood_cake.png', desc: ['糯米与猪血混合制作的蒸糕', '外皮撒满香菜和花生粉', '令人难忘的古早味'] }
};

module.exports = { CITIES: CITIES, FOODS: FOODS };

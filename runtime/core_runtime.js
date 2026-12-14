'use strict';
var render = require('./render_runtime');
var realSnake = require('./real_snake_runtime');
var portalEffect = require('./portal_effect');
var portalEffectConfig = require('./portal_effect_config');
var lunarTable = require('./lunar_table'); // 预生成农历查表，避小游戏 JSCore 无 Intl chinese calendar
var foodAlbumData = require('./food_album_data'); // [v115] 24节气图鉴下滑·像素美食相册数据
var cityAlbumData = require('./city_album_data'); // [v257] 图鉴第2页·城市相册（横版网格+拍立得大相片）+ 节气两句介绍

module.exports = {
  startGame: function (config) {
    'use strict';

    var canvas = config.canvas;
    var ctx = canvas.getContext('2d');
    var sysInfo = config.sysInfo;
    var spriteManifestData = config.spriteManifest;
    var auxManifestData = config.auxManifest;
    var audioManifest = config.audioManifest;
    var bgmManifest = config.bgmManifest && typeof config.bgmManifest === 'object' ? config.bgmManifest : null;
    var unlockConfig = config.unlockConfig && typeof config.unlockConfig === 'object' ? config.unlockConfig : {};
    var levelPack = config.levelPack;
    var cloudConfig = config.cloudConfig && typeof config.cloudConfig === 'object' ? config.cloudConfig : { enabled: false, env: '' };
    var monetizationConfig = config.monetizationConfig && typeof config.monetizationConfig === 'object' ? config.monetizationConfig : {};
    var characterUiConfig = config.characterUi && typeof config.characterUi === 'object' ? config.characterUi : { name: '阿蜥AXI', portrait: { image: 'res_ui/ui/home_poster.jpg', focusX: 0.5, focusY: 0.46, zoom: 1 } };
    var openDataLeaderboard = config.openDataLeaderboard && typeof config.openDataLeaderboard === 'object' ? config.openDataLeaderboard : null;
    // 分包阶段由启动层提供真实进度；进入核心后继续统计图片与音频文件的实际完成数。
    var loadingBaseProgress = Math.max(0, Math.min(0.98, Number(config.loadingBaseProgress) || 0));
    var loadingAnimationStartMs = Math.max(0, Number(config.loadingAnimationStartMs) || 0);
    var loadingAnimationHasStarted = config.loadingAnimationHasStarted === true && loadingAnimationStartMs > 0;
    var skipLoadingPage = config.skipLoadingPage === true;
    var loadingCompleteKey = String(config.loadingCompleteKey || 'super_tongue_axi_v585_warmup_mainpkg_once');
    // [v233] 一次性写盘守卫：原实现只要 completeFrameShown 为真就会进这段，
    //   bootReviveResumePending 为真时 setScene 被跳过 → 每一帧都同步写一次 Storage，
    //   而 *Sync 存储是同步 IPC（真机上 10~30ms/次），正好把 60 帧吃掉。
    var loadingCompleteSaved = false;
    var preloadedWarmupAsset = config.preloadedWarmupAsset && config.preloadedWarmupAsset.image ? config.preloadedWarmupAsset : null;
    var performanceTier = String(config.performanceTier || (config.lowDevice === true ? 'low' : 'high'));
    if (performanceTier !== 'low' && performanceTier !== 'balanced' && performanceTier !== 'high') performanceTier = 'high';
    var lowDevice = performanceTier === 'low';
    var balancedDevice = performanceTier === 'balanced';
    var targetFps = Math.max(30, Math.min(60, Math.round(Number(config.targetFps) || (lowDevice ? 45 : 60))));
    var getMenuFadeAlpha = typeof config.getMenuFadeAlpha === 'function' ? config.getMenuFadeAlpha : function() { return 1; };
    // 第四阶段：现场专属封面门禁（由启动层传入；后台运行时被现场码拉起也能重新显示封面）
    var kioskGate = config.kioskGate || null;
    function gateActive() {
      try { return !!(kioskGate && typeof kioskGate.active === 'function' && kioskGate.active()); }
      catch (gateErr) { return false; }
    }
    var lowDeviceBgSkip = 0;

    var VIEW_W = 540;
    var VIEW_H = 960;
    var DT = 1 / 60;
    var GAME_SPEED = 0.9;
    var MAX_STEPS = lowDevice || balancedDevice ? 2 : 3;
    var PARTICLE_LIMIT = lowDevice ? 48 : (balancedDevice ? 76 : 112);
    var PARTICLE_EMISSION_SCALE = lowDevice ? 0.58 : (balancedDevice ? 0.82 : 1);
    var GRAVITY = 1400;
    var LEVEL_KEY = 'super_tongue_axi_v50_level';
    var LEVEL_OVERRIDES_KEY = 'super_tongue_axi_v68_level_overrides';
    var LEVEL_PACK_SIGNATURE_KEY = 'super_tongue_axi_v552_root_level_pack_signature';
    var PROGRESS_KEY = 'super_tongue_axi_v50_progress';
    var LEADERBOARD_KEY = 'super_tongue_axi_v56_leaderboard';
    var PLAYER_PROFILE_KEY = 'super_tongue_axi_v58_player_profile';
    var PLAYER_ID_KEY = 'super_tongue_axi_v58_player_id';
    var PENDING_LEADERBOARD_KEY = 'super_tongue_axi_v59_pending_leaderboard';
    var ECONOMY_KEY = 'super_tongue_axi_v62_economy';
    var GIFT_KEY = 'super_tongue_axi_v69_gifts';
    var SKIN_KEY = 'super_tongue_axi_v5860_skins';
    // —————— [2026-11-15] 本地「纯净新玩家沙盒」开关 ——————
    // 用途：开发者工具里要反复验证新玩家形态（未解锁皮肤 / 0 颗番薯 / 每日 2 次），
    //   但本机账号的番薯台账和已解锁皮肤都在云端（account 集合按 openid 存），清本地缓存必然被回填。
    // 开关：storage 里有 super_tongue_axi_dev_fresh === '1' 才生效（线上玩家永远没有这个键 → 零影响）。
    // 生效范围：皮肤只 classic；番薯从 0 起、每日登录本地 +2；今日次数 = 2；全部**不写盘、不碰云端**。
    // 退出：删掉该键重新编译，立刻回到你的真实数据（真实存档全程没被改写过）。
    var DEV_FRESH_KEY = 'super_tongue_axi_dev_fresh';
    // —————— [v248] 开发者工具测试号本机成绩一次性归零开关 ——————
    // 只在 isDevtools 生效：storage 里的值 != token 时，启动时清一次本机 5 个分数键并写入 token，
    // 之后重启不再清。真机玩家没有这个键、isDevtools=false，行为完全不变。
    // 想再次归零：Console 执行 wx.removeStorageSync('super_tongue_axi_dev_score_reset') 后重启即可。
    var DEV_SCORE_RESET_KEY = 'super_tongue_axi_dev_score_reset';
    var DEV_SCORE_RESET_TOKEN = 'v308';   // 2026-12-14：云端 40884 归零配套，重新触发一次本机清档
    // —————— [v316] 开发者工具「分数加一笔」测试开关 ——————
    // 与归零开关同一套形态：storage 里的值 != token 时加一次并写入 token，之后重启不再加。
    // 要再加一次：把 DEV_SCORE_BOOST_TOKEN 改成新值（或 Console 执行
    //   wx.removeStorageSync('super_tongue_axi_dev_score_boost') 后重启），改金额改 DEV_SCORE_BOOST_AMOUNT。
    // 铁律：仅 isDevtools 生效，真机恒不触发；只动本机进度与水位线，绝不写云端。
    var DEV_SCORE_BOOST_KEY = 'super_tongue_axi_dev_score_boost';
    var DEV_SCORE_BOOST_TOKEN = 'v316';
    var DEV_SCORE_BOOST_AMOUNT = 40000;
    // —————— [v318] 开发者工具「轮次地图预览」开关 ——————
    // 设成 2/3/4/5… 后，仅开发者工具里把「关卡长度 + 分段镜像编排」按该轮计算，
    //   不必真打通 12 关就能试 2 倍 / 2.5 倍 / 3 倍长的地图长什么样。
    // 0 = 关闭（按真实轮次）。只影响地图几何，不动 progress.round、不动解锁门槛、
    //   不动物理速度/乌鸦/计分 → 预览不会污染成绩与进度。真机恒不生效（isDevtools=false）。
    // [v321] 地图几何预览档位（仅开发者工具；0 = 关闭，按真实轮次跑）
    //   2 → ×1.5  正 + 正(半)
    //   3 → ×2.0  正 + 反
    //   4 → ×2.5  正 + 反 + 正(半)
    //   5 → ×3.0  正 + 反 + 正（第6轮起同此）
    //   只改地图长度/镜像编排，不动计分、解锁、物理速度、乌鸦难度、轮次进度。
    // [v322] 默认关闭（0 = 走真实轮次）。上次设成 2 的时候，玩家打真实第3轮却看到
    //   第2轮布局（×1.5、绿线后是正向半段、完全没有镜像段），误判成「镜像逻辑错了」。
    //   要预览某一档再临时改成 2/3/4/5，验完必须改回 0，否则会掩盖真实轮次的地图。
    var DEV_ROUND_PREVIEW = 0;
    function devFreshMode() {
      // [2026-11-15 收紧] 只认字符串 '1'，不做 String() 转换 —— 否则 storage 里塞了数字 1
      // 也会被判成沙盒（`String(1) === '1'`），而线上玩家不该有任何形态的命中。
      // 任何其他值（0 / true / 'yes' / 数字 1 / 空串 / 对象）一律视为未开启，走真实数据。
      try { return wx.getStorageSync(DEV_FRESH_KEY) === '1'; } catch (e) { return false; }
    }
    var REVIVE_CHECKPOINT_KEY = 'super_tongue_axi_v5823_revive_checkpoint';
    var REVIVE_CHECKPOINT_MAX_AGE_MS = 15 * 60 * 1000;
    // [v151] 暂停「回到首页保存进度」专属续玩存档：与死亡复活档彻底隔离，
    //   保存当前整局（含 hearts 命数），回首页后点 PLAY 直接接着打，不再扣一次游戏机会。
    var PAUSE_RESUME_KEY = 'super_tongue_axi_v151_pause_resume_checkpoint';
    var PAUSE_RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000;
    // [v325] 计分板「保存进度→回到首页」续玩令牌：能用保存＝这局还有命，不该回首页再扣次数。
    //   轻量令牌（下一关序号 + runStats + 黄金技能点），比整局快照稳：不需要提前 loadStage
    //   （提前加载会把玩家"到达"未玩过的城市，图鉴到达即亮会失真），恢复时才真正进下一关。
    var TALLY_CONTINUE_KEY = 'super_tongue_axi_v325_tally_continue';
    var DAILY_FREE_PLAYS = Math.max(1, Math.round(Number(monetizationConfig.dailyFreePlays) || 3));
    var LIVES_PER_PLAY = Math.max(1, Math.round(Number(monetizationConfig.livesPerPlay) || 1));
    var DAILY_SHARE_REVIVES = Math.max(0, Math.round(Number(monetizationConfig.dailyShareRevives) || 1));
    // [V5.9.50] 每命番薯复活额度（HUD 三格）：每局重置，用完需看短广告。
    var REVIVE_QUOTA_PER_LIFE = Math.max(1, Math.round(Number(monetizationConfig.reviveQuotaPerLife) || 3));
    // [v326] 每局主动复活上限（用户 2026-12-14 定案）：死亡弹窗里所有「主动复活」出口
    //   （短广告/长广告/分享/消耗次数/番薯）合计每局 3 次；用尽后弹窗只留冷却倒计时，
    //   冷却自动复活成功时计数清零，重新恢复 3 次。
    var ACTIVE_REVIVES_PER_RUN = 3;
    // —— 黄金番薯奖励数值（可调）——
    var DAILY_LOGIN_REWARD = Math.max(1, Math.round(Number(monetizationConfig.dailyLoginReward) || 1));  // 每日登录基础奖励
    var STREAK7_BONUS = Math.max(0, Math.round(Number(monetizationConfig.streak7Bonus) || 5));            // 连续登录满 7 天额外奖励
    var DAILY_AD_PLAYS = Math.max(0, Math.round(Number(monetizationConfig.dailyAdPlays) || 1));
    var BAT_VERTICAL_REBOUND_SPEED = 820;
    var BAT_VERTICAL_REBOUND_FORWARD = 160;
    // 预警提前量（= 乌鸦还有几秒进画面就触发）与红框持续时长，两者保持一致：
    // 这样红框从触发那一刻一直显示到乌鸦飞离画面，不会中途消失再重闪。
    // 2026-09-30 首次改为 3 秒（附截图要求）；同日用户再要求「提早 1 秒」→ 3.0 → 4.0，
    // 文案同步改为「进入画面前 4 秒」（三处：SKIN_DEFS / gen_skin_panel_mockup.py / mock_render_smoke.js）。
    var SPIDER_WARNING_SECONDS = 4.0;           // 红框/箭头持续显示时长
    var SPIDER_WARNING_LOOKAHEAD_SECONDS = 4.0; // 与预警时长一致：乌鸦未来 4 秒内将进画面即触发
    var SPIDER_WARNING_COOLDOWN_SECONDS = 1.25;
    // [2026-11-15] 正式启用皮肤获得条件：累计登入 3 天 → 蛛侠；累计登入 7 天 → 蝠侠；
    // 薯王 → 消耗 25 颗黄金番薯购买。测试期开关置 false。
    // 「已解锁的保持原状态」由 storage 里的 skinState.owned 天然保证：
    //   测试期玩家每次载入都会把 owned 全置 true 并写盘，关闭开关后这些 true 仍然保留，不会被收回；
    //   只有从未打开过的**新玩家**（owner 只有 classic）才走下面的条件判定。
    var SKIN_TEST_UNLOCK_ALL = false;
    // [2026-11-16 正式开放] 白娘子/小青已确认开放，从现场限定锁中移除。
    //   白娘子：杭州现场扫码即获得（云端 confirm_start 发 bainiangzi）。
    //   小青：解锁条件改为「蛛侠 + 蝠侠 均已解锁 + 现场曾扫码」（unlock.type='combo_venue'）。
    //   保留空对象与 isSkinEventLocked 函数，使历史分支（activeSkinId 回退 / 按钮置灰 / 点击拦截）
    //   全部自然失效、零改动；后续再有现场限定皮肤，把 id 加回此对象即可。
    var SKIN_EVENT_LOCKED = {};
    // [2026-11-16 合规] 文案回避「扫码」动作词：审核条款 3.2.1 禁诱导分享/关注/下载，
    //   虽未禁线下活动奖励，但含动作词的表述易被机械判定为站外引流，故改为「现场参与可获得」。
    var SKIN_EVENT_LOCKED_TIP = '杭州开心宇宙现场\n现场参与可获得';
    function isSkinEventLocked(id) { return !!SKIN_EVENT_LOCKED[String(id || '')]; }
    // —— 雄黄酒彩蛋（2026-10-01）：白娘子/小青在杭州关吃到雄黄酒 → 变蛇飞行 ——
    var SNAKE_FORM_DURATION = 5.0;        // 变蛇持续时长（秒）
    // 2026-10-05：蛇形态改为「自动前进 + 按钮转向」（不再手指拖拽）。
    var SNAKE_FORM_FORWARD_SPEED = 360;   // 蛇头前进速度（世界 px/s）
    var SNAKE_FORM_DIR_ANGLE = 30 * Math.PI / 180;  // （保留备用）对角方向相对水平夹角（30°）
    var SNAKE_FORM_WIGGLE_AMP = 150;      // S 形摆动幅度（叠加在对角方向上的垂直正弦）
    var SNAKE_FORM_WIGGLE_FREQ = 2.6;     // S 形摆动频率
    var SNAKE_FORM_SEGMENTS = 18;         // 蛇身节数（真蛇骨骼链，画蛇用）
    var SNAKE_FORM_SEGMENT_GAP = 20;      // 相邻蛇身节间距
    var SNAKE_FORM_TURN_SPEED = 7.5;      // 变蛇期间平滑转向角速度（弧度/秒）
    var SNAKE_FORM_RADIUS = 17;           // 蛇头碰撞半径（吃食物用）
    // 2026-10-12：变蛇期间撞到弹跳道具（bumper / 弹簧）会轻弹，但弹跳系数不高。
    var SNAKE_FORM_BOUNCE_COEF = 0.6;     // 反射恢复系数（<1：撞后只轻弹、不暴冲）
    var SNAKE_FORM_BOUNCE_MIN = 150;      // 反弹后最低离场速度，避免贴着道具卡住
    // —— 白娘子「水漫金山」：每关一次落地不死，脚下升起喷泉把玩家喷回空中 ——
    var FLOOD_FOUNTAIN_LAUNCH_SPEED = 1180;  // 喷泉上抛初速度
    var FLOOD_FOUNTAIN_FORWARD_SPEED = 190;  // 喷泉横向助推，避免原地直上直下
    var FLOOD_FOUNTAIN_RISE_SECONDS = 0.85;  // 上升途中无视障碍的时长
    // —— 小青「超级贪吃」：长按锚定时自动连吃附近食物 ——
    var GREEDY_TONGUE_RADIUS = 240;       // 以锚点为中心的可连吃半径
    var GREEDY_TONGUE_INTERVAL = 0.14;    // 每吃一个之间的间隔（秒），可连按连吃
    // 2026-10-01 修订：贪吃不再是「隔空瞬吃」——舌头必须真实朝食物伸出去、舌尖碰到才算吃到。
    var GREEDY_TONGUE_EXTEND_SPEED = 900;      // 舌头伸出速度（px/s）
    var GREEDY_TONGUE_MIN_EXTEND = 0.07;       // 极近距离时的最短伸出时长
    var GREEDY_TONGUE_TIP_HIT = 26;            // 舌尖判定命中食物的距离
    var GREEDY_TONGUE_RETRACT_SECONDS = 0.12;  // 吃到/落空后的收舌时长
    // 2026-10-05：乌鸦恢复正常行为——移除「杭州关受惊掉头」与「蛇娘首鸦掉头」逻辑（见 updateCrows）。
    var SKIN_DEFS = [
      {
        id: 'classic',
        name: '阿蜥',
        title: '经典原型',
        abilityType: 'none',
        unlock: { type: 'free' },
        description: '原始阿蜥：仅依靠本能的勇者。',
        accentA: '#6ef0a7',
        accentB: '#53b76d',
        accentC: '#d8ff85'
      },
      {
        id: 'spider',
        name: '蛛侠',
        title: '危险预警',
        abilityType: 'crow_warning',
        // [2026-11-15] 累计登入（可不连续）3 天解锁 —— 原文案是「连续登录」，本次改为累计口径。
        unlock: { type: 'login_days', days: 3 },
        description: '乌鸦即将进入画面前 4 秒，画面会出现红框警告，并用箭头标示乌鸦即将进入的位置。',
        accentA: '#f25353',
        accentB: '#3259ff',
        accentC: '#ffffff'
      },
      {
        id: 'bat',
        name: '蝠侠',
        title: '收舌反弹',
        abilityType: 'vertical_rebound',
        // 2026-10-09 下午：撤下 attachFaceVelocity（头朝速度方向）。实测（_diag_bat_release.js）：
        //   摆荡中头与锚点方向垂直/相反（向左荡时头朝 270°，锚点在 41°），舌头从身体背面穿出；
        //   折返点还残留上次下落的 180° 朝向 → 用户反馈「方向乱」。回归经典约定：附挂时头朝支点。
        unlock: { type: 'login_days', days: 7 },   // [2026-11-15] 累计登入（可不连续）7 天解锁
        description: '连按两下可短暂飞行2秒。舌头在垂直情况 3 秒时，会自动向上弹射。',
        accentA: '#1f2430',
        accentB: '#f4d35e',
        accentC: '#8b94a8'
      },
      {
        id: 'potato',
        name: '薯王',
        title: '黄金穿透',
        abilityType: 'golden_phase',
        unlock: { type: 'golden_potato', cost: 50 },   // [v326] 2026-12-14 用户定案 25→50（番薯经济加高价值消耗项）
        description: '使用黄金番薯飞行期间可穿过所有障碍物与乌鸦，飞行结束后恢复正常碰撞。被动能力：靠近吸引番薯。',
        accentA: '#ffbe55',
        accentB: '#ff7d3a',
        accentC: '#79d65b'
      },
      // —— 2026-09-30 蛇娘双人组 ——
      // 精灵图取自用户的「真实 360 圆环稿」（白娘子/小青各 24 位姿），
      // 由 gen_ring_sheets.py 抠出正立正面基准位姿后精确旋转合成：
      // 360 表 24 帧 + 蜷缩 36 帧 + 胜利 5 帧 + 放屁 1 帧，帧规格与经典阿蜥一致。
      // 解锁：按用户 2026-09-30 要求「开放，可以真实使用」——无条件直接可用
      // （原来分别是 黄金番薯 60 / 连续登录 14 天，要恢复门槛就把 unlock 换回对应类型）。
      {
        id: 'bainiangzi',
        name: '白娘子',
        title: '水漫金山',
        abilityType: 'flood_fountain',
        // [v326] 2026-12-14 用户定案：新增「30 颗黄金番薯购买」解锁路径。
        //   现场扫码发放（云端 venue_grant → skinState.owned）保留兼容：已拥有者优先于 unlock 判定，
        //   扫码到账的玩家不受影响；未到过现场的玩家可花 30 颗购买。
        unlock: { type: 'golden_potato', cost: 30 },
        description: '每关一次「落地不死」：本该摔死的落地会被脚下升起的大喷泉接住，把她一路喷回空中，上升途中无视一切障碍。',
        accentA: '#eaf6ff',
        accentB: '#8fc9ff',
        accentC: '#ffffff',
        // 2026-10-16：专属「翻滚」稿到位（用户当日提供）→ 改走 SKIN_AUX_SPECS.curl
        // （bainiangzi_curl_36_160_grid.png）。curlBall 必须删掉——它一旦存在，
        // drawCurlFrame 会优先画代码圆球，把新表盖掉。
      },
      {
        id: 'xiaoqing',
        name: '小青',
        title: '超级贪吃',
        abilityType: 'greedy_tongue',
        // [v326] 2026-12-14 用户定案：新增「30 颗黄金番薯购买」解锁路径。
        //   原 combo（蛛侠+蝠侠+现场曾扫码）自动解锁保留：满足条件的玩家仍免费解锁（owned 优先）。
        //   不满足 combo 的玩家可花 30 颗购买。
        unlock: { type: 'golden_potato', cost: 30 },
        description: '舌头按住不放时，会顺着锚点自动连吃附近的食物，由近到远一个接一个，吃到即收，长按可连续开吃。',
        accentA: '#7ce0a8',
        accentB: '#2f9e63',
        accentC: '#d8ffe6',
        // 2026-10-16：同白娘子，改走专属翻滚表（xiaoqing_curl_36_160_grid.png）。
      }
    ];
    var RECOVERY_MS = Math.max(1, Number(monetizationConfig.recoveryMinutes) || 30) * 60 * 1000;
    var LEADERBOARD_LIMIT = 100;   // [v250] 总榜上限 200→100 名（需求10/118 原为前200滚动）
    // 滚动几何与渲染端总榜单一致：行距 105 设计px × sy(0.5) = 52.5 视图px；可视区高 1068 设计px × 0.5 = 534
    var LEADERBOARD_ROW_HEIGHT = 52.5;
    var LEADERBOARD_VIEW_HEIGHT = 534;
    var GAME_OVER_HOLD_SECONDS = 3.0;
    var GAME_OVER_FADE_SECONDS = 0;
    var COMBO_WINDOW_SECONDS = 4.0;
    var PRESS_OPEN_DURATION = 0.16;
    var CROW_BLINK_SECONDS = 0.56;
    var CROW_TONGUE_DISABLE_SECONDS = 0.30;
    var CROW_BASE_INTERVAL_SECONDS = 8.8;
    var CROW_MIN_INTERVAL_SECONDS = 2.2;
    var CROW_BASE_SPEED = 305;
    var HORIZONTAL_SPRING_SCALE = 1.0;
    var HORIZONTAL_SPRING_MIN_SPEED = 483;
    var HORIZONTAL_SPRING_MAX_SPEED = 1035;
    var HORIZONTAL_SPRING_PUSH = 57.5;
    var VERTICAL_SPRING_SCALE = 0.828;
    var VERTICAL_SPRING_MIN_SPEED = 414;
    var VERTICAL_SPRING_MAX_SPEED = 782;
    var STUMP_BOUNCE = 0.52;
    var HORIZONTAL_STUMP_BOUNCE = STUMP_BOUNCE * 2.0;
    // 普通横墙、竖墙统一略微增强；树桩仍使用独立参数，不受此倍率影响。
    var WALL_BOUNCE = 0.40;
    var HORIZONTAL_WALL_BOUNCE_SCALE = 1.12;
    var VERTICAL_WALL_BOUNCE_SCALE = 1.15;
    var HORIZONTAL_WALL_MIN_BOUNCE_SPEED = 270;
    var VERTICAL_WALL_MIN_BOUNCE_SPEED = 285;
    var SOLID_MIN_CONTACT_SPEED = 8;
    var STUMP_MIN_BOUNCE_SPEED = 250;
    var HORIZONTAL_STUMP_MIN_BOUNCE_SPEED = STUMP_MIN_BOUNCE_SPEED * 2.0;
    var BUMPER_POWER_SCALE = 0.9;
    var BUMPER_MAX_MULTIPLIER = 1.5;
    var BUMPER_MAX_BOUNCE_SPEED = 1100;
    var STUMP_TANGENTIAL_DAMPING = 0.90;
    var WALL_TANGENTIAL_DAMPING = 0.84;
    var EDITOR_MOUSE_AFTER_TOUCH_IGNORE_MS = 700;
    var EDITOR_MOUSE_EVENT_DEDUP_MS = 60;
    var EDITOR_ADD_DEDUP_MS = 80;
    var SOUL_ASCEND_DURATION = 1.5;
    var TONGUE_FAIL_ANGLE = 25 * Math.PI / 180; // 舌头在 ±25° 范围内（接近竖直向下）长按失效阈值
    var TONGUE_FAIL_SECONDS = 3;                 // 长按超过 3 秒舌头自动失效（失去锚点掉落，非死亡）
    // [V5.9.51] 落地后「黄金番薯救援」窗口 10 秒（原 4.5s）：超时不用则直接死亡、不扣番薯。
    var GOLDEN_SKILL_CHOICE_SECONDS = 10;
    var GOLDEN_SKILL_MAX_ANGLE = 45 * Math.PI / 180;
    var GOLDEN_SKILL_MIN_PULL = 28;
    var GOLDEN_SKILL_MAX_PULL = 158;
    var GOLDEN_SKILL_MIN_SPEED = 720;
    var GOLDEN_SKILL_MAX_SPEED = 1120;
    var GOLDEN_SKILL_BOOST_DURATION = 0.62;
    var GOLDEN_SKILL_INPUT_LOCK_SECONDS = 0.28;
    var LIMP_TONGUE_DURATION = 0.30;
    var TONGUE_RETRACT_DURATION = 0.065;
    var TONGUE_REBOUND_DURATION = 0.04;
    var ATTACH_SHORTEN_DELAY = 0.30;
    var EDITOR_VIEWPORT = { x: 136, y: 76, w: VIEW_W - 136, h: VIEW_H - 76 - 58 };
    var EDITOR_MAX_ZOOM = 1.65;

    var nativeDpr = sysInfo.pixelRatio || 1;
    // 540×960 的逻辑画布在手机上已经足够清晰；限制 DPR 可显著减少全屏像素填充与缩放成本。
    // [v341 云测优化] iOS 高性能模式（渲染走 GPU）下内存限额更严（3G+ 机型安全线 1.2~1.3G）：
    //   像素艺术风 dpr=1.0 无视觉损失，直接把画布位图/合成内存砍半，为限额留足余量。
    var dprCap = lowDevice ? 1.0 : (balancedDevice ? 1.25 : 1.5);
    try { if (typeof GameGlobal !== 'undefined' && GameGlobal.isIOSHighPerformanceMode) dprCap = 1.0; } catch (eHpDpr) {}
    var dpr = Math.min(nativeDpr, dprCap);
    var screenW = sysInfo.windowWidth || sysInfo.screenWidth || 375;
    var screenH = sysInfo.windowHeight || sysInfo.screenHeight || 667;
    // [v305c] 开发者工具判定放宽为多信号。新版工具在「设备模拟器」模式下 platform 可能返回
    //   ios / android / windows / mac，只认 platform==='devtools' 会漏判 —— 漏判的代价是
    //   所有「IDE 内跳过真云」的保护全部失效：存档照样发真云调用 → 注入层 deepSerialize 爆栈红字
    //   + 同步阻塞 2.6~4.6 秒卡顿（2026-12-14 11:01 现场就是这个）。
    //   真机（含 Windows 微信）不会命中下面任何一条，行为完全不变。
    var isDevtools = (function detectDevtoolsEnv(info) {
      try {
        var p = String((info && info.platform) || '').toLowerCase();
        var b = String((info && info.brand) || '').toLowerCase();
        var m = String((info && info.model) || '').toLowerCase();
        if (p === 'devtools' || b === 'devtools' || m === 'devtools') return true;
        var ua = '';
        try { if (typeof navigator !== 'undefined' && navigator && navigator.userAgent) ua = String(navigator.userAgent).toLowerCase(); } catch (eUa) {}
        if (ua.indexOf('wechatdevtools') >= 0) return true;
        if (ua.indexOf('devtools') >= 0) return true;
        return false;
      } catch (eDetect) { return false; }
    })(sysInfo);
    var fitScale = Math.min(screenW / VIEW_W, screenH / VIEW_H);
    var offX = (screenW - VIEW_W * fitScale) / 2;
    var offY = (screenH - VIEW_H * fitScale) / 2;
    canvas.width = Math.round(screenW * dpr);
    canvas.height = Math.round(screenH * dpr);

    function nowMs() {
      return Date.now();
    }

    var scaledClockRealStartMs = nowMs();
    var scaledClockStartSec = scaledClockRealStartMs / 1000;

    var THEMES = {
      forest: { skyTop: '#69b0ff', skyMid: '#8fd0ff', skyBot: '#dff1ff', haze: '#d9f4ff', accent: '#2f8f47' },
      cave:   { skyTop: '#080b23', skyMid: '#10194a', skyBot: '#251339', haze: '#2a4d89', accent: '#a47fff' },
      taiwan: { skyTop: '#3b4b98', skyMid: '#826fe2', skyBot: '#f49bc4', haze: '#ffd7a8', accent: '#ffda69' },
      rural:  { skyTop: '#7dc8ff', skyMid: '#b9e99b', skyBot: '#f6e9af', haze: '#ecfbd8', accent: '#5e9d39' },
      city:   { skyTop: '#566bb0', skyMid: '#8a86d9', skyBot: '#f0b2c7', haze: '#e7eaff', accent: '#ffd66e' },
      venice: { skyTop: '#0c7294', skyMid: '#168fb1', skyBot: '#8ed7df', haze: '#d7ffff', accent: '#ffd36e' },
      guangdong: { skyTop: '#e5d8b8', skyMid: '#c7d7c0', skyBot: '#a8c4b5', haze: '#f3ead4', accent: '#b88962' },
      egypt:  { skyTop: '#75bfe6', skyMid: '#f2c66f', skyBot: '#f4a95c', haze: '#fff0bd', accent: '#e8a238' },
      // 杭州·西湖：淡青绿山水的日间色调（2026-10-01 新增杭州关）
      hangzhou: { skyTop: '#8fc4e8', skyMid: '#cfe6df', skyBot: '#eaf3e2', haze: '#f2fbf3', accent: '#4f9e78' },
      hongkong: { skyTop: '#b8ccd5', skyMid: '#d8d0bd', skyBot: '#87a8b4', haze: '#f5ead7', accent: '#d6a85d' },
      dubai:    { skyTop: '#bfc8d8', skyMid: '#eadcc0', skyBot: '#d3b284', haze: '#fff0ce', accent: '#c9954c' },
      tokyo:        { skyTop: '#263a76', skyMid: '#81559d', skyBot: '#e16c93', haze: '#ffc0d6', accent: '#63ddff' },
      paris:        { skyTop: '#7286af', skyMid: '#d6a17e', skyBot: '#8e6d68', haze: '#ffe1bd', accent: '#f2c36b' },
      newyork:      { skyTop: '#0c2048', skyMid: '#243f68', skyBot: '#152d4d', haze: '#9ec7e8', accent: '#ffd15c' },
      mexico:       { skyTop: '#5d9abc', skyMid: '#e99156', skyBot: '#8f5e65', haze: '#ffe2a9', accent: '#49c39e' },
      taipei_night: { skyTop: '#121f4c', skyMid: '#49345f', skyBot: '#1e2945', haze: '#d889d8', accent: '#5de0be' },
    };
    var NORMAL_FOOD_POINTS = 25;
    var GOLDEN_SWEET_POTATO_POINTS = 50;
    // [v211 · 2026-12-12] 关卡内「可吃黄金番薯」的出现机制：从每关必出改为按概率出现。
    //   [v225] 用户定案：概率固定 25%（每 4 局约有 1 局出现）。
    //   位置全随机（x 沿地图全长），高度以「中间与中高」为主（y 越小越高，关卡统一高 960）。
    //   只影响这一颗可吃道具的投放，不改地图数据、不碰任何云端账本/分数/解锁。
    var GOLDEN_POTATO_SPAWN_RATE = 0.25;
    // [v5.9.22] 出框奖励（贴着屏幕顶部随机给番薯）每局最多发几颗。
    // 该奖励改成真实入账云端后，若不设上限，玩家贴顶就能每 2 秒刷一次 → 番薯通胀。
    var GOLDEN_TOPEDGE_PER_RUN_MAX = 3;
    var XIONG_HUANG_JIU_POINTS = 200;   // 雄黄酒：彩蛋奖励，给高分
    var FART_SKILL_PENALTY = 100;
    var CROW_COLLISION_PENALTY = 50;
    // 2026-10-09：小青吃乌鸦 —— 身体碰到乌鸦时直接吃掉（不受伤），代价是扣 50 分；
    // 乌鸦被吃掉时落下两根羽毛：飘动 2 秒 → 淡出 1 秒后消失。
    var CROW_EAT_PENALTY = 50;
    var FEATHER_FLOAT_SECONDS = 2.0;   // 飘动时长（不透明）
    var FEATHER_FADE_SECONDS = 1.0;    // 淡出时长
    var FEATHER_LIFE_SECONDS = FEATHER_FLOAT_SECONDS + FEATHER_FADE_SECONDS;
    var TUTORIAL_TASK_DEFINITIONS = [
      { id: 'auto_target', no: 1, stage: 'T1', infoOnly: true, title: '自动锁定最近锚点', shortTitle: '说明：靠近锚点会自动锁定', summary: '阿蜥靠近锚点时，会自动选择当前可连接范围内距离最近的锚点；这一项只作说明，不要求玩家执行指定动作。', lines: ['教学动图会自动循环演示两个锚点之间的锁定切换。', '锚点圆周的红色虚线表示当前锁定目标；箭头由阿蜥指向该锚点。', '无需操作验证，看完后点击“开始”会直接进入下一个教学点。'], demo: 'auto_target', sheet: 'res_ui_extra/ui/tutorial/tutorial_01_auto_target_sheet.png', frameWidth: 480, frameHeight: 270, frameCount: 12, sheetColumns: 4, fps: 9 },
      { id: 'connect_release', no: 2, stage: 'T1', title: '长按连接，高处放手', shortTitle: '连接后在高处放手飞行', summary: '长按屏幕用舌头连接支点，摆荡到高处后放手，并保持在空中 1 秒。', lines: ['长按屏幕，阿蜥会自动连接锁定的支点。', '利用摆荡上升到高处，再放开屏幕。', '放手后保持在空中 1 秒，才算完成。'], demo: 'connect_release', sheet: 'res_ui_extra/ui/tutorial/tutorial_02_connect_release_sheet.png', frameWidth: 480, frameHeight: 270, frameCount: 12, sheetColumns: 4, fps: 9 },
      { id: 'shrink', no: 3, stage: 'T2', title: '持续长按，舌头会逐渐缩短', shortTitle: '保持长按让舌头缩短', summary: '连接后持续长按，舌头会慢慢缩短，把阿蜥拉向支点。', lines: ['连接支点后不要放手。', '观察舌头逐渐缩短并把阿蜥拉近。', '动作达成后继续观察 1 秒，再显示完成。'], demo: 'shrink', sheet: 'res_ui_extra/ui/tutorial/tutorial_03_shrink_sheet.png', frameWidth: 480, frameHeight: 270, frameCount: 12, sheetColumns: 4, fps: 9 },
      { id: 'tongue_fail', no: 4, stage: 'T2', title: '舌头±25°内长按3秒会失效', shortTitle: '±25°内长按3秒，舌头失效一次', summary: '舌头锚点成功后，若持续按住且舌头朝向处于±25°（接近竖直向上）范围内，连续 3 秒后舌头会一次性失效脱离；其他时候舌头都正常工作。失效只是松开舌头，不会死亡，重新连接支点即可继续。', lines: ['连接支点后，让舌头保持接近竖直向上（±25°内）。', '持续按住不要松手，约 3 秒后舌头会一次性失效脱离。', '失效只是松开舌头，不会死亡；重新连接支点即可继续。'], demo: 'tongue_fail' },
      { id: 'life', no: 5, stage: 'T3', title: '落地死亡，番薯救援', shortTitle: '先自动落地，再操作番薯救援', summary: '进入教学后阿蜥会自动落地并失去 1 条生命；死亡后才开放黄金番薯救援操作，弹射成功并观察 1 秒后完成。', lines: [], demo: 'life_rescue' },
      { id: 'props', no: 6, stage: 'T3', title: '利用弹力垫越过危险球', shortTitle: '踩弹力垫，越障后连接任意锚点', summary: '必须使用指定弹力垫起跳，从危险球上方跨过去；越过危险球后，连接任意一个锚点即可。', lines: [], demo: 'props', sheet: 'res_ui_extra/ui/tutorial/tutorial_06_props_sheet.png', frameWidth: 480, frameHeight: 270, frameCount: 12, sheetColumns: 4, fps: 9 },
      { id: 'rescue_only', no: 7, stage: 'T3', title: '黄金番薯救援', shortTitle: '拖拽黄金番薯，弹射回空中', summary: '当阿蜥陷入危机时，可拖拽黄金番薯调整角度与力度，把阿蜥重新弹回空中。弹射成功后观察 1 秒，即完成教学。', lines: [], demo: 'life_rescue' },
      { id: 'rescue_manual', no: 8, stage: 'T3', title: '番薯救援：下拉·调角·发射', shortTitle: '下拉到底，调整角度，放开发射', summary: '当阿蜥陷入危机时，长按黄金番薯往下拉到底蓄力，左右拖动调整发射角度，松手即可放屁弹射回空中。三个步骤都做对即完成教学。', lines: [], demo: 'life_rescue' }
    ];    var TIME_SCORE_BASE = 500;
    var TIME_SCORE_FULL_SECONDS = 5;
    var TIME_SCORE_DECAY_PER_SECOND = 10;
    var POWER_SPRING_MULTIPLIER = 1.2;
    var FOOD_LIBRARY = {
      oyster_omelet:    { label: '蚵仔煎', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/oyster_omelet.png' },
      lurou_fan:        { label: '卤肉饭', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/lurou_fan.png' },
      gua_bao:          { label: '刈包', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/gua_bao.png' },
      pineapple_cake:   { label: '凤梨酥', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/pineapple_cake.png' },
      scallion_pancake: { label: '葱抓饼', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/scallion_pancake.png' },

      bubble_tea:       { label: '珍珠奶茶', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/bubble_tea.png' },
      cake:             { label: '蛋糕', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/cake.png' },
      fruit_apple:      { label: '苹果', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/fruit_apple.png', fruit: true },
      fruit_orange:     { label: '橙子', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/fruit_orange.png', fruit: true },
      fruit_watermelon: { label: '西瓜', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/fruit_watermelon.png', fruit: true },
      fruit_grapes:     { label: '葡萄', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/fruit_grapes.png', fruit: true },

      red_braised_pork: { label: '红烧肉', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/red_braised_pork.png' },
      roast_chicken:    { label: '烤鸡', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/roast_chicken.png' },
      tofu_pudding:     { label: '豆腐脑', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/tofu_pudding.png' },

      hamburger:        { label: '汉堡', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/hamburger.png' },
      fried_chicken:    { label: '炸鸡', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/fried_chicken.png' },
      cola:             { label: '可乐', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/cola.png' },
      scallion_oil_noodles: { label: '葱油拌面', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/scallion_oil_noodles.png' },
      shengjian_bao:    { label: '生煎包', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/shengjian_bao.png' },
      old_shanghai_scallion_pancake: { label: '老上海葱油饼', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/old_shanghai_scallion_pancake.png' },

      squid_ink_risotto:{ label: '墨鱼汁烩饭', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/squid_ink_risotto.png' },
      venice_cicchetti: { label: '威尼斯小食', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/venice_cicchetti.png' },
      tiramisu:         { label: '提拉米苏', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/tiramisu.png' },

      har_gow:          { label: '虾饺', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/har_gow.png' },
      siu_mai:          { label: '烧卖', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/siu_mai.png' },
      char_siu_bao:     { label: '叉烧包', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/char_siu_bao.png' },
      rice_noodle_roll: { label: '肠粉', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/rice_noodle_roll.png' },
      wonton_noodles:   { label: '云吞面', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/wonton_noodles.png' },
      roast_goose:      { label: '烧鹅', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/roast_goose.png' },
      hk_yuanyang_milk_tea: { label: '港式鸳鸯奶茶', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/hk_yuanyang_milk_tea.png' },

      shawarma:         { label: '沙威玛', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/shawarma.png' },
      samosa:           { label: '三角炸饺', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/samosa.png' },
      kebab:            { label: '烤肉串 Kebab', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/kebab.png' },
      falafel:          { label: '炸豆丸子', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/falafel.png' },
      hummus:           { label: '鹰嘴豆泥', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/hummus.png' },

      tokyo_sushi:      { label: '寿司', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/tokyo_sushi.png' },
      tokyo_takoyaki:   { label: '章鱼烧', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/tokyo_takoyaki.png' },
      tokyo_taiyaki:    { label: '鲷鱼烧', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/tokyo_taiyaki.png' },
      paris_croissant:  { label: '牛角面包', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/paris_croissant.png' },
      paris_macaron:    { label: '马卡龙', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/paris_macaron.png' },
      paris_crepe:      { label: '法式可丽饼', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/paris_crepe.png' },
      newyork_pizza:      { label: '纽约披萨', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/newyork_pizza.png' },
      newyork_hotdog:     { label: '热狗', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/newyork_hotdog.png' },
      newyork_cheesecake: { label: '纽约芝士蛋糕', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/newyork_cheesecake.png' },
      mexico_taco:     { label: '塔可', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/mexico_taco.png' },
      mexico_churro:   { label: '吉拿棒', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/mexico_churro.png' },
      mexico_tamale:   { label: '墨西哥粽 Tamale', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/mexico_tamale.png' },
      taipei_stinky_tofu:     { label: '臭豆腐', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/taipei_stinky_tofu.png' },
      taipei_pig_blood_cake: { label: '猪血糕', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/taipei_pig_blood_cake.png' },

      golden_sweet_potato: { label: '黄金蕃薯', points: GOLDEN_SWEET_POTATO_POINTS, image: 'res_core/foods/golden_sweet_potato.png', skillItem: true },
      // 2026-10-01 杭州关彩蛋：雄黄酒（高分），只在杭州关投放 1 盅，白娘子/小青吃到即变蛇。
      xionghuangjiu: { label: '雄黄酒', points: XIONG_HUANG_JIU_POINTS, image: 'res_core/foods/xionghuangjiu.png', eggItem: true },
      // 2026-10-11 杭州专属美食四样（32×32 像素图），现场杭州三图食物全部从这里随机。
      dingsheng_gao:   { label: '定胜糕', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/dingsheng_gao.png' },
      longjing_xiaren: { label: '龙井虾仁', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/longjing_xiaren.png' },
      sushi_lvdoutang: { label: '苏式绿豆汤', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/sushi_lvdoutang.png' },
      xihu_cuyu:       { label: '西湖醋鱼', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/xihu_cuyu.png' },
      dongpo_pork:     { label: '东坡肉', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/dongpo_pork.png' },
      // 2026-12-07 广州关专属美食六种（按用户素材文件名建立资料库）
      gz_rice_noodle_roll: { label: '西关布拉肠', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/gz_rice_noodle_roll.png' },
      gz_herbal_tea:       { label: '广式凉茶', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/gz_herbal_tea.png' },
      gz_claypot_rice:     { label: '广式腊味煲仔饭', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/gz_claypot_rice.png' },
      gz_boat_congee:      { label: '荔湾艇仔粥', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/gz_boat_congee.png' },
      gz_chicken_biscuit:  { label: '鸡仔饼', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/gz_chicken_biscuit.png' },
      gz_beef_offal:       { label: '萝卜牛杂', points: NORMAL_FOOD_POINTS, image: 'res_core/foods/gz_beef_offal.png' },
    };
    // ===== [v115] 像素美食相册：本地「吃到过」记录 + 灰度缓存 + 食物图片资产 =====
    var FOOD_EATEN_KEY = 'super_tongue_axi_v115_food_eaten';
    var foodEatenSet = null; // 缓存：kind -> true（本地累计，跨局保留）
    // [v249] 开发者工具测试号图鉴解锁一次性清零：要重新解锁时，重新编译即归零一次。
    //   只清本机 FOOD_EATEN_KEY，真机 isDevtools=false 恒不触发；云端 gameProgress.foodEaten 备份不碰（铁律）。
    //   图鉴没有水位线/回填路径，清这一个键即可；再次清零：Console 执行
    //   wx.removeStorageSync('super_tongue_axi_dev_food_reset') 后重启。
    var DEV_FOOD_RESET_KEY = 'super_tongue_axi_dev_food_reset';
    var DEV_FOOD_RESET_TOKEN = 'v249';
    function foodEatenLoad() {
      try {
        if (isDevtools && wx.getStorageSync(DEV_FOOD_RESET_KEY) !== DEV_FOOD_RESET_TOKEN) {
          try { wx.removeStorageSync(FOOD_EATEN_KEY); } catch (eFoodResetDel) {}
          try { wx.setStorageSync(DEV_FOOD_RESET_KEY, DEV_FOOD_RESET_TOKEN); } catch (eFoodResetMark) {}
          foodEatenSet = null;
          try { console.log('[dev-food-reset] 开发者工具测试号图鉴解锁已归零（仅 IDE，真机不受影响，云端未改动）'); } catch (eFoodResetLog) {}
        }
      } catch (eFoodReset) {}
      if (foodEatenSet) return foodEatenSet;
      var out = Object.create(null);
      try {
        var raw = wx.getStorageSync(FOOD_EATEN_KEY);
        if (raw && typeof raw === 'object') {
          Object.keys(raw).forEach(function (k) { if (raw[k]) out[k] = true; });
        } else if (Array.isArray(raw)) {
          raw.forEach(function (k) { if (k) out[k] = true; });
        }
      } catch (eFoodEatenLoad) {}
      foodEatenSet = out;
      return out;
    }
    function foodEatenHas(kind) { return !!foodEatenLoad()[String(kind || '')]; }
    function foodEatenMark(kind) {
      kind = String(kind || '');
      if (!kind) return;
      var set = foodEatenLoad();
      if (set[kind]) return;
      set[kind] = true;
      try { wx.setStorageSync(FOOD_EATEN_KEY, set); } catch (eFoodEatenSave) {}
    }
    // 食物灰度缓存：按 kind@maxW 缓存离屏 canvas，没吃过→黑白，吃过→彩色原件。
    var foodGrayCache = Object.create(null);
    function foodGrayFor(kind, maxW, asset, box) {
      kind = String(kind || '');
      maxW = Math.max(32, Math.min(320, Math.round(Number(maxW) || 96)));
      var key = kind + '@' + maxW;
      if (Object.prototype.hasOwnProperty.call(foodGrayCache, key)) return foodGrayCache[key];
      if (!asset || !asset.ready || !asset.image) return null;
      var img = asset.image;
      var sw = Math.round(Number(img.width) || 128) || 128;
      var sh = Math.round(Number(img.height) || 128) || 128;
      // [v167] 必须按内容 box 裁切再灰度：原图四周大量透明留白（雄黄酒 1254² 内容仅占 883×1172），
      //   若整图缩成 152² 再让渲染层套 box，坐标越界 clamp 后只剩 1px 竖线→截图里未得卡显示半张竖条/空占位。
      //   与彩色 drawFoodPixel 同一套 box，保证未得/已得裁切一致（雄黄酒根因）。
      var bx = 0, by = 0, cw = sw, ch = sh;
      if (box && box.length >= 4) {
        bx = Math.max(0, Math.min(sw - 1, Math.round(Number(box[0]) || 0)));
        by = Math.max(0, Math.min(sh - 1, Math.round(Number(box[1]) || 0)));
        cw = Math.max(1, Math.min(sw - bx, Math.round(Number(box[2]) || cw)));
        ch = Math.max(1, Math.min(sh - by, Math.round(Number(box[3]) || ch)));
      }
      var w = Math.min(maxW, cw), h = Math.max(1, Math.round(ch * w / cw));
      var out = null;
      try {
        var cv = null;
        if (typeof wx !== 'undefined' && wx.createOffscreenCanvas) {
          try { cv = wx.createOffscreenCanvas({ type: '2d', width: w, height: h }); } catch (eOGC) { cv = null; }
        }
        if (!cv && typeof wx !== 'undefined' && wx.createCanvas) {
          try { cv = wx.createCanvas(); } catch (eGC) { cv = null; }
        }
        if (cv) {
          cv.width = w; cv.height = h;
          var c = cv.getContext('2d');
          if (c) {
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.clearRect(0, 0, w, h);
            c.drawImage(img, bx, by, cw, ch, 0, 0, w, h);   // [v167] 按 box 裁内容（原为整图，导致竖条）
            var id = c.getImageData(0, 0, w, h);
            var d = id && id.data;
            if (d && d.length) {
              for (var p = 0; p < d.length; p += 4) {
                var lum = d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114;
                var v = 128 + (lum - 128) * 1.08;
                v = v < 0 ? 0 : (v > 255 ? 255 : v);
                d[p] = d[p + 1] = d[p + 2] = v;
              }
              c.putImageData(id, 0, 0);
              out = cv;
            }
          }
        }
      } catch (eFoodGray) {}
      foodGrayCache[key] = out;
      return out;
    }
    // ===== [v257] 城市相册（图鉴第2页）：背景图按 slug 按需加载 + 按 crop 裁切灰度 =====
    var cityAlbumAssets = Object.create(null);
    function cityAssetFor(slug) {
      slug = String(slug || '');
      if (!slug) return null;
      if (cityAlbumAssets[slug]) { startImageAsset(cityAlbumAssets[slug], false); return cityAlbumAssets[slug]; }
      var c = null, list = (cityAlbumData && cityAlbumData.CITY_CARDS) || [];
      for (var i = 0; i < list.length; i++) if (list[i].slug === slug) { c = list[i]; break; }
      var src = (c && c.bg) || ('res_scene/backgrounds/bg_' + slug + '.jpg');
      // [v297 云测优化] 与关卡背景共用同一资产对象：同路径只解码一份（原先图鉴开一次、关卡再开一次＝双份纹理）。
      //   注意：释放由关卡生命周期（ensureStageBackgroundAsset）统一管理，图鉴释放函数会跳过共享对象。
      if (stageBackgroundAssets) {
        for (var k in stageBackgroundAssets) {
          if (stageBackgroundAssets[k] && stageBackgroundAssets[k].src === src) {
            cityAlbumAssets[slug] = stageBackgroundAssets[k];
            startImageAsset(cityAlbumAssets[slug], false);
            return cityAlbumAssets[slug];
          }
        }
      }
      var a = makeOnDemandImageAsset(src);
      cityAlbumAssets[slug] = a;
      startImageAsset(a, false);
      return a;
    }
    var cityGrayCache = Object.create(null);
    function cityGrayFor(slug, crop, maxW) {
      var img0 = null, sw0 = 0, sh0 = 0;
      var a0 = cityAssetFor(slug);
      if (a0 && a0.ready && a0.image) { img0 = a0.image; sw0 = Math.round(Number(img0.width) || 2048) || 2048; sh0 = Math.round(Number(img0.height) || 480) || 480; }
      // [v281] 缓存 key 加入裁切区：同一城可能同时要「主 crop 灰度」（放大相片用）和「gridCrop 灰度」（网格卡用）。
      var _gx = Math.max(0, Math.round(Number(crop && crop[0]) || 0));
      var _gy2 = Math.max(0, Math.round(Number(crop && crop[1]) || 0));
      var _gw2 = Math.max(1, Math.min(sw0 - _gx, Math.round(Number(crop && crop[2]) || sw0)));
      var _gh2 = Math.max(1, Math.min(sh0 - _gy2, Math.round(Number(crop && crop[3]) || sh0)));
      var key = slug + '@' + _gx + ',' + _gy2 + ',' + _gw2 + ',' + _gh2 + '@' + maxW;
      if (Object.prototype.hasOwnProperty.call(cityGrayCache, key)) return cityGrayCache[key];
      var a = cityAssetFor(slug);
      if (!a || !a.ready || !a.image) return null; // 资源未就绪不写缓存，下一帧再试（同节气灰度）
      var img = a.image;
      var sw = Math.round(Number(img.width) || 2048) || 2048;
      var sh = Math.round(Number(img.height) || 480) || 480;
      var bx = Math.max(0, Math.round(Number(crop && crop[0]) || 0));
      var by = Math.max(0, Math.round(Number(crop && crop[1]) || 0));
      var bw = Math.max(1, Math.min(sw - bx, Math.round(Number(crop && crop[2]) || sw)));
      var bh = Math.max(1, Math.min(sh - by, Math.round(Number(crop && crop[3]) || sh)));
      maxW = Math.max(64, Math.min(760, Math.round(Number(maxW) || 320)));
      var w = Math.min(maxW, bw), h = Math.max(1, Math.round(bh * w / bw));
      var out = null;
      try {
        var cv = null;
        if (typeof wx !== 'undefined' && wx.createOffscreenCanvas) {
          try { cv = wx.createOffscreenCanvas({ type: '2d', width: w, height: h }); } catch (eC1) { cv = null; }
        }
        if (!cv && typeof wx !== 'undefined' && wx.createCanvas) {
          try { cv = wx.createCanvas(); } catch (eC2) { cv = null; }
        }
        if (cv) {
          cv.width = w; cv.height = h;
          var cc = cv.getContext('2d');
          if (cc) {
            cc.setTransform(1, 0, 0, 1, 0, 0);
            cc.clearRect(0, 0, w, h);
            cc.drawImage(img, bx, by, bw, bh, 0, 0, w, h);   // 按 crop 裁特色区再缩放
            var idc = cc.getImageData(0, 0, w, h);
            var dc = idc && idc.data;
            if (dc && dc.length) {
              for (var pc = 0; pc < dc.length; pc += 4) {
                var lumc = dcp(dc, pc);
                var vc = 128 + (lumc - 128) * 1.10;
                vc = vc < 0 ? 0 : (vc > 255 ? 255 : vc);
                dc[pc] = dc[pc + 1] = dc[pc + 2] = vc;
              }
              cc.putImageData(idc, 0, 0);
              out = cv;
            }
          }
        }
      } catch (eGrayCity) { out = null; }
      cityGrayCache[key] = out;
      return out;
    }
    function dcp(d, p) { return d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114; }
    // [v257] 城市解锁：到达该城关卡即彩色（progress.unlockedStage >= stageIdx）。
    //   第2轮起全开（unlockedStage 已顶到最后一关），自然全部彩色；真机/工具同一判定，不写任何云数据。
    // [v314] 「到达即点亮」：新增 progress.visitedCities（进过关就记一笔），不再只看分数水位。
    //   现场（2026-12-14 12:20 用户反馈）：存档里 currentStage=13（人在墨西哥城），
    //   但 unlockedStage 还停在 5（上海）—— 编辑器跳关 / 穿越门都能把玩家送进后面的城，
    //   而分数门槛没跟上，结果「明明到了那个城市，相册卡片还是黑白」。
    function cityVisitKey(cityId) { return String(cityId || ''); }
    function cityIdForStageIndex(idx) {
      var lv = STAGES[clampStageIndex(idx)];
      return lv ? String(lv.cityId || lv.slug || '') : '';
    }
    function markCityVisited(idx) {
      try {
        var cid = cityIdForStageIndex(idx);
        if (!cid) return false;
        if (!progress || typeof progress !== 'object') return false;
        if (!progress.visitedCities || typeof progress.visitedCities !== 'object') progress.visitedCities = {};
        if (progress.visitedCities[cid]) return false;
        progress.visitedCities[cid] = 1;
        saveProgress();
        return true;
      } catch (eMarkCity) { return false; }
    }
    // 老存档补齐：能玩到的最远关卡 = max(当前所在, 分数解锁水位)。线性关卡正常路径必然逐个经过，
    //   所以这一段全部补成「已到达」，避免升级后老玩家图鉴突然一片黑白。
    function backfillVisitedCities(p) {
      try {
        if (!p || typeof p !== 'object') return false;
        if (!p.visitedCities || typeof p.visitedCities !== 'object') p.visitedCities = {};
        var top = Math.max(clampStageIndex(p.currentStage), clampStageIndex(p.unlockedStage));
        var changed = false;
        for (var i = MAIN_STAGE_START; i <= top && i < STAGES.length; i++) {
          var lv = STAGES[i];
          if (!lv || lv.isTutorial) continue;
          var cid = String(lv.cityId || lv.slug || '');
          if (!cid) continue;
          if (!p.visitedCities[cid]) { p.visitedCities[cid] = 1; changed = true; }
        }
        return changed;
      } catch (eBackfillCity) { return false; }
    }
    function cityUnlocked(stageIdxOrCityId) {
      // [v311] 既接受索引也接受 cityId 字符串：相册改用 cityId 后，插入关卡不会错位。
      var idx = typeof stageIdxOrCityId === 'string' ? stageIndexForCityId(stageIdxOrCityId) : stageIdxOrCityId;
      if (idx < 0) return false;
      // [v314] 进过这一关 → 直接点亮（与分数门槛无关）
      try {
        var visitedId = cityIdForStageIndex(idx);
        if (visitedId && progress && progress.visitedCities && progress.visitedCities[visitedId]) return true;
      } catch (eVisitCheck) {}
      var highest = Math.max(MIN_UNLOCKED_STAGE, Number(progress && progress.unlockedStage) || MIN_UNLOCKED_STAGE);
      return highest >= (Number(idx) || 0);
    }
    // 食物图片资产表：按需加载，按 kind 索引（与 FOOD_LIBRARY 共用路径）。
    var foodAlbumAssets = Object.create(null);
    function foodAssetFor(kind) {
      kind = String(kind || '');
      if (!kind) return null;
      if (foodAlbumAssets[kind]) { startImageAsset(foodAlbumAssets[kind], false); return foodAlbumAssets[kind]; }
      var lib = FOOD_LIBRARY[kind];
      var info = (foodAlbumData && foodAlbumData.FOODS && foodAlbumData.FOODS[kind]) || null;
      var src = (info && info.image) || (lib && lib.image) || ('res_core/foods/' + kind + '.png');
      // [v297 云测优化] 与关卡食物美术共用同一资产对象（同路径只解码一份，原先双份纹理）；
      //   释放由关卡生命周期管理，图鉴释放函数会跳过与 foodArtAssets 共享的对象。
      if (foodArtAssets[kind] && foodArtAssets[kind].src === src) {
        foodAlbumAssets[kind] = foodArtAssets[kind];
        startImageAsset(foodAlbumAssets[kind], false);
        return foodAlbumAssets[kind];
      }
      var a = makeOnDemandImageAsset(src);
      foodAlbumAssets[kind] = a;
      startImageAsset(a, false);
      return a;
    }
    // [v123] 手刻图章图片（真实印刷质感，非矢量像素章）
    var foodSealAssets = Object.create(null);
    function foodSealAsset(owned) {
      var k = owned ? 'owned' : 'none';
      if (foodSealAssets[k]) return foodSealAssets[k];
      var src = owned ? 'res_ui/ui/food_seal_owned.png' : 'res_ui/ui/food_seal_none.png';
      var a = makeOnDemandImageAsset(src);
      foodSealAssets[k] = a;
      startImageAsset(a, false);
      return a;
    }
    // [v174] 美食相册背景纹样：阿蜥美食贴纸去色成纯白剪影 + 边缘羽化的无缝 tile。
    //        放 res_ui（首屏必加载分包），装饰性淡纹，渲染层 globalAlpha 压到 ~0.13。
    var foodPatternAsset = null;
    function foodPattern() {
      if (!foodPatternAsset) {
        foodPatternAsset = makeOnDemandImageAsset('res_ui/ui/food_pattern.png');
        startImageAsset(foodPatternAsset, false);
      }
      return foodPatternAsset;
    }
    var FRUIT_FOOD_KINDS = ['fruit_apple', 'fruit_orange', 'fruit_watermelon', 'fruit_grapes'];
    // —————— [v311] 键＝cityId（稳定标识），不再是 L1..L12 位置名 ——————
    //   插入新关卡时这里无需重排；新增城市只加一个键。漏配会被 auditStageResourceCoverage 报出来。
    var STAGE_FOOD_POOLS = {
      forest: ['bubble_tea', 'cake', 'fruit', 'bubble_tea', 'red_braised_pork', 'cake', 'fruit'],
      rural: ['red_braised_pork', 'roast_chicken', 'tofu_pudding', 'bubble_tea', 'cake', 'fruit'],
      shanghai: ['scallion_oil_noodles', 'shengjian_bao', 'old_shanghai_scallion_pancake', 'red_braised_pork', 'bubble_tea', 'cake', 'fruit'],
      // 杭州（2026-10-11）：四样专属美食轮换（定胜糕/龙井虾仁/苏式绿豆汤/西湖醋鱼），雄黄酒走彩蛋投放。
      hangzhou: ['dingsheng_gao','longjing_xiaren','sushi_lvdoutang','xihu_cuyu','dingsheng_gao','longjing_xiaren','sushi_lvdoutang','xihu_cuyu','dingsheng_gao','longjing_xiaren','sushi_lvdoutang','xihu_cuyu','dingsheng_gao','longjing_xiaren','sushi_lvdoutang','xihu_cuyu','bubble_tea','bubble_tea','dongpo_pork','dongpo_pork'],
      // 2026-12-07 广州关插在杭州后、香港前，其后关卡整体顺延一位。
      guangzhou: ['gz_rice_noodle_roll', 'gz_herbal_tea', 'gz_claypot_rice', 'gz_boat_congee', 'gz_chicken_biscuit', 'gz_beef_offal'],
      hongkong: ['char_siu_bao', 'roast_goose', 'hk_yuanyang_milk_tea'],
      dubai: ['shawarma', 'samosa', 'kebab'],
      tokyo: ['tokyo_sushi', 'tokyo_takoyaki', 'tokyo_taiyaki'],
      paris: ['paris_croissant', 'paris_macaron', 'paris_crepe'],
      newyork: ['newyork_pizza', 'newyork_hotdog', 'newyork_cheesecake'],
      mexicocity: ['mexico_taco', 'mexico_churro', 'mexico_tamale'],
      taipei_night: ['gua_bao', 'pineapple_cake', 'taipei_stinky_tofu', 'lurou_fan', 'taipei_pig_blood_cake']
    };
    // 2026-10-12：编辑器「新增食物」按城市主题随机抽 6 选 1，避免总是奶茶。
    var CITY_THEMED_FOODS = {
      // 2026-12-07 广州编辑器新增食物从六种广州美食里随机
      guangzhou: ['gz_rice_noodle_roll', 'gz_herbal_tea', 'gz_claypot_rice', 'gz_boat_congee', 'gz_chicken_biscuit', 'gz_beef_offal'],
      hangzhou: ['dingsheng_gao', 'longjing_xiaren', 'sushi_lvdoutang', 'xihu_cuyu', 'dongpo_pork', 'tofu_pudding'],
      taipei:   ['lurou_fan', 'gua_bao', 'pineapple_cake', 'taipei_stinky_tofu', 'taipei_pig_blood_cake', 'oyster_omelet']
    };
    var CITY_THEMED_FALLBACK = ['red_braised_pork', 'tofu_pudding', 'lurou_fan', 'gua_bao', 'pineapple_cake', 'oyster_omelet'];
    function themedFoodPickForEditor(level) {
      var cityId = (level && level.cityId) || '';
      var pool = CITY_THEMED_FOODS[cityId];
      if (!pool || !pool.length) {
        var src = (level && ((level.cityId && STAGE_FOOD_POOLS[level.cityId]) || (level.name && STAGE_FOOD_POOLS[level.name]))) || [];
        var seen = Object.create(null); pool = [];
        src.forEach(function (k) {
          if (k !== 'fruit' && k !== 'bubble_tea' && !seen[k]) { seen[k] = 1; pool.push(k); }
        });
        if (pool.length < 6) {
          CITY_THEMED_FALLBACK.forEach(function (k) { if (!seen[k]) { seen[k] = 1; pool.push(k); } });
        }
        pool = pool.slice(0, 6);
      }
      if (!pool.length) pool = CITY_THEMED_FALLBACK;
      return pool[Math.floor(Math.random() * pool.length)];
    }

    var packageReadyState = Object.create(null);
    var packageImageQueues = Object.create(null);
    var packageReadyCallbacks = Object.create(null);
    function readPackageReady(name) {
      if (!name) return true;
      if (packageReadyState[name]) return true;
      try {
        if (typeof GameGlobal !== 'undefined' && GameGlobal.__superTonguePackageReady && GameGlobal.__superTonguePackageReady[name]) {
          packageReadyState[name] = true;
          return true;
        }
      } catch (e) {}
      return false;
    }
    function packageForAssetPath(src) {
      src = String(src || '').replace(/^\.\//, '');
      // 2026-09-30：皮肤美术（蛛侠/白娘子/小青共 12 张图集）全部移入 res_skins 分包，
      // 主包不再承担这部分体积；资源本身按需解码，分包未就绪时会自动排队。
      if (src.indexOf('res_skins/') === 0) return 'res_skins';
      if (src.indexOf('res_core/') === 0) return 'res_core';
      if (src.indexOf('res_scene/') === 0) return 'res_scene';
      if (src.indexOf('res_ui_extra/') === 0) return 'res_ui_extra';
      if (src.indexOf('res_ui/') === 0) return 'res_ui';
      if (src.indexOf('res_jieqi/') === 0) return 'res_jieqi';
      return '';
    }
    function ensurePackage(name) {
      if (!name || readPackageReady(name)) return;
      try {
        if (typeof GameGlobal !== 'undefined' && typeof GameGlobal.__superTongueEnsurePackage === 'function') {
          GameGlobal.__superTongueEnsurePackage(name);
        }
      } catch (e) {}
    }
    function onPackageReady(name, callback) {
      if (!name || typeof callback !== 'function') return;
      if (readPackageReady(name)) { callback(); return; }
      packageReadyCallbacks[name] = packageReadyCallbacks[name] || [];
      packageReadyCallbacks[name].push(callback);
      try {
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__superTonguePackageReadyListeners = GameGlobal.__superTonguePackageReadyListeners || Object.create(null);
          GameGlobal.__superTonguePackageReadyListeners[name] = GameGlobal.__superTonguePackageReadyListeners[name] || [];
          if (!GameGlobal.__superTongueRuntimePackageListenerInstalled) GameGlobal.__superTongueRuntimePackageListenerInstalled = Object.create(null);
          if (!GameGlobal.__superTongueRuntimePackageListenerInstalled[name]) {
            GameGlobal.__superTongueRuntimePackageListenerInstalled[name] = true;
            GameGlobal.__superTonguePackageReadyListeners[name].push(function () { markRuntimePackageReady(name); });
          }
        }
      } catch (e) {}
      ensurePackage(name);
    }
    function markRuntimePackageReady(name) {
      if (!name || packageReadyState[name]) return;
      packageReadyState[name] = true;
      flushQueuedPackageImages(name);
      var callbacks = packageReadyCallbacks[name] || [];
      packageReadyCallbacks[name] = [];
      for (var i = 0; i < callbacks.length; i++) try { callbacks[i](); } catch (e) {}
    }
    // Snapshot packages that were already loaded before the runtime module started.
    ['runtime', 'res_ui', 'res_core', 'res_scene', 'res_ui_extra', 'res_skins', 'res_jieqi'].forEach(function(name) {
      if (readPackageReady(name)) packageReadyState[name] = true;
    });

    var startupImageAssets = [];
    function createImage() {
      if (typeof wx !== 'undefined' && wx.createImage) return wx.createImage();
      return new Image();
    }
    function trackStartupImage(asset) {
      if (asset && asset.src) startupImageAssets.push(asset);
      return asset;
    }
    var deferredImageAssets = [];
    function notifyImageAssetReady(asset) {
      var listeners = asset && asset.readyListeners ? asset.readyListeners.slice() : [];
      if (asset) asset.readyListeners = [];
      for (var i = 0; i < listeners.length; i++) try { listeners[i](asset); } catch (e) {}
    }
    function onImageAssetReady(asset, callback) {
      if (!asset || typeof callback !== 'function') return;
      if (asset.ready) { callback(asset); return; }
      asset.readyListeners = asset.readyListeners || [];
      asset.readyListeners.push(callback);
    }
    function queueImageForPackage(asset, packageName, trackStartup) {
      if (!asset || asset.queuedForPackage) return asset;
      asset.queuedForPackage = packageName;
      asset.trackStartup = asset.trackStartup || !!trackStartup;
      packageImageQueues[packageName] = packageImageQueues[packageName] || [];
      packageImageQueues[packageName].push(asset);
      onPackageReady(packageName, function () { flushQueuedPackageImages(packageName); });
      return asset;
    }
    function startImageAsset(asset, trackStartup) {
      if (!asset || !asset.src || asset.started) return asset;
      var packageName = packageForAssetPath(asset.src);
      if (packageName && !readPackageReady(packageName)) return queueImageForPackage(asset, packageName, trackStartup);
      asset.started = true;
      asset.queuedForPackage = '';
      asset.image = createImage();
      if (trackStartup || asset.trackStartup) trackStartupImage(asset);
      asset.image.onload = function () { asset.ready = true; asset.failed = false; notifyImageAssetReady(asset); };
      asset.image.onerror = function () { asset.ready = false; asset.failed = true; notifyImageAssetReady(asset); };
      asset.image.src = asset.src;
      return asset;
    }
    function flushQueuedPackageImages(packageName) {
      if (!packageName || !readPackageReady(packageName)) return;
      var queue = packageImageQueues[packageName] || [];
      packageImageQueues[packageName] = [];
      var cursor = 0;
      function nextBatch() {
        var end = Math.min(queue.length, cursor + 2);
        for (; cursor < end; cursor++) {
          var asset = queue[cursor];
          if (asset) { asset.queuedForPackage = ''; startImageAsset(asset, asset.trackStartup); }
        }
        if (cursor < queue.length && typeof setTimeout === 'function') setTimeout(nextBatch, 24);
        else if (cursor < queue.length) nextBatch();
      }
      nextBatch();
    }
    function makeImageAsset(src) {
      var asset = { image: null, ready: false, failed: false, started: false, queuedForPackage: '', readyListeners: [], src: src || '' };
      return src ? startImageAsset(asset, true) : asset;
    }
    function makeDeferredImageAsset(src) {
      var asset = { image: null, ready: false, failed: false, started: false, queuedForPackage: '', readyListeners: [], src: src || '' };
      if (src) deferredImageAssets.push(asset);
      return asset;
    }
    function makeOnDemandImageAsset(src) {
      return { image: null, ready: false, failed: false, started: false, queuedForPackage: '', readyListeners: [], src: src || '' };
    }
    // [v297 云测优化 2026-12-13] 通用资产释放：把已解码的图片引用置空交还 GC（真机纹理内存随之释放）。
    //   背景：云测报告（CBgAAoXp1TswZaK5ED9aWySo）内存峰值 947~1495MB、Graphics 纹理 300~420MB——
    //   全工程解码后纹理总量 ~302MB 且只进不出；内存高压 → 系统/GC 频繁回收 → 卡顿率集中在安卓中低端机。
    //   释放后 started=false，startImageAsset 可按需重载（reload 语义与首次加载完全一致）。
    function releaseImageAsset(asset) {
      if (!asset || !asset.started || !asset.image) return false;
      try { if (typeof asset.image.destroy === 'function') asset.image.destroy(); } catch (eRlDestroy) {}
      asset.image = null;
      asset.ready = false;
      asset.failed = false;
      asset.started = false;
      return true;
    }
    // [v300 云测官方建议落地] wx.triggerGC：加快回收 JS 中已无引用的 Canvas/Image，把释放掉的
    //   实际纹理存储尽快归还系统（官方优化建议「其他」条目）。v297 的 releaseImageAsset 只是
    //   断开引用，真机上纹理何时真正释放取决于 GC 时机——这里补一刀主动触发。
    //   300ms 去抖合并（图鉴关闭 + 进新关可能同一拍连续触发）；显存释放略微让出主线程，
    //   统一延后一拍执行，避免与过关/图鉴动画挤在同一帧。
    var _gcTriggerTimer = 0;
    function triggerGCSoon() {
      if (_gcTriggerTimer) return;
      _gcTriggerTimer = setTimeout(function () {
        _gcTriggerTimer = 0;
        try {
          if (typeof wx !== 'undefined' && wx.triggerGC) {
            // [v320] 开发者工具里不再调 triggerGC。
            //   依据（2026-12-14 13:01 截图）：三次红字里有两次紧跟在 `[内存] triggerGC 已触发` 之后，
            //   而红字栈底恒为 `Object._1 ← Array.forEach ← afterCallback`——正是 wx 异步回调的分发入口。
            //   triggerGC 是「主动归还纹理显存」的真机优化，IDE 走自己的渲染器、没有任何收益；
            //   它在 IDE 内部会进那套分发通道，一旦内部抛错就变成 errorReport 自我递归（红字 + 5 秒卡顿）。
            //   同步抛出本来就被这层 try/catch 接住，但异步分发里的抛出接不住，所以只能整段跳过。
            //   判定必须用多信号版 isDevtools（v305c）：设备模拟器模式下 platform 可能返回 ios/mac，
            //   只用 isDevtoolsRuntime() 会漏判，那样这条保护等于没装。
            if ((typeof isDevtools !== 'undefined' && isDevtools) || isDevtoolsRuntime()) {
              try { console.log('[内存] triggerGC 跳过（开发者工具不调：真机优化，IDE 内会进回调分发通道）'); } catch (eGCSkipLog) {}
              return;
            }
            wx.triggerGC();
            try { console.log('[内存] triggerGC 已触发（释放资产后加速归还纹理）'); } catch (eGCLog) {}
          }
        } catch (eGC) {}
      }, 300);
    }
    function startDeferredImageBatch(batchSize, delayMs) {
      batchSize = Math.max(1, Math.round(Number(batchSize) || 2));
      delayMs = Math.max(0, Math.round(Number(delayMs) || 35));
      var cursor = 0;
      function nextBatch() {
        var end = Math.min(deferredImageAssets.length, cursor + batchSize);
        for (; cursor < end; cursor++) startImageAsset(deferredImageAssets[cursor], false);
        if (cursor < deferredImageAssets.length && typeof setTimeout === 'function') setTimeout(nextBatch, delayMs);
        else if (cursor < deferredImageAssets.length) nextBatch();
      }
      if (typeof setTimeout === 'function') setTimeout(nextBatch, 120);
      else nextBatch();
    }

    var sprite = makeImageAsset(spriteManifestData && spriteManifestData.image ? spriteManifestData.image : '');
    sprite.manifest = spriteManifestData || null;

    // —— 皮肤专属美术资源表（数据驱动）——
    // 每个有专属美术的皮肤登记一条：360 主体表（24 帧，朝上→顺时针）+ 三张辅助表。
    // 帧格与经典阿蜥一致（288×288 / 24 帧 / 6×4），只是图片、逻辑尺寸、嘴部锚点不同。
    // 资源统一放在 res_skins 分包下按需解码：只有用到/浏览到该皮肤时才加载，不占启动预算。
    var SKIN_SPRITE_SPECS = {
      spider: {
        image: 'res_skins/sprites/spider_360_24_288_grid.png',
        logical: 190,
        // 依据蛛侠 360 素材实测的嘴部位置校准，坐标单位为 logical frame。
        mouthAnchors: [
          { x: 95.34, y: 59.30 }, { x: 110.55, y: 60.55 }, { x: 124.19, y: 69.78 }, { x: 128.82, y: 76.66 },
          { x: 134.21, y: 86.31 }, { x: 134.91, y: 95.99 }, { x: 137.01, y: 104.71 }, { x: 136.41, y: 112.04 },
          { x: 132.06, y: 123.45 }, { x: 122.87, y: 132.04 }, { x: 115.09, y: 135.40 }, { x: 102.26, y: 139.63 },
          { x: 95.00, y: 135.38 }, { x: 87.79, y: 139.59 }, { x: 74.35, y: 135.39 }, { x: 66.70, y: 131.90 },
          { x: 58.18, y: 123.19 }, { x: 53.83, y: 112.28 }, { x: 53.66, y: 104.35 }, { x: 55.56, y: 95.46 },
          { x: 56.51, y: 86.33 }, { x: 61.69, y: 76.81 }, { x: 66.57, y: 69.65 }, { x: 80.41, y: 60.21 }
        ]
      },
      bainiangzi: {
        image: 'res_skins/sprites/bainiangzi_360_24_288_grid.png',
        logical: 180,
        // 2026-09-30 改为「真实 360 圆环稿」基准（取环的底部位姿=正立正面，零重采样）。
        // 2026-10-05 修正：环稿 24 位姿是真实手绘位姿（非刚性旋转拷贝），解析旋转锚点会错位
        // （实测最大偏差 ~20 逻辑px）→ 改为逐帧实测红唇质心（288px 空间检测后 ÷1.6 折算 logical），
        // 背身帧（唇不可见）取邻帧环形插值。实测脚本：蛇娘素材/_lip_anchors_measured.json。
        // 2026-10-09 晚：白娘子换新环稿（白娘子_360_NEW.png，重出表 + 重新逐帧实测，
        // 口径同 10-05：r>=110 且 r>g*1.5 且 r>b*1.5 且 a>=40，最大域>=100px，÷1.6；
        // 帧 12 背面无唇用解析圆兜底）。实测档：蛇娘素材/_lip_anchors_measured_NEW.json，
        // 生成器 蛇娘素材/gen_ring_poses.py（bainiangzi src 已指向新环稿）。
        // 2026-10-09 下午：用户要求「所有图片大小依照原版阿蜥相同配置」——整表逐帧放大
        //   （_rescale_snake_360_to_classic.py：s=max(1, 阿蜥同帧高/本帧高)，只放大不缩小，
        //   封顶 1.35、触边钳 284；缩放绕 alpha>=32 质心）。缩放后逐帧高度与阿蜥包络一致
        //   （0 帧更矮）。锚点随同一变换解析更新（锚点=质心 + (旧锚点-质心)×s），无需重测。
        // 2026-10-14：用户再次原地更新本图（同一位置替换，非生成器产物）→ 已按管线纪律
        //   量化 192 色（1.27MB→236KB，alpha 偏差 59=地板，24 帧 solid bbox 一致），并在
        //   最终落盘文件上逐帧实测红唇质心（口径同 10-05，帧 12 背面无唇解析兜底）。
        //   特写目检 10 帧（0/3/6/9/12/13/17/19/21/23）十字均落在唇内。
        //   实测档：蛇娘素材/_lip_anchors_measured_NEW.json。
        // 2026-10-16：用户报「360 图跑出相邻残图，每帧要完整的一个」。根因=10-09 那次放大
        //   「绕 alpha>=32 质心」而非旋转枢轴（格子中心）→ 偏心帧被顶出格：线上表 k18 触右边
        //   (x1=287)、k19 左右缘残片 21px、k20 左缘残片 225px。改法（脚本已重写）：
        //   ① 改用干净的全彩「缩放前母版」重出；② 缩放改为绕格中心(C,C)，并按「外接框不触边」
        //   反算上限（触边钳）；③ 剔除「非最大连通域且>=8px」的漂浮碎片；④ 落盘前逐帧 audit
        //   （贴边/残片）不通过不写。重出后 24 帧全部在格内、无残片，逐帧高/阿蜥包络中位=1.000。
        //   锚点在最终落盘文件上重新逐帧实测（f12 背面无唇用解析圆兜底）。
        mouthAnchors: [
          { x: 88.34, y: 51.46 }, { x: 109.84, y: 53.39 }, { x: 119.23, y: 63.13 }, { x: 137.11, y: 69.18 },
          { x: 141.13, y: 77.20 }, { x: 143.72, y: 84.92 }, { x: 146.71, y: 96.48 }, { x: 139.01, y: 113.76 },
          { x: 138.04, y: 121.05 }, { x: 131.48, y: 127.86 }, { x: 125.19, y: 137.54 }, { x: 109.93, y: 141.52 },
          { x: 91.14, y: 126.94 }, { x: 74.35, y: 144.75 }, { x: 60.07, y: 135.60 }, { x: 55.95, y: 126.51 },
          { x: 47.00, y: 123.30 }, { x: 41.38, y: 114.38 }, { x: 34.16, y: 95.85 }, { x: 35.48, y: 83.74 },
          { x: 41.85, y: 77.27 }, { x: 42.44, y: 70.16 }, { x: 59.99, y: 64.13 }, { x: 67.74, y: 53.78 }
        ]
      },
      xiaoqing: {
        image: 'res_skins/sprites/xiaoqing_360_24_288_grid.png',
        logical: 180,
        // 2026-10-17：换用户最新环稿（_rebuild_xq360.py：去白底+清邻格残片+统一0.979缩放防切）；锚点 24/24 帧实测红唇（去背重做，衣服破洞已由
        //   gen_ring_poses 的 fill_enclosed_holes 填回，帧内容最大 243px 不越界）。
        //   ⚠️ 锚点必须逐帧实测红唇（_measure_xq_new_lips.py，口径同白娘子）——
        //   生成器残差阈值 7 误判走解析圆兜底，实测偏差 7~20 逻辑px（舌根悬空在嘴外），
        //   24/24 帧实测有效（232~427px 红唇域），已全部换实测值。
        mouthAnchors: [
          { x: 88.97, y: 47.26 }, { x: 118.50, y: 52.62 }, { x: 127.55, y: 64.44 }, { x: 140.08, y: 70.22 },
          { x: 146.57, y: 77.40 }, { x: 146.85, y: 91.36 }, { x: 149.61, y: 99.19 }, { x: 143.43, y: 116.84 },
          { x: 141.14, y: 126.11 }, { x: 137.70, y: 132.69 }, { x: 122.31, y: 138.86 }, { x: 105.77, y: 146.86 },
          { x: 85.80, y: 157.10 }, { x: 76.04, y: 149.50 }, { x: 59.49, y: 136.92 }, { x: 44.59, y: 131.97 },
          { x: 40.63, y: 121.90 }, { x: 48.80, y: 116.88 }, { x: 34.14, y: 96.61 }, { x: 37.40, y: 89.47 },
          { x: 34.74, y: 75.90 }, { x: 33.28, y: 68.54 }, { x: 43.21, y: 61.76 }, { x: 61.50, y: 53.25 }
        ]
      },
      potato: {
        image: 'res_skins/sprites/potato_360_24_288_grid.png',
        logical: 180,
        // 2026-10-05 新增：薯王没有红唇 —— 锚点是「头顶尖」，因为它的「舌头」
        // 是从头顶尖伸出的一根紫薯色细线（渲染见 render_runtime.js 的 potato 舌头样式）。
        // 2026-10-09 深夜：整表换「薯王360-64配置.png 手绘转盘」（gen_potato64_360_grid.py）——
        //   旧环稿抠图在 f18/f19 产生封闭破洞（最大 1852px，游戏里人物身上有窟窿）。
        //   新管线：填洞（边界颜色内扩散 inpaint，新稿自带 10 个小洞）→ 逐帧面积归一化
        //   （目标面积=旧 1.1× 版中位 22427，尺寸无缝衔接）→ alpha 质心对格中心 + 边距钳制。
        //   成品洞数 0、面积波动 ±1%。锚点仍为「头顶尖」：黄脸像素（r>=200,g>=150,b<=100）
        //   中离内容质心最远带的质心，逐帧实测（黄面积>=200px 才算真脸，f08/f16 噪声帧
        //   走 f00 解析旋转兜底）。实测档 蛇娘素材/_potato64_anchors_logical.json。
        // 2026-10-09 下午：用户要求在 1.1× 版基础上整体缩小为 0.95（线性）——
        //   目标面积改为 22427×0.95²≈20241 重跑同一管线（成品洞数 0、触格 0、129KB），
        //   锚点随新表重新实测（f00 半径 67.7，方向性 f06 右/f18 左保持）。
        //   1.1× 版留档 _备用/potato_360_24_288_grid_1.1x版留档_20261009.png。
        mouthAnchors: [
          { x: 90.61, y: 22.30 }, { x: 114.84, y: 27.35 }, { x: 129.29, y: 33.42 }, { x: 140.39, y: 41.95 },
          { x: 149.85, y: 50.56 }, { x: 158.12, y: 68.56 }, { x: 159.64, y: 90.05 }, { x: 156.66, y: 110.06 },
          { x: 155.27, y: 128.71 }, { x: 148.07, y: 153.72 }, { x: 134.56, y: 162.53 }, { x: 114.69, y: 168.07 },
          { x: 90.69, y: 162.31 }, { x: 66.83, y: 161.60 }, { x: 50.85, y: 159.69 }, { x: 29.34, y: 142.23 },
          { x: 21.23, y: 123.49 }, { x: 23.38, y: 110.15 }, { x: 20.31, y: 90.43 }, { x: 22.14, y: 68.25 },
          { x: 29.73, y: 50.44 }, { x: 39.34, y: 41.41 }, { x: 50.29, y: 34.12 }, { x: 69.46, y: 24.91 }
        ]
      },
      bat: {
        image: 'res_skins/sprites/bat_360_24_288_grid.png',
        logical: 180,
        // 2026-10-09 晚更新：蝠侠 360 表改用「黑蝠侠-360-64.png 手绘转盘」
        //（生成器 蛇娘素材/gen_bat64_360_grid.py；旧 B 版刚性旋转已留档 _备用/）。
        // 手绘稿每帧画出真实角度姿态（能表达倒立/背面），帧序=顺时针 15°/帧，
        // 与 angleToFrame 约定一致。
        // 2026-10-09 深夜 v3：逐帧面积归一化（用户要求参照原版阿蜥大小、24 角度按序、首尾相接）。
        //   原版阿蜥刚性旋转面积恒定 ±8%；手绘稿各帧面积差 39% → 游戏里忽大忽小。
        //   v3 逐帧缩放到统一面积（源帧中位数，包络 ×275/256 与原版内容高一致），
        //   alpha 质心对格中心（旋转轴稳定），面积波动收窄到 ±1%。
        // 嘴锚点【逐帧实测】（手绘非刚性，不能解析旋转）：
        //   ① 嘴腔色 a>=128 且 r>180 且 b>=g+8 且 r-g>70（b>=g 区别橙腰带 g>b；
        //      r-g>70 排除紫色内耳）② 连通簇>=20px ③ 多簇取离亮绿面部最近者
        //      （内耳被深色头罩包裹离绿脸远；f08 曾误选内耳靠此纠正）。
        //   f08/f09 人工校正；f10~f15 背面无嘴腔 → f00 锚点绕格中心解析旋转
        //   （背面舌头不画出，锚点只需落在头部附近）。
        mouthAnchors: [
          { x: 90.04, y: 54.12 }, { x: 111.17, y: 56.16 }, { x: 120.61, y: 62.99 }, { x: 129.03, y: 66.31 },
          { x: 133.72, y: 81.18 }, { x: 141.13, y: 86.29 }, { x: 141.08, y: 103.39 }, { x: 139.13, y: 114.35 },
          { x: 104.24, y: 126.87 }, { x: 134.34, y: 123.15 }, { x: 105.68, y: 126.01 }, { x: 91.79, y: 129.57 },
          { x: 92.94, y: 121.59 }, { x: 96.33, y: 132.37 }, { x: 78.58, y: 129.18 }, { x: 68.50, y: 120.05 },
          { x: 51.45, y: 121.53 }, { x: 54.94, y: 124.18 }, { x: 41.24, y: 98.42 }, { x: 50.83, y: 97.23 },
          { x: 43.50, y: 74.68 }, { x: 52.05, y: 69.83 }, { x: 63.59, y: 59.13 }, { x: 74.24, y: 55.11 }
        ]
      }
    };
    // 三张辅助动作表同样按皮肤登记；帧规格与经典阿蜥辅助表完全一致，只换图片。
    var SKIN_AUX_SPECS = {
      spider: {
        curl: 'res_skins/sprites/spider_curl_36_160_grid.png',
        victory: 'res_skins/sprites/spider_victory_5_128.png',
        fart: 'res_skins/sprites/spider_fart_1_128.png'
      },
      // 2026-10-16：白娘子/小青 的「翻滚·放屁·过关」全部换成用户当日提供的专属稿
      //   （去背 + 建表：蛇娘素材/_aux_build.py；源切割件：蛇娘素材/新素材_20261016/）。
      //   curl 表首次登记；同时已删除 SKIN_DEFS.curlBall（否则 drawCurlFrame 仍画代码圆球）。
      bainiangzi: {
        curl: 'res_skins/sprites/bainiangzi_curl_36_160_grid.png',
        victory: 'res_skins/sprites/bainiangzi_victory_5_128.png',
        fart: 'res_skins/sprites/bainiangzi_fart_1_128.png'
      },
      xiaoqing: {
        curl: 'res_skins/sprites/xiaoqing_curl_36_160_grid.png',
        victory: 'res_skins/sprites/xiaoqing_victory_5_128.png',
        fart: 'res_skins/sprites/xiaoqing_fart_1_128.png'
      },
      potato: {
        curl: 'res_skins/sprites/potato_curl_36_160_grid.png',
        victory: 'res_skins/sprites/potato_victory_5_128.png',
        fart: 'res_skins/sprites/potato_fart_1_128.png'
      },
      // 2026-10-05 蝠侠：翻滚用专用团身稿 curl_36_160；滑翔用展翼平飞立绘 glide 4 帧。
      // victory/fart 缺省 → 走经典默认图（构建循环只给声明了的 key 建 asset）。
      bat: {
        curl: 'res_skins/sprites/bat_curl_36_160_grid.png',
        glide: 'res_skins/sprites/bat_glide_4_320_grid.png'
      }
    };

    // —— 皮肤面板「正面站姿立绘」（2026-09-30 用户要求）——
    // 面板里不再播 360° 旋转/翻滚预览，改为每个皮肤一张「正面站姿图」：
    //   classic      → 开机动图 assets/sprites/axi_warmup_40f_160.png（40 帧，主包内已有，直接播动画）
    //   spider/bat/potato        → 三侠版首页图（res_ui/ui/home_poster.jpg）去背
    //   bainiangzi/xiaoqing      → 人物设定稿「正面」视图去背
    // 后五张由 皮肤立绘/gen_portraits.py 生成，统一画布 260×320（内容高统一 300），
    // 所以面板里所有皮肤的外接框完全一致（不会再出现缩略图大小不一）。
    var SKIN_PORTRAIT_SPECS = {
      spider: 'res_skins/portraits/spider_portrait.png',
      bat: 'res_skins/portraits/bat_portrait.png',
      potato: 'res_skins/portraits/potato_portrait.png',
      bainiangzi: 'res_skins/portraits/bainiangzi_portrait.png',
      xiaoqing: 'res_skins/portraits/xiaoqing_portrait.png'
    };
    var skinPortraitAssets = {};
    Object.keys(SKIN_PORTRAIT_SPECS).forEach(function (id) {
      skinPortraitAssets[id] = makeOnDemandImageAsset(SKIN_PORTRAIT_SPECS[id]);
    });
    var AUX_SPRITES = auxManifestData || {};
    var curlConfig = AUX_SPRITES.curl || { image: '', frameWidth: 128, frameHeight: 128, logicalFrameWidth: 128, logicalFrameHeight: 128, frameCount: 8 };
    var victoryConfig = AUX_SPRITES.victory || { image: '', frameWidth: 180, frameHeight: 180, logicalFrameWidth: 180, logicalFrameHeight: 180, frameCount: 5 };
    var soulConfig = AUX_SPRITES.soul || { image: 'res_core/sprites/axi_soul_4_64.png', frameWidth: 64, frameHeight: 64, logicalFrameWidth: 64, logicalFrameHeight: 64, frameCount: 4 };
    var dizzyConfig = AUX_SPRITES.dizzy || { image: 'res_core/sprites/axi_dizzy_1_128.png', frameWidth: 247, frameHeight: 128, logicalFrameWidth: 247, logicalFrameHeight: 128, frameCount: 1 };
    // 2026-10-05 修正：axi_fart_1_128.png 实际是 110×110（文件名里的 128 有误导），
    // 旧配置 logical 134×128 会把图横向拉伸 1.22 倍、纵向 1.16 倍（还带变形），
    // 抵消了绘制端 0.90 的缩小导致放屁图偏大。改为按图片真实尺寸 1:1 进入逻辑坐标。
    var fartConfig = AUX_SPRITES.fart || { image: 'res_core/sprites/axi_fart_1_128.png', frameWidth: 110, frameHeight: 110, logicalFrameWidth: 110, logicalFrameHeight: 110, frameCount: 1 };

    // —— 皮肤美术资源实例化 ——
    // 360 主体表按 SKIN_SPRITE_SPECS 逐条 clone 主 manifest 后改写，保证帧数/列行一致；
    // 辅助表沿用经典阿蜥的帧规格与逻辑尺寸，只替换图片路径。
    // 全部走 makeOnDemandImageAsset：真正用到（穿戴中 / 滚轮翻到）才 startImageAsset 解码。
    var skinSpriteManifests = {};
    var skinSpriteAssets = {};
    var skinAuxConfigs = {};
    var skinAuxSprites = {};
    (function buildSkinArtAssets() {
      Object.keys(SKIN_SPRITE_SPECS).forEach(function (id) {
        var spec = SKIN_SPRITE_SPECS[id];
        var m = clone(spriteManifestData || {});
        m.image = spec.image;
        m.frameWidth = 288;
        m.frameHeight = 288;
        // 360 表：24 个角度按“朝上→顺时针”排列；每格人物统一缩放，不混入相邻人物。
        m.logicalFrameWidth = spec.logical;
        m.logicalFrameHeight = spec.logical;
        m.frameCount = 24;
        m.columns = 6;
        m.rows = 4;
        m.mouthAnchors = spec.mouthAnchors;
        skinSpriteManifests[id] = m;
        skinSpriteAssets[id] = makeOnDemandImageAsset(m.image);
      });
      Object.keys(SKIN_AUX_SPECS).forEach(function (id) {
        var imgs = SKIN_AUX_SPECS[id];
        var cfgs = {
          curl: {
            image: imgs.curl,
            frameWidth: Number(curlConfig.frameWidth) || 160,
            frameHeight: Number(curlConfig.frameHeight) || 160,
            logicalFrameWidth: Number(curlConfig.logicalFrameWidth) || 115.2,
            logicalFrameHeight: Number(curlConfig.logicalFrameHeight) || 115.2,
            frameCount: Number(curlConfig.frameCount) || 36,
            columns: Number(curlConfig.columns) || 6,
            rows: Number(curlConfig.rows) || 6,
            directional: true,
            sourceFacing: 'right'
          },
          victory: {
            image: imgs.victory,
            frameWidth: Number(victoryConfig.frameWidth) || 228,
            frameHeight: Number(victoryConfig.frameHeight) || 128,
            logicalFrameWidth: Number(victoryConfig.logicalFrameWidth) || 228,
            logicalFrameHeight: Number(victoryConfig.logicalFrameHeight) || 128,
            frameCount: Number(victoryConfig.frameCount) || 5
          },
          fart: {
            image: imgs.fart,
            frameWidth: Number(fartConfig.frameWidth) || 134,
            frameHeight: Number(fartConfig.frameHeight) || 128,
            logicalFrameWidth: Number(fartConfig.logicalFrameWidth) || 134,
            logicalFrameHeight: Number(fartConfig.logicalFrameHeight) || 128,
            frameCount: 1
          },
          // 2026-10-05 蝠侠·滑翔：4 帧扇翅循环，单行 4 列。
          // 滑翔姿态横向舒展（源图 1328x881 ≈ 1.5:1），故用 320 方形格而非 curl 的 160。
          glide: {
            image: imgs.glide,
            frameWidth: 320,
            frameHeight: 320,
            logicalFrameWidth: 320,
            logicalFrameHeight: 320,
            frameCount: 4,
            columns: 4,
            rows: 1
          }
        };
        skinAuxConfigs[id] = cfgs;
        // ⚠️ 只有实际声明了的图才建 asset —— bat 只声明了 glide，
        // 若无条件 makeOnDemandImageAsset(undefined) 会去加载 undefined 路径。
        var auxAssets = {};
        ['curl', 'victory', 'fart', 'glide'].forEach(function (k) {
          if (imgs[k]) auxAssets[k] = makeOnDemandImageAsset(cfgs[k].image);
        });
        skinAuxSprites[id] = auxAssets;
      });
    })();
    // 只在必要时触发解码；startImageAsset 自身幂等（已 started 直接返回），可放心每帧调用。
    function ensureSkinArt(id) {
      var asset = skinSpriteAssets[id];
      if (asset) startImageAsset(asset, false);
      var portrait = skinPortraitAssets[id];
      if (portrait) startImageAsset(portrait, false);
      var aux = skinAuxSprites[id];
      if (aux) {
        // 逐 key 判断存在性：不同皮肤声明的 aux 图不同（bat 只有 glide）
        if (aux.curl) startImageAsset(aux.curl, false);
        if (aux.victory) startImageAsset(aux.victory, false);
        if (aux.fart) startImageAsset(aux.fart, false);
        if (aux.glide) startImageAsset(aux.glide, false);
      }
    }

    // 三种眼睛状态均改为常规6×6网格图集；睁眼优先，半闭/全闭继续错峰解码。
    var curlSprite = makeImageAsset(curlConfig.image);
    var curlBlinkHalfSprite = makeDeferredImageAsset(curlConfig.blinkHalfImage || '');
    var curlBlinkClosedSprite = makeDeferredImageAsset(curlConfig.blinkClosedImage || '');
    var victorySprite = makeDeferredImageAsset(victoryConfig.image);
    var soulSprite = makeDeferredImageAsset(soulConfig.image);
    var dizzySprite = makeDeferredImageAsset(dizzyConfig.image);
    var fartSprite = makeDeferredImageAsset(fartConfig.image);
    var crowSpriteConfig = {
      image: 'res_core/sprites/crow_flight_12_352.png',
      frameWidth: 352,
      frameHeight: 352,
      frameCount: 12,
      columns: 4,
      fps: 10
    };
    var crowSprite = makeDeferredImageAsset(crowSpriteConfig.image);
    // 2026-10-09：小青吃乌鸦掉落的羽毛（两张，各 3KB，随 res_core 附加批次解码）
    var featherSpriteA = makeDeferredImageAsset('res_core/sprites/feather_dark_1.png');
    var featherSpriteB = makeDeferredImageAsset('res_core/sprites/feather_dark_2.png');
    var gameplayVisualsReady = false;
    var gameplayVisualWaiters = [];
    function checkGameplayVisualsReady() {
      if (gameplayVisualsReady) return true;
      if (!readPackageReady('res_core') || !sprite.ready || !curlSprite.ready) return false;
      gameplayVisualsReady = true;
      var waiters = gameplayVisualWaiters.slice();
      gameplayVisualWaiters.length = 0;
      for (var i = 0; i < waiters.length; i++) try { waiters[i](); } catch (e) {}
      return true;
    }
    function whenGameplayVisualsReady(callback) {
      if (checkGameplayVisualsReady()) { callback(); return true; }
      gameplayVisualWaiters.push(callback);
      ensurePackage('res_core');
      startImageAsset(sprite, true);
      startImageAsset(curlSprite, true);
      return false;
    }
    onImageAssetReady(sprite, checkGameplayVisualsReady);
    onImageAssetReady(curlSprite, checkGameplayVisualsReady);
    onPackageReady('res_core', function () {
      startImageAsset(sprite, true);
      startImageAsset(curlSprite, true);
      checkGameplayVisualsReady();
      // Preserve full blink/death/crow quality, but decode them in small staggered batches.
      var extras = [curlBlinkHalfSprite, curlBlinkClosedSprite, crowSprite, featherSpriteA, featherSpriteB, dizzySprite, soulSprite, fartSprite, victorySprite];
      var cursor = 0;
      function nextExtra() {
        if (cursor >= extras.length) return;
        startImageAsset(extras[cursor++], false);
        if (cursor < extras.length && typeof setTimeout === 'function') setTimeout(nextExtra, 90);
        else if (cursor < extras.length) nextExtra();
      }
      if (typeof setTimeout === 'function') setTimeout(nextExtra, 120);
      else nextExtra();
    });
    var warmupConfig = {
      image: 'assets/sprites/axi_warmup_40f_160.png',
      frameWidth: 160,
      frameHeight:   160,
      frameCount: 40,
      columns: 8,
      rows: 5,
      fps: 8,
      duration: 5.0,
      displaySize:  160
    };
    var warmupSprite = null;
    if (preloadedWarmupAsset) {
      warmupSprite = preloadedWarmupAsset;
      warmupSprite.src = warmupConfig.image;
      trackStartupImage(warmupSprite);
    } else if (!skipLoadingPage) {
      // 仅当核心自身需要显示加载页时才创建暖身图；正常启动由启动层完整播放后直接进入主页。
      warmupSprite = makeImageAsset(warmupConfig.image);
    }
    var foodArtAssets = {};
    var dailyRewardIcon = makeImageAsset('res_ui_extra/ui/daily_reward_potato.png');
    var homePoster = makeImageAsset('res_ui/ui/home_poster.jpg');
    // 2026-12-07 主界面封面换「广东冒险篇 home_poster_guangzhou6」；homePoster 本体保留给顶栏 classic 徽章头像用，
    // 两者分开避免换封面把圆形头像变成整张海报。
    // ⚠ 换封面必须两张一起换（同源 941×1672 的 home_poster_guangzhou6.jpg）：
    //   res_ui/ui/home_poster_guangzhou.jpg  ← 首页主界面（drawMenuScene 铺的就是它）
    //   res_boot/hz_cover.jpg（760×1352）    ← 启动层封面；只换一张会「启动图新、首页旧」
    var homePosterMenu = makeImageAsset('res_ui/ui/home_poster_guangzhou.jpg');
    var tutorialPoster = makeImageAsset('res_ui/ui/tutorial_popup.jpg');
    var tutorialComicAssets = [
      makeDeferredImageAsset('res_ui_extra/ui/comic/comic_p1.jpg'),
      makeDeferredImageAsset('res_ui_extra/ui/comic/comic_p2.jpg'),
      makeDeferredImageAsset('res_ui_extra/ui/comic/comic_p3.jpg'),
      makeDeferredImageAsset('res_ui_extra/ui/comic/comic_p4.jpg')
    ];
    var tutorialAnimationAssets = {};
    TUTORIAL_TASK_DEFINITIONS.forEach(function(task) { tutorialAnimationAssets[task.id] = makeDeferredImageAsset(task.sheet); });
    var uiButtonAssets = {
      normal: makeImageAsset('res_ui/ui/UI.png'),
      pressed: makeImageAsset('res_ui/ui/UI-press.png')
    };
    var scoreTallyUiAssets = {
      laurelLeft: makeDeferredImageAsset('res_ui_extra/ui/score_tally/laurel_left.png'),
      laurelRight: makeDeferredImageAsset('res_ui_extra/ui/score_tally/laurel_right.png'),
      icons: {
        food: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_food.png'),
        flight: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_flight.png'),
        tongue: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_tongue.png'),
        height: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_height.png'),
        difficulty: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_difficulty.png'),
        time: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_time.png'),
        crow: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_crow.png'),
        fart: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_fart.png'),
        total: makeDeferredImageAsset('res_ui_extra/ui/score_tally/icon_total.png')
      }
    };
    var fingerPullDownAsset = makeDeferredImageAsset('res_ui_extra/ui/finger_pull_down.png');
    // 新版排行榜与 GAME OVER 采用美术底图；文字、头像和分数仍由 Canvas 动态绘制。
    var overlayUiAssets = {
      leaderboard: makeDeferredImageAsset('res_ui_extra/ui/ranking_panel.png'),
      gameOver: makeDeferredImageAsset('res_ui_extra/ui/gameover_panel.png'),
      deathTwoLives: makeDeferredImageAsset('res_ui_extra/ui/death_2_lives.png'),
      deathOneLife: makeDeferredImageAsset('res_ui_extra/ui/death_1_life.png')
    };

    var portalSpriteConfig = {
      image: String((unlockConfig && unlockConfig.portalSprite) || 'res_core/sprites/portal_distance_8_320x512.png'),
      frameWidth: Math.max(1, Math.round(Number(unlockConfig && unlockConfig.portalFrameWidth) || 256)),
      frameHeight: Math.max(1, Math.round(Number(unlockConfig && unlockConfig.portalFrameHeight) || 409)),
      frameCount: Math.max(1, Math.round(Number(unlockConfig && unlockConfig.portalFrameCount) || 8))
    };
    var portalSprite = makeDeferredImageAsset(portalSpriteConfig.image);

    var portraitPath = characterUiConfig && characterUiConfig.portrait && characterUiConfig.portrait.image;
    var characterPortrait = portraitPath === homePoster.src ? homePoster : makeImageAsset(portraitPath || 'res_ui/ui/home_poster.jpg');
    var stageBackgroundAssets = {
      forest: makeOnDemandImageAsset('res_scene/backgrounds/bg_forest.jpg'),
      rural: makeOnDemandImageAsset('res_scene/backgrounds/bg_rural.jpg'),
      shanghai: makeOnDemandImageAsset('res_scene/backgrounds/bg_city.jpg'),
      // 2026-10-01：插入杭州关（L4），其后关卡整体顺延一位，台北变 L11。
      hangzhou: makeOnDemandImageAsset('res_scene/backgrounds/bg_hangzhou.jpg'),
      // 2026-12-07 广州关插在杭州后、香港前，其后关卡背景整体顺延一位。
      guangzhou: makeOnDemandImageAsset('res_scene/backgrounds/bg_guangzhou.jpg'),
      hongkong: makeOnDemandImageAsset('res_scene/backgrounds/bg_hongkong.jpg'),
      dubai: makeOnDemandImageAsset('res_scene/backgrounds/bg_dubai.jpg'),
      tokyo: makeOnDemandImageAsset('res_scene/backgrounds/bg_tokyo.jpg'),
      paris: makeOnDemandImageAsset('res_scene/backgrounds/bg_paris.jpg'),
      newyork: makeOnDemandImageAsset('res_scene/backgrounds/bg_newyork.jpg'),
      mexicocity: makeOnDemandImageAsset('res_scene/backgrounds/bg_mexicocity.jpg'),
      taipei_night: makeOnDemandImageAsset('res_scene/backgrounds/bg_taipei_night.jpg')
    };
    function ensureStageBackgroundAsset(levelData) {
      // [v311] 按 cityId 取（稳定）；name 只作老数据兜底。
      //   活口：新关卡只要在 level_pack 填了 backgroundImage，即使没登记到表里也能正常显示。
      var key = String((levelData && (levelData.cityId || levelData.name)) || '');
      var asset = stageBackgroundAssets[key];
      if (!asset && levelData && levelData.backgroundImage) {
        asset = makeOnDemandImageAsset(String(levelData.backgroundImage));
        if (key) stageBackgroundAssets[key] = asset;
      }
      if (asset) startImageAsset(asset, false);
      // [v297 云测优化] 进新关时释放其余关背景：每张解码后 4~8MB，AI 全关探索/玩家多关连玩
      //   若不释放会逐关累积（12 张 ≈ 50MB+）；换回该关时 startImageAsset 按需重载。
      Object.keys(stageBackgroundAssets).forEach(function (_sk) {
        if (_sk !== key) { try { if (releaseImageAsset(stageBackgroundAssets[_sk])) triggerGCSoon(); } catch (eRlBg) {} }
      });
      return asset || null;
    }
    Object.keys(FOOD_LIBRARY).forEach(function (key) { foodArtAssets[key] = makeOnDemandImageAsset(FOOD_LIBRARY[key].image || ''); });
    function ensureFoodAssetsForLevel(levelData) {
      var seen = Object.create(null);
      var foods = levelData && Array.isArray(levelData.foods) ? levelData.foods : [];
      for (var i = 0; i < foods.length; i++) {
        var kind = String(foods[i] && foods[i].kind || '');
        if (!kind || seen[kind]) continue;
        seen[kind] = true;
        if (foodArtAssets[kind]) startImageAsset(foodArtAssets[kind], false);
      }
      // Reward/share UI can reference the golden sweet potato even if the current level has none.
      if (foodArtAssets.golden_sweet_potato) startImageAsset(foodArtAssets.golden_sweet_potato, false);
    }

    var audioState = {
      webCtx: null,
      master: null,
      buffers: {},
      inner: {},
      innerReady: {},
      innerPending: {},
      innerFailed: {},
      innerLastUsed: {},
      unlocked: false,
      externalAudioBusy: false, // 外部（其它 App / 通话 / 视频）正在占用音频：游戏 BGM 与音效全部静音
      externalAudioBusySince: 0, // 进入静音的时间戳，供自愈看门狗使用
      lastWoohoo: -10,
      lastCollision: -10,
      lastTongue: -10,
      lastFood: -10,
      spinLoopSource: null,
      spinLoopInner: null,
      portalTransitSound: null,
      warned: {},
      preloadTotal: 0,
      preloadSettled: 0,
      preloadDone: {}
    };
    var hapticState = { lastMs: -10000, warned: false };

    function warnAudioOnce(key, message) {
      if (audioState.warned[key]) return;
      audioState.warned[key] = true;
    }

    function initAudio() {
      try {
        if (!isDevtools && typeof wx !== 'undefined' && wx.setInnerAudioOption) {
          wx.setInnerAudioOption({
            // 遵循系统静音开关（仅 iOS 生效）：玩家打开静音键时游戏完全不出声，可安心听歌
            obeyMuteSwitch: true,
            // 不主动终止其它 App / 微信内的音乐
            mixWithOther: true,
            fail: function (err) { warnAudioOnce('innerOption', '[audio] setInnerAudioOption failed: ' + ((err && err.errMsg) || 'unknown')); }
          });
        }
      } catch (e) {}

      try {
        if (typeof wx !== 'undefined' && wx.createWebAudioContext) audioState.webCtx = wx.createWebAudioContext();
        else if (typeof AudioContext !== 'undefined') audioState.webCtx = new AudioContext();
        else if (typeof webkitAudioContext !== 'undefined') audioState.webCtx = new webkitAudioContext();
      } catch (e) {
        warnAudioOnce('webInit', '[audio] WebAudio init failed; InnerAudio fallback will be used.');
      }
      if (audioState.webCtx) {
        try {
          audioState.master = audioState.webCtx.createGain();
          audioState.master.gain.value = 0.52 * sfxVolumeNow();
          audioState.master.connect(audioState.webCtx.destination);
        } catch (e) {
          audioState.master = null;
        }
      }
    }

    function releaseOldInnerAudio(exceptName) {
      var names = Object.keys(audioState.inner).filter(function (key) { return key !== 'spin_loop' && key !== exceptName; });
      if (names.length < 7) return;
      names.sort(function (a, b) { return (audioState.innerLastUsed[a] || 0) - (audioState.innerLastUsed[b] || 0); });
      var oldName = names[0], old = audioState.inner[oldName];
      if (!old) return;
      try { old.stop(); } catch (e) {}
      try { if (old.destroy) old.destroy(); } catch (e) {}
      delete audioState.inner[oldName];
      delete audioState.innerReady[oldName];
      delete audioState.innerPending[oldName];
      delete audioState.innerFailed[oldName];
      delete audioState.innerLastUsed[oldName];
    }

    // [v240] 「画面正在动」的现场：绝不在这里新建 InnerAudioContext。
    //   现场：解锁门出彩带时 [jank] 帧间隔 4689ms scene=unlock_gate，同屏 upd=0ms draw=1ms，
    //   红字栈是 t.deepSerialize → Array.map → JSON.stringify 递归爆栈。含义：开发者工具的
    //   注入层会对**新建出来的音频对象**做深度序列化（音频对象自带自引用），递归到爆栈，
    //   主线程随即停住几秒。庆祝音效每次都要新建（voice_woohoo / finish_confetti / voice_clear），
    //   于是「一出彩带就卡」。改为：这些场景里已有实例才播，没有就退回 WebAudio 合成音。
    function isCelebrationTransitionScene() {
      return scene === 'score_tally' || scene === 'finish_slowmo' ||
             scene === 'unlock_gate' || scene === 'next_level';
    }

    // [v240] 庆祝音效预热：在静止画面（首页/开局）把 InnerAudioContext 建好，
    //   这样庆祝与转场现场只做「播放」，不再新建对象 —— 新建正是注入层爆栈与卡顿的来源。
    //   开发者工具内跳过：那里一律走 WebAudio 解码缓存，不需要也不允许建音频对象。
    var celebrationAudioWarmed = false;
    function warmCelebrationAudio() {
      if (celebrationAudioWarmed) return;
      celebrationAudioWarmed = true;
      if (isDevtools) return;
      if (typeof wx === 'undefined' || !wx.createInnerAudioContext) return;
      var names = ['finish_confetti', 'finish_applause', 'voice_wuhoo', 'voice_clear'];
      var idx = 0;
      function step() {
        if (idx >= names.length) return;
        if (isCelebrationTransitionScene()) { try { setTimeout(step, 300); } catch (eWait) {} return; }
        var nm = names[idx++];
        try { getInnerAudio(nm, false); } catch (eWarm) {}
        try { setTimeout(step, 160); } catch (eNext) {}
      }
      try { setTimeout(step, 400); } catch (eStart) {}
    }

    function getInnerAudio(name, loop) {
      if (typeof wx === 'undefined' || !wx.createInnerAudioContext) return null;
      if (!audioManifest || !audioManifest.sfx || !audioManifest.sfx[name]) return null;
      if (audioState.inner[name]) { audioState.innerLastUsed[name] = nowMs(); return audioState.inner[name]; }
      if (isCelebrationTransitionScene()) return null;   // [v240] 庆祝/转场现场不新建音频对象
      releaseOldInnerAudio(name);
      try {
        var inner = wx.createInnerAudioContext();
        inner.autoplay = false;
        inner.loop = !!loop;
        inner.obeyMuteSwitch = true; // 遵循系统静音开关：静音键打开时不出声
        inner.volume = 0.01;
        if (inner.onCanplay) inner.onCanplay(function () {
          audioState.innerReady[name] = true;
          audioState.innerFailed[name] = false;
          if (audioState.innerPending[name]) {
            audioState.innerPending[name] = false;
            try { inner.play(); } catch (e) {}
          }
        });
        if (inner.onError) inner.onError(function (err) {
          audioState.innerFailed[name] = true;
          audioState.innerPending[name] = false;
          warnAudioOnce('inner:' + name, '[audio] failed to load ' + name + ': ' + ((err && err.errMsg) || 'unknown'));
        });
        inner.src = audioManifest.sfx[name];
        audioState.inner[name] = inner;
        audioState.innerLastUsed[name] = nowMs();
        return inner;
      } catch (e) {
        audioState.innerFailed[name] = true;
        warnAudioOnce('innerCreate:' + name, '[audio] unable to create InnerAudioContext for ' + name);
        return null;
      }
    }

    var audioPreloadStarted = false;
    function loadAllAudioFiles() {
      if (audioPreloadStarted) return;
      if (!readPackageReady('res_core')) { onPackageReady('res_core', function () { if (typeof setTimeout === 'function') setTimeout(loadAllAudioFiles, 900); else loadAllAudioFiles(); }); return; }
      if (!audioState.webCtx || typeof wx === 'undefined' || !wx.getFileSystemManager) return;
      audioPreloadStarted = true;
      var fs;
      try { fs = wx.getFileSystemManager(); } catch (e) { return; }
      var names = Object.keys(audioManifest.sfx || {});
      audioState.preloadTotal = names.length;
      audioState.preloadSettled = 0;
      audioState.preloadDone = {};
      var cursor = 0;
      function settleAudioPreload(name) {
        if (audioState.preloadDone[name]) return;
        audioState.preloadDone[name] = true;
        audioState.preloadSettled += 1;
      }
      function loadNext() {
        if (cursor >= names.length) return;
        var name = names[cursor++];
        function continueLater() {
          if (cursor < names.length && typeof setTimeout === 'function') setTimeout(loadNext, 45);
          else if (cursor < names.length) loadNext();
        }
        try {
          fs.readFile({
            filePath: audioManifest.sfx[name],
            success: function (res) {
              settleAudioPreload(name);
              try {
                audioState.webCtx.decodeAudioData(res.data, function (buf) {
                  audioState.buffers[name] = buf;
                }, function () {
                  warnAudioOnce('decode:' + name, '[audio] WebAudio decode failed for ' + name + '; InnerAudio will be used.');
                });
              } catch (e) {}
              continueLater();
            },
            fail: function () { settleAudioPreload(name); continueLater(); }
          });
        } catch (e) { settleAudioPreload(name); continueLater(); }
      }
      if (typeof setTimeout === 'function') setTimeout(loadNext, 180);
      else loadNext();
    }

    function unlockWebAudioFromGesture() {
      var a = audioState.webCtx;
      if (!a) return;
      try {
        // 外部正在播放声音时保持挂起，不在玩家触摸时偷偷恢复音频上下文
        if (a.state === 'suspended' && a.resume && isGameAudioAllowed()) {
          var result = a.resume();
          if (result && result.catch) result.catch(function () {});
        }
        if (!audioState.unlocked && a.createBuffer && a.createBufferSource) {
          var buf = a.createBuffer(1, 1, a.sampleRate || 22050);
          var src = a.createBufferSource();
          src.buffer = buf;
          if (audioState.master) src.connect(audioState.master);
          else src.connect(a.destination);
          src.start(0);
        }
      } catch (e) {}
    }

    function ensureAudio() {
      unlockWebAudioFromGesture();
      audioState.unlocked = true;
      return audioState.webCtx;
    }

    function playInnerAudio(name, volume, rate) {
      if (!isGameAudioAllowed()) return false; // 外部正在播放声音：一律不发声
      if (typeof wx === 'undefined' || !wx.createInnerAudioContext || audioState.innerFailed[name]) return false;
      var inner = getInnerAudio(name, name === 'spin_loop');
      if (!inner) return false;
      audioState.innerLastUsed[name] = nowMs();
      try {
        inner.volume = clamp((volume === undefined ? 1 : volume) * sfxVolumeNow(), 0, 1);
        if ('playbackRate' in inner) inner.playbackRate = clamp(rate || 1, 0.5, 2);
        if (name !== 'spin_loop') {
          try { inner.stop(); } catch (e) {}
        }
        if (audioState.innerReady[name]) inner.play();
        else {
          audioState.innerPending[name] = true;
          try { inner.play(); } catch (e) {}
        }
        return true;
      } catch (e) {
        return false;
      }
    }

    function playBuffer(name, volume, rate) {
      if (!isGameAudioAllowed()) return false; // 外部正在播放声音：一律不发声
      volume = volume === undefined ? 1 : volume;
      rate = rate || 1;
      ensureAudio();
      // [v240] 优先走「已解码好的 WebAudio 缓存」：这条路径不新建任何 wx 对象，
      //   因此不会被开发者工具注入层做深度序列化，也不会有 InnerAudioContext 的创建开销。
      //   buffers 缺失（个别机型解码失败）时仍按老顺序回落到 InnerAudio → 合成音。
      if (audioState.webCtx && audioState.master && audioState.buffers[name]) {
        try {
          var srcBuf = audioState.webCtx.createBufferSource();
          srcBuf.buffer = audioState.buffers[name];
          srcBuf.playbackRate.value = rate;
          var gainBuf = audioState.webCtx.createGain();
          gainBuf.gain.value = clamp(volume, 0, 1);
          srcBuf.connect(gainBuf).connect(audioState.master);
          srcBuf.start();
          return true;
        } catch (eBuf) {}
      }
      if (playInnerAudio(name, volume, rate)) return true;
      if (!audioState.webCtx || !audioState.master || !audioState.buffers[name]) return false;
      try {
        var src = audioState.webCtx.createBufferSource();
        src.buffer = audioState.buffers[name];
        src.playbackRate.value = rate;
        var gain = audioState.webCtx.createGain();
        gain.gain.value = clamp(volume, 0, 1);
        src.connect(gain).connect(audioState.master);
        src.start();
        return true;
      } catch(e) { return false; }
    }

    function startSpinLoop(volume, rate) {
      if (!isGameAudioAllowed()) return; // 外部正在播放声音：一律不发声
      if (audioState.spinLoopSource || audioState.spinLoopInner) return;
      ensureAudio();
      if (typeof wx !== 'undefined' && wx.createInnerAudioContext) {
        var inner = getInnerAudio('spin_loop', true);
        if (inner && !audioState.innerFailed.spin_loop) {
          try {
            inner.loop = true;
            inner.volume = clamp(volume * sfxVolumeNow(), 0, 1);
            if ('playbackRate' in inner) inner.playbackRate = clamp(rate || 1, 0.5, 2);
            inner.play();
            audioState.spinLoopInner = inner;
            return;
          } catch (e) {}
        }
      }
      if (!audioState.webCtx || !audioState.master || !audioState.buffers['spin_loop']) return;
      try {
        var src = audioState.webCtx.createBufferSource();
        src.buffer = audioState.buffers['spin_loop'];
        src.loop = true;
        src.playbackRate.value = rate;
        var gain = audioState.webCtx.createGain();
        gain.gain.value = clamp(volume, 0, 1);
        src.connect(gain).connect(audioState.master);
        src.start();
        audioState.spinLoopSource = { src: src, gain: gain };
      } catch(e) {}
    }

    function stopSpinLoop() {
      if (audioState.spinLoopInner) {
        try { audioState.spinLoopInner.stop(); } catch (e) {}
        audioState.spinLoopInner = null;
      }
      if (audioState.spinLoopSource) {
        try { audioState.spinLoopSource.src.stop(); } catch(e) {}
        audioState.spinLoopSource = null;
      }
    }

    function updateSpinLoop() {
      if (!isGameAudioAllowed()) { stopSpinLoop(); return; }
      var active = scene === 'playing' && player && player.attachIndex === null;
      var speed = active ? Math.hypot(player.vx, player.vy) : 0;
      var amount = clamp((speed - 90) / 620, 0, 1);
      if (amount > 0.02) {
        var vol = 0.12 + amount * 0.2, rate = 0.88 + amount * 0.44;
        if (!audioState.spinLoopSource && !audioState.spinLoopInner) startSpinLoop(vol, rate);
        else if (audioState.spinLoopInner) {
          try {
            audioState.spinLoopInner.volume = clamp(vol * sfxVolumeNow(), 0, 1);
            if ('playbackRate' in audioState.spinLoopInner) audioState.spinLoopInner.playbackRate = clamp(rate, 0.5, 2);
          } catch (e) {}
        } else {
          audioState.spinLoopSource.gain.gain.value = clamp(vol, 0, 1);
          audioState.spinLoopSource.src.playbackRate.value = rate;
        }
      } else stopSpinLoop();
    }

    function playTone(type, fA, fB, dur, gain, delay) {
      if (!isGameAudioAllowed()) return; // 外部正在播放声音：一律不发声
      gain = gain || 0.08; delay = delay || 0;
      var a = ensureAudio(); if (!a || !audioState.master) return;
      try {
        var t0 = a.currentTime + delay, osc = a.createOscillator(), g = a.createGain();
        osc.type = type; osc.frequency.setValueAtTime(fA, t0);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, fB), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g).connect(audioState.master); osc.start(t0); osc.stop(t0 + dur + 0.02);
      } catch (e) {}
    }

    var bgmState = { inner: null, currentPath: '', enabled: true, volume: 0.6 };
    // 进入"外部有声"静音前保存的音频现场，外部声音结束后据此原样恢复
    var externalAudioSnapshot = null;

    var SETTINGS_KEY = 'super_tongue_axi_v60_settings';
    var AUDIO_LEVEL_MODEL_VERSION = 2;

    function musicGainFromLevel(level) {
      level = clamp(Number(level) || 0, 0, 1);
      return level <= 0.5 ? level * 0.5 : 0.25 + (level - 0.5) * 1.5;
    }
    function sfxGainFromLevel(level) {
      level = clamp(Number(level) || 0, 0, 1);
      return level <= 0.5 ? level * 1.2 : 0.6 + (level - 0.5) * 0.8;
    }
    function musicLevelFromGain(gain) {
      gain = clamp(Number(gain) || 0, 0, 1);
      return gain <= 0.25 ? gain / 0.5 : 0.5 + (gain - 0.25) / 1.5;
    }
    function sfxLevelFromGain(gain) {
      gain = clamp(Number(gain) || 0, 0, 1);
      return gain <= 0.6 ? gain / 1.2 : 0.5 + (gain - 0.6) / 0.8;
    }

    function loadSettings() {
      var def = {
        volumeModelVersion: AUDIO_LEVEL_MODEL_VERSION,
        musicLevel: 0.5,
        musicOn: true,
        musicTrackIndex: -1,
        sfxLevel: 0.5,
        sfxOn: true,
        // 外部有声（听歌/看视频/语音通话/其它 App 占用音频）时自动静音，默认开启
        autoMuteExternalAudio: true
      };
      try {
        var s = wx.getStorageSync(SETTINGS_KEY);
        if (s && typeof s === 'object') {
          if (Number(s.volumeModelVersion) === AUDIO_LEVEL_MODEL_VERSION) {
            if (typeof s.musicLevel === 'number') def.musicLevel = clamp(s.musicLevel, 0, 1);
            if (typeof s.sfxLevel === 'number') def.sfxLevel = clamp(s.sfxLevel, 0, 1);
          } else {
            if (typeof s.musicVolume === 'number') def.musicLevel = clamp(musicLevelFromGain(s.musicVolume), 0, 1);
            if (typeof s.sfxVolume === 'number') def.sfxLevel = clamp(sfxLevelFromGain(s.sfxVolume), 0, 1);
          }
          if (typeof s.musicOn === 'boolean') def.musicOn = s.musicOn;
          if (typeof s.musicTrackIndex === 'number') def.musicTrackIndex = Math.round(s.musicTrackIndex);
          if (typeof s.sfxOn === 'boolean') def.sfxOn = s.sfxOn;
          if (typeof s.autoMuteExternalAudio === 'boolean') def.autoMuteExternalAudio = s.autoMuteExternalAudio;
        } else {
          var oldBgm = wx.getStorageSync('super_tongue_axi_v60_bgm_enabled');
          if (typeof oldBgm === 'boolean') def.musicOn = oldBgm;
        }
      } catch (e) {}
      return def;
    }
    var settings = loadSettings();
    function saveSettings() {
      settings.volumeModelVersion = AUDIO_LEVEL_MODEL_VERSION;
      settings.musicVolume = musicGainFromLevel(settings.musicLevel);
      settings.sfxVolume = sfxGainFromLevel(settings.sfxLevel);
      try { wx.setStorageSync(SETTINGS_KEY, settings); } catch (e) {}
    }

    bgmState.enabled = settings.musicOn;
    bgmState.volume = musicGainFromLevel(settings.musicLevel);
    var sfxState = { volume: sfxGainFromLevel(settings.sfxLevel), enabled: settings.sfxOn };
    saveSettings();

    function bgmTitleFromPath(path) {
      var text = String(path || '').split('/').pop() || '背景音乐';
      return text.replace(/\.[^.]+$/, '').replace(/^\d+[._-]*/, '').replace(/[_-]+/g, ' ').trim() || '背景音乐';
    }
    function buildBgmTracks() {
      var result = [], seen = {};
      function add(item, fallbackName) {
        var path = typeof item === 'string' ? item : (item && (item.path || item.src));
        path = String(path || '');
        if (!path || seen[path]) return;
        seen[path] = true;
        result.push({
          id: String((item && item.id) || ('track_' + result.length)),
          name: String((item && (item.name || item.title)) || fallbackName || bgmTitleFromPath(path)),
          path: path
        });
      }
      function addStageSpec(item) {
        if (!item) return;
        if (typeof item === 'object') {
          if (item.path || item.src) add(item);
          return;
        }
        var ref = String(item || '');
        if (!ref || ref === 'auto' || ref === 'day' || ref === 'night') return;
        if (ref.indexOf('/') >= 0 || /\.(mp3|m4a|aac|wav|ogg)(\?.*)?$/i.test(ref) || /^https?:\/\//i.test(ref)) add(ref);
      }
      var configured = bgmManifest && Array.isArray(bgmManifest.tracks) ? bgmManifest.tracks : [];
      configured.forEach(function(item) { add(item); });
      if (bgmManifest) {
        add(bgmManifest.day, 'Fruit Loop Dash');
        add(bgmManifest.night, 'Pixel Carnival Stroll');
        var stageMap = bgmManifest.stageTracks || bgmManifest.levelTracks || {};
        Object.keys(stageMap).forEach(function(key) { addStageSpec(stageMap[key]); });
      }
      return result;
    }
    var bgmTracks = buildBgmTracks();

    function sfxVolumeNow() { return sfxState.enabled ? (sfxState.volume * (audioManifest.masterVolume || 1)) : 0; }

    // ===== 外部音频占用时全局静音 =====
    // 需求：用户在听歌 / 看视频 / 语音通话 / 其它 App 占用音频时，游戏不发出任何音乐与音效，
    // 让玩家可以在完全静音的状态下正常游玩。
    // 微信没有"查询其它 App 是否正在播放"的接口，因此以官方音频中断事件为准（来电、语音/视频通话、
    // 闹钟、其它 App 抢占音频都会触发 onAudioInterruptionBegin），并配合 obeyMuteSwitch=true
    // 尊重 iOS 静音键，以及游戏内已有的音乐 / 音效开关。
    function isGameAudioAllowed() { return !audioState.externalAudioBusy; }
    // 进入"外部有声"前先给当前音频现场拍一张快照，外部声音结束时按这张快照原样恢复，
    // 保证恢复的就是玩家自己设定的状态（音乐开/关、音效开/关、音量、当前曲目、是否在旋转/传送）。
    function captureAudioSnapshot() {
      return {
        musicOn: !!settings.musicOn,
        sfxOn: !!settings.sfxOn,
        bgmEnabled: !!bgmState.enabled,
        bgmPath: bgmState.currentPath || '',
        bgmPlaying: !!bgmState.inner,
        musicVolume: bgmState.volume,
        sfxVolume: sfxState.volume,
        spinActive: !!(audioState.spinLoopSource || audioState.spinLoopInner),
        portalActive: !!portalState.entryActive,
        scene: scene
      };
    }
    function setExternalAudioBusy(busy) {
      busy = !!busy;
      if (audioState.externalAudioBusy === busy) return;
      audioState.externalAudioBusy = busy;
      if (busy) {
        externalAudioSnapshot = captureAudioSnapshot();
        audioState.externalAudioBusySince = nowMs();
        // 静音：停掉循环音与 BGM，WebAudio 主增益归零并挂起，杜绝任何残留声音
        stopSpinLoop();
        stopPortalTransitSound();
        if (bgmState.inner) { try { bgmState.inner.pause(); } catch (e) {} }
        if (audioState.master && audioState.master.gain) { try { audioState.master.gain.value = 0; } catch (e) {} }
        if (audioState.webCtx && audioState.webCtx.suspend) { try { audioState.webCtx.suspend(); } catch (e) {} }
        return;
      }
      // ===== 外部声音结束：完整还原静音前的设置 =====
      var snap = externalAudioSnapshot;
      externalAudioSnapshot = null;
      audioState.externalAudioBusySince = 0;
      if (audioState.webCtx && audioState.webCtx.resume) { try { audioState.webCtx.resume(); } catch (e) {} }
      // 说明：静音期间只做"暂停 + 增益归零"，从不改写玩家的音乐/音效开关与音量，
      // 所以恢复时按玩家**当前**的设置重新出声即可：关着的绝不会自己打开，
      // 静音期间玩家自己改过的开关与音量同样会被尊重。
      // 1) 音效：按玩家当前的音效开关与音量恢复总增益
      refreshSfxOutput();
      // 2) 音乐：静音前确实在放（或已登记曲目）且玩家当前仍开着音乐 → 从暂停处续播
      var hadBgm = !snap || !!(snap.bgmPlaying || snap.bgmPath);
      var wantPath = (snap && snap.bgmPath) || bgmState.currentPath || '';
      if (hadBgm && settings.musicOn && bgmState.enabled && wantPath) {
        if (bgmState.inner && bgmState.currentPath === wantPath) {
          try { bgmState.inner.play(); } catch (e) { bgmState.currentPath = ''; playBgmPath(wantPath); }
        } else {
          bgmState.currentPath = '';
          playBgmPath(wantPath);
        }
        if (bgmState.inner) {
          try { bgmState.inner.volume = clamp(bgmState.volume * (audioManifest.masterVolume || 1), 0, 1); } catch (e) {}
        }
      } else if (bgmState.inner) {
        // 玩家本来就没开音乐：确保不会偷偷出声
        try { bgmState.inner.pause(); } catch (e) {}
      }
      // 3) 循环音（舌头旋转 / 传送门穿越）：原本在响的就接回来
      if (snap && snap.spinActive) updateSpinLoop();
      else if (scene === 'playing' && player && !portalState.entryActive) updateSpinLoop();
      if (snap && snap.portalActive && portalState.entryActive) { try { startPortalTransitSound(); } catch (e) {} }
    }
    function setAutoMuteExternalAudio(on) {
      settings.autoMuteExternalAudio = !!on;
      // 关掉这个开关时立刻解除静音，避免卡在"外部有声"状态再也出不了声
      if (!settings.autoMuteExternalAudio) setExternalAudioBusy(false);
      saveSettings();
    }
    // 自愈看门狗：少数机型只触发 onAudioInterruptionBegin、不触发 onAudioInterruptionEnd，
    // 会让游戏一直静音。判定条件：静音已持续 45 秒以上 + 玩家此刻仍在操作游戏
    // （说明不在通话中）→ 认定外部声音已结束，立即恢复原本设置。
    function updateExternalAudioWatchdog() {
      if (!audioState.externalAudioBusy) return;
      var since = audioState.externalAudioBusySince || 0;
      if (!since) { audioState.externalAudioBusySince = nowMs(); return; }
      if (nowMs() - since < 45000) return;
      if (!lastInputAt || (nowMs() - lastInputAt) > 3000) return;
      setExternalAudioBusy(false);
    }
    function refreshSfxOutput() {
      if (audioState.master && audioState.master.gain) {
        // 外部正在播放声音时总增益一律为 0，避免玩家在静音期间改音量导致声音漏出来
        try { audioState.master.gain.value = isGameAudioAllowed() ? (0.52 * sfxVolumeNow()) : 0; } catch (e) {}
      }
      if (!isGameAudioAllowed()) {
        stopSpinLoop();
        stopPortalTransitSound();
        return;
      }
      if (!sfxState.enabled) {
        stopSpinLoop();
        stopPortalTransitSound();
      } else if (scene === 'playing' && player && !portalState.entryActive) {
        updateSpinLoop();
      }
    }
    function findBgmTrackByRef(ref) {
      ref = String(ref || '');
      if (!ref) return null;
      for (var i = 0; i < bgmTracks.length; i++) {
        var track = bgmTracks[i];
        if (track.id === ref || track.path === ref || track.name === ref) return track;
      }
      return null;
    }
    function pathFromBgmSpec(spec) {
      if (!spec) return null;
      if (typeof spec === 'object') {
        if (String(spec.mode || '').toLowerCase() === 'auto') return null;
        if (spec.path || spec.src) return String(spec.path || spec.src);
        spec = spec.track || spec.id || spec.mode || '';
      }
      var ref = String(spec || '').trim();
      if (!ref || ref === 'auto') return null;
      if (ref === 'day') return bgmManifest && (bgmManifest.day || bgmManifest.night || null);
      if (ref === 'night') return bgmManifest && (bgmManifest.night || bgmManifest.day || null);
      var track = findBgmTrackByRef(ref);
      return track ? track.path : ref;
    }
    function resolveConfiguredStageBgm(levelObj, index) {
      if (!bgmManifest) return null;
      levelObj = levelObj || {};
      var direct = pathFromBgmSpec(levelObj.bgm || levelObj.bgmTrack || levelObj.music);
      if (direct) return direct;
      var stageMap = bgmManifest.stageTracks || bgmManifest.levelTracks || {};
      var keys = [];
      if (levelObj.cityId) keys.push(String(levelObj.cityId));   // [v311] 优先稳定标识
      if (levelObj.name) keys.push(String(levelObj.name));
      if (isFinite(Number(index))) keys.push(String(Math.round(Number(index))));
      var formalMatch = /^L(\d+)$/.exec(String(levelObj.name || ''));
      if (formalMatch) keys.push('L' + formalMatch[1], String(formalMatch[1]));
      for (var i = 0; i < keys.length; i++) {
        if (Object.prototype.hasOwnProperty.call(stageMap, keys[i])) {
          var configuredPath = pathFromBgmSpec(stageMap[keys[i]]);
          if (configuredPath) return configuredPath;
        }
      }
      return null;
    }
    function resolveBgmPath(theme, levelObj, index) {
      if (!bgmManifest) return null;
      var stagePath = resolveConfiguredStageBgm(levelObj || runtimeLevel, index === undefined ? stageIndex : index);
      if (stagePath) return stagePath;
      var nightThemes = bgmManifest.nightThemes || [];
      var isNight = nightThemes.indexOf(theme) !== -1;
      return isNight ? (bgmManifest.night || bgmManifest.day || null) : (bgmManifest.day || bgmManifest.night || null);
    }
    function isNightStage(levelObj, index) {
      if (!bgmManifest) return false;
      var lv = levelObj || runtimeLevel || {};
      var theme = lv.theme || '';
      if ((bgmManifest.nightThemes || []).indexOf(theme) !== -1) return true;
      var stagePath = resolveConfiguredStageBgm(lv, index === undefined ? stageIndex : index);
      return !!stagePath && stagePath === bgmManifest.night;
    }
    // 夜晚背景强制自动播放「歌曲2」(night 曲目)，不被手动选曲覆盖
    function resolveBgmTrackForStage(levelObj, index) {
      levelObj = levelObj || runtimeLevel || {};
      var idx = (index === undefined ? stageIndex : index);
      if (isNightStage(levelObj, idx)) {
        var nightPath = bgmManifest.night;
        if (nightPath) {
          var t = findBgmTrackByRef(nightPath);
          if (t) {
            var ti = -1;
            for (var k = 0; k < bgmTracks.length; k++) { if (bgmTracks[k].path === nightPath) { ti = k; break; } }
            return { track: t, index: ti, autoMatched: true };
          }
          return { track: { id: 'auto_night', name: bgmTitleFromPath(nightPath), path: nightPath }, index: -1, autoMatched: true };
        }
      }
      var track = getActiveBgmTrack(levelObj.theme, levelObj, idx);
      var tIndex = getActiveBgmTrackIndex(levelObj.theme, levelObj, idx);
      return { track: track, index: tIndex, autoMatched: !(isFinite(Number(settings.musicTrackIndex)) && Number(settings.musicTrackIndex) >= 0) };
    }
    function getActiveBgmTrackIndex(theme, levelObj, index) {
      if (!bgmTracks.length) return -1;
      var saved = Math.round(Number(settings.musicTrackIndex));
      if (isFinite(saved) && saved >= 0) return ((saved % bgmTracks.length) + bgmTracks.length) % bgmTracks.length;
      var autoPath = resolveBgmPath(theme, levelObj || runtimeLevel, index === undefined ? stageIndex : index);
      for (var i = 0; i < bgmTracks.length; i++) if (bgmTracks[i].path === autoPath) return i;
      return 0;
    }
    function getActiveBgmTrack(theme, levelObj, index) {
      var saved = Math.round(Number(settings.musicTrackIndex));
      if (!isFinite(saved) || saved < 0) {
        var autoPath = resolveBgmPath(theme, levelObj || runtimeLevel, index === undefined ? stageIndex : index);
        var autoTrack = findBgmTrackByRef(autoPath);
        if (autoTrack) return autoTrack;
        return autoPath ? { id: 'auto_stage', name: bgmTitleFromPath(autoPath), path: autoPath } : null;
      }
      var activeIndex = getActiveBgmTrackIndex(theme, levelObj, index);
      return activeIndex >= 0 ? bgmTracks[activeIndex] : null;
    }
    function setMusicOn(on) {
      settings.musicOn = !!on;
      bgmState.enabled = settings.musicOn;
      if (settings.musicOn) {
        var r = resolveBgmTrackForStage(runtimeLevel, stageIndex);
        playBgmPath((r.track && r.track.path) || bgmState.currentPath || resolveBgmPath(runtimeLevel && runtimeLevel.theme, runtimeLevel, stageIndex));
      } else stopBgm(true);
    }
    function setSfxOn(on) { settings.sfxOn = !!on; sfxState.enabled = settings.sfxOn; refreshSfxOutput(); }
    function setMusicVolume(v) {
      settings.musicLevel = clamp(v, 0, 1);
      bgmState.volume = musicGainFromLevel(settings.musicLevel);
      if (bgmState.inner) { try { bgmState.inner.volume = clamp(bgmState.volume * (audioManifest.masterVolume || 1), 0, 1); } catch (e) {} }
    }
    function setSfxVolume(v) {
      settings.sfxLevel = clamp(v, 0, 1);
      sfxState.volume = sfxGainFromLevel(settings.sfxLevel);
      refreshSfxOutput();
    }

    function changeBgmTrack(delta) {
      if (!bgmTracks.length) return null;
      var index = getActiveBgmTrackIndex(runtimeLevel && runtimeLevel.theme, runtimeLevel, stageIndex);
      index = ((index + (delta < 0 ? -1 : 1)) % bgmTracks.length + bgmTracks.length) % bgmTracks.length;
      settings.musicTrackIndex = index;
      playBgmPath(bgmTracks[index].path);
      return bgmTracks[index];
    }
    function getAudioSettingsView() {
      var r = resolveBgmTrackForStage(runtimeLevel, stageIndex);
      return {
        musicVolume: settings.musicLevel,
        musicOn: settings.musicOn,
        sfxVolume: settings.sfxLevel,
        sfxOn: settings.sfxOn,
        autoMuteExternalAudio: settings.autoMuteExternalAudio,
        externalAudioBusy: !!audioState.externalAudioBusy,
        trackIndex: r.index,
        trackCount: bgmTracks.length,
        trackName: r.track ? r.track.name : '未配置背景音乐',
        autoMatched: r.autoMatched
      };
    }

    function stopBgm(keepPath) {
      var rememberedPath = bgmState.currentPath;
      if (bgmState.inner) {
        try { bgmState.inner.stop(); } catch (e) {}
        try { if (bgmState.inner.destroy) bgmState.inner.destroy(); } catch (e) {}
        bgmState.inner = null;
      }
      bgmState.currentPath = keepPath ? rememberedPath : '';
    }

    function playBgmPath(path) {
      if (!path) return;
      if (!bgmState.enabled) { bgmState.currentPath = path; return; }
      if (!isGameAudioAllowed()) { bgmState.currentPath = path; return; } // 外部正在播放声音：只记路径不出声
      if (bgmState.currentPath === path && bgmState.inner) return;
      stopBgm(false);
      if (typeof wx === 'undefined' || !wx.createInnerAudioContext) { bgmState.currentPath = path; return; }
      var inner = wx.createInnerAudioContext();
      inner.loop = true;
      inner.src = path;
      inner.volume = clamp(bgmState.volume * (audioManifest.masterVolume || 1), 0, 1);
      inner.onError(function (err) {
        warnAudioOnce('bgm:' + path, '[bgm] play failed: ' + ((err && err.errMsg) || 'unknown'));
      });
      inner.onCanplay(function () { try { inner.play(); } catch (e) {} });
      try { inner.play(); } catch (e) {}
      bgmState.inner = inner;
      bgmState.currentPath = path;
    }

    function playBgmForLevel(levelObj, index) {
      levelObj = levelObj || runtimeLevel || {};
      var r = resolveBgmTrackForStage(levelObj, index);
      playBgmPath((r.track && r.track.path) || resolveBgmPath(levelObj.theme, levelObj, index));
    }

    function setBgmEnabled(on) { setMusicOn(on); saveSettings(); }

    function setBgmVolume(v) { setMusicVolume(v); }

    function playNoise(dur, gain, hp, delay) {
      if (!isGameAudioAllowed()) return; // 外部正在播放声音：一律不发声
      dur = dur || 0.12; gain = gain || 0.06; hp = hp || 900; delay = delay || 0;
      var a = ensureAudio(); if (!a || !audioState.master) return;
      try {
        var len = Math.max(1, Math.floor(a.sampleRate * dur));
        var buf = a.createBuffer(1, len, a.sampleRate), data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = (Math.random()*2-1) * (1 - i/len);
        var src = a.createBufferSource(); src.buffer = buf;
        var filter = a.createBiquadFilter(); filter.type = 'highpass'; filter.frequency.value = hp;
        var g = a.createGain(), t0 = a.currentTime + delay;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0+0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0+dur);
        src.connect(filter).connect(g).connect(audioState.master); src.start(t0); src.stop(t0+dur+0.01);
      } catch (e) {}
    }

    function playCollisionSound(kind, intensity) {
      kind = kind || 'wall'; intensity = intensity || 1;
      var n = nowSec(); if (n - audioState.lastCollision < 0.06) return;
      audioState.lastCollision = n;
      var key = kind === 'bumper' ? 'collision_bumper' : 'collision_wall';
      if (playBuffer(key, 0.58 + intensity * 0.20, 0.96 + intensity * 0.08)) return;
      playNoise(0.08, 0.06 + intensity * 0.045, 700);
      playTone('triangle', 240 + intensity * 70, 120, 0.08, 0.055 + intensity * 0.03);
    }
    function playTongueSound(kind) {
      kind = kind || 'attach';
      var n = nowSec(); if (n - audioState.lastTongue < 0.05) return;
      audioState.lastTongue = n;
      var key = kind === 'extend' ? 'tongue_extend' : (kind === 'attach' ? 'tongue_attach' : 'tongue_detach');
      if (playBuffer(key, kind === 'extend' ? 0.62 : 0.68, kind === 'attach' ? 1.03 : 1)) return;
      if (kind === 'extend') playTone('sine', 260, 420, 0.10, 0.055);
      else if (kind === 'attach') { playTone('sine', 280, 620, 0.09, 0.065); playTone('triangle', 180, 260, 0.12, 0.045); }
      else { playTone('sine', 460, 180, 0.12, 0.055); playTone('triangle', 220, 120, 0.09, 0.04); }
    }
    function playFoodSound() {
      var n = nowSec(); if (n - audioState.lastFood < 0.04) return; audioState.lastFood = n;
      if (playBuffer('score_food', 0.60, 1)) return;
      playTone('square', 780, 1040, 0.08, 0.055);
    }
    function playFartSound() {
      if (playBuffer('fart_boost', 0.86, 1)) return;
      playNoise(0.30, 0.16, 90, 0);
      playTone('sawtooth', 170, 48, 0.31, 0.12, 0);
      playTone('square', 104, 46, 0.24, 0.060, 0.035);
    }
    function playDeath8BitSound() {
      if (playBuffer('death_8bit', 0.82, 1)) return;
      var notes = [523.25, 392.00, 311.13, 233.08, 174.61];
      for (var i = 0; i < notes.length; i++) playTone('square', notes[i], Math.max(70, notes[i] * 0.86), 0.085, 0.065, i * 0.075);
      playNoise(0.11, 0.035, 1500, 0.31);
    }
    function playSoulAscend8BitSound() {
      if (playBuffer('soul_ascend_8bit', 0.88, 1)) return;
      var notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50];
      for (var i = 0; i < notes.length; i++) {
        playTone(i < 4 ? 'square' : 'triangle', notes[i], notes[i] * 1.015, 0.19, 0.052 + i * 0.003, i * 0.14);
        if (i >= 3) playTone('square', notes[i] * 0.5, notes[i] * 0.505, 0.22, 0.024, i * 0.14);
      }
      playTone('triangle', 1046.50, 1174.66, 0.42, 0.058, 0.98);
    }
    function playApplauseSound() {
      var pa = playBuffer('finish_applause', 0.70, 1), pc = playBuffer('finish_confetti', 0.64, 1);
      if (!pa) for (var i = 0; i < 8; i++) playNoise(0.07, 0.04 + Math.random()*0.02, 1200 + Math.random()*1200, i*0.08);
      if (!pc) { playTone('triangle', 700, 1050, 0.05, 0.05); playTone('triangle', 860, 1280, 0.05, 0.05, 0.04); }
    }
    function sayVoice(text) {
      var cue = text.indexOf('呜呼') >= 0 ? 'voice_wuhoo' : (text.indexOf('过关') >= 0 ? 'voice_clear' : '');
      if (cue) playBuffer(cue, 0.72, 1);
    }
    function playUiClickSound() {
      if (playBuffer('tongue_attach', 0.28, 1.25)) return;
      playTone('square', 620, 840, 0.055, 0.026);
    }
    function playLevelUnlockSound() {
      // 新区域解锁：彩带音效 + 鼓掌 + 欢呼同时出现。
      var confettiOk = playBuffer('finish_confetti', 0.66, 1.06);
      var applauseOk = playBuffer('finish_applause', 0.78, 1);
      if (!confettiOk) {
        playTone('triangle', 700, 1050, 0.08, 0.052);
        playTone('triangle', 860, 1320, 0.10, 0.052, 0.05);
      }
      if (!applauseOk) {
        for (var clap = 0; clap < 9; clap++) {
          playNoise(0.065, 0.036 + Math.random() * 0.018, 1100 + Math.random() * 1700, clap * 0.075);
        }
      }
      setTimeout(function () {
        if (!playBuffer('voice_wuhoo', 0.84, 1)) {
          playTone('triangle', 440, 880, 0.24, 0.072);
          playTone('sine', 660, 1180, 0.30, 0.056, 0.08);
        }
      }, 90);

      var notes = [392.00, 523.25, 659.25, 783.99, 1046.50];
      for (var i = 0; i < notes.length; i++) {
        playTone(i < 3 ? 'triangle' : 'sine', notes[i], notes[i] * 1.018, 0.18, 0.050 + i * 0.004, i * 0.105);
      }
      playTone('triangle', 1046.50, 1174.66, 0.42, 0.060, 0.48);
    }

    // [v334] 皮肤解锁庆祝音效（用户 2026-12-14 提供的 skin_unlock.mp3 优先，
    //   缓冲缺失时回落 v333 纯合成「嘚嘚嘚嘚」上行琶音；不引用任何其它事件音）。
    function playSkinUnlockSound() {
      if (playBuffer('skin_unlock', 0.9, 1)) return;
      var notes = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51];
      for (var i = 0; i < notes.length; i++) {
        playTone('square', notes[i], notes[i] * 1.002, 0.072, 0.046, i * 0.072);   // 嘚！
        if (i >= 4) playTone('triangle', notes[i] * 2, notes[i] * 2.004, 0.066, 0.020, i * 0.072);   // 后半段叠高八度闪音
      }
      var chordAt = notes.length * 0.072;
      playTone('triangle', 1046.50, 1052.00, 0.30, 0.052, chordAt);   // 收尾亮和弦（大三和弦展开）
      playTone('triangle', 1318.51, 1326.00, 0.30, 0.040, chordAt);
      playTone('sine', 1567.98, 1574.00, 0.34, 0.036, chordAt);
    }
    // [v334] 获得番薯奖励音效（用户 2026-12-14 提供的 reward_potato.mp3 优先，缺资源回落吃食音）。
    //   挂点：所有「番薯到账」展示时机——earnGoldenPotato / grantGoldenPotato（非静默）、
    //   claim_login / credit_task 云端确认 granted>0。入账类调用传 silent=true 时不响（避免刷屏连响）。
    function playPotatoRewardSound() {
      if (playBuffer('reward_potato', 0.85, 1)) return;
      playTone('triangle', 700, 1050, 0.08, 0.052);
      playTone('triangle', 860, 1320, 0.10, 0.052, 0.05);
      playTone('sine', 1046.50, 1052, 0.18, 0.044, 0.10);
    }

    function playPortalEntrySound() {
      // 门吸入角色时的短促上升音与空间冲击。
      playNoise(0.34, 0.065, 180, 0);
      playTone('sawtooth', 150, 1320, 0.48, 0.078, 0);
      playTone('sine', 320, 1760, 0.38, 0.058, 0.05);
      playTone('triangle', 980, 180, 0.32, 0.050, 0.20);
    }

    function startPortalTransitSound() {
      stopPortalTransitSound();
      if (!isGameAudioAllowed()) return; // 外部正在播放声音：一律不发声

      // 门内穿越音优先使用外部音频；人物翻滚音只用于角色滚动。
      ensureAudio();
      if (!sfxState.enabled) return;

      if (typeof wx !== 'undefined' && wx.createInnerAudioContext && !audioState.innerFailed.portal_travel) {
        var inner = getInnerAudio('portal_travel', false);
        if (inner) {
          try { inner.stop(); } catch (e) {}
          try { if (inner.seek) inner.seek(0); } catch (e) {}
          try {
            inner.loop = false;
            inner.volume = clamp(0.88 * sfxVolumeNow(), 0, 1);
            if ('playbackRate' in inner) inner.playbackRate = 1;
            if (audioState.innerReady.portal_travel) inner.play();
            else {
              audioState.innerPending.portal_travel = true;
              inner.play();
            }
            audioState.portalTransitSound = { kind: 'inner', inner: inner };
          } catch (e) {
            audioState.portalTransitSound = null;
          }
        }
      }

      if (!audioState.portalTransitSound && audioState.webCtx && audioState.master && audioState.buffers['portal_travel']) {
        try {
          var a = audioState.webCtx;
          var src = a.createBufferSource();
          var gain = a.createGain();
          src.buffer = audioState.buffers['portal_travel'];
          src.playbackRate.value = 1;
          gain.gain.value = clamp(0.88, 0, 1);
          src.connect(gain).connect(audioState.master);
          src.start();
          audioState.portalTransitSound = { kind: 'buffer', src: src, gain: gain };
        } catch (e) {
          audioState.portalTransitSound = null;
        }
      }

      if (!audioState.portalTransitSound) {
        var a = ensureAudio();
        if (sfxState.enabled && a && audioState.master) {
          try {
            var bus = a.createGain();
            var filter = a.createBiquadFilter();
            var oscA = a.createOscillator();
            var oscB = a.createOscillator();
            var lfo = a.createOscillator();
            var lfoDepth = a.createGain();

            bus.gain.setValueAtTime(0.0001, a.currentTime);
            bus.gain.exponentialRampToValueAtTime(0.070, a.currentTime + 0.12);
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(430, a.currentTime);
            filter.frequency.exponentialRampToValueAtTime(1280, a.currentTime + 2.0);
            filter.Q.value = 1.4;

            oscA.type = 'sawtooth';
            oscA.frequency.setValueAtTime(72, a.currentTime);
            oscA.frequency.exponentialRampToValueAtTime(132, a.currentTime + 2.0);
            oscB.type = 'sine';
            oscB.frequency.setValueAtTime(184, a.currentTime);
            oscB.frequency.exponentialRampToValueAtTime(420, a.currentTime + 2.0);

            lfo.type = 'sine';
            lfo.frequency.value = 4.2;
            lfoDepth.gain.value = 0.014;

            oscA.connect(filter);
            oscB.connect(filter);
            filter.connect(bus).connect(audioState.master);
            lfo.connect(lfoDepth).connect(bus.gain);

            oscA.start();
            oscB.start();
            lfo.start();

            audioState.portalTransitSound = {
              kind: 'synth',
              bus: bus,
              nodes: [oscA, oscB, lfo]
            };
          } catch (e) {
            audioState.portalTransitSound = null;
          }
        }

        // 由短音点缀速度变化，即使设备不支持 WebAudio 仍有反馈。
        playTone('sine', 220, 520, 0.42, 0.040, 0.10);
        playTone('triangle', 380, 880, 0.40, 0.035, 0.58);
        playTone('sine', 520, 1240, 0.42, 0.034, 1.06);
        playTone('triangle', 720, 1660, 0.40, 0.032, 1.52);
      }
    }

    function stopPortalTransitSound() {
      stopSpinLoop();
      var sound = audioState.portalTransitSound;
      audioState.portalTransitSound = null;
      if (!sound) return;
      if (sound.kind === 'inner' && sound.inner) {
        try { sound.inner.stop(); } catch (e) {}
        return;
      }
      if (sound.kind === 'buffer' && sound.src) {
        try { sound.src.stop(); } catch (e) {}
        return;
      }
      var a = audioState.webCtx;
      try {
        var stopAt = a ? a.currentTime + 0.10 : 0;
        if (a && sound.bus && sound.bus.gain) {
          sound.bus.gain.cancelScheduledValues(a.currentTime);
          sound.bus.gain.setValueAtTime(Math.max(0.0001, Number(sound.bus.gain.value) || 0.04), a.currentTime);
          sound.bus.gain.exponentialRampToValueAtTime(0.0001, stopAt);
        }
        (sound.nodes || []).forEach(function (node) {
          try { node.stop(stopAt); } catch (ignore) {}
        });
      } catch (e) {
        (sound.nodes || []).forEach(function (node) {
          try { node.stop(); } catch (ignore) {}
        });
      }
    }

    function playPortalArrivalSound() {
      playTone('sine', 740, 1480, 0.28, 0.060);
      playTone('triangle', 1110, 1660, 0.34, 0.050, 0.08);
      playTone('sine', 1480, 1960, 0.24, 0.034, 0.16);
      playNoise(0.10, 0.020, 2600, 0.05);
    }

    // [v5.9.24] 缓存平台判定结果：原先 triggerHaptic 每次震动都同步调 wx.getDeviceInfo()，
    // 而震动在吃食物/撞球/受击/过关时高频触发 —— 同步 API 每次都走桥、还让框架每调用一次就打一条
    // 「HarmonyOS 平台兼容」接口提示，既拖帧又刷屏。平台信息整局不会变，算一次即可。
    var physicalDeviceCache = null;
    function isPhysicalWeChatDevice() {
      if (physicalDeviceCache !== null) return physicalDeviceCache;
      if (typeof wx === 'undefined') return false;
      physicalDeviceCache = true;
      // [v239b] 优先用同步老接口 getSystemInfoSync：wx.getDeviceInfo 在开发者工具里
      //   会打印「HarmonyOS 平台兼容」接口提示，并触发注入层深序列化（爆栈卡数秒）。
      //   平台信息整局不变，这里只算一次，两条路径给出的 platform 语义相同。
      try {
        var info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : (wx.getDeviceInfo ? wx.getDeviceInfo() : null);
        if (info && String(info.platform || '').toLowerCase() === 'devtools') physicalDeviceCache = false;
      } catch (e) {}
      return physicalDeviceCache;
    }

    // [v5.9.24] 热路径异常统一出口。
    // 为什么不用 console.error：微信会把 console.error 送进 errorReport，
    // 开发者工具的 shouldIgnoreError→Array.some 会递归爆栈（Max call stack），
    // 结果就是「屏幕上只有 IDE 的爆栈红字、真实错误反而看不见」，且每帧抛错都会刷一次。
    // 这里改走 console.warn（不进 errorReport），并按 tag 限流 5 次，首次附带调用栈首行。
    var caughtErrorCounts = {};
    function reportCaughtError(tag, err) {
      try {
        var key = String(tag || 'error');
        var n = caughtErrorCounts[key] || 0;
        if (n >= 5) return;
        caughtErrorCounts[key] = n + 1;
        var msg = err && err.message ? String(err.message) : String(err);
        if (msg.length > 300) msg = msg.slice(0, 300);
        var where = '';
        if (n === 0 && err && err.stack) {
          var lines = String(err.stack).split('\n');
          if (lines.length > 1) where = ' @' + String(lines[1]).replace(/^\s+at\s+/, '').slice(0, 120);
        }
        console.warn('[caught] ' + key + ' #' + (n + 1) + where + ' → ' + msg);
      } catch (ignoreReport) {}
    }
    // —————— [v310] 云调用「调用点级」兜底 ——————
    // 为什么不用 hardenWxCloudCallbacks 兜住全部：开发者工具 / 部分基础库把 wx.cloud.callFunction
    //   定义成只读属性，赋值静默失败（v305c 注释已预警、v309 实测确认）。一旦装不上，
    //   整个运行期 40+ 处云回调全裸奔 —— 任何一处 success 抛错都会冲进 IDE 的 errorReport，
    //   再被 shouldIgnoreError 递归吃成 RangeError（红字 + 主线程被占 2~4 秒）。
    // 所以改成「每个调用点自己兜」：17 处 wx.cloud.callFunction 统一改走 safeCloudCall。
    // 与 harden 是两层独立保护，任一层生效都不会再有红字。
    function safeCloudCall(opts) {
      var o = opts;
      var tag = 'cloud.call';
      try {
        if (o && typeof o === "object") {
          tag = 'cloud.' + String(o.name || '?') + '.' + String((o.data && o.data.action) || '?');
          var wrapKey = function (k) {
            var fn = o[k];
            if (typeof fn !== 'function') return;
            o[k] = function () {
              try { return fn.apply(this, arguments); }
              catch (eCb) { reportCaughtError(tag + '.' + k, eCb); }
            };
          };
          wrapKey('success'); wrapKey('fail'); wrapKey('complete');
        }
      } catch (eWrapOpts) {}
      try {
        if (typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.callFunction !== 'function') return null;
        return wx.cloud.callFunction(o);
      } catch (eCallSync) {
        reportCaughtError(tag + '.sync', eCallSync);
        // 同步抛错也要让调用方继续走：给一个空 thenable，避免 ret.then / ret.catch 崩。
        var noop = { then: function () { return noop; }, catch: function () { return noop; } };
        try { if (o && typeof o.fail === 'function') o.fail({ errMsg: 'callFunction threw' }); } catch (eFailSync) {}
        return noop;
      }
    }

    // —————— [v306] 微信回调全域兜底：断掉「wx 回调抛错 → IDE errorReport 爆栈红字」 ——————
    // 现场（2026-12-14 11:06 截图，暂停面板「保存 → 回首页」走完之后）：
    //   [reporter] error: Maximum call stack size exceeded
    //   at shouldIgnoreError(ide:///extensions/inject/documentstart/index.js)
    //   ← console.error ← e.computed ← errorReport ← afterCallback
    //   → [jank] 画面帧 5313ms scene=menu，同屏 [perf] fps=12 upd=0ms draw=1ms。
    //   upd/draw 都≈0 = 一帧代码都没花时间，卡的是 IDE 注入层，不是玩法本身。
    // 这串栈只有一句含义：某个 wx 异步 API 的回调里抛了异常，微信把它交给 errorReport，
    //   而开发者工具的上报器自己在 shouldIgnoreError 里递归爆栈 → 真实错误被吞、主线程被占住数秒。
    // v5.9.26 只兜了 wx.cloud.callFunction 一处，其余 30+ 个回调仍是裸奔，所以这条红字一直复发。
    // 这里做全域兜底：①回调式 wx API 的 success/fail/complete；②wx.onXxx 事件回调；
    //   ③create*Ad / createInnerAudioContext 返回对象上的 onXxx。
    // 异常统一降级成单字符串 [caught] cb:wx:<接口名>（console.warn 通道，不进 errorReport）。
    // 真机只多一层 try/catch，行为不变；开发者工具里从此不再有这条爆栈红字。
    var WX_CB_API_NAMES = [
      'authorize', 'checkIsAddedToMyMiniProgram', 'chooseMessageFile', 'getSetting',
      'getUserInfo', 'getUserProfile', 'openSetting', 'saveImageToPhotosAlbum',
      'setClipboardData', 'setUserCloudStorage', 'shareAppMessage', 'shareFileMessage',
      'showModal', 'showShareImageMenu', 'showShareMenu', 'showToast',
      'vibrateShort', 'vibrateLong', 'canvasToTempFilePath', 'loadSubpackage', 'login'
    ];
    var WX_EVENT_API_NAMES = [
      'onShow', 'onHide', 'onError', 'onUnhandledRejection', 'onShareAppMessage',
      'onShareTimeline', 'onAudioInterruptionBegin', 'onAudioInterruptionEnd',
      'onNeedPrivacyAuthorization', 'onMemoryWarning', 'onWindowResize'
    ];
    var WX_FACTORY_API_NAMES = [
      'createRewardedVideoAd', 'createInterstitialAd', 'createBannerAd', 'createCustomAd',
      'createGridAd', 'createInnerAudioContext', 'createUserInfoButton', 'getFileSystemManager'
    ];
    var wxSurfaceLogDone = false;
    // [v315] 存在性探测类同步方法：抛错就是它们的返回值（accessSync 不可访问即抛、statSync 不存在即抛），
    //   属于「正常查询」而不是「异常」。这些不走上报，否则每次探目录都会刷一条 [caught]。
    //   仍然保留 Sync 的 rethrow 语义，调用方行为不变。
    var WX_QUIET_OBJ_METHODS = { accessSync: 1, statSync: 1 };
    function wrapWxHandler(tag, fn) {
      if (typeof fn !== 'function' || fn.__sxWrapped) return fn;
      var wrapped = function () {
        try { return fn.apply(this, arguments); }
        catch (e) { reportCaughtError('cb:wx:' + tag, e); }
      };
      wrapped.__sxWrapped = true;
      return wrapped;
    }
    function wrapWxOptions(tag, opts) {
      if (!opts || typeof opts !== 'object') return opts;
      try {
        if (typeof opts.success === 'function') opts.success = wrapWxHandler(tag + '.ok', opts.success);
        if (typeof opts.fail === 'function') opts.fail = wrapWxHandler(tag + '.fail', opts.fail);
        if (typeof opts.complete === 'function') opts.complete = wrapWxHandler(tag + '.done', opts.complete);
      } catch (eWrapOpts) {}
      return opts;
    }
    function replaceWxMethod(name, makeWrapper) {
      try {
        var orig = wx[name];
        if (typeof orig !== 'function' || orig.__sxWrapped) return false;
        var wrapped = makeWrapper(orig, name);
        wrapped.__sxWrapped = true;
        try { wx[name] = wrapped; } catch (eAssign) {}
        if (wx[name] !== wrapped) {
          try {
            Object.defineProperty(wx, name, { configurable: true, enumerable: true, writable: true, value: wrapped });
          } catch (eDefine) {}
        }
        return wx[name] === wrapped;
      } catch (eReplace) { return false; }
    }
    function hardenWxSurface() {
      if (typeof wx === 'undefined') return;
      var i, name, okCount = 0;
      for (i = 0; i < WX_CB_API_NAMES.length; i++) {
        name = WX_CB_API_NAMES[i];
        if (replaceWxMethod(name, function (orig, nm) {
          return function (opts) {
            try { wrapWxOptions(nm, opts); } catch (eOpts) {}
            try { return orig.apply(this, arguments); }
            catch (eSync) { reportCaughtError('cb:wx:' + nm + '.call', eSync); }
          };
        })) okCount += 1;
      }
      for (i = 0; i < WX_EVENT_API_NAMES.length; i++) {
        name = WX_EVENT_API_NAMES[i];
        if (replaceWxMethod(name, function (orig, nm) {
          return function (handler) {
            return orig.call(this, wrapWxHandler(nm, handler));
          };
        })) okCount += 1;
      }
      for (i = 0; i < WX_FACTORY_API_NAMES.length; i++) {
        name = WX_FACTORY_API_NAMES[i];
        if (replaceWxMethod(name, function (orig, nm) {
          return function () {
            var obj = orig.apply(this, arguments);
            try {
              if (obj && typeof obj === 'object') {
                for (var k in obj) {
                  if (typeof obj[k] !== 'function' || obj[k].__sxWrapped) continue;
                  (function (key, target) {
                    var m0 = target[key];
                    var isEvent = /^on[A-Z]/.test(key);
                    try {
                      target[key] = function (a) {
                        var args = Array.prototype.slice.call(arguments);
                        try {
                          if (isEvent) args[0] = wrapWxHandler(nm + '.' + key, a);
                          else wrapWxOptions(nm + '.' + key, a);
                        } catch (eArgWrap) {}
                        try { return m0.apply(target, args); }
                        catch (eObjCall) {
                          if (!WX_QUIET_OBJ_METHODS[key]) reportCaughtError('cb:wx:' + nm + '.' + key, eObjCall);
                          // [v315] 同步方法必须把异常抛回去。之前这里一律吞掉，等于
                          //   readFileSync 失败时返回 undefined → String(undefined) = "undefined" → JSON.parse 报假错；
                          //   statSync / accessSync 恒为 undefined → 存在性判断全部失真。
                          //   吞异常只对异步回调（success/fail/complete、onXxx）成立，同步 API 必须保持原语义。
                          if (/Sync$/.test(String(key))) throw eObjCall;
                        }
                      };
                      target[key].__sxWrapped = true;
                    } catch (eObjWrap) {}
                  })(k, obj);
                }
              }
            } catch (eFactoryWrap) {}
            return obj;
          };
        })) okCount += 1;
      }
      // 兜底：把剩下所有 wx.onXxx 事件注册（含开发者工具专用的 onKeyDown/onMouseDown/onWheel 等）
      //   一并包起来 —— 任何事件回调里抛错都走同一条红字爆栈通道，不限于上面列出的名字。
      try {
        var allKeys = Object.keys(wx);
        for (i = 0; i < allKeys.length; i++) {
          name = allKeys[i];
          if (!/^on[A-Z]/.test(name)) continue;
          if (replaceWxMethod(name, function (orig, nm) {
            return function (handler) {
              return orig.call(this, wrapWxHandler(nm, handler));
            };
          })) okCount += 1;
        }
      } catch (eGenericEvent) {}
      if (!wxSurfaceLogDone && okCount > 0) {
        wxSurfaceLogDone = true;
        try { console.log('[guard] wx 回调兜底已装 ' + okCount + ' 个接口（success/fail/complete + onXxx + 广告/音频对象）'); } catch (eSurfaceLog) {}
      }
    }
    // —————— [v5.9.26] 微信 API 回调兜底：挡住「IDE 注入层爆栈」的红字与卡顿 ——————
    // 现场栈：afterCallback → errorReport → ide:///extensions/inject/... → Array.map → 爆栈。
    // 含义：某个 wx 异步 API 的 success/fail 里抛了异常，开发者工具接管上报时自己崩了，
    // 真实错误被彻底吞掉，界面还要卡住几秒（每发生一次卡一次 = 「一有状况就卡顿」）。
    // 这里把回调统一包一层 try/catch，异常降级成单字符串 [caught] warn，不进 errorReport 通道。
    function safeCallback(tag, fn) {
      if (typeof fn !== 'function') return fn;
      return function () {
        try { return fn.apply(null, arguments); }
        catch (e) { reportCaughtError('cb:' + tag, e); }
      };
    }
    // 一次性给 wx.cloud.callFunction 套上回调保护（全工程 20+ 处云调用统一生效）。
    // 注意：个别基础库对 wx.cloud 属性只读，赋值会静默失败 —— 失败就保持原样，不影响功能。
    var wxCloudHardenState = '';
    // [v309] 云回调兜底安装结果只打一次：能装上/装不上都留证据，免得再靠猜。
    var wxCloudHardenLogged = false;
    var wxCloudHardenFailLogged = false;
    function hardenWxCloudCallbacks() {
      // [v305c] 不再用 'tried' 一次性锁死：启动瞬间 wx.cloud 可能还没就绪，
      //   一旦锁死整个运行期都装不上，所有回调保护与 IDE 旁路随之全废。只在真正包上后才置 'ok'。
      if (wxCloudHardenState === 'ok') return;
      try {
        if (typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.callFunction !== 'function') return;
        var cloud = wx.cloud;
        var orig = cloud.callFunction;
        if (orig && orig.__hxHardened) { wxCloudHardenState = 'ok'; return; }
        var cloudProbeLogged = 0;
        var hardenedCall = function (opts) {
          var fname = (opts && opts.name) ? String(opts.name) : '';
          var fact = (opts && opts.data && opts.data.action) ? String(opts.data.action) : '';
          if (opts && typeof opts === 'object') {
            if (typeof opts.success === 'function') opts.success = safeCallback('cloud.ok', opts.success);
            if (typeof opts.fail === 'function') opts.fail = safeCallback('cloud.fail', opts.fail);
            if (typeof opts.complete === 'function') opts.complete = safeCallback('cloud.complete', opts.complete);
          }
          // [v241] 开发者工具里 save_progress 一律旁路，绝不发真云调用。
          //   现场证据：[jank] 帧间隔 2610ms scene=paused、4638ms scene=menu，同屏 upd=0ms draw=1ms，
          //   两条都紧邻 [存档] ... fields=progress,settings,skin,jieqiOwned,foodEaten,playerProfile,pauseResume，
          //   随后注入层 t.deepSerialize 深序列化爆栈（reporter error: Maximum call stack size exceeded）。
          //   IDE 里 callFunction 是同步阻塞 1~2.6 秒、回调还常被吞（于是 8 秒看门狗打 slow-queued），
          //   而本地那份在发云之前已同步落盘（saveProgress/saveSettings/saveSkinState/savePlayerProfile），
          //   云端备份在 IDE 内没有验证价值。真机不受影响，仍走真云。
          // [v305c] IDE 内统一拦截：存档 / 榜单提交一律不真发云（这里是全部 20+ 调用点的唯一出口）。
          //   榜单提交返回 ok:false，好让待提交包继续留在本地，真机启动时 flush 补交，成绩不丢。
          var isSaveBypass = (fname === 'account' && fact === 'save_progress');
          var isBoardBypass = (fname === 'leaderboard' && fact === 'submit');
          if (isDevtools && (isSaveBypass || isBoardBypass)) {
            var fakeRes = { result: isSaveBypass ? { ok: true, devtoolsBypass: true } : { ok: false, devtoolsBypass: true } };
            setTimeout(function () {
              try { console.log('[云] devtools 跳过 ' + fname + '/' + fact + '（本地已落盘，真机才真发）'); } catch (eBypassLog) {}
              try { if (opts && typeof opts.success === 'function') opts.success(fakeRes); } catch (eBypassOk) {}
              try { if (opts && typeof opts.complete === 'function') opts.complete(fakeRes); } catch (eBypassDone) {}
            }, 60);
            return Promise.resolve(fakeRes);
          }

          // [v5.9.28] 云调用耗时探针：开发者工具里 callFunction 是同步阻塞的，
          // 单次就是 1 秒级。谁再把它塞进对局热路径，这里会立刻打出来。
          var probeStart = Date.now();
          var out;
          try {
            out = orig.apply(cloud, arguments);
          } catch (eCloudSync) {
            // [v305c] 同步抛错在这里就地降级：绝不放回调用方，更不让它冲进 IDE 的 errorReport
            //   （那条通道就是红字 RangeError 的来源）。
            reportCaughtError('cloud.sync:' + fname + '/' + fact, eCloudSync);
            var syncFail = { errMsg: 'cloud:fail sync-throw' };
            setTimeout(function () {
              try { if (opts && typeof opts.fail === 'function') opts.fail(syncFail); } catch (eSyncFail) {}
              try { if (opts && typeof opts.complete === 'function') opts.complete(syncFail); } catch (eSyncDone) {}
            }, 0);
            return Promise.resolve(syncFail);
          }
          var probeCost = Date.now() - probeStart;
          if (probeCost >= 120 && cloudProbeLogged < 20) {
            cloudProbeLogged += 1;
            try {
              var act = (opts && opts.data && opts.data.action) ? String(opts.data.action) : '';
              console.log('[jank] api:callFunction ' + probeCost + 'ms action=' + act);
            } catch (eProbe) {}
          }
          return out;
        };
        hardenedCall.__hxHardened = true;
        // [v309] 个别基础库把 wx.cloud.callFunction 定义成只读，直接赋值会静默失败
        //   （v305c 注释里就预警过这一点）。失败则 defineProperty 强写，再不行就明确记录。
        try { cloud.callFunction = hardenedCall; } catch (eAssignCloud) {}
        if (cloud.callFunction !== hardenedCall) {
          try {
            Object.defineProperty(cloud, 'callFunction', {
              value: hardenedCall, writable: true, configurable: true, enumerable: true
            });
          } catch (eDefineCloud) {}
        }
        if (cloud.callFunction === hardenedCall) {
          wxCloudHardenState = 'ok';
          if (!wxCloudHardenLogged) {
            wxCloudHardenLogged = true;
            try { console.log('[guard] cloud.callFunction 回调兜底已装（success/fail/complete 全包 + IDE 存档/榜单旁路）'); } catch (eCloudLog) {}
          }
        } else if (!wxCloudHardenFailLogged) {
          wxCloudHardenFailLogged = true;
          try { console.log('[guard] cloud.callFunction 不可替换（基础库只读）→ 改由各调用点自兜，功能不受影响'); } catch (eCloudFailLog) {}
        }
      } catch (e) {}
    }

    // —————— [v5.9.27] 同步存储耗时探针 ——————
    // 开发者工具里每个 *Sync 存储调用 = 一次同步 IPC + 落文件，写入体越大越慢；
    // 排行榜一次写 100 条（含头像 URL）就是几十 KB，最容易出现「卡 1 秒」。
    // 只测耗时，超过 30ms 打一行 [jank]，最多 20 行，全是单字符串。
    var storageProbeLogged = 0;
    var storageProbeInstalled = false;
    function installStorageProbe() {
      if (storageProbeInstalled) return;
      storageProbeInstalled = true;
      try {
        if (typeof wx === 'undefined') return;
        var names = ['getStorageSync', 'setStorageSync', 'removeStorageSync', 'createInnerAudioContext', 'vibrateShort', 'setUserCloudStorage'];
        for (var i = 0; i < names.length; i++) {
          (function (name) {
            var orig = wx[name];
            if (typeof orig !== 'function') return;
            wx[name] = function () {
              var t0 = Date.now();
              var out = orig.apply(wx, arguments);
              var cost = Date.now() - t0;
              if (cost >= 30 && storageProbeLogged < 20) {
                storageProbeLogged += 1;
                var size = 0;
                if (name === 'setStorageSync' && arguments.length > 1) {
                  try {
                    var v = arguments[1];
                    size = (typeof v === 'string') ? v.length : JSON.stringify(v).length;
                  } catch (eSize) { size = -1; }
                }
                try {
                  var keyPart = name.indexOf('Storage') >= 0 ? ' key=' + String(arguments[0] || '') : '';
                  console.log('[jank] api:' + name + ' ' + cost + 'ms' + keyPart + (size ? ' size=' + size : ''));
                } catch (eLog) {}
              }
              return out;
            };
          })(names[i]);
        }
      } catch (e) {}
    }
    installStorageProbe();
    // [v305b] 云回调加固必须在启动时无条件装上。旧版只在「云台账初始化 / 榜单云初始化」两个分支里调，
    //   而开发者工具（纯净沙盒 devFreshMode）两条分支都提前 return，于是 callFunction 一次都没被包过：
    //   任何回包异常都会直接冲进 IDE 的 errorReport → 注入层 t.deepSerialize 递归爆栈（红字 + 卡 4.5 秒）。
    try { hardenWxCloudCallbacks(); } catch (eHardenBoot) {}
    // [v306] 微信回调全域兜底（幂等，可重复调用补装后出现的接口）。
    try { hardenWxSurface(); } catch (eSurfaceBoot) {}
    // [v305c] 环境自检：一行打出判定依据，万一 IDE 内还看到真云调用，这行能立刻定位原因。
    try {
      console.log('[env] platform=' + String((sysInfo && sysInfo.platform) || '?') + ' brand=' + String((sysInfo && sysInfo.brand) || '?') + ' model=' + String((sysInfo && sysInfo.model) || '?') + ' isDevtools=' + isDevtools);
    } catch (eEnvLog) {}

    function triggerHaptic(kind, force) {
      kind = kind || 'light';
      if (!isPhysicalWeChatDevice()) return;
      var t = nowMs();
      var minGap = kind === 'long' ? 360 : (kind === 'heavy' ? 180 : (kind === 'medium' ? 115 : 70));
      if (!force && t - hapticState.lastMs < minGap) return;
      hapticState.lastMs = t;

      function warnUnavailable() {
        if (hapticState.warned) return;
        hapticState.warned = true;
      }

      try {
        if (kind === 'long') {
          if (wx.vibrateLong) {
            wx.vibrateLong({
              fail: function () {
                if (wx.vibrateShort) {
                  try { wx.vibrateShort({ type: 'heavy' }); } catch (e) { try { wx.vibrateShort({}); } catch (ignore) {} }
                } else warnUnavailable();
              }
            });
            return;
          }
          if (wx.vibrateShort) {
            wx.vibrateShort({ type: 'heavy', fail: function () { try { wx.vibrateShort({}); } catch (e) {} } });
            return;
          }
          warnUnavailable();
          return;
        }

        if (!wx.vibrateShort) { warnUnavailable(); return; }
        var type = kind === 'heavy' ? 'heavy' : (kind === 'medium' ? 'medium' : 'light');
        wx.vibrateShort({
          type: type,
          fail: function () {
            try { wx.vibrateShort({}); } catch (e) { warnUnavailable(); }
          }
        });
      } catch (e) {
        warnUnavailable();
      }
    }

    function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
    function clamp(v, mn, mx) { return Math.max(mn, Math.min(mx, v)); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
    function nowSec() {
      return scaledClockStartSec + ((nowMs() - scaledClockRealStartMs) / 1000) * GAME_SPEED;
    }
    function normalizeAngle(rad) { var f = Math.PI * 2; return ((rad % f) + f) % f; }
    function shortestAngleDelta(from, to) { var d = normalizeAngle(to) - normalizeAngle(from); if (d > Math.PI) d -= Math.PI*2; if (d < -Math.PI) d += Math.PI*2; return d; }
    function directionAngle(dx, dy) { return normalizeAngle(Math.atan2(dx, -dy)); }
    function angleToFrame(rad) { var c = (sprite.manifest && sprite.manifest.frameCount) || 24; return Math.round(normalizeAngle(rad) / (Math.PI*2) * c) % c; }
    function easeOutCubic(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }

    var STAGES = Array.isArray(levelPack.stages) && levelPack.stages.length
      ? levelPack.stages.map(function (s) { return clone(s); })
      : [clone(levelPack.defaultLevel || {})];

    // —————— [v311] cityId → 关卡索引（稳定映射，与位置解耦） ——————
    //   城市相册、背景图、食物池、BGM 都靠它定位；插入/调整关卡顺序后无需改任何数据。
    var CITY_STAGE_INDEX = {};
    for (var _csi = 0; _csi < STAGES.length; _csi++) {
      var _cid = STAGES[_csi] && STAGES[_csi].cityId;
      if (_cid) CITY_STAGE_INDEX[String(_cid)] = _csi;
    }
    function stageIndexForCityId(cityId) {
      var k = String(cityId || '');
      return Object.prototype.hasOwnProperty.call(CITY_STAGE_INDEX, k) ? CITY_STAGE_INDEX[k] : -1;
    }

    // 根目录最新版关卡包内容发生变化时，自动移除旧的本地地图覆盖，确保替换后立即读取新地图。
    // —————— [v311] 关卡包指纹只算「地图几何」 ——————
    // 原先对整份 STAGES 做 hash：改一个城市名（台北夜市→台北）就会让指纹变化，
    //   syncLevelPackStorage 随即清掉 LEVEL_OVERRIDES_KEY —— 编辑器里调好的地图全丢。
    // 现在排除纯展示字段：改名/换背景图/换主题不再清地图；改宽度/终点/锚点/道具仍会清（保护机制保留）。
    var LEVEL_SIGNATURE_DISPLAY_KEYS = {
      title: 1, titleEn: 1, name: 1, intro: 1, cityId: 1, tutorialKind: 1,
      theme: 1, backgroundImage: 1, backgroundFit: 1, bgm: 1, version: 1, generatedBy: 1
    };
    function computeLevelPackSignature(stages) {
      var text = '';
      try {
        var _list = stages || [];
        var _slim = [];
        for (var _i = 0; _i < _list.length; _i++) {
          var _src = _list[_i] || {};
          var _one = {};
          for (var _k in _src) {
            if (!Object.prototype.hasOwnProperty.call(_src, _k)) continue;
            if (LEVEL_SIGNATURE_DISPLAY_KEYS[_k]) continue;
            _one[_k] = _src[_k];
          }
          _slim.push(_one);
        }
        text = JSON.stringify(_slim);
      } catch (e) { text = String((stages && stages.length) || 0); }
      var hash = 2166136261;
      for (var i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        if (Math.imul) hash = Math.imul(hash, 16777619);
        else hash = (hash * 16777619) | 0;
      }
      return 'map_' + (hash >>> 0).toString(16) + '_' + text.length;
    }
    function syncLevelPackStorage() {
      try {
        var signature = computeLevelPackSignature(STAGES);
        var previous = String(wx.getStorageSync(LEVEL_PACK_SIGNATURE_KEY) || '');
        if (previous !== signature) {
          try { wx.removeStorageSync(LEVEL_OVERRIDES_KEY); } catch (removeOverridesError) {}
          try { wx.removeStorageSync(LEVEL_KEY); } catch (removeLevelError) {}
          wx.setStorageSync(LEVEL_PACK_SIGNATURE_KEY, signature);
        }
      } catch (syncLevelPackError) {
      }
    }
    syncLevelPackStorage();

    var MAIN_STAGE_START = Math.max(0, STAGES.findIndex(function (s) { return !s.isTutorial; }));
    var FORMAL_STAGE_COUNT = Math.max(1, STAGES.length - MAIN_STAGE_START);
    var ALWAYS_UNLOCKED_FORMAL_COUNT = 3;
    var MIN_UNLOCKED_STAGE = Math.min(STAGES.length - 1, MAIN_STAGE_START + ALWAYS_UNLOCKED_FORMAL_COUNT - 1);
    var UNLOCK_SYSTEM_VERSION = 3;
    var unlockScoreTable = unlockConfig && unlockConfig.unlockScores && typeof unlockConfig.unlockScores === 'object'
      ? unlockConfig.unlockScores : { 4: 5000, 5: 8000, 6: 12000, 7: 17000, 8: 23000, 9: 30000, 10: 38000 };
    var portalRadiusFallback = Math.max(48, Number(unlockConfig && unlockConfig.portalRadius) || 60);
    var PORTAL_HALF_WIDTH = Math.max(42, (Number(unlockConfig && unlockConfig.portalWidth) || 120) * 0.5);
    var PORTAL_HALF_HEIGHT = Math.max(64, (Number(unlockConfig && unlockConfig.portalHeight) || 190) * 0.5);
    var PORTAL_RADIUS = PORTAL_HALF_WIDTH; // 兼容旧字段。
    var PORTAL_SPAWN_SECONDS = Math.max(0.20, Number(unlockConfig && unlockConfig.portalSpawnSeconds) || 0.35);
    var PORTAL_SPAWN_AHEAD = Math.max(24, Number(unlockConfig && unlockConfig.portalSpawnAhead) || 170);
    var PORTAL_ENTRY_SECONDS = Math.max(0.45, Number(unlockConfig && unlockConfig.portalEntrySeconds) || 0.72);
    var PORTAL_TRAVEL_SECONDS = Math.max(1.2, Number(unlockConfig && unlockConfig.portalTravelSeconds) || 2.0);
    var PORTAL_WHITE_SECONDS = Math.max(0.55, Number(unlockConfig && unlockConfig.portalWhiteSeconds) || 1.0);
    // [v317] 换轮白幕要读四行字（标题两行 + 说明两行），1 秒根本读不完 → 单独给一个更长的停留时间。
    //   只影响「第12关打完进下一轮」这一次过场，普通关与关之间的穿越仍用 PORTAL_WHITE_SECONDS。
    var ROUND_ADVANCE_WHITE_SECONDS = 2.8;
    var PORTAL_TRANSITION_TOTAL_SECONDS = PORTAL_TRAVEL_SECONDS + PORTAL_WHITE_SECONDS;
    var PORTAL_FRAME_COUNT = Math.max(2, portalSpriteConfig.frameCount || 8);
    var PORTAL_FRAME_WIDTH_RATIOS = [0.38, 0.43, 0.51, 0.60, 0.70, 0.79, 0.89, 1.0];

    function formalStageNumber(index) { return Math.max(0, clampStageIndex(index) - MAIN_STAGE_START + 1); }
    function stageIndexForFormal(number) { return clampStageIndex(MAIN_STAGE_START + Math.max(1, Math.round(Number(number) || 1)) - 1); }
    function isFinalFormalStage(index) { return formalStageNumber(index) === FORMAL_STAGE_COUNT; }
    function currentRoundNumber() { return Math.max(1, Math.round(Number(progress && progress.round) || 1)); }
    function roundLengthMultiplierFor(roundNo) {
      roundNo = Math.max(1, Math.round(Number(roundNo) || 1));
      // [v318] 用户定案（2026-12-14 重设）：地图长度倍率 3 倍封顶 ——
      //   第1轮1.0 / 第2轮1.5 / 第3轮2.0 / 第4轮2.5 / 第5轮起3.0。
      //   相比 v256 的 2.5 封顶：多了「第5轮 3.0」这一档，第6轮以后不再增长（避免地图无限拉长卡顿）。
      return Math.min(3, 1 + (roundNo - 1) * 0.5);
    }
    // —————— [v318] 分段镜像编排（正—反—正—反…）——————
    // 用户定案：地图被拉长时，追加的每一段「复制原关卡」并交替做水平镜像 ——
    //   第2段反向（由关末往关首走）、第3段再正向，形成「正·反·正」的节奏；
    //   3 倍长度正好是 正·反·正 三段，2 倍是 正·反 两段。
    // 末段不足一整段时（如 1.5 倍的半段、2.5 倍的半段）保持正向直铺：
    //   半段镜像会让玩家一进尾段就撞上原关末的道具，观感像 bug。
    // [v321] 用户定案的轮次地图表（1 段 = 原关卡长度 1.0）：
    //   第1轮 ×1.0  正
    //   第2轮 ×1.5  正 + 正(半)        ← 只多一半，不镜像（v323 起段间不画任何绿线/标注）
    //   第3轮 ×2.0  正 + 反            ← 反向段由后往前镜像摆放
    //   第4轮 ×2.5  正 + 反 + 正(半)   ← 第三段仍正向，只补半程
    //   第5轮 ×3.0  正 + 反 + 正       ← 第六轮及以后与第五轮完全相同
    // 镜像只作用于「关卡物件（食物/墙体/弹簧/弹跳球/锚点/风区）」的摆放位置，背景始终同一张、不翻转。
    function roundSegmentPlansFor(roundNo) {
      roundNo = Math.max(1, Math.round(Number(roundNo) || 1));
      var extra = Math.max(0, roundLengthMultiplierFor(roundNo) - 1);
      var plans = [], consumed = 0, guard = 0;
      while (extra - consumed > 0.001 && guard++ < 16) {
        var ratio = Math.min(1, extra - consumed);
        var segmentNo = plans.length + 2;   // 第1段永远是原关卡本身
        plans.push({
          segmentNo: segmentNo,
          lengthRatio: ratio,
          // 偶数段镜像（第2段反、第4段反…），但「不足整段的末段」保持正向：
          // 半段一旦镜像，玩家一进尾段就正对原关卡末尾的道具，观感像 bug。
          mirrored: segmentNo % 2 === 0 && ratio >= 0.999
        });
        consumed += ratio;
      }
      return plans;
    }
    // 白幕说明用：'正 · 反 · 正(半)'（没有镜像段时返回空串 → 那行不画）
    function roundMirrorPatternLabelFor(roundNo) {
      var plans = roundSegmentPlansFor(roundNo);
      if (!plans.length) return '';
      var parts = ['正'], hasMirror = false;
      for (var i = 0; i < plans.length; i++) {
        var mirrored = !!plans[i].mirrored;
        // 半程段标出来：第2轮/第4轮的末段只有 50%，写成「正」会被读成整段
        parts.push(mirrored ? '反' : (plans[i].lengthRatio < 0.999 ? '正(半)' : '正'));
        if (mirrored) hasMirror = true;
      }
      return hasMirror ? parts.join(' · ') : '';
    }
    function currentRoundMirrorPatternLabel() { return roundMirrorPatternLabelFor(currentRoundNumber()); }
    // [v318] 预览开关：只影响「关卡长度与镜像编排」，计分/解锁/难度倍率仍走真实轮次。
    function devRoundPreviewNumber() {
      if (!isDevtools) return 0;
      var preview = Math.round(Number(DEV_ROUND_PREVIEW) || 0);
      return preview > 1 ? preview : 0;
    }
    function effectiveLayoutRoundNumber() {
      var preview = devRoundPreviewNumber();
      return preview > 0 ? preview : currentRoundNumber();
    }
    function currentRoundLengthMultiplier() { return roundLengthMultiplierFor(currentRoundNumber()); }
    function roundPhysicsSpeedMultiplierFor(roundNo) {
      roundNo = Math.max(1, Math.round(Number(roundNo) || 1));
      // 每进入下一轮，主角与关卡内物理位移速度增加 5%：第1轮 1.00、第2轮 1.05、第3轮 1.10……
      return 1 + Math.max(0, roundNo - 1) * 0.05;
    }
    function currentRoundPhysicsSpeedMultiplier() {
      return runtimeLevel && runtimeLevel.isTutorial ? 1 : roundPhysicsSpeedMultiplierFor(currentRoundNumber());
    }
    function crowFlightSpeedMultiplierFor(roundNo) {
      roundNo = Math.max(1, Math.round(Number(roundNo) || 1));
      // 首轮末关与第2轮维持基础速度；第3轮起每轮再增加 10%。
      return roundNo <= 2 ? 1 : 1 + Math.max(0, roundNo - 2) * 0.10;
    }
    function roundScoreMultiplierFor(roundNo) {
      // [v256] 用户定案：取消轮次分数折扣——难度已由地图长度/速度/乌鸦承担，
      //   再对部分分数暗中打折只会让玩家困惑「同样的食物不同轮分数不同」。
      //   恒返回 1，保留函数与 applyRoundScoreBonus 调用点，食物/扣分口径不变。
      return 1;
    }
    function currentRoundScoreMultiplier() { return roundScoreMultiplierFor(currentRoundNumber()); }
    function applyRoundScoreBonus(points) {
      var base = Math.max(0, Math.round(Number(points) || 0));
      return Math.max(0, Math.round(base * currentRoundScoreMultiplier()));
    }

    function appendRoundPointItems(targetArray, sourceArray, sourceStart, sourceLength, destStart, roundNo, segmentNo, key, mirrored) {
      var sourceEnd = sourceStart + sourceLength;
      for (var i = 0; i < sourceArray.length; i++) {
        var original = sourceArray[i];
        var ox = Number(original && original.x);
        if (!isFinite(ox) || ox < sourceStart || ox >= sourceEnd) continue;
        var copy = clone(original);
        var local = ox - sourceStart;
        // [v318] 镜像段：段内坐标整体翻转（0 ↔ sourceLength），走起来就是「由后往前」。
        copy.x = Math.round(destStart + (mirrored ? (sourceLength - local) : local));
        copy.id = String(copy.id || key || 'item') + '_r' + roundNo + '_s' + segmentNo + '_' + i;
        copy.roundGenerated = true;
        if (Object.prototype.hasOwnProperty.call(copy, 'collected')) copy.collected = false;
        if (Object.prototype.hasOwnProperty.call(copy, 'used')) copy.used = false;
        if (Object.prototype.hasOwnProperty.call(copy, 'removed')) copy.removed = false;
        if (Object.prototype.hasOwnProperty.call(copy, 'disappearTimer')) copy.disappearTimer = 0;
        targetArray.push(copy);
      }
    }

    function appendRoundRectItems(targetArray, sourceArray, sourceStart, sourceLength, destStart, roundNo, segmentNo, key, mirrored) {
      var sourceEnd = sourceStart + sourceLength;
      for (var i = 0; i < sourceArray.length; i++) {
        var original = sourceArray[i];
        var ox = Number(original && original.x);
        var ow = Math.max(1, Number(original && original.w) || 1);
        if (!isFinite(ox)) continue;
        var overlapStart = Math.max(sourceStart, ox);
        var overlapEnd = Math.min(sourceEnd, ox + ow);
        if (overlapEnd <= overlapStart) continue;
        var copy = clone(original);
        var localStart = overlapStart - sourceStart;
        var localEnd = overlapEnd - sourceStart;
        // [v318] 镜像段：矩形按段内镜像摆放（左↔右），跨段的墙按裁剪后区间翻转，宽度不变。
        var placedStart = mirrored ? (destStart + (sourceLength - localEnd)) : (destStart + localStart);
        copy.x = Math.round(placedStart);
        copy.w = Math.max(1, Math.round(localEnd - localStart));
        // 水平镜像时，带横向风力的风区必须反向，否则「反向那段」的风会把人吹回原方向。
        if (mirrored && Object.prototype.hasOwnProperty.call(copy, 'forceX')) copy.forceX = -Number(copy.forceX || 0) || 0;
        copy.id = String(copy.id || key || 'rect') + '_r' + roundNo + '_s' + segmentNo + '_' + i;
        copy.roundGenerated = true;
        if (Object.prototype.hasOwnProperty.call(copy, 'used')) copy.used = false;
        if (Object.prototype.hasOwnProperty.call(copy, 'removed')) copy.removed = false;
        if (Object.prototype.hasOwnProperty.call(copy, 'disappearTimer')) copy.disappearTimer = 0;
        targetArray.push(copy);
      }
    }


    function stripRoundLayoutTransientFields(data) {
      var out = clone(data || {});
      delete out.roundNumber;
      delete out.roundLengthMultiplier;
      delete out.firstRoundFinishX;
      delete out.roundBaseDistance;
      delete out.roundBaseWidth;
      delete out.roundBaseStartX;
      delete out.roundBaseTailMargin;
      delete out.editingRoundNumber;
      delete out.roundLayoutSource;
      delete out.roundGenerated;
      delete out.segmentNo;
      delete out.roundVariantSavedAt;
      delete out.roundLayoutDirty;
      delete out.roundLayouts;
      ['anchors','foods','bumpers','walls','windZones'].forEach(function(key) {
        if (!Array.isArray(out[key])) out[key] = [];
        out[key].forEach(function(item) {
          if (!item || typeof item !== 'object') return;
          delete item.roundGenerated;
          delete item.segmentNo;
          delete item.collected;
          delete item.used;
          delete item.removed;
          delete item.disappearTimer;
          delete item.springAnim;
          delete item.springAnimVelocity;
        });
      });
      return out;
    }
    function buildRoundLayoutSnapshot(levelData) {
      return normalizeLevel(stripRoundLayoutTransientFields(clone(levelData || {})));
    }
    function getStoredRoundLayout(stageData, roundNo) {
      if (!stageData || !stageData.roundLayouts || typeof stageData.roundLayouts !== 'object') return null;
      var key = String(Math.max(1, Math.round(Number(roundNo) || 1)));
      var saved = stageData.roundLayouts[key];
      if (!saved || typeof saved !== 'object') return null;
      return buildRoundLayoutSnapshot(saved);
    }
    function applyRoundMetadata(targetLevel, roundNo, lengthMultiplier, startX, originalFinishX, baseDistance, originalWidth, tailMargin) {
      if (!targetLevel || typeof targetLevel !== 'object') return targetLevel;
      targetLevel.roundNumber = roundNo;
      targetLevel.roundLengthMultiplier = lengthMultiplier;
      targetLevel.firstRoundFinishX = originalFinishX;
      targetLevel.roundBaseDistance = baseDistance;
      targetLevel.roundBaseWidth = originalWidth;
      targetLevel.roundBaseStartX = startX;
      targetLevel.roundBaseTailMargin = tailMargin;
      targetLevel.editingRoundNumber = roundNo;
      return targetLevel;
    }

    function applyRoundStageRules(targetLevel) {
      if (!targetLevel || targetLevel.isTutorial) return targetLevel;
      // [v318] 地图几何按「预览轮次」计算（仅 IDE）；计分/解锁/难度仍走真实轮次 currentRoundNumber()。
      var roundNo = effectiveLayoutRoundNumber();
      var lengthMultiplier = roundLengthMultiplierFor(roundNo);
      var segmentPlans = roundSegmentPlansFor(roundNo);

      var startX = Math.max(0, Number(targetLevel.start && targetLevel.start.x) || 0);
      var originalFinishX = Math.max(startX + 400, Number(targetLevel.finish && targetLevel.finish.x) || Number(targetLevel.width) - 160);
      var originalWidth = Math.max(originalFinishX + 90, Number(targetLevel.width) || originalFinishX + 160);
      var baseDistance = Math.max(400, originalFinishX - startX);
      var tailMargin = Math.max(90, originalWidth - originalFinishX);

      if (roundNo <= 1) return applyRoundMetadata(targetLevel, roundNo, lengthMultiplier, startX, originalFinishX, baseDistance, originalWidth, tailMargin);

      var storedRoundLayout = getStoredRoundLayout(targetLevel, roundNo);
      if (storedRoundLayout) {
        storedRoundLayout.roundLayouts = clone(targetLevel.roundLayouts || {});
        return applyRoundMetadata(storedRoundLayout, roundNo, lengthMultiplier, startX, originalFinishX, baseDistance, originalWidth, tailMargin);
      }

      var newFinishX = startX + baseDistance * lengthMultiplier;
      targetLevel.finish.x = Math.round(newFinishX);
      targetLevel.width = Math.max(VIEW_W, Math.round(newFinishX + tailMargin));

      var base = {
        anchors: clone(targetLevel.anchors || []),
        foods: clone(targetLevel.foods || []),
        bumpers: clone(targetLevel.bumpers || []),
        walls: clone(targetLevel.walls || []),
        windZones: clone(targetLevel.windZones || [])
      };
      var remaining = Math.max(0, newFinishX - originalFinishX);
      var sourceStart = Math.max(0, startX - 120);
      // [v318] 追加段按「正—反—正—反」交替复制（plans 由 roundSegmentPlansFor 统一下发）：
      //   dest 偏移用 (segmentNo - 2) 因为第1段就是原关卡本身、不复制。
      for (var pi = 0; pi < segmentPlans.length; pi++) {
        var plan = segmentPlans[pi];
        var segmentLength = Math.min(baseDistance, baseDistance * plan.lengthRatio, remaining);
        if (segmentLength <= 0.5) break;
        var destStart = originalFinishX + (plan.segmentNo - 2) * baseDistance;
        var mirror = !!plan.mirrored;
        appendRoundPointItems(targetLevel.anchors, base.anchors, sourceStart, segmentLength, destStart, roundNo, plan.segmentNo, 'anchor', mirror);
        appendRoundPointItems(targetLevel.foods, base.foods, sourceStart, segmentLength, destStart, roundNo, plan.segmentNo, 'food', mirror);
        appendRoundPointItems(targetLevel.bumpers, base.bumpers, sourceStart, segmentLength, destStart, roundNo, plan.segmentNo, 'bumper', mirror);
        appendRoundRectItems(targetLevel.walls, base.walls, sourceStart, segmentLength, destStart, roundNo, plan.segmentNo, 'wall', mirror);
        appendRoundRectItems(targetLevel.windZones, base.windZones, sourceStart, segmentLength, destStart, roundNo, plan.segmentNo, 'wind', mirror);
        remaining -= segmentLength;
      }
      return applyRoundMetadata(targetLevel, roundNo, lengthMultiplier, startX, originalFinishX, baseDistance, originalWidth, tailMargin);
    }
    // 每一轮都重复使用同一套解锁曲线。排行榜与永久累计总分不清零，
    // 但关卡解锁只读取“本轮累计分数”：永久累计总分 - 本轮起始总分。
    // —————— [v311] 关卡资源自检：以后加第 13/14 关（含插到中间）漏配立刻报 ——————
    //   以后新增关卡只需：① level_pack.json 的 stages 里插一条（带 cityId/title/backgroundImage/几何）
    //   ② 若要用专属食物，在 STAGE_FOOD_POOLS 加一个 cityId 键 ③ 若要用开场隶书贴图，
    //   在 STAGE_INTRO_TITLE_SLUGS 加 title→slug。漏了哪件，启动时这里直接列出来。
    function auditStageResourceCoverage() {
      var problems = [];
      for (var _ai = MAIN_STAGE_START; _ai < STAGES.length; _ai++) {
        var _as = STAGES[_ai] || {};
        var _ano = _ai - MAIN_STAGE_START + 1;
        var _aid = String(_as.cityId || "");
        var _alabel = "第" + _ano + "关「" + String(_as.title || _as.name || "") + "」";
        if (!_aid) { problems.push(_alabel + " 缺 cityId"); continue; }
        if (!stageBackgroundAssets[_aid] && !_as.backgroundImage) problems.push(_alabel + " 缺背景图");
        if (!STAGE_FOOD_POOLS[_aid]) problems.push(_alabel + " 缺食物池");
      }
      try {
        if (problems.length) console.warn("[关卡自检] " + problems.length + " 项待补 → " + problems.join("；"));
        else console.log("[关卡自检] " + FORMAL_STAGE_COUNT + " 个正式关资源齐全（cityId/背景/食物池）");
      } catch (eAudit) {}
    }
    auditStageResourceCoverage();

    function unlockScoreForStage(index) {
      var no = formalStageNumber(index);
      if (no <= ALWAYS_UNLOCKED_FORMAL_COUNT) return 0;
      var fixed = unlockScoreTable[no];
      if (typeof fixed === 'number' && fixed > 0) return Math.max(0, Math.round(fixed));
      // [v256] 未显式配置的关卡（第11关起）按等差递增自动外推，只认「位置序号」，
      //   与城市名/关卡实体无关：第4关 5000，其后每关的级差再加 1000（3000/4000/5000…）。
      //   令 k = no - 4，则门槛 = 5000 + 2500*k + 500*k*k（第11关47000/第12关57000）。
      //   将来无论打乱城市顺序还是新增关卡，门槛都跟着位置自动算，不用改配置。
      var k = Math.max(0, no - (ALWAYS_UNLOCKED_FORMAL_COUNT + 1));
      return Math.max(0, Math.round(5000 + 2500 * k + 500 * k * k));
    }
    function roundUnlockBaseScoreFor(source) {
      source = source && typeof source === 'object' ? source : {};
      var total = Math.max(0, Math.round(Number(source.totalScore) || 0));
      return clamp(Math.round(Number(source.roundUnlockBaseScore) || 0), 0, total);
    }
    function roundUnlockScoreFor(source) {
      source = source && typeof source === 'object' ? source : {};
      return Math.max(0, Math.round(Number(source.totalScore) || 0) - roundUnlockBaseScoreFor(source));
    }
    function currentRoundUnlockScore() { return roundUnlockScoreFor(progress); }
    function stageDisplayInfo(index) {
      var lv = STAGES[clampStageIndex(index)] || {};
      var no = formalStageNumber(index);
      return {
        stageIndex: clampStageIndex(index),
        formalNumber: no,
        // [v256] 城市名以关卡包 title 为唯一来源，兜底只用中性「第N关」，
        //   不再按关次硬编码城市名——打乱城市顺序或改关名都不会错位。
        title: String(lv.title || ('第' + no + '关')),
        titleEn: String(lv.titleEn || ''),
        threshold: unlockScoreForStage(index)
      };
    }

    var FIRST_SEQUENCE_FORMAL_COUNT = Math.min(3, FORMAL_STAGE_COUNT);
    function firstSequenceClearedCount(source) {
      source = source && typeof source === 'object' ? source : progress;
      return clamp(Math.round(Number(source && source.firstThreeCleared) || 0), 0, FIRST_SEQUENCE_FORMAL_COUNT);
    }
    function firstSequenceLocked(source) {
      source = source && typeof source === 'object' ? source : progress;
      var roundNo = Math.max(1, Math.round(Number(source && source.round) || 1));
      return roundNo === 1 && firstSequenceClearedCount(source) < FIRST_SEQUENCE_FORMAL_COUNT;
    }
    function requiredFirstSequenceStageIndex(source) {
      return stageIndexForFormal(Math.min(FIRST_SEQUENCE_FORMAL_COUNT, firstSequenceClearedCount(source) + 1));
    }
    function lowestSelectableStageIndex() {
      return firstSequenceLocked(progress) ? requiredFirstSequenceStageIndex(progress) : MAIN_STAGE_START;
    }
    function highestSelectableStageIndex() {
      if (firstSequenceLocked(progress)) return requiredFirstSequenceStageIndex(progress);
      return clampStageIndex(Math.max(MIN_UNLOCKED_STAGE, Number(progress && progress.unlockedStage) || MIN_UNLOCKED_STAGE));
    }
    function clampSelectableStageIndex(value) {
      var low = lowestSelectableStageIndex();
      var high = Math.max(low, highestSelectableStageIndex());
      return clampStageIndex(clamp(Number(value) || low, low, high));
    }
    function openStageSelect() {
      stageSelectIndex = clampSelectableStageIndex(progress.currentStage || stageIndex || lowestSelectableStageIndex());
      stageSelectOpen = true;
      skinPanelOpen = false;
      pointerHeld = false;
    }
    function closeStageSelect() {
      stageSelectOpen = false;
    }
    function closeMenuIntroAndOpenStageSelect() {
      // 久未登入的复习大图：点关闭只是放弃复习，正式关进度保持不变。
      tutorialRecapActive = false;
      if (!progress.tutorialSeen) {
        progress.tutorialSeen = true;
        progress.currentStage = MAIN_STAGE_START;
        progress.firstThreeCleared = firstSequenceClearedCount(progress);
        progress.unlockedStage = Math.max(Number(progress.unlockedStage) || 0, MIN_UNLOCKED_STAGE);
        saveProgress();
      }
      menuIntroOpen = false;
      openStageSelect();
    }
    // [2026-10-31] 需求1：已经玩过教学关的玩家不再弹「教学关卡」大图。
    // 判定依据（任一成立即视为玩过）：
    //   ① progress.tutorialSeen —— 教学流程走完 / 主动点「跳过」/ 点关闭进入正式关；
    //   ② progress.tutorialPlayed —— 真正进过教学关打过一局（老版本没有这个字段，靠 ① 兜底）。
    function hasPlayedTutorialStages() {
      if (!progress) return false;
      if (progress.tutorialSeen) return true;
      return progress.tutorialPlayed === true;
    }
    function markTutorialPlayed() {
      if (!progress || progress.tutorialPlayed === true) return;
      progress.tutorialPlayed = true;
      saveProgress();
    }
    // [2026-10-31 需求] 玩过教学的老玩家，若连续 3 天（含）没有登入，回归时重弹一次教学大图；
    // 同一天只弹一次，弹过即记 tutorialRecapDay。复习流程不得覆盖正式关进度（见 tutorialRecapResumeStage）。
    var TUTORIAL_RECAP_IDLE_DAYS = 3;
    var tutorialIdleDays = 0;            // 本次启动距上次登入的天数
    var tutorialRecapActive = false;     // 当前是「久未登入的复习」而非新手首次引导
    var tutorialRecapResumeStage = -1;   // 复习前的正式关进度，复习结束/中断时原样还原
    // 启动时调用一次：算出与上次登入相隔的天数，并把「今天」记为最近登入日。
    function noteDailyActive() {
      if (!progress) return 0;
      var today = localDayKey();
      var prev = String(progress.lastActiveDay || '');
      var gap = prev ? dayKeyDiffDays(prev, today) : 0;
      if (!isFinite(gap) || gap < 0) gap = 0;
      tutorialIdleDays = gap;
      if (prev !== today) { progress.lastActiveDay = today; saveProgress(); }
      return gap;
    }
    function tutorialRecapDue() {
      if (!progress || !hasPlayedTutorialStages()) return false;
      if (tutorialIdleDays < TUTORIAL_RECAP_IDLE_DAYS) return false;
      if (String(progress.tutorialRecapDay || '') === localDayKey()) return false;
      return true;
    }
    // 复习结束/中断：把被教学关改写的 currentStage 还原成进入前的正式关。
    function endTutorialRecap(restoreStage) {
      tutorialRecapActive = false;
      var resume = clampStageIndex(Number(tutorialRecapResumeStage) >= 0 ? tutorialRecapResumeStage : (restoreStage !== undefined ? restoreStage : progress.currentStage));
      tutorialRecapResumeStage = -1;
      progress.currentStage = clampStageIndex(Math.max(resume, MAIN_STAGE_START));
      saveProgress();
      return progress.currentStage;
    }
    // [v5.9.22] 全局对象解析：小游戏端**没有** globalThis / global / window，只有 GameGlobal。
    // 历史 bug：直接用 globalThis 取全局 → 小游戏里为 undefined → if (_g) 静默跳过 →
    // __resetPotatoLedger / __potatoDebug / __auditPotatoLedger / __bankCheck 全部注册失败，
    // Console 里表现为 "xxx is not defined"（而网页版正常）。统一走这里取全局。
    function resolveGlobalObject() {
      try {
        if (typeof GameGlobal !== 'undefined' && GameGlobal) return GameGlobal;
        if (typeof globalThis !== 'undefined' && globalThis) return globalThis;
        if (typeof window !== 'undefined' && window) return window;
        if (typeof global !== 'undefined' && global) return global;
      } catch (e) {}
      return null;
    }
    // 开发者/客服工具：老玩家想重看教学时用（Console 执行 __openTutorial()）。
    // 正常流程里教学关只对没玩过的人弹一次，不再自动打扰。
    try {
      var _gTut = resolveGlobalObject();
      if (_gTut) {
        _gTut.__openTutorial = function () {
          menuIntroOpen = false;
          requestPlayerProfile(function () { openTutorialComic(0); });
          return true;
        };
      }
    } catch (e) {}
    function adjustStageSelect(delta) {
      var before = stageSelectIndex;
      stageSelectIndex = clampSelectableStageIndex(stageSelectIndex + (Number(delta) || 0));
      if (stageSelectIndex !== before) {
        triggerHaptic('light');
        playUiClickSound();
      }
    }
    function startSelectedStage() {
      var low = lowestSelectableStageIndex();
      var high = highestSelectableStageIndex();
      var requested = clampStageIndex(stageSelectIndex);
      if (requested < low || requested > high) {
        stageSelectIndex = clampSelectableStageIndex(requested);
        showToastMessage('该关卡尚未解锁');
        triggerHaptic('light');
        return;
      }
      var target = clampSelectableStageIndex(requested);
      progress.currentStage = target;
      saveProgress();
      stageSelectOpen = false;
      requestPlayerProfile(function() { requestFormalPlay(target, true); });
    }

    function highestStageAllowedByScore(score, roundNo) {
      roundNo = roundNo === undefined ? currentRoundNumber() : Math.max(1, Math.round(Number(roundNo) || 1));
      // 第2轮起不再需要解锁：所有关卡直接可玩。
      if (roundNo >= 2) return clampStageIndex(STAGES.length - 1);
      var highest = MIN_UNLOCKED_STAGE;
      score = Math.max(0, Math.round(Number(score) || 0));
      for (var i = MIN_UNLOCKED_STAGE + 1; i < STAGES.length; i++) {
        var need = unlockScoreForStage(i);
        // [v245/v256] need<=0 的关卡（前3关等）视为无条件开放并继续，不再 break，
        //   保证「显示已解锁」与「实际能进」一致。第11关起门槛由等差公式自动外推
        //   （47000/57000/…），因此 need>0 的关卡仍按本轮累计分正常逐级解锁。
        if (need <= 0) { highest = i; continue; }
        if (score >= need) { highest = i; continue; }
        break;
      }
      return clampStageIndex(highest);
    }
    function resetRoundUnlockProgress(source, roundNo, baseScore) {
      source = source && typeof source === 'object' ? source : {};
      roundNo = Math.max(1, Math.round(Number(roundNo) || 1));
      source.roundUnlockRound = roundNo;
      // 第2轮起分数沿用前一轮累计（不再重置基准），且所有关卡直接解锁。
      if (roundNo >= 2) {
        source.roundUnlockBaseScore = 0;
        source.unlockedStage = clampStageIndex(STAGES.length - 1);
        source.lastCelebratedUnlockStage = clampStageIndex(STAGES.length - 1);
        source.firstThreeCleared = FIRST_SEQUENCE_FORMAL_COUNT;
      } else {
        source.roundUnlockBaseScore = clamp(
          Math.round(baseScore === undefined ? Number(source.totalScore) || 0 : Number(baseScore) || 0),
          0,
          Math.max(0, Math.round(Number(source.totalScore) || 0))
        );
        source.unlockedStage = MIN_UNLOCKED_STAGE;
        source.lastCelebratedUnlockStage = MIN_UNLOCKED_STAGE;
        source.firstThreeCleared = 0;
      }
      source.pendingPortalStage = -1;
      return source;
    }

    function clampStageIndex(v) { return clamp(Math.round(Number(v) || 0), 0, Math.max(0, STAGES.length - 1)); }
    function resolveInitialStageIndex() {
      var s = clampStageIndex(progress.currentStage || 0);
      if (!progress.tutorialSeen) return s;
      return clampStageIndex(clamp(s, MAIN_STAGE_START, Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE)));
    }
    function getStageTemplate(i) { return normalizeLevel(clone(STAGES[clampStageIndex(i)] || STAGES[0] || {})); }

    function loadProgress() {
      // [v248] 开发者工具测试号本机成绩「一次性」归零开关。
      //   背景：测试号本机打出的虚高分数（本次 60624）不在云端，是客户端插进榜单第 1 行的本机分，
      //   存在 progress + score_hwm 两处；score_hwm 每次启动会抬回，只清 progress 无效。
      //   铁律：仅开发者工具生效（isDevtools），真机恒不触发；只清本机键，绝不碰云端任何玩家数据。
      //   触发：storage 里 DEV_SCORE_RESET_KEY !== DEV_SCORE_RESET_TOKEN 时清一次并写入 token，
      //   之后重启不再清，玩家可正常从 0 重新测试。要再次清零，把 token 改成新值重新编译即可。
      try {
        if (isDevtools && wx.getStorageSync(DEV_SCORE_RESET_KEY) !== DEV_SCORE_RESET_TOKEN) {
          var devResetKeys = [PROGRESS_KEY, SCORE_HWM_KEY, LEADERBOARD_KEY, PENDING_LEADERBOARD_KEY, PAUSE_RESUME_KEY];
          for (var di = 0; di < devResetKeys.length; di++) {
            try { wx.removeStorageSync(devResetKeys[di]); } catch (eDevResetDel) {}
          }
          try { wx.setStorageSync(DEV_SCORE_RESET_KEY, DEV_SCORE_RESET_TOKEN); } catch (eDevResetMark) {}
          try { console.log('[dev-score-reset] 开发者工具测试号本机成绩已归零（仅 IDE，真机不受影响，云端未改动）'); } catch (eDevResetLog) {}
        }
      } catch (eDevReset) {}
      var fb = {
        totalScore: 0, bestScore: 0, runs: 0, totalFood: 0,
        currentStage: 0, unlockedStage: MIN_UNLOCKED_STAGE, pendingPortalStage: -1,
        tutorialSeen: false, tutorialPlayed: false, gateTutorialSeen: false, lastCelebratedUnlockStage: MIN_UNLOCKED_STAGE,
        lastActiveDay: '', tutorialRecapDay: '',
        firstThreeCleared: 0,
        round: 1, pendingRoundTarget: 0,
        roundUnlockBaseScore: 0, roundUnlockRound: 1,
        unlockSystemVersion: 0,
        visitedCities: {}
      };
      var out = fb;
      var stored = null;
      var hadStoredProgress = false;
      try {
        stored = wx.getStorageSync(PROGRESS_KEY);
        hadStoredProgress = !!(stored && typeof stored === 'object');
        if (hadStoredProgress) out = Object.assign({}, fb, stored);
      } catch(e) {}
      out.totalScore = Math.max(0, Math.round(Number(out.totalScore) || 0));
      out.round = Math.max(1, Math.round(Number(out.round) || 1));
      out.lastActiveDay = String(out.lastActiveDay || '');
      out.tutorialRecapDay = String(out.tutorialRecapDay || '');
      out.pendingRoundTarget = Math.max(0, Math.round(Number(out.pendingRoundTarget) || 0));
      if (stored && isFinite(Number(stored.firstThreeCleared))) {
        out.firstThreeCleared = clamp(Math.round(Number(stored.firstThreeCleared) || 0), 0, FIRST_SEQUENCE_FORMAL_COUNT);
      } else if (out.round >= 2) {
        out.firstThreeCleared = FIRST_SEQUENCE_FORMAL_COUNT;
      } else if (hadStoredProgress) {
        var migratedFormalStage = formalStageNumber(clampStageIndex(out.currentStage));
        out.firstThreeCleared = clamp(Math.max(0, migratedFormalStage - 1), 0, FIRST_SEQUENCE_FORMAL_COUNT);
        if (clampStageIndex(out.unlockedStage) > MIN_UNLOCKED_STAGE) out.firstThreeCleared = FIRST_SEQUENCE_FORMAL_COUNT;
      } else {
        out.firstThreeCleared = 0;
      }
      var storedUnlockVersion = Math.round(Number(out.unlockSystemVersion) || 0);
      var storedUnlockedStage = clampStageIndex(Math.max(MIN_UNLOCKED_STAGE, Number(out.unlockedStage) || MIN_UNLOCKED_STAGE));
      var hasMatchingRoundBase = isFinite(Number(out.roundUnlockBaseScore)) &&
        Math.max(1, Math.round(Number(out.roundUnlockRound) || 1)) === out.round;
      var needsProgressResave = !(stored && isFinite(Number(stored.firstThreeCleared)));
      var recoveredPendingRound = false;
      // [v227 · P0] 分数只增不减：读到空 / 读到被写小的旧档，也一律抬回历史最高水位，绝不降级。
      try { if (raiseScoreToHighWater(out)) needsProgressResave = true; } catch (eHwmRaise) {}

      if (out.pendingRoundTarget > out.round) {
        // 末关已经完成但应用在穿越过场中退出：下次启动仍兑现下一轮，
        // 并从该时刻的永久累计总分重新计算新一轮解锁进度。
        out.round = out.pendingRoundTarget;
        out.currentStage = MAIN_STAGE_START;
        out.pendingRoundTarget = 0;
        resetRoundUnlockProgress(out, out.round, out.totalScore);
        recoveredPendingRound = true;
        needsProgressResave = true;
      } else if (storedUnlockVersion !== UNLOCK_SYSTEM_VERSION) {
        // 旧版本迁移：第1轮从 0 分开始；已在第2轮以上的玩家尽量保留当前已解锁关卡，
        // 之后进入下一轮时再正式按本轮起始分数重置。
        if (out.round <= 1) {
          out.roundUnlockBaseScore = 0;
        } else if (!hasMatchingRoundBase) {
          out.roundUnlockBaseScore = Math.max(0, out.totalScore - unlockScoreForStage(storedUnlockedStage));
        }
        out.roundUnlockBaseScore = clamp(Math.round(Number(out.roundUnlockBaseScore) || 0), 0, out.totalScore);
        out.roundUnlockRound = out.round;
        out.unlockedStage = highestStageAllowedByScore(roundUnlockScoreFor(out), out.round);
        out.pendingPortalStage = -1;
        out.unlockSystemVersion = UNLOCK_SYSTEM_VERSION;
        needsProgressResave = true;
      } else if (!hasMatchingRoundBase) {
        // 防御性修复：轮次与解锁基准不一致时，从当前总分开启该轮并重锁第4关以后。
        resetRoundUnlockProgress(out, out.round, out.totalScore);
        out.unlockSystemVersion = UNLOCK_SYSTEM_VERSION;
        needsProgressResave = true;
      } else {
        out.roundUnlockBaseScore = clamp(Math.round(Number(out.roundUnlockBaseScore) || 0), 0, out.totalScore);
        out.roundUnlockRound = out.round;
        out.unlockedStage = clampStageIndex(Math.max(MIN_UNLOCKED_STAGE, Number(out.unlockedStage) || MIN_UNLOCKED_STAGE));
        out.pendingPortalStage = Number(out.pendingPortalStage) >= 0 ? clampStageIndex(out.pendingPortalStage) : -1;
      }

      if (recoveredPendingRound) out.unlockSystemVersion = UNLOCK_SYSTEM_VERSION;
      if (out.tutorialSeen && clampStageIndex(out.currentStage) > out.unlockedStage) out.currentStage = MAIN_STAGE_START;
      if (!isFinite(Number(out.lastCelebratedUnlockStage))) {
        out.lastCelebratedUnlockStage = clampStageIndex(Math.max(
          MIN_UNLOCKED_STAGE,
          Math.min(clampStageIndex(out.currentStage), clampStageIndex(out.unlockedStage))
        ));
      } else {
        out.lastCelebratedUnlockStage = clampStageIndex(Math.max(
          MIN_UNLOCKED_STAGE,
          Math.min(Number(out.lastCelebratedUnlockStage) || MIN_UNLOCKED_STAGE, Number(out.unlockedStage) || MIN_UNLOCKED_STAGE)
        ));
      }
      // 第2轮起所有关卡直接可玩，无需解锁进度。
      if (out.round >= 2) {
        out.unlockedStage = clampStageIndex(STAGES.length - 1);
        out.lastCelebratedUnlockStage = clampStageIndex(STAGES.length - 1);
        out.firstThreeCleared = FIRST_SEQUENCE_FORMAL_COUNT;
      }
      // [v314] 老存档补齐「已到达城市」：图鉴城市相册的彩色判定改用 visitedCities。
      if (!out.visitedCities || typeof out.visitedCities !== 'object') { out.visitedCities = {}; needsProgressResave = true; }
      try { if (backfillVisitedCities(out)) needsProgressResave = true; } catch (eCityBackfill) {}
      // [v316] 开发者工具「分数加一笔」：放在 unlock 判定之后执行，才能用同一条官方门槛函数反推解锁关号。
      //   为什么不改云端：leaderboard_players 的 score 走 _.max 只增不减，本机水位抬上去以后，
      //   真机跑一次自然把云端顶到同一分；直写云库既有风险也没必要。
      try {
        var devBoostAmount = Math.round(Number(DEV_SCORE_BOOST_AMOUNT) || 0);
        if (isDevtools && devBoostAmount !== 0 && wx.getStorageSync(DEV_SCORE_BOOST_KEY) !== DEV_SCORE_BOOST_TOKEN) {
          out.totalScore = Math.max(0, Math.round(Number(out.totalScore) || 0)) + devBoostAmount;
          // 分数到哪就该解锁到哪：复用 highestStageAllowedByScore，不另写第二套规则。
          try {
            var boostedUnlockStage = highestStageAllowedByScore(roundUnlockScoreFor(out), out.round);
            if (boostedUnlockStage > out.unlockedStage) {
              out.unlockedStage = boostedUnlockStage;
              // 一次抬好几关不该连弹解锁庆祝：把「已庆祝水位」同步提到同一格。
              out.lastCelebratedUnlockStage = boostedUnlockStage;
            }
          } catch (eBoostUnlock) {}
          // 水位线立刻同步，否则下次启动 raiseScoreToHighWater 会把进度拉回旧值。
          try { saveScoreHighWater(out.totalScore, out.bestScore); } catch (eBoostHwm) {}
          try { wx.setStorageSync(DEV_SCORE_BOOST_KEY, DEV_SCORE_BOOST_TOKEN); } catch (eBoostMark) {}
          needsProgressResave = true;
          try {
            console.log('[dev-score-boost] totalScore +' + devBoostAmount + ' → ' + out.totalScore +
              '，unlockedStage=' + out.unlockedStage + '（仅 IDE，真机不受影响，云端未改动）');
          } catch (eBoostLog) {}
        }
      } catch (eDevScoreBoost) {}
      if (needsProgressResave) {
        try { wx.setStorageSync(PROGRESS_KEY, out); } catch (ignoreProgressMigrationSave) {}
      }
      return out;
    }
    // —————— [v227 · P0] 分数只增不减：独立「历史最高水位」 ——————
    // 事故背景（用户 2026-12-12 18:56 定为 P0）：版本更新后永久累计分数被清零绝对不可接受，
    //   线上已有大量玩家在玩，成绩必须保持。旧实现里永久累计只存在于 progress 这一个对象里，
    //   一旦被任何来源写小（storage 读到空、暂停续玩档回退、旧档迁移分支），分数就永久变低且无从恢复。
    // 现在加一条与 progress 完全独立的水位线，逻辑是「只增不减」：
    //   ① 每次落盘都把 totalScore / bestScore 的历史最大值记到独立 key；
    //   ② 每次启动加载 progress 后先与水位线取大 —— 任何路径都不可能把分数拉低；
    //   ③ 云端排行榜拉到自己那条时，若云端分更高（本地被清过），反向补回本地与水位线。
    var SCORE_HWM_KEY = 'super_tongue_axi_v50_score_hwm';
    function loadScoreHighWater() {
      try {
        var v = wx.getStorageSync(SCORE_HWM_KEY);
        if (!v || typeof v !== 'object') return { totalScore: 0, bestScore: 0 };
        return {
          totalScore: Math.max(0, Math.round(Number(v.totalScore) || 0)),
          bestScore: Math.max(0, Math.round(Number(v.bestScore) || 0))
        };
      } catch (eHwmRead) { return { totalScore: 0, bestScore: 0 }; }
    }
    function saveScoreHighWater(total, best) {
      try {
        var curHwm = loadScoreHighWater();
        var nextHwm = {
          totalScore: Math.max(curHwm.totalScore, Math.max(0, Math.round(Number(total) || 0))),
          bestScore: Math.max(curHwm.bestScore, Math.max(0, Math.round(Number(best) || 0))),
          at: Date.now()
        };
        wx.setStorageSync(SCORE_HWM_KEY, nextHwm);
        return nextHwm;
      } catch (eHwmWrite) { return null; }
    }
    // 把 target（通常是 progress）抬到不低于水位线；返回是否发生抬升（需要回写）。
    function raiseScoreToHighWater(target) {
      if (!target || typeof target !== 'object') return false;
      var hwm = loadScoreHighWater();
      var changed = false;
      if (hwm.totalScore > Math.max(0, Math.round(Number(target.totalScore) || 0))) { target.totalScore = hwm.totalScore; changed = true; }
      if (hwm.bestScore > Math.max(0, Math.round(Number(target.bestScore) || 0))) { target.bestScore = hwm.bestScore; changed = true; }
      return changed;
    }
    // [v5.9.27] 写盘去重：关卡/进度在过关链路上会被连续 save 多次，内容没变就别写。
    var lastProgressSnap = null;
    // [v235] 合并落盘：过关/结算那一瞬间，一帧里会连着改好几次进度（解锁刷新、榜单同步、最终关存档），
    //   每次 saveProgress 都是一次同步 setStorageSync。开发者工具里单次就是几十~几百 ms 的同步 IPC，
    //   叠 3~4 次正好就是玩家说的「过关卡一秒」。现在统一改成一个待写状态 + 一个 160ms 后的合并落盘，
    //   切后台 / 回首页这种必须确定性的时机再 flushMergedPersist() 立刻写。
    var mergedPersistTimer = null;   // 合并写盘定时器（progress + leaderboard 共用）
    var mergedPersistDepth = 0;      // >0 = 正处于「只排队、不立即写」的窗口
    function flushMergedPersist() {
      if (mergedPersistDepth > 0) { scheduleMergedPersist(160); return; }   // 封锁期不许写，继续排队
      if (mergedPersistTimer !== null) { try { clearTimeout(mergedPersistTimer); } catch (eMpT) {} mergedPersistTimer = null; }
      try { saveProgress(); } catch (eMergedProgress) {}
      try { saveLeaderboard(); } catch (eMergedLeaderboard) {}
    }
    function scheduleMergedPersist(delayMs) {
      if (mergedPersistTimer !== null) return;
      var wait = Math.max(0, Math.round(Number(delayMs) || 0));
      try { mergedPersistTimer = setTimeout(function () { mergedPersistTimer = null; flushMergedPersist(); }, wait); }
      catch (eMergedSetTimer) { mergedPersistTimer = null; }
    }
    function withMergedPersist(fn) {
      mergedPersistDepth += 1;
      try { return fn(); } finally {
        mergedPersistDepth = Math.max(0, mergedPersistDepth - 1);
        if (!mergedPersistDepth) scheduleMergedPersist(160);
      }
    }
    function saveProgress() {
      // [v227 · P0] 先抬水位线再判去重：即使这次 progress 与上次快照相同，也保证最高分被记住。
      try { saveScoreHighWater(progress.totalScore, progress.bestScore); } catch (eHwmSave) {}
      var snap = null;
      try { snap = JSON.stringify(progress); } catch (e0) { snap = null; }
      if (snap !== null && snap === lastProgressSnap) return;
      if (mergedPersistDepth > 0) { scheduleMergedPersist(160); return; }   // [v235] 封锁期：排队合并写，别连做同步落盘
      try { wx.setStorageSync(PROGRESS_KEY, progress); lastProgressSnap = snap; } catch(e) {}
    }
    function markFirstSequenceStageCleared(index) {
      if (currentRoundNumber() !== 1 || FIRST_SEQUENCE_FORMAL_COUNT <= 0) return false;
      var formalNo = formalStageNumber(index);
      var cleared = firstSequenceClearedCount(progress);
      if (formalNo < 1 || formalNo > FIRST_SEQUENCE_FORMAL_COUNT || formalNo !== cleared + 1) return false;
      progress.firstThreeCleared = formalNo;
      saveProgress();
      return true;
    }

    function refreshScoreUnlocks(allowRelock) {
      var scoreStage = highestStageAllowedByScore(currentRoundUnlockScore());
      var before = clampStageIndex(Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE));
      var after = allowRelock ? scoreStage : Math.max(before, scoreStage);
      progress.unlockedStage = clampStageIndex(after);
      progress.roundUnlockRound = currentRoundNumber();
      progress.roundUnlockBaseScore = roundUnlockBaseScoreFor(progress);
      progress.unlockSystemVersion = UNLOCK_SYSTEM_VERSION;
      if (after > before) progress.pendingPortalStage = after;
      if (allowRelock && after < before) progress.pendingPortalStage = -1;
      saveProgress();
      if (after > before && typeof maybeSpawnPortal === 'function') maybeSpawnPortal(true);
      return after;
    }

    function localDayKey(ts) {
      var d = new Date(ts || nowMs());
      return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
    }
    // 每日免费次数的「授额版本」：每次调整 dailyFreePlays 就把这个数字 +1，
    // 让**已经进入当日**的玩家也能立刻拿到新额度。
    // 不加这个的话，改配置当天老存档的 dailyPlays 仍是按旧上限钳制出来的值，
    // 现场表现就是「改成 2 次了但首页还是只给 1 次」。
    var PLAYS_GRANT_VERSION = 2;
    function createEconomyState() {
      return { dayKey: localDayKey(), dailyPlays: DAILY_FREE_PLAYS, recoveredPlay: 0, recoverAt: 0, dailyShareRevives: DAILY_SHARE_REVIVES, dailyAdPlays: DAILY_AD_PLAYS, grantVersion: PLAYS_GRANT_VERSION };
    }
    function sanitizeEconomyState(value) {
      value = value && typeof value === 'object' ? value : {};
      return {
        dayKey: String(value.dayKey || localDayKey()),
        dailyPlays: clamp(Math.round(Number(value.dailyPlays) || 0), 0, DAILY_FREE_PLAYS),
        recoveredPlay: clamp(Math.round(Number(value.recoveredPlay) || 0), 0, 1),
        recoverAt: Math.max(0, Number(value.recoverAt) || 0),
        dailyShareRevives: clamp(Math.round(Number(value.dailyShareRevives) || 0), 0, DAILY_SHARE_REVIVES),
        dailyAdPlays: clamp(Math.round(Number(value.dailyAdPlays) || 0), 0, DAILY_AD_PLAYS),
        grantVersion: Math.max(0, Math.round(Number(value.grantVersion) || 0))
      };
    }
    function loadEconomyState() {
      // 纯净沙盒：今日次数按配置重新发（2 次），不读真实存档。
      if (devFreshMode()) return createEconomyState();
      try {
        var stored = wx.getStorageSync(ECONOMY_KEY);
        if (stored && typeof stored === 'object') return sanitizeEconomyState(stored);
      } catch (e) {}
      return createEconomyState();
    }
    function saveEconomyState() {
      // 纯净沙盒：不写盘，避免把真实次数/冷却存档覆盖成新玩家。
      if (devFreshMode()) return;
      try { wx.setStorageSync(ECONOMY_KEY, economyState); } catch (e) {}
    }
    // 2026-09-29：首页「目前体力」冷却钟持久化——recoverAt=冷却截止时间；0=无冷却。
    function setRecoveryClock(untilMs) {
      economyState.recoverAt = Math.max(0, Math.round(Number(untilMs) || 0));
      saveEconomyState();
    }
    function refreshEconomyState(ts) {
      var t = Number(ts) || nowMs(), changed = false;
      var today = localDayKey(t);
      if (!economyState || economyState.dayKey !== today) {
        economyState = createEconomyState();
        economyState.dayKey = today;
        changed = true;
      }
      // 授额版本变化（即 dailyFreePlays 改过）→ 当天重新授额：
      // 清掉冷却与已攒次数，按新额度发给玩家，避免「改了配置当天还按旧次数跑」。
      if (economyState.grantVersion !== PLAYS_GRANT_VERSION) {
        economyState.dailyPlays = DAILY_FREE_PLAYS;
        economyState.recoveredPlay = 0;
        economyState.recoverAt = 0;
        economyState.grantVersion = PLAYS_GRANT_VERSION;
        changed = true;
      }
      if (changed) saveEconomyState();
      return economyState;
    }
    // 次数归零 → 立刻启动 20 分钟冷却钟。
    // 这是「首页右上角倒计时不动」的根因：原代码只有死亡弹窗那条路径会调 setRecoveryClock，
    // 而 consumePlayEnergy 只减次数、不写入 recoverAt，于是渲染层拿到的 recoverSeconds 一直是 0，
    // 回退到常量 recoveryFullSeconds（1200），显示成静止的 20:00 —— 看起来就像"没启用"。
    function startRecoveryIfNeeded() {
      if (economyState.recoveredPlay > 0) return false;
      if (economyState.dailyPlays > 0) return false;
      var now = nowMs();
      if (economyState.recoverAt > now) return false;
      economyState.recoverAt = now + RECOVERY_MS;
      saveEconomyState();
      return true;
    }
    // 冷却钟推进：到点自动攒 1 次（recoveredPlay 上限就是 1，等价体力制 1 格）。
    // 纯时间戳判断、不用定时器：切后台/杀进程再回来照样按真实时间结算。
    function tickEconomyRecovery() {
      if (!economyState) return;
      // 还有免费次数或已攒够 1 次：不需要冷却，直接返回（不清 recoverAt，
      // 避免和死亡弹窗那条 cooldownUntil 路径互相覆盖；渲染以 availablePlays 优先）。
      if (economyState.recoveredPlay > 0 || economyState.dailyPlays > 0) return;
      var now = nowMs();
      if (!economyState.recoverAt) { economyState.recoverAt = now + RECOVERY_MS; saveEconomyState(); return; }
      if (now >= economyState.recoverAt) {
        economyState.recoveredPlay = 1;
        economyState.recoverAt = 0;
        saveEconomyState();
      }
    }
    function economyView() {
      refreshEconomyState();
      tickEconomyRecovery();
      var now = nowMs();
      var remainMs = economyState.recoverAt > 0 ? Math.max(0, economyState.recoverAt - now) : 0;
      // 兜底：死亡弹窗那条路径写入的冷却钟（rewardDialog.cooldownUntil）也纳入首页倒计时。
      if (remainMs <= 0 && rewardDialog.cooldownUntil > now) remainMs = rewardDialog.cooldownUntil - now;
      var available = economyState.dailyPlays + economyState.recoveredPlay;
      return {
        dailyPlays: economyState.dailyPlays,
        recoveredPlay: economyState.recoveredPlay,
        availablePlays: available,
        recoverAt: economyState.recoverAt,
        // 次数为 0 且冷却走完 → 首页直接绿字「满血复活!」
        recoveryDone: economyState.recoverAt > 0 && now >= economyState.recoverAt,
        recoverSeconds: Math.ceil(remainMs / 1000),
        dailyFreePlays: DAILY_FREE_PLAYS,
        livesPerPlay: LIVES_PER_PLAY,
        dailyShareRevives: economyState.dailyShareRevives,
        dailyShareRevivesMax: DAILY_SHARE_REVIVES,
        dailyAdPlays: economyState.dailyAdPlays,
        dailyAdPlaysMax: DAILY_AD_PLAYS
      };
    }
    function consumePlayEnergy() {
      refreshEconomyState();
      if (economyState.dailyPlays > 0) economyState.dailyPlays -= 1;
      else if (economyState.recoveredPlay > 0) economyState.recoveredPlay = 0;
      else return false;
      saveEconomyState();
      // [v325] 真扣了次数＝玩家主动开了新局，计分板续玩令牌就地作废（与暂停续玩档
      //   「真开新局才丢弃」同口径）。清失败不影响扣次数本身。
      try { clearTallyContinueToken(); } catch (eClrTok) {}
      // 用完之后立即起冷却钟（免费次数与广告次数都消耗光了才起，有额度时不起）。
      startRecoveryIfNeeded();
      return true;
    }
    function grantAdPlay() {
      refreshEconomyState();
      economyState.recoveredPlay = 1;
      economyState.recoverAt = 0;
      saveEconomyState();
      return true;
    }
    // —— 每日福利 / 黄金番薯库存（本地持久化；每日登录 + 每日任务产出，死亡时消耗复活）——
    function createGiftState() {
      return {
        dayKey: localDayKey(), loginClaimedDay: '', tasks: {},
        potatoBank: 0, totalEarned: 0,
        // [v5.9.28] 云端已知余额：最近一次与云端对话时云端的权威数字。
        // 对局中不再打云端，靠它 + 本地余额算净值，结算时一次补平。
        cloudBank: -1,
        // [v224] 未确认流水净额：显示余额 = cloudBank + pendNet（见 giftRecalcBank）。
        //   记账模型重写后，玩家「看完广告/付款解锁」当场记账，云端只在后台幂等确认，
        //   再也不用「等回包 + 比较余额涨没涨」这种会永远判不到账的写法。
        pendNet: 0,
        // 连续登录：streak 为当前连续天数，lastLoginDay 为最近领过的日期，streak7Day 记录最近一次发过 7 天大奖的日期
        loginStreak: 0, lastLoginDay: '', streak7Day: '',
        // [2026-11-15] 累计登入天数（**可不连续**）：皮肤解锁条件用。
        // loginDays 每「打开小游戏的第一个自然日」+1；loginDaysMark 记录最后计入的日期（同一天只算一次）。
        loginDays: 0, loginDaysMark: ''
      };
    }
    function sanitizeGiftState(value) {
      value = value && typeof value === 'object' ? value : {};
      var tasks = value.tasks && typeof value.tasks === 'object' ? value.tasks : {};
      var streakSafe = Math.max(0, Math.round(Number(value.loginStreak) || 0));
      // [2026-11-15] 老存档没有 loginDays 字段：按已有连续登录天数兜底（连续天数一定 ≤ 实际累计天数，
      // 所以这个下界不会凭空多给天数，也不会让老玩家吃亏），并把这些天视为已计入（loginDaysMark 留空，
      // 下一次 markLoginDay 会把当天再算一天，属于正常「今天也算登入」）。
      var hasLoginDays = isFinite(Number(value.loginDays));
      var loginDaysSafe = hasLoginDays ? Math.max(0, Math.round(Number(value.loginDays) || 0))
                                      : Math.max(1, streakSafe);
      var loginDaysMarkSafe = String(value.loginDaysMark || '');
      if (!hasLoginDays && !loginDaysMarkSafe && String(value.lastLoginDay || '')) {
        loginDaysMarkSafe = '';   // 保持空：今天打开会正常 +1
      }
      return {
        dayKey: String(value.dayKey || localDayKey()),
        loginClaimedDay: String(value.loginClaimedDay || ''),
        tasks: {
          play_run: String(tasks.play_run || ''),
          clear_level: String(tasks.clear_level || ''),
          share: String(tasks.share || '')
        },
        potatoBank: Math.max(0, Math.round(Number(value.potatoBank) || 0)),
        totalEarned: Math.max(0, Math.round(Number(value.totalEarned) || 0)),
        cloudBank: isFinite(Number(value.cloudBank)) ? Math.round(Number(value.cloudBank)) : -1,
        pendNet: Math.round(Number(value.pendNet) || 0),
        loginStreak: streakSafe,
        lastLoginDay: String(value.lastLoginDay || ''),
        streak7Day: String(value.streak7Day || ''),
        loginDays: loginDaysSafe,
        loginDaysMark: loginDaysMarkSafe
      };
    }
    function loadGiftState() {
      // 纯净沙盒：番薯从 0 颗、累计登入 0 天、任务记录清空的真正新玩家档（不读真实存档）。
      if (devFreshMode()) return createGiftState();
      try {
        var stored = wx.getStorageSync(GIFT_KEY);
        if (stored && typeof stored === 'object') return sanitizeGiftState(stored);
      } catch (e) {}
      return createGiftState();
    }
    // [v5.9.26] 写盘去重：内容没变就不写。
    // 开发者工具里每个 *Sync 存储调用都是一次同步 IPC（单次数十毫秒），
    // 一次「获得/消耗番薯」原本会写 2~3 次 state + 2~4 次待补队列，
    // 叠加起来就是现场体感的「一有状况就卡顿」。
    var lastGiftStateSnap = null;
    function saveGiftState() {
      // 纯净沙盒：不写盘。此时内存里是「番薯 0 / 累计 0 天」的沙盒值，
      // 一旦落盘就会把你真实的番薯台账镜像和累计登入天数覆盖掉，删开关也救不回来。
      if (devFreshMode()) return;
      var snap = null;
      try { snap = JSON.stringify(giftState); } catch (e0) { snap = null; }
      if (snap !== null && snap === lastGiftStateSnap) return;
      try { wx.setStorageSync(GIFT_KEY, giftState); lastGiftStateSnap = snap; } catch (e) {}
    }
    function refreshGiftState() {
      if (!giftState) giftState = loadGiftState();
      var today = localDayKey();
      // 跨天只需更新 dayKey；登录/任务记录按日期字符串比对，自然失效即为次日可再领。
      if (giftState.dayKey !== today) { giftState.dayKey = today; saveGiftState(); }
      return giftState;
    }
    function goldenPotatoBank() { return refreshGiftState().potatoBank; }
    // —————— [2026-11-15] 累计登入天数（可不连续）——————
    // 用途：皮肤解锁条件（累计 3 天 → 蛛侠 / 累计 7 天 → 蝠侠）。
    // 口径：每个自然日「第一次打开小游戏」计 1 天，同一天多次打开只算一次；
    //       不要求连续，中断后再登录继续累加（与 loginStreak 的连续口径完全分开）。
    // 触发：启动时 + wx.onShow 回到前台时各调一次（跨天挂后台再回来也能计到当天），
    //       函数内部用 loginDaysMark 去重，所以可以放心高频调用。
    function markLoginDay() {
      var g = refreshGiftState();
      var today = localDayKey();
      if (String(g.loginDaysMark || '') === today) return false;
      g.loginDays = Math.max(1, Math.round(Number(g.loginDays) || 0) + 1);
      g.loginDaysMark = today;
      saveGiftState();
      return true;
    }
    function totalLoginDays() { return Math.max(0, Math.round(Number(refreshGiftState().loginDays) || 0)); }
    // —————— [2026-10-31 需求2] 黄金番薯「云端唯一存取」——————
    // 规则：数量只认云端台账（云函数 account + 集合 potato_ledger_v2）：
    //   ① 发放：只走服务端 claim_login / credit_task 入账，本地绝不加数；
    //   ② 消耗：本地先扣只为同步返回保证手感，服务端 spend 带 spendId 原子幂等扣减，回包覆盖本地；
    //   ③ 网络失败：操作进「待补队列」，联网后原样重放（服务端按 openid+日期 / taskId / spendId 幂等），
    //      既不吞奖励，也不凭空多出番薯；
    //   ④ 每次启动 get、回到前台 get、操作回包，全部用服务端数字覆盖本地镜像。
    var GIFT_OPS_KEY = 'super_tongue_axi_v70_gift_ops';
    var giftOpsFlushing = false;
    // [v5.9.28] 番薯相关云调用的「在途计数」。
    // 结算的最后一步是算净值补交，必须先等所有会改余额的请求（claim_login / credit_task）回包，
    // 否则拿旧 cloudBank 去算 net 会多补一笔（重复发番薯）。
    var cloudLedgerInflight = 0;
    function beginCloudLedger() { cloudLedgerInflight += 1; }
    function endCloudLedger() { cloudLedgerInflight = Math.max(0, cloudLedgerInflight - 1); }
    // [v5.9.26] 待补队列改为「内存镜像 + 合并写盘」。
    // 原因：v5.9.25 的预写队列让每次获得/消耗都同步读写 Storage 4~6 次
    // （loadGiftOps=读、saveGiftOps=写、成功后 removeGiftOps=读+写、saveGiftState=写），
    // 而开发者工具里每个 *Sync 存储调用都是同步 IPC，单次事件就能掉 100~300ms 帧，
    // 表现就是「一有状况就卡顿」。现在内存里改、同一个事件循环只落一次盘，
    // 并在 wx.onHide（切后台/被杀前）强制同步落盘，durability 不变。
    var giftOpsCache = null;       // null = 还没从 Storage 读过
    var giftOpsWriteTimer = null;  // 合并写盘定时器
    function readGiftOpsStorage() {
      try {
        var list = wx.getStorageSync(GIFT_OPS_KEY);
        if (Array.isArray(list)) return list.filter(function(op) { return !!(op && typeof op === 'object' && op.action); });
      } catch (e) {}
      return [];
    }
    function writeGiftOpsStorage() {
      giftOpsWriteTimer = null;
      try {
        var list = giftOpsCache || [];
        if (!list.length) wx.removeStorageSync(GIFT_OPS_KEY);
        else wx.setStorageSync(GIFT_OPS_KEY, list.slice(-20));
      } catch (e) {}
    }
    // 立即落盘（切后台 / 队列补交结束 / 需要确定性持久化时调用）
    function flushGiftOpsStorage() {
      if (giftOpsWriteTimer !== null) { try { clearTimeout(giftOpsWriteTimer); } catch (e) {} giftOpsWriteTimer = null; }
      writeGiftOpsStorage();
    }
    function scheduleGiftOpsStorage() {
      if (giftOpsWriteTimer !== null) return;   // 本轮已排队，不重复写
      try {
        giftOpsWriteTimer = setTimeout(writeGiftOpsStorage, 0);
        if (giftOpsWriteTimer === null || giftOpsWriteTimer === undefined) writeGiftOpsStorage();
      } catch (e) { writeGiftOpsStorage(); }
    }
    function loadGiftOps() {
      if (!giftOpsCache) giftOpsCache = readGiftOpsStorage();
      return giftOpsCache;
    }
    function saveGiftOps(list) {
      giftOpsCache = Array.isArray(list) ? list.slice() : [];
      flushGiftOpsStorage();
    }
    function giftOpKey(op) {
      return String(op.action) + '|' + String(op.taskId || '') + '|' + String(op.spendId || '') + '|' + String(op.grantId || '');
    }
    function queueGiftOp(op) {
      if (!op || !op.action) return;
      var list = loadGiftOps();
      var key = giftOpKey(op);
      for (var i = 0; i < list.length; i++) if (giftOpKey(list[i]) === key) return;
      list.push(op);
      scheduleGiftOpsStorage();   // 合并写盘：不在热路径同步写 Storage
      try { giftOpsScheduleRetry(); } catch (eQueueRetry) {}   // [v224] 有待补流水就自己定时重放
    }
    // [v5.9.25] 从待补队列移除已确认落库的条目（按 opKey 精确匹配）。
    // 用途：预写队列（先入队再请求）在收到服务端成功回包后出队，
    // 这样「云调用既不 success 也不 fail」的中断场景（切后台/锁屏/杀进程）也不会丢账。
    function removeGiftOps(keys) {
      if (!keys || !keys.length) return;
      var set = {};
      for (var i = 0; i < keys.length; i++) set[String(keys[i])] = 1;
      var list = loadGiftOps();
      var rest = list.filter(function (item) { return !set[giftOpKey(item)]; });
      if (rest.length === list.length) return;   // 没变就不写盘
      giftOpsCache = rest;
      scheduleGiftOpsStorage();
    }
    // 用服务端回包覆盖本地镜像（唯一存取：数字永远以云端为准）
    // [v224] 云端账本回填：只记「云端确认值」，显示余额一律由 cloudBank + pendNet 算出。
    //   这样任何一次后台确认都不会让数字跳一下（确认前 +1 已算进 pendNet，确认后从 pendNet 扣掉、
    //   同时 cloudBank 涨 1，净显示不变），也彻底消灭了「本地镜像偏高导致判不到账」这一类问题。
    function applyCloudLedger(p, opts) {
      if (!p || typeof p !== 'object') return false;
      var bank = Number(p.potatoBank);
      if (!isFinite(bank)) return false;
      giftState.cloudBank = Math.max(0, Math.round(bank));
      try { giftRecalcBank(); } catch (eRecalc) { giftState.potatoBank = giftState.cloudBank; }
      if (isFinite(Number(p.totalEarned))) giftState.totalEarned = Math.max(0, Math.round(Number(p.totalEarned)));
      saveGiftState();
      refreshMenuStatusPopupBank();
      if (p.code === 'insufficient' && !(opts && opts.silent)) {
        showToastMessage('黄金番薯不足：还有 ' + giftState.potatoBank + ' 颗');
      }
      return p.ok === true;
    }

    // —————— [v224] 流水记账（唯一允许改余额的口径）——————
    // 显示余额 = 云端确认值(cloudBank) + 未确认流水净额(pendNet)。
    //   · 看完广告：pendNet += 1 并立刻给玩家看（本地入账），云端后台幂等确认后再从 pendNet 扣掉；
    //   · 买解锁：pendNet -= 10 并立刻点亮，云端确认扣款后同样从 pendNet 扣回来（云端值同步变低）。
    //   · 任何时刻数字都自洽，不需要「猜这颗到没到」，也就没有「处理中」这种等待态。
    function giftRecalcBank() {
      var g = refreshGiftState();
      var pend = Math.round(Number(g.pendNet) || 0);
      var cloud = Math.round(Number(g.cloudBank));
      // 还没跟云端同步过（cloudBank=-1）：把「显示余额 - 未确认净额」当作云端等效值，避免把 pendNet 算两遍
      if (!isFinite(cloud) || cloud < 0) cloud = Math.max(0, Math.round(Number(g.potatoBank) || 0) - pend);
      g.potatoBank = Math.max(0, cloud + pend);
      return g.potatoBank;
    }
    // 乐观记账：玩家已经完成动作（看完广告 / 点了确认），立刻入账，不等云端。
    function giftOptimisticApply(delta) {
      var g = refreshGiftState();
      var d = Math.round(Number(delta) || 0);
      if (!d) return g.potatoBank;
      g.pendNet = Math.round(Number(g.pendNet) || 0) + d;
      g.potatoBank = Math.max(0, Math.round(Number(g.potatoBank) || 0) + d);
      if (d > 0) g.totalEarned = Math.max(0, Math.round(Number(g.totalEarned) || 0) + d);
      saveGiftState();
      refreshMenuStatusPopupBank();
      return g.potatoBank;
    }
    // 云端确认一笔未确认流水：云端值接管 cloudBank，同时把这笔的增量从 pendNet 扣掉。
    //   幂等：这笔若已不在队列里（被别的路径先确认过），就不再动 pendNet，避免重复扣。
    function giftConfirmPendingOp(op, p) {
      var g = refreshGiftState();
      var d = Math.round(Number(op && op.delta) || 0);
      var key = op ? giftOpKey(op) : '';
      var still = false;
      try {
        var list = loadGiftOps();
        for (var i = 0; i < list.length; i++) { if (giftOpKey(list[i]) === key) { still = true; break; } }
      } catch (eList) { still = false; }
      if (d && still) g.pendNet = Math.round(Number(g.pendNet) || 0) - d;
      var raw = p && Number(p.potatoBank);
      if (isFinite(raw)) g.cloudBank = Math.max(0, Math.round(raw));
      if (p && isFinite(Number(p.totalEarned))) g.totalEarned = Math.max(0, Math.round(Number(p.totalEarned)));
      try { giftRecalcBank(); } catch (eRecalc2) {}
      saveGiftState();
      refreshMenuStatusPopupBank();
      if (key) { try { removeGiftOps([key]); } catch (eDeqConf) {} }
      return g.potatoBank;
    }
    // 有待补流水时每 15s 自己重放一次（幂等）：不依赖任何界面状态，也不阻塞玩家。
    var giftOpsRetryTimer = null;
    function giftOpsScheduleRetry() {
      if (giftOpsRetryTimer !== null) return;
      try {
        if (typeof setTimeout !== 'function') return;
        giftOpsRetryTimer = setTimeout(function () {
          giftOpsRetryTimer = null;
          var more = function () {
            try { if (loadGiftOps().length) giftOpsScheduleRetry(); } catch (eMore) {}
          };
          try { flushGiftOps(more); } catch (eRetryFlush) { more(); }
        }, 15000);
      } catch (eSchRetry) {}
    }
    // 重放待补队列：逐条串行，成功后出队；整条链失败则保留剩余条目等下次机会。
    // ===== [v233] 账本流水「一次请求处理多条」=====
    // 现场证据：[jank] 帧间隔 5309ms scene=score_tally，同屏 [perf] fps=20 upd=0ms draw=0ms
    //   —— 逻辑与绘制都是 0ms，说明不是游戏算得慢，而是主线程被同步通道占住了。
    // 根因：结算时 flushGiftOps 逐条串行发，开发者工具里每条 callFunction 同步阻塞 1~2.6 秒，
    //   一局攒 3 条流水就是 5.3 秒卡顿（真机虽是异步，也会多唤醒两次后台通道）。
    // 处置：能批量的账本流水合并成一次 batch_ops 请求；服务端不认识就本会话回落逐条，绝不丢账。
    var LEDGER_BATCH_ACTIONS = {
      claim_login: 1, credit_task: 1, spend: 1, grant_skin: 1, unlock_skin: 1,
      jieqi_unlock: 1, grant_ad: 1, grant_jieqi_ad: 1, report_bank: 1
    };
    var giftBatchUnsupported = false;
    function isBatchableLedgerOp(op) {
      return !!(op && op.action && Object.prototype.hasOwnProperty.call(LEDGER_BATCH_ACTIONS, String(op.action)));
    }
    function buildLedgerPayload(op) {
      var payload = { action: op.action };
      if (op.taskId) payload.taskId = String(op.taskId);
      if (op.spendId) { payload.spendId = String(op.spendId); payload.count = Math.max(1, Math.round(Number(op.count) || 1)); }
      if (op.grantId) payload.grantId = String(op.grantId);
      if (op.term) { payload.term = Math.max(1, Math.round(Number(op.term) || 0)); payload.mode = String(op.mode || 'buy'); }
      return payload;
    }
    // 单条确认：出队 + 云端确认值回填（批量与逐条两条路径共用，口径完全一致）
    function confirmOneLedgerOp(op, row) {
      try {
        if (op && isFinite(Number(op.delta)) && Math.round(Number(op.delta)) !== 0) giftConfirmPendingOp(op, row);
        else applyCloudLedger(row, { silent: true });
      } catch (eConfirm) { try { applyCloudLedger(row, { silent: true }); } catch (eConfirm2) {} }
      try { removeGiftOps([giftOpKey(op)]); } catch (eDeq) {}
      if (row && row.ok === true && Number(row.granted) > 0 && op && op.action !== 'grant_ad') {
        dailyLoginPopup.pending = true; dailyLoginPopup.active = false;
      }
    }
    // 逐条串行（旧路径 / 服务端不认识批量时的回落路径）：先成功先出队，失败保留剩余队列
    function flushGiftOpsSequential(list, done, doneKeys) {
      var idx = 0;
      var step = function () {
        if (idx >= list.length) { giftOpsFlushing = false; removeGiftOps(doneKeys); done(); return; }
        var op = list[idx++];
        var onOk = function (res) {
          var p = res && res.result ? res.result : res;
          try {
            if (op && isFinite(Number(op.delta)) && Math.round(Number(op.delta)) !== 0) giftConfirmPendingOp(op, p);
            else applyCloudLedger(p, { silent: true });
          } catch (ePendOk) { applyCloudLedger(p, { silent: true }); }
          doneKeys.push(giftOpKey(op));
          removeGiftOps([giftOpKey(op)]);
          if (p && p.ok === true && Number(p.granted) > 0 && op.action !== 'grant_ad') { dailyLoginPopup.pending = true; dailyLoginPopup.active = false; }
          step();
        };
        var onFail = function () { giftOpsFlushing = false; removeGiftOps(doneKeys); done(); };
        try { safeCloudCall({ name: 'account', data: buildLedgerPayload(op), success: onOk, fail: onFail }); }
        catch (e) { onFail(); }
      };
      step();
    }
    function flushGiftOps(cb) {
      var done = function () { if (typeof cb === 'function') { try { cb(); } catch (e) {} } };
      // 纯净沙盒：绝不重放待补队列（启动链 initGiftFromCloud→claimDailyLogin 之后会调到这里，
      // 那条队列里装的是真实账号的历史待补发放/消耗，重放就等于在测试时改真实云端台账）。
      if (devFreshMode()) { done(); return; }
      if (giftOpsFlushing || !giftCloudEnabled() || !giftCloudReady) { done(); return; }
      var list = loadGiftOps();
      if (!list.length) { done(); return; }
      giftOpsFlushing = true;
      // 云调用无回调（网络挂起）时别把队列永久锁死：8 秒后自动解锁，下次再补。
      try { if (typeof setTimeout === 'function') setTimeout(function () { giftOpsFlushing = false; }, 8000); } catch (e) {}
      var doneKeys = [];
      var batchable = [];
      for (var bi = 0; bi < list.length; bi++) if (isBatchableLedgerOp(list[bi])) batchable.push(list[bi]);
      if (!giftBatchUnsupported && batchable.length > 1) {
        var opsPayload = [];
        for (var pi = 0; pi < batchable.length; pi++) opsPayload.push(buildLedgerPayload(batchable[pi]));
        var fallback = function () {
          try { flushGiftOpsSequential(list, done, doneKeys); }
          catch (eFallback) { giftOpsFlushing = false; removeGiftOps(doneKeys); done(); }
        };
        try {
          safeCloudCall({
            name: 'account',
            data: { action: 'batch_ops', ops: opsPayload },
            success: function (res) {
              var rr = res && res.result ? res.result : null;
              if (!rr || rr.batch !== true || !Array.isArray(rr.results)) {
                // 服务端还是旧版（不认识 batch_ops）：本会话不再尝试，直接回落逐条
                try { if (rr && String(rr.errMsg || '').indexOf('unknown action') === 0) giftBatchUnsupported = true; } catch (eUnk) {}
                fallback();
                return;
              }
              for (var i = 0; i < batchable.length; i++) {
                var opB = batchable[i];
                confirmOneLedgerOp(opB, rr.results[i] || {});
                doneKeys.push(giftOpKey(opB));
              }
              giftOpsFlushing = false;
              removeGiftOps(doneKeys);
              done();
            },
            fail: function () {
              // 网络失败：保留队列，下次再补（与逐条路径完全一致）
              giftOpsFlushing = false;
              removeGiftOps(doneKeys);
              done();
            }
          });
          return;
        } catch (eBatchCall) { giftBatchUnsupported = true; }
      }
      flushGiftOpsSequential(list, done, doneKeys);
    }
    function grantGoldenPotato(count, label, silent) {
      count = Math.max(1, Math.round(Number(count) || 1));
      refreshGiftState();
      // 纯净沙盒例外：devFreshMode 下没有云端台账可入账，必须允许本地记账，
      // 否则「每日登录 +2 颗」会被这条拦截掉，番薯永远停在 0（线上玩家无此开关，拦截照旧生效）。
      if (giftCloudEnabled() && !devFreshMode()) {
        // 云端权威：发放必须由服务端台账入账，本地加数只会让镜像高于台账、下次 get 被覆盖。
        try { console.warn('[gift] 云端模式下拦截本地发放 +' + count + '（' + (label || '') + '），请走 claim_login / credit_task'); } catch (e) {}
        return giftState.potatoBank;
      }
      giftState.potatoBank += count;
      giftState.totalEarned += count;
      saveGiftState();
      syncGiftToCloud();
      triggerHaptic('light');
      if (!silent) { playPotatoRewardSound(); showToastMessage((label ? label + '：' : '') + '黄金番薯 +' + count + '（库存 ' + giftState.potatoBank + '）'); }
      return giftState.potatoBank;
    }
    // [v225] 旧版 spendGoldenPotato（只改本地镜像）已并入下方「流水口径」版本，不再重复定义。
    // —————— [v5.9.21] 「口袋番薯」成为唯一货币：显示 / 消耗 / 发放三处口径统一 ——————
    // 背景：旧逻辑里对局内 HUD 显示的是 goldenSkillState.points（每局硬发 1 次），
    // 而玩家口袋里的 potatoBank（如 124 颗）只用于复活与解锁皮肤，两者完全脱钩，
    // 导致「首页 124 颗、进游戏只有 1 颗」的观感 bug。
    // 现口径：
    //   ① 可放次数 skillCharges() = 云端库存 + 本局临时加成（教学关保底/云端不可用兜底）；
    //   ② 消耗优先级：先扣本局临时加成，再花云端库存（spend 带 spendId 幂等）；
    //   ③ 广告/分享/局内拾取/出框奖励统一走 earnGoldenPotato() → 真实入账 +1 颗库存（云端 grant_ad，grantId 幂等）；
    //   ④ 教学关不受影响：仍保底 1 次本地次数，避免 0 库存导致教学卡死。
    function skillCharges() {
      var localBonus = Math.max(0, Math.round(Number(goldenSkillState && goldenSkillState.points) || 0));
      if (isTutorialStage()) return localBonus;           // 教学关：只用本地次数（起始保底 1）
      if (giftCloudEnabled()) return Math.max(0, Math.round(goldenPotatoBank())) + localBonus;
      return localBonus;                                   // 无云端兜底：仅本地次数
    }
    // [v225] 番薯收支统一「流水口径」（唯一允许改余额的写法）：
    //   任何 +1 / -N 都先入待补队列（grantId/spendId 幂等 + 落盘）→ 乐观入账 pendNet；
    //   显示余额永远 = cloudBank（云端确认值） + pendNet（未确认流水净额），
    //   所以中途任何一次云端回填都不会抹掉刚吃到的那颗（旧写法直接改 potatoBank，回填即被重算吞掉）。
    //   沙盒 / 离线构建只走本地账本，不入队、不写云。
    function potatoCloudReady() {
      return !!(giftCloudEnabled() && !devFreshMode() && typeof wx !== "undefined" && wx.cloud && wx.cloud.callFunction);
    }
    function potatoOpId(prefix) {
      return prefix + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    }
    function earnGoldenPotato(label, silent) {
      refreshGiftState();
      var bankNext = Math.max(0, Math.round(Number(giftState.potatoBank) || 0)) + 1;
      var earnedNext = Math.max(0, Math.round(Number(giftState.totalEarned) || 0)) + 1;
      if (!potatoCloudReady()) {
        giftState.potatoBank = bankNext;
        giftState.totalEarned = earnedNext;
        saveGiftState();
        if (!silent) { playPotatoRewardSound(); showToastMessage((label ? label + "：" : "") + "黄金番薯 +1（库存 " + giftState.potatoBank + "）"); }
        return giftState.potatoBank;
      }
      // 先落盘再改显示：极端中断时最差只是数字没跳，云端这颗不会丢。
      try { queueGiftOp({ action: "grant_ad", grantId: potatoOpId("pg"), delta: 1 }); } catch (eQ) {}
      try { giftOptimisticApply(1); }
      catch (eOpt) { giftState.potatoBank = bankNext; giftState.totalEarned = earnedNext; saveGiftState(); }
      if (!silent) { playPotatoRewardSound(); showToastMessage((label ? label + "：" : "") + "黄金番薯 +1（库存 " + giftState.potatoBank + "）"); }
      return giftState.potatoBank;
    }
    function spendGoldenPotato(count) {
      count = Math.max(1, Math.round(Number(count) || 1));
      refreshGiftState();
      if (giftState.potatoBank < count) return false;
      if (!potatoCloudReady()) {
        giftState.potatoBank = Math.max(0, Math.round(Number(giftState.potatoBank) || 0) - count);
        saveGiftState();
        return true;
      }
      // [v225] 扣费同样走流水：乐观扣（pendNet -count）+ 入队；云端确认后只校准 cloudBank。
      //   对局热路径不主动发请求（15s 自驱重放 / 结算 flush 补交），绝不阻塞弹射。
      try { queueGiftOp({ action: "spend", spendId: potatoOpId("ps"), count: count, delta: -count }); } catch (eQS) {}
      try { giftOptimisticApply(-count); }
      catch (eOptS) { giftState.potatoBank = Math.max(0, Math.round(Number(giftState.potatoBank) || 0) - count); saveGiftState(); }
      return true;
    }
    // —————— [v225] 结算同步：只把流水队列补交干净 ——————
    // 旧版用「本地 − 云端净值」补交（本地多→逐颗 grant_ad 最多 5 颗；本地少→一次 spend），
    // 缺点：靠猜、每局封顶 5 颗、还和广告共用每日上限，超出即真丢。
    // 现在全部收支都已入队（幂等 + 落盘），结算只需 flushGiftOps，账自然对齐。
    function syncPotatoBankAtRunEnd(stageLabel, doneCb) {
      var finish = function () { if (typeof doneCb === "function") { try { doneCb(); } catch (e) {} } };
      if (!giftCloudEnabled() || !giftCloudReady) { finish(); return; }
      if (devFreshMode()) { finish(); return; }
      if (typeof wx === "undefined" || !wx.cloud || !wx.cloud.callFunction) { finish(); return; }
      try { flushGiftOps(finish); } catch (eFlushEnd) { finish(); }
    }
    // —————— [v5.9.29] 静默云端队列：过关瞬间一次云调用都不发 ——————
    // 用户最终口径：「过关时不要马上传云端；记分板结算滚动完时同步云端」。
    // 现场证据（v5.9.27 探针）：`[jank] update 5247ms scene=finish_slowmo` —— 过关瞬间连发 3 次
    //   （credit_task clear_level + credit_task play_run + 番薯净值同步），
    //   开发者工具里 wx.cloud.callFunction 是同步阻塞，单次约 1 秒，所以慢动作过场被冻住。
    // 现在：所有番薯/任务的云调用一律入队，只在「计分板滚分结束」或「主菜单」时才执行，
    //   一次只发一条、间隔 1000ms，绝不并发。对局中（playing/paused/death/soul_departure/finish_slowmo）绝不发。
    var silentCloudQueue = [];
    var silentCloudPumpTimer = null;
    var silentCloudBusy = false;

    function silentCloudAllowedNow() {
      // [v5.9.39] 计分板**不再是**同步时机。现场 `[jank] 帧间隔 2660ms scene=score_tally` 证明：
      // 滚分刚结束（tallyComplete=true）就发云调用，而开发者工具里 wx.cloud.callFunction 是
      // 同步阻塞（单次约 1 秒），会把紧随其后的「传送门过渡 / 下一关按钮浮现 / 岛屿收起动画」
      // 整段冻住 —— 用户报的「结算时明显卡顿」就是这里叠上开放域创建一起发作的。
      // 改为：计分板期间一律不发，等玩家真正离场（next_level / menu / leaderboard / game_over）才发。
      // 数据安全由两条兜底保证：
      //   ① 待办留在内存队列里，场景一切换（setScene 末尾会踢一次）立刻 flush；
      //   ② wx.onHide 会把待补队列落盘（super_tongue_axi_v70_gift_ops），
      //      即使玩家在计分板直接强杀，下次启动也会按幂等 ID 补交，不会丢。
      // [v240] unlock_gate / next_level 一并剔除：这两处都是「画面正在动」的现场。
      //   现场证据：解锁门出彩带时 [jank] 帧间隔 4689ms scene=unlock_gate，同屏
      //   [perf] fps=10 upd=0ms draw=1ms —— 逻辑与绘制都是 0ms，主线程被同步云调用占死。
      //   开发者工具里 wx.cloud.callFunction 单次同步阻塞 1~2.6 秒，一次过关要发两条
      //   （gift 批量入账 + 番薯净值对账），叠起来正好把彩带冻住 4 秒以上。
      //   现在只在真正的静止画面（首页 / 榜单 / 结算）发；队列照旧落盘，切后台也不会丢。
      if (scene === 'menu' || scene === 'leaderboard' || scene === 'game_over') return true;
      return false;
    }
    function enqueueSilentCloud(item, delay) {
      if (!item || !item.kind) return;
      // 纯净沙盒：静默云队列（任务发奖 / 番薯净值对账）一律不发，避免测试动作写进真实台账。
      if (devFreshMode()) return;
      var key = item.kind + '|' + String(item.taskId || '') + '|' + String(item.stage || '');
      for (var i = 0; i < silentCloudQueue.length; i++) if (silentCloudQueue[i].key === key) return;
      item.key = key;
      silentCloudQueue.push(item);
      scheduleSilentCloudPump(typeof delay === 'number' ? delay : 1200);
    }
    function scheduleSilentCloudPump(delay) {
      if (silentCloudPumpTimer !== null || silentCloudBusy) return;
      try {
        silentCloudPumpTimer = setTimeout(function () {
          silentCloudPumpTimer = null;
          pumpSilentCloud();
        }, Math.max(0, Math.round(Number(delay) || 0)));
      } catch (e) { silentCloudPumpTimer = null; }
    }
    function pumpSilentCloud() {
      if (silentCloudBusy || !silentCloudQueue.length) return;
      // 还没进到「可静默」的时机（例如还在慢动作过场/计分板）：1 秒后再看。
      // [v5.9.39] 500ms → 1000ms：现在计分板整段都不允许发，重试密度没必要那么高。
      if (!silentCloudAllowedNow()) { scheduleSilentCloudPump(1000); return; }
      // 任务（要改余额）先做，番薯净值对账最后做，顺序反了会把差额算重。
      var pick = -1;
      for (var i = 0; i < silentCloudQueue.length; i++) {
        if (silentCloudQueue[i].kind === 'task') { pick = i; break; }
      }
      if (pick < 0) pick = 0;
      var item = silentCloudQueue.splice(pick, 1)[0];
      silentCloudBusy = true;
      var finished = false;
      var next = function () {
        if (finished) return;
        finished = true;
        silentCloudBusy = false;
        scheduleSilentCloudPump(1000);
      };
      // 云调用挂起（既无 success 也无 fail）时别把队列永久卡死：4 秒兜底推进，真实回包会先到。
      try { setTimeout(next, 4000); } catch (eTimeout) {}
      try { runSilentCloudItem(item, next); } catch (eRun) { next(); }
    }
    function runSilentCloudItem(item, done) {
      if (item.kind === 'task') { sendTaskCreditCloud(item.taskId, item.def, done); return; }
      try {
        flushGiftOps(function () {
          try { syncPotatoBankAtRunEnd(item.stage, done); } catch (e) { done(); }
        });
      } catch (e2) { done(); }
    }
    // 挂在 finishRun：只入队，不在过关瞬间发请求（真正的请求见 pumpSilentCloud）。
    function reportBankOnStageClear(stageLabel) {
      if (!giftCloudEnabled() || !giftCloudReady) return;
      enqueueSilentCloud({ kind: 'bank', stage: String(stageLabel || '') }, 1500);
    }
    // 计算两个 dayKey 是否相差 1 天（用于连续登录判定）
    function dayKeyDiffDays(a, b) {
      var da = Date.parse(String(a || '') + 'T00:00:00');
      var db = Date.parse(String(b || '') + 'T00:00:00');
      if (isNaN(da) || isNaN(db)) return 999;
      return Math.round((db - da) / 86400000);
    }
    // 每日登录奖励：每天首次进入游戏自动发放；连续登录第 7 天额外 +5。
    // 2026-09-29 重构：云端可用时走服务端台账（按 openid+日期幂等，清缓存也无法重复领）；
    // 云端不可用才本地兜底。旧本地发放逻辑是「清缓存刷番薯」漏洞的根源。
    function localClaimDailyLogin(today) {
      // 连续登录天数：昨天领过 → +1；否则从 1 重新计
      var diff = dayKeyDiffDays(giftState.lastLoginDay, today);
      giftState.loginStreak = (diff === 1) ? (giftState.loginStreak + 1) : 1;
      giftState.lastLoginDay = today;

      var streak = giftState.loginStreak;
      // 连续满 7 天的大奖：每连续 7 天发一次（第 7、14、21… 天各发一次），每日只发一次
      var hitStreak7 = streak >= 7 && (streak % 7 === 0) && giftState.streak7Day !== today;
      if (hitStreak7) giftState.streak7Day = today;
      saveGiftState();

      // 登录奖励不使用 wx.showToast，避免玩家快速进入关卡时原生提示残留遮挡画面。
      grantGoldenPotato(DAILY_LOGIN_REWARD, '每日登录奖励（连续 ' + streak + ' 天）', true);
      if (hitStreak7) grantGoldenPotato(STREAK7_BONUS, '连续登录 ' + streak + ' 天大奖', true);
      dailyLoginPopup.pending = true;
      dailyLoginPopup.active = false;
      syncGiftToCloud();
    }
    function claimDailyLogin(cb) {
      var done2 = function () { if (typeof cb === 'function') { try { cb(); } catch (e) {} } };
      refreshGiftState();
      var today = localDayKey();
      // 纯净沙盒：每日登录奖励只在本地发放（沙盒番薯从 0 起，当日 +2），绝不写云端台账。
      // 这样「0 颗起步 + 每天赠送 2 颗」能反复演示，且不影响本机真实账号。
      if (devFreshMode()) {
        if (giftState.loginClaimedDay === today) { done2(); return false; }
        giftState.loginClaimedDay = today;
        localClaimDailyLogin(today);
        done2();
        return true;
      }
      if (giftState.loginClaimedDay === today) { done2(); return false; }
      // 本会话先行占位，防止异步期间重复触发
      giftState.loginClaimedDay = today;
      saveGiftState();
      if (giftCloudEnabled() && !giftCloudReady) {
        // 云端可用但同步链还没跑完：先排队，等 get 完成后 flushGiftOps 统一补交（服务端幂等）。
        giftState.loginClaimedDay = '';
        saveGiftState();
        queueGiftOp({ action: 'claim_login', at: Date.now() });
        done2();
        return true;
      }
      if (giftCloudEnabled() && typeof wx !== 'undefined' && wx.cloud && wx.cloud.callFunction) {
        beginCloudLedger();
        try {
          safeCloudCall({
            name: 'account',
            data: { action: 'claim_login' },
            complete: endCloudLedger,
            success: function(res) {
              var p = res && res.result ? res.result : res;
              if (p && p.ok === true) {
                // 服务端为权威台账：直接覆盖本地镜像（绝不再取 Math.max，
                // 否则本地测试期污染值永远赢过云端 → 51/52 颗反复出现）
                giftState.potatoBank = Math.max(0, Math.round(Number(p.potatoBank) || 0));
                giftState.cloudBank = giftState.potatoBank;   // [v5.9.28] 回包即云端已知值
                giftState.totalEarned = Math.max(0, Math.round(Number(p.totalEarned) || 0));
                giftState.loginStreak = Math.max(1, Math.round(Number(p.streak) || 1));
                giftState.lastLoginDay = today;
                if (p.hit7) giftState.streak7Day = today;
                saveGiftState();
                clearPendingGiftSync();
                if (Number(p.granted) > 0) {
                  playPotatoRewardSound();   // [v334] 登录奖励到账音
                  dailyLoginPopup.pending = true;
                  dailyLoginPopup.active = false;
                }
                refreshMenuStatusPopupBank();
              } else {
                // [2026-10-31 需求2] 云端台账是唯一存取源：非 ok（多为 account 云函数旧版）绝不本地加数，
                // 撤销本会话占位 + 入待补队列，等云函数就绪后由服务端幂等补发。
                try { console.warn('[gift] account.claim_login 返回非 ok，已入待补队列：' + JSON.stringify(p)); } catch (e) {}
                giftState.loginClaimedDay = '';
                saveGiftState();
                queueGiftOp({ action: 'claim_login', at: Date.now() });
              }
              done2();
            },
            fail: function(err) {
              // [2026-10-31 需求2] 网络失败不本地发、不吞奖励：入队重放（服务端按 openid+上海日期幂等）。
              try { console.warn('[gift] account.claim_login 调用失败，已入待补队列：' + ' ' + (err && err.errMsg ? err.errMsg : err)); } catch (e) {}
              giftState.loginClaimedDay = '';
              saveGiftState();
              queueGiftOp({ action: 'claim_login', at: Date.now() });
              done2();
            }
          });
        } catch (e) {
          giftState.loginClaimedDay = '';
          saveGiftState();
          queueGiftOp({ action: 'claim_login', at: Date.now() });
          done2();
        }
        return true;
      }
      // 云端完全不可用（无 wx.cloud 的离线构建 / 开发者工具未连环境）才走本地账本。
      localClaimDailyLogin(today);
      done2();
      return true;
    }
    // 每日任务：完成即发（每天每个任务限 1 次，次日自动重置）
    // [v225] 用户 2026-12-12 定案：完成 1 局游戏 / 通关 1 个关卡 两项删除，不再发番薯。
    var DAILY_TASKS = [
      { id: 'share', label: '分享给好友 1 次', reward: 1 },
      // [2026-12-08 游戏圈推荐] 完成推荐 → 原服务端定价 10 颗；[v326] 用户 2026-12-14 定案降到 5 颗
      //   （10 颗≈2.5 次复活，远超登录奖励 +2，占比失衡）。金额以服务端白名单为准，此处仅本地展示/沙盒兜底。
      { id: 'game_recommend', label: '推荐游戏给朋友', reward: 5 }
    ];
    // [v5.9.29] 任务领取的「云调用」单独抽出来：过关时只入队，真正发请求交给静默队列。
    // 调用方：① creditDailyTask（deferred=false，主菜单/分享等非过场时机）；
    //        ② runSilentCloudItem（kind='task'，计分板出完分之后逐条发）。
    function sendTaskCreditCloud(taskId, def, done) {
      var finish = function () { if (typeof done === 'function') { try { done(); } catch (eDone) {} } };
      var op = { action: 'credit_task', taskId: taskId, at: Date.now() };
      if (!giftCloudEnabled() || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) { finish(); return; }
      beginCloudLedger();
      try {
        safeCloudCall({
          name: 'account',
          data: { action: 'credit_task', taskId: taskId },
          complete: function () { endCloudLedger(); finish(); },
          success: function(res) {
            var p = res && res.result ? res.result : res;
            if (p && p.ok === true) {
              removeGiftOps([giftOpKey(op)]);   // 已落库，撤掉待补占位
              // 服务端为权威台账：直接覆盖本地镜像
              giftState.potatoBank = Math.max(0, Math.round(Number(p.potatoBank) || 0));
              giftState.cloudBank = giftState.potatoBank;   // [v5.9.28] 任务回包同样是云端已知值
              giftState.totalEarned = Math.max(0, Math.round(Number(p.totalEarned) || 0));
              saveGiftState();
              clearPendingGiftSync();
              if (Number(p.granted) > 0) {
                playPotatoRewardSound();   // [v334] 任务奖励到账音
                // 2026-10-10：过关任务改结算飘字（用户指定文案，两行），其余任务保留 Toast。
                if (taskId === 'play_run') activatePlayRewardBanner();
                else showToastMessage('任务完成 · ' + (def && def.label || taskId) + '：黄金番薯 +' + p.granted + '（库存 ' + giftState.potatoBank + '）');
                refreshMenuStatusPopupBank();
              }
            } else {
              // [2026-10-31 需求2] 云端非 ok：撤销今日占位 + 入待补队列（服务端按 taskId+日期幂等）。
              try { console.warn('[gift] account.credit_task 返回非 ok，已入待补队列：' + JSON.stringify(p)); } catch (e) {}
              giftState.tasks[taskId] = '';
              saveGiftState();
              queueGiftOp(op);
            }
          },
          fail: function() {
            // [2026-10-31 需求2] 网络失败：不本地加数、不吞奖励，入队等联网补发。
            giftState.tasks[taskId] = '';
            saveGiftState();
            queueGiftOp(op);
          }
        });
      } catch (e) {
        giftState.tasks[taskId] = '';
        saveGiftState();
        queueGiftOp(op);
        finish();
      }
    }
    function creditDailyTask(taskId, opts) {
      var deferred = !!(opts && opts.deferred);
      var def = null;
      for (var i = 0; i < DAILY_TASKS.length; i++) { if (DAILY_TASKS[i].id === taskId) { def = DAILY_TASKS[i]; break; } }
      if (!def) return false;
      refreshGiftState();
      var today = localDayKey();
      if (giftState.tasks[taskId] === today) return false; // 今日已完成
      // 本会话先行占位，防止异步期间重复触发
      giftState.tasks[taskId] = today;
      saveGiftState();
      // 纯净沙盒：任务奖励只在本地发放，不入队、不写云端台账。
      if (devFreshMode()) {
        if (taskId === 'play_run') { grantGoldenPotato(Math.max(1, def.reward), '', true); activatePlayRewardBanner(); }
        else grantGoldenPotato(Math.max(1, def.reward), '任务完成 · ' + def.label);
        return true;
      }
      // 2026-09-29 v2：云端可用走服务端台账（openid+taskId+日期幂等，清缓存也刷不了）。
      // [2026-10-31 需求2] 云端可用时绝不本地加数：同步链未就绪 → 入队等补交。
      if (giftCloudEnabled() && !giftCloudReady) {
        giftState.tasks[taskId] = '';
        saveGiftState();
        queueGiftOp({ action: 'credit_task', taskId: taskId, at: Date.now() });
        return true;
      }
      if (giftCloudEnabled() && typeof wx !== 'undefined' && wx.cloud && wx.cloud.callFunction) {
        if (deferred) {
          // [v5.9.29] 过关/阵亡瞬间绝不发请求：先写待补占位（durability 不变），
          // 请求交给静默队列，在「计分板出完分」或「主菜单」时逐条发。
          queueGiftOp({ action: 'credit_task', taskId: taskId, at: Date.now() });
          enqueueSilentCloud({ kind: 'task', taskId: taskId, def: def }, 1500);
          return true;
        }
        sendTaskCreditCloud(taskId, def, null);
        return true;
      }
      // 云端完全不可用（离线构建 / 未连环境）才走本地账本。
      if (taskId === 'play_run') { grantGoldenPotato(Math.max(1, def.reward), '', true); activatePlayRewardBanner(); }
      else grantGoldenPotato(Math.max(1, def.reward), '任务完成 · ' + def.label);
      return true;
    }
    var giftState = null;

    function cloneOwnedSkins(owned) {
      // 2026-10-10 修正：白名单改为按 SKIN_DEFS 动态生成 —— 旧硬编码 {classic,spider,bat,potato}
      // 不含 bainiangzi/xiaoqing，loadSkinState→sanitize 时会把存档里的蛇娘 owned 剔掉，
      // 导致 equipped 被强制回退 classic（线下网页版 shim 每次重置存档，必现）。
      var out = {};
      for (var i = 0; i < SKIN_DEFS.length; i++) out[SKIN_DEFS[i].id] = false;
      owned = owned && typeof owned === 'object' ? owned : {};
      for (var key in out) if (Object.prototype.hasOwnProperty.call(owned, key)) out[key] = !!owned[key] || key === 'classic';
      if (SKIN_TEST_UNLOCK_ALL) for (var k2 in out) out[k2] = true;
      out.classic = true;
      return out;
    }
    // [2026-11-15] 皮肤发放版本：用于「已解锁保持原状态」的一次性迁移。
    // 背景：2026-10-31 起 SKIN_TEST_UNLOCK_ALL=true，所有打开过的玩家的皮肤面板都是全开状态。
    // 现在改为正式条件（累计登入 3/7 天 + 番薯购买），若不迁移，老玩家刚解锁的皮肤会被当场收回。
    // 迁移规则：存档里没有 skinGrantVersion ⇒ 视为测试期老存档 ⇒ 把当时「全部可用」的 owned 原样固化。
    //            之后不再迁移，新建档（新玩家）只拥有 classic，走新条件。
    var SKIN_GRANT_VERSION = 1;
    // 本地沙盒开关 DEV_FRESH_KEY / devFreshMode() 已上提到文件顶部 KEY 区（避免依赖 var 赋值顺序）。
    function devFreshSkinState() {
      var fresh = createSkinState();
      fresh.owned = cloneOwnedSkins({ classic: true });
      fresh.equipped = 'classic';
      return fresh;
    }
    function createSkinState() {
      return {
        equipped: 'classic',
        owned: cloneOwnedSkins({ classic: true }),
        unlockedAt: {},
        skinGrantVersion: SKIN_GRANT_VERSION
      };
    }
    function sanitizeSkinState(value) {
      value = value && typeof value === 'object' ? value : {};
      var out = createSkinState();
      out.equipped = String(value.equipped || 'classic');
      out.owned = cloneOwnedSkins(value.owned);
      out.unlockedAt = value.unlockedAt && typeof value.unlockedAt === 'object' ? clone(value.unlockedAt) : {};
      // 旧存档（测试期全开期间玩过）→ 保留当时已可用的全部皮肤，绝不收回。
      // [2026-11-15 修 BUG] 必须「确实带 owned 记录」才算老存档：之前只判 skinGrantVersion 缺失，
      // 于是 `{}` 这类残缺存档（含调试命令手动写入的对象）被当成测试期老存档 → 三个皮肤全部白送，
      // 用户实测「新号也能直接穿蛛侠/蝠侠/薯王」。新玩家/残缺档应保持只拥有 classic。
      var hasOwnedTrace = !!value.owned && typeof value.owned === 'object'
        && Object.keys(value.owned).length > 0;
      if (!isFinite(Number(value.skinGrantVersion)) && hasOwnedTrace) {
        for (var gk in out.owned) out.owned[gk] = true;
        out.unlockedAt = out.unlockedAt || {};
        // 只给「确实拥有」的皮肤补时间戳：旧写法对全部 SKIN_DEFS 都写，会把未拥有的蛇娘也记成已解锁时刻。
        for (var gk2 in out.owned) if (out.owned[gk2] && !out.unlockedAt[gk2]) out.unlockedAt[gk2] = nowMs();
      }
      out.skinGrantVersion = SKIN_GRANT_VERSION;
      if (!out.owned[out.equipped]) out.equipped = 'classic';
      return out;
    }
    function loadSkinState() {
      // 本地测试开关优先：置了 super_tongue_axi_dev_fresh='1' 就一直是新玩家皮肤态，不读存档也不迁移。
      if (devFreshMode()) return devFreshSkinState();
      try {
        var stored = wx.getStorageSync(SKIN_KEY);
        if (stored && typeof stored === 'object') return sanitizeSkinState(stored);
      } catch (e) {}
      return createSkinState();
    }
    // [2026-11-15] 纯净新玩家模式下**不写盘**：此时内存里是强制初始态，一旦落盘就会把本机真实的
    // 皮肤存档（历史解锁记录）覆盖成「只有 classic」，删掉测试开关也救不回来。线上玩家无此开关，行为不变。
    function saveSkinState() {
      if (devFreshMode()) return;
      try { wx.setStorageSync(SKIN_KEY, skinState); } catch (e) {}
    }
    function getSkinDef(id) {
      id = String(id || 'classic');
      for (var i = 0; i < SKIN_DEFS.length; i++) if (SKIN_DEFS[i].id === id) return SKIN_DEFS[i];
      return SKIN_DEFS[0];
    }
    function activeSkinId() {
      if (!skinState || !skinState.owned || !skinState.owned[skinState.equipped]) return 'classic';
      if (isSkinEventLocked(skinState.equipped)) return 'classic';   // [现场限定] 曾穿过的蛇娘自动回退经典阿蜥
      return String(skinState.equipped || 'classic');
    }
    function activeSkinDef() { return getSkinDef(activeSkinId()); }
    function currentSpriteManifest() {
      var skinId = activeSkinId();
      if (skinSpriteManifests[skinId]) return skinSpriteManifests[skinId];
      return sprite.manifest || {};
    }
    function ownSkin(id) {
      id = String(id || 'classic');
      return !!(skinState && skinState.owned && skinState.owned[id]);
    }
    // [2026-11-16] 「现场曾扫码过」判定（小青组合解锁条件之一）。
    //   双证据：① 本地 storage 标记（confirm_start 成功后由 game.js 落盘）；
    //          ② 已拥有白娘子（cloud venue_grant 只可能来自杭州现场扫码，且已回填 skinState.owned）。
    //   任一成立即视为已扫码；不新增云端字段、不改任何云函数。
    var VENUE_SCAN_KEY = 'super_tongue_axi_venue_scan_done';
    // 注意：标记与待弹奖励都由 game.js 在 confirm_start 成功回调里直接落盘（那时 core 还没加载），
    //   core 只负责读（见 loadVenueReward）。此处不再提供写入函数，避免两套口径各写一份。
    function hasVenueScanDone() {
      if (ownSkin('bainiangzi')) return true;
      try {
        var v = wx.getStorageSync(VENUE_SCAN_KEY);
        if (v && (typeof v === 'object' || typeof v === 'number')) return true;
      } catch (e) {}
      return false;
    }
    function isSpiderSkinActive() { return activeSkinId() === 'spider'; }
    function isBatSkinActive() { return activeSkinId() === 'bat'; }
    function isPotatoSkinActive() { return activeSkinId() === 'potato'; }
    function isBainiangziSkinActive() { return activeSkinId() === 'bainiangzi'; }
    function isXiaoqingSkinActive() { return activeSkinId() === 'xiaoqing'; }
    // [v324] 蛇娘「脚下白云」特效已整体删除（用户实测云雾会涌到头部），isSnakeMaidSkinActive 随之移除。
    // 2026-10-05：移除「蛇娘首鸦掉头」行为，乌鸦恢复正常（不再为白娘子/小青让路）。
    function isPotatoPhaseActive() {
      return isPotatoSkinActive() && player && (Number(player.fartBoostTimer) || 0) > 0;
    }
    // 2026-10-05 新增：薯王被动能力「黄金番薯磁力吸附」。
    // 薯王靠近黄金番薯（距离 ≤ 一个身长）时，黄金番薯自动被磁力拉向薯王并拾取。
    var POTATO_MAGNET_RADIUS = 110;   // 磁力半径 = 一个身长（玩家绘制身长约 108px，留 2px 余量）
    var POTATO_MAGNET_SPEED = 560;    // 吸附最大速度 px/s（范围内越近越快，d→0 时满速）
    function isPotatoMagnetActive() {
      return isPotatoSkinActive() && scene === 'playing';
    }
    function updatePotatoMagnet(motionDt) {
      if (!isPotatoMagnetActive()) return;
      var R = POTATO_MAGNET_RADIUS;
      var list = querySpatial('foods', player.x - R, player.x + R, spatialMagnetQuery);
      for (var i = 0; i < list.length; i++) {
        var f = list[i];
        if (!f || f.collected) continue;
        if (!(f.skillItem || f.kind === 'golden_sweet_potato')) continue; // 仅黄金番薯被吸附
        f.magnetized = false;
        var fx = f.x, fy = f.y + Math.sin(nowSec() * 4 + f.x * 0.01) * 4;
        var dx = player.x - fx, dy = player.y - fy;
        var d = Math.hypot(dx, dy);
        if (d > R || d < 0.001) continue;
        // 范围内：朝薯王拉（越近越快），把它吸到身上后由拾取循环收掉
        var step = Math.min(d, POTATO_MAGNET_SPEED * (1 - d / R) * motionDt);
        f.x += dx / d * step;
        f.y += dy / d * step;
        f.magnetized = true;
      }
    }
    // 2026-10-10 蝠侠能力「滑翔」：**只有「连击滑翔」一种触发方式**（旧的「飞出画面上缘→下降回中部自动起跳」已删除）。
    // 触发：连击(连续按两下)，第1下按住结束时没挂到锚点 → 武装；连击窗口内按住第2下 → 滑翔 2s。
    // 结束：滑翔中松开按钮 → 立刻恢复正常；或 2s 到点自动恢复正常。
    var batComboGlide = { armed: false, armedAt: 0, active: false, timer: 0, duration: 2 };
    var BAT_COMBO_GLIDE_WINDOW = 0.6; // 连击窗口(秒)：第1下松手后，第2下须在此窗口内按下才算连击
    function isBatGlideActive() {
      return isBatSkinActive() && scene === 'playing' && !isSnakeFormActive()
        && player && player.attachIndex === null && (Number(player.gliding) || 0) > 0;
    }
    // 2026-10-10 用户要求：滑翔要「往前飞、只微微下降(约5度)」，不能像自由落体。
    // 下降速度不再写死，而是由前进速度 × tan(下滑角) 推出——改角度即可改陡缓，二者永远自洽。
    var BAT_GLIDE_FORWARD = 225;   // 滑翔前进速度 px/s（主要向前飞）
    var BAT_GLIDE_ANGLE = 5;       // 下滑角（度）：5° ≈ 微微下降
    var BAT_GLIDE_DESCENT = BAT_GLIDE_FORWARD * Math.tan(BAT_GLIDE_ANGLE * Math.PI / 180); // ≈19.7 px/s
    var BAT_GLIDE_FLAP = BAT_GLIDE_DESCENT * 0.18; // 扇翅起伏幅度（跟着下降速率缩放，避免大过下降量本身）
    var BAT_GLIDE_TURN = 2.6;      // 速度趋近平滑系数（越大越快进入滑翔态）
    function updateBatGlide(dt, motionDt) {
      if (!player) return;
      // 非蝠侠皮肤 / 非玩法 / 变蛇 → 清状态
      if (!isBatSkinActive() || scene !== 'playing' || isSnakeFormActive()) {
        player.gliding = 0; player.glideArmed = 0; batComboGlide.active = false; return;
      }
      // 连击滑翔：2s 计时，到点自动恢复正常（清滑翔态，物理交回正常）。
      if (batComboGlide.active) {
        batComboGlide.timer += dt;
        if (batComboGlide.timer >= batComboGlide.duration) { finishBatComboGlide(); return; }
      }
      // 挂上锚点（使用舌头）→ 立即恢复正常摆荡，滑翔结束
      if (player.attachIndex !== null) { player.gliding = 0; player.glideArmed = 0; batComboGlide.active = false; return; }

      if (!player.gliding) return;             // 未进入滑翔（滑翔只能由连击触发）：走正常物理

      // ⚠️ 2026-10-10 BUG 修复：必须**扣回本帧重力**，否则滑翔永远降不下来。
      // update() 里顺序是 `player.vy += GRAVITY*gravityScale*dt` 先、`updateBatGlide()` 后，
      // 而 GRAVITY=1400 → 每帧注入 23.33 px/s。旧写法只做「软回拉」
      // `vy += (targetVy - vy) * TURN*dt`（TURN*dt≈0.043，每帧仅回拉误差的 4.3%），
      // 稳态时误差被锁死在 GRAVITY*dt/(TURN*dt) = 538 px/s —— 目标 19.7 实际却是 526，
      // 真实下滑角 67°（自由落体级），用户反馈「降太快」正是此 bug。
      // 扣回重力后回拉才真正生效：实测稳态 19.4 px/s ≈ 目标 5°（见 _sim_glide2.js 方案B）。
      player.vy -= GRAVITY * (isUnderwaterAt(player.y)
        ? Math.max(0.05, Number(runtimeLevel.gravityScale) || 0.38) : 1) * dt;
      // 微微下降：把 vy 平滑压到「前进速度对应的 5° 下滑率」（带轻微正弦起伏，像扇翅）
      var flap = Math.sin(player.animTime * 9) * BAT_GLIDE_FLAP;
      var targetVy = BAT_GLIDE_DESCENT + flap;
      player.vy += (targetVy - player.vy) * Math.min(1, BAT_GLIDE_TURN * dt);
      // 往前飞：沿当前朝向（faceDir）平滑拉到滑翔前进速率。
      // 不固定推向 +x：否则原本向左运动的玩家会被瞬间拽向右、脸也翻转，手感突兀。
      // faceDir 由上一帧 vx 推导（faceDir = vx >= -12 ? 1 : -1），且画速度线也用它，方向天然一致。
      var glideDir = (Number(player.faceDir) || 1) >= 0 ? 1 : -1;
      player.vx += (BAT_GLIDE_FORWARD * glideDir - player.vx) * Math.min(1, BAT_GLIDE_TURN * dt);
      player.mouthOpen = Math.max(player.mouthOpen, 0.35);
    }

    // —— 蝠侠·连击滑翔（2026-10-10）——
    // 触发：连击(连续按两下)。第1下按住结束时若没挂到锚点 → 武装；连击窗口内按住第2下 → 启动 2s 滑翔。
    // 表现：用过关时的飞行图片（蝠侠 victory/空中滑翔同用 drawGlideFrame 展翼图），往前飞+5°微微下降，到点自动恢复正常。
    // 结束：滑翔中松开按钮 → 立刻 finishBatComboGlide()（见 handleRelease）。
    function armBatComboGlide() {
      batComboGlide.armed = true;
      batComboGlide.armedAt = nowMs();
    }
    function disarmBatComboGlide() {
      batComboGlide.armed = false;
      batComboGlide.armedAt = 0;
    }
    // 连击是否成立：已武装 + 未超窗口 + 当前蝠侠/玩法/空中(未挂锚点)。
    function batComboGlideArmed() {
      if (!batComboGlide.armed) return false;
      if (nowMs() - batComboGlide.armedAt > BAT_COMBO_GLIDE_WINDOW * 1000) { disarmBatComboGlide(); return false; }
      if (!isBatSkinActive() || scene !== 'playing' || isSnakeFormActive()) return false;
      if (!player || player.attachIndex !== null) return false;
      if (Number(player.gliding) > 0) return false;   // 已在滑翔中不重复触发
      return true;
    }
    function startBatComboGlide() {
      if (!player) return false;
      batComboGlide.active = true;
      batComboGlide.timer = 0;
      batComboGlide.armed = false;
      batComboGlide.armedAt = 0;
      player.gliding = 1;
      player.glideArmed = 0;
      player.vy = Math.min(Number(player.vy) || 0, -8);    // 给一点点上扬初速，立刻有「展翼腾起」感（不能大：下滑率只有 ~19.7）
      player.pressOpenTimer = 999;                        // 滑翔期间挂住吐舌计时：本按不再自动挂锚点
      player.mouthOpen = Math.max(Number(player.mouthOpen) || 0, 0.35);
      try { playTongueSound('attach'); } catch (e) {}
      triggerHaptic('light');
      return true;
    }
    // 滑翔计时到点 → 自动恢复正常（清滑翔，交给正常物理；本按若仍按住也不会再挂锚，需松手重按）。
    function finishBatComboGlide() {
      if (!batComboGlide.active && !player) return;
      batComboGlide.active = false;
      batComboGlide.timer = 0;
      if (player) { player.gliding = 0; player.glideArmed = 0; }
    }
    // —— 皮肤能力：把「会被皮肤改写的规则」集中在这里，避免在多处散落 if (skin === ...) ——
    // 2026-10-01：白娘子「水波牵引」/ 小青「青影疾走」已替换为「水漫金山」/「超级贪吃」，
    // 这两条被动加成随之取消（不再有皮肤改写拾取半径与悬挂时长）。
    function foodPickupBonus() { return 0; }
    function tongueFailSeconds() { return TONGUE_FAIL_SECONDS; }
    function comboWindowSeconds() { return COMBO_WINDOW_SECONDS; }
    // 白娘子·水漫金山：本关是否还有「落地不死」的喷泉机会。
    function hasFloodFountain() { return isBainiangziSkinActive() && !floodFountainUsed; }
    // 小青·超级贪吃：长按锚定时自动连吃附近食物。
    function greedyTongueActive() { return isXiaoqingSkinActive(); }
    // —— 关卡判定：杭州关统一用 cityId，别靠中文名或序号字面量 ——
    function currentCityId() { return String((runtimeLevel && runtimeLevel.cityId) || ''); }
    // 2026-12-07 广州关食物放大 1.32 倍：拾取/命中/索引半径统一按此系数放大，和渲染侧对齐。
    // 其他关恒为 1，判定完全不变。
    function foodHitScale() { return currentCityId() === 'guangzhou' ? 1.32 : 1; }
    function isHangzhouStage() { return currentCityId() === 'hangzhou'; }
    function isSnakeFormActive() { return !!(snakeForm && snakeForm.active); }
    // 变蛇条件（2026-10-10 放宽：不再限杭州关 —— 用户要求蛇娘皮肤在任何关卡吃到雄黄酒都能变蛇）：
    // 穿戴白娘子/小青 + 非教学关 + 吃到雄黄酒。
    function canTransformSnake() { return !isTutorialStage() && (isBainiangziSkinActive() || isXiaoqingSkinActive()); }
    function snakeKindForSkin() { return isXiaoqingSkinActive() ? 'qing' : 'bai'; }
    function markSkinUnlocked(id) {
      if (isSkinEventLocked(id)) return false;                       // [现场限定] 不入账
      if (!skinState.owned[id]) {
        skinState.owned[id] = true;
        skinState.unlockedAt[id] = nowMs();
        saveSkinState();
      }
      return true;
    }
    function equipSkin(id) {
      id = String(id || 'classic');
      if (isSkinEventLocked(id)) return false;                       // [现场限定] 禁止穿戴
      if (!ownSkin(id)) return false;
      skinState.equipped = id;
      saveSkinState();
      ensureSkinArt(id);   // 切到有专属美术的皮肤时立刻开始解码，避免游戏内出现空档
      return true;
    }
    // —— 「无条件开放」的皮肤补进 owned（2026-09-30 修复「白娘子/小青无法穿戴」）——
    // 背景：unlock.type === 'free' 只影响 getSkinRequirementStatus 的文案，
    // 并不会让皮肤落进 skinState.owned。于是面板按钮按 selected.owned 判断会画成灰色
    // （render 里 `selected.owned ? 金色 : rgba(255,255,255,.13)`），
    // 且 triggerSkinCardAction 走 'equip' → equipSkin() 因 !ownSkin(id) 直接 return false —— 点了没反应。
    // 这里在启动时把 free 皮肤视为天然拥有（用户要求「开放，可以真实使用」）。
    // 只补不删：日后把 unlock 改回 golden_potato / login_streak，已经拿到的皮肤不会被收回。
    function syncFreeSkinOwnership() {
      var changed = false;
      for (var i = 0; i < SKIN_DEFS.length; i++) {
        var def = SKIN_DEFS[i];
        if (!def || skinState.owned[def.id]) continue;
        if (!def.unlock || def.unlock.type !== 'free') continue;
        skinState.owned[def.id] = true;
        skinState.unlockedAt[def.id] = nowMs();
        changed = true;
      }
      if (changed) saveSkinState();
      return changed;
    }
    function getSkinRequirementStatus(def) {
      def = def || getSkinDef('classic');
      var unlock = def.unlock || { type: 'free' };
      if (SKIN_TEST_UNLOCK_ALL) return { mode: 'test_open', met: true, progressText: '测试版 · 已解锁', actionLabel: ownSkin(def.id) ? '使用' : '解锁', conditionText: '测试版 · 已解锁' };
      // [2026-11-15] 皮肤获得条件统一口径：累计登入（可不连续）与番薯购买。
      // 「连续登录」天数（loginStreak）不再参与皮肤判定，改用 loginDays（累计）。
      var streak = Math.max(0, Number(refreshGiftState().loginStreak) || 0);
      var loginDays = totalLoginDays();
      var bank = Math.max(0, goldenPotatoBank());
      if (unlock.type === 'free') return { mode: 'free', met: true, progressText: '默认开放', actionLabel: ownSkin(def.id) ? '使用中' : '使用', conditionText: '默认开放，无需解锁' };
      if (unlock.type === 'login_days') {
        var needDays = Math.max(1, Math.round(Number(unlock.days) || 1));
        return {
          mode: 'login_days',
          met: loginDays >= needDays,
          current: loginDays,
          target: needDays,
          progressText: '累计登入 ' + loginDays + '/' + needDays + ' 天',
          conditionText: '累计登入 ' + needDays + ' 天即可解锁（可不连续）\n当前已累计 ' + loginDays + '/' + needDays + ' 天',
          actionLabel: loginDays >= needDays ? '解锁' : '未达成'
        };
      }
      if (unlock.type === 'login_streak') {
        var days = Math.max(1, Math.round(Number(unlock.days) || 1));
        return {
          mode: 'login_streak',
          met: streak >= days,
          current: streak,
          target: days,
          progressText: '连续登入 ' + streak + '/' + days + ' 天',
          conditionText: '连续登入 ' + days + ' 天即可解锁\n当前已连续 ' + streak + '/' + days + ' 天',
          actionLabel: streak >= days ? '解锁' : '未达成'
        };
      }
      if (unlock.type === 'golden_potato') {
        var cost = Math.max(1, Math.round(Number(unlock.cost) || 1));
        return {
          mode: 'golden_potato',
          met: bank >= cost,
          current: bank,
          target: cost,
          cost: cost,
          progressText: '黄金番薯 ' + bank + '/' + cost,
          conditionText: '消耗 ' + cost + ' 颗黄金番薯购买解锁\n当前持有 ' + bank + '/' + cost + ' 颗',
          actionLabel: bank >= cost ? ('消耗 ' + cost + ' 解锁') : '番薯不足'
        };
      }
      if (unlock.type === 'venue_grant') {
        var vOwned = ownSkin(def.id);
        return {
          mode: 'venue_grant',
          met: vOwned,
          progressText: vOwned ? '已通过现场活动获得' : '杭州开心宇宙现场 / 现场参与可获得',
          conditionText: vOwned ? '已通过现场活动获得' : '杭州开心宇宙现场 / 现场参与可获得',
          actionLabel: vOwned ? '解锁' : '现场活动解锁'
        };
      }
      // [2026-11-16 用户确认] 小青：蛛侠 + 蝠侠 均已解锁 + 现场曾扫码过 → 可解锁。
      //   现场扫码标记见 hasVenueScanDone()（云端台账 venueScanDone / 本地 storage 双写）。
      if (unlock.type === 'combo_venue') {
        var spiderOk = ownSkin('spider');
        var batOk = ownSkin('bat');
        var scanOk = hasVenueScanDone();
        var comboMet = spiderOk && batOk && scanOk;
        var miss = [];
        if (!spiderOk) miss.push('蛛侠');
        if (!batOk) miss.push('蝠侠');
        if (!scanOk) miss.push('现场活动');
        return {
          mode: 'combo_venue',
          met: comboMet,
          progressText: comboMet ? '已满足解锁条件' : ('待解锁：' + miss.join('、')),
          conditionText: comboMet
            ? '蛛侠 + 蝠侠 + 现场活动 已完成'
            : ('需 蛛侠 + 蝠侠 + 现场活动\n尚缺：' + miss.join('、')),
          actionLabel: comboMet ? '解锁' : '未达成'
        };
      }
      return { mode: 'locked', met: false, progressText: '敬请期待', conditionText: '敬请期待', actionLabel: '未开放' };
    }
    // [2026-11-15] 单条「获得条件」说明（弹层与卡片共用同一份文案，避免两处口径漂移）。
    function skinUnlockTipTitle(def) {
      def = def || getSkinDef('classic');
      if (isSkinEventLocked(def.id)) return def.name + ' · 现场限定';
      return def.name + ' · 获得条件';
    }
    function skinCardView(def) {
      def = def || SKIN_DEFS[0];
      var owned = ownSkin(def.id);
      var equipped = activeSkinId() === def.id;
      var req = getSkinRequirementStatus(def);
      var actionLabel = '';
      var actionMode = 'disabled';
      var lockedEvt = isSkinEventLocked(def.id);                     // [现场限定] 卡片可见但按钮置灰
      if (lockedEvt) {
        actionLabel = '未开放';
        actionMode = 'disabled';
      } else if (owned) {
        actionLabel = equipped ? '使用中' : '使用';
        actionMode = equipped ? 'equipped' : 'equip';
      } else if (req.mode === 'login_days' || req.mode === 'login_streak') {
        actionLabel = req.met ? '解锁' : '未达成';
        actionMode = req.met ? 'unlock' : 'disabled';
      } else if (req.mode === 'combo_venue') {
        actionLabel = req.met ? '解锁' : '未达成';
        actionMode = req.met ? 'unlock' : 'disabled';
      } else if (req.mode === 'golden_potato') {
        actionLabel = req.met ? ('消耗 ' + req.cost + ' 解锁') : '番薯不足';
        actionMode = req.met ? 'buy' : 'disabled';
      } else if (req.mode === 'free') {
        actionLabel = '使用';
        actionMode = 'equip';
      } else if (req.mode === 'venue_grant') {
        actionLabel = '杭州现场活动';
        actionMode = 'disabled';
      } else if (req.mode === 'test_open') {
        // 测试期全开（SKIN_TEST_UNLOCK_ALL）：未拥有的皮肤给「解锁」按钮而不是置灰，
        // 点一下即 markSkinUnlocked + equipSkin（旧版漏了这个分支 → 按钮灰、点不动）。
        actionLabel = '解锁';
        actionMode = 'unlock';
      }
      var previews = [{ type: 'portrait', label: '站姿' }];
      var _aux = (typeof SKIN_AUX_SPECS !== 'undefined' && SKIN_AUX_SPECS[def.id]) || {};
      ['curl', 'victory', 'fart', 'glide'].forEach(function (_k) {
        if (_aux[_k]) {
          previews.push({ type: _k, label: _k === 'curl' ? '翻滚' : _k === 'victory' ? '过关' : _k === 'fart' ? '放屁' : '滑翔' });
        }
      });
      return {
        id: def.id,
        name: def.name,
        title: def.title,
        description: def.description,
        abilityType: def.abilityType,
        accentA: def.accentA,
        accentB: def.accentB,
        accentC: def.accentC,
        owned: owned,
        equipped: equipped,
        actionLabel: actionLabel,
        actionMode: actionMode,
        // [v327] 番薯购买型皮肤：锁定卡底部按钮改显「未解锁」，点击走确认弹窗
        buyCost: (!owned && actionMode === 'buy')
          ? Math.max(1, Math.round(Number((def.unlock || {}).cost) || 1)) : 0,
        evtLocked: lockedEvt,
        progressText: lockedEvt ? (SKIN_EVENT_LOCKED_TIP.replace('\n', ' · ')) : req.progressText,
        // [2026-11-15] 点击卡片/穿戴按钮时弹出的「获得条件」说明（多行文本，\n 分段）。
        conditionText: lockedEvt ? (SKIN_EVENT_LOCKED_TIP) : (req.conditionText || req.progressText || ''),
        tipTitle: skinUnlockTipTitle(def),
        previews: previews   // [2026-10-31] 需求5：面板展示该角色的各种图片（站姿/翻滚/过关/放屁/滑翔）
      };
    }
    function buildSkinCardsView() {
      var out = [];
      for (var i = 0; i < SKIN_DEFS.length; i++) out.push(skinCardView(SKIN_DEFS[i]));
      return out;
    }
    function skinIndexById(id) {
      id = String(id || 'classic');
      for (var i = 0; i < SKIN_DEFS.length; i++) if (SKIN_DEFS[i].id === id) return i;
      return 0;
    }
    function normalizeSkinPanelIndex(value) {
      var count = Math.max(1, SKIN_DEFS.length);
      value = Math.round(Number(value) || 0);
      return ((value % count) + count) % count;
    }
    // 把任意距离折算到最短环绕路径，避免为了相邻一张卡而滚过一整圈。
    function shortestWheelDelta(delta, count) {
      count = Math.max(1, count || 1);
      return delta - count * Math.round(delta / count);
    }
    function skinWheelIndexFromScroll(scroll) {
      return normalizeSkinPanelIndex(Number(scroll) || 0);
    }
    function openSkinPanel() {
      var index = skinIndexById(activeSkinId());
      skinPanelIndex = index;
      // 每次打开都从当前皮肤处落位，且不带残留滚动惯性。
      skinWheelScroll = index;
      skinWheelTargetScroll = index;
      skinWheelDragging = false;
      skinWheelDragArmed = false;
      skinWheelPendingTap = '';
      skinPanelOpen = true;
      stageSelectOpen = false;
      pointerHeld = false;
    }
    function closeSkinPanel() {
      skinPanelOpen = false;
      skinWheelDragging = false;
      skinWheelDragArmed = false;
      skinWheelPendingTap = '';
      closeSkinBuyConfirm();   // [v327] 面板关闭时一并收起购买确认弹窗，避免残影
      stopSkinCelebrate();     // [v328] 过场未播完就关面板 → 直接收尾，避免残影
    }
    // —————— [v327] 番薯购买确认弹窗 ——————
    //   用户 2026-12-14 反馈：点「查看条件」直接就扣番薯解锁了，不对。
    //   新口径：锁定番薯皮肤底部按钮显示「未解锁」，点击弹「消耗 X 颗黄金番薯解锁？」，
    //   只有按「是」才真正扣费解锁；「否」或点空白处只收起弹窗。
    var skinBuyConfirm = { active: false, skinId: '', name: '', cost: 0 };
    function openSkinBuyConfirm(def) {
      var unlock = (def && def.unlock) || {};
      skinBuyConfirm.active = true;
      skinBuyConfirm.skinId = String((def && def.id) || '');
      skinBuyConfirm.name = String((def && def.name) || skinBuyConfirm.skinId);
      skinBuyConfirm.cost = Math.max(1, Math.round(Number(unlock.cost) || 1));
      triggerHaptic('light');
      playUiClickSound();
    }
    function closeSkinBuyConfirm() { skinBuyConfirm.active = false; skinBuyConfirm.skinId = ''; }
    // [v328] 购买庆祝过场（用户 2026-12-14）：购买成功后停在皮肤页——
    //   立绘金色光晕发亮 → 按钮亮起「已解锁」→ 过渡成「✓ 已穿戴」，dur 秒后自动收尾。
    var skinCelebrate = { active: false, skinId: '', t: 0, dur: 2.0 };
    function startSkinCelebrate(skinId) {
      skinCelebrate.active = true;
      skinCelebrate.skinId = String(skinId || '');
      skinCelebrate.t = 0;
      playSkinUnlockSound();   // [v332] 解锁庆祝音效：升级琶音 + 彩带，与发光过场同步起播
    }
    function stopSkinCelebrate() {
      skinCelebrate.active = false;
      skinCelebrate.skinId = '';
      skinCelebrate.t = 0;
    }
    function executeSkinBuyAfterConfirm() {
      var def = getSkinDef(skinBuyConfirm.skinId);
      closeSkinBuyConfirm();
      if (!def) return false;
      var unlock = def.unlock || {};
      var cost = Math.max(1, Math.round(Number(unlock.cost) || 1));
      if (!spendGoldenPotato(cost)) {
        showToastMessage('黄金番薯不足');
        triggerHaptic('light');
        return false;
      }
      markSkinUnlocked(def.id);
      equipSkin(def.id);
      grantSkinToCloud(def.id);   // [2026-10-31] 记录到云端台账（扣费已由 spendGoldenPotato→account.spend 完成）
      // [2026-11-15] 25 颗是大额扣除：本地已扣、云端未扣时若玩家直接退出，下次拉云端会把番薯补回来
      // （等于白拿）。买完立刻把净值补进静默队列（菜单场景允许，串行 1 秒间隔，不阻塞本次点击）。
      try { enqueueSilentCloud({ kind: 'bank', stage: 'skin_buy' }, 500); } catch (ignoreSkinBuySync) {}
      triggerHaptic('medium');
      // [v332] 确认反馈音由 startSkinCelebrate → playSkinUnlockSound 的升级琶音承担，
      //   不再叠 playUiClickSound（避免 click 与琶音起始撞在一起）。
      activateSkinSwitchBanner(def.name + '登场');
      // [v328] 用户 2026-12-14：购买成功不再「收面板+进选关」，停在皮肤页播放解锁过场
      //   （立绘发光 → 按钮未解锁→已解锁→✓已穿戴），过场结束后玩家自行关闭/穿戴。
      startSkinCelebrate(def.id);
      return true;
    }
    // 每帧把连续滚动位置缓动推向吸附目标；帧率无关阻尼，手感是「快速滑到位 + 轻微收尾」。
    function updateSkinWheel(dt) {
      // [v328] 庆祝过场计时（帧率无关）：播完自动收尾，按钮回落到常规「✓ 已穿戴」样式。
      if (skinCelebrate.active) {
        skinCelebrate.t = Math.min(skinCelebrate.dur, skinCelebrate.t + Math.max(0, Number(dt) || 0));
        if (skinCelebrate.t >= skinCelebrate.dur) stopSkinCelebrate();
      }
      if (!skinPanelOpen) return;
      if (skinWheelDragging) { skinPanelIndex = skinWheelIndexFromScroll(skinWheelScroll); return; }
      var diff = skinWheelTargetScroll - skinWheelScroll;
      if (Math.abs(diff) < 0.0015) {
        skinWheelScroll = skinWheelTargetScroll;
        skinPanelIndex = skinWheelIndexFromScroll(skinWheelScroll);
        return;
      }
      var step = Math.min(1, Math.max(0.001, Number(dt) || 0) * 60 * 0.24);
      skinWheelScroll += diff * step;
      skinPanelIndex = skinWheelIndexFromScroll(skinWheelScroll);
    }
    // 关闭钮与穿戴钮「按下即响应」且不参与滚轮；其余区域（含侧卡、箭头）一律可跟手拖拽，
    // 若整段触摸没拖动，再按一次「点击」处理 —— 同一片区域既能点、也能拖。
    function skinWheelPointOnControl(px, py) {
      return pointInHotspot(px, py, uiHotspots.skinPanelClose) ||
             pointInHotspot(px, py, uiHotspots.skinWearButton);
    }
    function beginSkinWheelDrag(px, py) {
      if (!skinPanelOpen) return;
      skinWheelPendingTap = '';
      skinWheelDragArmed = !skinWheelPointOnControl(px, py);
      skinWheelDragging = false;
      skinWheelDragStartX = Number(px) || 0;
      skinWheelDragStartScroll = skinWheelScroll;
    }
    // 侧卡 / 箭头点击：只记录意图，等松手时若未发生拖拽再执行。
    function armSkinWheelTap(direction) {
      skinWheelPendingTap = direction;
    }
    function updateSkinWheelDrag(px) {
      if (!skinPanelOpen || !skinWheelDragArmed) return;
      var dx = (Number(px) || 0) - skinWheelDragStartX;
      if (!skinWheelDragging) {
        if (Math.abs(dx) < SKIN_WHEEL_DRAG_ARM_PX) return;
        skinWheelDragging = true;
        skinWheelPendingTap = '';
      }
      skinWheelScroll = skinWheelDragStartScroll - dx / SKIN_WHEEL_DRAG_PX_PER_CARD;
      skinWheelTargetScroll = skinWheelScroll;
      skinPanelIndex = skinWheelIndexFromScroll(skinWheelScroll);
    }
    // 松手吸附到最近一张；返回 true 表示本次触摸已被滚轮消费（不再当作点击处理）。
    function endSkinWheelDrag() {
      var wasArmed = skinWheelDragArmed;
      skinWheelDragArmed = false;
      if (!skinPanelOpen) { skinWheelDragging = false; return false; }
      if (!skinWheelDragging) { skinWheelDragging = false; return false; }
      skinWheelDragging = false;
      var before = skinWheelIndexFromScroll(skinWheelDragStartScroll);
      skinWheelTargetScroll = Math.round(skinWheelScroll);
      skinPanelIndex = skinWheelIndexFromScroll(skinWheelTargetScroll);
      if (before !== skinPanelIndex) {
        triggerHaptic('light'); playUiClickSound();
        // [2026-11-15] 跟手拖拽吸附到新卡同样弹「获得条件」，与点箭头/侧卡口径一致。
        maybeShowSkinUnlockTip(SKIN_DEFS[skinPanelIndex]);
      }
      return wasArmed;
    }
    function rotateSkinWheel(delta) {
      var step = Number(delta) || 0;
      if (!step) return SKIN_DEFS[skinPanelIndex] || SKIN_DEFS[0];
      // 以吸附目标为基准累加，连续快点时不会因动画未收敛而丢步。
      skinWheelDragging = false;
      skinWheelDragArmed = false;
      skinWheelTargetScroll = Math.round(skinWheelTargetScroll) + step;
      skinPanelIndex = skinWheelIndexFromScroll(skinWheelTargetScroll);
      var def = SKIN_DEFS[skinPanelIndex];
      triggerHaptic('light');
      playUiClickSound();
      // [2026-11-15] 翻到「未获得」的皮肤时自动弹条件说明（用户要求：点击皮肤栏位即说明获得方式）。
      // 已获得的皮肤不弹，避免每次滑动都被浮层打扰。
      maybeShowSkinUnlockTip(def);
      return def || SKIN_DEFS[0];
    }
    function centerSkinWheelOn(id) {
      var index = skinIndexById(id);
      // 走最短环绕路径居中，避免为了居中而多滚几圈。
      skinWheelScroll += shortestWheelDelta(index - skinWheelScroll, SKIN_DEFS.length);
      skinWheelTargetScroll = skinWheelScroll;
      skinPanelIndex = index;
      skinWheelDragging = false;
      skinWheelDragArmed = false;
      var def = SKIN_DEFS[index];
      triggerHaptic('light');
      playUiClickSound();
      maybeShowSkinUnlockTip(def);
      return def;
    }
    function equipSelectedSkinFromPanel() {
      var def = SKIN_DEFS[normalizeSkinPanelIndex(skinPanelIndex)] || SKIN_DEFS[0];
      if (!def) return false;
      // 2026-09-30 修复：原来这里 `if (!ownSkin(def.id)) return false;` 会让
      // 「无条件开放 / 测试期开放 / 可消耗番薯解锁」的卡片点了毫无反应（也不给任何提示）。
      // 改为统一交给 triggerSkinCardAction，按 card.actionMode 走 equip / unlock / buy 三条分支。
      var ok = triggerSkinCardAction(def.id);
      if (!ok) return false;
      // [v334] 番薯购买成功：triggerSkinCardAction 内部已启动庆祝过场并停留在皮肤页，
      //   这里不再收面板/跳选关（v328 只改了 buy 分支内部，外层这两行漏改导致买完跳选关）。
      if (skinCelebrate.active && skinCelebrate.skinId === def.id) return true;
      // 2026-09-30 用户要求：「按穿戴后就直接确认成已穿戴后进入游戏」。
      // 穿戴成功（已拥有皮肤点「穿戴」）→ 收起皮肤面板并进入确认去向。
      closeSkinPanel();
      enterGameAfterSkinConfirm(def);
      return true;
    }
    // 穿戴确认后的去向：
    //   · 从暂停面板换装 → 继续本局（不重开）
    //   · 从首页换装     → 2026-10-05 用户反转 V5.9.5 的「直接进游戏」：
    //     只收起皮肤面板并打开选关界面，由玩家自行选关再开始（不再自动进游戏）。
    function enterGameAfterSkinConfirm(def) {
      if (def && def.id) ensureSkinArt(def.id);
      if (scene === 'paused') { resumeFromPause(); return true; }
      if (scene !== 'menu') return false;
      // 首页换装确认：只打开选关界面，不直接开战。玩家选关后才进游戏。
      menuPromptSeenThisSession = true;
      menuIntroOpen = false;
      dailyLoginPopup.active = false;
      dailyLoginPopup.continueToPlay = false;
      openStageSelect();
      return true;
    }
    // [2026-10-31] 需求3/7：把已解锁皮肤记录回云端台账（account.grant_skin，幂等追加到 unlockedSkins）。
    // 本地先解锁保证离线可玩；云端为准，换设备/清缓存后由 initGiftFromCloud 合并回本地。
    function grantSkinToCloud(skinId) {
      if (!giftCloudEnabled() || !skinId) return;
      // 纯净测试模式：测试过程中点「解锁/购买」不写云端台账，避免把测试动作记成真实解锁记录。
      if (devFreshMode()) return;
      try {
        safeCloudCall({
          name: 'account',
          data: { action: 'grant_skin', skinId: String(skinId) },
          fail: function() {}
        });
      } catch (e) {}
    }
    // —————— [2026-11-15] 皮肤「获得条件」弹层 ——————
    // 用户要求：在皮肤栏位制作会弹出的文字，点击时说明获得条件。
    // 实现：不走原生 wx.showToast（样式不可控、会被广告/场景遮挡），改为在皮肤面板内绘制一块浮层文字；
    // core 只记录「到期时间戳」，渲染端每帧算剩余秒做淡出，因此不需要在 update 里递减计时器。
    var skinUnlockTip = { title: '', text: '', until: 0 };
    var SKIN_UNLOCK_TIP_SECONDS = 3.6;
    // —————— [2026-11-16] 现场扫码「你已获得 X」带立绘弹窗 ——————
    //   数据流：game.js 门禁 confirm_start 成功（按云端 venueGrant 真实发放结果）→ 写 VENUE_REWARD_KEY
    //          → 本函数启动时 loadVenueReward() 读出 → menu 场景弹窗（每皮肤一张卡，立绘在上方）→ 点击关闭并清标记。
    //   只在 menu 弹、有 24h 时效、只读一次；不写云端、不改网页版、不碰既有解锁逻辑。
    var VENUE_REWARD_KEY = 'super_tongue_axi_venue_reward';
    var VENUE_REWARD_TTL_MS = 24 * 60 * 60 * 1000;
    var venueReward = { active: false, skins: [], index: 0, shownAt: 0 };
    // 立绘是「按需解码」资产（skinPortraitAssets 初始 ready=false，只有穿戴或开皮肤面板时才 startImageAsset）。
    // 弹窗在 menu 首屏就要用立绘，必须自己触发解码，否则卡片上只有代码色块圆。
    // 解码未完成时先不显示弹窗（最多等 VENUE_REWARD_WAIT_MS），避免闪出一张空卡。
    var VENUE_REWARD_WAIT_MS = 2500;
    function venueRewardSkinId() {
      return venueReward.skins[venueReward.index] || venueReward.skins[0] || '';
    }
    function venueRewardPortraitAsset() {
      var id = venueRewardSkinId();
      return (id && skinPortraitAssets[id]) ? skinPortraitAssets[id] : null;
    }
    function venueRewardVisible() {
      if (!venueReward.active || !venueReward.skins.length) return false;
      var asset = venueRewardPortraitAsset();
      if (!asset) return true;                       // 无立绘规格（不应发生）→ 直接显示
      if (asset.ready || asset.failed) return true;   // 解码完成 / 解码失败（画兜底色块）
      return (nowMs() - (venueReward.shownAt || 0)) >= VENUE_REWARD_WAIT_MS;
    }
    function loadVenueReward() {
      if (devFreshMode()) return;   // 纯净沙盒：测试新玩家形态，不弹现场奖励
      if (venueReward.active) return;   // 幂等：已在展示时不重载，避免二次调用把 index 重置回 0
      var p = null;
      try { p = wx.getStorageSync(VENUE_REWARD_KEY); } catch (e) {}
      if (!p || typeof p !== 'object' || !Array.isArray(p.skins) || !p.skins.length) return;
      if (Number(p.at) > 0 && (nowMs() - Number(p.at) > VENUE_REWARD_TTL_MS)) return;
      var valid = [];
      for (var i = 0; i < p.skins.length; i++) {
        var sid = String(p.skins[i] || '');
        if ((sid === 'bainiangzi' || sid === 'xiaoqing') && valid.indexOf(sid) < 0) valid.push(sid);
      }
      if (!valid.length) return;
      venueReward.skins = valid;
      venueReward.index = 0;
      venueReward.shownAt = nowMs();
      venueReward.active = true;
      // 立刻触发当前卡立绘解码（幂等；分包未就绪会自动排队，就绪后自动开始）。
      try { var _asset = venueRewardPortraitAsset(); if (_asset) startImageAsset(_asset, false); } catch (eVRStart) {}
    }
    function dismissVenueReward() {
      venueReward.active = false;
      try { wx.removeStorageSync(VENUE_REWARD_KEY); } catch (e) {}
    }
    function showSkinUnlockTip(def, textOverride) {
      def = def || SKIN_DEFS[normalizeSkinPanelIndex(skinPanelIndex)] || SKIN_DEFS[0];
      if (!def) return;
      var card = skinCardView(def);
      skinUnlockTip.title = String(card.tipTitle || (def.name + ' · 获得条件'));
      skinUnlockTip.text = String(textOverride || card.conditionText || card.progressText || '');
      skinUnlockTip.until = nowMs() + SKIN_UNLOCK_TIP_SECONDS * 1000;
    }
    // 未获得的皮肤：切到它 / 点它时自动弹条件说明（已获得的不弹，避免每次滑动都打扰）。
    // [v335] 用户反馈：从「未获得」切回「已获得」皮肤时，上一张的条件浮层要挂到自然到期（最长 3.6s）才消失。
    //   修法：每次切卡先把旧浮层立刻清掉（until=0 → 渲染端 remain<=0 当帧不再绘制），再决定要不要弹新卡的条件。
    function maybeShowSkinUnlockTip(def) {
      skinUnlockTip.until = 0;
      if (!def || ownSkin(def.id)) return false;
      showSkinUnlockTip(def);
      return true;
    }
    // [2026-11-15] 「累计登入满 3 天获得蛛侠 / 满 7 天获得蝠侠」是**获得**而不是「可领取」：
    // 达成当天进入游戏就自动解锁（不要求玩家再进皮肤面板点一次），并弹一条登场横幅告知。
    // 只处理 login_days 类型的皮肤；已拥有 / 现场限定的跳过；解锁结果照常写云端台账（幂等）。
    function autoGrantLoginDaysSkins() {
      // 本地测试开关：纯净新玩家模式下不自动发放（否则本机累计天数达标会当场解锁蛛侠/蝠侠，
      // 就没法测「未解锁」形态了）。删掉 super_tongue_axi_dev_fresh 后恢复正常发放。
      if (devFreshMode()) return [];
      var days = totalLoginDays();
      var granted = [];
      var grantIds = [];
      for (var i = 0; i < SKIN_DEFS.length; i++) {
        var d = SKIN_DEFS[i];
        if (!d || !d.unlock || d.unlock.type !== 'login_days') continue;
        if (ownSkin(d.id) || isSkinEventLocked(d.id)) continue;
        var need = Math.max(1, Math.round(Number(d.unlock.days) || 1));
        if (days < need) continue;
        markSkinUnlocked(d.id);
        grantIds.push(d.id);
        granted.push(d.name);
      }
      if (granted.length) {
        try { activateSkinSwitchBanner(granted.join(' · ') + ' 已解锁'); } catch (ignoreGrantBanner) {}
        // 云端台账延后 1.2 秒发送：解锁本地已即时生效，云端只是备份，
        // 不必挤在启动帧 / 回前台帧里再插一次云调用（工具内是秒级同步阻塞）。
        var sendCloud = function () {
          for (var gi = 0; gi < grantIds.length; gi++) grantSkinToCloud(grantIds[gi]);
        };
        try { setTimeout(sendCloud, 1200); } catch (eSetGrant) { sendCloud(); }
      }
      return granted;
    }
    // [2026-11-16] 小青组合解锁：蛛侠 + 蝠侠 均已解锁 + 现场曾扫码 → 自动解锁小青并写云端台账。
    //   与 autoGrantLoginDaysSkins 同构：不要求玩家再点面板；已拥有 / 条件未达成跳过；写云端幂等。
    function autoGrantComboVenueSkin() {
      if (devFreshMode()) return [];
      var granted = [];
      var grantIds = [];
      for (var i = 0; i < SKIN_DEFS.length; i++) {
        var d = SKIN_DEFS[i];
        if (!d || !d.unlock || d.unlock.type !== 'combo_venue') continue;
        if (ownSkin(d.id) || isSkinEventLocked(d.id)) continue;
        if (!getSkinRequirementStatus(d).met) continue;
        markSkinUnlocked(d.id);
        grantIds.push(d.id);
        granted.push(d.name);
      }
      if (granted.length) {
        // 若弹窗正要宣告同一皮肤（你已获得 X），就不再叠一条横幅，避免同屏重复提示。
        var bannerNames = [];
        for (var bn = 0; bn < grantIds.length; bn++) {
          if (venueReward.active && venueReward.skins.indexOf(grantIds[bn]) >= 0) continue;
          bannerNames.push(getSkinDef(grantIds[bn]).name);
        }
        if (bannerNames.length) {
          try { activateSkinSwitchBanner(bannerNames.join(' · ') + ' 已解锁'); } catch (ignoreBanner) {}
        }
        var send = function () { for (var g = 0; g < grantIds.length; g++) grantSkinToCloud(grantIds[g]); };
        try { setTimeout(send, 1200); } catch (eSet) { send(); }
      }
      return granted;
    }
    function triggerSkinCardAction(id) {
      var def = getSkinDef(id);
      if (!def) return false;
      if (isSkinEventLocked(id)) {                                   // [现场限定] 点击不穿戴不解锁（提示常驻于说明框顶部贴图）
        triggerHaptic('light');
        return false;
      }
      var card = skinCardView(def);
      if (card.actionMode === 'equip') {
        equipSkin(def.id);
        triggerHaptic('light');
        playUiClickSound();
        activateSkinSwitchBanner(def.name + '登场');
        return true;
      }
      if (card.actionMode === 'unlock') {
        markSkinUnlocked(def.id);
        equipSkin(def.id);
        grantSkinToCloud(def.id);   // [2026-10-31] 记录到云端台账
        triggerHaptic('medium');
        playUiClickSound();
        activateSkinSwitchBanner(def.name + '登场');
        return true;
      }
      if (card.actionMode === 'buy') {
        // [v327] 用户定案：番薯购买必须先弹确认（消耗 X 颗解锁？是/否），不允许点了就扣。
        openSkinBuyConfirm(def);
        return false;
      }
      triggerHaptic('light');
      // [2026-11-15] 未获得 → 弹「获得条件」说明浮层（替代原来的原生 toast：
      // 原生 toast 样式不可控、且在广告/面板上容易被遮挡，玩家反馈看不到条件）。
      if (!ownSkin(def.id)) { showSkinUnlockTip(def); return false; }
      if (card.progressText) showToastMessage(card.progressText);
      return false;
    }

    var crowWarningState = { timer: 0, cooldown: 0, title: '危险靠近', y: 0, side: 'right', sawCrow: false };
    var crowOnScreenThisFrame = false; // 本帧是否有乌鸦在画面内（updateCrows 写入，updateCrowWarning 读取）
    function clearCrowWarning() { crowWarningState.timer = 0; crowWarningState.cooldown = 0; crowWarningState.sawCrow = false; }
    function updateCrowWarning(dt) {
      if (!isSpiderSkinActive() || scene !== 'playing') { crowWarningState.timer = 0; crowWarningState.cooldown = 0; crowWarningState.sawCrow = false; return; }
      crowWarningState.cooldown = Math.max(0, Number(crowWarningState.cooldown) - dt);
      if (crowWarningState.timer > 0) {
        if (crowOnScreenThisFrame) {
          crowWarningState.sawCrow = true; // 2026-09-29：乌鸦在画面内 → 冻结计时，预警效果持续显示
        } else if (crowWarningState.sawCrow) {
          crowWarningState.timer = 0;      // 乌鸦已飞离画面 → 效果立刻消失
          crowWarningState.sawCrow = false;
        } else {
          crowWarningState.timer = Math.max(0, Number(crowWarningState.timer) - dt); // 尚未进画面：正常倒计时
        }
      }
    }
    function maybeTriggerCrowWarning(crow) {
      if (!isSpiderSkinActive() || scene !== 'playing' || !crow || crowWarningState.timer > 0 || crowWarningState.cooldown > 0) return;
      var futureX = Number(crow.x) + Number(crow.vx || 0) * SPIDER_WARNING_LOOKAHEAD_SECONDS;
      var rightEdge = cameraX + VIEW_W;
      if (Number(crow.x) > rightEdge + 6 && futureX <= rightEdge + 18) {
        crowWarningState.timer = SPIDER_WARNING_SECONDS;
        crowWarningState.cooldown = SPIDER_WARNING_COOLDOWN_SECONDS;
        crowWarningState.sawCrow = false;
        // 2026-09-29：记录乌鸦将出现的高度与来向，供渲染端画指向箭头。
        crowWarningState.y = Number(crow.y) || 0;
        crowWarningState.side = Number(crow.vx || 0) < 0 ? 'right' : 'left';
      }
    }
    function performBatVerticalRebound(anchor) {
      if (!player || player.attachIndex === null || !anchor) return false;
      var mouth = getMouthWorld();
      var aimAngle = directionAngle(anchor.x - player.x, anchor.y - player.y);
      player.attachIndex = null; player.pendingAttachIndex = null; player.pendingAimAngle = null;
      player.pressOpenTimer = 0; player.mouthOpen = 0; player.verticalTongueTimer = 0; player.tongueFailTimer = 0;
      pointerHeld = false;
      tongueFx = {
        mode: 'retract', timer: TONGUE_RETRACT_DURATION, duration: TONGUE_RETRACT_DURATION,
        targetX: anchor.x, targetY: anchor.y, startX: mouth.x, startY: mouth.y,
        invert: false, aimAngle: aimAngle
      };
      player.vy = Math.min(player.vy, -BAT_VERTICAL_REBOUND_SPEED);
      player.vx = Math.max(player.vx, BAT_VERTICAL_REBOUND_FORWARD);
      player.skillInputLock = Math.max(Number(player.skillInputLock) || 0, 0.14);
      floatingTexts.push({
        x: player.x, y: player.y - 40, value: 0, label: '蝠侠能力', age: 0, life: 0.82, customText: '↑ 反弹飞起'
      });
      try { playTongueSound('detach'); } catch (e) {}
      triggerHaptic('heavy');
      return true;
    }
    // 首页 PLAY 状态弹窗：每日赠送 / 今日已领 / 冷却状态统一在这里展示。
    // pending 仅表示“本次启动刚领取了每日奖励”，不会在进入首页时自动弹出。
    var dailyLoginPopup = {
      pending: false,
      active: false,
      title: '',
      subtitle: '',
      timer: 0,
      holdSeconds: 1.0,
      fadeSeconds: 0.25,
      continueToPlay: false
    };
    // —— 黄金番薯云端账户同步（让番薯真实存到用户微信账号，换设备/清缓存也不丢）——
    // 策略：本地账本即时生效（离线可玩），每次变动异步推送到云函数 account；
    //       进游戏时从云端拉取，云端为准合并回本地（取较大值，避免误删玩家已有的番薯）。
    var giftCloudReady = false;
    var giftCloudSyncing = false;
    // 2026-10-10：黄金番薯云端同步完成标志。进游戏时 get+claim_login 是异步链，
    // 在它完成前「每日登录」弹窗若直接读取本地镜像会是陈旧的 0（清缓存后尤甚），
    // 导致「口袋里尚有 0 颗」闪一下、再进才显示真实余额（7 等）。giftReady 为 true 后
    // 才允许弹窗，保证首屏显示的就是同步后的正确值（登录+2 或真实库存）。
    var giftReady = false;
    var giftPendingStatusPopup = false;
    var GIFT_PENDING_KEY = 'super_tongue_axi_v70_gift_pending';
    function giftCloudEnabled() {
      return !!(cloudConfig && cloudConfig.enabled === true) && typeof wx !== 'undefined' && wx.cloud && wx.cloud.callFunction;
    }
    function savePendingGiftSync() {
      try { wx.setStorageSync(GIFT_PENDING_KEY, { bank: giftState.potatoBank, earned: giftState.totalEarned, at: nowMs() }); } catch (e) {}
    }
    function clearPendingGiftSync() { try { wx.removeStorageSync(GIFT_PENDING_KEY); } catch (e) {} }
    // 2026-09-29 v2 账本：客户端只做镜像缓存，不再向云端推送本地余额。
    // 旧 max-merge 推送正是 51/52 颗污染反复回填的通道，已封死。
    // 云端权威值由 get / claim_login / credit_task / spend 的响应直接覆盖本地。
    function syncGiftToCloud() {
      if (devFreshMode()) return;   // 纯净沙盒：连「待推送余额」都不落盘
      if (!giftCloudEnabled() || !giftState) return;
      savePendingGiftSync();
    }
    function initGiftFromCloud(done) {
      // [v227 · P0] 历史「启动自动清零高余额台账」的护栏已整段删除（连同阈值、失效时间、尝试标记）。
      //   原因：用户 2026-12-12 18:57 明确「版本更新绝不可改动云端番薯数字，归零尤其不行」。
      //   现在云端余额只能由 account 云函数的增量接口变动，客户端没有任何清零/覆盖路径。
      function fire() { if (typeof done === 'function') { try { done(); } catch (e) {} } }
      if (!giftCloudEnabled()) { fire(); return; }
      // 纯净沙盒：绝不拉云端（否则「番薯 0 颗」会被云端台账余额当场覆盖）。
      // 但把 giftCloudReady 置 true —— 否则每日登录/任务会走「等同步完成后补交」的排队分支，
      // 那条分支会把待补队列写进 storage，等于污染真实存档。
      if (devFreshMode()) { giftCloudReady = true; fire(); return; }
      giftCloudReady = true;
      hardenWxCloudCallbacks();   // [v5.9.26] 云回调统一兜底，避免异常冲进 IDE 的 errorReport
      refreshGiftState();
      clearPendingGiftSync(); // v2：旧的待推送余额作废，防止污染值回灌云端
      try {
        safeCloudCall({
          name: 'account',
          data: { action: 'get' },
          success: function(res) {
            var payload = res && res.result ? res.result : res;
            if (payload && payload.ok === true) {
              // 服务端为权威台账：直接覆盖本地镜像（不再取较大值合并，否则本地测试期污染值
              // 60 始终赢过云端、反复显示）。旧版「今日已领则忽略 get」的 early-return 会把本地污染值
              // 定格显示，已删除。
              giftState.potatoBank = Math.max(0, Math.round(Number(payload.potatoBank) || 0));
              giftState.cloudBank = giftState.potatoBank;   // [v5.9.28] 启动时记下云端权威值
              giftState.totalEarned = Math.max(0, Math.round(Number(payload.totalEarned) || 0));
              saveGiftState();
              // [2026-12-08] 二十四节气彩色台账：云端 jieqiOwned 为准做并集回填（换手机/清缓存也能恢复彩色）；
              //   沙盒模式不回填，避免把真实账号已解锁的节气灌进测试环境看不清黑白效果。
              if (Array.isArray(payload.jieqiOwned) && !devFreshMode()) jieqiMergeOwned(payload.jieqiOwned);
              // [2026-10-31] 需求3/7：从云端台账合并已解锁皮肤（云端为准，合并本地已拥有；经典恒拥有）
              // [2026-11-15] 本地测试开关开启时不回填：本机账号历史上已解锁的皮肤就在云端台账里，
              // 一回填就又是「三个皮肤都能穿」，测试弹窗就测不了。线上玩家永远没有这个键。
              if (Array.isArray(payload.unlockedSkins) && !devFreshMode()) {
                for (var usi = 0; usi < payload.unlockedSkins.length; usi++) {
                  var usid = String(payload.unlockedSkins[usi] || '');
                  if (getSkinDef(usid)) skinState.owned[usid] = true;
                }
                saveSkinState();
                // [2026-11-16] 云端回填皮肤后立刻判定小青组合解锁（云端为准，覆盖换设备/清缓存场景）；
                //   并在已有白娘子时补齐本地扫码标记，使条件判定与「曾扫码」口径一致。
                if (ownSkin('bainiangzi')) {
                  try { wx.setStorageSync(VENUE_SCAN_KEY, { at: nowMs(), from: 'cloud' }); } catch (eScan) {}
                }
                try { autoGrantComboVenueSkin(); } catch (ignoreComboAfterCloud) {}
              }
              // [v330] 美食相册「吃过」记录回填：foodEaten 此前只有上传没有恢复（唯一写入点
              //   buildProgressSnapshotForCloud.grab('foodEaten')，云端 gameProgress.foodEaten 有备份但没人读），
              //   清缓存/换设备后相册全部变回黑白。云端为准做并集合并（只增不减，与皮肤/节气同一模式），
              //   沙盒模式不回填。foodEatenLoad() 返回的就是缓存对象，补键即生效，再持久化一次。
              if (payload.foodEaten && typeof payload.foodEaten === 'object' && !Array.isArray(payload.foodEaten) && !devFreshMode()) {
                var feSet = foodEatenLoad();
                var feAdded = 0;
                var feKeys = Object.keys(payload.foodEaten);
                for (var feI = 0; feI < feKeys.length; feI++) {
                  var feK = String(feKeys[feI] || '');
                  if (feK && payload.foodEaten[feK] && !feSet[feK]) { feSet[feK] = true; feAdded++; }
                }
                if (feAdded > 0) {
                  try { wx.setStorageSync(FOOD_EATEN_KEY, feSet); } catch (eFeRestore) {}
                  try { console.log('[food-album] 云端回填美食相册点亮记录 +' + feAdded); } catch (eFeLog) {}
                }
              }
              refreshMenuStatusPopupBank();
              // [v227 · P0] 原「余额 ≥ 50 就自动请求云端清零」这段逻辑已永久删除：任何版本更新都不得改动玩家番薯。
              //   它只在 2026-10-12 前的污染期有效，留着就是一颗随时可能误伤真实玩家的炸弹。
            } else {
              // 2026-10-05 诊断增强：云端 get 成功返回却不是 ok:true —— 极可能是「account」云函数
              // 部署的是旧版（仍读 player_accounts、无 ok 字段），或返回结构不符。此时本地污染值
              // 不会被覆盖，口袋会显示错误数字（如 57）。需重新上传部署 cloudfunctions/account（v2 源码）。
              try { console.warn('[gift] account.get 返回非 ok，未覆盖本地缓存：' + JSON.stringify(payload)); } catch (e) {}
            }
            // 拉完云端余额后，先把上次没送达的发放/消耗补交给服务端（服务端幂等），
            // 再发每日登录奖励 —— 全程串行，避免并发重复入账。
            flushGiftOps(function () {
              fire(); // 串行：get → 补交队列 → claim_login
            });
          },
          fail: function(err) {
            // 2026-10-05 诊断增强：云端 get 调用失败（云函数未部署 / env 不可达 / 当前 appid 无权限）。
            // 客户端会回退到本地 GIFT_KEY 缓存，若那里是测试期污染值则口袋显示错误数字。
            try { console.warn('[gift] account.get 调用失败，回退本地缓存：' + ' ' + (err && err.errMsg ? err.errMsg : err)); } catch (e) {}
            fire();
          }
        });
      } catch (e) { fire(); }
    }
    // [2026-10-31 需求2] 番薯余额再校正：回到首页 / 回到前台时用云端台账重拉一次（带节流）。
    // 作用：①揪出别处（其它设备、后台）产生的变动；②把离线期间没送达的发放/消耗补交上去。
    // 首次启动的完整链（get → 补交 → claim_login）由 giftReady 守卫，避免重复调用。
    var lastGiftResyncAt = 0;    var giftResyncInFlight = false;
    function resyncGiftFromCloudThrottled(minGapMs) {
      if (!giftCloudEnabled() || !giftReady || giftResyncInFlight) return;
      // [v254] 回前台/看完广告归来经常正落在 scene=playing：这里若直接发云端 get，
      //   开发者工具 callFunction 同步阻塞会把「进入关卡」那一拍冻住（现场 334ms / 655ms，
      //   同屏 upd=0ms draw=1ms）。按手册 5.8 第 9 条，云端校正只在静止画面做；
      //   动态场景直接放弃本次校正，等回到 menu / leaderboard / game_over 再触发。
      if (!silentCloudAllowedNow()) return;
      // [v5.9.29] 静默队列里还有没发出去的账（本局番薯收支）时先别拉云端：
      // 此刻 get 会用云端值覆盖本地镜像，把「本地已扣、云端未扣」的差额抹平，
      // 等于玩家白用一颗番薯。等队列跑完，下次进首页再校正。
      try { if (silentCloudQueue.length) return; } catch (eQ) {}
      var gap = Math.max(1000, Number(minGapMs) || 60000);
      var now = Date.now();
      if (now - lastGiftResyncAt < gap) return;
      lastGiftResyncAt = now;
      giftResyncInFlight = true;
      try {
        initGiftFromCloud(function () {
          giftResyncInFlight = false;
          flushGiftOps();
        });
      } catch (e) { giftResyncInFlight = false; }
    }
    // —— 开发者修复工具：清空当前玩家云端番薯台账的污染值（如历史残留的 60 颗）——
    // 仅调用云端 reset（绝对清零、绝不发放），仅影响本人 openid；每玩家数据仍由云端保护。
    // 用法（微信开发者工具 Console）：__resetPotatoLedger()
    // 执行后会自动从云端重新拉取（应显示 0），再正常发每日登录 +2。
    try {
      var _g = resolveGlobalObject();
      if (_g) {
        // [2026-10-31 需求2] 一屏看清「番薯数字从哪来」：镜像余额 / 云端开关 / 待补队列 / 最近流水。
        // 用法（微信开发者工具 Console）：__potatoDebug()
        _g.__potatoDebug = function () {
          refreshGiftState();
          var ops = loadGiftOps();
          var out = {
            mirrorBank: giftState.potatoBank,
            mirrorTotalEarned: giftState.totalEarned,
            cloudEnabled: giftCloudEnabled(),
            cloudReady: giftCloudReady,
            cloudAuthoritative: giftCloudEnabled(),
            pendingOps: ops,
            loginClaimedDay: giftState.loginClaimedDay,
            loginStreak: giftState.loginStreak
          };
          try { console.log('[gift] 番薯台账状态' + ' ' + (out)); } catch (e) {}
          return out;
        };
        // [v227 · P0] 原 __resetPotatoLedger（Console 一键把云端番薯清零）已删除：
        //   生产环境不允许存在任何清零玩家台账的入口，版本更新更不得触碰云端数字。
      }
    } catch (e) {}
    // —— 开发者诊断工具：查看云端权威台账 + 最近 50 条流水（每颗番薯的来源都可追溯）——
    // 用途：搞清「口袋里的数字到底是哪来的」。云端 get 成功时口袋显示的就是这里的 potatoBank。
    // 用法（微信开发者工具 Console）：__auditPotatoLedger()
    try {
      var _g2 = resolveGlobalObject();
      if (_g2) {
        _g2.__auditPotatoLedger = function (cb) {
          if (!giftCloudEnabled()) { console.warn('[gift] 云端未启用（检查 game.js 的 CLOUD_ENV）'); if (cb) cb(false, 'no-cloud'); return; }
          safeCloudCall({
            name: 'account',
            data: { action: 'audit' },
            success: function (res) {
              var p = res && res.result ? res.result : res;
              if (p && p.ok === true) {
                console.warn('[gift] 云端权威余额 potatoBank = ' + p.potatoBank + ' 累计获得 totalEarned = ' + p.totalEarned);
                console.warn('[gift] 最近流水（每颗的来源）：');
                var log = p.grantLog || [];
                for (var i = 0; i < log.length; i++) {
                  console.warn('  #' + (log.length - i) + ' ' + JSON.stringify(log[i]));
                }
                if (!log.length) console.warn('  （无流水记录）');
                console.warn('[gift] 台账只读：v227 起已删除一切清零入口，云端番薯只能靠正常收支变动。');
              } else {
                console.warn('[gift] audit 返回异常（很可能 account 云函数是旧版，需重新上传部署 cloudfunctions/account）：ok=' +
                  (p && p.ok) + ' errMsg=' + ((p && p.errMsg) || '-') + ' code=' + ((p && p.code) || '-'));
              }
              if (cb) cb(p && p.ok === true, p);
            },
            fail: function (e) {
              console.warn('[gift] audit 调用失败（account 云函数未部署 / 环境不可达）：' + ' ' + (e && e.errMsg ? e.errMsg : e));
              if (cb) cb(false, e);
            }
          });
        };
        // [v5.9.22] 极简对账入口：只打印 3 个数字 + 最近一条过关上报，不会把整包结果丢进 Console
        // （整包结果含 50 条流水，Console 预览序列化会报 Maximum call stack size exceeded）
        // 用法：__bankCheck()
        _g2.__bankCheck = function (cb) {
          if (!giftCloudEnabled()) { console.warn('[gift] 云端未启用（检查 game.js 的 CLOUD_ENV）'); if (cb) cb(false, 'no-cloud'); return; }
          var localBank = Math.max(0, Math.round(Number(giftState.potatoBank) || 0));
          safeCloudCall({
            name: 'account',
            data: { action: 'audit' },
            success: function (res) {
              var p = res && res.result ? res.result : res;
              if (!p || p.ok !== true) {
                console.warn('[gift] bankCheck: audit 返回异常（account 云函数很可能还是旧版，需重新上传部署）：ok=' +
                  (p && p.ok) + ' errMsg=' + ((p && p.errMsg) || '-') + ' code=' + ((p && p.code) || '-'));
                if (cb) cb(false, p); return;
              }
              var auth = Math.max(0, Math.round(Number(p.potatoBank) || 0));
              console.warn('[gift] 口袋对账 → 本地 ' + localBank + ' / 云端 ' + auth + ' / 差 ' + (localBank - auth));
              if (p.lastClientBankAt) {
                var repAuth = Math.round(Number(p.lastClientBank || 0) - Number(p.lastClientBankDrift || 0));
                console.warn('[gift] 最近过关上报 → 客户端报 ' + Number(p.lastClientBank || 0) + ' / 云端当时 ' + repAuth +
                  ' / 偏差 ' + Number(p.lastClientBankDrift || 0) + ' / 关卡 ' + String(p.lastClientBankStage || '?') +
                  ' / 时间 ' + new Date(Number(p.lastClientBankAt)).toLocaleString());
              } else {
                console.warn('[gift] 最近过关上报 → 无记录（还没过关，或云函数是旧版没有 report_bank）');
              }
              var bl = p.clientBankLog || [];
              if (bl.length) console.warn('[gift] clientBankLog ' + bl.length + ' 条，最后一条：' + JSON.stringify(bl[bl.length - 1]));
              else console.warn('[gift] clientBankLog 为空');
              if (cb) cb(true, p);
            },
            fail: function (e) {
              console.warn('[gift] bankCheck 调用失败：' + ' ' + (e && e.errMsg ? e.errMsg : e));
              if (cb) cb(false, e);
            }
          });
        };
      }
    } catch (e) {}
    // [v5.9.22] 兜底桥：微信开发者工具的 Console 上下文有时拿不到游戏沙箱全局上的属性
    // （实测 GameGlobal=object 但 GameGlobal.__bankCheck=undefined），而 wx 是同一引用且 Console 里实测可用。
    // 因此把同一批调试入口再挂一份到 wx 上：Console 里用 wx.__bankCheck()。
    try {
      var _gDbg = resolveGlobalObject();
      if (_gDbg && typeof wx !== 'undefined' && wx) {
        var _dbgNames = ['__bankCheck', '__auditPotatoLedger', '__resetPotatoLedger', '__potatoDebug', '__openTutorial'];
        for (var _di = 0; _di < _dbgNames.length; _di++) {
          var _dn = _dbgNames[_di];
          if (typeof _gDbg[_dn] === 'function') { try { wx[_dn] = _gDbg[_dn]; } catch (eW) {} }
        }
      }
    } catch (e) {}
    // 云端余额回填后，若首页状态弹窗正展示「口袋里尚有 X 颗」则实时刷新数字
    // —— 修复「先弹 0 颗」时序：弹窗出现时云端发放可能还在路上，回填瞬间把标题改对。
    function refreshMenuStatusPopupBank() {
      try {
        if (dailyLoginPopup && dailyLoginPopup.active &&
            typeof dailyLoginPopup.title === 'string' &&
            dailyLoginPopup.title.indexOf('口袋里尚有') === 0) {
          dailyLoginPopup.title = '口袋里尚有 ' + Math.max(0, Math.round(Number(goldenPotatoBank()) || 0)) + ' 颗黄金番薯';
        }
      } catch (e) {}
    }
    function formatRecoveryTime(seconds) {
      seconds = Math.max(0, Math.ceil(Number(seconds) || 0));
      var m = Math.floor(seconds / 60), s = seconds % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    function showToastMessage(text, duration) {
      var msg = String(text || '');
      // 进入实际游玩后不再显示任何会遮挡画面的原生 Toast；
      // 保留内部 toastState 为空，避免广告未开通等提示盖住关卡。
      if (scene === 'playing') {
        toastState = { text: '', timer: 0 };
        return;
      }
      toastState = { text: msg, timer: Math.max(0.8, Number(duration) || 2.2) };
      try { if (wx.showToast) wx.showToast({ title: toastState.text, icon: 'none', duration: Math.round(toastState.timer * 1000) }); } catch(e) {}
    }

    var rewardedVideoAd = null;          // 默认/兜底实例（保留兼容）
    var rewardedAdById = {};             // [V5.9.50] adUnitId -> 实例，按 ID 去重，避免重复注册 onClose 导致多次回调
    // [v111] 广告诊断：以前 onError 的 errCode/errMsg 直接丢弃，真机只会看到「广告未完整观看」，无法定位
    //   到底是「广告位无填充 / 未过审 / 网络 / 用户提前关」。现在每个关键节点写 GameGlobal.__adDiag，
    //   真机控制台读它即可一眼定性（最近 40 条）。
    var adDiag = { events: [], last: '' };
    function adDiagLog(entry) {
      try {
        if (!entry) return;
        entry.t = Date.now();
        adDiag.events.push(entry);
        if (adDiag.events.length > 40) adDiag.events.shift();
        adDiag.last = String(entry.phase || '');
        if (typeof GameGlobal !== 'undefined') GameGlobal.__adDiag = adDiag;
      } catch (ignoreAdDiag) {}
    }
    // [v111] 看门狗：show() 后若 60s 内既不 onClose 也不 onError，pending 会永久挂着，
    //   之后每次点广告都走「广告正在准备中」直接 false —— 表现为「广告再也弹不出来」。
    var pendingRewardedTimer = null;
    var pendingRewardedCallback = null;  // [v125] 修复 v111 看门犬漏声明：未声明时严格模式下读它会抛 ReferenceError，导致点广告/分享/放弃复活整条链崩溃。
    // [v226] 「看完广告必到账」兜底：微信激励视频总共只有 onClose 一个终态回调（isEnded 判断是否看完），
    //   真机上它偶发不触发，玩家看完后停在广告结束页迟迟不点关闭时也不会触发 → pending 一直挂着，番薯就是不到账。
    //   这里记录「真正开始展示的时刻」与「是否经历过前后台切换」，回到小游戏时由 onShow 兜底结算：
    //   onClose 优先（正常情况它先到），400ms 内没来且已展示够久 = 视为完整看完，当场到账，不再有任何「领奖」按钮。
    var pendingRewardedShownAt = 0;      // >0 表示广告已真正展示（不是加载失败）
    var pendingRewardedHideSeen = false;  // 展示期间是否进过后台（微信广告是全屏原生页，必然会）
    var pendingRewardedWatchdogExtended = false;
    var adResumeSettleTimer = null;
    var AD_ENDED_MIN_MS = 6000;          // 展示够 6 秒即视为看完（最短广告档 6~15 秒），提前关闭的一律不到账
    var AD_PENDING_TIMEOUT_MS = 60000;
    function clearAdPending() {
      if (pendingRewardedTimer) { try { clearTimeout(pendingRewardedTimer); } catch (e) {} pendingRewardedTimer = null; }
      if (adResumeSettleTimer) { try { clearTimeout(adResumeSettleTimer); } catch (eR) {} adResumeSettleTimer = null; }
      pendingRewardedCallback = null;
      pendingRewardedShownAt = 0;
      pendingRewardedHideSeen = false;
      pendingRewardedWatchdogExtended = false;
    }
    // —— 插屏广告（补充变现位）——
    var interstitialAd = null;
    var lastInterstitialShownAt = 0;
    var INTERSTITIAL_MIN_INTERVAL = 180 * 1000; // [v5.9.37] 90s→180s：插屏只在回首页触发，间隔拉长避免复活后连续死亡被平台判超频
    // —————— [v5.9.35] 原生模板广告（替代已停止维护的格子广告）——————
    // 官方文档（2026-11 核实）：
    //   · wx.createGridAd（格子广告）自基础库 **2.30.2** 起停止维护，本项目跑 2.30.4，已超过；
    //   · wx.createBannerAd 自基础库 **3.5.5** 起停止维护，官方指定改用 wx.createCustomAd；
    //   · wx.createCustomAd（原生模板广告）基础库 **2.11.1** 起支持，是当前推荐做法，
    //     后台选「矩阵格子」模板即可得到格子广告的视觉形态。
    // 摆放策略（关键）：绝对不能挡操作。首页底部 828~960 全是热区
    // （PLAY 270,808 r116 / 排行榜 172,888 r60 / 皮肤 270,895 r58），所以首页不放。
    // 只在「奖励弹窗」打开时贴屏幕底边显示——此时弹窗垂直居中、背景已暗化，
    // 面板底部留白 = (960 - panelH) / 2，留白不足就直接不显示，宁可不赚也不压按钮。
    var nativeAd = null;
    var nativeAdHeight = 0;
    var nativeAdVisible = false;
    var NATIVE_AD_SAFE_GAP = 10;       // 广告与屏幕底边的安全间距（物理 px）
    var NATIVE_AD_MIN_CLEARANCE = 90;  // 可用留白的下限（物理 px），低于此值不展示
    var pendingShareRewardCallback = null;
    var pendingShareRewardStartedAt = 0;
    // 分享接口无法返回实际收件人或可靠的发送成功结果。
    // 本流程以“原生分享面板已打开，并从微信分享界面返回小游戏”作为复活触发点。
    var shareReviveExternalPhase = 0;
    var shareRewardClaimedAt = 0;
    var shareViewPageResumePending = false;
    var shareReviveHideObserved = false;
    var shareReviveHiddenAt = 0;
    var shareResumeGuardActive = false;
    function completePendingShareReward(ok, message) {
      var cb = pendingShareRewardCallback;
      pendingShareRewardCallback = null;
      pendingShareRewardStartedAt = 0;
      shareReviveHideObserved = false;
      shareReviveHiddenAt = 0;
      // 每日任务：分享给好友 1 次 → +1 黄金番薯（仅真实分享成功时计，每天限 1 次）。
      // [v5.9.29] deferred：分享回来可能还在对局里，绝不就地发请求，交给静默队列。
      if (ok) { try { creditDailyTask('share', { deferred: true }); } catch (ignoreShareTask) {} }
      if (cb) cb(!!ok, String(message || ''));
    }
    // [v111] reason 第二参数：把「加载失败 / 超时 / 提前关闭」区分开，给玩家准确话术。
    function completeRewardedAd(ok, reason) {
      var cb = pendingRewardedCallback;
      clearAdPending();
      adDiagLog({ phase: (ok ? 'complete:ok' : 'complete:fail'), reason: String(reason || ''), ended: !!ok });
      // [2026-12-07] 结算/广告回调兜底：cb 里可能触发发奖、结算、滚分等整条业务链，
      // 任何异常若逃进微信 errorReport，开发者工具 IDE 注入层就会在
      // shouldIgnoreError → Array.some 递归爆栈（红字 + 卡数秒）。这里统一降级为 console.warn。
      if (cb) {
        try { cb(!!ok, String(reason || '')); }
        catch (adCallbackError) {
          try { console.warn('[ad] 奖励回调异常已拦截：' + (adCallbackError && adCallbackError.message ? adCallbackError.message : String(adCallbackError))); } catch (ignoreAdLog) {}
        }
      }
    }
    // [v226] 回到小游戏时给广告收口：这是「看完广告必到账」的兜底闸门。
    //   时序：广告关闭 → 微信先派 onClose → 再 onShow。若 onClose 正常到达，这里直接跳过；
    //   若 onClose 丢失（真机有过）或玩家在结束页停留很久才回来，则 400ms 后按「已展示时长」判定，
    //   够久即算完整看完 → 走与 onClose 完全相同的 completeRewardedAd(true)，业务侧照常 +1 到账。
    //   防刷：只有玩家自己点了广告（pending 存在）才可能结算；中途关闭时展示时长不足 6 秒，一律判未完成。
    function rewardedAdSettleOnResume() {
      if (!pendingRewardedCallback) return;
      if (!pendingRewardedShownAt) return;   // 还没真正开播（加载失败/拒绝展示）→ 交给原逻辑处理
      if (adResumeSettleTimer) { try { clearTimeout(adResumeSettleTimer); } catch (eClearResume) {} }
      adResumeSettleTimer = setTimeout(function () {
        adResumeSettleTimer = null;
        if (!pendingRewardedCallback) return;   // onClose 已经抢先给出结论，绝不重复结算
        var shownMs = Date.now() - pendingRewardedShownAt;
        var ended = shownMs >= AD_ENDED_MIN_MS;
        adDiagLog({ phase: ended ? 'resume:ended' : 'resume:early', shownMs: shownMs, hideSeen: pendingRewardedHideSeen });
        completeRewardedAd(ended, ended ? '' : '提前关闭');
      }, 400);
    }
    // [V5.9.50] 解析广告位 ID：kind='short' 短广告位(后台15秒档) / 'long' 长广告位(后台30秒档) / 其余默认位。
    // 短/长位未填时自动回退到默认 rewardedVideoAdUnitId（时长暂不区分，后台建好两个广告位再填 ID）。
    function resolveRewardedAdUnitId(kind) {
      var fallback = String(monetizationConfig.rewardedVideoAdUnitId || '').trim();
      if (kind === 'short') {
        var s = String(monetizationConfig.shortRewardedAdUnitId || '').trim();
        return s || fallback;
      }
      if (kind === 'long') {
        var l = String(monetizationConfig.longRewardedAdUnitId || '').trim();
        return l || fallback;
      }
      return fallback;
    }
    // [V5.9.66] 关键修复：启用多例模式 multiton:true。
    //   官方明确：MP 后台对「单个广告位」设置的时长档（6-15秒 / 6-30秒），只有启用多例模式的广告单元才生效；
    //   不传 multiton（默认 false）时，后台给短位设的 6-15 秒不生效 → 微信按默认广告池下发光影素材（常见 30 秒），
    //   这正是「代码 ID 全对、真机刷短广告仍是长广告」的根因。基础库 2.8.0+ 支持，本项目 2.30.4 满足。
    //   实例数量仍按 adUnitId 去重缓存（最多 default/short/long 三个），不会因多例而重复注册监听或无限增长。
    function getRewardedAdByKind(kind) {
      var adUnitId = resolveRewardedAdUnitId(kind);
      if (!adUnitId || typeof wx === 'undefined' || !wx.createRewardedVideoAd) return null;
      // [v247] 开发者工具也要真实播放广告：默认 'off' 就创建真实实例，播微信官方测试广告。
      //   仅 fail 排障模式不创建；onClose/onError 回调已逐段 try/catch 兜底。
      var simNow = adSimMode();
      if (simNow === 'fail') return null;
      if (rewardedAdById[adUnitId]) return rewardedAdById[adUnitId];
      try {
        var ad = wx.createRewardedVideoAd({ adUnitId: adUnitId, multiton: true });
        // [2026-12-07] onClose/onError 本体也兜底：注册时的 try 只覆盖注册动作，
        // 回调真正执行时早已脱离那层 try；异常逃进 errorReport 会触发 IDE 递归爆栈红字。
        if (ad.onLoad) ad.onLoad(function() { adDiagLog({ phase: 'onLoad', adUnitId: adUnitId }); });
        if (ad.onClose) ad.onClose(function(res) {
          try {
            adDiagLog({ phase: 'onClose', adUnitId: adUnitId, isEnded: !!(res && res.isEnded === true) });
            completeRewardedAd(!res || res.isEnded === true, (!res || res.isEnded === true) ? '' : '用户提前关闭');
          }
          catch (adCloseError) { try { console.warn('[ad] onClose 异常已拦截：' + String(adCloseError)); } catch (ignoreCloseLog) {} }
        });
        if (ad.onError) ad.onError(function(err) {
          try {
            var ec = err && err.errCode !== undefined ? err.errCode : (err && err.code !== undefined ? err.code : '');
            var em = err && (err.errMsg || err.message) ? String(err.errMsg || err.message).slice(0, 180) : '';
            adDiagLog({ phase: 'onError', adUnitId: adUnitId, errCode: ec, errMsg: em });
            completeRewardedAd(false, 'fail:' + ec + ':' + em);
          }
          catch (adErrError) { try { console.warn('[ad] onError 异常已拦截：' + String(adErrError)); } catch (ignoreErrLog) {} }
        });
        if (ad.load) {
          try {
            var lp = ad.load();
            if (lp && lp.then) lp.then(function(){ adDiagLog({ phase: 'load:ok', adUnitId: adUnitId }); },
              function(le){ adDiagLog({ phase: 'load:fail', adUnitId: adUnitId, errMsg: String((le && (le.errMsg || le.message)) || le || '').slice(0, 180) }); });
          } catch (ignoreLoadCall) {}
        }
        rewardedAdById[adUnitId] = ad;
        return ad;
      } catch(e) { return null; }
    }
    function initRewardedVideoAd() {
      // [v247] 开发者工具也预创建真实激励视频实例（用户要求 IDE 内也能看广告、看完才发）。
      // getRewardedAdByKind 内已按 adSimMode 短路 fail；创建失败会返回 null，不影响启动。
      rewardedVideoAd = getRewardedAdByKind('default');
      // 预加载短/长两个位（若 ID 与默认相同会复用同一实例，不会重复注册监听）。
      getRewardedAdByKind('short');
      getRewardedAdByKind('long');
    }
    // [v247] 铁律：没播完广告绝不发番薯；但开发者工具也要能真实看广告、看完才发。
    //   · 真机 & 开发者工具默认 'off'：一律走真实 createRewardedVideoAd → show → onClose，
    //     只有 onClose(isEnded=true) 或真实展示时长兜底才发奖；开发者工具播微信官方测试广告。
    //   · 'fail' 排障：不发奖也不播；'force' 与 off 等效（兼容旧排障写法）。
    //   · 'ok' 模拟看完已彻底删除，devGrantRewardedAd 后门已封死，任何环境不得跳过广告直发。
    function adSimMode() {
      try {
        if (typeof GameGlobal !== 'undefined' && GameGlobal.__sxAdSim != null) {
          var v = String(GameGlobal.__sxAdSim);
          if (v === 'fail' || v === 'force') return v;
        }
      } catch (eSimRead) {}
      return 'off';
    }
    function showRewardedAd(reason, done, kind) {
      done = typeof done === 'function' ? done : function(){};
      // [v247] 开发者工具也走真实广告：默认 'off' 直接到 getRewardedAdByKind 创建并播放，
      //   只有模拟失败 'fail' 才短路。发奖完全交给 onClose(isEnded) / 真实展示时长兜底，
      //   没看完绝不发奖。fail 分支必须排在 getRewardedAdByKind 之前。
      var simMode = adSimMode();
      if (simMode === 'fail') {
        adDiagLog({ phase: 'sim:fail', reason: reason, kind: kind || 'default' });
        try { console.log('[ad] 失败模拟：按未看完处理，不发奖励'); } catch (eSimHeadLog) {}
        done(false, 'fail:sim:排障模拟失败，不发奖励');
        return;
      }
      var ad = getRewardedAdByKind(kind || 'default');
      // [V5.9.56 诊断] 打印本次实际使用的广告位，区分「代码走错分支」与「后台时长档配错」：
      //   reason=revive_short + adUnitId=adunit-5de428... → 代码正确走短广告位，若仍弹30秒则为后台时长档未设15秒；
      //   reason=revive_long  + adUnitId=adunit-90262... → 库存=0走了长广告分支（送1颗），属规则设计。
      try { console.log('[ad] ★本次点击实际播放★ reason=' + reason + ' kind=' + (kind || 'default') + ' adUnitId=' + resolveRewardedAdUnitId(kind || 'default')); } catch (logErr) {}
      if (pendingRewardedCallback) { showToastMessage('广告正在准备中'); done(false, 'busy'); return; }
      if (monetizationConfig.devGrantRewardedAd === true) {
        // [v246] 曾经的后门：配置 true 就 280ms 后 done(true) 白送奖励。现在彻底封死。
        adDiagLog({ phase: 'config:devgrant:ignored', reason: reason });
        try { console.warn('[ad] 配置 devGrantRewardedAd=true 已忽略：禁止跳过广告发奖励'); } catch (eDevGrantLog) {}
        done(false, 'fail:config:禁止跳过广告发奖励');
        return;
      }
      if (!ad) {
        // 到达此分支说明：广告位未申请（无 adUnitId）且非开发模拟 → 预留态，不发放奖励。
        var noAdWhy = rewardedAdReserved() ? '广告位申请中，暂不可用' : '广告位尚未配置';
        adDiagLog({ phase: 'no:ad', reason: reason, kind: kind || 'default', why: noAdWhy });
        showToastMessage(noAdWhy);
        done(false, noAdWhy);
        return;
      }
      pendingRewardedCallback = done;
      pendingRewardedShownAt = 0;           // [v226] 先清空：只有真正 show 成功才算「已展示」
      pendingRewardedHideSeen = false;
      pendingRewardedWatchdogExtended = false;
      adDiagLog({ phase: 'show', reason: reason, kind: kind || 'default', adUnitId: resolveRewardedAdUnitId(kind || 'default') });
      try {
        // 看门狗：60s 没有任何终态就解锁，避免一次卡死导致「广告再也弹不出来」。
        if (pendingRewardedTimer) { try { clearTimeout(pendingRewardedTimer); } catch (e) {} }
        pendingRewardedTimer = setTimeout(function () {
          if (!pendingRewardedCallback) return;
          // [v226] 关键修复：玩家把广告看完了、但停在广告结束页不点关闭时，旧逻辑 60s 一到就判 timeout 并清空回调，
          //   等他从广告页回来时那次广告已被丢弃 → 番薯永久不到账（用户这次报的就是这个）。
          //   现在：只要确实展示够 6 秒，就只延长一次看门狗、保持 pending，等他回到小游戏由 onShow 兜底结算。
          if (pendingRewardedShownAt && (Date.now() - pendingRewardedShownAt) >= AD_ENDED_MIN_MS && !pendingRewardedWatchdogExtended) {
            pendingRewardedWatchdogExtended = true;
            adDiagLog({ phase: 'watchdog:extend', shownMs: Date.now() - pendingRewardedShownAt });
            pendingRewardedTimer = setTimeout(function () {
              if (!pendingRewardedCallback) return;
              adDiagLog({ phase: 'timeout', reason: reason, adUnitId: resolveRewardedAdUnitId(kind || 'default') });
              var cbT = pendingRewardedCallback;
              clearAdPending();
              try { cbT(false, 'timeout'); } catch (ignoreTimeoutCb2) {}
            }, AD_PENDING_TIMEOUT_MS);
            return;
          }
          adDiagLog({ phase: 'timeout', reason: reason, adUnitId: resolveRewardedAdUnitId(kind || 'default') });
          var cb = pendingRewardedCallback;
          clearAdPending();
          try { cb(false, 'timeout'); } catch (ignoreTimeoutCb) {}
        }, AD_PENDING_TIMEOUT_MS);
        var shown = ad.show();
        // [v226] 记下「真实开始播放」的时刻，这是兜底结算的唯一依据。
        //   不能直接用 show() 返回的那一刻：show() 会先等素材下载（可能几秒），期间玩家误切后台再回来会被误判成看过。
        //   有 Promise 就等它 resolve（= 广告真正上屏）；老基础库没有 then 时，300ms 后才认为已上屏。
        try {
          if (shown && shown.then) shown.then(function () { pendingRewardedShownAt = Date.now(); }, function () {});
          else setTimeout(function () { if (pendingRewardedCallback && !pendingRewardedShownAt) pendingRewardedShownAt = Date.now(); }, 300);
        } catch (ignoreShownP) {}
        if (shown && shown.catch) shown.catch(function(err) {
          // 区分网络错误与其他错误
          var em = String((err && (err.errMsg || err.message)) || err || '');
          var isNet = /network|timeout|超时/i.test(em);
          var msg = isNet ? '网络不可用，请检查网络后重试' : '广告加载失败，正在重试…';
          var why = isNet ? '网络不可用' : '广告加载失败';
          adDiagLog({ phase: 'show:reject', reason: reason, errMsg: em.slice(0, 180) });
          showToastMessage(msg);
          if (!ad.load) { completeRewardedAd(false, why); return; }
          try {
            ad.load().then(function(){ return ad.show(); }).catch(function(le){
              adDiagLog({ phase: 'show:retry:fail', reason: reason, errMsg: String((le && (le.errMsg || le.message)) || le || '').slice(0, 180) });
              // [v111] 默认位重试仍失败 → 自动改试短广告位（v5.9.68 真机验证过可播），避免一个广告位坏掉就完全弹不出。
              var primaryId = resolveRewardedAdUnitId(kind || 'default');
              var shortId = String(monetizationConfig.shortRewardedAdUnitId || '').trim();
              var defaultId = String(monetizationConfig.rewardedVideoAdUnitId || '').trim();
              // [v237] 原来只做「默认位 → 短位」单向兜底：走短位时短位自己坏掉就没有第二手，
              //   玩家会看到「短广告永远播不出来」。现在补成双向：短位失败 → 回落默认位。
              var altKind = '';
              if (kind === 'short' && defaultId && defaultId !== primaryId) altKind = 'default';
              else if (shortId && shortId !== primaryId) altKind = 'short';
              var nextAd = altKind ? getRewardedAdByKind(altKind) : null;
              if (nextAd) {
                adDiagLog({ phase: altKind === 'short' ? 'show:fallback:short' : 'show:fallback:default', reason: reason, adUnitId: resolveRewardedAdUnitId(altKind) });
                pendingRewardedCallback = done;
                try {
                  var fb = nextAd.show();
                  if (fb && fb.catch) fb.catch(function(fe){
                    adDiagLog({ phase: 'show:fallback:fail', reason: reason, errMsg: String((fe && (fe.errMsg || fe.message)) || fe || '').slice(0, 180) });
                    completeRewardedAd(false, why + '，请重试或改用其他方式');
                  });
                } catch (ignoreFb) { completeRewardedAd(false, why); }
              } else completeRewardedAd(false, why + '，请重试或改用其他方式');
            });
          } catch (ignoreRetry) { completeRewardedAd(false, why); }
        });
      } catch(e) { adDiagLog({ phase: 'show:throw', reason: reason, errMsg: String(e).slice(0, 180) }); completeRewardedAd(false, '广告调用异常'); }
    }
    function initInterstitialAd() {
      // [v244/v246] devtools 下 wx.createInterstitialAd 会让 IDE 广告 SDK 初始化 worker 失败，
      //   抛 `worker path empty` 并进 errorReport → 注入层递归爆栈卡 2~5 秒。真机恒开，零改动。
      //   v246 起不再借用 adSimMode：激励视频恢复真实调用后不能用它判断插屏是否可用。
      if (isDevtools) return;
      var adUnitId = String(monetizationConfig.interstitialAdUnitId || '');
      if (!adUnitId || typeof wx === 'undefined' || !wx.createInterstitialAd) return;
      try {
        interstitialAd = wx.createInterstitialAd({ adUnitId: adUnitId });
        if (interstitialAd.onError) interstitialAd.onError(function() {}); // 静默兜底，绝不影响玩法
        if (interstitialAd.onClose) interstitialAd.onClose(function() {});
      } catch (e) { interstitialAd = null; }
    }
    // 在死亡结算页等自然断点调用：fire-and-forget，与奖励无关，失败静默。
    // [v5.9.35] 改为返回「本次是否真的弹了插屏」，供原生模板广告互斥判断用
    // —— 插屏是全屏覆盖，再叠一个底部广告既难看也可能触平台频次限制。
    function maybeShowInterstitialAd() {
      if (monetizationConfig.devGrantInterstitialAd === true) return false; // 开发期不弹真实插屏
      if (!interstitialAd) return false;
      var t = nowMs();
      if (t - lastInterstitialShownAt < INTERSTITIAL_MIN_INTERVAL) return false; // 频次节流
      lastInterstitialShownAt = t;
      try {
        var p = interstitialAd.show();
        if (p && p.catch) p.catch(function() {
          if (interstitialAd.load) interstitialAd.load().then(function() { return interstitialAd.show(); }).catch(function(){});
        });
      } catch (e) { return false; /* 静默 */ }
      return true;
    }
    // —————— [v5.9.35] 原生模板广告（矩阵格子）——————
    // 参数依据官方文档 wx.createCustomAd：adUnitId 必填；adIntervals 必填且 >= 30 秒；
    // style 必填 left/top/width（**没有 height**，高度由模板决定，必须在 onResize 里拿实际值）。
    function initNativeAd() {
      // [v244/v246] 同 initInterstitialAd：devtools 下 wx.createCustomAd 也触发 worker path empty 爆栈。
      if (isDevtools) return;
      var adUnitId = String(monetizationConfig.nativeAdUnitId || '');
      if (!adUnitId || typeof wx === 'undefined' || !wx.createCustomAd) return;
      try {
        nativeAd = wx.createCustomAd({
          adUnitId: adUnitId,
          adIntervals: 30,
          style: { left: 0, top: Math.max(0, Math.round(screenH - 120)), width: Math.round(screenW) }
        });
        if (nativeAd.onResize) nativeAd.onResize(function (size) {
          nativeAdHeight = Math.round(Number(size && size.height) || 0);
          // 拿到真实高度后重新贴底，避免不同模板高度不一致导致压住内容。
          try {
            nativeAd.style.top = Math.max(0, Math.round(screenH - nativeAdHeight - NATIVE_AD_SAFE_GAP));
            nativeAd.style.width = Math.round(screenW);
          } catch (ignoreResizeStyle) {}
        });
        if (nativeAd.onError) nativeAd.onError(function () { hideNativeAd(); });
      } catch (e) { nativeAd = null; }
    }
    // —————— [v5.9.36] 广告位自检 ——————
    // 填完 adUnitId 后唯一需要看的诊断：编译启动时在控制台打印一行，直说三处有没有真的读进去。
    // 只读配置、不发任何网络请求、不碰玩法。
    function validateAdUnitId(raw) {
      var s = String(raw || '').trim();
      if (!s) return { ok: false, why: '未填写（留空）' };
      // 广告位 ID 形如 adunit-xxxxxxxxxxxxxxxx；只做宽松校验，避免误报干扰排查。
      if (s.toLowerCase().indexOf('adunit-') !== 0) return { ok: false, why: '格式不对，应以 adunit- 开头' };
      if (s.replace(/^adunit-/i, '').length < 8) return { ok: false, why: 'ID 偏短，可能没复制完整' };
      return { ok: true, why: '' };
    }
    function logAdUnitStatus() {
      try {
        var items = [
          ['激励视频', monetizationConfig.rewardedVideoAdUnitId, !!rewardedVideoAd],
          ['插屏', monetizationConfig.interstitialAdUnitId, !!interstitialAd],
          ['原生模板', monetizationConfig.nativeAdUnitId, !!nativeAd]
        ];
        var parts = [];
        var ready = 0;
        for (var i = 0; i < items.length; i++) {
          var check = validateAdUnitId(items[i][1]);
          if (check.ok && items[i][2]) { ready++; parts.push(items[i][0] + ' 已就绪'); }
          else if (check.ok) parts.push(items[i][0] + ' ID 已填但未创建成功');
          else parts.push(items[i][0] + ' ' + check.why);
        }
        console.log('[ad] 广告位自检：' + parts.join(' / ') + '（' + ready + '/3 就绪）' + (isDevtools ? '；开发者工具播放微信官方测试广告，看完才发奖' : ''));
        // [V5.9.50] 短/长复活广告位诊断（留空=回退默认位，时长暂不区分，属正常预留态）。
        var shortId = String(monetizationConfig.shortRewardedAdUnitId || '').trim();
        var longId = String(monetizationConfig.longRewardedAdUnitId || '').trim();
        // [V5.9.65] 澄清文案：本行只是「启动时配置清单」，不是任何一次点击的结果。
        //   用户在开发者工具看到「长=回退默认（30秒）」误以为点短广告走了长广告，实际点击结果看下方
        //   showRewardedAd 里的 [ad] show（那行才带 reason/kind/adUnitId 的真实分发）。
        console.log('[ad] 【仅配置清单·非点击结果】复活广告位配置：短位=' + (shortId || '未填→回退默认') + ' / 长位=' + (longId || '未填→回退默认') + '。本行在启动时打印一次，长位留空属正常预留态，与「看短广告」点击无关；本次点击实际用的广告位请看 [ad] show 那行的 adUnitId。');
        if (ready < 3) console.log('[ad] 提示：留空即不展示该广告位，属正常预留态；填 ID 后需重新编译才生效');
        if (monetizationConfig.devGrantRewardedAd === true || monetizationConfig.devGrantInterstitialAd === true) {
          console.warn('[ad] 警告：devGrant* 仍为 true，此时不会走真实广告，上传前务必改回 false');
        }
        // [v111] 广告失败真因排查：点广告失败后，控制台输入 GameGlobal.__adDiag 即可看到
        //   onError 的 errCode/errMsg（如 1004 无填充 / 1001 ID 无效）或 timeout。
        console.log('[ad] 诊断：广告点不开时读 GameGlobal.__adDiag（含 onError errCode/errMsg、show 拒绝原因、超时）。');
      } catch (ignoreAdStatusLog) {}
    }

    // —————— [2026-12-08 游戏圈推荐] 微信官方推荐组件封装 ——————
    // 能力：拉起微信「游戏圈推荐」组件，玩家从画风/玩法/体验维度推荐游戏 →
    //       内容进「发现-游戏」好友动态；推荐成功后服务端发 10 颗番薯（每日一次）。
    // 基础库：wx.createPageManager 需 3.7.6+；destroy 回调的 isRecommended 需 3.8.6+。
    //   低版本拿不到 isRecommended 时，按「show 成功且用户关闭组件」计为已推荐（宽松，
    //   但服务端 credit_task 每日幂等，最长 24h 只到账一次，刷不出多余番薯）。
    // OPENLINK 是官方固定常量（评价与推荐文档给出），原样使用，不要改。
    var GAME_RECOMMEND_OPENLINK = 'TWFRCqV5WeM2AkMXhKwJ03MhfPOieJfAsvXKUbWvQFQtLyyA5etMPabBehga950uzfZcH3Vi3QeEh41xRGEVFw';
    var RECOMMEND_COOLDOWN_MS = 24 * 60 * 60 * 1000;
    var RECOMMEND_LAST_KEY = 'super_tongue_axi_recommend_last_at';
    var recommendMgr = { manager: null, loading: false, lastAttemptAt: 0 };
    function gameRecommendApiReady() {
      return typeof wx !== 'undefined' && typeof wx.createPageManager === 'function';
    }
    // [v343] 内存缓存：渲染状态每帧都会问冷却状态，不能每帧 getStorageSync（真机实测单次 34~76ms jank）。
    //   该 key 只有 markRecommendedAndReward 会写（写入时同步刷缓存），无外部写方，缓存恒一致。
    var recommendLastAtCache = { loaded: false, value: 0 };
    function recommendLastAt() {
      if (!recommendLastAtCache.loaded) {
        try { recommendLastAtCache.value = Math.max(0, Number(wx.getStorageSync(RECOMMEND_LAST_KEY)) || 0); } catch (e) { recommendLastAtCache.value = 0; }
        recommendLastAtCache.loaded = true;
      }
      return recommendLastAtCache.value;
    }
    function recommendCoolingDown() {
      // 以「上次成功推荐并到账」的时间为准；失败/未推荐不写时间戳，玩家可立即重试。
      var last = recommendLastAt();
      return last > 0 && (Date.now() - last) < RECOMMEND_COOLDOWN_MS;
    }
    function gameRecommendDiag(patch) {
      try {
        var g = typeof GameGlobal !== 'undefined' ? GameGlobal : {};
        var d = g.__gameRecommendDiag || (g.__gameRecommendDiag = { events: [] });
        d.events.push(Object.assign({ at: Date.now() }, patch || {}));
        if (d.events.length > 40) d.events.shift();
        g.__gameRecommendDiag = d;
      } catch (ignoreDiag) {}
    }
    function markRecommendedAndReward() {
      // 记录 24h 冷却 + 走每日任务幂等发奖（服务端定价 10 颗）。
      try { wx.setStorageSync(RECOMMEND_LAST_KEY, Date.now()); recommendLastAtCache.value = Date.now(); recommendLastAtCache.loaded = true; } catch (e) {}
      try { creditDailyTask('game_recommend', null); } catch (eCredit) {
        gameRecommendDiag({ phase: 'credit:fail', msg: String(eCredit && eCredit.message || eCredit) });
      }
      gameRecommendDiag({ phase: 'rewarded' });
      showToastMessage('感谢推荐 · 黄金番薯 +10');
    }
    function showGameRecommend(source) {
      if (!gameRecommendApiReady()) {
        gameRecommendDiag({ phase: 'unsupported', source: source || '' });
        showToastMessage('当前微信版本暂不支持推荐，请升级微信');
        return;
      }
      if (recommendCoolingDown()) {
        showToastMessage('今天已经推荐过啦，明天再来');
        return;
      }
      var now = Date.now();
      if (now - recommendMgr.lastAttemptAt < 2000) return; // 去重：连点 2 秒内只认一次
      recommendMgr.lastAttemptAt = now;
      gameRecommendDiag({ phase: 'show', source: source || '' });
      function doShow() {
        var mgr = recommendMgr.manager;
        if (!mgr) { gameRecommendDiag({ phase: 'no-manager' }); return; }
        // destroy 回调：3.8.6+ 带 isRecommended；低版本无该字段 → 按「展示后关闭」计推荐。
        var settled = false;
        try {
          if (typeof mgr.on === 'function') {
            mgr.on('destroy', function(res) {
              if (settled) return;
              settled = true;
              var recommended = !!(res && res.isRecommended === true);
              gameRecommendDiag({ phase: 'destroy', isRecommended: recommended, hasFlag: !!(res && 'isRecommended' in res) });
              if (recommended) markRecommendedAndReward();
              else showToastMessage('已关闭推荐');
            });
          }
        } catch (eOn) { gameRecommendDiag({ phase: 'on:fail', msg: String(eOn && eOn.message || eOn) }); }
        var p;
        try { p = mgr.show(); } catch (eShow) {
          gameRecommendDiag({ phase: 'show:throw', msg: String(eShow && eShow.message || eShow) });
          showToastMessage('推荐组件打开失败，请稍后再试');
          return;
        }
        if (p && typeof p.catch === 'function') {
          p.catch(function(err) {
            gameRecommendDiag({ phase: 'show:reject', msg: String((err && (err.errMsg || err.message)) || err || '').slice(0, 180) });
            if (!settled) { settled = true; showToastMessage('推荐组件打开失败，请稍后再试'); }
          });
        }
        // 低版本兜底：3.8.6 以下 destroy 不带 isRecommended，这里按 show 成功计为已推荐。
        // 延迟判定，给 destroy 回调优先；同时服务端每日幂等，不会重复发。
        if (p && typeof p.then === 'function') {
          p.then(function() {
            setTimeout(function() {
              if (settled) return;
              settled = true;
              gameRecommendDiag({ phase: 'show:fallback-legacy' });
              markRecommendedAndReward();
            }, 1200);
          }).catch(function() {});
        }
      }
      if (recommendMgr.manager) { doShow(); return; }
      if (recommendMgr.loading) return;
      recommendMgr.loading = true;
      try {
        var mgr = wx.createPageManager();
        var lp = mgr.load({ openlink: GAME_RECOMMEND_OPENLINK });
        var ready = function() {
          recommendMgr.loading = false;
          recommendMgr.manager = mgr;
          gameRecommendDiag({ phase: 'load:ok' });
          doShow();
        };
        var failed = function(err) {
          recommendMgr.loading = false;
          recommendMgr.manager = null;
          gameRecommendDiag({ phase: 'load:fail', msg: String((err && (err.errMsg || err.message)) || err || '').slice(0, 180) });
          showToastMessage('推荐组件加载失败，请稍后再试');
        };
        if (lp && typeof lp.then === 'function') lp.then(ready, failed);
        else ready();
      } catch (eCreate) {
        recommendMgr.loading = false;
        gameRecommendDiag({ phase: 'create:fail', msg: String(eCreate && eCreate.message || eCreate) });
        showToastMessage('推荐组件不可用，请升级微信');
      }
    }

    function hideNativeAd() {
      if (!nativeAd || !nativeAdVisible) return;
      nativeAdVisible = false;
      try { nativeAd.hide(); } catch (e) { /* 静默：广告异常绝不影响玩法 */ }
    }
    // clearancePx：弹窗底边到屏幕底边的可用空白（物理 px）。不够就宁可不展示。
    function maybeShowNativeAd(clearancePx) {
      if (!nativeAd || nativeAdVisible) return;
      var clearance = Number(clearancePx) || 0;
      var need = nativeAdHeight > 0 ? (nativeAdHeight + NATIVE_AD_SAFE_GAP * 2) : NATIVE_AD_MIN_CLEARANCE;
      if (clearance < need) return;
      // 高度已知时再贴一次底，保证与当前屏幕方向/尺寸一致（横竖屏切换兜底）。
      try {
        if (nativeAdHeight > 0) {
          nativeAd.style.top = Math.max(0, Math.round(screenH - nativeAdHeight - NATIVE_AD_SAFE_GAP));
        }
      } catch (ignoreShowStyle) {}
      nativeAdVisible = true;
      try {
        var p = nativeAd.show();
        if (p && p.catch) p.catch(function () { nativeAdVisible = false; });
      } catch (e) { nativeAdVisible = false; }
    }
    // 奖励弹窗的底部留白：面板垂直居中，留白 = (VIEW_H - panelH) / 2（逻辑 px）。
    // panelH 公式与 render_runtime.js 的 drawRewardDialogOverlay 保持一致
    // （头部 228 + 每卡 102 + 复活冷却 102 + 取消区 106，下限 480）。
    // 仅作展示判断用，算偏一点最多是不展示，不会压住按钮。
    function rewardDialogBottomClearancePx() {
      var st = rewardDialog || {};
      if (!st.active) return 0;
      var mode = st.mode === 'play' ? 'play' : 'revive';
      var claimed = mode === 'revive' && !!st.claimed;
      var cardCount = claimed ? 0 : (
        (st.adAvailable ? 1 : 0) + (mode === 'revive' && st.shareAvailable ? 1 : 0) +
        (mode === 'revive' && st.energyAvailable ? 1 : 0) + (mode === 'revive' && st.potatoAvailable ? 1 : 0) +
        (mode === 'revive' && st.freeReviveAvailable ? 1 : 0));
      var panelH = claimed ? 520 : Math.max(480, 228 + cardCount * 102 + (mode === 'revive' ? 102 : 0) + 106 + (mode === 'play' ? 20 : 0));
      var freeLogical = Math.max(0, (VIEW_H - panelH) / 2);
      return freeLogical * fitScale;
    }
    // 弹窗打开后延后一帧再决定，确保 rewardDialog 的可用项（adAvailable 等）已由
    // syncRewardDialogAvailability 算完，避免用到上一帧的旧状态。
    function syncNativeAdForRewardDialog() {
      if (!rewardDialog || !rewardDialog.active) { hideNativeAd(); return; }
      maybeShowNativeAd(rewardDialogBottomClearancePx());
    }
    // —— 广告位接入预留（腾讯广告位申请中）——
    // 三态：① 真实广告位已申请（adUnitId 非空且 wx.createRewardedVideoAd 可用）→ 走真实 SDK；
    //       ② 仅开发期模拟（devGrantRewardedAd === true）→ 自动判定成功，无需真实广告；
    //       ③ 未申请且非开发模拟（预留态）→ 不发放任何奖励，UI 提示“申请中”。
    // 向腾讯申请到广告位后的唯二改动：把 rewardedVideoAdUnitId 填为真实 ID，并把 devGrantRewardedAd 置为 false。
    function isRewardedAdLive() {
      return !!String(monetizationConfig.rewardedVideoAdUnitId || '').trim() && typeof wx !== 'undefined' && !!wx.createRewardedVideoAd;
    }
    function rewardedAdReserved() {
      // 广告位尚未申请（无 adUnitId 且非开发模拟）：预留态，不应发放任何奖励。
      return !isRewardedAdLive() && monetizationConfig.devGrantRewardedAd !== true;
    }
    function rewardedAdIsUsable() {
      if (isRewardedAdLive()) return true;                   // 真实广告位已申请
      return monetizationConfig.devGrantRewardedAd === true; // 仅开发期模拟
    }
    function shareRewardIsUsable() {
      return (typeof wx !== 'undefined' && typeof wx.shareAppMessage === 'function') || isDevtoolsRuntime();
    }
    var scenePackageReady = false;
    var scenePackageWaiters = [];
    var scenePlayRequestPending = false;
    try { scenePackageReady = readPackageReady('res_scene') || (typeof GameGlobal !== 'undefined' && GameGlobal.__superTongueSceneReady === true); } catch (sceneReadyReadError) {}
    function markScenePackageReady() {
      if (scenePackageReady) return;
      scenePackageReady = true;
      ensureStageBackgroundAsset(runtimeLevel);
      var waiters = scenePackageWaiters.slice();
      scenePackageWaiters.length = 0;
      for (var i = 0; i < waiters.length; i++) try { waiters[i](); } catch (waiterError) {}
    }
    try {
      if (typeof GameGlobal !== 'undefined') {
        GameGlobal.__superTongueSceneReadyListeners = GameGlobal.__superTongueSceneReadyListeners || [];
        GameGlobal.__superTongueSceneReadyListeners.push(markScenePackageReady);
        onPackageReady('res_scene', markScenePackageReady);
      }
    } catch (sceneListenerError) {}
    function whenScenePackageReady(callback) {
      if (scenePackageReady) { callback(); return true; }
      scenePackageWaiters.push(callback);
      // 主包启动后仍允许重新触发关卡分包；修复网络抖动、切后台或启动竞态后永久等待。
      try {
        if (typeof GameGlobal !== 'undefined' && typeof GameGlobal.__superTongueEnsureScenePackage === 'function') {
          GameGlobal.__superTongueEnsureScenePackage();
        }
      } catch (sceneEnsureError) {}
      showToastMessage('关卡资源加载中…', 1.2);
      return false;
    }

    function beginFormalPlay(stageToLoad, resetSession) {
      if (stageToLoad !== undefined && stageToLoad !== null) {
        var requested = clampStageIndex(stageToLoad);
        if (requested >= MAIN_STAGE_START) requested = Math.min(requested, Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE));
        loadStage(requested);
      }
      startRun(resetSession !== false);
    }
    function rewardRecoveryText() {
      var view = economyView();
      return view.recoverSeconds > 0 ? formatRecoveryTime(view.recoverSeconds) : formatRecoveryTime(Math.max(1, Math.round(RECOVERY_MS / 1000)));
    }
    function syncRewardDialogAvailability(message) {
      if (!rewardDialog.active) return;
      if (rewardDialog.claimed) { if (message !== undefined) rewardDialog.message = String(message || ''); return; }
      refreshEconomyState();
      var view = economyView();
      var reviveMode = rewardDialog.mode === 'revive';
      rewardDialog.adUsed = reviveMode && !!runStats.adReviveUsed;
      rewardDialog.shareUsed = reviveMode && !!runStats.shareReviveUsed;
      // 广告可无限重复使用（无每日/本局限制）；分享受每日 3 次限制。
      rewardDialog.adAvailable = rewardedAdIsUsable();
      rewardDialog.shareAvailable = reviveMode && shareRewardIsUsable() && view.dailyShareRevives > 0;
      rewardDialog.availablePlays = Math.max(0, Math.round(Number(view.availablePlays) || 0));
      rewardDialog.adReserved = rewardedAdReserved(); // 广告位申请中（预留态），UI 应显示"申请中"而非报错
      rewardDialog.shareRemaining = view.dailyShareRevives;
      rewardDialog.shareMax = DAILY_SHARE_REVIVES;
      // [V5.9.50] 三格番薯额度复活（每命 3 格，HUD 可见）：
      //   ① 额度未用尽(quotaLeft>0) 且 库存>0 → 直接消耗 1 颗番薯复活（potato，扣 1 格）；
      //   ② 额度已用尽(quotaLeft=0) 但 库存>0 → 看短广告(15秒档)后才能用 1 颗番薯复活，短广告不赠送（potatoShortAd）；
      //   ③ 库存=0（番薯用光）→ 强制看长广告(30秒档)，看完赠送 1 颗并复活（potatoLongAd）。
      var bank = goldenPotatoBank();
      var quotaUsed = Math.max(0, Math.round(Number(runStats && runStats.revivePotatoUsed) || 0));
      var quotaLeft = Math.max(0, REVIVE_QUOTA_PER_LIFE - quotaUsed);
      rewardDialog.quotaPerLife = REVIVE_QUOTA_PER_LIFE;
      rewardDialog.quotaUsed = quotaUsed;
      rewardDialog.quotaLeft = quotaLeft;
      rewardDialog.potatoBank = bank;
      // [V5.9.51] 用户新规则：真死后「复活必须先看短广告」，故关闭免广告的「直接扣番薯复活」出口。
      //   有库存 → 看短广告(不赠送) → 恢复落地状态 → 用 1 颗番薯弹射复活；
      //   库存=0 → 强制长广告送 1 颗 → 同样恢复落地状态用番薯复活。
      //   局内落地 10 秒窗口的弹射救援仍直接扣番薯+扣格（applyGoldenSkill），不走广告。
      rewardDialog.potatoAvailable = false;
      // [V5.9.56] 用户口径修正：短广告=每命 3 格额度用尽的复活主路径，取决于 quotaLeft 而非库存 bank。
      //   · 3 格用尽（quotaLeft<=0）→ 短广告(15秒档)复活，无论库存，是复活主收入路径；
      //   · 长广告(30秒档)降级为「此外规则」：仅当额度未用尽却库存=0 时兜底（送 1 颗）。
      //   旧逻辑用 bank>0/bank<=0 判定 → 用户用掉 3 格时库存同时归零被判去长广告，弹 30 秒位，与口径冲突。
      var quotaExhaustedNow = quotaLeft <= 0;
      rewardDialog.potatoShortAdAvailable = reviveMode && (quotaExhaustedNow || bank > 0) && rewardedAdIsUsable();
      rewardDialog.potatoLongAdAvailable = reviveMode && !quotaExhaustedNow && bank <= 0 && rewardedAdIsUsable();
      // 原「广告复活（送 1 颗）」在 revive 模式收口：额度用尽的玩家走短广告、库存=0 走长广告，
      // 避免普通广告复活绕过三格额度规则；play 模式（补次数）仍保留普通广告。
      if (reviveMode) rewardDialog.adAvailable = false;
      rewardDialog.energyAvailable = reviveMode && !rewardDialog.adAvailable && !rewardDialog.shareAvailable && rewardDialog.availablePlays > 0;
      // [v326] 每局主动复活 3 次封顶（用户 2026-12-14 定案）：短/长广告、分享、消耗次数、番薯
      //   都是「主动复活」，合计每局 3 次；用尽后全部出口关闭，只留冷却倒计时 +
      //   「放弃复活」回首页等冷却。冷却自动复活成功时计数清零，重新恢复 3 次。
      var runRevivesUsed = Math.max(0, Math.round(Number(runStats && runStats.activeRevives) || 0));
      rewardDialog.runRevivesLeft = Math.max(0, ACTIVE_REVIVES_PER_RUN - runRevivesUsed);
      rewardDialog.runRevivesCap = ACTIVE_REVIVES_PER_RUN;
      if (reviveMode && rewardDialog.runRevivesLeft <= 0) {
        rewardDialog.potatoShortAdAvailable = false;
        rewardDialog.potatoLongAdAvailable = false;
        rewardDialog.shareAvailable = false;
        rewardDialog.energyAvailable = false;
        rewardDialog.message = '本局主动复活已用完（' + ACTIVE_REVIVES_PER_RUN + '/' + ACTIVE_REVIVES_PER_RUN + '），等待冷却结束自动复活';
      }
      // 库存=0 时「强制看长广告」：隐藏分享/次数出口，只留长广告 + 冷却自动复活兜底（防止完全卡死）。
      // 平台不允许真正强制看广告，UI 上做成唯一主导出口 + 放弃复活按钮即等价实现。
      if (rewardDialog.potatoLongAdAvailable) {
        rewardDialog.shareAvailable = false;
        rewardDialog.energyAvailable = false;
      }
      // 广告位申请期的免费复活出口：激励视频不可用（申请中/未配置）时，允许免广告复活 +1 命，
      // 避免玩家既无广告可看、又无番薯/分享额度时被卡死。广告接通后自动失效。
      rewardDialog.freeReviveAvailable = false;
      rewardDialog.recoverText = rewardRecoveryText();
      rewardDialog.recoveryMinutes = Math.max(1, Math.round(RECOVERY_MS / 60000));
      // 冷却文案：死亡弹窗的 cooldownUntil 优先；否则回落到 economy 冷却钟。
      // 「次数不足」弹窗必须也能读到，否则玩家只看到"看广告"一条路，不知道还能等 20 分钟。
      if (rewardDialog.cooldownUntil > nowMs()) {
        rewardDialog.cooldownText = formatRecoveryTime(Math.ceil((rewardDialog.cooldownUntil - nowMs()) / 1000));
      } else {
        rewardDialog.cooldownText = view.recoverSeconds > 0 ? formatRecoveryTime(view.recoverSeconds) : '';
      }
      if (message !== undefined) rewardDialog.message = String(message || '');
    }
    function closeRewardDialog() {
      rewardDialog.active = false;
      // [v5.9.35] 弹窗一关就撤下原生模板广告，绝不让它残留在对局画面上。
      hideNativeAd();
      rewardDialog.mode = '';
      rewardDialog.busy = false;
      rewardDialog.message = '';
      rewardDialog.stageToLoad = null;
      rewardDialog.resetSession = true;
      rewardDialog.claimed = false;
      rewardDialog.cooldownUntil = 0;
      rewardDialog.cooldownText = '';
      rewardDialog.claimSource = '';
      rewardDialog.rewardBefore = 0;
      rewardDialog.rewardAfter = 0;
      shareReviveExternalPhase = 0;
      shareRewardClaimedAt = 0;
      shareViewPageResumePending = false;
    }
    function openPlayRewardDialog(stageToLoad, resetSession) {
      rewardDialog.active = true;
      rewardDialog.mode = 'play';
      rewardDialog.busy = false;
      rewardDialog.message = '';
      rewardDialog.stageToLoad = stageToLoad;
      rewardDialog.resetSession = resetSession !== false;
      rewardDialog.claimed = false;
      rewardDialog.claimSource = '';
      rewardDialog.rewardBefore = 0;
      rewardDialog.rewardAfter = 0;
      // 打开「次数不足」弹窗时确保冷却钟已启动，弹窗里才能显示「或等待 20:00 自动恢复 1 次」。
      refreshEconomyState();
      startRecoveryIfNeeded();
      syncRewardDialogAvailability('');
    }
    function reviveCheckpointIsValid(value) {
      return !!(value && typeof value === 'object' && Number(value.version) === 1 &&
        Number(value.savedAt) > 0 && nowMs() - Number(value.savedAt) <= REVIVE_CHECKPOINT_MAX_AGE_MS &&
        Number(value.stageIndex) >= 0 && value.runtimeLevel && value.runStats && value.player);
    }
    function loadPersistedReviveCheckpoint() {
      var stored = null;
      try { stored = wx.getStorageSync(REVIVE_CHECKPOINT_KEY); } catch (e) {}
      if (!reviveCheckpointIsValid(stored)) {
        try { wx.removeStorageSync(REVIVE_CHECKPOINT_KEY); } catch (ignoreRemoveInvalidReviveCheckpoint) {}
        return null;
      }
      return stored;
    }
    function savePersistedReviveCheckpoint(checkpoint) {
      if (!reviveCheckpointIsValid(checkpoint)) return false;
      try { wx.setStorageSync(REVIVE_CHECKPOINT_KEY, checkpoint); return true; } catch (e) { return false; }
    }
    function clearPersistedReviveCheckpoint() {
      try { wx.removeStorageSync(REVIVE_CHECKPOINT_KEY); } catch (e) {}
    }
    function clearReviveCheckpoint() {
      reviveCheckpoint = null;
      clearPersistedReviveCheckpoint();
    }
    // [v151] 暂停保存专属续玩档：保存整局（含 hearts 命数 / 关卡 / 分数 / 位置 / 已吃食物）。
    function pauseResumeIsValid(value) {
      return !!(value && typeof value === 'object' && Number(value.version) === 1 &&
        Number(value.savedAt) > 0 && nowMs() - Number(value.savedAt) <= PAUSE_RESUME_MAX_AGE_MS &&
        Number(value.stageIndex) >= 0 && value.runtimeLevel && value.runStats && value.player);
    }
    function clearPauseResumeCheckpoint() {
      try { wx.removeStorageSync(PAUSE_RESUME_KEY); } catch (e) {}
    }
    // [v305] 全程 try/catch：任何深拷贝/写盘异常都只降级为「没有续玩档」，绝不向上抛。
    function capturePauseResumeCheckpoint() {
      try {
        var cp = captureReviveCheckpoint('');   // 只写内存快照，绝不污染死亡复活档
        if (!cp) return false;
        var copy = clone(cp);
        copy.version = 1; copy.savedAt = nowMs(); copy.action = 'pause_save_home';
        wx.setStorageSync(PAUSE_RESUME_KEY, copy); return true;
      } catch (eCp) { try { reportCaughtError('capture-pause-cp', eCp); } catch (eCpLog) {} return false; }
    }
    // 返回 true 表示已恢复到 playing（调用方必须跳过 consumePlayEnergy）。
    function restorePauseResumeCheckpoint() {
      var cp = null;
      try { cp = wx.getStorageSync(PAUSE_RESUME_KEY); } catch (e) {}
      if (!pauseResumeIsValid(cp)) { clearPauseResumeCheckpoint(); return false; }
      reviveCheckpoint = clone(cp);
      var ok = false;
      try { ok = !!restoreReviveCheckpoint(false); } catch (eRestore) { ok = false; }
      clearPauseResumeCheckpoint();
      if (!ok) return false;
      reviveOffer.busy = false;
      reviveOffer.cause = 'fall';
      rewardDialog.active = false;
      rewardDialog.busy = false;
      setScene('playing');
      return true;
    }
    // ===== [v325→v339] 计分板保存→回首页的续玩令牌 =====
    //   用户口径（v339 重申）：能用「保存」＝这局还有命＝必须能回到游戏中，无死角。
    //   暂停面板那条路（v151）靠整局快照续玩；计分板这条路用轻量令牌：
    //     · 抓取：只在 score_tally、hearts>0 时成立。下一关可进（与 attemptAdvanceAfterTally 同口径）→ 存下一关序号；
    //       轮次收尾穿越门 / 分数门槛锁关 / 教学闸门 → 降级存「重打本关」序号 —— 活着抓取恒成功，
    //       杜绝「保存成功却弹次数不足」的回不去死角（v325 曾对锁关类返回 false → 整局结束 → 回首页扣次数）。
    //       令牌只存 目标关序号 + runStats（命/分/复活格数）+ 黄金技能点 —— 不存整局快照，
    //       也就不会在保存瞬间提前 loadStage 把未玩过的城市点亮（图鉴"到达即亮"口径不失真）。
    //     · 恢复：首页 PLAY 时令牌有效 → runStats/golden 还原 → loadStage(目标关) + startRun(false)
    //       —— 与「下一关」按钮完全同一条路径，唯一区别是不经过 consumePlayEnergy。
    //       恢复端只验时效 + 索引边界，不再重验解锁（解锁只增不减，抓取时已过闸；
    //       云端进度回拉/滞后不应弄丢玩家手里的续玩令牌）。
    function clearTallyContinueToken() {
      try { wx.removeStorageSync(TALLY_CONTINUE_KEY); } catch (e) {}
    }
    function tallyContinueNextStageAllowed(next) {
      if (!(next >= 0) || next >= STAGES.length) return false;
      var highestUnlocked = Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE);
      if (formalStageNumber(next) === 4 && !progress.gateTutorialSeen) return false;
      if (next > highestUnlocked) return false;
      if (formalStageNumber(next) > ALWAYS_UNLOCKED_FORMAL_COUNT &&
          next > Math.max(MIN_UNLOCKED_STAGE, Number(progress.lastCelebratedUnlockStage) || MIN_UNLOCKED_STAGE)) return false;
      return true;
    }
    function captureTallyContinueToken() {
      try {
        if (scene !== 'score_tally') return false;
        if (!runStats || Number(runStats.hearts) <= 0) return false;   // 阵亡不算「活着保存」
        var next = stageIndex + 1;
        // [v339 用户定案] 能保存 = 活着 = 必须能回：下一关可进就存下一关；
        //   穿越门收尾 / 分数门槛锁关 / 教学闸门 → 降级存「重打本关」，续局不扣次数、命照旧。
        var target = tallyContinueNextStageAllowed(next) ? next : stageIndex;
        wx.setStorageSync(TALLY_CONTINUE_KEY, {
          version: 1,
          savedAt: nowMs(),
          nextStage: target,
          runStats: clone(runStats),
          goldenPoints: Math.max(0, Number(goldenSkillState && goldenSkillState.points) || 0)
        });
        return true;
      } catch (eTok) { try { reportCaughtError('tally-continue-capture', eTok); } catch (eTokLog) {} return false; }
    }
    // 返回 true 表示已从令牌续局（调用方必须跳过 consumePlayEnergy）。
    function resumeTallyContinueToken() {
      var tk = null;
      try { tk = wx.getStorageSync(TALLY_CONTINUE_KEY); } catch (e) {}
      try {
        if (!tk || typeof tk !== 'object' || Number(tk.version) !== 1 ||
            Number(tk.savedAt) <= 0 || nowMs() - Number(tk.savedAt) > PAUSE_RESUME_MAX_AGE_MS) {
          clearTallyContinueToken(); return false;
        }
        // [v339] 恢复端只验时效 + 索引边界，不再重验解锁：解锁只增不减，抓取时已过闸；
        //   云端进度回拉/滞后（unlockedStage 短暂变旧）不应弄丢玩家手里的续玩令牌。
        var rawNext = Math.round(Number(tk.nextStage));
        if (!(rawNext >= 0) || rawNext >= STAGES.length) { clearTallyContinueToken(); return false; }
        var next = clampStageIndex(rawNext);
        if (tk.runStats && typeof tk.runStats === 'object') runStats = clone(tk.runStats);
        if (goldenSkillState && isFinite(Number(tk.goldenPoints))) {
          goldenSkillState.points = Math.max(0, Math.round(Number(tk.goldenPoints)));
        }
        clearTallyContinueToken();
        loadStage(next);
        startRun(false);   // resetSession=false：保留 runStats（=「下一关」按钮的同一条路径）
        return true;
      } catch (eRes) {
        try { reportCaughtError('tally-continue-resume', eRes); } catch (eResLog) {}
        try { clearTallyContinueToken(); } catch (eClr) {}
        return false;
      }
    }
    function captureReviveCheckpoint(action) {
      if (!player || !runtimeLevel || stageIndex < 0) return null;
      var checkpoint = {
        version: 1,
        savedAt: nowMs(),
        action: String(action || ''),
        stageIndex: stageIndex,
        level: clone(level),
        runtimeLevel: clone(runtimeLevel),
        progress: clone(progress),
        runStats: clone(runStats),
        player: clone(player),
        cameraX: Number(cameraX) || 0,
        cameraY: Number(cameraY) || 0,
        cameraFollowInitialized: !!cameraFollowInitialized,
        particles: clone((particles || []).slice(-96)),
        floatingTexts: clone((floatingTexts || []).slice(-32)),
        crows: clone((crows || []).slice(-24)),
        deathTimer: Number(deathTimer) || 0,
        deathLeaderboardShown: !!deathLeaderboardShown,
        soulState: clone(soulState),
        tongueFx: clone(tongueFx),
        goldenSkillState: clone(goldenSkillState),
        reviveCause: String(reviveOffer.cause || 'fall'),
        claimSource: String(rewardDialog.claimSource || ''),
        rewardBefore: Math.max(0, Number(rewardDialog.rewardBefore) || 0),
        rewardAfter: Math.max(0, Number(rewardDialog.rewardAfter) || 0),
        cooldownUntil: Math.max(0, Number(rewardDialog.cooldownUntil) || 0),
        resumeDirect: !!shareViewPageResumePending
      };
      reviveCheckpoint = checkpoint;
      if (checkpoint.action) savePersistedReviveCheckpoint(checkpoint);
      return checkpoint;
    }
    function persistReviveCheckpoint(action) {
      return !!captureReviveCheckpoint(action);
    }
    function restoreReviveCheckpoint(preserveCurrentReward) {
      var checkpoint = reviveCheckpointIsValid(reviveCheckpoint) ? reviveCheckpoint : loadPersistedReviveCheckpoint();
      if (!checkpoint) return false;
      var currentAdUsed = !!(runStats && runStats.adReviveUsed);
      var currentShareUsed = !!(runStats && runStats.shareReviveUsed);
      var currentHearts = Math.max(0, Number(runStats && runStats.hearts) || 0);
      var currentGoldenPoints = Math.max(0, Number(goldenSkillState && goldenSkillState.points) || 0);
      // [V5.9.50] 三格额度消耗必须跨 checkpoint 恢复保留，否则死亡点抓取的旧快照会把已扣的格数回退。
      var currentRevivePotatoUsed = Math.max(0, Number(runStats && runStats.revivePotatoUsed) || 0);
      stageIndex = clampStageIndex(checkpoint.stageIndex);
      level = normalizeLevel(clone(checkpoint.level || loadLevel(stageIndex)));
      runtimeLevel = clone(checkpoint.runtimeLevel || level);
      // [v227 · P0] 续玩档里存的是「抓档那一刻」的分数，恢复时绝不能把永久累计/最高分拉低。
      var keepTotalScore = Math.max(0, Math.round(Number(progress && progress.totalScore) || 0));
      var keepBestScore = Math.max(0, Math.round(Number(progress && progress.bestScore) || 0));
      progress = clone(checkpoint.progress || progress);
      progress.totalScore = Math.max(keepTotalScore, Math.max(0, Math.round(Number(progress.totalScore) || 0)));
      progress.bestScore = Math.max(keepBestScore, Math.max(0, Math.round(Number(progress.bestScore) || 0)));
      progress.currentStage = stageIndex;
      markCityVisited(stageIndex);   // [v314] 续玩档里的 progress 可能没有 visitedCities，复活时补记
      runStats = clone(checkpoint.runStats || createRunStats());
      player = clone(checkpoint.player || makePlayer());
      cameraX = Number(checkpoint.cameraX) || 0;
      cameraY = Number(checkpoint.cameraY) || 0;
      cameraFollowInitialized = !!checkpoint.cameraFollowInitialized;
      particles = clone(checkpoint.particles || []);
      floatingTexts = clone(checkpoint.floatingTexts || []);
      crows = clone(checkpoint.crows || []);
      deathTimer = Number(checkpoint.deathTimer) || 0;
      deathLeaderboardShown = !!checkpoint.deathLeaderboardShown;
      soulState = clone(checkpoint.soulState || { active: true, timer: SOUL_ASCEND_DURATION, duration: SOUL_ASCEND_DURATION, x: player.x, y: player.y, particleTimer: 0 });
      tongueFx = clone(checkpoint.tongueFx || { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 });
      // 复活后关卡/食物对象已重建，旧的伸舌目标必须丢弃，否则会伸向一个已不存在的食物引用。
      resetGreedyShot();
      goldenSkillState = clone(checkpoint.goldenSkillState || goldenSkillState);
      shareViewPageResumePending = !!checkpoint.resumeDirect;
      if (preserveCurrentReward) {
        runStats.adReviveUsed = !!runStats.adReviveUsed || currentAdUsed;
        runStats.shareReviveUsed = !!runStats.shareReviveUsed || currentShareUsed;
        runStats.hearts = Math.max(Number(runStats.hearts) || 0, currentHearts);
        // 取 checkpoint 与当前的较大值：正常扣格后 current 更大，保留扣格结果；
        // 广告回包恢复现场时 checkpoint 已是最新，也不会被 current 的旧值拉低。
        runStats.revivePotatoUsed = Math.max(Number(runStats.revivePotatoUsed) || 0, currentRevivePotatoUsed);
        goldenSkillState.points = Math.max(Number(goldenSkillState.points) || 0, currentGoldenPoints);
      }
      rewardDialog.cooldownUntil = Math.max(0, Number(checkpoint.cooldownUntil) || 0);
      rewardDialog.cooldownText = rewardDialog.cooldownUntil > nowMs() ? formatRecoveryTime(Math.ceil((rewardDialog.cooldownUntil - nowMs()) / 1000)) : '';
      reviveOffer.cause = String(checkpoint.reviveCause || 'fall');
      reviveOffer.busy = true;
      leaderboardOpen = false;
      leaderboardAutoReturnToMenu = false;
      leaderboardScrollY = 0;
      resetGameOverState();
      rebuildRuntimeSpatialIndex();
      ensureFoodAssetsForLevel(runtimeLevel);
      if (scenePackageReady) {
        ensureStageBackgroundAsset(runtimeLevel);
        playBgmForLevel(runtimeLevel, stageIndex);
      }
      setScene('soul_departure');
      saveProgress();
      return true;
    }
    function openReviveRewardDialog(skipCheckpointCapture) {
      if (!skipCheckpointCapture) captureReviveCheckpoint('');
      rewardDialog.active = true;
      rewardDialog.mode = 'revive';
      rewardDialog.busy = false;
      rewardDialog.message = '';
      rewardDialog.stageToLoad = null;
      rewardDialog.resetSession = true;
      rewardDialog.claimed = false;
      rewardDialog.claimSource = '';
      rewardDialog.rewardBefore = 0;
      rewardDialog.rewardAfter = 0;
      // 自动启动 20 分钟冷却：死亡开窗即计时，无需玩家手动选择
      if (rewardDialog.cooldownUntil <= nowMs()) {
        rewardDialog.cooldownUntil = nowMs() + RECOVERY_MS;
        setRecoveryClock(rewardDialog.cooldownUntil);
        rewardDialog.cooldownText = '';
        captureReviveCheckpoint('cooldown_pending');
      }
      syncRewardDialogAvailability('');
      // [v5.9.37] 这里**不再弹插屏**：复活面板是玩家「要不要看视频复活」的决策点，也是本项目
      // 最值钱的激励视频入口。全屏插屏在这个时刻盖上来，会把决策打断成「先关广告再说」，
      // 直接压低激励视频观看率。插屏已挪到整局结束回首页前（returnToMenuAfterGameOver）。
      // 底部原生模板广告与插屏不再冲突，直接按留白判断是否展示。
      setTimeout(function () { try { syncNativeAdForRewardDialog(); } catch (ignoreNativeSync) {} }, 0);
    }
    function formalPlayResourcesReady() {
      return scenePackageReady && checkGameplayVisualsReady();
    }
    function requestFormalPlay(stageToLoad, resetSession) {
      if (!formalPlayResourcesReady()) {
        if (scenePlayRequestPending) return;
        scenePlayRequestPending = true;
        ensurePackage('res_core');
        ensurePackage('res_scene');
        showToastMessage('高画质关卡资源准备中…', 1.2);
        var settled = false;
        function retryWhenReady() {
          if (settled || !formalPlayResourcesReady()) return;
          settled = true;
          scenePlayRequestPending = false;
          requestFormalPlay(stageToLoad, resetSession);
        }
        whenGameplayVisualsReady(retryWhenReady);
        whenScenePackageReady(retryWhenReady);
        return;
      }
      refreshEconomyState();
      if (consumePlayEnergy()) { beginFormalPlay(stageToLoad, resetSession); return; }
      // —— 广告位申请期兜底：绝不卡住游戏 ——
      // 当激励视频既不可用（广告位申请中/未配置）且玩家已无游戏次数时，直接放行开一局，
      // 保证"广告接通前游戏能正常玩"，不写任何消耗状态、不弹付费/广告窗口。
      // 广告位一旦审核通过（isRewardedAdLive 为 true），此处自动失效，
      // 恢复"必须先看广告拿次数"的正常变现逻辑。
      if (!isRewardedAdLive() && monetizationConfig.devGrantRewardedAd !== true) {
        beginFormalPlay(stageToLoad, resetSession);
        return;
      }
      openPlayRewardDialog(stageToLoad, resetSession);
    }
    function invokeRewardShare(mode, done) {
      done = typeof done === 'function' ? done : function(){};
      if (mode !== 'revive') { done(false, '分享仅用于本局复活'); return; }
      refreshEconomyState();
      if (economyState.dailyShareRevives <= 0) { done(false, '今日分享次数已用完'); return; }
      if (pendingShareRewardCallback) { done(false, '稍等，分享还在进行中'); return; }
      var canNativeShare = typeof wx !== 'undefined' && typeof wx.shareAppMessage === 'function';
      if (!canNativeShare && isDevtoolsRuntime()) {
        setTimeout(function(){ done(true, ''); }, 320);
        return;
      }
      if (!canNativeShare) { done(false, '当前环境不支持分享'); return; }
      try {
        pendingShareRewardCallback = done;
        pendingShareRewardStartedAt = nowMs();
        shareReviveExternalPhase = 1;
        shareRewardClaimedAt = 0;
        shareViewPageResumePending = false;
        shareReviveHideObserved = false;
        shareReviveHiddenAt = 0;
        wx.shareAppMessage({
          title: '阿蜥还没倒下！帮我续一命继续挑战',
          imageUrl: 'res_core/foods/golden_sweet_potato.png',
          query: 'from=revive_share&resume=1&ts=' + String(nowMs())
        });
        // 不在调用 shareAppMessage 后立刻发奖。等待原生分享界面关闭并回到小游戏，
        // 再从保存的死亡现场直接复活，避免分享过程中切换场景或闪回首页。
      } catch (e) { completePendingShareReward(false, '分享调起失败，请稍后重试'); }
    }
    function grantRewardRevive(source) {
      // 外部广告/分享返回时先恢复死亡现场，避免系统切后台或进程恢复后落回首页。
      restoreReviveCheckpoint(false);
      reviveOffer.busy = true;
      if (source === 'share') {
        runStats.shareReviveUsed = true;
        shareRewardClaimedAt = nowMs();
        if (shareReviveExternalPhase === 0) shareReviveExternalPhase = 1;
        // 扣减每日分享额度
        refreshEconomyState();
        economyState.dailyShareRevives = Math.max(0, economyState.dailyShareRevives - 1);
        saveEconomyState();
      } else runStats.adReviveUsed = true;
      runStats.hearts = 1;
      runStats.activeRevives = Math.max(0, Math.round(Number(runStats.activeRevives) || 0)) + 1;   // [v326] 计入每局主动复活次数
      // [v5.9.21] 广告/分享补次改为真实入账：+1 颗口袋番薯（云端 grant_ad 幂等），不再只加本局次数。
      var before = skillCharges();
      earnGoldenPotato(source === 'share' ? '分享复活奖励' : '广告复活奖励', true);
      rewardDialog.claimed = true;
      rewardDialog.claimSource = source === 'share' ? 'share' : 'ad';
      rewardDialog.rewardBefore = before;
      rewardDialog.rewardAfter = skillCharges();
      rewardDialog.busy = false;
      rewardDialog.message = '';
      rewardDialog.adAvailable = false;
      rewardDialog.shareAvailable = false;
      rewardDialog.energyAvailable = false;
      rewardDialog.cooldownUntil = 0;
      setRecoveryClock(0); // 提前用广告/分享复活 → 取消进行中的 20 分钟冷却钟
      rewardDialog.cooldownText = '';
      rewardDialogInputLockedUntil = nowMs() + 450;
      persistReviveCheckpoint('claimed');
      triggerHaptic('medium'); playFoodSound();
      showToastMessage('黄金番薯 +1');
    }
    function persistShareResumeGuardCheckpoint() {
      var checkpoint = captureReviveCheckpoint('share_resumed');
      if (!checkpoint) return false;
      checkpoint.claimSource = 'share';
      checkpoint.rewardAfter = Math.max(1, skillCharges());
      checkpoint.rewardBefore = Math.max(0, checkpoint.rewardAfter - 1);
      checkpoint.resumeDirect = true;
      checkpoint.savedAt = nowMs();
      reviveCheckpoint = checkpoint;
      return savePersistedReviveCheckpoint(checkpoint);
    }
    function releaseShareResumeGuard() {
      if (!shareResumeGuardActive) return;
      shareResumeGuardActive = false;
      shareViewPageResumePending = false;
      clearReviveCheckpoint();
    }
    function enterRewardReviveStage(showArrivalFeedback, preserveShareResume) {
      if (!restoreReviveCheckpoint(true)) return false;
      var cause = reviveOffer.cause || 'fall';
      var rewardSource = String(rewardDialog.claimSource || '');
      reviveOffer.busy = false;
      runStats.hearts = Math.max(1, Number(runStats.hearts) || 0);
      closeRewardDialog();
      resetSoulState();
      triggerHaptic('medium'); playUiClickSound();
      if (!showGoldenSkillMenu('death', cause, null)) respawnAfterDeath();
      if (showArrivalFeedback && player) {
        floatingTexts.push({
          x: player.x, y: player.y - 72, value: 1, label: '黄金番薯', age: 0, life: 1.8,
          customText: '黄金番薯 +1 · 已在当前关卡复活'
        });
        showToastMessage('黄金番薯 +1，已在当前关卡复活');
      }
      if (preserveShareResume && rewardSource === 'share') {
        shareResumeGuardActive = true;
        shareViewPageResumePending = true;
        persistShareResumeGuardCheckpoint();
      } else {
        shareResumeGuardActive = false;
        clearReviveCheckpoint();
      }
      return true;
    }
    function continueRewardRevive() {
      if (!rewardDialog.active || !rewardDialog.claimed) return;
      if (nowMs() < rewardDialogInputLockedUntil) return;
      enterRewardReviveStage(false, false);
    }
    function grantEnergyRevive() {
      restoreReviveCheckpoint(true);
      reviveOffer.busy = false;
      closeRewardDialog();
      setRecoveryClock(0); // 提前复活 → 取消进行中的冷却钟
      runStats.hearts = 1;
      runStats.activeRevives = Math.max(0, Math.round(Number(runStats.activeRevives) || 0)) + 1;   // [v326] 计入每局主动复活次数
      triggerHaptic('medium'); playUiClickSound();
      showToastMessage('已消耗 1 次游戏机会复活');
      respawnAfterDeath();
      clearReviveCheckpoint();
    }
    function grantCooldownRevive() {
      restoreReviveCheckpoint(true);
      reviveOffer.busy = false;
      closeRewardDialog();
      runStats.hearts = 1;
      // [v326] 冷却自动复活不占主动次数，且把本局主动复活计数清零 → 冷却完又恢复 3 次。
      runStats.activeRevives = 0;
      rewardDialog.cooldownUntil = 0;
      rewardDialog.cooldownText = '';
      triggerHaptic('medium'); playUiClickSound();
      showToastMessage('冷却结束，复活 +1 命（本局主动复活次数已重置）');
      respawnAfterDeath();
      clearReviveCheckpoint();
    }
    // 广告位申请期的免费复活：不发番薯、不消耗额度，仅 +1 命让玩家继续玩。
    // 广告位审核通过后此入口自动消失（freeReviveAvailable 置 false）。
    function grantAdPendingFreeRevive() {
      restoreReviveCheckpoint(true);
      reviveOffer.busy = false;
      closeRewardDialog();
      runStats.hearts = 1;
      rewardDialog.cooldownUntil = 0;
      setRecoveryClock(0); // 申请期免费复活 → 取消进行中的冷却钟
      rewardDialog.cooldownText = '';
      triggerHaptic('medium'); playUiClickSound();
      respawnAfterDeath();
      clearReviveCheckpoint();
    }
    function grantPotatoRevive() {
      // [V5.9.50] 额度内复活：消耗 1 格本命额度 + 1 颗库存番薯。额度用尽后须改走短广告路径。
      var quotaLeft = Math.max(0, REVIVE_QUOTA_PER_LIFE - Math.max(0, Number(runStats && runStats.revivePotatoUsed) || 0));
      if (quotaLeft <= 0) { syncRewardDialogAvailability('本命 3 格番薯额度已用尽，请观看短广告后复活'); return; }
      if (!spendGoldenPotato(1)) { syncRewardDialogAvailability('黄金番薯不足'); return; }
      runStats.revivePotatoUsed = Math.max(0, Number(runStats && runStats.revivePotatoUsed) || 0) + 1;
      runStats.activeRevives = Math.max(0, Math.round(Number(runStats.activeRevives) || 0)) + 1;   // [v326] 计入每局主动复活次数
      restoreReviveCheckpoint(true);
      reviveOffer.busy = false;
      closeRewardDialog();
      setRecoveryClock(0); // 番薯复活 → 取消进行中的冷却钟
      runStats.hearts = 1;
      triggerHaptic('medium'); playUiClickSound();
      var leftAfter = Math.max(0, REVIVE_QUOTA_PER_LIFE - Number(runStats.revivePotatoUsed));
      showToastMessage('消耗 1 颗番薯复活 · 本命额度剩 ' + leftAfter + '/' + REVIVE_QUOTA_PER_LIFE + '（库存 ' + goldenPotatoBank() + '）');
      respawnAfterDeath();
      clearReviveCheckpoint();
    }
    // [V5.9.50] 额度用尽后：看短广告(15秒档) → 用 1 颗库存番薯复活。短广告不赠送番薯、不恢复额度。
    function grantShortAdPotatoRevive() {
      // [V5.9.51] 用户新规则：复活必须先看短广告 → 恢复成落地状态 → 用 1 颗番薯弹射复活。
      //   短广告「不赠送」番薯；番薯在玩家真正弹射(applyGoldenSkill)时才扣。
      //   走 enterRewardReviveStage：恢复 checkpoint 后打开黄金番薯救援菜单，玩家用一颗番薯自救。
      // [V5.9.56] 闭环修复：3 格用尽后库存往往也=0（每格都扣 1 颗），此时若不补番薯，玩家看完短广告
      //   也弹射不了 → 卡死。改为「短广告补 1 颗」（云端 grant_ad 幂等），弹射时再扣 1 颗，
      //   净效果 0（同长广告的「送 1 用 1」），玩家不会凭空多番薯，短广告复活始终可完成。
      var bank = goldenPotatoBank();
      if (bank <= 0) earnGoldenPotato('短广告复活补 1 颗', true);
      if (goldenPotatoBank() <= 0) { syncRewardDialogAvailability('番薯补给失败，请重试'); return; }
      restoreReviveCheckpoint(false);
      runStats.adReviveUsed = true;
      runStats.hearts = Math.max(1, Number(runStats.hearts) || 0);
      if (!enterRewardReviveStage(false, false)) { respawnAfterDeath(); return; }
      runStats.activeRevives = Math.max(0, Math.round(Number(runStats.activeRevives) || 0)) + 1;   // [v326] 计入每局主动复活次数
      showToastMessage('短广告已看完 · 用 1 颗黄金番薯弹射复活（短广告不赠送）');    }
    // [V5.9.50] 库存=0 时：看完长广告(30秒档) → 赠送 1 颗番薯 + 用这颗复活（不占本命额度）。
    function grantLongAdPotatoRevive() {
      // [V5.9.51] 库存=0 → 看长广告赠送 1 颗（云端 grant_ad 幂等）→ 恢复落地状态 → 用这颗番薯弹射复活。
      //   番薯在玩家真正弹射(applyGoldenSkill)时扣，净效果「送 1 用 1」。
      earnGoldenPotato('长广告赠送', true);
      if (goldenPotatoBank() <= 0) { syncRewardDialogAvailability('番薯赠送失败，请重试'); return; }
      restoreReviveCheckpoint(false);
      runStats.adReviveUsed = true;
      runStats.hearts = Math.max(1, Number(runStats.hearts) || 0);
      if (!enterRewardReviveStage(false, false)) { respawnAfterDeath(); return; }
      runStats.activeRevives = Math.max(0, Math.round(Number(runStats.activeRevives) || 0)) + 1;   // [v326] 计入每局主动复活次数
      showToastMessage('长广告奖励 +1 颗番薯 · 用它在落地状态弹射复活');
    }
    function finishReviveOffer(forfeited) {
      reviveOffer.busy = false;
      closeRewardDialog();
      clearReviveCheckpoint();
      if (forfeited) runStats.scoreValid = false;
      beginGameOverSequence();
    }
    function finishReviveToHome() {
      reviveOffer.busy = false;
      closeRewardDialog();
      clearReviveCheckpoint();
      submitRunToLeaderboard('revive_return_home');
      returnToMenuAfterGameOver();
    }
    function handleRewardDialogChoice(choice) {
      if (!rewardDialog.active || rewardDialog.busy) return;
      if (nowMs() < rewardDialogInputLockedUntil) return;
      if (rewardDialog.claimed) {
        if (choice === 'continue') continueRewardRevive();
        return;
      }
      syncRewardDialogAvailability();
      var mode = rewardDialog.mode;
      // [V5.9.50] 番薯三档复活同样算「有主路径」，避免只有番薯可用时取消被误判为 fallback 而保留无效分数。
      var primaryAvailable = rewardDialog.adAvailable || rewardDialog.shareAvailable
        || rewardDialog.potatoAvailable || rewardDialog.potatoShortAdAvailable || rewardDialog.potatoLongAdAvailable;
      var fallbackMode = mode === 'revive' && !primaryAvailable;
      if (choice === 'cancel') {
        if (mode === 'revive') {
          if (rewardDialog.cooldownUntil > nowMs()) { clearReviveCheckpoint(); rewardDialog.cooldownUntil = 0; setRecoveryClock(0); rewardDialog.cooldownText = ''; }
          if (fallbackMode) finishReviveToHome();
          else finishReviveOffer(true);
        } else closeRewardDialog();
        return;
      }
      if (choice === 'ad') {
        if (!rewardDialog.adAvailable) { syncRewardDialogAvailability('当前广告机会不可用'); return; }
        rewardDialog.busy = true;
        rewardDialog.message = '广告加载中，请完整观看…';
        if (mode === 'revive') persistReviveCheckpoint('ad_pending');
        showRewardedAd(mode === 'revive' ? 'restore_life' : 'restore_play', function(ok, why) {
          rewardDialog.busy = false;
          if (!ok) {
            if (mode === 'revive') clearPersistedReviveCheckpoint();
            // [v111] 以前一律说「未完整观看」，把「广告没加载出来」也怪到玩家头上；现在按真因分档。
            var w = String(why || '');
            var failMsg = '广告未完整观看，可改用其他方式';
            if (w.indexOf('timeout') >= 0) failMsg = '广告没响应，可重试或改用其他方式';
            else if (w.indexOf('busy') >= 0) failMsg = '上一广告还在处理，请稍候再点';
            else if (w.indexOf('fail:') === 0 || w.indexOf('加载失败') >= 0 || w.indexOf('网络不可用') >= 0 || w.indexOf('异常') >= 0 || w.indexOf('广告位') >= 0) {
              failMsg = '广告没能播放，可重试或改用其他方式';
            }
            showToastMessage(failMsg);
            syncRewardDialogAvailability(failMsg);
            return;
          }
          if (mode === 'revive') {
            restoreReviveCheckpoint(false);
            runStats.adReviveUsed = true;
            grantRewardRevive('ad');
          } else {
            var stageToLoad = rewardDialog.stageToLoad;
            var resetSession = rewardDialog.resetSession;
            grantAdPlay();
            closeRewardDialog();
            triggerHaptic('medium'); playUiClickSound();
            if (consumePlayEnergy()) beginFormalPlay(stageToLoad, resetSession);
            else { showToastMessage('补充次数失败，请重试'); openPlayRewardDialog(stageToLoad, resetSession); }
          }
        });
        return;
      }
      if (choice === 'share') {
        if (!rewardDialog.shareAvailable) { syncRewardDialogAvailability('今日分享次数已用完'); return; }
        rewardDialog.busy = true;
        rewardDialog.message = '请选择微信好友或群，返回后立即复活…';
        persistReviveCheckpoint('share_pending');
        invokeRewardShare(mode, function(ok, message) {
          rewardDialog.busy = false;
          if (!ok) { clearPersistedReviveCheckpoint(); showToastMessage(message || '分享失败'); syncRewardDialogAvailability(message || '分享失败，请重试'); return; }
          runStats.shareReviveUsed = true;
          grantRewardRevive('share');
          rewardDialogInputLockedUntil = 0;
          // 分享界面返回后直接进入原死亡关卡，不经过首页或二次“继续游戏”按钮。
          enterRewardReviveStage(true, true);
        });
        return;
      }
      if (choice === 'cooldown') {
        if (mode !== 'revive') return;
        if (rewardDialog.cooldownUntil > nowMs()) { syncRewardDialogAvailability('冷却中，请稍候'); return; }
        rewardDialog.cooldownUntil = nowMs() + RECOVERY_MS;
        rewardDialog.cooldownText = '';
        captureReviveCheckpoint('cooldown_pending');
        rewardDialog.message = '已开启 20 分钟冷却，到时自动复活 +1 命';
        syncRewardDialogAvailability('');
        return;
      }
      if (choice === 'energy') {
        if (!rewardDialog.energyAvailable) { syncRewardDialogAvailability('当前没有可消耗的游戏次数'); return; }
        if (!consumePlayEnergy()) { syncRewardDialogAvailability('游戏次数已用完，请返回首页'); return; }
        grantEnergyRevive();
      }
      if (choice === 'potato') {
        if (mode !== 'revive') return;
        // [V5.9.51] 新规则：死亡后复活必须先看短广告，不再有「直接扣番薯原地复活」。
        //   若仍被触发（旧缓存热点/外部调用），统一转投短广告路径。
        if (!rewardDialog.potatoAvailable) {
          if (rewardDialog.potatoShortAdAvailable) handleRewardDialogChoice('potato_short_ad');
          else if (rewardDialog.potatoLongAdAvailable) handleRewardDialogChoice('potato_long_ad');
          else syncRewardDialogAvailability(goldenPotatoBank() <= 0 ? '黄金番薯不足，请看广告领取' : '请观看短广告后复活');
          return;
        }
        grantPotatoRevive();
      }
      // [V5.9.50] 额度已用尽 → 看短广告(不赠送)后用 1 颗番薯复活。
      if (choice === 'potato_short_ad') {
        if (mode !== 'revive' || !rewardDialog.potatoShortAdAvailable) { syncRewardDialogAvailability('短广告暂不可用'); return; }
        rewardDialog.busy = true;
        rewardDialog.message = '观看短广告后可用 1 颗番薯复活…';
        if (mode === 'revive') persistReviveCheckpoint('potato_short_ad_pending');
        // [v237] 原来不分真因，一律说「需完整观看短广告」——广告根本没加载出来时等于把锅甩给玩家。
        //   现在按回调 reason 分档：没播出来/网络/上一个还在处理/自己提前关，各说各的。
        showRewardedAd('revive_short', function(ok, why) {
          rewardDialog.busy = false;
          if (!ok) {
            clearPersistedReviveCheckpoint();
            var sw = String(why || '');
            var shortFailMsg = '短广告没看完，可以再试一次';
            if (sw.indexOf('timeout') >= 0) shortFailMsg = '短广告没响应，可以再试一次';
            else if (sw.indexOf('busy') >= 0) shortFailMsg = '上一个广告还在处理，稍等一下再点';
            else if (sw.indexOf('fail:') === 0 || sw.indexOf('加载失败') >= 0 || sw.indexOf('网络不可用') >= 0 || sw.indexOf('异常') >= 0 || sw.indexOf('广告位') >= 0) shortFailMsg = '短广告没能播放，稍后再试或改用其他方式';
            else if (sw.indexOf('提前关闭') >= 0) shortFailMsg = '需完整看完短广告才能用番薯复活';
            // [v237] 失败提示只写在弹窗内那一行：原生 toast 会盖在整个弹窗中间把选项卡片压住，
            //   玩家反而看不到自己要点的按钮。
            syncRewardDialogAvailability(shortFailMsg);
            return;
          }
          // [V5.9.51] 恢复落地状态统一由 grantShortAdPotatoRevive 内部完成（避免重复 restore 覆盖标记）
          grantShortAdPotatoRevive();
        }, 'short');
        return;
      }
      // [V5.9.50] 库存=0 → 强制看长广告 → 赠送 1 颗并复活。
      if (choice === 'potato_long_ad') {
        if (mode !== 'revive' || !rewardDialog.potatoLongAdAvailable) { syncRewardDialogAvailability('长广告暂不可用'); return; }
        rewardDialog.busy = true;
        rewardDialog.message = '观看完整广告领取 1 颗黄金番薯并复活…';
        if (mode === 'revive') persistReviveCheckpoint('potato_long_ad_pending');
        showRewardedAd('revive_long', function(ok, why) {
          rewardDialog.busy = false;
          if (!ok) {
            clearPersistedReviveCheckpoint();
            // [v237] 与短广告同口径：分真因、且只写在弹窗内，不拿原生 toast 盖住卡片。
            var lw = String(why || '');
            var longFailMsg = '广告没看完，可以再试一次';
            if (lw.indexOf('timeout') >= 0) longFailMsg = '广告没响应，可以再试一次';
            else if (lw.indexOf('busy') >= 0) longFailMsg = '上一个广告还在处理，稍等一下再点';
            else if (lw.indexOf('fail:') === 0 || lw.indexOf('加载失败') >= 0 || lw.indexOf('网络不可用') >= 0 || lw.indexOf('异常') >= 0 || lw.indexOf('广告位') >= 0) longFailMsg = '广告没能播放，稍后再试或改用其他方式';
            else if (lw.indexOf('提前关闭') >= 0) longFailMsg = '需完整看完广告才能领取番薯';
            syncRewardDialogAvailability(longFailMsg);
            return;
          }
          // [V5.9.51] 恢复落地状态统一由 grantLongAdPotatoRevive 内部完成
          grantLongAdPotatoRevive();
        }, 'long');
        return;
      }
      if (choice === 'free_revive') {
        // 广告位申请期专用：免广告复活，不发番薯、不消耗额度。
        if (!rewardDialog.freeReviveAvailable) return;
        grantAdPendingFreeRevive();
      }
    }
    function offerRewardedRevive() {
      if (reviveOffer.busy) return;
      reviveOffer.busy = true;
      if (typeof wx === 'undefined') { finishReviveOffer(false); return; }
      openReviveRewardDialog();
    }
    function resumeStoredReviveCheckpoint(preloadedCheckpoint) {
      if (storedReviveResumeStarted) return;
      var stored = reviveCheckpointIsValid(preloadedCheckpoint) ? preloadedCheckpoint : loadPersistedReviveCheckpoint();
      if (!stored || (stored.action !== 'share_pending' && stored.action !== 'ad_pending' && stored.action !== 'claimed' && stored.action !== 'share_resumed' && stored.action !== 'cooldown_pending')) {
        bootReviveResumePending = false;
        return;
      }
      storedReviveResumeStarted = true;
      bootReviveResumePending = true;
      reviveCheckpoint = stored;
      ensurePackage('res_core');
      ensurePackage('res_scene');
      var resumed = false;
      function resumeWhenReady() {
        if (resumed || !formalPlayResourcesReady()) return;
        resumed = true;
        if (!restoreReviveCheckpoint(false)) {
          // 有有效复活检查点时不允许回落首页。可能只是分包/图片尚未完全就绪，
          // 保持加载场景并重新读取同步存档后重试。
          storedReviveResumeStarted = false;
          bootReviveResumePending = true;
          setScene('loading');
          var retryStored = loadPersistedReviveCheckpoint();
          if (retryStored) reviveCheckpoint = retryStored;
          if (typeof setTimeout === 'function') {
            setTimeout(function() { resumeStoredReviveCheckpoint(retryStored || stored); }, 180);
          }
          return;
        }
        if (stored.action === 'share_resumed') {
          // 玩家在微信“转发成功/查看分享页”流程中导致小游戏重启：
          // 奖励已发放，不重复 +1，直接恢复原关卡黄金番薯操作。
          runStats.shareReviveUsed = true;
          runStats.hearts = Math.max(1, Number(runStats.hearts) || 0);
          reviveOffer.busy = false;
          resetSoulState();
          if (!showGoldenSkillMenu('death', reviveOffer.cause || 'fall', null)) respawnAfterDeath();
          shareResumeGuardActive = true;
          shareViewPageResumePending = true;
          bootReviveResumePending = false;
          if (player) {
            floatingTexts.push({
              x: player.x, y: player.y - 72, value: 1, label: '黄金番薯', age: 0, life: 1.8,
              customText: '已返回当前关卡 · 黄金番薯可用'
            });
          }
          showToastMessage('已返回当前死亡关卡');
          return;
        }
        openReviveRewardDialog(true);
        if (stored.action === 'share_pending') {
          runStats.shareReviveUsed = true;
          grantRewardRevive('share');
          bootReviveResumePending = false;
          enterRewardReviveStage(true, true);
        } else if (stored.action === 'claimed') {
          rewardDialog.claimed = true;
          rewardDialog.claimSource = String(stored.claimSource || 'ad');
          rewardDialog.rewardBefore = Math.max(0, Number(stored.rewardBefore) || 0);
          rewardDialog.rewardAfter = Math.max(rewardDialog.rewardBefore + 1, Number(stored.rewardAfter) || Number(goldenSkillState.points) || 0);
          rewardDialog.adAvailable = false;
          rewardDialog.shareAvailable = false;
          rewardDialog.energyAvailable = false;
          rewardDialogInputLockedUntil = nowMs() + 450;
          bootReviveResumePending = false;
          if (rewardDialog.claimSource === 'share') {
            rewardDialogInputLockedUntil = 0;
            enterRewardReviveStage(true, true);
          } else {
            rewardDialog.message = '已恢复到当前关卡，请按继续游戏';
          }
        } else if (stored.action === 'cooldown_pending') {
          rewardDialog.cooldownUntil = Math.max(0, Number(stored.cooldownUntil) || 0);
          rewardDialog.cooldownText = rewardDialog.cooldownUntil > nowMs() ? formatRecoveryTime(Math.ceil((rewardDialog.cooldownUntil - nowMs()) / 1000)) : '';
          bootReviveResumePending = false;
          if (rewardDialog.cooldownUntil > 0 && nowMs() >= rewardDialog.cooldownUntil) grantCooldownRevive();
          return;
        } else {
          bootReviveResumePending = false;
          rewardDialog.message = '已恢复到当前关卡；广告结果未确认，请重新选择复活方式';
          clearPersistedReviveCheckpoint();
        }
      }
      whenGameplayVisualsReady(resumeWhenReady);
      whenScenePackageReady(resumeWhenReady);
    }
    function getOrCreatePlayerId() {
      var id = '';
      try { id = String(wx.getStorageSync(PLAYER_ID_KEY) || ''); } catch(e) {}
      if (!id) {
        id = 'p_' + String(nowMs()) + '_' + String(Math.floor(Math.random() * 1000000000));
        try { wx.setStorageSync(PLAYER_ID_KEY, id); } catch(e) {}
      }
      return id;
    }
    function sanitizePlayerProfile(profile) {
      profile = profile && typeof profile === 'object' ? profile : {};
      var nick = String(profile.nickName || profile.nickname || '微信玩家').trim();
      if (!nick) nick = '微信玩家';
      return {
        playerId: String(profile.playerId || getOrCreatePlayerId()),
        nickName: nick.slice(0, 20),
        avatarUrl: String(profile.avatarUrl || '').slice(0, 1024),
        // 城市由微信用户资料自动提供（userInfo.city / province），玩家无需手动设置。
        city: String(profile.city || '').slice(0, 24),
        authorized: !!profile.authorized
      };
    }
    function loadPlayerProfile() {
      try {
        var stored = wx.getStorageSync(PLAYER_PROFILE_KEY);
        if (stored && typeof stored === 'object') return sanitizePlayerProfile(stored);
      } catch(e) {}
      return sanitizePlayerProfile({ playerId: getOrCreatePlayerId() });
    }
    function savePlayerProfile() {
      try { wx.setStorageSync(PLAYER_PROFILE_KEY, playerProfile); } catch(e) {}
    }
    function applyUserInfo(userInfo) {
      if (!userInfo || typeof userInfo !== 'object') return false;
      var next = sanitizePlayerProfile({
        playerId: playerProfile.playerId,
        nickName: userInfo.nickName || userInfo.nickname || playerProfile.nickName,
        avatarUrl: userInfo.avatarUrl || playerProfile.avatarUrl,
        // 城市来自微信用户资料，自动填充，无需玩家手动设置。
        city: userInfo.city || userInfo.province || playerProfile.city || '',
        authorized: true
      });
      playerProfile = next;
      savePlayerProfile();
      console.log('[用户资料] 已写入 昵称=' + (playerProfile.nickName || '微信玩家') + ' 城市=' + (playerProfile.city || '(空)'));
      try { var _rl = (typeof wx !== 'undefined' && wx.getRealtimeLogManager && wx.getRealtimeLogManager()); if (_rl && _rl.info) _rl.info('[用户资料] 昵称=' + (playerProfile.nickName || '微信玩家') + ' 城市=' + (playerProfile.city || '(空)')); } catch (e) {}
      return true;
    }
    function isDevtoolsRuntime() {
      var platform = String((sysInfo && sysInfo.platform) || '').toLowerCase();
      var brand = String((sysInfo && sysInfo.brand) || '').toLowerCase();
      return platform === 'devtools' || brand === 'devtools';
    }
    function hasValidLaunchScene() {
      try {
        if (typeof wx === 'undefined' || !wx.getLaunchOptionsSync) return true;
        var options = wx.getLaunchOptionsSync() || {};
        var launchScene = Number(options.scene);
        return isFinite(launchScene) && launchScene >= 0;
      } catch (e) { return false; }
    }
    function requestPlayerProfile(done) {
      done = typeof done === 'function' ? done : function(){};
      console.log('[用户资料] requestPlayerProfile 被调用，当前 authorized=' + playerProfile.authorized + ' city=' + (playerProfile.city || '(空)') + ' profilePromptedThisSession=' + profilePromptedThisSession);
      // [v189] 授权一次即长期复用，不再每次启动重复索取头像昵称（用户明确反馈）。
      //   旧判据是 `authorized && city`，但微信新版 wx.getUserProfile 早就不返回 city/province，
      //   city 永远为空 → 缓存判定永远不成立 → 每次启动都重新弹授权，即使头像昵称早已存好。
      //   现在只看是否已授权且有头像或昵称；城市只是可选展示字段，拿不到不再阻塞复用。
      //   现场大屏走 game.js 自己的 kiosk 授权链（v92 每次扫码强制重授权），不受此处影响。
      if (playerProfile.authorized && (playerProfile.nickName || playerProfile.avatarUrl)) {
        console.log('[用户资料] 已有授权头像昵称，直接复用本地资料'); done(playerProfile); return;
      }
      if (profileRequestPending) { console.log('[用户资料] 授权请求进行中，加入队列'); profileRequestQueue.push(done); return; }
      if (profilePromptedThisSession) { console.log('[用户资料] 本次会话已提示过授权，不再重复提示'); done(playerProfile); return; }
      profilePromptedThisSession = true;
      profileRequestPending = true;
      profileRequestQueue = [done];
      var completed = false;
      function finish(info) {
        if (completed) return;
        completed = true;
        if (info) applyUserInfo(info);
        profileRequestPending = false;
        var callbacks = profileRequestQueue.slice();
        profileRequestQueue.length = 0;
        callbacks.forEach(function(callback) { try { callback(playerProfile); } catch(e) {} });
      }
      if (isDevtoolsRuntime() || !hasValidLaunchScene()) { console.log('[用户资料] 当前为开发者工具/无有效启动场景，跳过 getUserProfile'); finish(null); return; }
      try {
        if (typeof wx !== 'undefined' && wx.getUserProfile) {
          console.log('[用户资料] 正在同步调用 wx.getUserProfile 请求授权...');
          wx.getUserProfile({
            desc: '用于排行榜展示你的头像与名称',
            success: function(res) { finish(res && res.userInfo); },
            fail: function() { console.log('[用户资料] 用户拒绝授权或未返回资料'); try { var _rl = (typeof wx !== 'undefined' && wx.getRealtimeLogManager && wx.getRealtimeLogManager()); if (_rl && _rl.info) _rl.info('[用户资料] 用户拒绝授权'); } catch (e) {} finish(null); }
          });
          return;
        }
        if (typeof wx !== 'undefined' && wx.getUserInfo) {
          wx.getUserInfo({
            withCredentials: false,
            success: function(res) { finish(res && res.userInfo); },
            fail: function() { finish(null); }
          });
          return;
        }
      } catch(e) {}
      finish(null);
    }
    function sanitizeLeaderboardEntry(entry) {
      if (!entry || typeof entry !== 'object') return null;
      var nick = String(entry.nickName || entry.nickname || '微信玩家').trim() || '微信玩家';
      return {
        id: String(entry.id || ''),
        playerId: String(entry.playerId || entry.id || ''),
        nickName: nick.slice(0, 20),
        avatarUrl: String(entry.avatarUrl || '').slice(0, 1024),
        score: Math.max(0, Math.round(Number(entry.score) || 0)),
        bestScore: Math.max(0, Math.round(Number(entry.bestScore) || Number(entry.score) || 0)),
        city: String(entry.city || '').slice(0, 24),
        food: Math.max(0, Math.round(Number(entry.food) || 0)),
        stages: Math.max(0, Math.round(Number(entry.stages) || 0)),
        deaths: Math.max(0, Math.round(Number(entry.deaths) || 0)),
        createdAt: Math.max(0, Number(entry.createdAt) || 0),
        updatedAt: Math.max(0, Number(entry.updatedAt) || Number(entry.createdAt) || 0),
        isCurrent: !!entry.isCurrent
      };
    }
    function sortLeaderboard(list) {
      list.sort(function(a, b) {
        if (b.score !== a.score) return b.score - a.score;
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        if (b.stages !== a.stages) return b.stages - a.stages;
        if (b.food !== a.food) return b.food - a.food;
        return a.updatedAt - b.updatedAt;
      });
      return list;
    }
    function loadLeaderboard() {
      var out = [];
      try {
        var stored = wx.getStorageSync(LEADERBOARD_KEY);
        if (Array.isArray(stored)) stored.forEach(function(entry) { var clean = sanitizeLeaderboardEntry(entry); if (clean) out.push(clean); });
      } catch(e) {}
      return sortLeaderboard(out).slice(0, LEADERBOARD_LIMIT);
    }
    // [v5.9.27] 排行榜一次写 100 条（含头像 URL）就有几十 KB，是同步存储里最重的一笔；
    // 内容没变就不写，避免「开榜/切页/回菜单」这类只读路径反复落盘。
    var lastLeaderboardSnap = null;
    function saveLeaderboard() {
      var snap = null;
      try { snap = JSON.stringify(leaderboard.slice(0, LEADERBOARD_LIMIT)); } catch (e0) { snap = null; }
      if (snap !== null && snap === lastLeaderboardSnap) return;
      if (mergedPersistDepth > 0) { scheduleMergedPersist(160); return; }   // [v235] 榜单同样合并，别和进度抢着写盘
      try { wx.setStorageSync(LEADERBOARD_KEY, leaderboard.slice(0, LEADERBOARD_LIMIT)); lastLeaderboardSnap = snap; } catch(e) {}
    }
    function loadPendingLeaderboardSubmission() {
      try {
        var pending = wx.getStorageSync(PENDING_LEADERBOARD_KEY);
        return pending && typeof pending === 'object' ? pending : null;
      } catch (e) { return null; }
    }
    function savePendingLeaderboardSubmission(payload) {
      try { wx.setStorageSync(PENDING_LEADERBOARD_KEY, payload); } catch (e) {}
    }
    function clearPendingLeaderboardSubmission() {
      try { wx.removeStorageSync(PENDING_LEADERBOARD_KEY); } catch (e) {
        try { wx.setStorageSync(PENDING_LEADERBOARD_KEY, null); } catch (e2) {}
      }
    }
    function initCloudLeaderboard() {
      cloudLeaderboardReady = false;
      cloudLeaderboardConnected = false;

      if (!cloudConfig || cloudConfig.enabled !== true) return;

      try {
        if (typeof wx === 'undefined' || !wx.cloud || !wx.cloud.init || !wx.cloud.callFunction) return;
        var initOptions = { traceUser: true };
        if (cloudConfig.env) initOptions.env = String(cloudConfig.env);
        wx.cloud.init(initOptions);
        hardenWxCloudCallbacks();   // [v5.9.26] 云回调统一兜底
        cloudLeaderboardReady = true;
        flushPendingLeaderboardSubmission();
      } catch(e) {
        cloudLeaderboardReady = false;
        cloudLeaderboardConnected = false;
      }
    }
    function applyCloudLeaderboardResult(result) {
      var payload = result && result.result ? result.result : result;
      if (!payload || payload.ok === false || !Array.isArray(payload.list)) return false;
      var next = [];
      payload.list.forEach(function(item) { var clean = sanitizeLeaderboardEntry(item); if (clean) next.push(clean); });
      leaderboard = sortLeaderboard(next).slice(0, LEADERBOARD_LIMIT);
      leaderboardDataVersion++;
      cloudLeaderboardConnected = true;
      cloudLbFetchedAt = nowMs(); // [v198] 记下这次云端拉取时刻，5 分钟内开榜直接复用
      var cloudRank = Math.max(0, Math.round(Number(payload.currentRank) || 0));
      lastSubmittedRank = cloudRank;
      if (runStats && runStats.submitted) runStats.rank = cloudRank;
      clampLeaderboardScroll();
      // [v292 用户] 云端结果回来后不再拽动滚动位置（原 scrollLeaderboardToRank(cloudRank)）：
      //   玩家可能正在手动翻榜，自动跳名次会打断浏览；本人名次靠高亮行自见。
      if (leaderboardOpen) clampLeaderboardScroll();
      // [v227 · P0] 反向兜底：若本地永久累计被写小过（读到空/被重置），用云端自己那条的成绩补回来。
      //   ★ 只升不降：云端分更低时一律不写本地，绝不会因为一次拉榜把玩家成绩改小。
      try {
        var selfPlayerId = playerProfile && playerProfile.playerId ? playerProfile.playerId : '';
        for (var lbi = 0; lbi < leaderboard.length; lbi++) {
          var lbEntry = leaderboard[lbi];
          if (!lbEntry) continue;
          var isSelfRow = !!lbEntry.isCurrent || (!!selfPlayerId && lbEntry.playerId === selfPlayerId);
          if (!isSelfRow) continue;
          var cloudScoreVal = Math.max(0, Math.round(Number(lbEntry.score) || 0));
          var cloudBestVal = Math.max(0, Math.round(Number(lbEntry.bestScore) || 0));
          var selfRaised = false;
          if (cloudScoreVal > Math.max(0, Math.round(Number(progress.totalScore) || 0))) { progress.totalScore = cloudScoreVal; selfRaised = true; }
          if (cloudBestVal > Math.max(0, Math.round(Number(progress.bestScore) || 0))) { progress.bestScore = cloudBestVal; selfRaised = true; }
          if (selfRaised) saveProgress();
          break;
        }
      } catch (eScoreRestore) {}
      saveLeaderboard();
      return true;
    }
    // [v139] 云端 list 失败重试：开发者工具 callFunction 偶发失败，
    // 暂停对局中本地榜为空时，一次失败就只剩「自己一行」。0/500/1200ms 共 3 次。
    function refreshLeaderboardFromCloud(done, retryLeft) {
      done = typeof done === 'function' ? done : function(){};
      if (typeof retryLeft !== 'number') retryLeft = 2;
      if (!cloudLeaderboardReady) {
        console.log('[云榜] skip: cloudLeaderboardReady=false');
        done(false); return;
      }
      var attempt = 2 - retryLeft;
      console.log('[云榜] list start attempt=' + attempt + ' local=' + leaderboard.length + ' open=' + leaderboardOpen);
      function failOnce(err) {
        console.log('[云榜] list fail attempt=' + attempt + (err && err.errMsg ? ' ' + err.errMsg : ''));
        if (retryLeft > 0) {
          setTimeout(function() { refreshLeaderboardFromCloud(done, retryLeft - 1); }, attempt === 0 ? 500 : 1200);
        } else { done(false); }
      }
      try {
        // [v309] 惰性补装：启动时 wx.cloud 往往还没 init 完，hardenWxCloudCallbacks 会直接 return，
        //   于是整个运行期所有云回调都在裸奔 —— 11:32 开榜 list 回调抛错就是这么冲进 IDE
        //   errorReport、再被 shouldIgnoreError 递归吃成 RangeError 的（红字 + 卡 4.4 秒）。
        try { hardenWxCloudCallbacks(); } catch (eHardenBeforeList) {}
        safeCloudCall({
          name: 'leaderboard',
          data: { action: 'list' },
          success: function(res) {
            // [v309] 回调体整体兜住：解析/排序/渲染任何一步抛错都不许冒泡到微信 afterCallback。
            //   注意这里必须用局部 try/catch，不能指望 harden 一定装上（基础库可能只读）。
            var ok = false;
            try {
              ok = applyCloudLeaderboardResult(res);
            } catch (eApply) {
              reportCaughtError('cloud.list.apply', eApply);
              ok = false;
            }
            try { console.log('[云榜] list ' + (ok ? 'ok' : 'bad') + ' attempt=' + attempt + ' rows=' + leaderboard.length); } catch (eListLog) {}
            try { done(ok); } catch (eListDone) { reportCaughtError('cloud.list.done', eListDone); }
          },
          fail: function(err) {
            try { failOnce(err); } catch (eListFail) { reportCaughtError('cloud.list.fail', eListFail); }
          }
        });
      } catch(e) { failOnce(e); }
    }
    function buildCloudLeaderboardPayload(entry, reason) {
      return {
        action: 'submit',
        nickName: playerProfile.nickName,
        avatarUrl: playerProfile.avatarUrl,
        score: Math.max(0, Math.round(Number(progress.totalScore) || 0)),
        bestScore: Math.max(0, Math.round(Number(progress.bestScore) || 0)),
        city: playerProfile.city || '',
        food: Math.max(0, Math.round(Number(progress.totalFood) || 0)),
        stages: Math.max(0, Math.round(Number(runStats && runStats.stages) || 0)),
        deaths: Math.max(0, Math.round(Number(runStats && runStats.deaths) || 0)),
        lastRunScore: Math.max(0, Math.round(Number(runStats && runStats.score) || 0)),
        entryId: entry && entry.id ? entry.id : '',
        reason: String(reason || 'run_complete'),
        submittedAt: nowMs()
      };
    }
    function sendCloudLeaderboardPayload(payload, done) {
      done = typeof done === 'function' ? done : function(){};
      if (!cloudLeaderboardReady || !payload) { done(false); return; }
      // [v305b] 开发者工具里不发真云（同上：注入层深序列化爆栈 + 同步阻塞）。
      //   本地榜单已经由 submitRunToLeaderboard 写好并落盘，待提交包也已在 savePendingLeaderboardSubmission 里存着，
      //   真机上启动 flushPendingLeaderboardSubmission 会照常补交，成绩不会丢。
      if (isDevtools) {
        try { console.log('[排行榜] devtools 跳过云端提交（本地榜单已更新，待真机补交）'); } catch (eLbDevLog) {}
        done(false);
        return;
      }
      try {
        safeCloudCall({
          name: 'leaderboard',
          data: payload,
          success: function(res) {
            // [v309] 与 list 同口径：真机虽无 IDE 注入层，但回调抛错会让 done 不执行、
            //   待提交包清不掉（下次启动重复补交），所以这里也必须自兜。
            var ok = false;
            try {
              ok = applyCloudLeaderboardResult(res);
            } catch (eSubmitApply) {
              reportCaughtError('cloud.submit.apply', eSubmitApply);
              ok = false;
            }
            try { if (ok) clearPendingLeaderboardSubmission(); } catch (eSubmitClear) { reportCaughtError('cloud.submit.clear', eSubmitClear); }
            try { done(ok); } catch (eSubmitDone) { reportCaughtError('cloud.submit.done', eSubmitDone); }
          },
          fail: function() { try { done(false); } catch (eSubmitFail) {} }
        });
      } catch(e) { done(false); }
    }
    function flushPendingLeaderboardSubmission() {
      if (!cloudLeaderboardReady) return;
      var pending = loadPendingLeaderboardSubmission();
      if (pending) sendCloudLeaderboardPayload(pending);
    }
    function submitLeaderboardToCloud(entry, reason) {
      var payload = buildCloudLeaderboardPayload(entry, reason);
      savePendingLeaderboardSubmission(payload);
      if (!cloudConfig || cloudConfig.enabled !== true) return;
      sendCloudLeaderboardPayload(payload);
    }
    function loadLevelOverrideMap() {
      try {
        var stored = wx.getStorageSync(LEVEL_OVERRIDES_KEY);
        return stored && typeof stored === 'object' ? stored : {};
      } catch (e) { return {}; }
    }
    function saveLevelOverrideMap(map) {
      try { wx.setStorageSync(LEVEL_OVERRIDES_KEY, map || {}); } catch (e) {}
    }
    function applyPackStageMetadata(lv, idx) {
      var template = STAGES[idx];
      if (!lv || !template) return lv;
      var nameMatch = /^L(\d+)$/.exec(String(template.name || ''));
      var formalNo = nameMatch ? Number(nameMatch[1]) : 0;
      // ⚠ 2026-10-01：上限必须 ≥ 关卡数。插入杭州关后共 11 关，写死 10 会让 L11（台北）
      //    拿不到 title/theme/backgroundImage 等 metadata，渲染会回退成主题渐变背景。
      if (formalNo < 1 || formalNo > 99) return lv;
      lv.name = template.name;
      lv.cityId = template.cityId || '';   // 判定「当前是不是杭州」统一用 cityId，别靠中文名或序号
      lv.title = template.title;
      lv.titleEn = template.titleEn;
      lv.theme = template.theme;
      lv.backgroundImage = template.backgroundImage;
      lv.backgroundFit = template.backgroundFit;
      lv.backgroundTravelRatio = template.backgroundTravelRatio;
      lv.backgroundZoom = template.backgroundZoom;
      // 2026-12-07 广州关：背景整体下移让天空不被 HUD 裁掉（顶部对齐 HUD 下沿，底部可裁）。
      lv.backgroundTopOffset = template.backgroundTopOffset;
      lv.generatedBy = template.generatedBy;
      lv.generationSeed = template.generationSeed;
      lv.difficulty = template.difficulty;
      // 2026-10-01：原写死 'L4'（当时 L4 = 香港）。杭州插入后香港变 L5，
      // 改用 cityId 判定，避免顺延后这层「香港不是水下关」的兜底错落到杭州身上。
      if (template.cityId === 'hongkong') {
        lv.underwater = false;
        lv.gravityScale = 1;
        lv.waterVelocityScale = 1;
      }
      return lv;
    }
    function loadLevel(index) {
      var idx = clampStageIndex(index);
      // 2026-10-10 恢复编辑器覆盖层自动加载：游戏内编辑器保存的地图写在
      // LEVEL_OVERRIDES_KEY，重启后照常生效（否则「编辑器加的道具再次进入就消失」）。
      // 安全性由 syncLevelPackStorage 的指纹机制保证 —— level_pack.json 一旦变化，
      // 旧覆盖层会被自动清除，新发布地图不会被污染。
      var overrideMap = loadLevelOverrideMap();
      var overridden = overrideMap && overrideMap[String(idx)];
      if (overridden) {
        try { return applyPackStageMetadata(normalizeLevel(clone(overridden)), idx); } catch (e) {}
      }
      return applyPackStageMetadata(getStageTemplate(idx), idx);
    }
    function buildLevelExportPayload(lv) {
      return {
        format: 'super_tongue_axi_level_export_v1',
        stageIndex: stageIndex,
        stageName: String((STAGES[stageIndex] && STAGES[stageIndex].name) || ('stage_' + stageIndex)),
        exportedAt: new Date(nowMs()).toISOString(),
        level: normalizeLevel(clone(lv))
      };
    }
    function buildFullLevelPackPayload() {
      var overrideMap = loadLevelOverrideMap();
      var stages = [];
      for (var i = 0; i < STAGES.length; i++) {
        var source = overrideMap && overrideMap[String(i)] ? overrideMap[String(i)] : STAGES[i];
        if (i === stageIndex && level) source = level;
        var normalized = normalizeLevel(clone(source || STAGES[i] || {}));
        stages.push(normalized);
      }
      var payload = {};
      if (levelPack && typeof levelPack === 'object') {
        for (var key in levelPack) {
          if (!Object.prototype.hasOwnProperty.call(levelPack, key) || key === 'stages' || key === 'defaultLevel') continue;
          payload[key] = clone(levelPack[key]);
        }
      }
      payload.stages = stages;
      payload.defaultLevel = clone((levelPack && levelPack.defaultLevel) || stages[0] || {});
      payload.releaseId = String(payload.releaseId || 'v5.7.9-score-tally-row-alignment-clean-build');
      payload.editorSaved = true;
      payload.editorSavedAt = new Date(nowMs()).toISOString();
      return payload;
    }
    function buildFullLevelPackJson() {
      var payload = buildFullLevelPackPayload();
      return { payload: payload, text: JSON.stringify(payload, null, 2) };
    }
    function safeExportFilePart(value) {
      return String(value || 'level').replace(/[^0-9A-Za-z_\-\u4e00-\u9fa5]/g, '_').slice(0, 48) || 'level';
    }
    function exportTimestampForFile(date) {
      function pad(value, length) {
        var text = String(Math.max(0, Number(value) || 0));
        while (text.length < length) text = '0' + text;
        return text;
      }
      return date.getFullYear()
        + pad(date.getMonth() + 1, 2)
        + pad(date.getDate(), 2) + '_'
        + pad(date.getHours(), 2)
        + pad(date.getMinutes(), 2)
        + pad(date.getSeconds(), 2) + '_'
        + pad(date.getMilliseconds(), 3);
    }
    function exportLevelData(lv) {
      var built = buildFullLevelPackJson();
      var payload = built.payload;
      var text = built.text;
      var result = { payload: payload, text: text, toolsPath: '', latestPath: '', backupPath: '', writeOk: false };
      try {
        var basePath = wx && wx.env && wx.env.USER_DATA_PATH ? wx.env.USER_DATA_PATH : '';
        if (!basePath || !wx.getFileSystemManager) return result;
        var fs = wx.getFileSystemManager();
        var toolsPath = editorEnsureCanonicalMapDirectory();
        var latestPath = toolsPath + '/level_pack.json';
        var backupPath = toolsPath + '/level_pack_' + exportTimestampForFile(new Date(nowMs())) + '.json';
        editorWriteVerifiedLevelPack(latestPath, text);
        editorWriteVerifiedLevelPack(backupPath, text);
        result.toolsPath = toolsPath;
        result.latestPath = latestPath;
        result.backupPath = backupPath;
        result.writeOk = true;
      } catch (e) {
        result.writeOk = false;
      }
      return result;
    }
    var editorNativeToolsChecked = false;
    var editorNativeFs = null;
    var editorNativePath = null;
    var editorNativeDialog = null;
    var editorNativeClipboard = null;
    var EDITOR_MAP_DIRECTORY = 'TOOLS';
    var EDITOR_LEGACY_MAP_DIRECTORIES = ['tools', 'Tools', 'maps', 'Maps', 'MAPS'];
    var editorMapMigrationChecked = false;

    function ensureEditorNativeTools() {
      if (editorNativeToolsChecked) return;
      editorNativeToolsChecked = true;
      try { editorNativeFs = require('fs'); } catch (e0) { editorNativeFs = null; }
      try { editorNativePath = require('path'); } catch (e1) { editorNativePath = null; }
      try {
        var electron = require('electron');
        editorNativeDialog = electron && (electron.dialog || (electron.remote && electron.remote.dialog));
        editorNativeClipboard = electron && (electron.clipboard || (electron.remote && electron.remote.clipboard));
      } catch (e2) { editorNativeDialog = null; editorNativeClipboard = null; }
    }

    function editorCanUseNativeSaveDialog() {
      ensureEditorNativeTools();
      return !!(editorNativeDialog && editorNativeDialog.showSaveDialogSync &&
        editorNativeFs && editorNativeFs.writeFileSync &&
        editorNativePath && editorNativePath.join);
    }
    function editorCanUseNativeOpenDialog() {
      ensureEditorNativeTools();
      return !!(editorNativeDialog && editorNativeDialog.showOpenDialogSync &&
        editorNativeFs && editorNativeFs.readFileSync &&
        editorNativePath && editorNativePath.join);
    }

    function editorUserDataPath() {
      try { return String(wx && wx.env && wx.env.USER_DATA_PATH || ''); } catch (e) { return ''; }
    }
    function editorCanonicalMapDirectory() {
      var base = editorUserDataPath();
      return base ? base.replace(/[\\/]$/, '') + '/' + EDITOR_MAP_DIRECTORY : EDITOR_MAP_DIRECTORY;
    }
    function editorFsPathExists(fs, pathValue) {
      try {
        if (fs && fs.accessSync) { fs.accessSync(pathValue); return true; }
        if (fs && fs.statSync) return !!fs.statSync(pathValue);
      } catch (e) {}
      return false;
    }
    function editorMigrationDestination(fs, targetDir, sourcePath, fileName, legacyName) {
      var directPath = targetDir + '/' + fileName;
      if (!editorFsPathExists(fs, directPath)) return { path: directPath, duplicate: false };
      try {
        var sourceText = String(fs.readFileSync(sourcePath, 'utf8'));
        var targetText = String(fs.readFileSync(directPath, 'utf8'));
        if (sourceText === targetText) return { path: directPath, duplicate: true };
      } catch (compareError) {}
      var stem = String(fileName || 'map').replace(/\.json$/i, '');
      var tag = String(legacyName || 'legacy').toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'legacy';
      var candidate = '';
      for (var suffix = 1; suffix < 10000; suffix++) {
        candidate = targetDir + '/' + stem + '_from_' + tag + (suffix > 1 ? '_' + suffix : '') + '.json';
        if (!editorFsPathExists(fs, candidate)) return { path: candidate, duplicate: false };
      }
      candidate = targetDir + '/' + stem + '_from_' + tag + '_' + String(Date.now()) + '.json';
      return { path: candidate, duplicate: false };
    }
    function editorMoveMapFile(fs, sourcePath, targetPath) {
      try {
        if (fs.renameSync) { fs.renameSync(sourcePath, targetPath); return true; }
      } catch (renameError) {}
      try {
        var text = fs.readFileSync(sourcePath, 'utf8');
        fs.writeFileSync(targetPath, text, 'utf8');
        try { if (fs.unlinkSync) fs.unlinkSync(sourcePath); } catch (unlinkError) {}
        return true;
      } catch (copyError) { return false; }
    }
    function editorRemoveEmptyLegacyMapsDirectory(fs, legacyDir, legacyName) {
      if (String(legacyName || '').toLowerCase() !== 'maps') return;
      // [v315] 目录不存在时不要调 rmdirSync：原来必然抛「no such file or directory」，
      //   三个 legacy 名（maps/Maps/MAPS）每次冷启动刷三条 [caught]。
      if (!editorFsPathExists(fs, legacyDir)) return;
      try {
        var remaining = fs.readdirSync(legacyDir) || [];
        if (!remaining.length && fs.rmdirSync) fs.rmdirSync(legacyDir);
      } catch (removeLegacyDirError) {}
    }
    function editorEnsureCanonicalMapDirectory() {
      var target = editorCanonicalMapDirectory();
      editorEnsureDirectory(target);
      if (editorMapMigrationChecked) return target;
      editorMapMigrationChecked = true;
      var base = editorUserDataPath();
      if (!base || typeof wx === 'undefined' || !wx.getFileSystemManager) return target;
      var fs = wx.getFileSystemManager();
      for (var d = 0; d < EDITOR_LEGACY_MAP_DIRECTORIES.length; d++) {
        var legacyName = EDITOR_LEGACY_MAP_DIRECTORIES[d];
        if (legacyName === EDITOR_MAP_DIRECTORY) continue;
        var legacyDir = base.replace(/[\\/]$/, '') + '/' + legacyName;
        var names = null;
        // [v315] 只在目录确实存在时才 readdirSync：5 个 legacy 名里通常一个都不存在，
        //   原来每次都靠抛错来得知「没有这个目录」，冷启动固定刷 5 条 [caught]。
        if (editorFsPathExists(fs, legacyDir)) {
          try { names = fs.readdirSync(legacyDir); } catch (readLegacyError) { names = null; }
        }
        if (!names || !names.length) {
          editorRemoveEmptyLegacyMapsDirectory(fs, legacyDir, legacyName);
          continue;
        }
        for (var i = 0; i < names.length; i++) {
          var name = String(names[i] || '');
          if (!/\.json$/i.test(name)) continue;
          var sourcePath = legacyDir + '/' + name;
          var destination = editorMigrationDestination(fs, target, sourcePath, name, legacyName);
          if (destination.duplicate) {
            // tools/TOOLS 在部分平台可能指向同一目录，避免误删同一个文件。
            if (String(legacyName).toLowerCase() !== String(EDITOR_MAP_DIRECTORY).toLowerCase()) {
              try { if (fs.unlinkSync) fs.unlinkSync(sourcePath); } catch (unlinkDuplicateError) {}
            }
            continue;
          }
          editorMoveMapFile(fs, sourcePath, destination.path);
        }
        editorRemoveEmptyLegacyMapsDirectory(fs, legacyDir, legacyName);
      }
      return target;
    }
    function editorIsNativeAbsolutePath(value) {
      var text = String(value || '');
      return /^[A-Za-z]:[\\/]/.test(text) || /^\\\\/.test(text) || /^\//.test(text);
    }
    function editorNormalizeFileName(value) {
      var text = String(value || '').trim().replace(/[\\/:*?"<>|]/g, '_');
      if (!text) text = 'level_' + String(stageIndex) + '_' + exportTimestampForFile(new Date(nowMs()));
      if (!/\.json$/i.test(text)) text += '.json';
      return text.slice(0, 120);
    }
    function editorDefaultExportFileName() {
      return 'level_pack.json';
    }
    function editorPathWithinBase(pathValue, baseValue) {
      var pathText = String(pathValue || '').replace(/\\/g, '/').replace(/\/$/, '');
      var baseText = String(baseValue || '').replace(/\\/g, '/').replace(/\/$/, '');
      if (!pathText || !baseText) return false;
      if (/^[A-Za-z]:\//.test(pathText) || /^[A-Za-z]:\//.test(baseText)) {
        pathText = pathText.toLowerCase();
        baseText = baseText.toLowerCase();
      }
      return pathText === baseText || pathText.indexOf(baseText + '/') === 0;
    }
    function editorDirectoryForDisplay(pathValue) {
      var text = String(pathValue || '').replace(/\\/g, '/').replace(/\/$/, '');
      var base = editorUserDataPath();
      if (base && editorPathWithinBase(text, base)) {
        var normalizedBase = String(base).replace(/\\/g, '/').replace(/\/$/, '');
        var relative = text.slice(normalizedBase.length).replace(/^\/+/, '');
        return relative || EDITOR_MAP_DIRECTORY;
      }
      return text || EDITOR_MAP_DIRECTORY;
    }
    function editorJoinPath(dir, name) {
      ensureEditorNativeTools();
      if (editorIsNativeAbsolutePath(dir) && editorNativePath && editorNativePath.join) return editorNativePath.join(dir, name);
      return String(dir || '').replace(/[\\/]$/, '') + '/' + String(name || '').replace(/^[\\/]/, '');
    }
    function editorPathDirname(pathValue) {
      ensureEditorNativeTools();
      var text = String(pathValue || '');
      if (editorIsNativeAbsolutePath(text) && editorNativePath && editorNativePath.dirname) return editorNativePath.dirname(text);
      var normalized = text.replace(/\\/g, '/');
      var idx = normalized.lastIndexOf('/');
      return idx >= 0 ? normalized.slice(0, idx) : '';
    }
    function editorPathBasename(pathValue) {
      ensureEditorNativeTools();
      var text = String(pathValue || '');
      if (editorIsNativeAbsolutePath(text) && editorNativePath && editorNativePath.basename) return editorNativePath.basename(text);
      var normalized = text.replace(/\\/g, '/');
      return normalized.slice(normalized.lastIndexOf('/') + 1);
    }
    function editorEnsureDirectory(pathValue) {
      ensureEditorNativeTools();
      if (editorIsNativeAbsolutePath(pathValue) && editorNativeFs) {
        if (editorNativeFs.existsSync && editorNativeFs.existsSync(pathValue)) return;
        if (editorNativeFs.mkdirSync) {
          try { editorNativeFs.mkdirSync(pathValue, { recursive: true }); return; } catch (e0) {}
        }
      }
      if (typeof wx === 'undefined' || !wx.getFileSystemManager) throw new Error('当前环境没有可用的文件系统');
      var fs = wx.getFileSystemManager();
      // [v315] 先探存在再创建：原来无条件 mkdirSync，目录已存在时必然抛
      //   「mkdirSync:fail file already exists」——每冷启动都刷一遍 [caught] 噪音，
      //   还会把异常送进 IDE 的 errorReport 通道。
      if (editorFsPathExists(fs, pathValue)) return;
      try { fs.mkdirSync(pathValue, true); }
      catch (e1) { if (fs.accessSync) fs.accessSync(pathValue); else throw e1; }
    }
    function editorWriteTextFile(pathValue, text) {
      ensureEditorNativeTools();
      if (editorIsNativeAbsolutePath(pathValue) && editorNativeFs && editorNativeFs.writeFileSync && editorNativePath && editorNativePath.join) {
        editorEnsureDirectory(editorPathDirname(pathValue));
        editorNativeFs.writeFileSync(pathValue, text, 'utf8');
        return String(pathValue);
      }

      var userBase = editorUserDataPath();
      if (!userBase) throw new Error('无法取得小游戏用户资料目录');
      var targetPath = String(pathValue || '');
      if (!editorPathWithinBase(targetPath, userBase)) {
        targetPath = editorJoinPath(editorEnsureCanonicalMapDirectory(), editorPathBasename(targetPath) || editorDefaultExportFileName());
      }
      if (typeof wx === 'undefined' || !wx.getFileSystemManager) throw new Error('当前环境没有可用的文件系统');
      editorEnsureDirectory(editorPathDirname(targetPath));
      wx.getFileSystemManager().writeFileSync(targetPath, text, 'utf8');
      return targetPath;
    }
    function editorWriteVerifiedLevelPack(pathValue, text) {
      var actualPath = editorWriteTextFile(pathValue, text);
      var verifyText = editorReadTextFile(actualPath).replace(/^\uFEFF/, '');
      var verify = JSON.parse(verifyText);
      if (!verify || !Array.isArray(verify.stages) || verify.stages.length !== STAGES.length) throw new Error('写入后验证失败：关卡数量不一致');
      var expectedTutorials = STAGES.filter(function(stage) { return !!(stage && stage.isTutorial); }).length;
      var savedTutorials = verify.stages.filter(function(stage) { return !!(stage && stage.isTutorial); }).length;
      if (savedTutorials !== expectedTutorials) throw new Error('写入后验证失败：教学关未完整保存');
      return actualPath;
    }
    function editorReadTextFile(pathValue) {
      ensureEditorNativeTools();
      if (editorIsNativeAbsolutePath(pathValue) && editorNativeFs && editorNativeFs.readFileSync) return String(editorNativeFs.readFileSync(pathValue, 'utf8'));
      if (typeof wx === 'undefined' || !wx.getFileSystemManager) throw new Error('当前环境没有可用的文件系统');
      return String(wx.getFileSystemManager().readFileSync(pathValue, 'utf8'));
    }
    function editorFileModifiedTime(pathValue) {
      ensureEditorNativeTools();
      try {
        if (editorIsNativeAbsolutePath(pathValue) && editorNativeFs && editorNativeFs.statSync) {
          var nativeStat = editorNativeFs.statSync(pathValue);
          return Number(nativeStat && (nativeStat.mtimeMs || (nativeStat.mtime && nativeStat.mtime.getTime && nativeStat.mtime.getTime()))) || 0;
        }
      } catch (nativeStatError) {}
      try {
        if (typeof wx !== 'undefined' && wx.getFileSystemManager) {
          var wxStat = wx.getFileSystemManager().statSync(pathValue);
          return Number(wxStat && (wxStat.lastModifiedTime || wxStat.mtimeMs || wxStat.mtime)) || 0;
        }
      } catch (wxStatError) {}
      return 0;
    }
    function editorListJsonFilesFromDirectory() {
      var resolved = editorEnsureCanonicalMapDirectory();
      var files = [];
      ensureEditorNativeTools();
      var names = null;
      var userBase = editorUserDataPath();
      if (userBase && String(resolved).indexOf(userBase) === 0) editorEnsureDirectory(resolved);
      if (editorIsNativeAbsolutePath(resolved) && editorNativeFs && editorNativeFs.readdirSync) {
        // [v315] 原生目录同样先判存在，避免「目录不存在」被当成异常上报。
        names = editorFsPathExists(editorNativeFs, resolved) ? editorNativeFs.readdirSync(resolved) : [];
        (names || []).forEach(function(name) {
          if (!/\.json$/i.test(String(name))) return;
          var pathValue = editorJoinPath(resolved, String(name));
          files.push({ name: String(name), path: pathValue, source: 'native', modifiedTime: editorFileModifiedTime(pathValue) });
        });
      } else {
        if (typeof wx === 'undefined' || !wx.getFileSystemManager) throw new Error('当前环境没有可用的文件系统');
        // [v315] 目录不存在（首次启动、只读环境）时直接返回空列表，不要让 readdirSync 抛。
        var listingFs = wx.getFileSystemManager();
        if (!editorFsPathExists(listingFs, resolved)) return files;
        names = listingFs.readdirSync(resolved);
        (names || []).forEach(function(name) {
          if (!/\.json$/i.test(String(name))) return;
          var pathValue = editorJoinPath(resolved, String(name));
          files.push({ name: String(name), path: pathValue, source: 'user', modifiedTime: editorFileModifiedTime(pathValue) });
        });
      }
      files.sort(function(a, b) {
        var timeDelta = Number(b.modifiedTime || 0) - Number(a.modifiedTime || 0);
        return timeDelta || String(a.name).localeCompare(String(b.name));
      });
      return files;
    }

    function ensureEditorFileDialogState() {
      if (!editorState.fileDialog || typeof editorState.fileDialog !== 'object') {
        editorState.fileDialog = { open: false, view: 'menu', dir: EDITOR_MAP_DIRECTORY, filename: editorDefaultExportFileName(), files: [], selected: -1, page: 0, message: '', error: false, busy: false, exportDir: '' };
      }
      return editorState.fileDialog;
    }
    function closeEditorFileDialog() {
      var state = ensureEditorFileDialogState();
      state.open = false; state.busy = false; state.message = ''; state.error = false;
    }
    function openEditorFileDialog() {
      var state = ensureEditorFileDialogState();
      state.open = true; state.view = 'menu'; state.busy = false; state.message = ''; state.error = false;
      state.filename = state.filename || editorDefaultExportFileName();
      editorState.drag = null;
    }
    function openEditorSaveAsView() {
      var state = ensureEditorFileDialogState();
      state.open = true; state.view = 'save'; state.busy = false; state.message = ''; state.error = false;
      state.dir = EDITOR_MAP_DIRECTORY;
      state.filename = editorDefaultExportFileName();
      try { editorEnsureCanonicalMapDirectory(); } catch (ensureMapDirError) {}
    }
    function refreshEditorLoadFiles() {
      var state = ensureEditorFileDialogState();
      state.busy = true; state.message = ''; state.error = false; state.selected = -1; state.page = 0;
      try {
        state.dir = EDITOR_MAP_DIRECTORY;
        state.files = editorListJsonFilesFromDirectory();
        state.message = state.files.length ? ('找到 ' + state.files.length + ' 个 JSON 地图文件（最新优先）') : 'TOOLS 内没有 .json 地图文件';
      } catch (e) {
        state.files = [];
        state.message = '读取失败：' + String(e && e.message || e);
        state.error = true;
      }
      state.busy = false;
    }
    function openEditorLoadView() {
      var state = ensureEditorFileDialogState();
      state.open = true; state.view = 'load'; state.busy = false; state.message = ''; state.error = false;
      state.dir = EDITOR_MAP_DIRECTORY;
      refreshEditorLoadFiles();
    }

    function promptEditorText(title, currentValue, done) {
      done = typeof done === 'function' ? done : function(){};
      if (typeof wx === 'undefined' || !wx.showModal) { showToastMessage('当前环境不支持文字输入'); return; }
      try {
        wx.showModal({
          title: String(title || '请输入'),
          content: String(currentValue || ''),
          editable: true,
          placeholderText: String(currentValue || ''),
          confirmText: '确定',
          cancelText: '取消',
          success: function(res) {
            if (!res || !res.confirm) return;
            var value = res.content !== undefined ? String(res.content) : String(currentValue || '');
            done(value.trim());
          },
          fail: function() { showToastMessage('输入框开启失败'); }
        });
      } catch (e) { showToastMessage('输入框开启失败'); }
    }

    function editEditorDialogFileName() {
      var state = ensureEditorFileDialogState();
      promptEditorText('输入 JSON 文件名', state.filename || editorDefaultExportFileName(), function(value) {
        state.filename = editorNormalizeFileName(value);
      });
    }

    function saveEditorMapToSpecificPath(pathValue) {
      var state = ensureEditorFileDialogState();
      state.busy = true; state.message = ''; state.error = false;
      try {
        saveLevel(runtimeLevel);
        var built = buildFullLevelPackJson();
        var actualPath = editorWriteVerifiedLevelPack(pathValue, built.text);
        state.dir = EDITOR_MAP_DIRECTORY;
        state.filename = editorPathBasename(actualPath) || state.filename;
        state.message = '完整地图包已保存：' + editorDirectoryForDisplay(actualPath);
        state.error = false;
        editorState.dirty = false;
        showToastMessage('完整地图包已保存');
      } catch (e) {
        state.message = '保存失败：' + String(e && e.message || e);
        state.error = true;
        showToastMessage('地图保存失败');
      }
      state.busy = false;
    }
    function confirmEditorSaveAs() {
      var state = ensureEditorFileDialogState();
      if (state.busy) return;
      var dir = editorEnsureCanonicalMapDirectory();
      var fileName = editorNormalizeFileName(state.filename || editorDefaultExportFileName());
      state.filename = fileName;
      // 优先写本地（小游戏 / 原生桌面环境）。
      // 网页端没有可用的本地文件系统 → saveEditorMapToSpecificPath 会失败，
      // 此时回退为「浏览器下载 JSON 文件」，保证「另存一份 Json」在网页端也能成功。
      saveEditorMapToSpecificPath(editorJoinPath(dir, fileName));
      if (state.error) {
        // 网页端回退链：浏览器下载 JSON 文件 → 剪贴板复制
        try {
          saveLevel(runtimeLevel);
          var built = buildFullLevelPackJson();
          if (editorDownloadJsonInBrowser(fileName, built.text)) {
            state.busy = false; state.error = false;
            state.message = '已下载 JSON 文件：' + fileName + '（本环境不支持本地保存，已改为下载）';
            editorState.dirty = false;
            showToastMessage('地图 JSON 已下载');
            return;
          }
        } catch (e2) {}
        try {
          saveLevel(runtimeLevel);
          var built2 = buildFullLevelPackJson();
          editorCopyTextToClipboard(built2.text, function (ok, message) {
            state.busy = false; state.error = !ok;
            state.message = ok ? ('当前环境无法下载，已复制 JSON：' + fileName) : ('另存失败：' + message);
            if (ok) { editorState.dirty = false; showToastMessage('已复制 JSON'); }
          });
          return;
        } catch (e3) {}
        state.busy = false; state.error = true;
        state.message = '另存失败：当前环境既不支持本地保存也不支持下载';
      }
    }

    function editorBuildCurrentMapJson() {
      saveLevel(runtimeLevel);
      return buildFullLevelPackJson();
    }
    function editorCopyTextToClipboard(text, done) {
      done = typeof done === 'function' ? done : function(){};
      var completed = false;
      function finish(ok, message) {
        if (completed) return;
        completed = true;
        done(!!ok, String(message || ''));
      }
      try {
        if (typeof wx !== 'undefined' && wx.setClipboardData) {
          wx.setClipboardData({
            data: String(text || ''),
            success: function() { finish(true, 'JSON 已复制到系统剪贴板'); },
            fail: function(res) { finish(false, String(res && (res.errMsg || res.message) || '微信剪贴板写入失败')); }
          });
          return true;
        }
      } catch (e0) {}
      ensureEditorNativeTools();
      try {
        if (editorNativeClipboard && editorNativeClipboard.writeText) {
          editorNativeClipboard.writeText(String(text || ''));
          finish(true, 'JSON 已复制到系统剪贴板');
          return true;
        }
      } catch (e1) {}
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          var promise = navigator.clipboard.writeText(String(text || ''));
          if (promise && promise.then) promise.then(function(){ finish(true, 'JSON 已复制到系统剪贴板'); }, function(err){ finish(false, String(err && err.message || '浏览器剪贴板写入失败')); });
          else finish(true, 'JSON 已复制到系统剪贴板');
          return true;
        }
      } catch (e2) {}
      try {
        if (typeof document !== 'undefined' && document.createElement && document.body) {
          var area = document.createElement('textarea');
          area.value = String(text || '');
          area.setAttribute('readonly', 'readonly');
          area.style.position = 'fixed'; area.style.left = '-9999px'; area.style.top = '-9999px';
          document.body.appendChild(area); area.select();
          var copied = !!document.execCommand('copy');
          document.body.removeChild(area);
          finish(copied, copied ? 'JSON 已复制到系统剪贴板' : '浏览器拒绝复制');
          return copied;
        }
      } catch (e3) {}
      finish(false, '当前环境不支持复制到剪贴板');
      return false;
    }
    function editorDownloadJsonInBrowser(fileName, text) {
      try {
        if (typeof document === 'undefined' || !document.createElement || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return false;
        var blob = new Blob([String(text || '')], { type: 'application/json;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url; link.download = editorNormalizeFileName(fileName); link.style.display = 'none';
        if (document.body) document.body.appendChild(link);
        if (link.click) link.click();
        if (document.body && link.parentNode) document.body.removeChild(link);
        setTimeout(function(){ try { URL.revokeObjectURL(url); } catch (e0) {} }, 1000);
        return true;
      } catch (e) { return false; }
    }
    function copyEditorMapJson() {
      var state = ensureEditorFileDialogState();
      if (state.busy) return;
      state.busy = true; state.message = ''; state.error = false;
      var built = null;
      try { built = editorBuildCurrentMapJson(); }
      catch (e0) {
        state.busy = false; state.error = true; state.message = '生成 JSON 失败：' + String(e0 && e0.message || e0); showToastMessage('JSON 生成失败'); return;
      }
      editorCopyTextToClipboard(built.text, function(ok, message) {
        state.busy = false; state.error = !ok;
        state.message = ok ? (message + '，内容为全部地图，可直接保存为 level_pack.json。') : ('复制失败：' + message);
        if (ok) { editorState.dirty = false; showToastMessage('完整地图包已复制'); }
        else showToastMessage('复制 JSON 失败');
      });
    }
    function exportEditorMapToComputer() {
      var state = ensureEditorFileDialogState();
      if (state.busy) return;
      state.busy = true; state.message = ''; state.error = false;
      var built = null;
      var fileName = editorNormalizeFileName(state.filename || editorDefaultExportFileName());
      state.filename = fileName;
      try { built = editorBuildCurrentMapJson(); }
      catch (e0) {
        state.busy = false; state.error = true; state.message = '生成 JSON 失败：' + String(e0 && e0.message || e0); showToastMessage('JSON 生成失败'); return;
      }

      if (editorCanUseNativeSaveDialog()) {
        try {
          var defaultPath = state.exportDir ? editorJoinPath(state.exportDir, fileName) : fileName;
          var result = editorNativeDialog.showSaveDialogSync({ title: '导出地图 JSON 到电脑', defaultPath: defaultPath, filters: [{ name: '地图 JSON', extensions: ['json'] }] });
          if (!result) { state.busy = false; state.message = '已取消导出'; return; }
          var nativePath = /\.json$/i.test(String(result)) ? String(result) : String(result) + '.json';
          editorEnsureDirectory(editorPathDirname(nativePath));
          editorNativeFs.writeFileSync(nativePath, built.text, 'utf8');
          state.exportDir = editorPathDirname(nativePath); state.filename = editorPathBasename(nativePath);
          state.busy = false; state.error = false; state.message = '已导出到电脑：' + nativePath;
          editorState.dirty = false; showToastMessage('地图已导出到电脑'); return;
        } catch (e1) {}
      }

      if (editorDownloadJsonInBrowser(fileName, built.text)) {
        state.busy = false; state.error = false; state.message = '浏览器已开始下载：' + fileName;
        editorState.dirty = false; showToastMessage('地图 JSON 已下载'); return;
      }

      var sharePath = '';
      try {
        var shareDir = editorEnsureCanonicalMapDirectory();
        sharePath = editorWriteTextFile(editorJoinPath(shareDir, fileName), built.text);
      } catch (e2) {}
      if (sharePath && typeof wx !== 'undefined' && wx.shareFileMessage) {
        try {
          wx.shareFileMessage({
            filePath: sharePath,
            fileName: fileName,
            success: function() {
              state.busy = false; state.error = false;
              state.message = '已打开文件分享。请发送到“文件传输助手”，再从电脑微信下载。';
              editorState.dirty = false; showToastMessage('请选择接收位置');
            },
            fail: function() {
              editorCopyTextToClipboard(built.text, function(ok, message) {
                state.busy = false; state.error = !ok;
                state.message = ok ? '文件分享不可用，已改为复制 JSON；请在电脑粘贴保存。' : ('导出失败：' + message);
                if (ok) { editorState.dirty = false; showToastMessage('已改为复制 JSON'); }
                else showToastMessage('地图导出失败');
              });
            }
          });
          return;
        } catch (e3) {}
      }

      editorCopyTextToClipboard(built.text, function(ok, message) {
        state.busy = false; state.error = !ok;
        state.message = ok ? '当前环境不能直接下载，已复制 JSON；请在电脑粘贴并保存为 ' + fileName : ('导出失败：' + message);
        if (ok) { editorState.dirty = false; showToastMessage('已复制 JSON'); }
        else showToastMessage('地图导出失败');
      });
    }

    function editorLooksLikeLevel(value) {
      return !!(value && typeof value === 'object' && value.start && value.finish && (Array.isArray(value.anchors) || Array.isArray(value.walls) || Number(value.width) > 0));
    }
    function parseEditorMapPayload(text, pathValue) {
      var clean = String(text || '').replace(/^\uFEFF/, '');
      var data = JSON.parse(clean);
      var importedStageIndex = -1;
      var importedLevel = null;
      if (data && data.format === 'super_tongue_axi_level_export_v1' && editorLooksLikeLevel(data.level)) {
        importedLevel = data.level;
        if (isFinite(Number(data.stageIndex))) importedStageIndex = clampStageIndex(Number(data.stageIndex));
      } else if (data && editorLooksLikeLevel(data.level)) {
        importedLevel = data.level;
        if (isFinite(Number(data.stageIndex))) importedStageIndex = clampStageIndex(Number(data.stageIndex));
      } else if (data && Array.isArray(data.stages) && data.stages.length) {
        var pick = clampStageIndex(stageIndex);
        var currentName = String((STAGES[stageIndex] && STAGES[stageIndex].name) || '');
        for (var i = 0; i < data.stages.length; i++) {
          if (currentName && String(data.stages[i] && data.stages[i].name || '') === currentName) { pick = i; break; }
        }
        pick = Math.max(0, Math.min(data.stages.length - 1, pick));
        importedLevel = data.stages[pick];
        importedStageIndex = clampStageIndex(pick);
        if (!editorLooksLikeLevel(importedLevel)) throw new Error('level_pack.json 内缺少当前关卡');
        return { level: importedLevel, stageIndex: importedStageIndex, sourcePath: pathValue, pack: data };
      } else if (editorLooksLikeLevel(data)) {
        importedLevel = data;
      }
      if (!editorLooksLikeLevel(importedLevel)) throw new Error('文件不是可识别的地图 JSON');
      return { level: importedLevel, stageIndex: importedStageIndex, sourcePath: pathValue };
    }
    function applyImportedEditorMap(parsed) {
      if (!parsed || !parsed.level) throw new Error('地图内容为空');
      var previousStage = stageIndex;
      if (parsed.pack && Array.isArray(parsed.pack.stages)) {
        var importedStages = parsed.pack.stages;
        var importedByName = {};
        for (var pi = 0; pi < importedStages.length; pi++) {
          var importedName = String(importedStages[pi] && importedStages[pi].name || '');
          if (importedName) importedByName[importedName] = importedStages[pi];
        }
        var fullOverrideMap = {};
        for (var si = 0; si < STAGES.length; si++) {
          var currentName = String(STAGES[si] && STAGES[si].name || '');
          var sourceStage = (currentName && importedByName[currentName]) || importedStages[si];
          if (!editorLooksLikeLevel(sourceStage)) continue;
          var normalizedStage = normalizeLevel(clone(sourceStage));
          STAGES[si] = clone(normalizedStage);
          fullOverrideMap[String(si)] = clone(normalizedStage);
        }
        saveLevelOverrideMap(fullOverrideMap);
        if (levelPack && typeof levelPack === 'object') {
          levelPack.stages = STAGES.map(function(item) { return clone(item); });
          if (parsed.pack.defaultLevel) levelPack.defaultLevel = clone(parsed.pack.defaultLevel);
        }
      }
      if (parsed.stageIndex >= 0) stageIndex = clampStageIndex(parsed.stageIndex);
      if (stageIndex !== previousStage) {
        editorState.returnScene = 'menu';
        editorState.playerSnapshot = null;
        editorState.collectedById = {};
        editorState.cameraSnapshot = 0;
      }
      defaultLevel = clone(STAGES[stageIndex] || STAGES[0] || {});
      level = normalizeLevel(clone((parsed.pack && STAGES[stageIndex]) || parsed.level));
      runtimeLevel = clone(level);
      runtimeLevel = applyRoundStageRules(runtimeLevel) || runtimeLevel;
      rebuildRuntimeSpatialIndex();
      runtimeLevel.foods.forEach(function(f) { f.collected = false; });
      editorState.jumpStage = normalizeEditorJumpStage(stageIndex);
      editorState.selected = null; editorState.drag = null; editorState.dirty = true;
      player = makePlayer();
      cameraX = 0; editorState.cameraY = 0;
      updateEditorZoomBounds();
      fitEditorMap();
      particles = []; floatingTexts = []; screenShake = 0;
    }
    function loadEditorMapFromPath(pathValue) {
      var state = ensureEditorFileDialogState();
      state.busy = true; state.message = ''; state.error = false;
      try {
        if (!/\.json$/i.test(String(pathValue || ''))) throw new Error('只允许载入 .json 文件');
        var parsed = parseEditorMapPayload(editorReadTextFile(pathValue), pathValue);
        applyImportedEditorMap(parsed);
        state.dir = EDITOR_MAP_DIRECTORY;
        state.filename = editorPathBasename(pathValue) || state.filename;
        state.message = '已载入：' + pathValue;
        state.error = false;
        state.open = false;
        showToastMessage(parsed.pack ? '全部地图已载入' : '地图已载入');
      } catch (e) {
        state.message = '载入失败：' + String(e && e.message || e);
        state.error = true;
        showToastMessage('地图载入失败');
      }
      state.busy = false;
    }
    function confirmEditorLoad() {
      var state = ensureEditorFileDialogState();
      if (state.busy) return;
      var index = Number(state.selected);
      if (!isFinite(index) || index < 0 || !state.files[index]) { state.message = '请先选择一个 .json 地图文件'; state.error = true; return; }
      loadEditorMapFromPath(state.files[index].path);
    }
    function tryChooseExternalEditorJson() {
      var state = ensureEditorFileDialogState();
      ensureEditorNativeTools();
      if (editorCanUseNativeOpenDialog()) {
        try {
          var result = editorNativeDialog.showOpenDialogSync({ title: '选择地图 JSON', properties: ['openFile'], filters: [{ name: '地图 JSON', extensions: ['json'] }] });
          if (result && result[0]) loadEditorMapFromPath(String(result[0]));
          return;
        } catch (e0) {}
      }
      if (typeof wx !== 'undefined' && wx.chooseMessageFile) {
        try {
          wx.chooseMessageFile({
            count: 1,
            type: 'file',
            success: function(res) {
              var file = res && res.tempFiles && res.tempFiles[0];
              if (!file || !/\.json$/i.test(String(file.name || file.path || ''))) { state.message = '请选择 .json 地图文件'; state.error = true; return; }
              loadEditorMapFromPath(String(file.path || file.tempFilePath || ''));
            },
            fail: function() { state.message = '未选择外部 JSON 文件'; state.error = false; }
          });
          return;
        } catch (e1) {}
      }
      state.message = '当前环境不支持文件选择；请使用 TOOLS 目录或复制 JSON。';
      state.error = true;
    }

    function handleEditorFileDialogPress(px, py) {
      var state = ensureEditorFileDialogState();
      if (!state.open) return false;
      if (pointInCircle(px, py, uiHotspots.editorFileClose)) { closeEditorFileDialog(); return true; }
      if (state.view === 'menu') {
        if (pointInRect(px, py, uiHotspots.editorFileSaveAs)) { triggerHaptic('light'); playUiClickSound(); openEditorSaveAsView(); return true; }
        if (pointInRect(px, py, uiHotspots.editorFileLoadMap)) { triggerHaptic('light'); playUiClickSound(); openEditorLoadView(); return true; }
        if (pointInRect(px, py, uiHotspots.editorFileQuickCopy)) { triggerHaptic('light'); copyEditorMapJson(); return true; }
        if (pointInRect(px, py, uiHotspots.editorFileExit)) { closeEditorFileDialog(); saveAndExitEditor(); return true; }
        return true;
      }
      if (pointInRect(px, py, uiHotspots.editorFileBack)) { state.view = 'menu'; state.message = ''; state.error = false; return true; }
      if (state.view === 'save') {
        if (pointInRect(px, py, uiHotspots.editorFileName)) { editEditorDialogFileName(); return true; }
        if (pointInRect(px, py, uiHotspots.editorFileExportPc)) { triggerHaptic('medium'); exportEditorMapToComputer(); return true; }
        if (pointInRect(px, py, uiHotspots.editorFileCopyJson)) { triggerHaptic('light'); copyEditorMapJson(); return true; }
        if (pointInRect(px, py, uiHotspots.editorFileConfirmSave)) { triggerHaptic('medium'); confirmEditorSaveAs(); return true; }
        return true;
      }
      if (pointInRect(px, py, uiHotspots.editorFileBrowse)) { tryChooseExternalEditorJson(); return true; }
      if (pointInRect(px, py, uiHotspots.editorFileRefresh)) { refreshEditorLoadFiles(); return true; }
      var rows = uiHotspots.editorFileRows || [];
      for (var i = 0; i < rows.length; i++) {
        if (pointInRect(px, py, rows[i])) {
          var idx = Number(rows[i].fileIndex);
          if (idx >= 0 && state.files[idx]) { state.selected = idx; triggerHaptic('light'); }
          return true;
        }
      }
      var maxPage = Math.max(0, Math.ceil((state.files || []).length / 6) - 1);
      if (pointInRect(px, py, uiHotspots.editorFilePrev)) { state.page = Math.max(0, (Number(state.page) || 0) - 1); return true; }
      if (pointInRect(px, py, uiHotspots.editorFileNext)) { state.page = Math.min(maxPage, (Number(state.page) || 0) + 1); return true; }
      if (pointInRect(px, py, uiHotspots.editorFileConfirmLoad)) { triggerHaptic('medium'); confirmEditorLoad(); return true; }
      return true;
    }

    function saveLevel(lv) {
      var stageSource = normalizeLevel(clone(STAGES[stageIndex] || defaultLevel || {}));
      var sourceLevel = clone(lv || runtimeLevel || level || stageSource);
      var map = loadLevelOverrideMap();
      var editRound = Math.max(1, Math.round(Number(sourceLevel && sourceLevel.editingRoundNumber) || 1));
      var stageToStore;
      if (editRound > 1) {
        stageToStore = normalizeLevel(clone(stageSource));
        stageToStore.roundLayouts = clone(stageToStore.roundLayouts || {});
        stageToStore.roundLayouts[String(editRound)] = buildRoundLayoutSnapshot(sourceLevel);
        level = normalizeLevel(clone(stageToStore));
        runtimeLevel = normalizeLevel(clone(sourceLevel));
        runtimeLevel.roundLayouts = clone(stageToStore.roundLayouts || {});
        runtimeLevel.editingRoundNumber = editRound;
        if (Object.prototype.hasOwnProperty.call(sourceLevel, 'roundNumber')) runtimeLevel.roundNumber = sourceLevel.roundNumber;
        if (Object.prototype.hasOwnProperty.call(sourceLevel, 'roundLengthMultiplier')) runtimeLevel.roundLengthMultiplier = sourceLevel.roundLengthMultiplier;
        if (Object.prototype.hasOwnProperty.call(sourceLevel, 'firstRoundFinishX')) runtimeLevel.firstRoundFinishX = sourceLevel.firstRoundFinishX;
        if (Object.prototype.hasOwnProperty.call(sourceLevel, 'roundBaseDistance')) runtimeLevel.roundBaseDistance = sourceLevel.roundBaseDistance;
        if (Object.prototype.hasOwnProperty.call(sourceLevel, 'roundBaseWidth')) runtimeLevel.roundBaseWidth = sourceLevel.roundBaseWidth;
        if (Object.prototype.hasOwnProperty.call(sourceLevel, 'roundBaseStartX')) runtimeLevel.roundBaseStartX = sourceLevel.roundBaseStartX;
        if (Object.prototype.hasOwnProperty.call(sourceLevel, 'roundBaseTailMargin')) runtimeLevel.roundBaseTailMargin = sourceLevel.roundBaseTailMargin;
      } else {
        stageToStore = normalizeLevel(clone(sourceLevel));
        var preservedLayouts = clone((sourceLevel && sourceLevel.roundLayouts) || stageSource.roundLayouts || {});
        if (preservedLayouts && Object.keys(preservedLayouts).length) stageToStore.roundLayouts = preservedLayouts;
        level = normalizeLevel(clone(stageToStore));
        runtimeLevel = clone(level);
      }
      STAGES[stageIndex] = clone(stageToStore);
      if (levelPack && Array.isArray(levelPack.stages)) levelPack.stages[stageIndex] = clone(stageToStore);
      map[String(stageIndex)] = clone(stageToStore);
      saveLevelOverrideMap(map);
      try { wx.setStorageSync(LEVEL_KEY, { stageIndex: stageIndex, level: level }); } catch(e) {}
    }
    function clearPortalState() {
      portalState.active = false;
      portalState.targetStage = -1;
      portalState.spawnTimer = 0;
      portalState.pulse = 0;
      portalState.triggered = false;
      portalState.entryActive = false;
      portalState.entryTimer = 0;
      portalState.entryDuration = PORTAL_ENTRY_SECONDS;
      portalState.playerAlpha = 1;
      portalState.screenBandY = NaN;
      portalState.baseY = VIEW_H * 0.5;
      portalState.floatOffset = 0;
    }
    function loadStage(index) {
      stageIndex = clampStageIndex(index);
      level = normalizeLevel(loadLevel(stageIndex)); runtimeLevel = clone(level);
      ensureFoodAssetsForLevel(runtimeLevel);
      rebuildRuntimeSpatialIndex();
      if (scenePackageReady) ensureStageBackgroundAsset(runtimeLevel);
      progress.currentStage = stageIndex;
      markCityVisited(stageIndex);   // [v314] 进过这一关 → 图鉴该城市相册点亮
      if (Number(progress.pendingPortalStage) >= 0 && stageIndex >= Number(progress.pendingPortalStage)) progress.pendingPortalStage = -1;
      saveProgress();
      clearPortalState();
      if (scenePackageReady) playBgmForLevel(runtimeLevel, stageIndex);
      else whenScenePackageReady(function() { playBgmForLevel(runtimeLevel, stageIndex); });
    }
    function advanceStage() {
      var wasTut = !!(STAGES[stageIndex] && STAGES[stageIndex].isTutorial);
      var next = stageIndex + 1;
      // 普通跳转、教学流程与编辑器跳关均不得增加轮次；轮次只在正式完成末关后结算。
      if (next >= STAGES.length) next = MAIN_STAGE_START;
      if (wasTut && next >= MAIN_STAGE_START) progress.tutorialSeen = true;
      loadStage(next);
    }
    function skipTutorialSequence() {
      // 复习流程中跳过：不覆盖正式关进度，直接回首页选关。
      if (tutorialRecapActive) {
        var recapStage = endTutorialRecap(Number(progress.currentStage) || MAIN_STAGE_START);
        loadStage(recapStage);
        menuIntroOpen = false;
        setScene('menu');
        openStageSelect();
        return;
      }
      progress.tutorialSeen = true;
      progress.firstThreeCleared = firstSequenceClearedCount(progress);
      progress.unlockedStage = Math.max(Number(progress.unlockedStage) || 0, MIN_UNLOCKED_STAGE);
      progress.currentStage = MAIN_STAGE_START;
      saveProgress();
      loadStage(MAIN_STAGE_START);
      menuIntroOpen = false;
      setScene('menu');
      openStageSelect();
    }
    function startTutorialSequenceFromComic() {
      if (!scenePackageReady) {
        whenScenePackageReady(function() { startTutorialSequenceFromComic(); });
        return;
      }
      tutorialComicState.active = false;
      tutorialComicState.pageTimer = 0;
      tutorialComicState.entryTouchStartMs = -1;
      var targetStage = clampStageIndex(Number(tutorialComicState.targetStage) || 0);
      loadStage(targetStage);
      startRun(true);
    }
    function openTutorialComic(startStage) {
      tutorialComicState.active = true;
      tutorialComicState.page = 0;
      tutorialComicState.totalPages = 4;
      tutorialComicState.pageTimer = 0;
      tutorialComicState.autoAdvanceSeconds = 5;
      tutorialComicState.targetStage = clampStageIndex(startStage === undefined ? 0 : startStage);
      // 记录打开漫画的那次触摸。菜单“教学”按钮的 touchend 不得继续传递为漫画翻页。
      tutorialComicState.entryTouchStartMs = Number(lastTouchStartMs) || -1;
      pointerHeld = false;
      setScene('tutorial_comic');
    }
    function advanceTutorialComicPage(forceStart) {
      if (!tutorialComicState.active) return false;
      if (forceStart || tutorialComicState.page >= tutorialComicState.totalPages - 1) {
        triggerHaptic('medium');
        playUiClickSound();
        startTutorialSequenceFromComic();
        return true;
      }
      tutorialComicState.page += 1;
      tutorialComicState.pageTimer = 0;
      triggerHaptic('light');
      playUiClickSound();
      return true;
    }
    function createUnlockGateConfetti() {
      var colors = ['#ff5f8f', '#ffd85f', '#6ef0a7', '#73e2ff', '#a983ff', '#ffffff'];
      var pieces = [];
      for (var i = 0; i < 96; i++) {
        var side = i % 3;
        var x = side === 0 ? 34 + Math.random() * 48 : (side === 1 ? VIEW_W - 82 + Math.random() * 48 : VIEW_W * 0.5 + (Math.random() - 0.5) * 150);
        var y = side === 2 ? 118 + Math.random() * 38 : 188 + Math.random() * 120;
        var towardCenter = side === 0 ? 1 : (side === 1 ? -1 : (Math.random() < 0.5 ? -1 : 1));
        pieces.push({
          x: x, y: y,
          vx: towardCenter * (70 + Math.random() * 210) + (Math.random() - 0.5) * 45,
          vy: -(150 + Math.random() * 260),
          gravity: 330 + Math.random() * 170,
          age: -(Math.random() * 0.34),
          life: 2.15 + Math.random() * 1.35,
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 11,
          w: 5 + Math.random() * 7,
          h: 3 + Math.random() * 5,
          color: colors[Math.floor(Math.random() * colors.length)]
        });
      }
      return pieces;
    }
    function updateUnlockGateCelebration(dt) {
      unlockGateState.celebrationTimer = Math.max(0, Number(unlockGateState.celebrationTimer) || 0) + dt;
      var list = Array.isArray(unlockGateState.confetti) ? unlockGateState.confetti : [];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        p.age += dt;
        if (p.age < 0) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.vx *= Math.pow(0.985, dt * 60);
        p.rot += p.vr * dt;
      }
      unlockGateState.confetti = list.filter(function(p) {
        return p.age < p.life && p.y < VIEW_H + 48 && p.x > -64 && p.x < VIEW_W + 64;
      });
    }
    function showUnlockGate(targetStage, forcedTutorial) {
      var info = stageDisplayInfo(targetStage);
      var score = currentRoundUnlockScore();
      unlockGateState.active = true;
      unlockGateState.targetStage = info.stageIndex;
      unlockGateState.currentScore = score;
      unlockGateState.roundNumber = currentRoundNumber();
      unlockGateState.threshold = info.threshold;
      unlockGateState.remaining = Math.max(0, info.threshold - score);
      unlockGateState.unlocked = info.threshold <= 0 || score >= info.threshold;
      unlockGateState.forcedTutorial = !!forcedTutorial;
      unlockGateState.formalNumber = info.formalNumber;
      unlockGateState.title = info.title;
      unlockGateState.titleEn = info.titleEn;
      var followingStage = info.stageIndex + 1;
      if (followingStage < STAGES.length) {
        var followingInfo = stageDisplayInfo(followingStage);
        unlockGateState.nextFormalNumber = followingInfo.formalNumber;
        unlockGateState.nextTitle = followingInfo.title;
        unlockGateState.nextTitleEn = followingInfo.titleEn;
        unlockGateState.nextThreshold = followingInfo.threshold;
      } else {
        unlockGateState.nextFormalNumber = 0;
        unlockGateState.nextTitle = '';
        unlockGateState.nextTitleEn = '';
        unlockGateState.nextThreshold = 0;
      }
      unlockGateState.celebrating = unlockGateState.unlocked &&
        info.stageIndex > Math.max(MIN_UNLOCKED_STAGE, Number(progress.lastCelebratedUnlockStage) || MIN_UNLOCKED_STAGE);
      unlockGateState.celebrationTimer = 0;
      unlockGateState.confetti = unlockGateState.celebrating ? createUnlockGateConfetti() : [];
      resetUnlockGateWheel(stageIndex);
      if (info.formalNumber === 4) progress.gateTutorialSeen = true;
      saveProgress();
      pointerHeld = false;
      if (player && (player.attachIndex !== null || tongueFx.mode !== 'none')) detachTongue();
      stopSpinLoop();
      setScene('unlock_gate');
      if (unlockGateState.celebrating) {
        playLevelUnlockSound();
        triggerHaptic('medium');
        setTimeout(function() { triggerHaptic('light', true); }, 150);
        setTimeout(function() { triggerHaptic('light', true); }, 300);
      }
    }
    function getUnlockedStageWheelOptions() {
      var highest = Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE);
      highest = clampStageIndex(highest);
      var options = [];
      for (var i = MAIN_STAGE_START; i <= highest && i < STAGES.length; i++) {
        var info = stageDisplayInfo(i);
        options.push({
          stageIndex: info.stageIndex,
          formalNumber: info.formalNumber,
          title: info.title,
          titleEn: info.titleEn
        });
      }
      return options;
    }
    function wrapUnlockGateWheelIndex(value, length) {
      length = Math.max(0, Math.floor(Number(length) || 0));
      if (!length) return 0;
      value = Math.round(Number(value) || 0);
      return ((value % length) + length) % length;
    }
    function syncUnlockGateWheelSelection() {
      var options = Array.isArray(unlockGateState.wheelOptions) ? unlockGateState.wheelOptions : [];
      if (!options.length) {
        unlockGateState.wheelPosition = 0;
        unlockGateState.wheelTarget = 0;
        unlockGateState.wheelSelectedStage = MAIN_STAGE_START;
        return;
      }
      var index;
      if (unlockGateState.wheelAutoSpin) {
        index = wrapUnlockGateWheelIndex(unlockGateState.wheelPosition, options.length);
      } else {
        index = clamp(Math.round(Number(unlockGateState.wheelTarget) || 0), 0, options.length - 1);
        unlockGateState.wheelTarget = index;
      }
      unlockGateState.wheelSelectedStage = clampStageIndex(options[index].stageIndex);
    }
    function stopUnlockGateWheelAutoSelection() {
      var options = Array.isArray(unlockGateState.wheelOptions) ? unlockGateState.wheelOptions : [];
      if (!options.length) return false;
      var position = Number(unlockGateState.wheelPosition) || 0;
      position = ((position % options.length) + options.length) % options.length;
      unlockGateState.wheelAutoSpin = false;
      unlockGateState.wheelManualSelection = true;
      unlockGateState.wheelPosition = position;
      unlockGateState.wheelTarget = position;
      syncUnlockGateWheelSelection();
      return true;
    }
    // [v155] 确认跳关时把「当前视觉选中的卡」锁成最终目标；后续补刀动画/异步点击不得再改它。
    function lockUnlockGateWheelSelection() {
      var options = Array.isArray(unlockGateState.wheelOptions) ? unlockGateState.wheelOptions : [];
      if (!options.length) return -1;
      stopUnlockGateWheelAutoSelection();
      var index = clamp(Math.round(Number(unlockGateState.wheelTarget) || 0), 0, options.length - 1);
      unlockGateState.wheelPosition = index;
      unlockGateState.wheelTarget = index;
      unlockGateState.wheelDragging = false;
      unlockGateState.wheelVelocity = 0;
      unlockGateState.wheelSelectedStage = clampStageIndex(options[index].stageIndex);
      return index;
    }
    function resetUnlockGateWheel(preferredStage) {
      var options = getUnlockedStageWheelOptions();
      var preferred = clampStageIndex(preferredStage);
      var selected = -1;
      for (var i = 0; i < options.length; i++) {
        if (clampStageIndex(options[i].stageIndex) === preferred) { selected = i; break; }
      }
      if (selected < 0) selected = Math.max(0, options.length - 1);
      if (options.length > 1) selected = Math.floor(Math.random() * options.length);
      unlockGateState.wheelOptions = options;
      unlockGateState.wheelPosition = options.length > 1 ? selected + Math.random() * 0.85 : selected;
      unlockGateState.wheelTarget = unlockGateState.wheelPosition;
      unlockGateState.wheelSelectedStage = options.length ? clampStageIndex(options[wrapUnlockGateWheelIndex(unlockGateState.wheelPosition, options.length)].stageIndex) : MAIN_STAGE_START;
      unlockGateState.wheelDragging = false;
      unlockGateState.wheelMoved = false;
      unlockGateState.wheelVelocity = 0;
      unlockGateState.wheelTapOffset = 0;
      unlockGateState.wheelAutoSpin = options.length > 1;
      unlockGateState.wheelManualSelection = false;
      unlockGateState.wheelAutoDirection = Math.random() < 0.5 ? -1 : 1;
      unlockGateState.wheelAutoSpeed = 1.35 + Math.random() * 1.35;
      unlockGateState.wheelAutoTimer = 0.9 + Math.random() * 1.8;
    }
    function beginUnlockGateWheel(py) {
      if (unlockGateState.unlocked || !Array.isArray(unlockGateState.wheelOptions) || !unlockGateState.wheelOptions.length) return false;
      stopUnlockGateWheelAutoSelection();
      unlockGateState.wheelDragging = true;
      unlockGateState.wheelMoved = false;
      unlockGateState.wheelStartY = Number(py) || 0;
      unlockGateState.wheelLastY = Number(py) || 0;
      unlockGateState.wheelLastAt = nowMs();
      unlockGateState.wheelVelocity = 0;
      unlockGateState.wheelTapOffset = ((Number(py) || 0) - Number((uiHotspots.unlockGateWheel && uiHotspots.unlockGateWheel.y) || 558)) / 55;
      return true;
    }
    function updateUnlockGateWheelDrag(py) {
      if (!unlockGateState.wheelDragging) return;
      var now = nowMs();
      var y = Number(py) || 0;
      var dy = y - (Number(unlockGateState.wheelLastY) || y);
      var dt = Math.max(0.008, (now - (Number(unlockGateState.wheelLastAt) || now)) / 1000);
      var options = unlockGateState.wheelOptions || [];
      var units = -dy / 55;
      unlockGateState.wheelPosition = clamp((Number(unlockGateState.wheelPosition) || 0) + units, 0, Math.max(0, options.length - 1));
      unlockGateState.wheelTarget = unlockGateState.wheelPosition;
      unlockGateState.wheelVelocity = clamp(units / dt, -12, 12);
      unlockGateState.wheelLastY = y;
      unlockGateState.wheelLastAt = now;
      if (Math.abs(y - (Number(unlockGateState.wheelStartY) || y)) > 6) unlockGateState.wheelMoved = true;
      var nearest = clamp(Math.round(unlockGateState.wheelPosition), 0, Math.max(0, options.length - 1));
      if (options[nearest]) unlockGateState.wheelSelectedStage = clampStageIndex(options[nearest].stageIndex);
    }
    function endUnlockGateWheel() {
      if (!unlockGateState.wheelDragging) return false;
      var options = unlockGateState.wheelOptions || [];
      var projected = Number(unlockGateState.wheelPosition) || 0;
      if (unlockGateState.wheelMoved) {
        projected += (Number(unlockGateState.wheelVelocity) || 0) * 0.12;
        unlockGateState.wheelTarget = clamp(Math.round(projected), 0, Math.max(0, options.length - 1));
      } else {
        // [v155] 轮盘是循环的：点选可见卡片时 position + tapOffset 可能落到 0..len-1 之外。
        // 旧版直接 clamp，广州关（末尾项）点上海会被夹回广州，确认后重开广州；这里必须按长度回绕。
        projected += Number(unlockGateState.wheelTapOffset) || 0;
        unlockGateState.wheelTarget = wrapUnlockGateWheelIndex(projected, options.length);
      }
      unlockGateState.wheelDragging = false;
      unlockGateState.wheelVelocity = 0;
      syncUnlockGateWheelSelection();
      triggerHaptic('light');
      return true;
    }
    function adjustUnlockGateWheel(delta) {
      var options = unlockGateState.wheelOptions || [];
      if (unlockGateState.unlocked || !options.length || !delta) return false;
      stopUnlockGateWheelAutoSelection();
      var base = Math.round(Number(unlockGateState.wheelTarget) || Number(unlockGateState.wheelPosition) || 0);
      unlockGateState.wheelTarget = clamp(base + (delta > 0 ? 1 : -1), 0, options.length - 1);
      syncUnlockGateWheelSelection();
      triggerHaptic('light');
      return true;
    }
    function updateUnlockGateWheel(dt) {
      if (unlockGateState.wheelDragging) return;
      var options = Array.isArray(unlockGateState.wheelOptions) ? unlockGateState.wheelOptions : [];
      var step = Math.max(0, Number(dt) || 0);
      if (unlockGateState.wheelAutoSpin && options.length > 1) {
        unlockGateState.wheelAutoTimer = (Number(unlockGateState.wheelAutoTimer) || 0) - step;
        if (unlockGateState.wheelAutoTimer <= 0) {
          if (Math.random() < 0.38) unlockGateState.wheelAutoDirection = -(Number(unlockGateState.wheelAutoDirection) || 1);
          unlockGateState.wheelAutoSpeed = 1.25 + Math.random() * 1.55;
          unlockGateState.wheelAutoTimer = 0.8 + Math.random() * 2.0;
        }
        var direction = Number(unlockGateState.wheelAutoDirection) || 1;
        var speed = Math.max(0.6, Number(unlockGateState.wheelAutoSpeed) || 1.8);
        var autoPosition = (Number(unlockGateState.wheelPosition) || 0) + direction * speed * step;
        autoPosition = ((autoPosition % options.length) + options.length) % options.length;
        unlockGateState.wheelPosition = autoPosition;
        unlockGateState.wheelTarget = autoPosition;
        syncUnlockGateWheelSelection();
        return;
      }
      var target = Number(unlockGateState.wheelTarget) || 0;
      var position = Number(unlockGateState.wheelPosition) || 0;
      var amount = 1 - Math.exp(-step * 16);
      position += (target - position) * amount;
      if (Math.abs(target - position) < 0.001) position = target;
      unlockGateState.wheelPosition = position;
    }
    function returnToFirstStageFromGate() {
      unlockGateState.active = false;
      unlockGateState.confetti = [];
      loadStage(MAIN_STAGE_START);
      startRun(false);
    }
    function continueToSelectedStageFromGate(explicitTarget) {
      var options = Array.isArray(unlockGateState.wheelOptions) ? unlockGateState.wheelOptions : [];
      var chosen = explicitTarget !== undefined && explicitTarget !== null
        ? explicitTarget
        : unlockGateState.wheelSelectedStage;
      var target = clampStageIndex(chosen);
      var highest = Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE);
      var permitted = false;
      for (var i = 0; i < options.length; i++) {
        if (clampStageIndex(options[i].stageIndex) === target) { permitted = true; break; }
      }
      // [v155] 老兜底会把非法选择改回「当前关」（广州），现场表现为选了上海却重开广州。
      // 现在只在已解锁区间内回退到首个可选关，绝不再默默回到当前关。
      if (!permitted && target >= MAIN_STAGE_START && target <= highest) permitted = true;
      if (!permitted) target = lowestSelectableStageIndex();
      unlockGateState.active = false;
      unlockGateState.confetti = [];
      // 选择旧关积累本轮分数时，清掉可能残留的传送门目标，避免刚进上海又被拉回广州。
      if (Number(progress.pendingPortalStage) >= 0 && clampStageIndex(progress.pendingPortalStage) !== target) {
        progress.pendingPortalStage = -1;
      }
      loadStage(target);
      startRun(false);
    }
    function continueToUnlockedStageFromGate() {
      var target = clampStageIndex(unlockGateState.targetStage);
      // [v245] 门槛达标即放行；不再用可能滞后的 unlockedStage 二次拦截。
      //   need<=0（未配门槛的后续关）视为开放，避免旧存档把玩家挡在墨西哥城外。
      var needAtTarget = unlockScoreForStage(target);
      var permitted = unlockGateState.unlocked === true &&
        (needAtTarget <= 0 || currentRoundUnlockScore() >= needAtTarget);
      if (!permitted) { continueToSelectedStageFromGate(); return; }
      progress.lastCelebratedUnlockStage = Math.max(
        Number(progress.lastCelebratedUnlockStage) || MIN_UNLOCKED_STAGE,
        target
      );
      saveProgress();
      unlockGateState.active = false;
      unlockGateState.confetti = [];
      loadStage(target);
      startRun(false);
    }
    function getNextStageUnlockView() {
      var next = stageIndex + 1;
      if (next >= STAGES.length) {
        // [v256] 轮次回环指向首关，名字从关卡包实体读取，不再写死「森林」。
        var wrapInfo = stageDisplayInfo(MAIN_STAGE_START);
        return { wrap: true, locked: false, formalNumber: wrapInfo.formalNumber, title: wrapInfo.title, titleEn: wrapInfo.titleEn, threshold: 0, remaining: 0 };
      }
      var info = stageDisplayInfo(next);
      var score = currentRoundUnlockScore();
      return {
        wrap: false, stageIndex: next, formalNumber: info.formalNumber, title: info.title, titleEn: info.titleEn,
        threshold: info.threshold, remaining: Math.max(0, info.threshold - score),
        locked: next > Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE) || (info.formalNumber === 4 && !progress.gateTutorialSeen)
      };
    }

    function attemptAdvanceAfterTally() {
      var next = stageIndex + 1;
      if (next >= STAGES.length) {
        // 唯一允许增加轮次的入口：正式完成最后一关后播放穿越过场。
        launchRoundCompletionPortalTransition();
        return;
      }
      var firstGateTutorial = formalStageNumber(next) === 4 && !progress.gateTutorialSeen;
      var highestUnlocked = Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE);
      if (firstGateTutorial || next > highestUnlocked) {
        showUnlockGate(next, firstGateTutorial);
        return;
      }
      if (formalStageNumber(next) > ALWAYS_UNLOCKED_FORMAL_COUNT &&
          next > Math.max(MIN_UNLOCKED_STAGE, Number(progress.lastCelebratedUnlockStage) || MIN_UNLOCKED_STAGE)) {
        showUnlockGate(next, false);
        return;
      }
      loadStage(next);
      startRun(false);
    }

    function portalFrameForScreenX(screenX) {
      if (screenX > VIEW_W) return PORTAL_FRAME_COUNT - 1;
      var centerX = VIEW_W * 0.5;
      var normalized = clamp((screenX - centerX) / Math.max(1, VIEW_W - centerX), 0, 1);
      return clamp(Math.round(normalized * Math.max(1, PORTAL_FRAME_COUNT - 2)), 0, PORTAL_FRAME_COUNT - 2);
    }

    function randomPortalScreenBandY() {
      var minY = VIEW_H / 3 + PORTAL_HALF_HEIGHT + 16;
      var maxY = VIEW_H * 2 / 3 - PORTAL_HALF_HEIGHT - 16;
      if (maxY <= minY) return VIEW_H * 0.5;
      return minY + Math.random() * (maxY - minY);
    }
    function placePortalAheadOfCurrentView(keepRandomHeight) {
      if (!keepRandomHeight || !isFinite(portalState.screenBandY)) portalState.screenBandY = randomPortalScreenBandY();
      var halfW = Math.max(1, Number(portalState.halfWidth) || PORTAL_HALF_WIDTH);
      var halfH = Math.max(1, Number(portalState.halfHeight) || PORTAL_HALF_HEIGHT);
      var desiredX = cameraX + VIEW_W + PORTAL_SPAWN_AHEAD;
      var maxX = Math.max(cameraX + VIEW_W * 0.72, runtimeLevel.finish.x - halfW - 28);
      portalState.x = Math.min(desiredX, maxX);
      var desiredY = cameraY + portalState.screenBandY;
      portalState.baseY = clamp(desiredY, halfH + 28, Math.max(halfH + 28, runtimeLevel.height - halfH - 38));
      portalState.floatOffset = 0;
      portalState.y = portalState.baseY;
    }
    function maybeSpawnPortal(force) {
      if (!portalState || scene !== 'playing' || !runtimeLevel || runtimeLevel.isTutorial) return false;
      if (firstSequenceLocked(progress)) return false;
      var target = Number(progress.pendingPortalStage);
      if (!isFinite(target) || target < 0) return false;
      target = clampStageIndex(target);
      if (target <= stageIndex || target > Math.max(MIN_UNLOCKED_STAGE, Number(progress.unlockedStage) || MIN_UNLOCKED_STAGE)) return false;
      if (formalStageNumber(target) === 4 && !progress.gateTutorialSeen) return false;
      if (!force && portalState.active && portalState.targetStage === target) return true;
      portalState.active = true;
      portalState.targetStage = target;
      portalState.radius = PORTAL_RADIUS;
      portalState.halfWidth = PORTAL_HALF_WIDTH;
      portalState.halfHeight = PORTAL_HALF_HEIGHT;
      portalState.spawnDuration = PORTAL_SPAWN_SECONDS;
      portalState.spawnTimer = 0;
      portalState.pulse = 0;
      portalState.triggered = false;
      portalState.entryActive = false;
      portalState.entryTimer = 0;
      portalState.entryDuration = PORTAL_ENTRY_SECONDS;
      portalState.playerAlpha = 1;
      portalState.screenBandY = randomPortalScreenBandY();
      portalState.floatPhase = Math.random() * Math.PI * 2;
      portalState.floatAmplitude = 4 + Math.random() * 2;
      portalState.floatSpeed = 1.05 + Math.random() * 0.24;
      portalState.floatOffset = 0;
      placePortalAheadOfCurrentView(true);
      triggerHaptic('medium');
      playTone('triangle', 420, 980, 0.32, 0.055);
      return true;
    }

    function launchPortalTransition() {
      if (!portalState.entryActive) return;
      portalState.entryActive = false;
      portalState.playerAlpha = 0;
      stopBgm(true);

      var target = clampStageIndex(portalState.targetStage);
      var targetInfo = stageDisplayInfo(target);
      portalTransitionState.timer = 0;
      portalTransitionState.targetStage = target;
      portalTransitionState.formalNumber = targetInfo.formalNumber;
      portalTransitionState.title = targetInfo.title;
      portalTransitionState.titleEn = targetInfo.titleEn;
      portalTransitionState.travelDuration = PORTAL_TRAVEL_SECONDS;
      portalTransitionState.whiteDuration = PORTAL_WHITE_SECONDS;
      portalTransitionState.whiteStarted = false;
      portalTransitionState.completing = false;
      portalTransitionState.renderMode = portalEffectConfig.mode || 'auto';
      portalTransitionState.lastMode = 'none';
      portalTransitionState.lastError = '';
      portalTransitionState.roundAdvance = false;
      portalTransitionState.nextRound = currentRoundNumber();
      // [v317] 普通穿越不带换轮说明，清掉上一轮留下的参数（state 是复用的，不清会串到下一场）
      portalTransitionState.completedRound = 0;
      portalTransitionState.nextRoundLengthMultiplier = 0;
      portalTransitionState.nextRoundPhysicsMultiplier = 0;
      portalTransitionState.nextRoundCrowMultiplier = 0;
      portalTransitionState.nextRoundMirrorPattern = '';

      setScene('portal_transition');
      startPortalTransitSound();
    }

    function launchRoundCompletionPortalTransition() {
      if (!isFinalFormalStage(stageIndex) || scene === 'portal_transition') return false;
      stopBgm(true);

      var target = MAIN_STAGE_START;
      var targetInfo = stageDisplayInfo(target);
      var nextRound = Math.max(currentRoundNumber() + 1, Math.round(Number(progress.pendingRoundTarget) || 0));
      portalTransitionState.timer = 0;
      portalTransitionState.targetStage = target;
      portalTransitionState.formalNumber = targetInfo.formalNumber;
      portalTransitionState.title = targetInfo.title;
      portalTransitionState.titleEn = targetInfo.titleEn;
      portalTransitionState.travelDuration = PORTAL_TRAVEL_SECONDS;
      portalTransitionState.whiteDuration = PORTAL_WHITE_SECONDS;
      portalTransitionState.whiteStarted = false;
      portalTransitionState.completing = false;
      portalTransitionState.renderMode = portalEffectConfig.mode || 'auto';
      portalTransitionState.lastMode = 'none';
      portalTransitionState.lastError = '';
      portalTransitionState.roundAdvance = true;
      portalTransitionState.nextRound = nextRound;
      // [v317] 白幕文案参数由 core 下发（唯一公式源），render 只负责排版，不再自己复算倍率。
      portalTransitionState.completedRound = currentRoundNumber();
      portalTransitionState.nextRoundLengthMultiplier = roundLengthMultiplierFor(nextRound);
      portalTransitionState.nextRoundPhysicsMultiplier = roundPhysicsSpeedMultiplierFor(nextRound);
      portalTransitionState.nextRoundCrowMultiplier = crowFlightSpeedMultiplierFor(nextRound);
      // [v318] 地图编排（正·反·正）也由 core 统一下发，render 只排版
      portalTransitionState.nextRoundMirrorPattern = roundMirrorPatternLabelFor(nextRound);
      // 换轮白幕停留更久，让玩家读完说明
      portalTransitionState.whiteDuration = Math.max(PORTAL_WHITE_SECONDS, ROUND_ADVANCE_WHITE_SECONDS);
      progress.pendingRoundTarget = nextRound;
      saveProgress();

      pointerHeld = false;
      stopSpinLoop();
      setScene('portal_transition');
      startPortalTransitSound();
      return true;
    }
    function launchStagePortalTransition(targetStage) {
      if (scene === 'portal_transition') return false;
      stopBgm(true);
      targetStage = clampStageIndex(targetStage);
      var targetInfo = stageDisplayInfo(targetStage);
      portalTransitionState.timer = 0;
      portalTransitionState.targetStage = targetStage;
      portalTransitionState.formalNumber = targetInfo.formalNumber;
      portalTransitionState.title = targetInfo.title;
      portalTransitionState.titleEn = targetInfo.titleEn;
      portalTransitionState.travelDuration = PORTAL_TRAVEL_SECONDS;
      portalTransitionState.whiteDuration = PORTAL_WHITE_SECONDS;
      portalTransitionState.whiteStarted = false;
      portalTransitionState.completing = false;
      portalTransitionState.renderMode = portalEffectConfig.mode || 'auto';
      portalTransitionState.lastMode = 'none';
      portalTransitionState.lastError = '';
      portalTransitionState.roundAdvance = false;
      portalTransitionState.nextRound = currentRoundNumber();
      // [v317] 普通穿越不带换轮说明，清掉上一轮留下的参数（state 是复用的，不清会串到下一场）
      portalTransitionState.completedRound = 0;
      portalTransitionState.nextRoundLengthMultiplier = 0;
      portalTransitionState.nextRoundPhysicsMultiplier = 0;
      portalTransitionState.nextRoundCrowMultiplier = 0;
      portalTransitionState.nextRoundMirrorPattern = '';
      pointerHeld = false;
      stopSpinLoop();
      setScene('portal_transition');
      startPortalTransitSound();
      return true;
    }

    function updatePortal(dt) {
      if (!portalState.active) return;
      portalState.pulse += dt;

      if (portalState.entryActive) {
        portalState.entryTimer = Math.min(PORTAL_ENTRY_SECONDS + 0.2, portalState.entryTimer + dt);
        var entryT = clamp(portalState.entryTimer / Math.max(0.001, portalState.entryDuration || PORTAL_ENTRY_SECONDS), 0, 1);
        var entryFloatFade = clamp(1 - entryT * 1.18, 0, 1);
        var baseEntryY = isFinite(Number(portalState.baseY)) ? Number(portalState.baseY) : Number(portalState.y) || VIEW_H * 0.5;
        portalState.floatOffset = Math.sin(portalState.pulse * (Number(portalState.floatSpeed) || 1.15) + (Number(portalState.floatPhase) || 0)) *
          Math.max(0, Number(portalState.floatAmplitude) || 5) * entryFloatFade;
        portalState.y = baseEntryY + portalState.floatOffset;

        if (player) {
          player.vx = 0; player.vy = 0; player.spin *= 0.78;
          player.x = lerp(player.x, portalState.x, 0.12 + entryT * 0.08);
          player.y = lerp(player.y, portalState.y, 0.12 + entryT * 0.08);
          player.animTime += dt * 0.22;
        }
        if (entryT < 0.56) {
          var blinkPhase = Math.floor(entryT / 0.14);
          portalState.playerAlpha = blinkPhase % 2 === 0 ? 1 : 0.10;
        } else {
          portalState.playerAlpha = clamp(1 - (entryT - 0.56) / 0.24, 0, 1);
        }
        if (entryT >= 1) launchPortalTransition();
        return;
      }

      var baseY = isFinite(Number(portalState.baseY)) ? Number(portalState.baseY) : Number(portalState.y) || VIEW_H * 0.5;
      portalState.floatOffset = Math.sin(portalState.pulse * (Number(portalState.floatSpeed) || 1.15) + (Number(portalState.floatPhase) || 0)) *
        Math.max(0, Number(portalState.floatAmplitude) || 5);
      portalState.y = baseY + portalState.floatOffset;

      if (portalState.triggered) return;
      portalState.spawnTimer = Math.min(PORTAL_SPAWN_SECONDS + 8, portalState.spawnTimer + dt);
      portalState.playerAlpha = 1;
    }
    function completePortalTransition() {
      if (portalTransitionState.completing) return;
      portalTransitionState.completing = true;
      var target = clampStageIndex(portalTransitionState.targetStage);
      var advancedRound = portalTransitionState.roundAdvance === true;
      var nextRound = Math.max(1, Math.round(Number(portalTransitionState.nextRound) || currentRoundNumber()));
      stopPortalTransitSound();
      progress.pendingPortalStage = -1;
      if (advancedRound) {
        progress.round = Math.max(currentRoundNumber() + 1, nextRound, Math.round(Number(progress.pendingRoundTarget) || 0));
        progress.pendingRoundTarget = 0;
        // [v256] 永久累计总分继续保留；第1轮按「位置等差门槛」逐级解锁
        //   （第4关5000起、第11关47000/第12关57000、新增关自动外推）；第2轮起全开。
        resetRoundUnlockProgress(progress, progress.round, progress.totalScore);
        progress.unlockSystemVersion = UNLOCK_SYSTEM_VERSION;
      }
      saveProgress();
      loadStage(target);
      startRun(false);
      portalTransitionState.roundAdvance = false;
      portalTransitionState.completing = false;
      // 白幕已经把「长度/难度」讲清楚了，这里只留一句确认，不再重复倍率。
      if (advancedRound) showToastMessage('第' + currentRoundNumber() + '轮开始');
    }
    function beginPortalTravel() {
      if (!portalState.active || portalState.triggered) return;
      portalState.triggered = true;
      portalState.entryActive = true;
      portalState.entryTimer = 0;
      portalState.entryDuration = PORTAL_ENTRY_SECONDS;
      portalState.playerAlpha = 1;
      pointerHeld = false;
      if (player && (player.attachIndex !== null || tongueFx.mode !== 'none')) detachTongue();
      if (player) { player.vx = 0; player.vy = 0; }
      stopSpinLoop();
      triggerHaptic('heavy');
      playPortalEntrySound();
    }

    function isTutorialStage() { return !!(runtimeLevel && runtimeLevel.isTutorial); }
    function currentTutorialKind() { return (runtimeLevel && runtimeLevel.tutorialKind) || ''; }
    function tutorialTasksForLevel(lv) {
      lv = lv || runtimeLevel || {};
      var ids = Array.isArray(lv.tutorialTasks) ? lv.tutorialTasks : [];
      var stageName = String(lv.name || '');
      return TUTORIAL_TASK_DEFINITIONS.filter(function(task) {
        return ids.length ? ids.indexOf(task.id) >= 0 : task.stage === stageName;
      }).map(function(task) { return clone(task); });
    }
    function createTutorialFlowState() {
      return {
        tasks: [], taskIndex: 0, phase: 'none', phaseTimer: 0, currentTask: null, totalTasks: 0,
        completedIds: [], holdTimer: 0, attachedHoldTimer: 0, shrinkStartLength: 0, shrinkTimer: 0,
        observeTimer: 0, observeDuration: 1, observeReason: '', observeRequiresAirborne: false,
        tapGuideTimer: 0, tapGuideIndex: -1, touchedPropTypes: [], requiredPropTypes: [],
        propRouteStep: 0, propRouteLastX: 0, propRouteSpringId: '', propRouteHazardId: '', propRouteAnchorId: '',
        lifeLost: false, rescueStarted: false, lifeRescuePhase: '', rescuePulled: false, rescueAimed: false, finishNoticeTimer: 0,
        finishPromptTimer: 0, finishPromptDuration: 0, finishPromptTask: null
      };
    }
    function currentTutorialTask() { return tutorialFlow && tutorialFlow.currentTask ? tutorialFlow.currentTask : null; }
    function tutorialTaskIs(id) { var task = currentTutorialTask(); return !!(isTutorialStage() && task && task.id === id && tutorialFlow.phase === 'active'); }
    function tutorialTaskInProgress(id) { var task = currentTutorialTask(); return !!(isTutorialStage() && task && task.id === id && (tutorialFlow.phase === 'active' || tutorialFlow.phase === 'observe')); }
    function tutorialIncompleteTasks() {
      if (!isTutorialStage() || !tutorialFlow) return [];
      var completed = Array.isArray(tutorialFlow.completedIds) ? tutorialFlow.completedIds : [];
      return (Array.isArray(tutorialFlow.tasks) ? tutorialFlow.tasks : []).filter(function(task) {
        return task && completed.indexOf(task.id) < 0;
      });
    }
    function tutorialStageReadyForFinish() {
      if (!isTutorialStage()) return true;
      var tasks = tutorialFlow && Array.isArray(tutorialFlow.tasks) ? tutorialFlow.tasks : [];
      if (!tasks.length) return true;
      return tutorialFlow.phase === 'done' && tutorialIncompleteTasks().length === 0;
    }
    function currentTutorialFinishRequirement() {
      var current = currentTutorialTask();
      if (current) return current;
      var missing = tutorialIncompleteTasks();
      return missing.length ? missing[0] : null;
    }
    function showTutorialFinishBlockedPrompt() {
      if (!isTutorialStage() || !tutorialFlow) return false;
      var task = currentTutorialFinishRequirement();
      tutorialFlow.finishPromptTask = task ? clone(task) : null;
      tutorialFlow.finishPromptDuration = 3.4;
      tutorialFlow.finishPromptTimer = tutorialFlow.finishPromptDuration;
      tutorialFlow.finishNoticeTimer = 1.2;
      var label = task ? ((task.no ? task.no + '. ' : '') + String(task.shortTitle || task.title || '当前教学')) : '当前教学';
      showToastMessage('教学未完成：' + label, 2.4);
      triggerHaptic('medium');
      return true;
    }
    function resetTutorialPlayerPosition() {
      pointerHeld = false;
      if (player && player.attachIndex !== null) detachTongue();
      player = makePlayer();
      player.vx = 135; player.vy = 0;
      cameraX = 0; cameraY = 0; cameraFollowInitialized = false;
      tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
    }
    function beginTutorialTask(index) {
      if (!isTutorialStage()) return;
      tutorialFlow.taskIndex = Math.max(0, Math.min(tutorialFlow.tasks.length - 1, Number(index) || 0));
      tutorialFlow.currentTask = tutorialFlow.tasks[tutorialFlow.taskIndex] || null;
      tutorialFlow.phase = tutorialFlow.currentTask ? 'intro' : 'none';
      tutorialFlow.phaseTimer = 0; tutorialFlow.observeTimer = 0; tutorialFlow.observeReason = ''; tutorialFlow.observeRequiresAirborne = false;
      tutorialFlow.holdTimer = 0; tutorialFlow.attachedHoldTimer = 0; tutorialFlow.shrinkStartLength = 0; tutorialFlow.shrinkTimer = 0;
      tutorialFlow.tapGuideTimer = 0; tutorialFlow.tapGuideIndex = -1;
      tutorialFlow.finishPromptTimer = 0; tutorialFlow.finishPromptDuration = 0; tutorialFlow.finishPromptTask = null;
      tutorialFlow.touchedPropTypes = [];
      tutorialFlow.requiredPropTypes = [];
      tutorialFlow.propRouteStep = 0;
      tutorialFlow.propRouteSpringId = String(runtimeLevel.tutorialRouteSpringId || 'tutorial_spring');
      tutorialFlow.propRouteHazardId = String(runtimeLevel.tutorialRouteHazardId || 'tutorial_hazard');
      tutorialFlow.propRouteAnchorId = String(runtimeLevel.tutorialRouteAnchorId || 'a3');
      tutorialFlow.lifeLost = false; tutorialFlow.rescueStarted = false; tutorialFlow.lifeRescuePhase = ''; tutorialFlow.rescuePulled = false; tutorialFlow.rescueAimed = false;
      resetTutorialPlayerPosition();
      // 舌头失效教学：把玩家放到锚点正下方并预连接，保证舌头处于 ±25° 内、物理启动后由绳子托住，便于演示「长按3秒失效」
      if (tutorialFlow.currentTask && tutorialFlow.currentTask.id === 'tongue_fail' && player && runtimeLevel && Array.isArray(runtimeLevel.anchors) && runtimeLevel.anchors.length) {
        var tfAnchorIdx = tutorialRouteAnchorIndexById('a2');
        if (tfAnchorIdx < 0) tfAnchorIdx = 0;
        var tfAnchor = runtimeLevel.anchors[tfAnchorIdx];
        if (tfAnchor) {
          player.x = tfAnchor.x; player.y = tfAnchor.y + 150; player.vx = 0; player.vy = 0; player.attachIndex = null;
          attachTongue(tfAnchorIdx);
        }
      }
      tutorialFlow.propRouteLastX = player ? Number(player.x) || 0 : 0;
    }
    function resetTutorialFlowForStage() {
      tutorialFlow = createTutorialFlowState();
      if (!isTutorialStage()) return;
      tutorialFlow.tasks = tutorialTasksForLevel(runtimeLevel);
      tutorialFlow.totalTasks = TUTORIAL_TASK_DEFINITIONS.length;
      tutorialFlow.completedIds = TUTORIAL_TASK_DEFINITIONS.filter(function(task) { return task.no < (tutorialFlow.tasks[0] && tutorialFlow.tasks[0].no || 1); }).map(function(task) { return task.id; });
      beginTutorialTask(0);
    }
    function startTutorialGoldenSkillTraining() {
      var isLifeTask = tutorialTaskIs('life') && tutorialFlow.lifeLost;
      var isRescueOnlyTask = tutorialTaskIs('rescue_only');
      var isRescueManualTask = tutorialTaskIs('rescue_manual');
      if ((!isLifeTask && !isRescueOnlyTask && !isRescueManualTask) || tutorialFlow.rescueStarted) return;
      tutorialFlow.rescueStarted = true;
      tutorialFlow.lifeRescuePhase = (isLifeTask ? 'rescue' : 'practice');
      tutorialFlow.rescuePulled = false; tutorialFlow.rescueAimed = false;
      goldenSkillState.points = Math.max(1, Number(goldenSkillState.points) || 0);
      player.x = clamp(runtimeLevel.start.x + 140, 120, runtimeLevel.width - 120);
      player.y = runtimeLevel.height - player.r - 10;
      player.vx = 0; player.vy = 0;
      centerCameraOnPlayer(999, true);
      if (isRescueManualTask) showToastMessage('长按黄金番薯往下拉到底 · 左右拖动调角度 · 松手发射', 2.6);
      showGoldenSkillMenu('tutorial', 'ground', null, true);
    }
    function dismissTutorialIntro() {
      if (!isTutorialStage() || tutorialFlow.phase !== 'intro') return false;
      var introTask = currentTutorialTask();
      tutorialInputSeen = true; tutorialHintTimer = 0;
      if (introTask && introTask.infoOnly) {
        if (tutorialFlow.completedIds.indexOf(introTask.id) < 0) tutorialFlow.completedIds.push(introTask.id);
        if (tutorialFlow.taskIndex + 1 < tutorialFlow.tasks.length) beginTutorialTask(tutorialFlow.taskIndex + 1);
        else { tutorialFlow.phase = 'done'; tutorialFlow.currentTask = null; showToastMessage('说明已阅读，请越过终点线过关'); }
        return true;
      }
      tutorialFlow.phase = 'active'; tutorialFlow.phaseTimer = 0;
      if (tutorialTaskIs('rescue_manual')) {
        startTutorialGoldenSkillTraining();
        return;
      }
      if (tutorialTaskIs('life') || tutorialTaskIs('rescue_only')) {
        tutorialFlow.lifeRescuePhase = 'falling';
        pointerHeld = false;
        if (player && player.attachIndex !== null) detachTongue();
        player.x = clamp(runtimeLevel.start.x + 80, player.r + 8, runtimeLevel.width - player.r - 8);
        player.y = clamp(runtimeLevel.start.y, 120, runtimeLevel.height - player.r - 180);
        player.vx = 0; player.vy = 30; player.attachIndex = null;
      }
      return true;
    }
    function completeTutorialTask(reason, options) {
      if (!isTutorialStage() || tutorialFlow.phase !== 'active' || !tutorialFlow.currentTask) return false;
      options = options || {};
      // 教学关卡第1关（T1）：动作一完成即允许继续/直接过终点，跳过观察与 check 的等待
      if (String((runtimeLevel && runtimeLevel.name) || '') === 'T1') {
        if (tutorialFlow.completedIds.indexOf(tutorialFlow.currentTask.id) < 0) tutorialFlow.completedIds.push(tutorialFlow.currentTask.id);
        tutorialFlow.phase = 'done'; tutorialFlow.currentTask = null; tutorialFlow.phaseTimer = 0; tutorialFlow.observeRequiresAirborne = false;
        continueTutorialAfterCheck();
        return true;
      }
      tutorialFlow.phase = 'observe'; tutorialFlow.observeTimer = 0;
      tutorialFlow.observeDuration = Math.max(0.25, Number(options.duration) || 1.0);
      tutorialFlow.observeReason = String(reason || 'action');
      tutorialFlow.observeRequiresAirborne = !!options.requireAirborne;
      return true;
    }
    function cancelTutorialObservation(message) {
      if (!isTutorialStage() || tutorialFlow.phase !== 'observe') return;
      tutorialFlow.phase = 'active'; tutorialFlow.observeTimer = 0; tutorialFlow.observeReason = ''; tutorialFlow.observeRequiresAirborne = false;
      if (message) showToastMessage(message);
    }
    function showTutorialTaskCheck() {
      var task = currentTutorialTask();
      if (!task) return;
      if (tutorialFlow.completedIds.indexOf(task.id) < 0) tutorialFlow.completedIds.push(task.id);
      tutorialFlow.phase = 'check'; tutorialFlow.phaseTimer = 0;
      triggerHaptic('medium'); playUiClickSound();
    }
    function continueTutorialAfterCheck() {
      if (tutorialFlow.taskIndex + 1 < tutorialFlow.tasks.length) {
        beginTutorialTask(tutorialFlow.taskIndex + 1);
        return;
      }
      tutorialFlow.phase = 'done'; tutorialFlow.currentTask = null;
      tutorialFlow.phaseTimer = 0;
      var lastTask = tutorialFlow.tasks[tutorialFlow.tasks.length - 1] || {};
      if (lastTask.id === 'rescue_manual') {
        // 番薯救援完成后不再自动播放穿越门，必须让玩家越过终点线再由终点触发 portal 进入下一关
        showToastMessage('番薯救援完成！请越过终点线进入穿越门', 2.6);
      } else if (lastTask.id === 'rescue_only') {
        finishRun();
      } else {
        showToastMessage('教学动作已完成，请越过终点线过关');
      }
    }
    function tutorialRouteWallById(id) {
      var walls = runtimeLevel && Array.isArray(runtimeLevel.walls) ? runtimeLevel.walls : [];
      for (var i = 0; i < walls.length; i++) if (String(walls[i].id || '') === String(id || '')) return walls[i];
      return null;
    }
    function tutorialRouteBumperById(id) {
      var bumpers = runtimeLevel && Array.isArray(runtimeLevel.bumpers) ? runtimeLevel.bumpers : [];
      for (var i = 0; i < bumpers.length; i++) if (String(bumpers[i].id || '') === String(id || '')) return bumpers[i];
      return null;
    }
    function tutorialRouteAnchorIndexById(id) {
      var anchors = runtimeLevel && Array.isArray(runtimeLevel.anchors) ? runtimeLevel.anchors : [];
      for (var i = 0; i < anchors.length; i++) if (String(anchors[i].id || '') === String(id || '')) return i;
      return -1;
    }
    function resetTutorialPropRoute(message) {
      if (!tutorialTaskIs('props')) return;
      tutorialFlow.propRouteStep = 0;
      var spring = tutorialRouteWallById(tutorialFlow.propRouteSpringId);
      pointerHeld = false;
      if (player && player.attachIndex !== null) detachTongue();
      if (player) {
        player.x = spring ? Math.max(player.r + 8, spring.x - 230) : runtimeLevel.start.x;
        player.y = spring ? Math.max(120, spring.y - 260) : runtimeLevel.start.y;
        player.vx = 145; player.vy = 0; player.attachIndex = null;
      }
      tutorialFlow.propRouteLastX = player ? player.x : 0;
      if (message) showToastMessage(message, 2.2);
    }
    function noteTutorialPropInteraction(kind, source) {
      if (!tutorialTaskIs('props')) return '';
      kind = String(kind || 'prop');
      source = source || {};
      var sourceId = String(source.id || '');
      if (sourceId === tutorialFlow.propRouteSpringId && tutorialFlow.propRouteStep === 0) {
        tutorialFlow.propRouteStep = 1;
        floatingTexts.push({ x: player.x, y: player.y - 54, value: 0, label: '', age: 0, life: 1.2, customText: '1/3 已踩到弹力垫' });
        showToastMessage('利用弹力飞过危险球');
        return 'spring';
      }
      if (sourceId === tutorialFlow.propRouteHazardId && tutorialFlow.propRouteStep < 3) {
        resetTutorialPropRoute('碰到危险球了，请重新踩弹力垫越过');
        return 'reset';
      }
      return '';
    }
    function updateTutorialPropRoute() {
      if (!tutorialTaskIs('props') || !player) return;
      if (tutorialFlow.propRouteStep !== 1) { tutorialFlow.propRouteLastX = player.x; return; }
      var hazard = tutorialRouteBumperById(tutorialFlow.propRouteHazardId);
      if (!hazard) return;
      var crossedX = player.x - player.r > hazard.x + hazard.r;
      var safelyAbove = player.y + player.r < hazard.y - hazard.r * 0.18;
      if (crossedX && safelyAbove) {
        tutorialFlow.propRouteStep = 2;
        floatingTexts.push({ x: player.x, y: player.y - 54, value: 0, label: '', age: 0, life: 1.2, customText: '2/3 已越过危险球' });
        showToastMessage('现在连接任意锚点');
      }
      tutorialFlow.propRouteLastX = player.x;
    }
    function noteTutorialAnchorConnected(anchorIndex) {
      if (!tutorialTaskIs('props') || tutorialFlow.propRouteStep !== 2) return;
      var anchors = runtimeLevel && Array.isArray(runtimeLevel.anchors) ? runtimeLevel.anchors : [];
      if (Number(anchorIndex) < 0 || Number(anchorIndex) >= anchors.length) return;
      tutorialFlow.propRouteStep = 3;
      floatingTexts.push({ x: player.x, y: player.y - 54, value: 0, label: '', age: 0, life: 1.2, customText: '3/3 已连接锚点' });
      completeTutorialTask('spring_hazard_anchor_route', { duration: 1.0 });
    }
    // 舌头失效规则闸门：仅在教学关「tongue_fail」任务进行中允许触发，避免打断其它教学（如 shrink 阶段悬垂在±25°内长按会被误判失效）。
    function canTongueFailRule() {
      if (!isTutorialStage()) return true;
      return tutorialTaskIs('tongue_fail');
    }
    // 舌头因规则失效（连续在±25°内长按3秒）时通知教学流程。
    function noteTutorialTongueFail() {
      if (!tutorialTaskIs('tongue_fail')) return;
      completeTutorialTask('tongue_failed', { duration: 1.0 });
    }
    function handleTutorialLifeLoss(cause) {
      if (tutorialTaskInProgress('connect_release') && tutorialFlow.phase === 'observe' && tutorialFlow.observeRequiresAirborne) {
        resetTutorialPlayerPosition();
        cancelTutorialObservation('放手后需要保持在空中 1 秒，请重新尝试');
        return;
      }
      if (!tutorialTaskIs('life') && !tutorialTaskIs('rescue_only')) { resetTutorialPlayerPosition(); showToastMessage('继续完成当前教学动作'); return; }
      if (tutorialFlow.lifeLost) return;
      tutorialFlow.lifeLost = true;
      tutorialFlow.lifeRescuePhase = 'landed';
      pointerHeld = false;
      runStats.deaths += 1;
      runStats.hearts = Math.max(0, runStats.hearts - 1);
      runStats.combo = 0; runStats.multiplier = 1; runStats.comboTimer = 0;
      player.y = runtimeLevel.height - player.r;
      player.vx = 0; player.vy = 0; player.attachIndex = null;
      floatingTexts.push({ x: player.x, y: runtimeLevel.height - 90, value: 0, label: '', age: 0, life: 1.4, customText: '落地：生命 -1' });
      centerCameraOnPlayer(999, true);
      triggerHaptic('heavy');
      startTutorialGoldenSkillTraining();
    }
    function updateTutorialFlow(dt) {
      if (!isTutorialStage() || !tutorialFlow) return false;
      tutorialFlow.finishNoticeTimer = Math.max(0, Number(tutorialFlow.finishNoticeTimer || 0) - dt);
      tutorialFlow.tapGuideTimer = Math.max(0, Number(tutorialFlow.tapGuideTimer || 0) - dt);
      if (tutorialFlow.finishPromptTimer > 0) {
        tutorialFlow.finishPromptTimer = Math.max(0, tutorialFlow.finishPromptTimer - dt);
        if (tutorialFlow.finishPromptTimer <= 0) tutorialFlow.finishPromptTask = null;
        return true;
      }
      if (tutorialFlow.phase === 'intro') return true;
      if (tutorialFlow.phase === 'observe') {
        if (tutorialFlow.observeRequiresAirborne) {
          var stillAirborne = player && player.y + player.r < runtimeLevel.height - 4;
          if (!stillAirborne) { cancelTutorialObservation('需要在空中保持 1 秒，请重新尝试'); return false; }
        }
        tutorialFlow.observeTimer += dt;
        if (tutorialFlow.observeTimer >= tutorialFlow.observeDuration) showTutorialTaskCheck();
        return false;
      }
      if (tutorialFlow.phase === 'check') {
        tutorialFlow.phaseTimer += dt;
        if (tutorialFlow.phaseTimer >= 1.0) continueTutorialAfterCheck();
        return true;
      }
      if (tutorialFlow.phase !== 'active' || !player) return false;
      var task = currentTutorialTask();
      if (!task) return false;
      if ((task.id === 'life' || task.id === 'rescue_only') && tutorialFlow.lifeRescuePhase === 'falling') {
        pointerHeld = false;
        if (player.attachIndex !== null) detachTongue();
      } else if (task.id === 'connect_release') {
        if (player.attachIndex !== null && pointerHeld) tutorialFlow.attachedHoldTimer += dt;
        else if (player.attachIndex === null) tutorialFlow.attachedHoldTimer = 0;
      } else if (task.id === 'shrink') {
        if (player.attachIndex !== null && pointerHeld) {
          if (!tutorialFlow.shrinkStartLength) tutorialFlow.shrinkStartLength = Math.max(1, Number(player.ropeLength) || 1);
          tutorialFlow.shrinkTimer += dt;
          if (tutorialFlow.shrinkTimer >= 1.5 && tutorialFlow.shrinkStartLength - player.ropeLength >= 32) completeTutorialTask('rope_shrunk');
        } else { tutorialFlow.shrinkStartLength = 0; tutorialFlow.shrinkTimer = 0; }
      } else if (task.id === 'props') {
        updateTutorialPropRoute();
      }
      return tutorialFlow.phase === 'intro' || tutorialFlow.phase === 'check';
    }

    function normalizeLevel(lv) {
      var out = clone(lv || defaultLevel);
      out.version = 43;
      out.theme = THEMES[out.theme] ? out.theme : 'forest';
      out.isTutorial = !!out.isTutorial; out.tutorialKind = out.tutorialKind || '';
      out.width = clamp(Number(out.width) || 3200, out.isTutorial ? 900 : 1600, 20000);
      out.height = Number(out.height) || VIEW_H;
      out.start = out.start || { x: 90, y: 160 };
      out.finish = out.finish || { x: out.width - 160, y: 0, w: 56, h: VIEW_H };
      ['anchors','foods','bumpers','walls','windZones'].forEach(function(k) { if (!Array.isArray(out[k])) out[k] = []; });
      out.anchors.forEach(function(o,i) { if (!o.id) o.id = 'a'+(i+1); });
      out.foods.forEach(function(o,i) {
        if (!o.id) o.id = 'f'+(i+1);
        if (o.type && !o.kind) o.kind = o.type;
        if (!o.kind || !FOOD_LIBRARY[o.kind]) o.kind = 'bubble_tea';
        // 2026-10-01：雄黄酒等彩蛋食物的分数以 FOOD_LIBRARY 为准，别被统一压成 25 分。
        var foodLib = FOOD_LIBRARY[o.kind];
        o.points = (o.skillItem || o.kind === 'golden_sweet_potato')
          ? GOLDEN_SWEET_POTATO_POINTS
          : (foodLib && Number(foodLib.points) ? Number(foodLib.points) : NORMAL_FOOD_POINTS);
      });
      out.bumpers.forEach(function(o,i) {
        if (!o.id) o.id='b'+(i+1);
        o.r=Number(o.r)||40;
        o.power=clamp(Number(o.power)||1.44, 0.1, BUMPER_MAX_MULTIPLIER);
        o.hazard=!!o.hazard;
        o.tutorialPropType=String(o.tutorialPropType || '');
      });
      out.walls.forEach(function(o,i) {
        if (!o.id) o.id='w'+(i+1);
        o.w=Number(o.w)||140; o.h=Number(o.h)||32; o.bounce=Number(o.bounce)||1.16;
        o.spring=!!o.spring; o.axis=o.axis==='vertical'?'vertical':'horizontal';
        o.powerSpring=!!o.powerSpring || o.springType==='power';
        o.oneShot=!!o.oneShot || o.springType==='oneShot';
        if (o.oneShot) o.spring=true;
        o.material=o.material==='stump'?'stump':(o.material==='wall'?'wall':'');
        if (!o.spring && o.material==='stump') o.bounce=o.axis==='horizontal'?HORIZONTAL_STUMP_BOUNCE:STUMP_BOUNCE;
        else if (!o.spring && o.material==='wall') o.bounce=Math.max(WALL_BOUNCE, Number(o.bounce)||WALL_BOUNCE);
        o.powerMultiplier=o.powerSpring?POWER_SPRING_MULTIPLIER:Math.max(1, Number(o.powerMultiplier)||1);
        o.used=false; o.removed=false; o.disappearTimer=0;
        o.springAnim=0; o.springAnimVelocity=0;
        o.tutorialPropType=String(o.tutorialPropType || '');
      });
      // 不再自动生成角色出生点正下方的保命垫。
      // 同时过滤旧地图中的特殊 start_pad，起点区域可由编辑器自由放置其他道具。
      out.walls = out.walls.filter(function(o) {
        return !(o && (o.isStartPad || o.id === 'start_pad'));
      });
      out.windZones.forEach(function(o,i) { if (!o.id) o.id='z'+(i+1); o.w=Number(o.w)||420; o.h=Number(o.h)||360; o.forceX=Number(o.forceX)||45; o.forceY=Number(o.forceY)||-40; });
      out.finish.x = clamp(Number(out.finish.x) || out.width-160, 400, out.width-90);
      out.finish.y = 0; out.finish.h = out.height; out.finish.w = Number(out.finish.w) || 56;
      return out;
    }

    var progress = loadProgress();
    // [2026-10-31] 记录最近登入日并算出「隔了几天没登入」，供教学复习弹窗判定。
    try { noteDailyActive(); } catch (ignoreDailyActive) {}
    var skinState = loadSkinState();
    // 「无条件开放」的皮肤在启动时即视为已拥有 —— 否则面板按钮置灰、点不动。
    syncFreeSkinOwnership();
    var economyState = loadEconomyState();
    refreshEconomyState();
    var playerProfile = loadPlayerProfile();
    try { console.log('[用户资料] 启动时读取本地档案：authorized=' + playerProfile.authorized + ' city=' + (playerProfile.city || '(空)') + ' nickName=' + (playerProfile.nickName || '(空)')); } catch (e) {}
    var profilePromptedThisSession = false;
    var profileRequestPending = false;
    var profileRequestQueue = [];
    var cloudLeaderboardReady = false;
    var cloudLeaderboardConnected = false;
    // [v198] 云端榜单 5 分钟缓存：刚查过且本地数据没变时直接复用，不再花流量请求。
    //   只在「本地分数变化（提交）」或「缓存过期」时才重新拉云端。
    var CLOUD_LB_TTL_MS = 5 * 60 * 1000;
    var cloudLbFetchedAt = 0;
    var leaderboard = loadLeaderboard();
    var leaderboardDataVersion = 0; // 榜单数据每次变更自增，用于缓存失效（computeGlobalLeaderboardView）
    var leaderboardOpen = false;
    // [v197] 排行榜「查询中」状态：点击先出会动的点点点，云端请求让到下一拍，两者解耦。
    //   token 用于作废已关闭/重复打开的旧请求回调，timeout 保证云端不回时也不会一直转圈。
    var leaderboardLoading = false;
    var leaderboardLoadToken = 0;
    var leaderboardLoadTimeout = null;
    var leaderboardTab = 'total'; // 'total' = 总榜单（前 10 名）｜'personal' = 个人榜（击败百分比）
    var leaderboardPreviousScene = 'menu';
    var leaderboardScrollY = 0;
    var leaderboardAutoReturnToMenu = false;
    var leaderboardDrag = { active: false, startY: 0, lastY: 0, scrollStart: 0, moved: false };
    // 打开总榜单的自动巡览：第 1 名停留 1 秒 → 3 秒内滚到本人名次；未进前 100 则滚到最后一页并提示
    var leaderboardAutoScroll = null; // { timer, holdSec, durSec, fromY, toY }
    var leaderboardNotOnList = false;
    var lastSubmittedRank = 0;
    var globalLeaderboardView = null; // 计算后的视图：{top10, myRank, myScore, totalPlayers, beatPercent}
    var stageIndex = resolveInitialStageIndex();
    var stageSelectOpen = false;
    var skinPanelOpen = false;
    var skinPanelIndex = 0;

    // ===== [24节气图鉴] 状态机 =====
    // 图鉴是首页右下角「图鉴」入口打开的 3×8 节气画廊，带左上→右下扫光 + 今日节气放大相框。
    // 每次冷启动进首页自动播放一次（jieqiAutoPending），之后可随时点图鉴入口再看。
    var JIEQI_TERMS = [
      '立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑',
      '立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至','小寒','大寒'
    ];
    // 寿星公式 21 世纪常数表（idx: 0小寒 1大寒 2立春 ... 23冬至），顺序按公历节气先后。
    var JIEQI_C21 = [5.4055,20.12,3.87,18.73,5.63,20.646,4.81,20.1,5.52,21.04,5.678,21.37,
                     7.108,22.83,7.5,23.13,7.646,23.042,8.318,23.438,7.438,22.36,7.18,21.94];
    // 节气序(idx) → JIEQI_TERMS 下标(1..24 之一)：小寒→22, 大寒→23, 立春→0, ... 冬至→21
    var JIEQI_IDX_TO_TERM = [23,24,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22];
    function jieqiTermDate(year, idx) {
      var Y = year % 100;
      var day = Math.floor(Y * 0.2422 + JIEQI_C21[idx]) - Math.floor((Y - (idx <= 1 ? 1 : 0)) / 4);
      if (year === 2026 && idx === 2) day = 4; // 2026 立春 2/4
      var month = idx < 2 ? 1 : Math.floor((idx - 2) / 2) + 2;
      return new Date(year, month - 1, day, 0, 0, 0, 0);
    }
    function jieqiNodes(year) {
      var nodes = [];
      nodes.push({ t: jieqiTermDate(year - 1, 23).getTime(), term: 22 }); // 去年冬至
      for (var i = 0; i < 24; i++) nodes.push({ t: jieqiTermDate(year, i).getTime(), term: JIEQI_IDX_TO_TERM[i] });
      nodes.push({ t: jieqiTermDate(year + 1, 0).getTime(), term: 23 });   // 次年小寒
      nodes.sort(function(a, b) { return a.t - b.t; });
      return nodes;
    }
    // 返回 { term(1..24), name, days(距下一节气天数), nextName }；term 即图片序号 01..24。
    function jieqiToday(date) {
      try {
        date = date || new Date();
        var nodes = jieqiNodes(date.getFullYear());
        var t = date.getTime(), idx = 0;
        for (var i = 0; i < nodes.length; i++) { if (nodes[i].t <= t) idx = i; else break; }
        var cur = nodes[idx], next = nodes[idx + 1] || jieqiNodes(date.getFullYear() + 1)[0];
        var today0 = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
        var nd = new Date(next.t);
        var next0 = new Date(nd.getFullYear(), nd.getMonth(), nd.getDate()).getTime();
        return {
          term: cur.term,
          name: JIEQI_TERMS[cur.term - 1],
          days: Math.max(0, Math.round((next0 - today0) / 86400000)),
          nextName: JIEQI_TERMS[next.term - 1]
        };
      } catch (e) {
        return { term: 1, name: JIEQI_TERMS[0], days: 0, nextName: JIEQI_TERMS[1] };
      }
    }
    // 网页版跑马灯时钟：公历 + 农历。小游戏 JSCore 不保证 Intl 的 chinese calendar，改查预生成表。
    function jieqiGregorianText(date) {
      date = date || new Date();
      var week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][date.getDay()];
      return (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + week;
    }
    function jieqiLunarText(date) {
      try {
        date = date || new Date();
        var days = lunarTable && lunarTable.days;
        if (!days || !lunarTable.start) return '';
        var startMs = new Date(lunarTable.start + 'T00:00:00').getTime();
        var dayMs = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
        var idx = Math.floor((dayMs - startMs) / 86400000);
        return (idx >= 0 && idx < days.length) ? days[idx] : '';
      } catch (e) { return ''; }
    }
    var jieqiPkgReady = false;
    try { jieqiPkgReady = readPackageReady('res_jieqi'); } catch (eJieqiPkg) {}
    var jieqiAssets = [];
    for (var _ji = 1; _ji <= 24; _ji++) {
      jieqiAssets.push(makeOnDemandImageAsset('res_jieqi/images/' + String(_ji).padStart(2, '0') + '.png'));
    }
    // ===== 相册版要用的 logo / 二维码（必须声明在 jieqiStartImages 之前）=====
    // 教训（2026-12-07 黑屏）：res_jieqi 若在顶层就已就绪，onPackageReady 是同步回调，
    // 会立刻执行 jieqiStartImages()；此时若 var 缓存还写在下面，读到的是 undefined → 整包黑屏。
    var JIEQI_PRINT_LOGO_SRC = 'res_ui/ui/jieqi_logo.png';
    var JIEQI_PRINT_QR_SRC = 'res_ui/ui/jieqi_qr.png';
    var jieqiPrintAssetCache = { logo: null, qr: null };
    var jieqiPrintCanvas = null;
    function jieqiPrintAsset(kind) {
      if (!jieqiPrintAssetCache) jieqiPrintAssetCache = { logo: null, qr: null }; // 双保险：任何提前调用都不炸
      var a = jieqiPrintAssetCache[kind];
      if (!a) {
        a = makeOnDemandImageAsset(kind === 'logo' ? JIEQI_PRINT_LOGO_SRC : JIEQI_PRINT_QR_SRC);
        jieqiPrintAssetCache[kind] = a;
        try { startImageAsset(a, false); } catch (eJieqiPrintStart) {}
      }
      return a;
    }
    function jieqiStartImages() {
      for (var i = 0; i < jieqiAssets.length; i++) startImageAsset(jieqiAssets[i], false);
      // [v112] 相册打印版节气字贴图（分包就绪后才加载，避免主包路径失效）。
      try { startImageAsset(jieqiTitleSheet, false); } catch (eJieqiTitleSheet) {}
      try { startImageAsset(jieqiCardNamesSheet, false); } catch (eJieqiCardNames) {}
      try { startImageAsset(jieqiCardNamesBrown, false); } catch (eJieqiCardNamesBrown) {} // [v202] 放大卡离线染色贴图
      // 相册版要用的 logo / 二维码顺手预热，长按保存时不用等。
      jieqiPrintAsset('logo'); jieqiPrintAsset('qr');
      // [v302] 长卷无缝底纹（food_pattern，主包 res_ui）也要在打开瞬间预热：此前它只
      //   在美食长卷快照（jieqiFood.active）里惰性创建——节气页翻牌期间 patternAsset 尚未
      //   ready，用户看到「节气图片播完、底纹才跑出来」。主包本地文件，start 后几乎即时 ready。
      try { foodPattern(); } catch (ePatPre) {}
    }
    // [v297 云测优化] 图鉴关闭即释放：节气 24 张 + 毛笔字贴图 3 张 + 城市/美食相册独占图 + 三个灰度缓存。
    //   图鉴重开时 jieqiOpenHeavy → jieqiStartImages 重新按需加载，语义不变；
    //   与关卡背景/关卡美食共享的资产对象（同路径去重）**不在此释放**——由关卡生命周期管理，
    //   防止「暂停中开图鉴再关闭」把正在玩的关卡背景/食物也释放掉。
    function jieqiReleaseAlbumAssets() {
      var freed = 0;
      try {
        for (var i = 0; i < jieqiAssets.length; i++) { if (releaseImageAsset(jieqiAssets[i])) freed++; }
        if (releaseImageAsset(jieqiTitleSheet)) freed++;
        if (releaseImageAsset(jieqiCardNamesSheet)) freed++;
        if (releaseImageAsset(jieqiCardNamesBrown)) freed++;
        var ck = Object.keys(cityAlbumAssets);
        for (var ci = 0; ci < ck.length; ci++) {
          var ca = cityAlbumAssets[ck[ci]];
          var shared = false;
          for (var sk in stageBackgroundAssets) if (stageBackgroundAssets[sk] === ca) { shared = true; break; }
          if (!shared && releaseImageAsset(ca)) freed++;
        }
        var fk = Object.keys(foodAlbumAssets);
        for (var fi = 0; fi < fk.length; fi++) {
          var fa2 = foodAlbumAssets[fk[fi]];
          var sharedFood = false;
          for (var gk in foodArtAssets) if (foodArtAssets[gk] === fa2) { sharedFood = true; break; }
          if (!sharedFood && releaseImageAsset(fa2)) freed++;
        }
        jieqiGrayCache = {}; jieqiGrayKeys = [];
        cityGrayCache = Object.create(null);
        foodGrayCache = Object.create(null);
      } catch (eAlbumRl) {}
      try {
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__albumReleaseDiag = { at: Date.now(), freed: freed };
        }
      } catch (eAlbumRlDiag) {}
      // [v300] 释放了 24 张节气图 + 贴图 + 城市/美食独占图 + 三个灰度缓存（150MB+）后，
      //   主动触发 GC 让这些纹理尽快归还系统（官方建议，300ms 去抖见 triggerGCSoon）。
      if (freed > 0) triggerGCSoon();
    }
    // [v112] 24 节气毛笔字 sprite sheet（6×4 裁切）——**只给相册打印版用**，已移到 res_jieqi 分包：
    //   屏幕相框节气名改打字（东方大楷），彻底摆脱贴图叠加带来的浅灰脏点；主包省下 257KB。
    //   打印版仍在长按保存时调用，那时 res_jieqi 分包必定就绪，startImageAsset 放进 jieqiStartImages()。
    var jieqiTitleSheet = makeOnDemandImageAsset('res_jieqi/jieqi_titles/sheet.png');
    // [v187] 图鉴 24 张卡片名毛笔字贴图（白字透明底 6×4，res_ui 首屏分包）：
    //   原本卡片名是 18px wx.loadFont 自定义字体，真机小字号会静默回退宋体（用户截图：
    //   标题毛笔、卡片宋体）。改成贴图后不依赖字体加载时序，任何设备都是同一份毛笔字。
    var jieqiCardNamesSheet = makeOnDemandImageAsset('res_ui/ui/jieqi_card_names.png');
    // [v202] 放大卡专用：预先离线染色+净化低 alpha 的毛笔字贴图（深棕 #2a2218）。
    //   v200 在运行时用 wx.createCanvas + source-in 现染，真机上整张重绘会让相邻格（秋分→冬至）
    //   的淡像素混进裁剪区，出现「秋分下面还有一行淡灰字」。改为直接画静态贴图，不再运行时合成。
    var jieqiCardNamesBrown = makeOnDemandImageAsset('res_ui/ui/jieqi_card_names_brown.png');
    // 节气音乐：与游戏 BGM 完全独立的一条 InnerAudioContext；仅在首次跑马灯播放期间存在。
    var jieqiAudio = null;
    var jieqiSongPlaying = false;
    // [v145] 24jieqi.mp3 播放门控：相片停满 2s 后必须等这首歌自然播完，
    //   才在切 jieqi_view.mp3 的同一帧开始下滑，避免中途切歌把音乐掐掉。
    var jieqiSongStarted = false;   // 本次是否真的播过 24jieqi.mp3
    var jieqiSongEnded = false;     // 是否已收到 onEnded（自然播完）
    // [v156] 音乐播完切下一首的同一帧，今日相片不再瞬间消失：随长卷下滑同步缩回格子。
    var jieqiPhotoAutoClosing = false;
    // 观赏模式音乐：用户 2026-12-07 提供的「Cute, Cozy Chinese.mp3」，独立 InnerAudioContext 循环播放。
    // jieqiAudio 只负责首次跑马灯 24jieqi.mp3（播完收片），两者互不干扰。
    var JIEQI_VIEW_MUSIC_READY = true;
    var JIEQI_VIEW_MUSIC_PATH = 'res_jieqi/audio/jieqi_view.mp3';
    // [v166] 两段节气音乐响度平衡：24jieqi.mp3=-12.2 LUFS/峰值-0.5dB（偏响），jieqi_view.mp3=-19.7 LUFS/峰值-5.4dB。
    //   原两段都用 0.75，前者明显更吵；现 24jieqi 降到 0.32（约 -7.4dB），两段听感差缩到 0.1dB。两段仍同乘 masterVolume，比例不变。
    var JIEQI_SONG_VOLUME = 0.32;   // 24jieqi.mp3（首次跑马灯歌曲）
    var JIEQI_VIEW_VOLUME = 0.75;   // jieqi_view.mp3（观赏/长卷循环）
    var jieqiViewAudio = null;
    function jieqiViewMusicStart() {
      if (!JIEQI_VIEW_MUSIC_READY || jieqiViewAudio || !jieqiPkgReady) return;
      if (typeof wx === 'undefined' || !wx.createInnerAudioContext) return;
      if (typeof settings !== 'undefined' && settings && settings.musicOn === false) return;
      try {
        var audio = wx.createInnerAudioContext();
        audio.src = JIEQI_VIEW_MUSIC_PATH;
        audio.loop = true;
        audio.volume = Math.max(0, Math.min(1, JIEQI_VIEW_VOLUME * ((audioManifest && audioManifest.masterVolume) || 1)));
        audio.play();
        jieqiViewAudio = audio;
      } catch (eJieqiViewMusicStart) { jieqiViewAudio = null; }
    }
    function jieqiViewMusicStop() {
      if (!jieqiViewAudio) return;
      try { jieqiViewAudio.stop(); } catch (eJieqiViewMusicStop) {}
      try { if (jieqiViewAudio.destroy) jieqiViewAudio.destroy(); } catch (eJieqiViewMusicDestroy) {}
      jieqiViewAudio = null;
    }
    function jieqiMusicStart() {
      if (jieqiAudio || !jieqiPkgReady) return;
      if (typeof wx === 'undefined' || !wx.createInnerAudioContext) return;
      if ( typeof settings !== 'undefined' && settings && settings.musicOn === false) return;
      try {
        var audio = wx.createInnerAudioContext();
        audio.src = 'res_jieqi/audio/24jieqi.mp3';
        audio.loop = false;
        audio.volume = Math.max(0, Math.min(1, JIEQI_SONG_VOLUME * ((audioManifest && audioManifest.masterVolume) || 1)));
        audio.onEnded = function () {
          jieqiSongPlaying = false;
          jieqiSongEnded = true;   // [v145] 音乐自然播完 → hold 分支据此切下一首+下滑
          // [v145] 不在 onEnded 直接切场景：相片须停满 2s 且音乐播完，两个条件由 hold 分支统一判定。
        };
        audio.play();
        jieqiAudio = audio;
        jieqiSongPlaying = true;
        jieqiSongStarted = true;
        jieqiSongEnded = false;
      } catch (eJieqiMusicStart) { jieqiAudio = null; jieqiSongPlaying = false; jieqiSongStarted = false; }
    }
    function jieqiMusicStop() {
      jieqiSongPlaying = false;
      jieqiSongStarted = false;
      jieqiSongEnded = false;
      if (!jieqiAudio) return;
      try { jieqiAudio.stop(); } catch (eJieqiMusicStop) {}
      try { if (jieqiAudio.destroy) jieqiAudio.destroy(); } catch (eJieqiMusicDestroy) {}
      jieqiAudio = null;
    }
    onPackageReady('res_jieqi', function () {
      jieqiPkgReady = true;
      jieqiStartImages();
      if (jieqiOpened && jieqiMode === 'show') jieqiMusicStart();
      if (jieqiOpened && jieqiMode === 'view') jieqiViewMusicStart();
      // 不再自动播放：进首页只显示图鉴引导气泡，由用户自己点开。
    });
    // 图鉴两种模式（进首页不再自动播放，只由图鉴右侧气泡引导用户点击）：
    //   新过渡 v2（用户 2026-12-07 定案）：点图鉴后不再整屏放大，而是：
    //     launch（从图鉴位置向上发射一条时间跑马灯彩带）
    //     → orbit（彩带像飘带一样在空中旋转飘动，然后飞出画面）
    //     → enter（彩带从顶部右上角重新进入、沿顶部滑到左上角，铺成顶部横杠）
    //     → reveal（横杠往下把 24 节气图从左上到右下错落翻出，黑背景同步铺开）
    //     → 之后 show: sweep→focus→hold；view: viewGrid。
    //   show（首次点图鉴）：跑马灯放今日相框，歌曲放完 closeOut 收回；
    //   view（之后再点图鉴）：静态 3×8 网格 → 点某张放大/再点收回 → 右上角 ✕ 收回。
    // phase(show): 'enter'|'reveal'|'sweep'|'focus'|'hold'|'closeOut'
    // phase(view): 'viewGrid'|'viewPhotoIn'|'viewPhoto'|'viewPhotoOut'|'closeOut'（直接落网格，不重播过渡）
    var jieqiOpened = false;
    var jieqiMode = 'show';
    var jieqiAutoPending = true;      // 首次「点击图鉴」跑马灯；播完/跳过后置 false（不再自动播）
    var jieqiEverOpened = false;      // 本会话是否打开过图鉴：打开过之后一律进观赏模式（双保险，
                                      // 防止 closeOut 未走完/异常路径导致 autoPending 残留 true，
                                      // 第二次点击误入 show 模式自动弹出本日节气相框）。
    var jieqiHintActive = true;       // 首页图鉴引导气泡：文字从右侧飞入 + 圆圈淡黄呼吸光
    var jieqiHintT = 0;               // 气泡计时（飞入 0.7s，停留 6s 后淡出；呼吸光常驻）
    var jieqiPhotoTapArmedAt = 0;     // 相片/卡片按下时刻：抬起时快按=收回或放大 / 长按≥650ms=保存到相册
    var jieqiPhotoTapIdx = -1;        // 本次按下对应的格号（网格里长按也能直接存这一张）
    // [v161] 写死规则：**不管第几次打开**（正常翻牌完 / 中途点按快进）都弹今日节气相片，
    //   且**只要今日相片收起**（点按收回 / 上滑收起 / 首次 3 秒自动收）必定自动下滑看美食相册。
    //   jieqiSecondAutoPhoto＝当前这张是今日自动相片；jieqiTourAfterPhotoClose＝收起播完要下滑。
    var jieqiSecondAutoPhoto = false;
    var jieqiTourAfterPhotoClose = false;
    var jieqiSaveErrMsg = '';         // 最近一次保存失败的原始 errMsg（真机排查用，GameGlobal.__jieqiSaveDiag）
    // —————— [2026-12-08] 二十四节气图鉴：彩色/黑白 + 番薯解锁 ——————
    // 口径（用户定案）：
    //   ① 节气卡默认**黑白**；只有「在那个节气的日期窗口内打开过图鉴」才免费变**彩色**（打开即收录，永久保留）；
    //   ② 错过的节气，点它 → 一行小字「愿意花费 10 颗番薯解锁吗？」+ 是/否；按「否」退回网格；
    //      按「是」再弹一次确认，按「确认」才真正从云端台账扣 10 颗番薯（服务端原子扣减，价格只认服务端常量）；
    //   ③ 存相册同理：黑白卡只能存黑白版。
    // 台账权威在云端 account 集合的 jieqiOwned（1..24 的数组），本地只做镜像 + 断网兜底。
    // [v225] 用户 2026-12-12 定案：节气卡补解锁 10 → 5 颗（节气广告收入项已下线，降价保节奏）。
    var JIEQI_UNLOCK_COST = 10;   // [v225] 节气卡补解锁价：10 颗/张（用户定案，勿改）
    var JIEQI_OWNED_KEY = 'super_tongue_axi_jieqi_owned_v1';
    var JIEQI_OWNED_KEY_DEV = 'super_tongue_axi_jieqi_owned_devf_v1'; // 纯净沙盒专用：删开关也污染不到真账号
    var JIEQI_COLLECT_PENDING_KEY = 'super_tongue_axi_jieqi_pending_v1';
    var jieqiOwned = [];              // 已解锁(彩色)的节气号 1..24（本地镜像）
    var jieqiOwnedLoaded = false;
    // 下发渲染层的快照（只在集合变化时重建）：渲染层每帧都要按格查「这张是不是彩色」，
    // 若每帧 slice() 一个新数组 + 重建 map，会在 60fps 下白造垃圾。
    var jieqiOwnedView = [];
    var jieqiOwnedMapView = {};
    // 解锁对话框：step 1=询问「愿意花 10 颗番薯解锁吗？」是/否；2=二次确认；3=失败提示（番薯不足/网络）
    var jieqiUnlockDlg = { active: false, step: 0, term: 0, busy: false, err: '', detail: '', code: '', bank: 0, gainFrom: 0, gainAt: 0, adGrantId: '', adGrantArmed: '', adPreBank: null };
    // 灰度图缓存：key='格号@宽度' → canvas|null。渲染层按格取（同步、命中即用），相册按 760 宽取。
    var jieqiGrayCache = {};
    var jieqiGrayKeys = [];           // 进缓存顺序，超出上限按队列淘汰（防真机内存吃紧）
    var JIEQI_GRAY_MAX_KEYS = 32;
    var jieqiPhase = 'idle';
    var jieqiPhaseT = 0;              // 当前阶段已过秒数
    var jieqiTilt = 0;                // 每次打开随机轻微倾斜（弧度），整轮稳定不抖
    var jieqiTodayInfo = null;        // jieqiToday() 的结果快照
    var jieqiSweepIndex = 0;          // 扫光已亮到的格号
    var jieqiSelected = -1;           // 观赏模式放大的格号 0..23
    var jieqiZoom = 1;                // 覆盖层透明度/收尾缩放：打开后立即 1（不再整屏放大），closeOut 时 1→0
    var jieqiZoomFrom = 1;            // closeOut 起点，支持中途跳过
    var jieqiPhotoK = 0;              // 观赏模式照片放大进度 0..1
    // [v115] 美食相册子状态（在观赏模式 viewGrid 上滑进入，下滑回节气网格）
    // [v257] citySel/cityTilt = 城市相册放大态。
    // [v278] zoomAnim=放大/收回动画（mode='open'|'close'，rect=照片原位屏幕矩形，渲染层插值用）
    var jieqiFood = { active: false, scrollY: 0, maxScroll: 0, sel: -1, tilt: 0, justEntered: 0, autoTriggered: false, autoHold: 0, enterK: 1,
      vel: 0, dragging: false, flinging: false, lastMoveT: 0, pageT: 0, citySel: -1, cityTilt: 0, zoomAnim: { mode: '', t0: 0, dur: 240, rect: null },
      autoPhase: '', autoT: 0, autoFirst: false, autoDone: false };  // [v116] 惯性；[v118] pageT=节气→相册长卷；[v143] 自动导览
    function jieqiFoodReset() {
      jieqiFood.active = false; jieqiFood.scrollY = 0; jieqiFood.maxScroll = 0;
      jieqiFood.sel = -1; jieqiFood.citySel = -1; jieqiFood.cityTilt = 0; // [v257]
      jieqiFood.tilt = 0; jieqiFood.justEntered = 0; jieqiFood.autoTriggered = false; jieqiFood.autoHold = 0; jieqiFood.enterK = 1;
      jieqiFood.vel = 0; jieqiFood.dragging = false; jieqiFood.flinging = false; jieqiFood.lastMoveT = 0;
      jieqiFood.zoomAnim = { mode: '', t0: 0, dur: 240, rect: null };  // [v278]
      jieqiFood.pageT = 0;  // [v118]
      jieqiFood.autoPhase = ''; jieqiFood.autoT = 0; jieqiFood.autoFirst = false; jieqiFood.autoDone = false;  // [v143]
    }
    // 新过渡 v5（用户 2026-12-07 四次定案）：取消旋转动效——点图鉴后跑马灯直接从右上方飞入，
    // 落到顶部铺成横杠，随后 24 节气图从左上到右下依序翻牌亮灯出现。
    var JIEQI_T_ENTER = 0.95;         // 跑马灯从右上飞入、横向滑到顶部左上方铺成横杠
    var JIEQI_T_REVEAL = 3.2;         // 横杠往下逐张慢速翻出 24 节气图（翻出时亮灯，黑背景同步铺开）
    // 用户 2026-12-07 二次要求「翻牌要照网页版」：网页 jieqi.html 的 .flip 是绕**上边缘** rotateX(-92deg)→0
    // 共 0.8s（cubic-bezier(.3,.75,.3,1)）。小程序里缩到 0.55s，且最后一张要多留一个翻页时长才收尾，
    // 否则第 24 张刚起翻就被切到 sweep/view，会“啪”一下弹平。
    var JIEQI_T_FLIP = 0.55;          // 单张翻页时长
    // 用户 2026-12-07：「确认到右下最后一个光灭掉以后，再把本日节气从它的位置放大出来」。
    // 亮灯跟着每张卡错峰：起翻→落平（0→1 最亮）→ 再渐隐 JIEQI_GLOW_FADE 秒。
    // 所以 reveal 必须跑到「第 24 格（右下角）落平 + 它的灯完全熄灭」才准收尾，
    // 不能只用 JIEQI_T_REVEAL 或 JIEQI_T_REVEAL+T_FLIP 硬算——第 24 格起翻时刻是 23*(revealT/24)。
    var JIEQI_GLOW_FADE = 0.42;       // 落平后金色亮灯渐隐时长
    function jieqiRevealEndT() {
      return (23 * (JIEQI_T_REVEAL / 24)) + JIEQI_T_FLIP + JIEQI_GLOW_FADE + 0.06;
    }
    var JIEQI_T_OPEN = 0.01;          // 兼容旧断言：打开不再用放大动画
    var JIEQI_T_CLOSE = 0.5;          // 收尾缩回图鉴图标
    var JIEQI_T_PHOTO = 0.30;         // 观赏模式相片放大/收回
    var JIEQI_T_GRID = 1.5;           // 3×8 网格翻入时长
    var JIEQI_T_SWEEP_STEP = 0.11;    // 每格扫光间隔 → 24 格约 2.64s
    var JIEQI_T_SWEEP_TAIL = 0.45;    // 扫光尾光
    var JIEQI_T_FOCUS = 0.9;          // 今日节气放大到满屏相框
    var JIEQI_T_HOLD = 3.2;           // 音乐缺失时的兜底停留
    var JIEQI_T_HOLD_MAX = 22;        // 音乐异常不结束时的安全上限
    // [v158] 图鉴自动导览（用户 2026-12-09 定案；v156 相片随下滑同步收回；v165 首次相片驻留 3→4 秒）：
    //   首次＝24节气翻完→今日相片弹出→停满 4 秒就切下一首并同时下滑→缓慢滑到美食相册→滑到底→停 3 秒→收回图鉴回首页；
    //   第二次起＝扫光完弹今日相片→停满 3 秒自动收回→收净即下滑到底→同样停 3 秒收回。中途任何触摸即让出控制权（可手动浏览，✕ 仍可退）。
    var JIEQI_FOOD_HOLD_SEC = 3.0;        // [v158] 第 N 次（N≥2）今日相片完整弹出后的固定驻留（不再等音乐播完）
    var JIEQI_FIRST_PHOTO_HOLD_SEC = 4.0; // [v165] 首次相片驻留 4 秒（用户要求再多停 1 秒），与第二次的 3 秒分开
    var JIEQI_PHOTO_AUTO_CLOSE_SEC = 0.72; // [v156] 相片收回时长（首次收净后再停 1 秒才下滑，见 v162）
    var JIEQI_FIRST_PHOTO_POST_HOLD_SEC = 1.0; // [v162] 首次相片收净后再停 1 秒才起步下滑（用户嫌同拍起步太早）
    var JIEQI_FOOD_SLIDE_SEC = 2.4;       // 节气页→相册页长卷过渡（慢）
    var JIEQI_FOOD_SCROLL_SEC = 14.0;     // 相册从顶匀速滑到底（慢，够看清每张像素图）
    var JIEQI_FOOD_BOTTOM_HOLD_SEC = 3.0; // [v158] 滑到底停 3 秒再收起
    function jieqiSweepTotal() { return 24 * JIEQI_T_SWEEP_STEP + JIEQI_T_SWEEP_TAIL; }
    // 网格几何由 core 定义并下发渲染层，观赏模式点击热区与画面共用同一份坐标。
    var JIEQI_GRID = { cols: 3, rows: 8, gx: 26, gy: 150, gap: 6 };  // [v278] gy 126→150：「二十四节气」副标题与网格拉开（用户：字跟图贴得太近），每格只矮 3px
    // [2026-12-08 用户] 图鉴最下面要有一排反白说明「节气期间登入可解锁节气相册」。
    //   网格底部留白 30 → 60，给这行字腾出一整行：卡片底落在 VIEW_H-60，说明行中心在 VIEW_H-30，
    //   两者相距 30px 不会贴边、离屏幕底也还有 30px（全面屏底部手势条压不到）；每格高度只少 4px，翻牌/扫光观感不变。
    //   noteY 随 G 一起下发给渲染层，画面与点击热区永远同一份几何。
    var JIEQI_GRID_NOTE_SPACE = 60;
    // [v232] 图鉴时钟（公历 + 农历）每帧都算一次，而农历要 new Date(字符串) 解析 —— 60 帧下纯浪费。
    //   日期一分钟内不会变，缓存 60 秒即可；图鉴打开时显示的字一模一样。
    var jieqiClockCache = null;
    var jieqiClockCacheAt = 0;
    function jieqiClockView() {
      var _t = nowMs();
      if (jieqiClockCache && _t - jieqiClockCacheAt < 60000) return jieqiClockCache;
      jieqiClockCacheAt = _t;
      jieqiClockCache = {
        gregorian: jieqiGregorianText(),
        lunar: jieqiLunarText(),
        term: (jieqiTodayInfo && jieqiTodayInfo.name) || '',
        nextName: (jieqiTodayInfo && jieqiTodayInfo.nextName) || '',
        days: (jieqiTodayInfo && jieqiTodayInfo.days) || 0
      };
      return jieqiClockCache;
    }
    function jieqiGridInfo() {
      var gw = VIEW_W - JIEQI_GRID.gx * 2;
      var gh = VIEW_H - JIEQI_GRID.gy - JIEQI_GRID_NOTE_SPACE;
      return {
        cols: JIEQI_GRID.cols, rows: JIEQI_GRID.rows,
        gx: JIEQI_GRID.gx, gy: JIEQI_GRID.gy, gap: JIEQI_GRID.gap,
        gw: gw, gh: gh,
        noteY: VIEW_H - JIEQI_GRID_NOTE_SPACE / 2,
        cw: (gw - JIEQI_GRID.gap * (JIEQI_GRID.cols - 1)) / JIEQI_GRID.cols,
        ch: (gh - JIEQI_GRID.gap * (JIEQI_GRID.rows - 1)) / JIEQI_GRID.rows
      };
    }
    function jieqiCellRect(i) {
      var G = jieqiGridInfo();
      var r = Math.floor(i / G.cols), c = i % G.cols;
      return { x: G.gx + c * (G.cw + G.gap), y: G.gy + r * (G.ch + G.gap), w: G.cw, h: G.ch };
    }
    function jieqiHitCell(px, py) {
      for (var i = 0; i < 24; i++) {
        var R = jieqiCellRect(i);
        if (px >= R.x && px <= R.x + R.w && py >= R.y && py <= R.y + R.h) return i;
      }
      return -1;
    }
    // [v169] 过渡期（pageT 0.55~0.999）节气网格仍部分可见：判断屏幕点是否落在一张「可见」的节气卡上。
    //   命中就让点击走节气分支（弹相片 / 10 颗番薯解锁窗），别被美食相册分支吞掉。
    //   渲染层 drawJieqiOverlay 把节气网格 translate(0,-pt*VIEW_H)，故屏幕 py 对应原始 py+pt*VIEW_H。
    //   pt>=0.999 时渲染层只画美食相册、节气网格不绘制，此时必须返回 false（让相册页正常吃点击）。
    function jieqiGridCardVisibleHit(px, py) {
      if (!jieqiOpened || jieqiMode !== 'view' || jieqiPhase !== 'viewGrid') return false;
      var pt = jieqiFood.active ? Math.max(0, Math.min(1, Number(jieqiFood.pageT) || 0)) : 0;
      if (pt >= 0.999) return false;
      var off = pt * VIEW_H;
      var idx = jieqiHitCell(px, py + off);
      if (idx < 0) return false;
      var R = jieqiCellRect(idx);
      var sy = R.y - off;              // 卡片在屏幕上的 y
      return (sy + R.h) > 0 && sy < VIEW_H;  // 仍有一部分在屏幕内
    }
    // [v115] 生成下发渲染层的美食相册快照（含城市贴图资产/点亮状态/介绍）。
    var jieqiFoodTitleAssets = null;
    function jieqiFoodEnsureTitleAssets() {
      if (jieqiFoodTitleAssets) return jieqiFoodTitleAssets;
      var out = Object.create(null);
      var cities = (foodAlbumData && foodAlbumData.CITIES) || [];
      for (var i = 0; i < cities.length; i++) {
        var c = cities[i];
        out[c.slug] = makeOnDemandImageAsset('stage_intro/title_' + c.slug + '.png');
      }
      jieqiFoodTitleAssets = out;
      return out;
    }
    function jieqiFoodSnapshot() {
      var cities = (foodAlbumData && foodAlbumData.CITIES) || [];
      var foods = (foodAlbumData && foodAlbumData.FOODS) || {};
      var titles = jieqiFoodEnsureTitleAssets();
      if (jieqiPkgReady) { var ts = titles; Object.keys(ts).forEach(function (k) { startImageAsset(ts[k], false); }); }
      var cityOut = [];
      for (var i = 0; i < cities.length; i++) {
        var c = cities[i];
        var foodOut = [];
        for (var j = 0; j < c.foods.length; j++) {
          var kind = c.foods[j];
          var fi = foods[kind] || {};
          var lib = FOOD_LIBRARY[kind] || {};
          var owned = foodEatenHas(kind);
          var asset = foodAssetFor(kind);
          foodOut.push({
            kind: kind,
            label: fi.label || lib.label || kind,
            box: fi.box || null,
            desc: fi.desc || ['', ''],
            owned: owned,
            asset: owned ? asset : null,
            gray: owned ? null : foodGrayFor(kind, 152, asset, fi.box || null)
          });
        }
        cityOut.push({ name: c.name, en: c.en, note: c.note || '', titleAsset: titles[c.slug] || null, textTitle: !!c.textTitle, foods: foodOut });  // [v126] textTitle 透传
      }
      var L = foodAlbumLayout();
      var selItem = (jieqiFood.sel >= 0 && jieqiFood.sel < L.items.length) ? L.items[jieqiFood.sel] : null;
      var selInfo = null;
      if (selItem) {
        var sf = foods[selItem.kind] || {};
        var sl = FOOD_LIBRARY[selItem.kind] || {};
        selInfo = { kind: selItem.kind, label: sf.label || sl.label || selItem.kind, box: sf.box || null, desc: sf.desc || ['', ''], owned: foodEatenHas(selItem.kind),
                    asset: foodAssetFor(selItem.kind),
                    gray: foodEatenHas(selItem.kind) ? null : foodGrayFor(selItem.kind, 320, foodAssetFor(selItem.kind), sf.box || null) };
      }
      jieqiFoodZoomTick();  // [v278] 每帧快照前先收尾 close 动画
      return { active: jieqiFood.active, scrollY: jieqiFood.scrollY, maxScroll: jieqiFood.maxScroll,
               sel: jieqiFood.sel, tilt: jieqiFood.tilt, layout: L, cities: cityOut, selInfo: selInfo,
               zoomAnim: jieqiFood.zoomAnim,  // [v278] 放大/收回动画状态（渲染层插值用）
               autoTriggered: jieqiFood.autoTriggered, autoHold: jieqiFood.autoHold, enterK: jieqiFood.enterK,
               foodFont: ensureFoodBrushFont(), sealOwned: foodSealAsset(true), sealNone: foodSealAsset(false),
               patternAsset: foodPattern(),  // [v174] 背景白色剪影纹样 tile
               flinging: jieqiFood.flinging, vel: jieqiFood.vel, pageT: jieqiFood.pageT,  // [v118] 0=节气页 1=相册页
               autoPhase: jieqiFood.autoPhase, autoDone: jieqiFood.autoDone, autoFirst: jieqiFood.autoFirst };  // [v143]
    }
    // [v257] 城市相册快照：10 城横版卡片（到达该城即彩色；未解锁＝黑白灰度图+金锁）。
    function cityAlbumSnapshot() {
      jieqiFoodZoomTick();  // [v278] 每帧快照前先收尾 close 动画
      var cards = (cityAlbumData && cityAlbumData.CITY_CARDS) || [];
      var out = [];
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i];
        // [v311] 优先用 cityId（= slug）解析真实索引；stageIdx 只作老数据兜底。
        var _cid = String(c.cityId || c.slug || '');
        var _idx = stageIndexForCityId(_cid);
        if (_idx < 0) _idx = Number(c.stageIdx) || 0;
        var owned = cityUnlocked(_idx);
        var asset = cityAssetFor(c.slug);
        if (jieqiPkgReady && asset) startImageAsset(asset, false);
        out.push({
          name: c.name, en: c.en, slug: c.slug, crop: c.crop, intro: c.intro || [], stageIdx: _idx, cityId: _cid,
          // [v281] 网格卡方形画面区专用裁切/灰度（杭州超宽主 crop 在方形区会成细条）；放大相片仍用主 crop/gray。
          gridCrop: c.gridCrop || null,
          owned: owned,
          asset: owned ? asset : null,
          // [v278] 用户定案改回「未解锁＝黑白图」：恢复 crop 灰度小图（cityGrayFor 已按 crop 裁好整张），金锁保留。
          gray: owned ? null : cityGrayFor(c.slug, c.crop, 360),
          gridGray: owned ? null : (c.gridCrop ? cityGrayFor(c.slug, c.gridCrop, 360) : null)
        });
      }
      var selInfo = (jieqiFood.citySel >= 0 && jieqiFood.citySel < out.length) ? out[jieqiFood.citySel] : null;
      return { cards: out, sel: jieqiFood.citySel, tilt: jieqiFood.cityTilt, selInfo: selInfo,
               zoomAnim: jieqiFood.zoomAnim,  // [v278] 放大/收回动画状态（渲染层插值用）
               grid: cityGridInfo(), pageTop: 0, pageH: CITY_PAGE_H,
               contentH: cityGridInfo().gy + cityGridInfo().rows * (cityGridInfo().ch + cityGridInfo().gap) };
    }
    // ===== [v115] 美食相册：几何布局 / 进入退出 / 滚动 / 命中 =====
    var FOOD_GRID = { gx: 30, top: 128, cell: 76, gap: 10, labelH: 30, cityHeadH: 96, cityGap: 18 };
    var FOOD_TITLE_H = 60;    // [v116] 城市名缩到原 1/2（原贴图约 118px → 60px）
    // [v257] 长卷顶部预留一屏给「城市相册」（第2页），美食相册整体下移一屏（第3页）。
    var CITY_PAGE_H = VIEW_H;  // [v285] 初始兜底值；cityGridInfo 定义后按网格实际底沿重算（见 CITY_GRID 下方）
    var FOOD_PAGE_TITLE_H = 120;  // [v289 用户] 150→120：「美食相册」标题与第一个城市（森林/农村）间隔太多，网格整体上提 30px（渲染层同值）
    function foodCityRowCount(n) { return Math.min(FOOD_GRID.cell && 6, n); }
    function foodAlbumLayout() {
      var cities = (foodAlbumData && foodAlbumData.CITIES) || [];
      var innerW = VIEW_W - FOOD_GRID.gx * 2;
      var cols = 6;
      var cell = Math.min(FOOD_GRID.cell, Math.floor((innerW - FOOD_GRID.gap * (cols - 1)) / cols));
      var cityPageOffset = (typeof CITY_PAGE_H === 'number') ? CITY_PAGE_H : VIEW_H; // [v257] 仿真桩未注入常量时兜底
      // [v258] 美食相册紧接城市页（页间不留空）：城市网格已自适应铺满第2页。
      // [v278] 「美食相册」标题印进长卷交界（用户方案B）：美食页顶预留标题块，命中几何与渲染同源。
      //        typeof 兜底与 cityPageOffset 同款：仿真沙盒未注入常量时取 110。
      var y = cityPageOffset + ((typeof FOOD_PAGE_TITLE_H === 'number') ? FOOD_PAGE_TITLE_H : 120);
      var items = []; // 扁平化的格子命中信息：{x,y,w,h,ci,fi,cityIdx,foodIdx,kind}
      for (var ci = 0; ci < cities.length; ci++) {
        y += FOOD_GRID.cityHeadH;
        var foods = cities[ci].foods || [];
        for (var fi = 0; fi < foods.length; fi++) {
          var col = fi % cols;
          var row = Math.floor(fi / cols);
          var rowN = Math.min(cols, foods.length - row * cols);
          var rowW = rowN * cell + (rowN - 1) * FOOD_GRID.gap;
          var x = Math.floor((VIEW_W - rowW) / 2) + col * (cell + FOOD_GRID.gap);  // [v116] 每行居中（不足6个也居中）
          var yy = y + row * (cell + FOOD_GRID.labelH + FOOD_GRID.gap);
          items.push({ x: x, y: yy, w: cell, h: cell + FOOD_GRID.labelH, ci: ci, fi: fi, kind: foods[fi] });
        }
        var rowsN = Math.ceil(foods.length / cols);
        y += rowsN * (cell + FOOD_GRID.labelH + FOOD_GRID.gap) + FOOD_GRID.cityGap;
      }
      // [v146] 末尾「下一个城市 / 敬请期待」落款区：毛笔字 38px(y+34) + 小字 15px(y+76) + 底部留白，
      //   留 150px 使落款滑到底时落在屏幕 844/886，与底部固定提示（934）拉开距离。
      var contentH = y + 150;
      return { cell: cell, cols: cols, items: items, contentH: contentH, gx: FOOD_GRID.gx };
    }
    function jieqiFoodEnter(auto) {
      if (jieqiMode !== 'view') return false;
      // [v278] 节气照片打开态也允许进入长卷：用户点开相片后可直接上下滑，照片随页面位移、
      //        出框时由 jieqiFoodScroll 的出框判定触发缩回动画（对齐城市/美食相册规则）。
      if (jieqiPhase !== 'viewGrid' && jieqiPhase !== 'viewPhoto' && jieqiPhase !== 'viewPhotoIn' && jieqiPhase !== 'viewPhotoOut') return false;
      if (jieqiFood.active) return false;
      jieqiFood.active = true; jieqiFood.scrollY = 0; jieqiFood.sel = -1; jieqiFood.justEntered = nowMs(); jieqiFood.autoTriggered = true;
      jieqiFood.vel = 0; jieqiFood.flinging = false; jieqiFood.dragging = false; jieqiFood.lastMoveT = 0;
      jieqiFood.enterK = auto ? 0 : 1; // 自动触发时从下方平滑滑入
      jieqiFood.pageT = 0; // [v118] 两种进入都从节气页起步：自动由 enterK 推进，手动由手势推
      var L = foodAlbumLayout(); jieqiFood.maxScroll = Math.max(0, L.contentH - VIEW_H);
      return true;
    }
    function jieqiFoodExit() {
      if (!jieqiFood.active) return false;
      jieqiFood.active = false; jieqiFood.sel = -1; jieqiFood.scrollY = 0;
      jieqiFood.vel = 0; jieqiFood.flinging = false; jieqiFood.dragging = false;
      jieqiFood.pageT = 0; // [v118]
      return true;
    }
    // ===== [v143] 自动导览：相片等音乐播完 → 长卷滑入相册 → 匀速滑到底 → 停 0.8s 收回 [v152] =====
    // 只在「首次相片展示完」与「第二次网格翻完」两个点启动；中途用户一碰屏幕就让出控制权。
    function jieqiTourEase(u) {
      // 前后各 12% 缓入缓出，中段严格匀速——避免 cubic 中段过快看不清像素图。
      var t = Math.max(0, Math.min(1, Number(u) || 0)), r = 0.12, d = 1 - r;
      if (t < r) return (t * t) / (2 * r * d);
      if (t > 1 - r) return 1 - ((1 - t) * (1 - t)) / (2 * r * d);
      return (r / 2 + (t - r)) / d;
    }
    function jieqiAutoTourBegin(first) {
      if (!jieqiOpened || jieqiPhase !== 'viewGrid' || jieqiFood.active) return false;
      if (!jieqiFoodEnter(true)) return false;
      jieqiFood.autoPhase = 'slide';
      jieqiFood.autoT = 0;
      jieqiFood.autoFirst = !!first;
      jieqiFood.autoDone = false;
      jieqiFood.autoHold = 0;
      return true;
    }
    function jieqiAutoTourCancel() {
      // [v170] 状态自愈：相片阶段却已无选中格号＝历史死路残留（相片状态被导览取消逻辑错清），
      //   直接落回网格，保证这一拍点按/上下滑都重新可用。
      if (jieqiMode === 'view' && jieqiSelected < 0
        && (jieqiPhase === 'viewPhoto' || jieqiPhase === 'viewPhotoIn' || jieqiPhase === 'viewPhotoOut')) {
        jieqiPhase = 'viewGrid'; jieqiPhaseT = 0; jieqiPhotoK = 0; jieqiPhotoAutoClosing = false;
      }
      // [v170] 只掐「正在跑的导览 / 自动收片」：第二次打开后手动点开的相片必须交给
      //   jieqiPhotoClose 按 0.3s 动画正常收回。v169 这里无条件清 jieqiSelected/jieqiPhotoK，
      //   手动相片下一次按下就被抽掉状态但 phase 还停在 viewPhoto，图鉴彻底卡死（点不开也划不动）。
      if (!jieqiFood.autoPhase && !jieqiPhotoAutoClosing) return false;
      // [v156] 触摸打断：相片不再由导览收回，直接清掉，避免停在半开状态。
      jieqiPhotoAutoClosing = false;
      jieqiSecondAutoPhoto = false; // [v159] 上滑打断＝交还手动浏览，不再自动下滑
      jieqiTourAfterPhotoClose = false;
      jieqiSelected = -1;
      jieqiPhotoK = 0;
      jieqiFood.autoPhase = '';
      jieqiFood.autoT = 0;
      jieqiFood.autoDone = true;   // 本次不再自动收回，交还用户手动浏览
      return true;
    }
    function jieqiAutoTourUpdate(dt) {
      var d = Math.max(0, Math.min(0.1, Number(dt) || 0));
      jieqiFood.autoT += d;
      if (jieqiFood.autoPhase === 'slide') {
        // [v162] 首次与第二次分开：首次相片先收净(0.72s)→再停 1 秒→才起步下滑（用户嫌同拍起步太早）；
        //   第二次（点相片收起）保持原样：收净当帧即下滑。
        if (jieqiPhotoAutoClosing) {
          jieqiPhotoK = Math.max(0, 1 - jieqiFood.autoT / JIEQI_PHOTO_AUTO_CLOSE_SEC);
          if (jieqiPhotoK <= 0) {
            jieqiPhotoK = 0; jieqiSelected = -1; jieqiPhotoAutoClosing = false;
            jieqiFood.autoHold = 0;   // 相片刚收净，起算「收净后再停 1 秒」
          }
        }
        var canSlide = true;
        if (jieqiFood.autoFirst) {
          if (jieqiPhotoAutoClosing) canSlide = false;               // 相片还在收，不动长卷
          else if (jieqiFood.autoHold < JIEQI_FIRST_PHOTO_POST_HOLD_SEC) {
            jieqiFood.autoHold += d;
            canSlide = false;                                        // 收净后再停满 1 秒
          }
        }
        if (canSlide) {
          jieqiFood.enterK = Math.min(1, jieqiFood.enterK + d / JIEQI_FOOD_SLIDE_SEC);
          var ek = jieqiFood.enterK;
          jieqiFood.pageT = ek < 0.5 ? 4 * ek * ek * ek : 1 - Math.pow(-2 * ek + 2, 3) / 2;
          jieqiFood.scrollY = 0;
          if (ek >= 1) { jieqiFood.pageT = 1; jieqiFood.autoPhase = 'scroll'; jieqiFood.autoT = 0; }
        }
      } else if (jieqiFood.autoPhase === 'scroll') {
        var p = jieqiTourEase(jieqiFood.autoT / JIEQI_FOOD_SCROLL_SEC);
        jieqiFood.scrollY = Math.max(0, Math.min(jieqiFood.maxScroll, p * jieqiFood.maxScroll));
        if (jieqiFood.autoT >= JIEQI_FOOD_SCROLL_SEC) {
          jieqiFood.scrollY = jieqiFood.maxScroll;
          jieqiFood.autoPhase = 'bottom';
          jieqiFood.autoT = 0;
        }
      } else if (jieqiFood.autoPhase === 'bottom') {
        if (jieqiFood.autoT >= JIEQI_FOOD_BOTTOM_HOLD_SEC) {
          jieqiFood.autoPhase = '';
          jieqiFood.autoDone = true;
          jieqiBeginClose();   // 收回图鉴 → 首页
        }
      }
    }
    function jieqiFoodScroll(dy, fromInertia) {
      if (!jieqiFood.active) return;
      if (!fromInertia) {
        var _t = nowMs();
        var _dt = Math.max(8, Math.min(80, _t - (jieqiFood.lastMoveT || _t)));
        var _inst = dy * 1000 / _dt;  // px/s
        jieqiFood.vel = jieqiFood.vel * 0.45 + _inst * 0.55;  // 低通平滑，避免抖动
        jieqiFood.lastMoveT = _t;
      }
      // [v118] 同一竖版长卷：上滑先推 pageT(节气→相册)，pageT 满 1 才滚相册内部；
      //        下滑先滚相册内部到顶，scrollY=0 后再推 pageT 回节气。顶部不再「退出相册」跳变。
      var ns = jieqiFood.scrollY + dy;
      if (dy > 0 && jieqiFood.pageT < 1) {
        var need = (1 - jieqiFood.pageT) * VIEW_H;
        var step = Math.min(dy, need);
        jieqiFood.pageT = Math.min(1, jieqiFood.pageT + step / VIEW_H);
        ns = jieqiFood.scrollY + (dy - step);
      }
      if (ns < 0) {
        jieqiFood.pageT = Math.max(0, jieqiFood.pageT + ns / VIEW_H);
        ns = 0;
      }
      if (ns > jieqiFood.maxScroll + 40) ns = jieqiFood.maxScroll + 40;
      jieqiFood.scrollY = ns;
      // [v278] 用户实测：城市相册放大态下继续滚动，滑到美食页后大相片仍悬在屏幕中央。
      //   定案：放大态一旦「画面中心离开城市页」（向下滑进美食页 / 向上退回节气页），立即自动收回，
      //   相片缩回卡片原位（citySel=-1，渲染层不再画大相片）。手动与惯性滚动共用本入口，一处覆盖。
      // [v278→v278] 放大态滚动自动收回，改为**动画缩小收回**（用户定案）：不再瞬间消失。
      //   城市：画面中心离开城市页即触发；美食：照片卡片滚出可视范围即触发（新增，用户规则覆盖"各种照片"）。
      //   触发时记录 close 动画（rect=卡片当前屏幕位置），动画走完由 jieqiFoodZoomTick 清空放大态。
      if ((!jieqiFood.zoomAnim || jieqiFood.zoomAnim.mode !== 'close')) {
        if (jieqiFood.citySel >= 0 &&
            (jieqiFood.scrollY + VIEW_H / 2 > CITY_PAGE_H || jieqiFood.pageT < 0.9)) {
          jieqiFood.zoomAnim = { mode: 'close', t0: nowMs(), dur: 240, rect: cityCardScreenRect(jieqiFood.citySel) };
        } else if (jieqiFood.sel >= 0) {
          var _it = foodAlbumLayout().items[jieqiFood.sel];
          if (_it) {
            var _sy0 = longToScreenY(_it.y), _sy1 = _sy0 + _it.h;
            if (_sy1 < 0 || _sy0 > VIEW_H) {  // 卡片整体滚出可视范围
              jieqiFood.zoomAnim = { mode: 'close', t0: nowMs(), dur: 240, rect: foodItemScreenRect(jieqiFood.sel) };
            }
          }
        }
      }
      // [v278] 节气照片出框自动缩回（用户规则，对齐城市/美食）：照片随长卷上移
      //   （渲染层 translate(0,-pageT*VIEW_H)，照片画在页面内、跟着走），全开照片
      //   底边离开屏幕顶即视为「出框」→ 走 viewPhotoOut 缩回动画（K 1→0 缩回格子原位，
      //   与点按收回同款）。手动与惯性滚动共用本入口。几何公式与 render photoScale=0.85 同源。
      if (jieqiPhase === 'viewPhoto' || jieqiPhase === 'viewPhotoIn') {
        var _ps = 0.85;
        var _pfw = Math.round((VIEW_W - 44) * _ps), _pfh = Math.round(_pfw * 428 / 760);
        var _pcap = Math.round(146 * _ps), _pot = Math.round(12 * _ps);
        var _pfy = (VIEW_H - _pfh - _pcap + _pot) / 2;
        var _pBottom = _pfy + _pfh + _pcap;   // 全开照片底边（页面内坐标）
        if (_pBottom - jieqiFood.pageT * VIEW_H < 0) {
          jieqiSecondAutoPhoto = false;       // 用户手动滑出：不接管自动导览
          jieqiTourAfterPhotoClose = false;
          jieqiPhotoAutoClosing = false;
          if (jieqiPhase === 'viewPhotoIn') {
            var _k = Number(jieqiPhotoK) || 0;
            jieqiPhase = 'viewPhotoOut';
            jieqiPhaseT = Math.max(0, (1 - _k) * JIEQI_T_PHOTO);  // 从当前缩放进度接着缩回，不跳变
          } else {
            jieqiPhase = 'viewPhotoOut'; jieqiPhaseT = 0;
          }
        }
      }
    }
    // [v278] 长卷坐标 → 屏幕坐标（与渲染层 translate(0,-scrollY+enterOffset) 同源）。
    function longToScreenY(y) { return y - jieqiFood.scrollY + (1 - jieqiFood.pageT) * VIEW_H; }
    function cityCardScreenRect(ci) {
      var cr = cityCardRects()[ci];
      return cr ? { x: cr.x, y: longToScreenY(cr.y), w: cr.w, h: cr.h } : null;
    }
    function foodItemScreenRect(i) {
      var it = foodAlbumLayout().items[i];
      return it ? { x: it.x, y: longToScreenY(it.y), w: it.w, h: it.h } : null;
    }
    // [v278] close 动画走完后清空放大态（快照每帧都会调用，见两个 snapshot 入口）。
    function jieqiFoodZoomTick() {
      var z = jieqiFood.zoomAnim;
      if (z && z.mode === 'close' && nowMs() - z.t0 >= (z.dur || 240)) {
        z.mode = '';
        jieqiFood.sel = -1; jieqiFood.tilt = 0;
        jieqiFood.citySel = -1; jieqiFood.cityTilt = 0;
      }
    }
    // [v257] 城市相册网格矩形（与渲染层同公式）：3 列 × 4 行，横版相片，占长卷顶部一屏。
    // [v258] 城市网格改成跟节气网格同款：3 列、行数随卡片数自动增加、卡片高度自适应铺满一屏（新增卡片自动往下排）。
    // [v261] noteSpace 60→24：城市页末尾「下一座城市/敬请期待」落款已移到整个图鉴（美食相册）最后一句，
    //        城市页不再留大块落款空白，卡片铺得更满、城市完直接接美食；底部只留 24px 边距。
    var CITY_GRID = { cols: 3, gx: 26, gy: 150, gap: 6, noteSpace: 24 };  // [v278] gy 170→150：城市页标题块与美食页同构（标题 80/小字 120/网格 150，三页节奏统一）
    function cityGridInfo() {
      var cards = (cityAlbumData && cityAlbumData.CITY_CARDS) || [];
      var cols = CITY_GRID.cols;
      var rows = Math.max(1, Math.ceil(cards.length / cols));
      var gw = VIEW_W - CITY_GRID.gx * 2;
      var gh = VIEW_H - CITY_GRID.gy - CITY_GRID.noteSpace;
      var cw = (gw - CITY_GRID.gap * (cols - 1)) / cols;
      // [v261] 末行不足 cols 张时居中：算这一行左边距，渲染与点击热区共用同一份 lastRowInset。
      var lastCount = cards.length - (rows - 1) * cols;
      var lastRowInset = (lastCount > 0 && lastCount < cols) ? (gw - (lastCount * cw + (lastCount - 1) * CITY_GRID.gap)) / 2 : 0;
      return {
        cols: cols, rows: rows, count: cards.length,
        gx: CITY_GRID.gx, gy: CITY_GRID.gy, gap: CITY_GRID.gap,
        gw: gw, gh: gh,
        cw: cw, lastRowInset: lastRowInset,
        // [v281 用户] 方形相册卡：ch=cw（此前 (gh-间隙)/rows≈192 拉成竖版、白区过多）。4 行方形卡总高
        //   约占 gh 的 83%，剩余留作页尾呼吸空隙；点击热区 cityCardRects 与渲染共用本函数，自动同步。
        ch: cw,
        noteY: VIEW_H - CITY_GRID.noteSpace / 2
      };
    }
    // [v285 用户] 方形卡（v281）后城市网格底≈803、页仍整屏 960 → 页尾剩约 157px 黑地，
    //   用户：「城市相册跟美食相册中间间隔太多」。城市页高收缩到「网格底 + 20px 边距」，
    //   美食页（隔断/标题/网格）随 cityPageOffset 整体上移；滚动上限 contentH 同源收缩，可达性不变。
    //   放在 cityGridInfo 定义之后重算（此时 CITY_GRID 已赋值、数据文件在头部已 require）。
    CITY_PAGE_H = (function () {
      try {
        var g = cityGridInfo();
        var _bottom = g.gy + g.rows * (g.ch + g.gap) - g.gap;   // 最后一行卡片底沿
        return Math.round(Math.max(240, Math.min(VIEW_H, _bottom + 20)));
      } catch (eCph) { return VIEW_H; }
    })();
    function cityCardRects() {
      var G = cityGridInfo();
      var cards = (cityAlbumData && cityAlbumData.CITY_CARDS) || [];
      var out = [];
      for (var i = 0; i < cards.length; i++) {
        var r = Math.floor(i / G.cols), c = i % G.cols;
        // [v261] 末行单卡居中：最后一行整行右移 lastRowInset，命中热区与画面同源。
        var inset = (r === G.rows - 1) ? (G.lastRowInset || 0) : 0;
        out.push({ x: G.gx + inset + c * (G.cw + G.gap), y: G.gy + r * (G.ch + G.gap), w: G.cw, h: G.ch });
      }
      return out;
    }
    function jieqiFoodHit(px, py) {
      if (!jieqiFood.active) return -1;
      // [v278] 收回动画进行中不拦点击（此时点卡片可直接换一张放大）；完全放大态＝整屏点击缩小。
      if ((jieqiFood.sel >= 0 || jieqiFood.citySel >= 0) &&
          (!jieqiFood.zoomAnim || jieqiFood.zoomAnim.mode !== 'close')) return -2;
      // [v263] 取消 pageT<0.55 魔法门槛：命中坐标 yy 已含 (1-pageT)*VIEW_H 过渡偏移、与渲染同源，
      //        卡片一露出可见就能正确算出热区。纯节气页(pageT≈0)时 yy<0 自然不命中，无需门槛拦截。
      var yy = py + jieqiFood.scrollY - (1 - jieqiFood.pageT) * VIEW_H;  // [v118] 过渡中相册页从下方进入
      // [v257] 城市相册页（长卷顶部一屏）：命中城市横版卡片 → 返回 1000+i（与美食格子索引区分）。
      if (yy >= 0 && yy < CITY_PAGE_H) {
        var CR = cityCardRects();
        for (var ci = 0; ci < CR.length; ci++) {
          var cr = CR[ci];
          if (px >= cr.x - 6 && px <= cr.x + cr.w + 6 && yy >= cr.y - 6 && yy <= cr.y + cr.h + 6) return 1000 + ci;
        }
        return -1;
      }
      var L = foodAlbumLayout();
      for (var i = 0; i < L.items.length; i++) {
        var it = L.items[i];
        if (px >= it.x - 6 && px <= it.x + it.w + 6 && yy >= it.y - 6 && yy <= it.y + it.h + 6) return i;
      }
      return -1;
    }
    function jieqiFoodOpen(i) {
      if (i >= 1000) { // [v257] 城市相册卡片放大
        var ci = i - 1000;
        var cards = (cityAlbumData && cityAlbumData.CITY_CARDS) || [];
        if (ci < 0 || ci >= cards.length) return;
        jieqiFood.citySel = ci;
        jieqiFood.cityTilt = (Math.random() * 2 - 1) * 0.05;
        // [v278] 放大动画：从卡片原位（点击时刻的屏幕矩形）放大飞到画面中央，角度随机（tilt 即随机角）。
        jieqiFood.zoomAnim = { mode: 'open', t0: nowMs(), dur: 240, rect: cityCardScreenRect(ci) };
        return;
      }
      var L = foodAlbumLayout();
      if (i < 0 || i >= L.items.length) return;
      jieqiFood.sel = i;
      jieqiFood.tilt = (Math.random() * 2 - 1) * 0.085; // 随机角度 ±约5°
      jieqiFood.zoomAnim = { mode: 'open', t0: nowMs(), dur: 240, rect: foodItemScreenRect(i) };  // [v278]
    }
    // [v278] 点按收回也走缩小动画：照片缩回卡片此刻所在屏幕位置，走完由 jieqiFoodZoomTick 清空。
    function jieqiFoodClose() {
      var rect = null;
      if (jieqiFood.citySel >= 0) rect = cityCardScreenRect(jieqiFood.citySel);
      else if (jieqiFood.sel >= 0) rect = foodItemScreenRect(jieqiFood.sel);
      jieqiFood.zoomAnim = { mode: 'close', t0: nowMs(), dur: 240, rect: rect };
    }
    // 观赏模式每张照片写的是该节气自己的「距下一节气」信息。
    function jieqiInfoForTerm(term) {
      try {
        var nodes = jieqiNodes(new Date().getFullYear()), i, pick = -1;
        for (i = 0; i < nodes.length; i++) if (nodes[i].term === term && nodes[i].t <= Date.now()) pick = i;
        if (pick < 0) for (i = 0; i < nodes.length; i++) if (nodes[i].term === term) { pick = i; break; }
        if (pick < 0) return { term: term, name: JIEQI_TERMS[term - 1] || '', days: 0, nextName: '' };
        var cur = nodes[pick], next = nodes[pick + 1];
        if (!next) next = jieqiNodes(new Date().getFullYear() + 1)[0];
        var a = new Date(cur.t), b = new Date(next.t);
        var d0 = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
        var d1 = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
        return { term: term, name: JIEQI_TERMS[term - 1] || '', days: Math.max(0, Math.round((d1 - d0) / 86400000)), nextName: JIEQI_TERMS[next.term - 1] || '' };
      } catch (e) { return { term: term, name: JIEQI_TERMS[term - 1] || '', days: 0, nextName: '' }; }
    }
    var jieqiPhotoInfoCache = { key: '', info: null };
    function jieqiPhotoInfoForSelected() {
      if (jieqiSelected < 0) return jieqiTodayInfo;
      var key = jieqiSelected + '_' + new Date().toDateString();
      if (jieqiPhotoInfoCache.key !== key) jieqiPhotoInfoCache = { key: key, info: jieqiInfoForTerm(jieqiSelected + 1) };
      return jieqiPhotoInfoCache.info;
    }
    // [2026-12-08 用户] 图鉴标题「二十四节气」换成「阿里妈妈东方大楷」。
    //   小游戏没有 CSS 字体栈，唯一入口是 wx.loadFont(包内路径) → 返回 family 名 → 再拼进 ctx.font。
    //   [v110] 两个致命细节，v109 就是栽在这两处（真机标题还是黑体）：
    //     ① **字体必须放主包**。v109 放在 res_ui 分包里，wx.loadFont 对分包路径不可靠
    //        （分包未下载完/路径解析不到都会静默失败），现在挪到主包根 `fonts/jieqi_title.ttf`；
    //     ② **family 名带空格必须加引号**。loadFont 返回的是 "Alimama DongFangDaKai"，
    //        拼成 `32px Alimama DongFangDaKai` 在部分渲染层解析失败 → 静默回落默认字体。
    //        渲染层现在统一写成 `32px "Alimama DongFangDaKai"`。
    //   原字库 5.22MB 放不进包，已用 pyftsubset 裁到 **10.7KB**（29 字形：二十四节气图鉴 阿蜥的美食相册 0-9 · /）。
    //   加载不成功就回空串，渲染层用 UI_FONT，标题不会消失；每次点开图鉴都会再试一次（最多 5 次）。
    var JIEQI_TITLE_FONT_PATH = 'fonts/jieqi_title.ttf';
    var jieqiTitleFont = '';
    var jieqiTitleFontTries = 0;
    function ensureJieqiTitleFont() {
      if (jieqiTitleFont) return jieqiTitleFont;
      if (jieqiTitleFontTries >= 5) return '';
      if (typeof wx === 'undefined' || typeof wx.loadFont !== 'function') { jieqiTitleFontTries = 5; return ''; }
      jieqiTitleFontTries++;
      try {
        var fam = wx.loadFont(JIEQI_TITLE_FONT_PATH);
        if (fam && typeof fam === 'string') jieqiTitleFont = fam;
        else if (fam) jieqiTitleFont = String(fam);
      } catch (eLoadTitleFont) {}
      try {
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__jieqiTitleFontDiag = {
            path: JIEQI_TITLE_FONT_PATH, tries: jieqiTitleFontTries,
            family: jieqiTitleFont, ok: !!jieqiTitleFont
          };
        }
        if (typeof console !== 'undefined' && console.log) {
          console.log('[jieqi] loadFont ' + JIEQI_TITLE_FONT_PATH + ' → ' + (jieqiTitleFont || '(fail, tries=' + jieqiTitleFontTries + ')'));
        }
      } catch (eDiagFont) {}
      return jieqiTitleFont;
    }

    // [v123] 美食相册专用毛笔字库：东方大楷全字子集（42 种食物名+介绍+章面），主包内加载。
    var FOOD_BRUSH_FONT_PATH = 'fonts/food_brush.ttf';
    var foodBrushFont = '';
    var foodBrushFontTries = 0;
    function ensureFoodBrushFont() {
      if (foodBrushFont) return foodBrushFont;
      if (foodBrushFontTries >= 5) return '';
      if (typeof wx === 'undefined' || typeof wx.loadFont !== 'function') { foodBrushFontTries = 5; return ''; }
      foodBrushFontTries++;
      try {
        var fam = wx.loadFont(FOOD_BRUSH_FONT_PATH);
        if (fam && typeof fam === 'string') foodBrushFont = fam;
        else if (fam) foodBrushFont = String(fam);
      } catch (eLoadFoodFont) {}
      try {
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__foodBrushFontDiag = { path: FOOD_BRUSH_FONT_PATH, tries: foodBrushFontTries, family: foodBrushFont, ok: !!foodBrushFont };
        }
      } catch (eFoodFontDiag) {}
      return foodBrushFont;
    }

    function jieqiOpen(isAuto, deferHeavy) {
      // 首次（本会话第一次打开且 autoPending 未消费）跑「跑马灯+翻牌+本日相框」展示；
      // 之后进观赏模式：同样飞入+翻牌，[v161] 翻完也**必弹今日节气相片**，收起后必自动下滑看美食相册。
      // 退出方式：**只有右上角 ✕**（用户 2026-12-07 最终定案，点空白不再关页面）。
      // 打开过程中（含首次跑马灯）任何点按＝快进到 24 张全开（jieqiFastForwardGrid），绝不收回。
      // [v206] 点击「慢 3~5 秒」根治：旧版把三次云端调用、wx.loadFont 同步字体加载、24 张图预热、
      //   InnerAudioContext 创建全压在点击这一帧的同步路径里，真机上任一项（字体解析/云首连）卡住，
      //   这一帧就出不来 → 用户觉得「点了没反应、等好几秒才弹」。现在点击只做纯状态切换（微秒级），
      //   下一帧就能画 enter 动画；重活收进 heavy() 用 setTimeout 挪到下一拍，不再阻塞界面弹出。
      //   deferHeavy 为真（手动点图鉴入口）才拆开；自动/验收路径不传 → 同步执行，行为与旧版一致。
      var first = !!isAuto || (jieqiAutoPending && !jieqiEverOpened);
      jieqiEverOpened = true;
      jieqiMode = first ? 'show' : 'view';
      if (first) jieqiAutoPending = false;
      jieqiOpened = true;
      jieqiHintActive = false; // 用户已点图鉴，引导气泡不再出现
      jieqiPhase = 'enter';
      jieqiPhaseT = 0;
      jieqiSweepIndex = 0;
      jieqiSelected = -1;
      jieqiZoom = 1;
      jieqiPhotoK = 0;
      jieqiPhotoAutoClosing = false; // [v156]
      jieqiSecondAutoPhoto = false; // [v159] 新一次打开，清掉上一次的「自动相片等点击」状态
      jieqiTourAfterPhotoClose = false; // [v159]
      jieqiFoodReset(); // [v115]
      jieqiTodayInfo = jieqiToday();
      jieqiTilt = (Math.random() * 2 - 1) * 0.052; // ±3° 内，有时左歪有时右歪
      try { playUiClickSound && playUiClickSound(); } catch (eSound) {}
      // [v206] 重活（云对账 / 字体加载 / 图片预热 / 音乐）全部收进这里，绝不放在点击同步路径。
      //   真机上 wx.loadFont 首次解析字体、wx.cloud.callFunction 首次建连都可能耗几百毫秒到数秒，
      //   放在点击当帧会拖住界面弹出；挪到下一拍后，enter 动画当帧即可渲染。
      //   对账回包仍会 jieqiMergeOwned 合并彩色、字体渲染层按需再试，功能与时序语义完全不变。
      function jieqiOpenHeavy() {
        // [2026-12-08] 在某个节气的日期窗口内打开了图鉴 → 该节气免费收录成彩色（永久保留）；
        //   顺手补报断网期间没发出去的收录请求（collect 幂等，重复发无副作用）。
        try {
          jieqiUnlockReset();
          jieqiMarkCollected(jieqiTodayInfo && jieqiTodayInfo.term);
          jieqiFlushCollectPending();
          jieqiRefreshOwnedFromCloud(); // [v200] 对齐云端 own
        } catch (eCollectOpen) {}
        ensureJieqiTitleFont(); // 标题字体（东方大楷子集）：挪到后台帧，加载成败下一次渲染即生效
        if (jieqiPkgReady) jieqiStartImages();
        if (first) jieqiMusicStart(); else jieqiViewMusicStart();
        try {
          if (typeof GameGlobal !== 'undefined') {
            GameGlobal.__jieqiOpenPerfDiag = GameGlobal.__jieqiOpenPerfDiag || {};
            GameGlobal.__jieqiOpenPerfDiag.heavyAt = Date.now();
          }
        } catch (ePerfDiag) {}
      }
      if (deferHeavy && typeof setTimeout === 'function') setTimeout(jieqiOpenHeavy, 0);
      else jieqiOpenHeavy();
    }
    // 右上角 ✕ 热区：坐标固定在 core，不依赖渲染层每帧注册的 uiHotspots（热区刷新延迟曾导致点不到）。
    // 半径放大到 46，且对齐渲染绘制点 (VIEW_W-42, 68)。
    // 右上角 ✕ 热区（jieqiClosePos）：用户定案放右上角——跑马灯横杠(0..34)下方、
    // 标题右侧空白处 (VIEW_W-34, 56)，尺寸缩小（r=20 视觉/34 热区），不压网格(gy=126 起)。
    var jieqiClosePosCache = null;
    function jieqiClosePos() {
      // (VIEW_W-34, 68)：到跑马灯横杠(0..34)的间隙 = 到右边屏幕的间隙 = 各 14px，对称（用户 2026-12-07 定案）。
      if (!jieqiClosePosCache) jieqiClosePosCache = { x: VIEW_W - 34, y: 68 };
      return jieqiClosePosCache;
    }
    function jieqiCloseHitNow(px, py) {
      var cp = jieqiClosePos();
      return dist(Number(px) || 0, Number(py) || 0, cp.x, cp.y) <= 34;
    }
    function jieqiBeginClose() {
      if (!jieqiOpened || jieqiPhase === 'closeOut') return;
      jieqiZoomFrom = jieqiZoom;
      jieqiPhase = 'closeOut';
      jieqiPhaseT = 0;
      jieqiPhotoK = 0;
      jieqiSelected = -1;
      jieqiPhotoAutoClosing = false; // [v156]
      jieqiSecondAutoPhoto = false; // [v159] 退出图鉴清掉待下滑标记
      jieqiTourAfterPhotoClose = false;
      jieqiUnlockReset();   // 关页面时顺手收掉解锁对话框
      jieqiMusicStop();
      jieqiViewMusicStop();
      jieqiFoodReset();     // [v115] 注意：必须排在音乐停止之后，保持「关闭即停」时序断言
    }
    function jieqiFinishClose() {
      jieqiOpened = false;
      jieqiPhase = 'idle';
      jieqiPhaseT = 0;
      jieqiSelected = -1;
      jieqiZoom = 0;
      jieqiPhotoK = 0;
      jieqiPhotoAutoClosing = false; // [v156]
      jieqiSecondAutoPhoto = false; // [v159]
      jieqiTourAfterPhotoClose = false;
      jieqiFoodReset(); // [v115]
      jieqiAutoPending = false;
      jieqiUnlockReset();
      jieqiMusicStop();
      jieqiViewMusicStop();
      // [v297 云测优化] 关闭动画完全收尾后再释放图鉴大图（此刻画面已回到原场景，不存在半加载闪烁）；
      //   重开图鉴时 jieqiOpenHeavy 会按需重载，玩家无感。
      try { jieqiReleaseAlbumAssets(); } catch (eAlbumRlClose) {}
    }
    function jieqiClose() { // 立即收掉（离开首页等场景切换用，不放收回动画）
      jieqiMode = 'show';
      jieqiFinishClose();
    }
    function jieqiFastForwardGrid() {
      // [2026-12-07 用户最终定案] 打开图鉴后**任何**阶段点一下 ＝ **快进到 24 张全开**：
      //   首次跑马灯（show）和之后每次观赏（view）都一样；并且快进后统一转成观赏态，
      //   这样「点卡片放大 / 长按存相册 / 只有右上角 ✕ 能退出」在两套入口下完全一致。
      //   已经在 24 张全开、正在看某张大图、或正在收回时不再抢点按（返回 false）。
      //   退出只剩一条路：右上角 ✕。
      if (!jieqiOpened) return false;
      if (jieqiPhase === 'closeOut' || jieqiPhase === 'viewGrid'
        || jieqiPhase === 'viewPhotoIn' || jieqiPhase === 'viewPhoto' || jieqiPhase === 'viewPhotoOut') return false;
      jieqiMode = 'view';
      jieqiSweepIndex = 24;
      jieqiPhase = 'viewGrid';
      jieqiPhaseT = 0;
      jieqiSelected = -1;
      jieqiPhotoK = 0;
      jieqiZoom = 1;
      jieqiPhotoAutoClosing = false; // [v156] 手动接管，取消自动收回
      jieqiFoodReset(); // [v115]
      // [v161] 快进路径同样必弹今日节气相片，并预先挂上「收起必下滑」标记（不再需要第三下点空白）。
      //   今日节气进图鉴时已 jieqiMarkCollected，必为彩色，直接打开；后续 24 节气相册里点卡片
      //   走 onTouchEnd 的 jieqiPhotoOpen/jieqiUnlockAsk（彩色放大 / 黑白问 10 颗番薯解锁）。
      var _todayTerm = Number(jieqiTodayInfo && jieqiTodayInfo.term) || 1;
      if (_todayTerm < 1 || _todayTerm > 24) _todayTerm = 1;
      jieqiSecondAutoPhoto = true;
      jieqiTourAfterPhotoClose = true;
      jieqiPhotoOpen(_todayTerm - 1);
      return true;
    }
    function jieqiSkip() {
      // 跳过也走收回动画：画面缩回右下角图鉴，音乐立即停。
      // 仅首次「跑马灯」展示用；观赏模式的途中点按走 jieqiFastForwardGrid()。
      if (!jieqiOpened) return;
      jieqiBeginClose();
    }
    function jieqiPhotoOpen(i) {
      if (jieqiMode !== 'view' || jieqiPhase !== 'viewGrid' || i < 0 || i > 23) return;
      jieqiSelected = i;
      jieqiPhase = 'viewPhotoIn';
      jieqiPhaseT = 0;
      jieqiPhotoK = 0;
    }
    function jieqiPhotoClose() {
      if (jieqiMode !== 'view') return;
      // [v161] 今日节气相片无论怎么收起（自动弹出/手动点开今日卡），收净后必定自动下滑。
      //   其它节气的相片仍只收回网格，由点空白决定是否下滑。
      var _closeTodayTerm = Number(jieqiTodayInfo && jieqiTodayInfo.term) || 1;
      if (_closeTodayTerm < 1 || _closeTodayTerm > 24) _closeTodayTerm = 1;
      if (jieqiSecondAutoPhoto || jieqiSelected === _closeTodayTerm - 1) {
        jieqiSecondAutoPhoto = false;
        jieqiTourAfterPhotoClose = true;
      }
      // 相片还在放大过程中被点掉：从当前缩放位置接着往回收，不跳回 1 再重放（否则会闪一下）。
      if (jieqiPhase === 'viewPhotoIn') {
        jieqiPhase = 'viewPhotoOut';
        jieqiPhaseT = Math.max(0, (1 - (Number(jieqiPhotoK) || 0)) * JIEQI_T_PHOTO);
        return;
      }
      if (jieqiPhase !== 'viewPhoto') return;
      jieqiPhase = 'viewPhotoOut';
      jieqiPhaseT = 0;
    }

    // ===== [2026-12-08] 节气彩色解锁：本地镜像 / 云端收录 / 灰度渲染 / 解锁对话框 =====
    function jieqiOwnedStorageKey() { return devFreshMode() ? JIEQI_OWNED_KEY_DEV : JIEQI_OWNED_KEY; }
    function jieqiRefreshOwnedView() {
      jieqiOwnedView = jieqiOwned.slice();
      var m = {};
      for (var i = 0; i < jieqiOwnedView.length; i++) m[jieqiOwnedView[i]] = 1;
      jieqiOwnedMapView = m;
    }
    function jieqiNormalizeOwned(arr) {
      var out = [], i, v;
      if (!arr || typeof arr.length !== 'number') return out;
      for (i = 0; i < arr.length; i++) {
        v = Math.round(Number(arr[i]) || 0);
        if (v >= 1 && v <= 24 && out.indexOf(v) < 0) out.push(v);
      }
      out.sort(function(a, b) { return a - b; });
      return out;
    }
    function jieqiLoadOwned() {
      if (jieqiOwnedLoaded) return jieqiOwned;
      jieqiOwnedLoaded = true;
      try {
        var raw = wx.getStorageSync(jieqiOwnedStorageKey());
        if (Array.isArray(raw)) { jieqiOwned = jieqiNormalizeOwned(raw); jieqiRefreshOwnedView(); return jieqiOwned; }
        if (typeof raw === 'string' && raw) { jieqiOwned = jieqiNormalizeOwned(JSON.parse(raw)); jieqiRefreshOwnedView(); return jieqiOwned; }
      } catch (eLoadOwned) {}
      jieqiOwned = [];
      jieqiRefreshOwnedView();
      return jieqiOwned;
    }
    function jieqiSaveOwned() {
      try { wx.setStorageSync(jieqiOwnedStorageKey(), jieqiOwned.slice()); } catch (eSaveOwned) {}
    }
    // 合并（并集，从不删除）：本地先落盘让玩家立刻看到彩色，云端随后对齐。
    function jieqiMergeOwned(list) {
      var add = jieqiNormalizeOwned(list);
      if (!add.length) return false;
      jieqiLoadOwned();
      var changed = false;
      for (var i = 0; i < add.length; i++) {
        if (jieqiOwned.indexOf(add[i]) < 0) { jieqiOwned.push(add[i]); changed = true; }
      }
      if (changed) {
        jieqiOwned.sort(function(a, b) { return a - b; });
        jieqiSaveOwned();
        jieqiRefreshOwnedView();
      }
      return changed;
    }
    // [v224] 回滚单张节气（并集写入的唯一例外）：云端明确判定「没扣 + 不足」时撤销本地乐观解锁。
    function jieqiRemoveOwned(term) {
      term = Math.round(Number(term) || 0);
      jieqiLoadOwned();
      var idx = jieqiOwned.indexOf(term);
      if (idx < 0) return false;
      jieqiOwned.splice(idx, 1);
      jieqiSaveOwned();
      jieqiRefreshOwnedView();
      return true;
    }
    function jieqiIsOwned(term) {
      jieqiLoadOwned();
      return jieqiOwned.indexOf(Math.round(Number(term) || 0)) >= 0;
    }
    function jieqiTermName(term) { return JIEQI_TERMS[(Math.round(Number(term) || 1) - 1) % 24] || ''; }

    // 断网时的待上报队列：下次打开图鉴补报（collect 服务端幂等，重复上报无副作用）。
    function jieqiLoadCollectPending() {
      try {
        var raw = wx.getStorageSync(JIEQI_COLLECT_PENDING_KEY);
        if (Array.isArray(raw)) return jieqiNormalizeOwned(raw);
      } catch (eLoadPend) {}
      return [];
    }
    function jieqiSaveCollectPending(list) {
      try { wx.setStorageSync(JIEQI_COLLECT_PENDING_KEY, jieqiNormalizeOwned(list)); } catch (eSavePend) {}
    }
    function jieqiCollectCloud(term) {
      if (devFreshMode()) return; // 纯净沙盒：零云写入
      // [v255] 开发者工具：callFunction 同步阻塞 1~2s，且回调常被注入层 errorReport→deepSerialize
      //   自递归吞掉（现场 5317ms/5095ms 长帧、upd=0/draw=1、满屏无业务代码的爆栈）。
      //   IDE 与真机是不同 openid 台账，云端对账在 IDE 无验证价值；本地收录在 jieqiMarkCollected
      //   已先做（照常变色），这里只是静默上报，跳过不影响玩家可见功能。真机路径完全不变。
      if (isDevtools) return;
      if (!giftCloudEnabled() || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) return;
      try {
        safeCloudCall({
          name: 'account',
          data: { action: 'jieqi_unlock', mode: 'collect', term: term },
          success: function(res) {
            var p = res && res.result ? res.result : res;
            if (p && p.ok === true) {
              if (Array.isArray(p.jieqiOwned)) jieqiMergeOwned(p.jieqiOwned);
              var left = jieqiLoadCollectPending().filter(function(t) { return t !== term; });
              jieqiSaveCollectPending(left);
            }
          },
          fail: function() {}
        });
      } catch (eCollectCall) {}
    }
    function jieqiFlushCollectPending() {
      var list = jieqiLoadCollectPending();
      if (!list.length) return;
      // [v255] 开发者工具：collect 回包被注入层吞掉时 success 里的清 pending 不会执行，
      //   队列越积越多 → 每次开图鉴补发量滚雪球（「重编译正常、跑一阵又卡」的根因）。
      //   IDE 里不发云也无需补发；直接在本地清掉，真机仍照常补发。
      if (isDevtools) { jieqiSaveCollectPending([]); return; }
      for (var i = 0; i < list.length; i++) jieqiCollectCloud(list[i]);
    }
    // 免费收录：在某个节气的日期窗口内打开了图鉴 → 该节气永久变彩色。
    function jieqiMarkCollected(term) {
      term = Math.round(Number(term) || 0);
      if (!(term >= 1 && term <= 24)) return false;
      // [v255] 纯净沙盒 / 开发者工具：只做本地收录（照常变色），不写 pending、不发云。
      //   IDE 台账与真机不通，云端上报无验证价值，且这条静默写正是开图鉴长帧/爆栈的源头。
      if (devFreshMode() || isDevtools) { jieqiMergeOwned([term]); return true; }
      // 本地已有：不再重复上报（待补队列由 jieqiFlushCollectPending 统一补发），避免每次开图鉴都发一次云调用。
      if (jieqiIsOwned(term)) return false;
      jieqiMergeOwned([term]);
      jieqiSaveCollectPending(jieqiLoadCollectPending().concat([term]));
      jieqiCollectCloud(term);
      return true;
    }

    // ===== [v219 2026-12-12] 云账本统一读取层（所有「番薯/解锁」判断的唯一权威来源）=====
    // 现场复盘（v216~v218 真机反复出现）：
    //   ① wx.cloud.callFunction 的 success 回调偶发被吞，代码却拿回包当唯一真相 → 明明到账却一直等；
    //   ② 广告/购买同时并发多个云调用，通道被打满，grant_jieqi_ad 请求根本到不了云端；
    //   ③ 各处自己发 get、自己解释回包，判断逻辑散落 → 一处漏刷新就永久卡住。
    // 新原则（本次重写的核心）：
    //   ① 余额与已解锁只认「只读快照 get」——它是真机上最稳定、可验证的通道；
    //   ② 快照单飞：同一时刻只允许一个 get 在飞，其余排队复用，绝不再并发狂调；
    //   ③ 每个写操作（解锁 / 发番薯）都配一条"快照收敛"序列，用快照判结果，不靠回包。
    var jieqiSnapState = { bank: null, owned: null, at: 0 };
    var jieqiSnapRunning = false;
    var jieqiSnapWaiters = [];
    var jieqiPollTimers = [];
    var jieqiUnlockSeq = 0;

    // 单次只读 get：回调 + Promise 双通道，3s 看门狗（与全局看门狗口径一致）。
    function jieqiGetOnce(cb) {
      var done = false, wd = null;
      var finish = function (ok, p) {
        if (done) return;
        done = true;
        if (wd !== null) { try { clearTimeout(wd); } catch (eW) {} wd = null; }
        try { if (typeof cb === 'function') cb(!!ok, p || null); } catch (eCb) {}
      };
      if (!giftCloudEnabled() || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) { finish(false, null); return; }
      try {
        if (typeof setTimeout === 'function') {
          wd = setTimeout(function () { wd = null; if (!done) finish(false, null); }, 3000);
        }
      } catch (eWatch) {}
      var okRes = function (res) {
        var p = res && res.result ? res.result : res;
        finish(!!(p && p.ok === true), p);
      };
      var failRes = function () { finish(false, null); };
      try {
        var ret = safeCloudCall({
          name: 'account',
          data: { action: 'get' },
          success: okRes,
          fail: failRes,
          complete: function () {}
        });
        if (ret && typeof ret.then === 'function') {
          try { ret.then(okRes, failRes); } catch (eThen) {}
        }
      } catch (eCallGet) { finish(false, null); }
    }

    function jieqiSnapFlush(ok) {
      var ws = jieqiSnapWaiters;
      jieqiSnapWaiters = [];
      for (var i = 0; i < ws.length; i++) {
        try {
          ws[i](ok ? {
            ok: true,
            bank: Number(jieqiSnapState.bank) || 0,
            owned: (jieqiSnapState.owned || []).slice(),
            at: jieqiSnapState.at
          } : null);
        } catch (eFlush) {}
      }
    }

    // 只读快照（单飞）：已有请求在飞就排队复用结果；失败串行重试一次。
    function jieqiSnapRefresh(cb) {
      if (typeof cb === 'function') jieqiSnapWaiters.push(cb);
      if (jieqiSnapRunning) return;
      if (!giftCloudEnabled() || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) { jieqiSnapFlush(false); return; }
      jieqiSnapRunning = true;
      var tries = 0;
      var attempt = function () {
        jieqiGetOnce(function (ok, p) {
          if (!ok && tries < 1) {
            tries++;
            try {
              if (typeof setTimeout === 'function') setTimeout(attempt, 350);
              else attempt();
            } catch (eRetry) { attempt(); }
            return;
          }
          jieqiSnapRunning = false;
          if (ok && p) {
            jieqiSnapState.bank = Math.max(0, Math.round(Number(p.potatoBank) || 0));
            jieqiSnapState.owned = Array.isArray(p.jieqiOwned) ? p.jieqiOwned.slice() : [];
            jieqiSnapState.at = Date.now();
            // 快照同时回填本地账本与已解锁（只读回填，绝不写云端）。
            try { applyCloudLedger(p, { silent: true }); } catch (eLedger) {}
            try { if (Array.isArray(p.jieqiOwned)) jieqiMergeOwned(p.jieqiOwned); } catch (eMerge) {}
          }
          jieqiSnapFlush(!!(ok && p));
        });
      };
      attempt();
    }

    // 快照轮询（收敛序列）：按 delays 依次取快照，onSnap 返回 true 表示已定论、不再继续。
    function jieqiPollSnap(delays, onSnap) {
      var i = 0;
      var run = function () {
        if (i >= delays.length) { try { onSnap(null, true); } catch (eEnd) {} return; }
        var t = null;
        try {
          if (typeof setTimeout === 'function') {
            t = setTimeout(function () {
              jieqiSnapRefresh(function (snap) {
                var stop = false;
                try { stop = onSnap(snap, false); } catch (eOn) {}
                if (stop === true) return;
                i++;
                run();
              });
            }, delays[i]);
          } else { i = delays.length; }
        } catch (eSched) {}
        if (t !== null) jieqiPollTimers.push(t);
      };
      run();
    }

    // 结束当前对话期间的所有收敛定时器（关闭弹窗/重新开始都要清，避免旧序列改新弹窗）。
    function jieqiUnlockCancelConverge() {
      var timers = jieqiPollTimers || [];
      for (var i = 0; i < timers.length; i++) {
        try { if (timers[i] !== null) clearTimeout(timers[i]); } catch (eCancelPoll) {}
      }
      jieqiPollTimers = [];
      jieqiUnlockSeq++;                    // 让所有在飞的旧回调作废
    }

    // 解锁成功统一落地：回填云端权威值 → 关弹窗 → 提示 → 直接翻开这张彩色相片。
    function jieqiUnlockApplySuccess(term, p) {
      try { if (p) applyCloudLedger(p, { silent: true }); } catch (eLedgerOk) {}
      try { jieqiMergeOwned([term]); } catch (eMergeOk) {}
      jieqiUnlockDlg.active = false;
      jieqiUnlockReset();
      showToastMessage('已解锁「' + jieqiTermName(term) + '」');
      try { triggerHaptic('medium'); } catch (eHapOk) {}
      if (jieqiMode === 'view' && jieqiPhase === 'viewGrid') jieqiPhotoOpen(term - 1);
    }

    // 支付解铜：真正扣 10 颗番薯（云端原子扣减）。cb(ok, payload)
    function jieqiUnlockBuy(term, cb) {
      // [v172 2026-12-10] 解锁「卡在处理中」根治：
      //   旧版 finish() 只在 success/fail 里调，而开发者工具的 afterCallback→errorReport 递归爆栈
      //   会把云回调整个吞掉（现场：Console 红字 Maximum call stack size exceeded，云端 account
      //   在 10:25~10:37 只有 get/claim_login、零条 jieqi_unlock），busy 永不解除 → 永久「处理中」。
      //   现在：①finish 幂等（回调与超时竞速只结算一次）；②6 秒看门狗兜底；
      //   ③complete 只记录不当失败（v185）；④success 里任何一步抛错也不挡住 finish(true)。
      var settled = false, watchdog = null;
      var finish = function(ok, payload) {
        if (settled) return;                       // 回调迟到时不再覆盖已结算结果
        settled = true;
        if (watchdog !== null) { try { clearTimeout(watchdog); } catch (eClear) {} watchdog = null; }
        if (typeof cb === 'function') { try { cb(ok, payload || null); } catch (e) {} }
      };
      term = Math.round(Number(term) || 0);
      if (!(term >= 1 && term <= 24)) { finish(false, { code: 'bad_term' }); return; }
      if (jieqiIsOwned(term)) { finish(true, { alreadyOwned: true }); return; }
      if (devFreshMode()) {
        // 纯净沙盒：不碰云端、不扣分，本地直接解锁（离线也能验交互）
        jieqiMergeOwned([term]);
        finish(true, { local: true });
        return;
      }
      if (!giftCloudEnabled() || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) {
        finish(false, { code: 'offline', errMsg: 'cloud not enabled' });
        return;
      }
      // [v105] 解锁失败必须留证据：真机没有 devtools 时，「请稍后再试」这种通用文案等于什么都没说。
      //   这里把请求、原始回包、原始 fail 的错误串都记进 GameGlobal.__jieqiUnlockDiag，
      //   并把 errMsg 一路透传到对话框，让原因（云函数没上传 / 无 openid / 余额不足）当场可见。
      var diag = { at: Date.now(), req: { action: 'jieqi_unlock', mode: 'buy', term: term }, res: null, fail: '', code: '' };
      try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiUnlockDiag = diag; } catch (eUD) {}
      // [v185] 看门狗 9s→6s：success/fail 都没来就先退出「处理中」，给玩家「重试解锁」按钮；
      //   重试会先走 jieqiUnlockReconcile 查云端账本，已扣成功就直接变彩色，绝不重复扣。
      //   complete 不作为失败依据（见下），避免 complete 抢跑把成功回包丢掉。
      try {
        if (typeof setTimeout === 'function') {
          watchdog = setTimeout(function () {
            watchdog = null;
            if (settled) return;
            diag.fail = 'callback timeout(3s)';
            diag.code = 'timeout';
            try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiUnlockDiag = diag; } catch (eDiagTimeout) {}
            finish(false, { code: 'timeout', errMsg: diag.fail });
          }, 3000);
        }
      } catch (eWatchdog) {}
      // [v209] 把 success/fail 的真实处理抽成局部幂等 handler，callback 与 Promise 双通道共用。
      //   真机实测：云端 account 的 jieqi_unlock / get 都在 200ms 内成功返回（CLS 有 Response 日志），
      //   但 wx.cloud.callFunction 的 success 回调偶发被吞 → 6s 看门狗误判 timeout → 自动对账 → 回调
      //   又被吞 → 「解锁未完成 / 云端核对失败 / reconcile callback timeout」死结（用户 12-12 正式版截图）。
      //   callFunction 同时返回 Promise，两条通道谁先兑现谁结算；finish 的 settled 闸门保证只算一次，
      //   绝不重复扣费、绝不重复解锁。测试桩的 callFunction 不返回 Promise，自动跳过、行为不变。
      var handleBuyOk = function(res) {
        if (settled) return;
        var p = res && res.result ? res.result : res;
        diag.res = p || null;
        diag.code = (p && p.code) || '';
        if (!(p && p.ok === true)) diag.fail = String((p && (p.errMsg || p.error || p.message)) || 'ok=false');
        if (p && p.ok === true) {
          // [v172] 落库/合并即便抛错也不能挡住 finish：否则云端已扣、本地还卡「处理中」。
          try { applyCloudLedger(p, { silent: true }); } catch (eLedger) {}
          try {
            if (Array.isArray(p.jieqiOwned)) jieqiMergeOwned(p.jieqiOwned);
            else jieqiMergeOwned([term]);
          } catch (eMerge) {}
          finish(true, p);
        } else finish(false, p || { code: 'fail' });
      };
      var handleBuyFail = function(err) {
        if (settled) return;
        var em = (err && (err.errMsg || err.message)) || 'callFunction fail';
        diag.fail = String(em);
        // 云函数不存在时 wx 也会走 fail：原文带 FUNCTION_NOT_FOUND / -501000，
        // 以前统一映射成 offline，结果「云函数没部署」被说成「网络不给力」，误导排查方向。
        if (/FUNCTION_NOT_FOUND|-501000|function not found/i.test(em)) finish(false, { code: 'no_function', errMsg: em });
        else finish(false, { code: 'offline', errMsg: em });
      };
      try {
        var buyCallRet = safeCloudCall({
          name: 'account',
          data: { action: 'jieqi_unlock', mode: 'buy', term: term },
          success: handleBuyOk,
          fail: handleBuyFail,
          // [v185] complete 只记录，绝不当「失败」结算：现场复现 complete 先于 success 到达时，
          //   旧写法会立刻把结果钉成 timeout，后面的 success 被 settled 闸门丢掉 → 明明云端成功却显示超时。
          //   现在唯一结算口是 success / fail / 6s 看门狗；complete 只留证据。
          complete: function() {
            diag.completeAt = Date.now();
            try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiUnlockDiag = diag; } catch (eDiagComplete) {}
          }
        });
        // [v209] Promise 兜底通道：回调被吞时 Promise.then 仍能拿到云端权威结果。
        if (buyCallRet && typeof buyCallRet.then === 'function') {
          try { buyCallRet.then(handleBuyOk, handleBuyFail); } catch (eBuyThen) {}
        }
      } catch (eBuyCall) {
        diag.fail = (eBuyCall && (eBuyCall.message || eBuyCall.errMsg)) || 'throw';
        finish(false, { code: 'offline', errMsg: diag.fail });
      }
    }

    // [v185] 解锁超时后的「对账」：先问云端 get，确认有没有真的扣费成功。
    // cb(owned, payload)。绝不在这里再扣费；只有 confirm 重试才发 buys。
    function jieqiUnlockReconcile(term, cb) {
      var done = false, watchdog = null;
      var finish = function (owned, p) {
        if (done) return;
        done = true;
        if (watchdog !== null) { try { clearTimeout(watchdog); } catch (eRecClear) {} watchdog = null; }
        if (typeof cb === 'function') { try { cb(!!owned, p || null); } catch (eRecCb) {} }
      };
      term = Math.round(Number(term) || 0);
      if (!(term >= 1 && term <= 24)) { finish(false, { code: 'bad_term' }); return; }
      if (jieqiIsOwned(term)) { finish(true, { alreadyOwned: true }); return; }
      if (devFreshMode()) { finish(false, { code: 'sandbox' }); return; }
      if (!giftCloudEnabled() || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) {
        finish(false, { code: 'offline' }); return;
      }
      // [v201] 对账本身也可能被 IDE 注入层吞回调；没有看门狗会重新卡死在「正在核对云端账本…」。
      try {
        if (typeof setTimeout === 'function') {
      watchdog = setTimeout(function () {
        watchdog = null;
        finish(false, { code: 'timeout', errMsg: 'reconcile callback timeout(3s)' });
      }, 3000);
        }
      } catch (eRecWatchdog) {}
      // [v209] 同 buy：success/fail 的权威处理抽成局部幂等 handler，callback 与 Promise 双通道共用。
      //   真机上云端 get 明明 200ms 已成功返回、回调却被吞 → 死结；Promise.then 兜底拿回结果。
      var handleRecOk = function (res) {
        if (done) return;
        var p = res && res.result ? res.result : res;
        try { if (p && p.ok === true) applyCloudLedger(p, { silent: true }); } catch (eLedgerRec) {}
        var owned = !!(p && p.ok === true && Array.isArray(p.jieqiOwned)
          && p.jieqiOwned.indexOf(term) >= 0);
        if (owned) { try { jieqiMergeOwned([term]); } catch (eMergeRec) {} }
        finish(owned, p || {});
      };
      var handleRecFail = function (err) {
        if (done) return;
        finish(false, { code: 'offline', errMsg: (err && (err.errMsg || err.message)) || 'get fail' });
      };
      try {
        var recCallRet = safeCloudCall({
          name: 'account',
          data: { action: 'get' },
          success: handleRecOk,
          fail: handleRecFail,
          complete: function () { /* 只记录，不结算；由上面的 success/fail/看门狗决定 */ }
        });
        // [v209] Promise 兜底通道。
        if (recCallRet && typeof recCallRet.then === 'function') {
          try { recCallRet.then(handleRecOk, handleRecFail); } catch (eRecThen) {}
        }
      } catch (eRecCall) {
        finish(false, { code: 'offline', errMsg: (eRecCall && eRecCall.message) || 'throw' });
      }
    }

    // [v200] 每次打开图鉴主动对一次云端账本：startup 的 initGiftFromCloud 可能早于图鉴资源就绪、
    //   也可能被开发者工具的回调异常吞掉；这里补一次只读 get，成功就并集回填 jieqiOwned。
    //   注意：开发者工具模拟器与手机预览是**不同 openid 台账**，这里只同步「当前环境自己的」云端账号，
    //   不会把别人账号的节气写进来，也不改变云端任何数据（仍以服务端为准）。
    function jieqiRefreshOwnedFromCloud(cb) {
      var diag = { at: Date.now(), source: 'jieqiOpen', ok: false, owned: [], code: '', sandbox: false };
      try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiCloudSyncDiag = diag; } catch (eDiagInit) {}
      if (devFreshMode()) {
        diag.sandbox = true; diag.code = 'sandbox';
        try { if (typeof cb === 'function') cb(null); } catch (eCbSandbox) {}
        return;
      }
      // [v255] 开发者工具：只读 get 同样是同步阻塞 + 回调被吞的长帧源头。IDE 与真机不同台账，
      //   云端 owned 在 IDE 无验证价值；图鉴本地收录/本地余额已即时生效，直接本地回调即可。
      //   解锁「番薯不足」的后台校准（15911）也走这里，本地余额照常，不影响解锁功能测试。
      if (isDevtools) {
        diag.code = 'devtools-local';
        try { if (typeof cb === 'function') cb(null); } catch (eCbDevtools) {}
        return;
      }
      // [v219] 统一走单飞快照层：同一时刻只允许一个只读 get 在飞，其余排队复用。
      //   现场根因之一就是并发云调用把通道打满，导致 grant_jieqi_ad 请求根本到不了云端。
      //   余额回填由快照层统一执行（applyCloudLedger(p, { silent: true }) 在 jieqiSnapRefresh 内），
      //   已解锁合并也由快照层统一 jieqiMergeOwned，这里只负责诊断与回调透传。
      jieqiSnapRefresh(function (snap) {
        diag.ok = !!snap;
        if (snap) {
          diag.owned = (snap.owned || []).slice();
          diag.bank = snap.bank;
          try { diag.merged = jieqiOwned.slice(); } catch (eMergedDiag) {}
        } else diag.code = 'sync_fail';
        try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiCloudSyncDiag = diag; } catch (eDiagOk) {}
        try { if (typeof cb === 'function') cb(snap || null); } catch (eCbDiag) {}
      });
    }

    // ——— 灰度图：把彩色原图按亮度转成黑白（缓存 canvas，渲染层/相册共用）———
    // 为什么不用 ctx.filter='grayscale(1)'：小游戏 canvas 对 filter 支持不保证，
    // 一旦不支持就是「彩色直接漏出来」。这里走 getImageData 逐像素转，平台无关、结果确定。
    function jieqiGrayFor(idx, maxW) {
      idx = Math.round(Number(idx) || 0);
      if (!(idx >= 0 && idx <= 23)) return null;
      maxW = Math.max(64, Math.min(760, Math.round(Number(maxW) || 176)));
      var key = idx + '@' + maxW;
      if (Object.prototype.hasOwnProperty.call(jieqiGrayCache, key)) return jieqiGrayCache[key];
      var fa = jieqiAssets[idx];
      if (!fa || !fa.ready || !fa.image) return null; // 资源还没就绪：不写缓存，下一帧再试
      var img = fa.image;
      var sw = Math.round(Number(img.width) || 760) || 760;
      var sh = Math.round(Number(img.height) || 428) || 428;
      var w = Math.min(maxW, sw), h = Math.max(1, Math.round(sh * w / sw));
      var out = null;
      try {
        var cv = null;
        if (typeof wx !== 'undefined' && wx.createOffscreenCanvas) {
          try { cv = wx.createOffscreenCanvas({ type: '2d', width: w, height: h }); } catch (eOGC) { cv = null; }
        }
        if (!cv && typeof wx !== 'undefined' && wx.createCanvas) {
          try { cv = wx.createCanvas(); } catch (eGC) { cv = null; }
        }
        if (cv) {
          cv.width = w; cv.height = h;
          var c = cv.getContext('2d');
          if (c) {
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.clearRect(0, 0, w, h);
            c.drawImage(img, 0, 0, w, h);
            var id = c.getImageData(0, 0, w, h);
            var d = id && id.data;
            if (d && d.length) {
              for (var p = 0; p < d.length; p += 4) {
                // Rec.601 亮度 → 轻微提对比，避免纯灰发闷（黑白卡也要看得清画面）
                var lum = d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114;
                var v = 128 + (lum - 128) * 1.10;
                v = v < 0 ? 0 : (v > 255 ? 255 : v);
                d[p] = d[p + 1] = d[p + 2] = v;
              }
              c.putImageData(id, 0, 0);
              out = cv;
            }
          }
        }
        // 兜底：个别平台若禁用 getImageData，退一步用 canvas filter 灰度（支持就生效；
        // 不支持时等于原图，和「转不过来」的原状一样，不会更糟）。真机可用 __jieqiGrayDiag 查走的是哪条路。
        if (!out && cv) {
          try {
            cv.width = w; cv.height = h;
            var c2 = cv.getContext('2d');
            if (c2 && 'filter' in c2) {
              c2.filter = 'grayscale(1)';
              c2.drawImage(img, 0, 0, w, h);
              c2.filter = 'none';
              out = cv;
            }
          } catch (eFilterGray) { out = null; }
        }
      } catch (eGray) { out = null; }
      try {
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__jieqiGrayDiag = { mode: out ? 'ok' : 'none', size: w + 'x' + h, key: key };
        }
      } catch (eGrayDiag) {}
      jieqiGrayCache[key] = out;
      jieqiGrayKeys.push(key);
      if (jieqiGrayKeys.length > JIEQI_GRAY_MAX_KEYS) {
        var drop = jieqiGrayKeys.shift();
        if (drop !== key) { try { delete jieqiGrayCache[drop]; } catch (eDrop) {} }
      }
      return out;
    }

    // ——— 解锁对话框 ———
    function jieqiUnlockReset() {
      // [v214] 清掉后台对账定时器；try 包裹是为了让只抽本函数的单测桩也能安全调用。
      try { jieqiCancelAutoReconcile(); } catch (eCancelRec) {}
      // [v216] 清掉广告到账后台自动补发定时器（关闭弹窗即停，try 包裹兼容单测桩）。
      try { jieqiAdCancelAutoGrant(); } catch (eCancelAdGrant) {}
      // [v219] 清掉快照收敛序列（购买 / 广告到账共用），并让在飞的旧回调作废。
      try { jieqiUnlockCancelConverge(); } catch (eCancelConv) {}
      // [v222] 停掉云端任务泵（弹窗关闭即不再有等待中的云端任务）。
      try { jieqiJobStop('reset'); } catch (eJobReset) {}
      jieqiUnlockDlg = { active: false, step: 0, term: 0, busy: false, err: '', detail: '', code: '', bank: 0, gainFrom: 0, gainAt: 0, adGrantId: '', adGrantArmed: '', adPreBank: null, retried: false };
    }
    // [v203] 用户点「否 / 取消 / 关闭」必须一次退干净：
    //   v168~v202 只做 jieqiUnlockReset()，没有清「打开弹窗那张黑白卡」遗留的待点击状态，
    //   也没有吞掉这一次触摸的抬起。真机上轻微移动/事件穿插后，抬起阶段会拿旧 tapIdx
    //   再调一次 jieqiUnlockAsk() → 弹窗刚关又弹回来，表现为「点否卡住，只能按 ✕」。
    function jieqiUnlockDismiss(reason) {
      var term = jieqiUnlockDlg.active ? jieqiUnlockDlg.term : 0;
      jieqiUnlockReset();
      // 关键①：清掉上一步打开弹窗时的卡片待点击，绝不让抬起阶段重开弹窗。
      jieqiPhotoTapArmedAt = 0;
      jieqiPhotoTapIdx = -1;
      // 关键②：把美食相册的拖动/惯性一并收住，避免关闭后界面像卡住。
      if (jieqiFood.active) {
        jieqiFood.dragging = false;
        jieqiFood.flinging = false;
        jieqiFood.vel = 0;
      }
      // 关键③：吞掉本次触摸的抬起（handleRelease 里消费），防止同一手势继续触发别的动作。
      suppressNextRelease = true;
      try {
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__jieqiUnlockTapDiag = { action: 'dismiss', reason: reason || '', term: term, at: nowMs() };
        }
      } catch (eUnlockTapDiag) {}
    }
    function jieqiUnlockBank() {
      try { return Math.max(0, Math.round(Number(refreshGiftState().potatoBank) || 0)); } catch (eBank) { return 0; }
    }

    // ===== [v222 2026-12-12] 云端解锁 / 番薯发放：自驱动任务泵（本次把判断机制整体重写）=====
    // 为什么 v219~v221 真机仍卡在「马上就好 · 番薯正在到账」（三条现场事实）：
    //   ① 旧机制是「回调链」：一轮快照/补发要在回调里再排下一轮。真机 callFunction 的 success
    //      回调偶发被吞，那一环没回来，整条链就静默断掉 —— 之后既不判到账、也不收尾、也不超时。
    //   ② 旧机制靠「在飞标志」防并发，标志一旦卡住（既不 success 也不 fail），所有补发被 early-return
    //      挡掉，连下一次调度都不排 → 定时器全灭，画面永久停在等待态。
    //   ③ 结论全部挂在某个回调上，而回调本身不可靠。
    // 新机制（单一任务泵，把所有云端等待统一成"每跳独立"的自愈循环）：
    //   ① 只要有一笔云端任务（广告发放 ad / 购买扣费 buy）没定论，就每 600ms 自驱一跳；
    //   ② 每一跳都**独立**做三件事，互不依赖、任何回调丢失最多损失一跳：
    //      按本地权威账本判一次 → 发一次只读 get（自带 3s 看门狗，回填余额/已解锁）→ 到点同 grantId 幂等补发；
    //   ③ 终止只看「事实」：广告＝余额 ≥ 基准+1；购买＝已拥有 / 云端确认不足；到预算上限给自然兜底；
    //   ④ 全程 busy 为真 → 画面按钮显示「处理中…」循环点动画（用户明确要求，任何云端途中都必须有它）。
    var JIEQI_JOB_TICK_MS = 600;
    var JIEQI_JOB_SNAP_GAP = 1200;       // 两跳之间最多发一次只读 get
    var JIEQI_JOB_SNAP_DEAD = 3500;      // 在飞快照超过 3.5s 一律视为作废（防单飞卡死）
    var JIEQI_AD_JOB_BUDGET = 40000;     // 广告发放最长 40s 内必给结论
    var JIEQI_BUY_JOB_BUDGET = 24000;    // 购买扣费最长 24s 内必给结论
    var JIEQI_JOB_SEND_GAP = 2500;       // 同一 grantId 幂等补发间隔
    var JIEQI_JOB_SEND_MAX = 10;
    var jieqiJob = null;
    var jieqiJobTimer = null;
    var jieqiJobSnapAt = 0;
    var jieqiJobSnapBusy = false;
    var jieqiJobSnapBusyAt = 0;
    var jieqiJobLastTick = 0;      // [v223] 上一跳墙钟（用于识别后台挂起，挂起期间不消耗预算）

    function jieqiJobDiag() {
      try {
        if (typeof GameGlobal === 'undefined') return;
        var j = jieqiJob;
        GameGlobal.__jieqiCloudJob = j ? {
          kind: j.kind, term: j.term, ticks: j.ticks, sends: j.sends,
          base: j.base, bank: jieqiUnlockBank(), gotSnap: !!j.gotSnap,
          age: Date.now() - j.at, busy: !!jieqiUnlockDlg.busy, code: jieqiUnlockDlg.code || ''
        } : { kind: '', ticks: 0, bank: jieqiUnlockBank(), code: jieqiUnlockDlg.code || '' };
      } catch (eJobDiag) {}
    }

    function jieqiJobStop(reason) {
      if (jieqiJobTimer !== null) { try { clearTimeout(jieqiJobTimer); } catch (eStopT) {} jieqiJobTimer = null; }
      jieqiJob = null;
      jieqiJobSnapAt = 0;
      jieqiJobSnapBusy = false;
      jieqiJobSnapBusyAt = 0;
      jieqiJobLastTick = 0;
      try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiCloudJobStop = { reason: String(reason || ''), at: Date.now() }; } catch (eStopDiag) {}
    }

    // 开始/续接一笔云端任务。同 kind+term 视为同一笔（保留预算与已发次数，只补踢一跳）。
    function jieqiJobBegin(kind, term, opts) {
      // [v224] 记账模型改成「完成即记账 + 云端后台幂等确认」后，不再需要「到账判定任务泵」。
      //   保留函数与调用点只为兼容旧验收脚本；这里直接不启动任何任务，画面永远不会再进等待态。
      return null;
      opts = opts || {};
      term = Math.round(Number(term) || 0);
      var cur = jieqiJob;
      if (cur && cur.kind === kind && cur.term === term) { jieqiJobKick(); return cur; }
      jieqiJobStop('switch');
      var base = jieqiUnlockBank();
      var baseCloud = false;   // [v223] 基准是否来自云端快照（唯一可信来源）
      if (kind === 'ad') {
        // [v223] 优先用「广告开始前云端快照给的余额」做基准（adPreBank）。
        //   本地镜像可能比云端高（历史 dup/漏镜像），拿它比 base+1 会永远判不到账——这是真机反复卡「稍后再试」的根因。
        var preBank = jieqiUnlockDlg.adPreBank;
        if (preBank !== null && preBank !== undefined && isFinite(Number(preBank))) {
          base = Math.max(0, Math.round(Number(preBank)));
          baseCloud = true;
        } else {
          var rawBase = jieqiUnlockDlg.adBaseBank;
          if (rawBase !== null && rawBase !== undefined && isFinite(Number(rawBase))) base = Math.max(0, Math.round(Number(rawBase)));
        }
      }
      jieqiJob = {
        kind: kind, term: term, at: Date.now(), base: base, baseCloud: baseCloud,
        grantId: String(opts.grantId || ''),
        budget: (kind === 'ad') ? JIEQI_AD_JOB_BUDGET : JIEQI_BUY_JOB_BUDGET,
        sends: 0, lastSendAt: 0, ticks: 0, gotSnap: false, finalChecked: false
      };
      jieqiJobSnapAt = 0;
      jieqiJobLastTick = 0;      // [v223] 新任务从 0 起算，避免沿用上一笔的墙钟算出巨大 gap
      jieqiJobKick();
      return jieqiJob;
    }

    function jieqiJobKick() {
      if (!jieqiJob) return;
      if (jieqiJobTimer !== null) { try { clearTimeout(jieqiJobTimer); } catch (eKickT) {} jieqiJobTimer = null; }
      try {
        if (typeof setTimeout === 'function') jieqiJobTimer = setTimeout(jieqiJobPump, 60);
      } catch (eKick) {}
    }

    function jieqiJobAlive(job) {
      if (!job) return false;
      return !!(jieqiUnlockDlg.active && jieqiUnlockDlg.term === job.term);
    }

    function jieqiJobPendingCode(code) {
      return code === 'ad_pending' || code === 'unlocking' || code === 'reconcile_pending' || code === 'timeout';
    }

    // 只用「事实」下定论：广告看云端余额是否 +1；购买看是否已拥有 / 云端确认不足。
    function jieqiJobSettle(job) {
      if (!job) return false;
      var bank = jieqiUnlockBank();
      if (job.kind === 'ad') {
        if (bank >= job.base + 1) {
          jieqiJobStop('ad_banked');
          try { jieqiAdGrantApplySuccess(job.term); } catch (eAdSettle) {}
          return true;
        }
        return false;
      }
      // buy
      var owned = false;
      try { owned = jieqiIsOwned(job.term); } catch (eOwned) {}
      if (!owned && jieqiSnapState && Array.isArray(jieqiSnapState.owned)) {
        for (var i = 0; i < jieqiSnapState.owned.length; i++) {
          if (Math.round(Number(jieqiSnapState.owned[i]) || 0) === job.term) { owned = true; break; }
        }
      }
      if (owned) {
        jieqiJobStop('buy_owned');
        try { jieqiUnlockApplySuccess(job.term, { ok: true, potatoBank: bank }); } catch (eBuyOk) {}
        return true;
      }
      // 云端已确认（至少拿到过一次快照）且确实不够：明确结论，不再无限等。
      //   [v222] 要求连续跑过 5 跳（≈3s）再下结论：避免「刚扣完还没回读」的瞬间被误判成番薯不足。
      if (job.gotSnap && bank < JIEQI_UNLOCK_COST && job.ticks >= 5) {
        jieqiJobStop('buy_insufficient');
        jieqiUnlockDlg.busy = false;
        jieqiUnlockDlg.step = 3;
        jieqiUnlockDlg.code = 'insufficient';
        jieqiUnlockDlg.err = '番薯不足，还差 ' + Math.max(0, JIEQI_UNLOCK_COST - bank) + ' 颗';
        jieqiUnlockDlg.detail = '当前 ' + bank + ' 颗 · 解锁需要 ' + JIEQI_UNLOCK_COST + ' 颗';
        jieqiUnlockDlg.bank = bank;
        return true;
      }
      return false;
    }

    // 一跳内的只读 get：自带看门狗（jieqiGetOnce），回来就回填余额/已解锁，然后再判一次。
    function jieqiJobSnapOnce(job) {
      if (!job) return;
      var at = Date.now();
      jieqiJobSnapBusy = true;
      jieqiJobSnapBusyAt = at;
      jieqiJobSnapAt = at;
      var finish = function () { jieqiJobSnapBusy = false; jieqiJobSnapBusyAt = 0; };
      try {
        jieqiGetOnce(function (ok, p) {
          finish();
          var cur = jieqiJob;
          if (ok && p) {
            try { applyCloudLedger(p, { silent: true }); } catch (eLedgerJob) {}
            if (Array.isArray(p.jieqiOwned)) { try { jieqiMergeOwned(p.jieqiOwned); } catch (eOwnedJob) {} }
            try {
              jieqiSnapState.bank = Math.max(0, Math.round(Number(p.potatoBank) || 0));
              jieqiSnapState.owned = Array.isArray(p.jieqiOwned) ? p.jieqiOwned.slice() : [];
              jieqiSnapState.at = Date.now();
            } catch (eSnapState) {}
            if (cur) { cur.gotSnap = true; cur.bank = jieqiSnapState.bank; }
          }
          // 余额行实时跟上（等待态才刷，避免覆盖到账动画里的起始值）
          try {
            if (cur && jieqiUnlockDlg.active && jieqiUnlockDlg.term === cur.term
              && jieqiJobPendingCode(jieqiUnlockDlg.code)) {
              jieqiUnlockDlg.bank = jieqiUnlockBank();
            }
          } catch (eBankLive) {}
          jieqiJobDiag();
          if (cur && jieqiJobAlive(cur)) jieqiJobSettle(cur);
        });
      } catch (eSnapJob) { finish(); }
    }

    // 到点幂等补发：广告 = 同一 grantId 重发（云端 dup 不重复发）；购买 = 最多补一次（云端幂等不重扣）。
    function jieqiJobMaybeSend(job, now) {
      if (!job) return;
      if (job.kind === 'ad') {
        var gid = job.grantId || (jieqiUnlockDlg.adGrantId || '');
        if (!gid) return;
        if (job.sends >= JIEQI_JOB_SEND_MAX) return;
        // 首跳不抢跑：广告结束那一帧已经由 jieqiAdGrantCall 直接发过一发，这里至少等 1.2s 再补。
        if (job.sends === 0 && now - job.at < 1200) return;
        if (now - job.lastSendAt < JIEQI_JOB_SEND_GAP) return;
        job.lastSendAt = now;
        job.sends++;
        job.grantId = gid;
        try { jieqiUnlockDlg.adGrantId = gid; } catch (eGid) {}
        try { jieqiAdGrantCall(gid, function (ok) { if (ok && jieqiJob) jieqiJobSettle(jieqiJob); }); } catch (eSendAd) {}
        return;
      }
      // buy：只在「确实没扣也没拥有」时补发一次，绝不在已扣/疑似已扣时重扣
      if (job.sends >= 1) return;
      if (now - job.at < 3000) return;
      if (jieqiUnlockBank() < job.base) return;   // 余额已减少 = 云端已扣，绝不重发
      jieqiJobSettle(job);                        // 先判（可能已拥有）
      if (!jieqiJob || jieqiJob !== job) return;
      var ownedNow = false;
      try { ownedNow = jieqiIsOwned(job.term); } catch (eOwnedNow) {}
      if (ownedNow) return;
      job.sends++;
      job.lastSendAt = now;
      try {
        jieqiUnlockBuy(job.term, function (ok, p) {
          if (!ok && p && p.code === 'insufficient') { /* 交给 settle 用快照确认后再下结论 */ }
        });
      } catch (eBuyRetry) {}
    }

    function jieqiJobGiveUp(job) {
      var term = job ? job.term : 0;
      var kind = job ? job.kind : '';
      jieqiJobStop('budget');
      if (kind === 'ad') {
        try { jieqiAdCancelAutoGrant(); } catch (eCancelGiveUp) {}
        if (jieqiUnlockDlg.active && jieqiUnlockDlg.term === term) {
          jieqiUnlockDlg.busy = false;
          jieqiUnlockDlg.adPending = false;
          jieqiUnlockDlg.step = 3;
          jieqiUnlockDlg.code = 'ad_later';
          jieqiUnlockDlg.err = '已经记好了，随时可以回来领取';
          jieqiUnlockDlg.detail = '';
          jieqiUnlockDlg.bank = jieqiUnlockBank();
        }
        // 这颗已经落在待补队列里（同一 grantId 幂等），立刻重放一次，当下或下次回前台必到账
        try { flushGiftOps(); } catch (eRescueFlush) {}
        return;
      }
      if (jieqiUnlockDlg.active && jieqiUnlockDlg.term === term) {
        jieqiUnlockDlg.busy = false;
        jieqiUnlockDlg.step = 3;
        jieqiUnlockDlg.code = 'slow';
        jieqiUnlockDlg.err = '网络有点慢，回头再点一次就好';
        jieqiUnlockDlg.detail = '番薯一颗都没扣';
        jieqiUnlockDlg.bank = jieqiUnlockBank();
      }
    }

    // 泵主循环：只有「已终态 / 弹窗关闭 / 预算耗尽」才会停，其余一律无条件重排下一跳。
    function jieqiJobPump() {
      jieqiJobTimer = null;
      var job = jieqiJob;
      if (!job) return;
      if (!jieqiJobAlive(job)) { jieqiJobStop('dialog_closed'); return; }
      var now = Date.now();
      // [v223] 后台挂起不消耗预算：看完广告/切后台时系统会挂起定时器，回前台第一跳若直接按墙钟算，
      //   就会「刚回来就判超时」→ 玩家看到「稍后再试」，而云端其实早就把番薯发了（真机 §20 现场）。
      var _gap = jieqiJobLastTick > 0 ? (now - jieqiJobLastTick) : 0;
      if (_gap > 2000) job.at += _gap;
      jieqiJobLastTick = now;
      job.ticks++;
      // 等待期间恒定显示「处理中…」按钮（任何一跳都不把 busy 放开）
      if (jieqiUnlockDlg.active && jieqiJobPendingCode(jieqiUnlockDlg.code)) jieqiUnlockDlg.busy = true;
      // ① 事实判定（不等任何回调）
      if (jieqiJobSettle(job)) { jieqiJobDiag(); return; }
      // ② 到点发一次只读快照（在飞超时直接作废，防单飞/看门狗卡死）
      if (now - jieqiJobSnapAt >= JIEQI_JOB_SNAP_GAP) {
        if (!(jieqiJobSnapBusy && (now - jieqiJobSnapBusyAt) < JIEQI_JOB_SNAP_DEAD)) jieqiJobSnapOnce(job);
      }
      // ③ 到点幂等补发
      try { jieqiJobMaybeSend(job, now); } catch (eMaybeSend) {}
      jieqiJobDiag();
      // ④ 预算耗尽 → 先向云端要一次权威结论，再决定（绝不凭本地兜底把已到账判成没到账）
      if (now - job.at >= job.budget) {
        if (!job.finalChecked) {
          job.finalChecked = true;
          try {
            jieqiGetOnce(function (ok, p) {
              var cur = jieqiJob;
              if (!cur || cur !== job) return;
              if (ok && p) {
                try { applyCloudLedger(p, { silent: true }); } catch (eLedgerFin) {}
                if (Array.isArray(p.jieqiOwned)) { try { jieqiMergeOwned(p.jieqiOwned); } catch (eOwnedFin) {} }
                try {
                  jieqiSnapState.bank = Math.max(0, Math.round(Number(p.potatoBank) || 0));
                  jieqiSnapState.at = Date.now();
                } catch (eSnapFin) {}
                cur.gotSnap = true;
              }
              jieqiJobDiag();
              if (jieqiJobSettle(cur)) return;   // 云端确实到账：正常收尾（动画 + 真实余额）
              jieqiJobGiveUp(cur);
            });
          } catch (eFinGet) { jieqiJobGiveUp(job); }
          return;   // 等这一次权威回读（自带走表 3s，绝不会永久挂着）
        }
        jieqiJobGiveUp(job);
        return;
      }
      // ⑤ 无条件重排下一跳（自愈核心：这一跳出任何问题都不影响后续）
      try {
        if (typeof setTimeout === 'function') jieqiJobTimer = setTimeout(jieqiJobPump, JIEQI_JOB_TICK_MS);
      } catch (eNextTick) {}
    }

    // ===== [v210 2026-12-12] 节气图鉴「看 30 秒广告得 1 颗番薯」=====
    // 用户口径：买节气相片番薯不足 → 弹「是/否」问是否看广告 → 按「是」播完整广告
    //   → 看完服务端发 1 颗（grant_jieqi_ad，grantId 幂等）→ 可无限次重复，每次 1 颗。
    //   [v225] 该入口已按用户要求恢复：弹窗「番薯不足」右按钮即看广告（不再走分享/玩一局引导）。
    // 健壮性（吸取 v209「云端核对失败」教训，一次做对）：
    //   ①callback + Promise 双通道，谁先兑现谁结算；②6s 看门狗防回调被吞；
    //   ③settled 幂等闸门防重复发放；④预写 grantId 待补队列，云调用无故中断下次也能幂等补发。
    // 最高铁律：只调用 grant_jieqi_ad 发「看完广告应得的 1 颗」，绝不写分数/解锁/照片/食物等玩家既有数据。
    var jieqiAdGrantBusy = false;
    function jieqiMakeGrantId() {
      return 'jq' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    }
    // 真正发 1 颗到云端（双通道）。cb(ok, payload)。
    function jieqiAdGrantCall(grantId, cb) {
      var done = false, watchdog = null;
      var finish = function (ok, payload) {
        if (done) return;
        done = true;
        if (watchdog !== null) { try { clearTimeout(watchdog); } catch (eC) {} watchdog = null; }
        if (typeof cb === 'function') { try { cb(!!ok, payload || null); } catch (eCb) {} }
      };
      // 纯净沙盒：不碰云端，本地直接 +1（离线验交互用，绝不写真实账本）
      if (devFreshMode()) {
        try { giftState.potatoBank = Math.max(0, Math.round(Number(giftState.potatoBank) || 0)) + 1; saveGiftState(); } catch (eSandbox) {}
        finish(true, { local: true, granted: 1 });
        return;
      }
      if (!giftCloudEnabled() || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) {
        finish(false, { code: 'offline', errMsg: 'cloud not enabled' });
        return;
      }
      var diag = { at: Date.now(), req: { action: 'grant_jieqi_ad', grantId: grantId }, res: null, fail: '', code: '' };
      try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiAdGrantDiag = diag; } catch (eDiag) {}
      try {
        if (typeof setTimeout === 'function') {
          watchdog = setTimeout(function () {
            watchdog = null;
            if (done) return;
            diag.fail = 'callback timeout(3s)'; diag.code = 'timeout';
            try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiAdGrantDiag = diag; } catch (eDT) {}
            finish(false, { code: 'timeout', errMsg: diag.fail });
          }, 3000);
        }
      } catch (eWatchdog) {}
      var handleOk = function (res) {
        if (done) return;
        var p = res && res.result ? res.result : res;
        diag.res = p || null; diag.code = (p && p.code) || '';
        if (!(p && p.ok === true)) diag.fail = String((p && (p.errMsg || p.error || p.message)) || 'ok=false');
        if (p && p.ok === true) {
          try { applyCloudLedger(p, { silent: true }); } catch (eLedger) {}
          try { removeGiftOps([grantId]); } catch (eDequeue) {}
          finish(true, p);
        } else finish(false, p || { code: 'fail' });
      };
      var handleFail = function (err) {
        if (done) return;
        var em = (err && (err.errMsg || err.message)) || 'callFunction fail';
        diag.fail = String(em);
        if (/FUNCTION_NOT_FOUND|-501000|function not found/i.test(em)) finish(false, { code: 'no_function', errMsg: em });
        else finish(false, { code: 'offline', errMsg: em });
      };
      try {
        // 预写幂等待补队列：调用发起前先落盘，云调用被吞/切后台/杀进程，下次启动按同一 grantId 幂等补发。
        // [v220] 这一步只在「广告已完整看完」的提交点执行（jieqiAdGrantPotato 的 okAd 分支），
        //   预热阶段绝不入队——否则待补队列在广告播放期间被重放就会白送一颗。
        try { queueGiftOp({ action: 'grant_jieqi_ad', grantId: grantId }); } catch (eQueue) {}
        try {
          if (typeof GameGlobal !== 'undefined') {
            GameGlobal.__jieqiAdPrewarm = { at: Date.now(), armed: '', queued: true, sent: true, grantId: grantId };
          }
        } catch (ePwDiag) {}
        var ret = safeCloudCall({
          name: 'account',
          data: { action: 'grant_jieqi_ad', grantId: grantId },
          success: handleOk,
          fail: handleFail,
          complete: function () { try { diag.completeAt = Date.now(); if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiAdGrantDiag = diag; } catch (eCp) {} }
        });
        if (ret && typeof ret.then === 'function') {
          try { ret.then(handleOk, handleFail); } catch (eThen) {}
        }
      } catch (eCall) {
        diag.fail = (eCall && (eCall.message || eCall.errMsg)) || 'throw';
        finish(false, { code: 'offline', errMsg: diag.fail });
      }
    }
    // [v213] 广告发放成功后的统一落地（首次发放 / 后台补发共用）：记 +1 动画起点、更新余额、够则回确认页。
    function jieqiAdGrantApplySuccess(term) {
      try { jieqiAdCancelAutoGrant(); } catch (eCancelGrant) {}   // [v216] 到账即停后台自动补发
      var newBank = jieqiUnlockBank();
      if (jieqiUnlockDlg.active && jieqiUnlockDlg.term === term) {
        jieqiUnlockDlg.busy = false;
        jieqiUnlockDlg.adPending = false;          // [v213] 已到账，清掉「广告已看完待补」标记
        jieqiUnlockDlg.adGrantId = '';
        // [v212] 广告 +1 动画：记下旧余额与时间戳，渲染层据此画「旧数→新数 + 金色+1飘字」。
        // [v217] 回包被吞兜底到账时本地 bank 可能已是新值，优先用发放前基准做动画起点，确保画成「3→4」不是「4→4」。
        // [v223] 走服务端确认路径时，新余额就是「旧值 + 1」，动画起点直接用 newBank-1：
        //   既保证一定看得到 9→10 的跳动，也不受本地镜像偏高/偏低干扰。
        jieqiUnlockDlg.gainFrom = Math.max(0, newBank - 1);
        jieqiUnlockDlg.gainAt = Date.now();
        jieqiUnlockDlg.bank = newBank;
        jieqiUnlockDlg.adBaseBank = null;          // [v217] 基准用完即清
        jieqiUnlockDlg.adPreBank = null;           // [v223] 云端基准用完即清，下一段广告重新取
        // [v218] 明确的「到账成功」完成态：先停在这一态展示 +1 结果与真实余额约 1.9s，
        //   让玩家亲眼看到「到账成功」，再自动收尾到确认页/继续攒，不再一闪而过像没到账。
        jieqiUnlockDlg.step = 3;
        jieqiUnlockDlg.code = 'ad_done';
        jieqiUnlockDlg.err = '到账成功！番薯 +1';
        playPotatoRewardSound();   // [v334] 广告番薯到账音（与 +1 跳动动画同步）
        // [v221] 不再重复写「现在有 X 颗」：下方「您尚有 X 颗」就是跳动的那个数字（9→10），
        //   同一屏写两遍数字反而看不清哪一个是动过的那一个。
        jieqiUnlockDlg.detail = '';
        var doneTerm = term;
        jieqiAdCancelDoneTimer();
        try {
          if (typeof setTimeout === 'function') {
            jieqiAdDoneTimer = setTimeout(function () {
              jieqiAdDoneTimer = null;
              if (!jieqiUnlockDlg.active || jieqiUnlockDlg.term !== doneTerm || jieqiUnlockDlg.code !== 'ad_done') return;
              var bank2 = jieqiUnlockBank();
              if (bank2 >= JIEQI_UNLOCK_COST) {
                jieqiUnlockDlg.step = 2;
                jieqiUnlockDlg.code = '';
                jieqiUnlockDlg.err = '';
                jieqiUnlockDlg.detail = '番薯够啦，点确认就解锁';
              } else {
                jieqiUnlockDlg.step = 3;
                jieqiUnlockDlg.code = 'insufficient';
                jieqiUnlockDlg.err = '番薯不足，还差 ' + (JIEQI_UNLOCK_COST - bank2) + ' 颗';
                jieqiUnlockDlg.detail = '现在有 ' + bank2 + ' 颗 · 可再看广告攒一攒';
              }
              jieqiUnlockDlg.bank = bank2;
              try { refreshGiftState(); } catch (eRefreshAfterDone) {}
            }, 2200);
          }
        } catch (eDoneTimer) {
          // 计时器不可用：直接收尾，绝不卡在完成态
          if (newBank >= JIEQI_UNLOCK_COST) {
            jieqiUnlockDlg.step = 2; jieqiUnlockDlg.code = ''; jieqiUnlockDlg.err = '';
            jieqiUnlockDlg.detail = '番薯够啦，点确认就解锁';
          } else {
            jieqiUnlockDlg.step = 3; jieqiUnlockDlg.code = 'insufficient';
            jieqiUnlockDlg.err = '番薯不足，还差 ' + (JIEQI_UNLOCK_COST - newBank) + ' 颗';
            jieqiUnlockDlg.detail = '现在有 ' + newBank + ' 颗 · 可再看广告攒一攒';
          }
        }
      }
      try { triggerHaptic('medium'); } catch (eHap) {}
      showToastMessage('到账成功 · 黄金番薯 +1');
    }

    // [v216] 广告到账「后台自动补发」调度（玩家全程无感，不出现任何事务按钮/机制词）。
    //   回包被吞时云端多半已发成功，用同一 grantId 幂等重试，云端 dup 命中不重复发；
    //   退避 1.2s/2.5s/5s/8s/8s，最多 5 次，仍失败则靠预写待补队列下次启动补发（数据不丢）。
    var jieqiAdGrantTimers = [];
    var jieqiAdDoneTimer = null;          // [v218] 到账完成态计时器：展示「到账成功 +1」后自动收尾
    var JIEQI_AD_GRANT_MAX = 5;     // 幂等补发次数上限（1.2/2.5/5/8/8s）
    // [v218] 有界等待上限。⚠ v218 只写了引用没写定义（ReferenceError 风险 / 上限从不生效 → 无限等待），
    //   v219 补齐：6 轮（约 33s）内必然给出「到账 / 稍后就到」的定论，绝不无限停在等待态。
    var JIEQI_AD_MAX_ATTEMPTS = 6;
    var JIEQI_AD_WATCH_MAX = 12;    // 观察期轮数（保留兼容）；[v218] 观察期也持续幂等补发，不再只 get
    function jieqiAdCancelDoneTimer() {
      if (jieqiAdDoneTimer !== null) { try { clearTimeout(jieqiAdDoneTimer); } catch (eCDT) {} jieqiAdDoneTimer = null; }
    }
    // [v217] 回包被吞兜底：以本地权威账本判定广告番薯是否已到账。
    //   云端 grant_jieqi_ad 早已发成功、本地账本经只读 get 覆盖为 base+1 时，即使所有补发回包都被吞，
    //   也能自动收尾到 +1 动画与真实余额，不再让状态机永久停在「马上就好」。
    function jieqiAdSettleIfBanked(term) {
      if (!jieqiUnlockDlg.active || jieqiUnlockDlg.term !== term || !jieqiUnlockDlg.adPending) return false;
      var raw = jieqiUnlockDlg.adBaseBank;
      if (raw === null || raw === undefined) return false;  // 没记基准则不误判（0 是合法基准，不能用假值判断）
      var base = Number(raw);
      if (!isFinite(base)) return false;
      var now = jieqiUnlockBank();                       // 本地权威账本（云端 get 覆盖）
      if (now < base + 1) return false;                  // 还没到账：继续等
      try { jieqiAdCancelAutoGrant(); } catch (eCancelBanked) {}
      jieqiAdGrantApplySuccess(term);                    // 到账即统一收尾（动画/数字/够则回确认页）
      return true;
    }
    function jieqiAdCancelAutoGrant() {
      var timers = jieqiAdGrantTimers || [];
      for (var i = 0; i < timers.length; i++) {
        try { if (timers[i] !== null) clearTimeout(timers[i]); } catch (eCancelAd) {}
      }
      jieqiAdGrantTimers = [];
      // [v218] 取消补发时一并清掉到账完成态计时器，避免旧 timer 把已关闭/新开的弹窗改状态。
      try { jieqiAdCancelDoneTimer(); } catch (eCancelDone) {}
      // [v222] 广告发放的等待已交给任务泵：取消补发 = 这笔广告任务结束，泵一并停（购买任务不受影响）。
      try { if (jieqiJob && jieqiJob.kind === 'ad') jieqiJobStop('ad_cancel'); } catch (eCancelJob) {}
    }
    // [v220] 广告播放前「预热」：只备料、不发放。
    //   ⚠ 铁律：广告没完整看完，绝不能向云端发这颗番薯。所以预热阶段**不写待补队列、不发任何云调用**——
    //   待补队列一旦在播放期间被重放（切后台回来/网络恢复触发 flushGiftOps），就会在广告未完成时白送一颗。
    //   预热只做三件纯本地/只读的事：
    //   ① grantId 提前生成好并「上膛」存在 adGrantArmed（与已提交的 adGrantId 严格分开，避免任何补发路径误用）；
    //   ② 顺手踢一次只读快照，把 wx.cloud 通道/连接热起来（真机首包 TLS 建连是最慢的一段）；
    //   ③ 记一条后台诊断，方便排查。
    //   真正的入队＋发送只在「广告完整看完」那一帧由 jieqiAdGrantCall 一次性完成（同帧，玩家无感）。
    function jieqiAdPrewarm() {
      try {
        if (!jieqiUnlockDlg.active) return '';
        var gid = jieqiMakeGrantId();
        jieqiUnlockDlg.adGrantArmed = gid;    // 上膛：仅候选 ID，未提交、不入队、不发
        jieqiUnlockDlg.adGrantId = '';        // 未提交前不能有任何已提交 ID 可用
        // [v223] 顺手把「广告前云端真实余额」记下来当基准（adPreBank）：
        //   判断到账必须拿云端自己给的数字比，绝不能用本地镜像当基准——本地镜像可能比云端高，
        //   一比就永远「没到账」（真机屡次卡死的真因，见 §20）。
        try {
          jieqiSnapRefresh(function (snap) {
            try {
              if (snap && isFinite(Number(snap.bank)) && jieqiUnlockDlg.active) {
                jieqiUnlockDlg.adPreBank = Math.max(0, Math.round(Number(snap.bank)));
              }
            } catch (ePreBank) {}
          });
        } catch (eWarm) {}
        try {
          if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiAdPrewarm = {
            at: Date.now(), armed: gid, queued: false, sent: false
          };
        } catch (ePreDiag) {}
        return gid;
      } catch (ePre) { return ''; }
    }

    // [v219] 广告到账快速确认入口（历史名保留，便于验收脚本锚定）。
    // [v222] 到账判定已并入「自驱动任务泵」（见 jieqiJobPump）：这里保留入口，仅确保任务泵在跑，
    //   不再自己排一串回调链（旧实现一旦某次 success 回调被吞就整条链静默断掉，正是永久卡等待态的根因）。
    function jieqiAdProbeBank(term) {
      try { jieqiJobBegin('ad', term, { grantId: jieqiUnlockDlg.adGrantId }); } catch (eProbeBank) {}
    }

    // [v221] 在飞标志防卡死：万一某次 callFunction 既不 success 也不 fail（看门狗被后台挂起也会这样），
    //   jieqiAdGrantBusy 会一直为真，后续所有补发都被 early-return 挡掉 → 永久停在等待态。
    //   这里给在飞请求加时间戳，超过 4.5s 一律视为作废并释放。
    var jieqiAdGrantBusyAt = 0;
    function jieqiAdReleaseStuckBusy() {
      if (!jieqiAdGrantBusy) return;
      if (!jieqiAdGrantBusyAt) { jieqiAdGrantBusyAt = Date.now(); return; }
      if (Date.now() - jieqiAdGrantBusyAt < 4500) return;
      jieqiAdGrantBusy = false;
      jieqiAdGrantBusyAt = 0;
    }
    // [v222] 补发调度已并入「自驱动任务泵」：这里只确保泵在跑（同 kind+term 会续接同一笔，不会重开预算）。
    //   旧实现是「回调里再排下一次」的定时链，任何一次回调被吞或 busy 标志卡住，整条链就断掉 —— 永久等待的根因。
    function jieqiAdScheduleAutoGrant(term, attempt) {
      try { jieqiJobBegin('ad', term, { grantId: jieqiUnlockDlg.adGrantId }); } catch (eSchedAdJob) {}
    }
    // [v213] 广告已看完、但发放回包未达（3s 看门狗 timeout/offline）：用同一 grantId 后台重试，
    //   不重播广告、幂等绝不重复发。成功走统一到账动画；仍失败则保留待补态，靠待补队列下次启动补发。
    // [v216] 增加 term/nextAttempt：自动补发成功即落地，失败再排下一次；不再需要玩家点按钮。
    function jieqiAdGrantRetryPending(termArg, nextAttempt) {
      // [v215] 任何早退分支都必须清掉「处理中…」：点击分发会先置 busy=true，
      //   若这里早退不清，就永久卡住（真机截图「广告已看完 + 处理中…」不动）。
      var unbusy = function () { if (jieqiUnlockDlg.active) jieqiUnlockDlg.busy = false; };
      // [v221] 先释放卡死的在飞标志，否则补发永远发不出去（真机 success/fail 都不到时会发生）。
      try { jieqiAdReleaseStuckBusy(); } catch (eReleaseBusy) {}
      if (jieqiAdGrantBusy) { unbusy(); return; }
      var gid = jieqiUnlockDlg.adGrantId || '';
      var term = (typeof termArg === 'number') ? termArg : (jieqiUnlockDlg.active ? jieqiUnlockDlg.term : 0);
      var attempt = Math.max(0, Math.round(Number(nextAttempt) || 0));
      if (!gid || !jieqiUnlockDlg.active || !jieqiUnlockDlg.adPending) { unbusy(); return; }
      jieqiAdGrantBusy = true;
      jieqiAdGrantBusyAt = Date.now();
      jieqiAdGrantCall(gid, function (ok, p) {
        jieqiAdGrantBusy = false;
        jieqiAdGrantBusyAt = 0;
        if (ok) {
          // [v216] 到账即取消后台补发定时器 + 走统一 +1 动画落地。
          try { jieqiAdCancelAutoGrant(); } catch (eCancelOk) {}
          jieqiAdGrantApplySuccess(term);
          return;
        }
        if (jieqiUnlockDlg.active && jieqiUnlockDlg.term === term) {
          // [v222] 仍失败也不放开 busy：「处理中…」要一直动到任务泵给出结论为止。
          jieqiUnlockDlg.busy = true;
          // [v216] 仍失败：后台排下一次自动补发（玩家无感，不显示任何按钮/机制词）。
          try { jieqiAdScheduleAutoGrant(term, attempt); } catch (eSchedNext) {}
        }
      });
    }

    // 广告看完 → 发 1 颗 → 回到确认页。cb(ok, payload) 给测试/上层用。
    // [v326] 节气广告换番薯：本地每日预检计数（上海日 10 次，与服务端 JIEQI_AD_DAILY_CAP 同值）。
    //   本地计数只是 UX 预检（超限不拉广告），权威判定在服务端 handleGrantJieqiAd。
    var JIEQI_AD_DAILY_CAP = 10;
    var JIEQI_AD_DAILY_KEY = 'super_tongue_axi_v326_jieqi_ad_daily';
    var jieqiAdDailyCache = null;
    function ensureJieqiAdDailyCache() {
      var today = localDayKey();
      if (jieqiAdDailyCache && jieqiAdDailyCache.day === today) return;
      var st = null;
      try { st = wx.getStorageSync(JIEQI_AD_DAILY_KEY); } catch (e) {}
      jieqiAdDailyCache = (st && typeof st === 'object' && st.day === today)
        ? { day: today, count: Math.max(0, Math.round(Number(st.count) || 0)) }
        : { day: today, count: 0 };
    }
    function jieqiAdDailyRemaining() {
      ensureJieqiAdDailyCache();
      return Math.max(0, JIEQI_AD_DAILY_CAP - jieqiAdDailyCache.count);
    }
    function consumeJieqiAdDaily() {
      ensureJieqiAdDailyCache();
      jieqiAdDailyCache.count += 1;
      try { wx.setStorageSync(JIEQI_AD_DAILY_KEY, jieqiAdDailyCache); } catch (e) {}
    }
    function jieqiAdGrantPotato(cb) {
      // [v221] 上一次在飞请求卡死（既无 success 也无 fail）时会挡住本次点击，先释放再判断。
      try { jieqiAdReleaseStuckBusy(); } catch (eReleaseEntry) {}
      if (jieqiAdGrantBusy) { if (typeof cb === 'function') cb(false, { code: 'busy' }); return; }
      jieqiAdGrantBusy = true;
      jieqiAdGrantBusyAt = Date.now();
      var term = jieqiUnlockDlg.active ? jieqiUnlockDlg.term : 0;
      // [v217] 记下「发放前本地账本」基准：回包被吞时用 base+1 判定这颗是否已到账（不依赖回包）。
      if (jieqiUnlockDlg.active) { try { jieqiUnlockDlg.adBaseBank = jieqiUnlockBank(); } catch (eBase) { jieqiUnlockDlg.adBaseBank = null; } }
      showRewardedAd('jieqi_potato', function (okAd, why) {
        if (!okAd) {
          jieqiAdGrantBusy = false;
          if (jieqiUnlockDlg.active) {
            jieqiUnlockDlg.busy = false;
            jieqiUnlockDlg.adGrantId = '';        // [v219] 广告没看完：丢掉预热好的 grantId，不占号
            jieqiUnlockDlg.adGrantArmed = '';     // [v220] 连同「已上膛」的候选 ID 一起作废
            jieqiUnlockDlg.adPreBank = null;      // [v223] 没看完：云端基准也不留
            jieqiUnlockDlg.adPending = false;     // [v220] 广告没看完绝不留待补态：任何补发路径都不得启动
            try { jieqiAdCancelAutoGrant(); } catch (eCancelNoAd) {}
            try {
              if (typeof GameGlobal !== 'undefined') {
                GameGlobal.__jieqiAdPrewarm = { at: Date.now(), armed: '', queued: false, sent: false, aborted: 'ad_not_completed' };
              }
            } catch (eAbortDiag) {}
            jieqiUnlockDlg.err = '广告未完整观看，番薯没发';
            jieqiUnlockDlg.detail = String(why || '请完整看完 30 秒广告');
          }
          if (typeof cb === 'function') cb(false, { code: 'ad_not_completed', why: why });
          return;
        }
        // [v224] 记账模型重写：广告完整看完 = 玩家已经履行了义务，这一刻就记账，不再等云端。
        //   ① grantId 先落盘（幂等凭据，杀进程/断网都不丢）；②本地立即 +1 并打出「到账成功 +1」；
        //   ③ 云端只在后台用同一 grantId 幂等确认（显示余额 = 云端确认值 + 未确认流水净额）。
        //   这样「靠回包判到账」这条会把玩家永久卡住的路径彻底不存在了。
        var grantId = jieqiUnlockDlg.adGrantArmed || jieqiMakeGrantId();
        jieqiUnlockDlg.adGrantArmed = '';
        jieqiUnlockDlg.adGrantId = grantId;
        jieqiUnlockDlg.adPending = false;
        consumeJieqiAdDaily();   // [v326] 广告完整看完这一刻才消耗当日额度（失败不扣）
        var adOp = { action: 'grant_jieqi_ad', grantId: grantId, delta: 1 };
        try { queueGiftOp(adOp); } catch (eQAd) {}
        try { giftOptimisticApply(1); } catch (eOptAd) {}
        // 立刻给结果：到账成功 + 余额数字 9→10 跳动 + 右侧「+1」，全程零等待
        jieqiAdGrantApplySuccess(term);
        // 后台幂等确认：成功就用云端值校准；失败不动画面，这笔留在队列里自动重试（绝不会重复发）
        jieqiAdGrantCall(grantId, function (ok, p) {
          jieqiAdGrantBusy = false;
          jieqiAdGrantBusyAt = 0;
          if (ok) {
            try { giftConfirmPendingOp(adOp, p); } catch (eConfAd) {}
            try { if (Array.isArray(p && p.jieqiOwned)) jieqiMergeOwned(p.jieqiOwned); } catch (eOwnAd) {}
          } else {
            try { giftOpsScheduleRetry(); } catch (eRetryAd) {}
          }
          if (typeof cb === 'function') cb(ok, p);
        });
      }, 'long');
    }
    function jieqiUnlockAsk(term) {
      term = Math.round(Number(term) || 0);
      if (!(term >= 1 && term <= 24)) return;
      if (jieqiIsOwned(term)) return;
      // [v185] 余额只在「打开对话框」这一刻取一次，之后每帧用快照里的固定值，
      //   不再每帧 refreshGiftState（原来每帧读写 dayKey，开发者工具里会堆卡顿）。
      jieqiUnlockDlg = { active: true, step: 1, term: term, busy: false, err: '', detail: '', code: '', bank: jieqiUnlockBank(), gainFrom: 0, gainAt: 0, adGrantId: '', adGrantArmed: '', adPreBank: null };
    }
    function jieqiUnlockClose() { if (jieqiUnlockDlg.active) jieqiUnlockReset(); }
    function jieqiUnlockConfirmStep() {
      if (!jieqiUnlockDlg.active || jieqiUnlockDlg.step !== 2 || jieqiUnlockDlg.busy) return;
      var term = jieqiUnlockDlg.term;
      // [v207] 余额不足本地前置拦截：弹窗上「您尚有 X 颗番薯」就是本地权威快照
      //   （打开图鉴时 v200 已用只读 get 对齐云端，每笔收支也以云端为准）。
      //   云函数本来就是 potatoBank>=cost 才原子扣减，本地不足时请求必然返回 insufficient。
      //   真机上偶发吞回调：发出去反而走 6s 看门狗→自动对账→再 6s→「解锁未完成/云端核对失败」，
      //   这就是用户「余额 6 颗却显示解锁未完成、卡住要刷新」的根因。不足就直接给结论、零网络。
      var localBank = jieqiUnlockBank();
      if (!devFreshMode() && localBank < JIEQI_UNLOCK_COST) {
        jieqiUnlockDlg.step = 3;
        jieqiUnlockDlg.code = 'insufficient';
        jieqiUnlockDlg.err = '番薯不足，还差 ' + (JIEQI_UNLOCK_COST - localBank) + ' 颗';
        jieqiUnlockDlg.detail = '当前 ' + localBank + ' 颗 · 解锁需要 ' + JIEQI_UNLOCK_COST + ' 颗';
        jieqiUnlockDlg.bank = localBank;
        jieqiUnlockDlg.busy = false;
        try {
          if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiUnlockDiag = { localBlock: true, need: JIEQI_UNLOCK_COST, bank: localBank, term: term, at: Date.now() };
        } catch (eLocalBlockDiag) {}
        try { triggerHaptic('light'); } catch (eLocalBlockHap) {}
        return;
      }
      // [v224] 购买同样改「完成即记账 + 云端后台幂等确认」：点确认就解锁，不再有「处理中」。
      //   云端若明确回 insufficient（只有「本地显示里含未确认入账」时才会出现），
      //   就回滚这一笔并如实告诉玩家：番薯不足、这次一颗都没扣。
      //   回包没来/断网：玩家已经拿到解锁，这笔留在队列里按同一 term 幂等补交（云端 alreadyOwned 不重扣）。
      var buyOp = { action: 'jieqi_unlock', mode: 'buy', term: term, delta: -JIEQI_UNLOCK_COST,
        opId: 'bu' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36) };
      var seq = ++jieqiUnlockSeq;
      var settled = false;
      var optimisticApplied = false;   // 只有真的先扣过 10 颗，回滚才需要补回去（防云端同步拒绝时白送 10 颗）
      var rollbackBuy = function (errText, extraDetail) {
        if (settled) return;
        settled = true;
        try { removeGiftOps([giftOpKey(buyOp)]); } catch (eRbQ) {}
        if (optimisticApplied) { optimisticApplied = false; try { giftOptimisticApply(JIEQI_UNLOCK_COST); } catch (eRbBank) {} }
        try { jieqiRemoveOwned(term); } catch (eRbOwned) {}
        try { jieqiUnlockAsk(term); } catch (eRbAsk) {}
        jieqiUnlockDlg.step = 3;
        jieqiUnlockDlg.busy = false;
        jieqiUnlockDlg.code = 'insufficient';
        jieqiUnlockDlg.err = errText || '番薯不足';
        jieqiUnlockDlg.detail = extraDetail || '';
        jieqiUnlockDlg.bank = jieqiUnlockBank();
        try { triggerHaptic('light'); } catch (eRbHap) {}
      };
      // 先发云端（此刻本地还没标「已拥有」，否则 jieqiUnlockBuy 会直接 early-return 不发请求）
      jieqiUnlockBuy(term, function (ok, p) {
        // [v224] 这里刻意不校验 seq：确认后弹窗会立刻关闭（seq++），若跟着作废，这笔就永远对不上账。
        //   这笔认的是 buyOp 的幂等键，与弹窗代次无关，晚回来的回包照样要结算。
        if (ok) {
          if (settled) return;
          settled = true;
          try { giftConfirmPendingOp(buyOp, p); } catch (eConfBuy) {}
          try { if (p && Array.isArray(p.jieqiOwned)) jieqiMergeOwned(p.jieqiOwned); } catch (eOwnBuy2) {}
          // 同步成功（纯净沙盒 / 已拥有）：刚刚没走乐观分支，这里照样把弹窗收掉并翻开相片
          if (!optimisticApplied) { try { jieqiUnlockApplySuccess(term); } catch (eOkBuy) {} }
          return;
        }
        var code = (p && p.code) || '';
        if (code === 'insufficient') {
          var need = Math.max(1, Math.round(Number(p && p.need) || JIEQI_UNLOCK_COST));
          var bankNow = Math.max(0, Math.round(Number(p && p.potatoBank) || 0));
          rollbackBuy('番薯不足，还差 ' + Math.max(0, need - bankNow) + ' 颗',
            '当前 ' + bankNow + ' 颗 · 解锁需要 ' + need + ' 颗 · 这次没有扣');
          return;
        }
        if (code === 'no_function' || code === 'bad_term') {
          rollbackBuy('暂时开小差了，稍后再试', '这次没有扣番薯');
          return;
        }
        // 回包没来 / 网络抖动：玩家已经拿到解锁，云端稍后按同一笔幂等补交，画面不动。
        try { giftOpsScheduleRetry(); } catch (eRetryBuy) {}
      });
      if (!settled) {
        // 同一帧给结果：落盘 → 本地扣 10 → 标记已拥有 → 关窗并翻开这张彩色相片
        try { queueGiftOp(buyOp); } catch (eQBuy) {}
        try { giftOptimisticApply(-JIEQI_UNLOCK_COST); optimisticApplied = true; } catch (eOptBuy) {}
        try { jieqiMergeOwned([term]); } catch (eOwnBuy) {}
        try { jieqiAdCancelAutoGrant(); } catch (eCancelAutoBuy) {}
        jieqiUnlockApplySuccess(term);
        try { triggerHaptic('medium'); } catch (eHapBuy2) {}
        try {
          if (typeof GameGlobal !== 'undefined') {
            GameGlobal.__jieqiUnlockDiag = { optimistic: true, term: term, cost: JIEQI_UNLOCK_COST, bank: jieqiUnlockBank(), at: Date.now() };
          }
        } catch (eDiagBuy) {}
      }
    }
    // [v222] 购买结果收敛：并入自驱动任务泵（不再自己串回调链）。
    //   保留入口只为兼容旧调用点；同一 term 会续接同一笔购买任务，不会重开预算、也不会重复扣费。
    function jieqiUnlockConverge(term, round, seq) {
      try { jieqiJobBegin('buy', term); } catch (eConvergeJob) {}
    }
    // [v222] 购买「点了就有反馈」：确认那一帧就显示「处理中…」，随后由任务泵每跳独立判一次。
    //   快照显示已拥有 → 点亮；云端确认不足 → 番薯不足；通道正常但未扣 → 泵最多幂等补发一次。
    function jieqiUnlockProbe(term, seq) {
      try { jieqiJobBegin('buy', term); } catch (eProbeBJob) {}
    }

    // [v214] 对账死结根治：reconcile 失败/超时后不再停在「暂不敢重扣」等玩家反复点，
    //   改为后台按 1.5s/3s/6s 退避自动只读对账 3 次。全程只发 get（jieqiUnlockReconcile），
    //   绝不发 buy、绝不重复扣费；已扣就直接点亮、未扣就回 step2 给玩家确认。
    //   网络始终不通则停在 step3、文案明确「没确认扣费、绝不重复扣、联网后自动核对」。
    var jieqiReconcileTimers = [];
    function jieqiCancelAutoReconcile() {
      var timers = jieqiReconcileTimers || [];                                // 模块加载初期可能尚未初始化
      for (var i = 0; i < timers.length; i++) {
        try { if (timers[i] !== null) clearTimeout(timers[i]); } catch (eCancel) {}
      }
      jieqiReconcileTimers = [];
    }
    function jieqiScheduleAutoReconcile(term, attempt) {
      jieqiCancelAutoReconcile();
      var delays = [1500, 3000, 6000];
      if (attempt >= delays.length) return;
      try {
        if (typeof setTimeout !== 'function') return;
        var t = setTimeout(function () {
          if (!jieqiUnlockDlg.active || jieqiUnlockDlg.term !== term
            || jieqiUnlockDlg.code !== 'reconcile_pending' || jieqiUnlockDlg.busy) return;
          jieqiUnlockRetry(true);   // true = 自动重试，沿用同一 term，只读对账
        }, delays[attempt]);
        jieqiReconcileTimers.push(t);
      } catch (eSched) {}
    }
    // [v185] 超时/失败后的「重试解锁」：先查云端账本，确认没扣才重发 buy。
    //   这样「回包被吞但实际扣费成功」会直接变彩色，绝不会二次扣费。
    // [v214] isAuto=true 为后台自动对账：成功/明确失败时取消后续定时器，失败时排队下一次退避。
    function jieqiUnlockRetry(autoAttempt) {
      // [v214] 本地安全包装：单测桩只抽本函数时不一定带 v214 的定时器 helper，缺函数也要能正常对账。
      var cancelRec = function () { try { jieqiCancelReconcileRetry(); } catch (eNR1) {} };
      var scheduleRec = function (t, a) { try { jieqiUnlockScheduleReconcile(t, a); } catch (eNR2) {} };
      if (!jieqiUnlockDlg.active || jieqiUnlockDlg.busy) return;
      cancelRec();                                                             // [v214] 每次进入先清掉旧的自动重试定时器，避免叠加
      var attempt = Math.max(0, Math.round(Number(autoAttempt) || 0));         // 0=手动/首次，1~3=后台自动重试
      var term = jieqiUnlockDlg.term;
      if (jieqiIsOwned(term)) { jieqiUnlockReset(); showToastMessage('已解锁「' + jieqiTermName(term) + '」'); return; }
      jieqiUnlockDlg.busy = true;
      // [v216] 文案去机制词：等待确认用自然表达，不谈云端/账本/扣费。
      jieqiUnlockDlg.err = '马上就好，正在为你确认';
      jieqiUnlockDlg.detail = '请稍候，不用重复操作';
      jieqiUnlockReconcile(term, function (owned, p) {
        if (!jieqiUnlockDlg.active || jieqiUnlockDlg.term !== term) return;
        jieqiUnlockDlg.busy = false;
        // [v214] 对账失败/超时 ≠ 云端确认扣费结果：保持「待核对」状态，明确未重复扣、后台继续自动重试。
        //   绝不再写「暂不敢重扣 / 扣费结果未知，请点重试解锁」——那会让玩家以为必须反复手动点。
        if (!p || p.ok !== true) {
          jieqiUnlockDlg.step = 3;
          jieqiUnlockDlg.code = 'reconcile_pending';
          // [v216] 文案去机制词：后台继续自动确认，玩家侧只看到自然等待语。
          jieqiUnlockDlg.err = '马上就好，正在为你确认';
          jieqiUnlockDlg.detail = '请稍候，不用重复操作';
          scheduleRec(term, attempt + 1);                                      // 1.5s / 3s / 6s 退避自动重试，最多 3 次
          return;
        }
        if (owned) {
          cancelRec();                                                             // [v214] 已确认扣费成功，停掉后台重试
          jieqiUnlockReset();
          showToastMessage('已解锁「' + jieqiTermName(term) + '」');
          try { triggerHaptic('medium'); } catch (eHapRec) {}
          if (jieqiMode === 'view' && jieqiPhase === 'viewGrid') jieqiPhotoOpen(term - 1);
          return;
        }
        // [v207] 对账成功但云端余额不足：直接给「番薯不足」结论，不再回 step2 让玩家白点确认
        //   （那条路会再发一次 buy，真机吞回调时又卡 6s+6s，就是用户反复碰到的问题）。
        var cloudBank = Math.max(0, Math.round(Number(p && p.potatoBank) || 0));
        if (cloudBank < JIEQI_UNLOCK_COST) {
          cancelRec();                                                             // [v214] 已确认余额不足，结论已定，停掉后台重试
          jieqiUnlockDlg.step = 3;
          jieqiUnlockDlg.code = 'insufficient';
          jieqiUnlockDlg.err = '番薯不足，还差 ' + (JIEQI_UNLOCK_COST - cloudBank) + ' 颗';
          jieqiUnlockDlg.detail = '当前 ' + cloudBank + ' 颗 · 解锁需要 ' + JIEQI_UNLOCK_COST + ' 颗';
          jieqiUnlockDlg.bank = cloudBank;
          return;
        }
        // 云端明确回包 ok:true、有余额且 jieqiOwned 没这个节气：回到 step2，玩家再按「确认」才重发扣费。
        cancelRec();                                                              // [v214] 已确认未扣费，停掉后台重试
        jieqiUnlockDlg.step = 2;
        jieqiUnlockDlg.code = '';
        jieqiUnlockDlg.err = '';
        jieqiUnlockDlg.detail = '再确认一次就可以啦';
        jieqiUnlockDlg.bank = jieqiUnlockBank();
      });
    }
    // 对话框几何由 core 定义，渲染层照同一份坐标画、点击也按同一份判定。
    function jieqiUnlockLayout() {
      var cw = 424, chh = 268;
      var x = Math.round((VIEW_W - cw) / 2);
      var y = Math.round((VIEW_H - chh) / 2);
      var bw = 140, bh = 54, gap = 44;
      var bx = Math.round(x + (cw - (bw * 2 + gap)) / 2);
      var by = y + chh - bh - 24;
      return {
        x: x, y: y, w: cw, h: chh,
        btnW: bw, btnH: bh,
        no: { x: bx, y: by, w: bw, h: bh },
        yes: { x: bx + bw + gap, y: by, w: bw, h: bh },
        retry: { x: bx + bw + gap, y: by, w: bw, h: bh },   // [v185] step3 右按钮：先对账再重试
        ok: { x: Math.round(x + (cw - bw) / 2), y: by, w: bw, h: bh }
      };
    }
    function jieqiUnlockHit(px, py) {
      var L = jieqiUnlockLayout();
      // [v203] 热区四周各放宽容差 10px：两按钮间本来有 44px 空隙，扩完仍不重叠。
      //   真机上「看着按在否上、坐标差一点点」的情况一律算命中，不再出现按了没反应。
      var PAD = 10;
      var inside = function (r) {
        return !!r && px >= r.x - PAD && px <= r.x + r.w + PAD
          && py >= r.y - PAD && py <= r.y + r.h + PAD;
      };
      if (jieqiUnlockDlg.step === 3) {
        if (inside(L.retry)) return 'retry';
        if (inside(L.no)) return 'no';
        if (inside(L.ok)) return 'ok';
        return '';
      }
      if (inside(L.no)) return 'no';
      if (inside(L.yes)) return 'yes';
      return '';
    }
    // ===== 相册版相片（打印版）：屏上是「长按保存到相册 + 距下一节气」，实际存进相册的是另一张
    // ——白边左侧只写节气毛笔字（左下角留空），右侧二维码在上、品牌 logo 贴在二维码下方，不写「距下一节气」。
    // 资源放 res_ui（首屏必加载分包），不占 res_jieqi 的 4MB 余量。
    // 注意：本组 var（JIEQI_PRINT_LOGO_SRC / jieqiPrintAssetCache / jieqiPrintCanvas）与
    // jieqiPrintAsset() 已上移到 jieqiStartImages() 之前声明，禁止再挪回这里，否则顶层同步回调会黑屏。
    function whenJieqiPrintReady(cb) {
      var logo = jieqiPrintAsset('logo'), qr = jieqiPrintAsset('qr');
      var tries = 0;
      (function poll() {
        var settled = (logo.ready || logo.failed) && (qr.ready || qr.failed);
        if (settled || tries >= 20) { cb(logo, qr); return; }
        tries++;
        if (typeof setTimeout === 'function') setTimeout(poll, 100); else cb(logo, qr);
      })();
    }
    // 拼一张 2× 的打印版相片 → 导出临时文件。失败回调 null（调用方退回直接存原图）。
    function jieqiComposeAlbumPhoto(idx, cb) {
      var fa = jieqiAssets[idx];
      if (!fa || !fa.ready || !fa.image) { cb(null); return; }
      whenJieqiPrintReady(function(logo, qr) {
        try {
          var pW = 845, pH = 476, padX = 26, padTop = 26, band = 228;
          var CW = pW + padX * 2, CH = padTop + pH + band;
          var cv = jieqiPrintCanvas;
          if (!cv) {
            if (typeof wx !== 'undefined' && wx.createOffscreenCanvas) {
              try { cv = wx.createOffscreenCanvas({ type: '2d', width: CW, height: CH }); } catch (eOCR) { cv = null; }
            }
            if (!cv && typeof wx !== 'undefined' && wx.createCanvas) {
              try { cv = wx.createCanvas(); } catch (eCR) { cv = null; }
            }
            if (!cv) { cb(null); return; }
            jieqiPrintCanvas = cv;
          }
          if (cv.width !== CW) cv.width = CW;
          if (cv.height !== CH) cv.height = CH;
          var c = cv.getContext('2d');
          if (!c) { cb(null); return; }
          try { c.setTransform(1, 0, 0, 1, 0, 0); } catch (eST) {}
          c.clearRect(0, 0, CW, CH);
          // 拍立得白底（整张铺满，不留透明角）
          c.fillStyle = '#ffffff'; c.fillRect(0, 0, CW, CH);
          // 照片画面
          c.save();
          c.beginPath(); c.rect(padX, padTop, pW, pH); c.clip();
          c.fillStyle = '#d8dde8'; c.fillRect(padX, padTop, pW, pH);
          // [2026-12-08] 彩色规则同样管着相册：没在那个节气窗口内打开过（没解锁）→ 只能存**黑白版**。
          //   灰度用全分辨率 760 宽重建（比网格那版清楚），相册是给玩家打印/收藏的，糊了很难看。
          var printImg = fa.image;
          if (!jieqiIsOwned(idx + 1)) {
            var grayPrint = jieqiGrayFor(idx, 760) || jieqiGrayFor(idx, 512);
            if (grayPrint) printImg = grayPrint;
          }
          try { c.drawImage(printImg, padX, padTop, pW, pH); } catch (eDrawPrintPhoto) {}
          c.restore();
          var bandTop = padTop + pH;
          // 照片与白边之间的细金线
          c.strokeStyle = 'rgba(180,150,90,.45)'; c.lineWidth = 2;
          c.beginPath(); c.moveTo(padX + 14, bandTop + 10); c.lineTo(CW - padX - 14, bandTop + 10); c.stroke();
          // 左半边：只放节气毛笔字（6×4 sprite sheet 裁切，每格 360×180 2x），1.6 倍大字垂直居中；
          // 左下角刻意留空不放东西。字贴图内部已做「墨迹等高归一」，格内左缘固定 → 这里贴到 padX+2 即整体更靠左。
          var sheet = jieqiTitleSheet;
          if (sheet && sheet.ready && sheet.image) {
            var sx = (idx % 6) * 360, sy = Math.floor(idx / 6) * 180;
            var titleW = 320, titleH = 160; // 屏上 200×100 的 1.6 倍
            var titleX = padX + 2;
            var titleY = bandTop + Math.round((band - titleH) / 2);
            try { c.drawImage(sheet.image, sx, sy, 360, 180, titleX, titleY, titleW, titleH); } catch (eTPrint) {}
          }
          // 右半边：二维码在上、品牌 logo 贴其正下方；logo 的可视笔画宽度与二维码同宽
          // （logo.png 是 480×152，墨迹只占 442×93、四周有透明边，所以按 480/442 补偿放大，
          //   再把左缘往回挪 28/480 的透明边 → 墨迹左右两边正好与二维码对齐）。
          var qrSize = 148, colGap = 5, colTop = 14;
          var logoW = Math.round(qrSize * 480 / 442), logoH = Math.round(logoW * 152 / 480);
          var qrX = CW - padX - 16 - qrSize;
          var qrY = bandTop + colTop;
          if (qr && qr.ready && qr.image) {
            try { c.drawImage(qr.image, qrX, qrY, qrSize, qrSize); } catch (eQPrint) {}
          }
          if (logo && logo.ready && logo.image) {
            var lx = qrX - Math.round(28 * logoW / 480);
            var ly = qrY + qrSize + colGap;
            try { c.drawImage(logo.image, lx, ly, logoW, logoH); } catch (eLPrint) {}
          }
          var exported = false;
          function exportByCanvasMethod() {
            if (exported) return;
            try {
              if (cv.toTempFilePath) {
                var o2 = { x: 0, y: 0, width: CW, height: CH, destWidth: CW, destHeight: CH, fileType: 'png' };
                o2.success = function(res) { exported = true; cb((res && res.tempFilePath) || null); };
                o2.fail = function() { exported = true; cb(null); };
                cv.toTempFilePath(o2);
              } else { exported = true; cb(null); }
            } catch (eTTP) { exported = true; cb(null); }
          }
          var opts = {
            canvas: cv, x: 0, y: 0, width: CW, height: CH,
            destWidth: CW, destHeight: CH, fileType: 'png',
            success: function(res) { exported = true; cb((res && res.tempFilePath) || null); },
            fail: function() { exportByCanvasMethod(); } // 老版本对离屏 canvas 不支持时退回 canvas 自带的导出
          };
          try {
            if (typeof wx !== 'undefined' && wx.canvasToTempFilePath) {
              wx.canvasToTempFilePath(opts);
            } else exportByCanvasMethod();
          } catch (eExportPrint) { exportByCanvasMethod(); }
        } catch (eComposePrint) { cb(null); }
      });
    }
    // 长按相片保存到手机相册（wx.saveImageToPhotosAlbum + scope.writePhotosAlbum 授权链）：
    // 未请求过 → 保存时系统自动弹授权；拒绝过（=false）→ showModal 说明 + openSetting 引导开启后重存。
    // [2026-12-07 用户报「长按保存失败、存不进本地相册」] 加固四点：
    //   ① 保存前先过隐私协议（getPrivacySetting → requirePrivacyAuthorize）：微信 2023-09 起若用户没同意
    //      「用户隐私保护指引」里的相册权限，saveImageToPhotosAlbum 直接 fail（errno=104 /
    //      privacy permission is not authorized / api scope is not declared in the privacy agreement）。
    //      ⚠ 只调一次性的 requirePrivacyAuthorize，**绝不注册 onNeedPrivacyAuthorization**
    //      （注册会把平台切成自定义弹窗模式，v88 曾因此循环 errno=104）。
    //   ② 日期副本写失败 → 自动退回原图再存一次，不让「改文件名」这一步把保存搞挂。
    //   ③ 失败原因分类：隐私没同意 / 权限被拒 / 其它，分别给对应提示。
    //   ④ 原始 errMsg 落到 GameGlobal.__jieqiSaveDiag，真机不接 vConsole 也能截图定位。
    // 支持从网格直接长按某张（forceIdx）——用户报的「长按保存失败」有一部分是网格里长按只放大、没进保存。
    function jieqiSaveSelectedPhoto(forceIdx) {
      var idx = (typeof forceIdx === 'number' && forceIdx >= 0 && forceIdx <= 23) ? Math.floor(forceIdx) : jieqiSelected;
      if (idx < 0) return;
      if (typeof forceIdx !== 'number' && (jieqiMode !== 'view' || jieqiPhase !== 'viewPhoto')) return;
      var n = idx + 1;
      var filePath = 'res_jieqi/images/' + (n < 10 ? '0' + n : '' + n) + '.png';
      var savePath = filePath; // 合成打印版失败时退回存原图，保证一定能存
      function toastFail(msgText) { try { wx.showToast({ title: msgText || '保存失败', icon: 'none' }); } catch (eToastJ) {} }
      // 相册里的照片名＝当天日期（例：2026-12-07 → 20261207.png）。
      // 微信没有「指定相册文件名」的接口，只能先把图片复制到用户目录、用日期当文件名，
      // 再把这份副本交给 saveImageToPhotosAlbum —— iPhone 相册会以文件名作为照片名。
      function jieqiAlbumDatedName(p) {
        var ext = /\.jpe?g$/i.test(p || '') ? '.jpg' : '.png';
        var d = new Date();
        var mm = d.getMonth() + 1, dd = d.getDate();
        return '' + d.getFullYear() + (mm < 10 ? '0' + mm : mm) + (dd < 10 ? '0' + dd : dd) + ext;
      }
      function noteErr(msg, errno) {
        jieqiSaveErrMsg = (msg || '') + (errno ? (' [errno ' + errno + ']') : '');
        try { if (typeof GameGlobal !== 'undefined') GameGlobal.__jieqiSaveDiag = jieqiSaveErrMsg; } catch (eDiag) {}
      }
      // [v110 用户] 「不管用什么方法，一定要让玩家能保存到这张图」——相册接口走不通时的兜底链：
      //   ① wx.showShareImageMenu（基础库 2.14.3+，把图片分享给好友/文件传输助手，聊天里长按就能存，
      //      **完全不依赖 scope.writePhotosAlbum**，后台没声明也能用）；
      //   ② 该接口不存在（老基础库）→ 明确提示「截图保存」，这条路 100% 可用，绝不把玩家堵死。
      function offerSaveFallback(p, devHint) {
        var canShare = (typeof wx !== 'undefined' && typeof wx.showShareImageMenu === 'function');
        var line = devHint
          ? '开发侧还差一步：公众平台《用户隐私保护指引》要勾「相册（仅写入）」。\n'
          : '相册保存暂时不可用。\n';
        if (canShare) {
          line += '可以先把这张图发给「文件传输助手」或自己，在聊天里长按保存。';
        } else {
          line += '可以先截图保存这张图。';
        }
        try {
          wx.showModal({
            title: '保存这张图',
            content: line,
            confirmText: canShare ? '发给自己' : '知道了',
            showCancel: !!canShare,
            cancelText: '知道了',
            success: function (mr) {
              if (!mr.confirm || !canShare) return;
              try { wx.showShareImageMenu({ path: p || savePath }); }
              catch (eShareImg) { try { wx.showToast({ title: '请截图保存', icon: 'none' }); } catch (eToastShare) {} }
            }
          });
        } catch (eFallbackModal) {}
      }
      function handleSaveFail(msg, errno, p) {
        noteErr(msg, errno);
        var errnoN = Number(errno) || 0;
        // [v107] 分两类，别再混成一条让人无从下手的话：
        //   ① 「not declared」＝后台《用户隐私保护指引》里根本没勾「相册（仅写入）」——玩家点哪里都没用，
        //      这是开发侧配置问题，提示更新版本，原文进 diag/弹窗给开发看；
        //   ② 其它隐私/104＝用户还没同意或拒绝过，可以引导去设置页开。
        if (msg.indexOf('declared') >= 0) {
          // [v110] 「api scope is not declared in the privacy agreement」＝后台《用户隐私保护指引》
          //   没勾「相册（仅写入）」。这不是版本问题——更新多少版都没用，v107 那句「请更新到最新版本」
          //   会把人往错的方向带。开发/体验版把真因写给开发者；正式版给不误导的玩家话术。
          //   两种环境都**必须**给一条能真正拿到图的路（发给自己 / 截图），不能只弹「知道了」就结束。
          var envVer = '';
          try { envVer = (wx.getAccountInfoSync && wx.getAccountInfoSync().miniProgram.envVersion) || ''; } catch (eEnv) {}
          var devMode = !!envVer && envVer !== 'release';
          offerSaveFallback(p, devMode);
          return;
        }
        if (msg.indexOf('privacy') >= 0 || errnoN === 104) {
          try {
            wx.showModal({
              title: '保存到相册',
              content: '需要同意相册写入权限才能存图，请在设置中允许后重试。'
                + (msg ? ('\n(' + msg.slice(0, 42) + ')') : ''),
              confirmText: '去设置',
              success: function(mrPriv) { if (mrPriv.confirm) { try { wx.openSetting({}); } catch (eOpenPriv) {} } }
            });
          } catch (ePrivModal2) {}
          return;
        }
        if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
          // 明确拒绝过 → 系统不再弹授权窗，只能引导去设置页手动开启
          try {
            wx.showModal({
              title: '保存到相册',
              content: '需要「添加到相册」权限，请在设置中开启后重试',
              confirmText: '去设置', cancelText: '先不设置',
              success: function(mr) {
                if (mr.confirm) { try { wx.openSetting({}); } catch (eOpenJ) {} }
                else offerSaveFallback(p, false); // 不想去设置也给一条拿图的路
              }
            });
          } catch (eModalJ) {}
          return;
        }
        // 未知失败：也别让玩家空手而归——至少能「发给自己」或截图。
        offerSaveFallback(p, false);
      }
      // 真正落相册。allowFallback=true 时（存的是日期副本）失败会再用原图路径补一次。
      function saveNow(p, allowFallback) {
        try {
          wx.saveImageToPhotosAlbum({
            filePath: p,
            success: function() {
              noteErr('', 0);
              try { wx.showToast({ title: '已保存到相册', icon: 'success' }); } catch (eToastOkJ) {}
            },
            fail: function(errSave) {
              var msg = (errSave && errSave.errMsg) || '';
              var errno = (errSave && errSave.errno) || 0;
              if (!allowFallback) { handleSaveFail(msg, errno, p); return; }
              if (errno === 104 || msg.indexOf('privacy') >= 0) { handleSaveFail(msg, errno, p); return; }
              saveNow(savePath, false);
            }
          });
        } catch (eSaveJieqi) { handleSaveFail('exception: ' + (eSaveJieqi && eSaveJieqi.message), 0); }
      }
      function doSave() {
        // 先复制一份「日期命名」的副本再存；文件系统不可用则退回直接存原路径
        try {
          var fs = (typeof wx !== 'undefined' && wx.getFileSystemManager) ? wx.getFileSystemManager() : null;
          if (fs && fs.copyFile && wx.env && wx.env.USER_DATA_PATH) {
            var dest = wx.env.USER_DATA_PATH + '/' + jieqiAlbumDatedName(savePath);
            // [v315] 先探存在再删：目标文件通常不存在，直接 unlinkSync 会抛
            //   「unlinkSync:fail no such file」，每次存节气照都刷一条 [caught]。
            try { if (fs.accessSync) { fs.accessSync(dest); if (fs.unlinkSync) fs.unlinkSync(dest); } } catch (eUnlinkJ) {}
            fs.copyFile({
              srcPath: savePath,
              destPath: dest,
              success: function() { saveNow(dest, true); },
              fail: function() { saveNow(savePath, false); }
            });
            return;
          }
        } catch (eCopyJ) {}
        saveNow(savePath, false);
      }
      function runSaveFlow() {
        try {
          wx.getSetting({
            success: function(gs) {
              var st = gs.authSetting && gs.authSetting['scope.writePhotosAlbum'];
              if (st === false) {
                // 明确拒绝过：系统不再弹授权窗，只能引导 openSetting
                try {
                  wx.showModal({
                    title: '保存到相册',
                    content: '需要「添加到相册」权限，请在设置中开启',
                    confirmText: '去设置',
                    success: function(mr) {
                      if (!mr.confirm) return;
                      try {
                        wx.openSetting({
                          success: function(osRes) {
                            if (osRes.authSetting && osRes.authSetting['scope.writePhotosAlbum']) doSave();
                            else toastFail('未开启权限，已取消');
                          },
                          fail: function() { toastFail('保存失败'); }
                        });
                      } catch (eOpenSetJ) {}
                    }
                  });
                } catch (eModal2J) {}
              } else if (st === undefined) {
                // [v107] 首次保存：主动 wx.authorize 弹系统「允许保存到相册」，
                //   不再指望 saveImageToPhotosAlbum 的隐式授权弹窗——部分机型/开发者工具预览里
                //   那个隐式弹窗根本不出现，用户就卡在「找不到哪里点同意」。
                //   同意 → 直接存；拒绝/不支持 → 落到 doSave，由 save 的失败分类给提示（不会假装成功）。
                var goSave = function(errAuth) {
                  if (errAuth) noteErr('authorize fail: ' + ((errAuth && errAuth.errMsg) || ''), (errAuth && errAuth.errno) || 0);
                  doSave();
                };
                if (typeof wx.authorize === 'function') {
                  try { wx.authorize({ scope: 'scope.writePhotosAlbum', success: function() { doSave(); }, fail: goSave }); return; }
                  catch (eAuthJ) { goSave(eAuthJ); return; }
                }
                doSave();
              } else doSave(); // true=已授权直接存
            },
            fail: doSave
          });
        } catch (eSetJieqi) { doSave(); }
      }
      // 隐私协议闸门：没同意过就先拉平台隐私弹窗（默认模式），同意后再走授权+保存。
      // [v107 用户报「预览里点不进同意」] 两个硬事实：
      //   ① 小游戏**没有** <button open-type="agreePrivacyAuthorization">，「同意」只可能出现在**平台原生隐私弹窗**里；
      //   ② 开发者工具预览/预览真机里这个弹窗经常不出现（工具不支持），而 requirePrivacyAuthorize 一 fail，
      //      老代码就弹一条死胡同模态、把保存整条链掐断 —— 用户看到的就是「找不到哪里点同意」。
      // 现在改成：privacy 失败**不拦截**，继续往下走 wx.authorize(scope.writePhotosAlbum) →
      //   真机会弹系统「允许保存到相册」，用户点允许就能存；彻底不行时由 save 的失败分类给可操作提示。
      //   仍然**绝不注册 onNeedPrivacyAuthorization**（会把平台切成自定义模式，v88 就栽在这，errno=104 循环）。
      function withPrivacy(cb) {
        try {
          if (typeof wx === 'undefined' || typeof wx.requirePrivacyAuthorize !== 'function') { cb(); return; }
          var fire = function() { try { cb(); } catch (eFire) {} };
          try {
            wx.requirePrivacyAuthorize({
              success: fire,
              fail: function(errPriv) {
                noteErr('privacy not agreed: ' + ((errPriv && errPriv.errMsg) || ''), (errPriv && errPriv.errno) || 0);
                fire(); // 不掐断：交给 authorize / save 的用户授权弹窗
              }
            });
          } catch (eReqPriv) { fire(); }
        } catch (ePrivJ) { try { cb(); } catch (ePrivJ2) {} }
      }
      // 先把打印版拼出来（左下 logo、右下二维码），拼好再走隐私 → 授权 → 保存。
      try {
        jieqiComposeAlbumPhoto(idx, function(printPath) {
          if (printPath) savePath = printPath;
          withPrivacy(runSaveFlow);
        });
      } catch (eComposeEntry) { withPrivacy(runSaveFlow); }
    }
    function updateJieqi(dt) {
      if (!jieqiOpened) return;
      // [v143] 自动导览插在模式分支之前：首次相片停留完、第二次网格翻完后都由它推进。
      if (jieqiFood.active && jieqiFood.autoPhase) jieqiAutoTourUpdate(dt);
      // [v116] 惯性：松手后按速度继续滚一小段，指数衰减到停；手再次按下立刻取消。
      if (jieqiFood.active && jieqiFood.flinging && !jieqiFood.dragging) {
        var vdt = Math.max(0, Math.min(0.05, Number(dt) || 0));
        jieqiFoodScroll(jieqiFood.vel * vdt, true);
        jieqiFood.vel *= Math.pow(0.045, vdt);  // 约 0.5s 衰减到 4.5%
        if (Math.abs(jieqiFood.vel) < 18) { jieqiFood.vel = 0; jieqiFood.flinging = false; }
      }
      jieqiPhaseT += dt;
      // ===== 新过渡 1：跑马灯直接从右上方飞入，滑到顶部铺成横杠 =====
      if (jieqiPhase === 'enter') {
        if (jieqiPhaseT >= JIEQI_T_ENTER) { jieqiPhase = 'reveal'; jieqiPhaseT = 0; jieqiSweepIndex = 0; }
        return;
      }
      // ===== 新过渡 2：横杠往下逐张翻出 24 节气图（亮灯出现），黑背景同步铺开 =====
      if (jieqiPhase === 'reveal') {
        jieqiSweepIndex = Math.min(24, Math.floor(jieqiPhaseT / (JIEQI_T_REVEAL / 24)));
        // 等右下角最后一盏灯彻底灭掉（含 60ms 余量）再收尾。
        if (jieqiPhaseT >= jieqiRevealEndT()) {
          jieqiSweepIndex = 24; jieqiPhaseT = 0;
          // [2026-12-07 用户] 翻完之后一律再走一轮「左上→右下」边缘扫光：
          //   首次跑马灯（show）与第二次以后的观赏（view）完全一致，光只亮在卡片边缘。
          //   ⚠ 必须归零：这一帧渲染已经拿到 phase='sweep' + phaseT=0，
          //   若索引还留着 24，扫光窗口正好命中最后四格 → 右下角四张卡会白色闪光一帧。
          jieqiPhase = 'sweep';
          jieqiSweepIndex = 0;
        }
        return;
      }
      if (jieqiPhase === 'closeOut') {
        var cp = Math.min(1, jieqiPhaseT / JIEQI_T_CLOSE);
        var ce = cp < 0.5 ? 4 * cp * cp * cp : 1 - Math.pow(-2 * cp + 2, 3) / 2; // easeInOutCubic
        jieqiZoom = jieqiZoomFrom * (1 - ce);
        if (jieqiPhaseT >= JIEQI_T_CLOSE) jieqiFinishClose();
        return;
      }
      if (jieqiMode === 'view') {
        // ⚠ view 分支在 sweep 之前就 return，所以扫光必须在这里自己推进（否则 view 会卡死在 sweep 阶段，
        //   phaseT 一直涨、画面停在中途的扫光帧 —— 这是 2026-12-07 加「第二次也扫光」时最容易踩的坑）。
        if (jieqiPhase === 'sweep') {
          jieqiSweepIndex = Math.min(24, Math.floor(jieqiPhaseT / JIEQI_T_SWEEP_STEP));
          if (jieqiPhaseT >= jieqiSweepTotal()) {
            jieqiSweepIndex = 24; jieqiPhaseT = 0;
            jieqiPhase = 'viewGrid';   // 扫光走完 → 24 张全开
            jieqiSelected = -1;
            // [v161] 第 N 次打开都弹今日节气相片：停住等点收起，收净后必自动下滑（无「不弹相片」分支）。
            var _t = Number(jieqiTodayInfo && jieqiTodayInfo.term) || 1;
            if (_t < 1 || _t > 24) _t = 1;
            jieqiSecondAutoPhoto = true;
            jieqiTourAfterPhotoClose = true;
            jieqiPhotoOpen(_t - 1);
          }
          return;
        }
        // [v143] 网格停留计时已并入自动导览（jieqiAutoTourUpdate），此处不再二次触发。
        if (jieqiPhase === 'viewPhotoIn') {
          jieqiPhotoK = Math.min(1, jieqiPhaseT / JIEQI_T_PHOTO);
          if (jieqiPhaseT >= JIEQI_T_PHOTO) { jieqiPhotoK = 1; jieqiPhase = 'viewPhoto'; jieqiPhaseT = 0; }
        } else if (jieqiPhase === 'viewPhoto') {
          // [v163] 自动弹出的今日相片（含第 N 次正常打开 / 中途快进）满 3 秒自动收回；
          //   手动点开的其它节气相片仍由用户点收。jieqiPhotoClose 会给今日相片挂「收净必下滑」标记。
          if (jieqiSecondAutoPhoto && jieqiPhaseT >= JIEQI_FOOD_HOLD_SEC) jieqiPhotoClose();
        } else if (jieqiPhase === 'viewPhotoOut') {
          jieqiPhotoK = 1 - Math.min(1, jieqiPhaseT / JIEQI_T_PHOTO);
          if (jieqiPhaseT >= JIEQI_T_PHOTO) {
            jieqiPhotoK = 0; jieqiPhase = 'viewGrid'; jieqiPhaseT = 0; jieqiSelected = -1;
            // [v159] 第二次相片收净这一帧自动下滑；用户中途上滑/✕ 会由下面各清理点撤掉标记。
            if (jieqiTourAfterPhotoClose) { jieqiTourAfterPhotoClose = false; jieqiAutoTourBegin(false); }
          }
        }
        return;
      }
      if (jieqiPhase === 'gridIn') {
        if (jieqiPhaseT >= JIEQI_T_GRID) { jieqiPhase = 'sweep'; jieqiPhaseT = 0; jieqiSweepIndex = 0; }
      } else if (jieqiPhase === 'sweep') {
        // show 模式的扫光（view 模式的扫光在更上面的 view 分支里推进）。
        jieqiSweepIndex = Math.min(24, Math.floor(jieqiPhaseT / JIEQI_T_SWEEP_STEP));
        if (jieqiPhaseT >= jieqiSweepTotal()) {
          jieqiPhase = 'focus'; jieqiPhaseT = 0; jieqiSweepIndex = 24;
        }
      } else if (jieqiPhase === 'focus') {
        if (jieqiPhaseT >= JIEQI_T_FOCUS) { jieqiPhase = 'hold'; jieqiPhaseT = 0; }
      } else if (jieqiPhase === 'hold') {
        // [v165] 首次相片完整弹出后固定停 4 秒就切下一首 + 下滑，与 24jieqi.mp3 是否播完无关（用户定案）。
        //   24jieqi.mp3 到时会被 jieqiMusicStop() 掐断并切 jieqi_view.mp3，相片交 autoTour 与长卷同拍收回。
        var holdReady = jieqiPhaseT >= JIEQI_FIRST_PHOTO_HOLD_SEC;
        if (holdReady) {
          jieqiMode = 'view';
          jieqiPhase = 'viewGrid';
          jieqiPhaseT = 0;
          jieqiSweepIndex = 24;
          // [v158] 3 秒到 = 切下一首 = 开始下滑；今日相片保留这一拍，交 autoTour 与长卷同步收回。
          jieqiSelected = Math.max(0, Math.min(23, (Number(jieqiTodayInfo && jieqiTodayInfo.term) || 1) - 1));
          jieqiPhotoK = 1;
          jieqiPhotoAutoClosing = true;
          jieqiMusicStop();
          jieqiViewMusicStart();
          if (!jieqiAutoTourBegin(true)) {
            jieqiPhotoAutoClosing = false; jieqiSelected = -1; jieqiPhotoK = 0;
            jieqiBeginClose();
          }
          return;
        }
        // 异常兜底：音乐卡住不结束（onEnded 丢失）时，到安全上限仍强制下滑，避免卡死。
        if (jieqiPhaseT >= JIEQI_T_HOLD_MAX && jieqiMode === 'show') {
          jieqiPhaseT = JIEQI_FIRST_PHOTO_HOLD_SEC;
          jieqiSongEnded = true;
        }
      }
    }

    // 2026-09-30 三侠版：皮肤选择改为「中间放大、两侧缩小」的仿 3D 滚轮。
    // skinWheelScroll 为连续渲染位置（单位=卡片数，可越过 0/上界，渲染时按张数环绕取最短路径）；
    // skinWheelTargetScroll 为吸附目标；拖拽中两者跟手同步，松手后由 updateSkinWheel 缓动收敛。
    var skinWheelScroll = 0;
    var skinWheelTargetScroll = 0;
    var skinWheelDragging = false;      // 已超过起始阈值、确实在拖动
    var skinWheelDragArmed = false;     // 本次触摸可能演变成拖拽（起点不在点击控件上）
    var skinWheelDragStartX = 0;
    var skinWheelDragStartScroll = 0;
    var skinWheelPendingTap = '';       // '' | 'prev' | 'next'：侧卡/箭头「先按下、后确认」的点击
    var SKIN_WHEEL_DRAG_PX_PER_CARD = 138; // 横向拖过这么多像素即滚动一张
    var SKIN_WHEEL_DRAG_ARM_PX = 10;       // 超过该位移才判定为拖拽（避免吃掉点击）
    var stageSelectIndex = Math.max(MAIN_STAGE_START, stageIndex);
    var defaultLevel = clone(STAGES[stageIndex] || STAGES[0] || {});
    var level = normalizeLevel(loadLevel(stageIndex));
    var runtimeLevel = clone(level);
    var runtimeSpatial = null;
    var spatialQueryStamp = 1;
    var spatialWallsQuery = [];
    var spatialBumpersQuery = [];
    var spatialFoodsQuery = [];
    var spatialMagnetQuery = [];
    var SPATIAL_CELL_SIZE = 320;
    function addSpatialRange(map, item, minX, maxX) {
      var first = Math.floor(minX / SPATIAL_CELL_SIZE);
      var last = Math.floor(maxX / SPATIAL_CELL_SIZE);
      for (var cell = first; cell <= last; cell++) {
        var bucket = map[cell];
        if (!bucket) bucket = map[cell] = [];
        bucket.push(item);
      }
    }
    function rebuildRuntimeSpatialIndex() {
      var levelData = runtimeLevel || {};
      var spatial = { level: levelData, walls: Object.create(null), bumpers: Object.create(null), foods: Object.create(null) };
      var walls = Array.isArray(levelData.walls) ? levelData.walls : [];
      var bumpers = Array.isArray(levelData.bumpers) ? levelData.bumpers : [];
      var foods = Array.isArray(levelData.foods) ? levelData.foods : [];
      // 食物空间索引范围随「广州放大 1.32 倍」同步放大，避免放大后食物落在查询范围外而吃不到。
      var foodRange = 40 * (levelData.cityId === 'guangzhou' ? 1.32 : 1);
      for (var i = 0; i < walls.length; i++) {
        var wall = walls[i]; if (!wall) continue;
        addSpatialRange(spatial.walls, wall, Number(wall.x) || 0, (Number(wall.x) || 0) + Math.max(0, Number(wall.w) || 0));
      }
      for (var j = 0; j < bumpers.length; j++) {
        var bumper = bumpers[j]; if (!bumper) continue;
        var radius = Math.max(0, Number(bumper.r) || 0);
        addSpatialRange(spatial.bumpers, bumper, (Number(bumper.x) || 0) - radius, (Number(bumper.x) || 0) + radius);
      }
      for (var k = 0; k < foods.length; k++) {
        var food = foods[k]; if (!food) continue;
        addSpatialRange(spatial.foods, food, (Number(food.x) || 0) - foodRange, (Number(food.x) || 0) + foodRange);
      }
      runtimeSpatial = spatial;
    }
    function querySpatial(kind, minX, maxX, output) {
      output.length = 0;
      if (!runtimeSpatial || runtimeSpatial.level !== runtimeLevel) rebuildRuntimeSpatialIndex();
      var map = runtimeSpatial && runtimeSpatial[kind];
      if (!map) return output;
      var first = Math.floor(minX / SPATIAL_CELL_SIZE);
      var last = Math.floor(maxX / SPATIAL_CELL_SIZE);
      spatialQueryStamp += 1;
      if (spatialQueryStamp > 2000000000) spatialQueryStamp = 1;
      var stamp = spatialQueryStamp;
      for (var cell = first; cell <= last; cell++) {
        var bucket = map[cell];
        if (!bucket) continue;
        for (var i = 0; i < bucket.length; i++) {
          var item = bucket[i];
          if (!item || item.__spatialQueryStamp === stamp) continue;
          item.__spatialQueryStamp = stamp;
          output.push(item);
        }
      }
      return output;
    }
    rebuildRuntimeSpatialIndex();
    var player = null;
    var scene = 'loading';
    var pointerHeld = false;
    var lastInputX = 0, lastInputY = 0;
    var lastInputAt = 0; // 最后一次有效触摸的时间戳（外部音频看门狗用）
    var accumulator = 0;
    var lastTime = nowMs();
    var renderAccumulator = 1 / targetFps;
    var renderInterval = 1 / targetFps;
    // 运行期帧率自适应：当实测帧间隔持续劣于目标时，逐步抬高渲染间隔(减少每秒绘制帧数)，
    // 降低 CPU/GPU 填充压力，让帧率稳住而非跌到 30FPS 以下产生明显卡顿。对 low 档不启用
    // （其 renderInterval 已是 45FPS 的稳定目标，已在初始化时定好）。
    var baseRenderInterval = 1 / targetFps;
    var renderAdaptiveMin = baseRenderInterval;
    // [v233] 旧值是 ×1.8（60 档可一路降到约 33 帧）——玩家感知就是「卡了就再也回不到 60」。
    //   改成 ×1.3：60 档最低约 46 帧，仍是保命下限，但不会掉到肉眼无法接受的 33。
    var renderAdaptiveMax = lowDevice ? baseRenderInterval : baseRenderInterval * 1.3;
    var renderSlowStreak = 0;
    var renderFastStreak = 0;
    // [v340 云测优化] 非对局场景 30fps 渲染节流：首页/结算/暂停/面板等画面只有慢速呼吸动画，
    //   30fps 肉眼无差，但 canvas2d 的 CPU 开销与渲染帧率成正比——云测的智能探索大部分时间
    //   停在非对局画面（iOS 尤其贵），此节流直接砍掉近一半菜单期 CPU 与发热。
    //   对局/演出/死亡/慢镜/穿越门不节流；皮肤购买庆祝 2 秒内临时豁免（光效要满帧顺滑）。
    var UI_SCENE_THROTTLE_INTERVAL = 1 / 30;
    var UI_THROTTLE_SCENES = {
      menu: 1, loading: 1, paused: 1, score_tally: 1, game_over: 1,
      tutorial_comic: 1, unlock_gate: 1, portal_preview: 1, editor: 1, golden_skill_ad: 1
    };
    var lastDrawCostMs = 0;   // [v233] 最近一帧实测绘制耗时：判断「画得慢」还是「被通道阻塞」
    var lastRenderedScene = '';
    var forceCanvasReset = true;
    var cameraX = 0;
    var cameraY = 0;
    var cameraFollowInitialized = false;
    var screenShake = 0;
    var particles = [];
    var floatingTexts = [];
    var crows = [];
    var featherFx = [];   // 2026-10-09：小青吃乌鸦掉落的羽毛特效（瞬时视觉，不进存档点）
    var crowVanishFx = [];   // 2026-10-09：乌鸦被吃掉时位置的放射闪光线条（1 秒）
    var crowSpawnTimer = 0;
    var crowNextSpawn = 9999;
    var crowSpawnCount = 0;   // 本关已生成的乌鸦数（生成时序号 0 = 本关第一只），切关重置
    var uiHotspots = {};
    var runStats = createRunStats();
    var finishState = createFinishState();
    var deathTimer = 0;
    var deathLeaderboardShown = false;
    var gameOverState = { timer: 0, hold: GAME_OVER_HOLD_SECONDS, fade: GAME_OVER_FADE_SECONDS, leaderboardShown: false, recommendEligible: false, recommendShown: false };
    var soulState = { active: false, timer: 0, duration: SOUL_ASCEND_DURATION, x: 0, y: 0, particleTimer: 0 };
    var tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
    // —— 2026-10-01 杭州雄黄酒彩蛋：变蛇飞行状态机 ——
    // active 期间：不受重力、不判舌头物理，蛇头由手指位移直接驱动（targetX/targetY）。
    var snakeForm = {
      active: false, kind: 'bai', timer: 0, duration: SNAKE_FORM_DURATION,
      headX: 0, headY: 0, targetX: 0, targetY: 0,
      vx: 0, vy: 0, facing: 1, phase: 0, particleTimer: 0, segments: []
    };
    // 小青·超级贪吃：连吃队列的节流计时
    var greedyTongueTimer = 0;
    // 2026-10-01：贪吃「伸舌」状态机（idle → extend → retract）。
    // 舌尖 tipX/tipY 每帧推进，只有舌尖真正碰到食物才 collectFood（渲染与命中判定共用同一份坐标）。
    var greedyShot = {
      phase: 'idle', food: null,
      timer: 0, duration: 0, progress: 0,
      targetX: 0, targetY: 0, tipX: 0, tipY: 0, cooldown: 0
    };
    // 白娘子·水漫金山：每关 1 次「落地不死」，切关/重开即重置
    var floodFountainUsed = false;
    var floodFountainFx = { active: false, timer: 0, duration: 0.9, x: 0, y: 0, particleTimer: 0 };
    var tutorialHintTimer = 0;
    var tutorialInputSeen = false;
    var tutorialFlow = createTutorialFlowState();
    var menuIntroOpen = false;
    var menuPromptSeenThisSession = false;
    var loadingState = {
      timer: loadingAnimationHasStarted ? Math.max(0, (Date.now() - loadingAnimationStartMs) / 1000) : 0,
      startedAtMs: loadingAnimationHasStarted ? loadingAnimationStartMs : 0,
      waitStartedAtMs: Date.now(),
      duration: Math.max(0.1, Number(warmupConfig.duration) || (Number(warmupConfig.frameCount) || 40) / Math.max(1, Number(warmupConfig.fps) || 8)),
      animationStarted: loadingAnimationHasStarted,
      progress: loadingBaseProgress,
      completeFrameShown: false
    };
    function startupResourceProgress() {
      var imageTotal = startupImageAssets.length;
      var imageSettled = 0;
      for (var i = 0; i < imageTotal; i++) {
        if (startupImageAssets[i].ready || startupImageAssets[i].failed) imageSettled += 1;
      }
      var audioTotal = Math.max(0, Number(audioState.preloadTotal) || 0);
      var audioSettled = Math.max(0, Math.min(audioTotal, Number(audioState.preloadSettled) || 0));
      var total = imageTotal + audioTotal;
      var settled = imageSettled + audioSettled;
      var coreProgress = total > 0 ? settled / total : 1;
      return loadingBaseProgress + (1 - loadingBaseProgress) * coreProgress;
    }
    var uiPressVisual = '';
    var uiPressTimer = 0;
    var pendingUiAction = null;
    var toastState = { text: '', timer: 0 };
    // 2026-10-10 每日游戏完成飘字：玩完 1 局（阵亡或通关）任务 play_run 到账 +1 时，
    // 结算画面弹两行金色横幅「每日游戏完成 / 赠送1颗番薯」并喷彩带。原生 wx.showToast 不支持换行，
    // 且 playing 场景会被 showToastMessage 压制 —— 改为由 render 在结算层顶部绘制。
    // [2026-12-07] 关卡开场城市名字幕：进入关卡后中文大字+英文小字停留 1.5 秒，
    // 再 1 秒淡出。中文用隶书预渲染贴图（白字+描边+投影+字距），英文用系统字体。
    // 用 Date.now() 时间戳驱动，render 端只读取不改写。
    var STAGE_INTRO_HOLD_MS = 1500;
    var STAGE_INTRO_FADE_MS = 1000;
    var STAGE_INTRO_TITLE_SLUGS = {
      '森林': 'forest', '农村': 'rural', '上海': 'shanghai', '杭州': 'hangzhou',
      '广州': 'guangzhou', '香港': 'hongkong', '迪拜': 'dubai', '东京': 'tokyo',
      '巴黎': 'paris', '纽约': 'newyork', '墨西哥城': 'mexicocity', '台北': 'taipeinight'
    };
    var stageIntroTitleAssets = {};
    Object.keys(STAGE_INTRO_TITLE_SLUGS).forEach(function (t) {
      var _ta = makeOnDemandImageAsset('stage_intro/title_' + STAGE_INTRO_TITLE_SLUGS[t] + '.png');
      stageIntroTitleAssets[t] = _ta;
      // 12 张小图共约 420KB，进主包后一次性预解码，避免首次进关卡闪一帧系统字体
      startImageAsset(_ta, false);
    });
    var stageIntroState = { title: '', titleEn: '', startedAt: 0 };
    function activateStageIntro() {
      stageIntroState.title = String((runtimeLevel && runtimeLevel.title) || '');
      stageIntroState.titleEn = String((runtimeLevel && runtimeLevel.titleEn) || '');
      stageIntroState.startedAt = Date.now();
      // 提前触发当关城市名隶书图加载（未 ready 时 render 会回退到系统字体绘制）
      var _ta = stageIntroTitleAssets[stageIntroState.title];
      if (_ta) startImageAsset(_ta, false);
    }
    var playRewardBanner = { active: false, startedAt: 0, until: 0, duration: 6000 };
    function activatePlayRewardBanner() {
      playRewardBanner.active = true;
      playRewardBanner.startedAt = Date.now();
      playRewardBanner.until = playRewardBanner.startedAt + playRewardBanner.duration;
    }
    // 2026-10-10 切换皮肤弹层：可爱圆体、画面顶部 1/3、黄色半透明、无外框。
    // 出现后停留 holdMs(1s)，随后在 riseMs(1s) 内边向上移动边淡出。
    // 不走原生 wx.showToast（无法自定义字体/动画），由 render 顶层绘制。
    var skinSwitchBanner = { active: false, text: '', startedAt: 0, holdMs: 1000, riseMs: 1000, riseDist: 70 };
    function activateSkinSwitchBanner(text) {
      skinSwitchBanner.text = String(text || '');
      skinSwitchBanner.active = !!skinSwitchBanner.text;
      skinSwitchBanner.startedAt = Date.now();
    }
    var reviveOffer = { busy: false, cause: 'fall' };
    var rewardDialog = {
      active: false, mode: '', busy: false, message: '',
      adAvailable: false, adUsed: false, shareAvailable: false, shareUsed: false,
      energyAvailable: false, availablePlays: 0, adRemaining: 0, adMax: 0, adReserved: false,
      shareRemaining: 0, shareMax: 0,
      potatoAvailable: false, potatoBank: 0,
      // [V5.9.50] 三格番薯额度复活：quotaLeft=本命剩余格数；potatoShortAdAvailable=额度用尽后看短广告复活；
      //   potatoLongAdAvailable=库存番薯=0 时强制看长广告领 1 颗并复活。
      quotaPerLife: REVIVE_QUOTA_PER_LIFE, quotaUsed: 0, quotaLeft: REVIVE_QUOTA_PER_LIFE,
      // [v326] 每局主动复活剩余次数（render 状态条与说明文案共用）。
      runRevivesLeft: ACTIVE_REVIVES_PER_RUN, runRevivesCap: ACTIVE_REVIVES_PER_RUN,
      potatoShortAdAvailable: false, potatoLongAdAvailable: false,
      recoverText: '--:--', recoveryMinutes: Math.max(1, Math.round(RECOVERY_MS / 60000)),
      cooldownUntil: 0, cooldownText: '',
      stageToLoad: null, resetSession: true,
      claimed: false, claimSource: '', rewardBefore: 0, rewardAfter: 0
    };
    function formatShortCountdown(seconds) {
      seconds = Math.max(0, Math.ceil(Number(seconds) || 0));
      var m = Math.floor(seconds / 60), s = seconds % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    function continueMenuPlayAfterStatus() {
      if (scene !== 'menu') return;
      stageSelectOpen = false;
      menuPromptSeenThisSession = true;
      // 复习中途退出（教学关把 currentStage 拉回 0~2）：先把正式关进度还原，再走正常分流。
      if (progress && progress.tutorialSeen && tutorialRecapResumeStage >= 0 &&
          clampStageIndex(Number(progress.currentStage) || 0) < MAIN_STAGE_START) {
        endTutorialRecap(tutorialRecapResumeStage);
        tutorialRecapActive = false;
      }
      // [2026-10-31] 需求：连续 3 天（含）没登入的老玩家，回归时重弹一次教学关卡大图（当天仅一次）。
      if (tutorialRecapDue()) {
        tutorialRecapActive = true;
        tutorialRecapResumeStage = clampStageIndex(Number(progress.currentStage) || 0);
        progress.tutorialRecapDay = localDayKey();
        saveProgress();
        menuIntroOpen = true;
        return;
      }
      // [2026-10-31] 需求1：已经玩过教学关 → 不再弹教学引导大图。
      if (hasPlayedTutorialStages()) {
        menuIntroOpen = false;
        // 教学流程还没走完（中途退出）：不弹大图，直接从当前教学关接着打，
        // 否则玩家会被卡在正式关、再也进不去教学关。
        if (!progress.tutorialSeen) {
          var resumeStage = clampStageIndex(Number(progress.currentStage) || 0);
          if (resumeStage < MAIN_STAGE_START) {
            var resumeTutorial = function () { showToastMessage('继续教学关卡'); loadStage(resumeStage); startRun(true); };
            if (scenePackageReady) resumeTutorial();
            else whenScenePackageReady(resumeTutorial);
            return;
          }
        }
        openStageSelect();
        return;
      }
      menuIntroOpen = true;
    }
    function dismissMenuPlayStatusPopup(continueToPlay) {
      if (!dailyLoginPopup.active) return false;
      var shouldContinuePlay = continueToPlay !== false && !!dailyLoginPopup.continueToPlay;
      dailyLoginPopup.timer = 0;
      dailyLoginPopup.active = false;
      dailyLoginPopup.continueToPlay = false;
      if (shouldContinuePlay) continueMenuPlayAfterStatus();
      return true;
    }
    function showMenuPlayStatusPopup() {
      if (scene !== 'menu' || dailyLoginPopup.active) return;
      // 云端同步未完成前不弹窗：避免读到本地陈旧的 0（清缓存后首屏闪 0 再闪真实余额）。
      // 记下待弹标记，等 giftReady 在 update 里补弹一次，确保首屏即正确。
      if (!giftReady) { giftPendingStatusPopup = true; return; }
      refreshEconomyState();
      var eco = economyView();
      var now = nowMs();
      var cooldownSeconds = rewardDialog.cooldownUntil > now
        ? Math.max(0, Math.ceil((rewardDialog.cooldownUntil - now) / 1000))
        : Math.max(0, Number(eco.recoverSeconds) || 0);

      if (dailyLoginPopup.pending) {
        dailyLoginPopup.pending = false;
        dailyLoginPopup.title = '每日登入赠送';
        dailyLoginPopup.subtitle = '黄金番薯 ' + DAILY_LOGIN_REWARD + '颗';
      } else if (cooldownSeconds > 0 && (Number(eco.availablePlays) || 0) <= 0) {
        dailyLoginPopup.title = '冷却20分钟获得一命';
        dailyLoginPopup.subtitle = '剩余 ' + formatShortCountdown(cooldownSeconds);
      } else {
        // 2026-09-29 用户要求：去除「今日赠送已领」，改为展示番薯库存状态。
        dailyLoginPopup.title = '口袋里尚有 ' + Math.max(0, Math.round(Number(goldenPotatoBank()) || 0)) + ' 颗黄金番薯';
        dailyLoginPopup.subtitle = '';
      }
      dailyLoginPopup.timer = dailyLoginPopup.holdSeconds + dailyLoginPopup.fadeSeconds;
      dailyLoginPopup.active = true;
      dailyLoginPopup.continueToPlay = true;
      menuIntroOpen = false;
      stageSelectOpen = false;
    }

    var reviveCheckpoint = null;
    var rewardDialogInputLockedUntil = 0;
    var storedReviveResumeStarted = false;
    var bootReviveResumePending = false;
    var editorSecretTapCount = 0;
    var editorSecretTapStartedAt = 0;
    var editorSecretTapLastAt = 0;
    var editorButtonVisible = false;
    var goldenSkillState = {
      points: 1,
      stageAdUsed: false,
      menuActive: false,
      trigger: '',
      deathCause: '',
      anchorIndex: null,
      originX: VIEW_W * 0.5,
      originY: VIEW_H * 0.62,
      selected: null,
      gestureActive: false,
      phase: 'ready',
      aimAngle: 0,
      pullDistance: 0,
      power: 0,
      armed: false,
      timer: 0,
      countdownLocked: false,
      adBusy: false,
      uiOffsetX: 0,
      uiOffsetY: 0,
      gestureStartX: 0,
      gestureStartY: 0,
      targetX: VIEW_W * 0.5,
      targetY: VIEW_H * 0.78,
      dockDistance: 158,
      dockProgress: 0,
      aimStartX: 0,
      aimStartY: 0,
      aimDragX: 0
    };

    var editorAddGuard = { kind: '', at: 0 };
    var lastEditorMousePress = { at: 0, x: -9999, y: -9999 };
    var editorState = {
      returnScene: 'menu', selected: null, drag: null, dirty: false, cameraSnapshot: 0,
      playerSnapshot: null, collectedById: null, jumpStage: 0,
      viewport: clone(EDITOR_VIEWPORT), zoom: 1, minZoom: 0.12, maxZoom: EDITOR_MAX_ZOOM,
      cameraY: 0,
      fileDialog: { open: false, view: 'menu', dir: 'TOOLS', filename: '', files: [], selected: -1, page: 0, message: '', error: false, busy: false }
    };
    var unlockGateState = {
      active: false, targetStage: MIN_UNLOCKED_STAGE + 1, currentScore: 0, roundNumber: 1,
      threshold: 0, remaining: 0, unlocked: false, forcedTutorial: false, celebrating: false,
      formalNumber: 0, title: '', titleEn: '',
      nextFormalNumber: 0, nextTitle: '', nextTitleEn: '', nextThreshold: 0,
      celebrationTimer: 0, confetti: [],
      wheelOptions: [], wheelPosition: 0, wheelTarget: 0, wheelSelectedStage: MAIN_STAGE_START,
      wheelDragging: false, wheelMoved: false, wheelVelocity: 0, wheelStartY: 0, wheelLastY: 0, wheelLastAt: 0, wheelTapOffset: 0,
      wheelAutoSpin: false, wheelManualSelection: false, wheelAutoDirection: 1, wheelAutoSpeed: 1.8, wheelAutoTimer: 0
    };
    var tutorialComicState = {
      active: false,
      page: 0,
      totalPages: 4,
      pageTimer: 0,
      autoAdvanceSeconds: 5,
      targetStage: 0,
      entryTouchStartMs: -1
    };

    var portalState = {
      active: false, targetStage: -1, x: 0, y: VIEW_H * 0.5, baseY: VIEW_H * 0.5,
      radius: PORTAL_RADIUS, halfWidth: PORTAL_HALF_WIDTH, halfHeight: PORTAL_HALF_HEIGHT,
      screenBandY: NaN, spawnDuration: PORTAL_SPAWN_SECONDS,
      spawnTimer: 0, pulse: 0, triggered: false,
      floatPhase: 0, floatAmplitude: 5, floatSpeed: 1.15, floatOffset: 0,
      entryActive: false, entryTimer: 0, entryDuration: PORTAL_ENTRY_SECONDS, playerAlpha: 1
    };
    var portalTransitionState = {
      timer: 0,
      targetStage: -1,
      formalNumber: 1,
      title: '',
      titleEn: '',
      travelDuration: PORTAL_TRAVEL_SECONDS,
      whiteDuration: PORTAL_WHITE_SECONDS,
      whiteStarted: false,
      completing: false,
      roundAdvance: false,
      nextRound: 1,
      // [v317] 换轮白幕文案参数（普通穿越时为 0，render 侧据此判断是否画说明行）
      completedRound: 0,
      nextRoundLengthMultiplier: 0,
      nextRoundPhysicsMultiplier: 0,
      nextRoundCrowMultiplier: 0,
      nextRoundMirrorPattern: '',
      renderMode: portalEffectConfig.mode || 'auto',
      lastMode: 'none',
      lastError: ''
    };
    var portalPreviewState = {
      timer: 0,
      targetStage: MAIN_STAGE_START,
      formalNumber: 1,
      title: '穿越效果测试',
      titleEn: 'PORTAL EFFECT PREVIEW',
      travelDuration: Math.max(2, Number(portalEffectConfig.previewDuration) || 6),
      whiteDuration: Math.max(0.2, Number(portalEffectConfig.previewWhiteDuration) || 1),
      paused: false,
      speed: 1,
      renderMode: portalEffectConfig.mode || 'auto',
      lastMode: 'none',
      lastError: '',
      returnScene: 'editor'
    };

    var touchActiveCount = 0;
    var lastTouchStartMs = 0;
    var lastTouchStartX = -9999;
    var lastTouchStartY = -9999;
    var lastTouchEndMs = 0;
    var suppressNextRelease = false;
    var pauseSettingsDrag = '';

    function makePlayer() {
      return { x: runtimeLevel.start.x, y: runtimeLevel.start.y, vx: 170, vy: 10, r: 29.9, faceDir: 1,
        attachIndex: null, ropeLength: 0, animTime: 0, mouthOpen: 0, angle: 0, spin: 0.9,
        hitTimer: 0, hitDuration: 0.18, hitNormalX: 1, hitNormalY: 0, hitIntensity: 1, scale: 1,
        crowBlinkTimer: 0, crowBlinkDuration: CROW_BLINK_SECONDS, crowHitCooldown: 0,
        curlBlinkState: 0, curlBlinkTimer: 0.75 + Math.random() * 2.25, curlBlinkRepeats: 0,
        pressOpenTimer: 0, pressOpenDuration: PRESS_OPEN_DURATION, pendingAttachIndex: null, pendingAimAngle: null, tapGuideTimer: 0, tapGuideIndex: -1,
        attachSnapTimer: 0, attachSnapDuration: 0.10, verticalTongueTimer: 0, attachHoldTime: 0, tongueFailTimer: 0,
        skillInputLock: 0, fartTimer: 0, fartSpawnTimer: 0, fartDirection: 0,
        fartBoostTimer: 0, fartBoostDuration: GOLDEN_SKILL_BOOST_DURATION,
        fartBoostAngle: 0, fartBoostPower: 0,
        topEdgeSweetPotatoAt: 0,
        escapeTimer: 0, escapeCooldown: 0,
        gliding: 0, glideArmed: 0 };
    }
    var CURL_BLINK_HALF_SECONDS = 0.100;
    var CURL_BLINK_CLOSED_SECONDS = 0.150;
    var CURL_BLINK_DOUBLE_GAP_SECONDS = 0.140;
    function nextCurlBlinkDelay() {
      // 平均约3.7秒眨一次，并保留足够随机范围避免机械感。
      return 1.85 + Math.random() * 3.65;
    }
    function updateCurlBlink(dt) {
      if (!player) return;
      player.curlBlinkTimer = Number(player.curlBlinkTimer);
      if (!isFinite(player.curlBlinkTimer)) player.curlBlinkTimer = nextCurlBlinkDelay();
      player.curlBlinkTimer -= Math.max(0, Number(dt) || 0);
      var guard = 0;
      while (player.curlBlinkTimer <= 0 && guard++ < 8) {
        var state = Math.round(Number(player.curlBlinkState) || 0);
        if (state === 0) {
          // 每次眨眼开始时约有16%概率接一次自然的双眨。
          player.curlBlinkRepeats = Math.random() < 0.16 ? 1 : 0;
          player.curlBlinkState = 1;
          player.curlBlinkTimer += CURL_BLINK_HALF_SECONDS;
        } else if (state === 1) {
          player.curlBlinkState = 2;
          player.curlBlinkTimer += CURL_BLINK_CLOSED_SECONDS;
        } else if (state === 2) {
          player.curlBlinkState = 3;
          player.curlBlinkTimer += CURL_BLINK_HALF_SECONDS;
        } else if (state === 3) {
          if ((Number(player.curlBlinkRepeats) || 0) > 0) {
            player.curlBlinkRepeats = Math.max(0, Math.round(Number(player.curlBlinkRepeats) || 0) - 1);
            player.curlBlinkState = 4;
            player.curlBlinkTimer += CURL_BLINK_DOUBLE_GAP_SECONDS;
          } else {
            player.curlBlinkState = 0;
            player.curlBlinkTimer += nextCurlBlinkDelay();
          }
        } else {
          // 双眨之间短暂睁眼，再沿用同一组半闭→全闭→半闭帧；所有阶段按秒计时，与实际刷新率无关。
          player.curlBlinkState = 1;
          player.curlBlinkTimer += CURL_BLINK_HALF_SECONDS;
        }
      }
    }
    function setScene(next) {
      scene = next;
      // [v5.9.39] 把当前场景同步到全局，供主域 game.js 判断「开放数据域预热」的安全窗口。
      // 开放数据域首次创建是**同步阻塞**的（开发者工具实测 2660ms），一旦落在滚分/慢动作
      // 这类动画场景里，整段动画会冻住 —— 这正是用户报的「结算时明显卡顿」。
      try { if (typeof GameGlobal !== 'undefined') GameGlobal.__sxScene = next; } catch (eSceneBridge) {}
      // [v5.9.35] 一旦真的回到对局就撤下原生模板广告：兜底 closeRewardDialog 之外的
      // 复活成功、重开一局等路径，绝不让它残留在玩法画面上。
      if (next === 'playing') {
        try { if (nativeAdVisible) hideNativeAd(); } catch (ignoreNativeHide) {}
      }
      // [v144] 每次进入暂停面板都从「未确认」起步，避免上一次残留的两步确认态。
      if (next === 'paused') resetPauseSaveHomeArmed();
      if (next !== 'menu') {
        stageSelectOpen = false;
        jieqiMusicStop(); // 离开首页立即停节气音乐，避免残留到对局里
        jieqiViewMusicStop();
        jieqiOpened = false; jieqiPhase = 'idle'; jieqiPhaseT = 0;
        jieqiMode = 'show'; jieqiSelected = -1; jieqiZoom = 0; jieqiPhotoK = 0;
        // 任何实际游戏/教学/结算场景都禁止保留首页状态弹窗。
        dailyLoginPopup.active = false;
        dailyLoginPopup.continueToPlay = false;
      } else {
        // [2026-10-31 需求2] 回到首页 → 用云端台账校正番薯余额（后台消耗/其它设备变动都能同步），
        // 并补交离线期间没送达的发放/消耗。节流 15 秒，避免频繁切场景刷云调用。
        resyncGiftFromCloudThrottled(15000);
        // [24节气图鉴] 不再自动播放：每次回首页重置引导气泡，由用户点图鉴才打开。
        jieqiHintActive = true;
        jieqiHintT = 0;
      }
      // [v5.9.29] 进入「可静默同步」的场景时踢一下队列，别让待办一直等到轮询。
      try { if (silentCloudQueue.length) scheduleSilentCloudPump(1000); } catch (ePump) {}
      // [v254] onShow 在 playing 被挡下的番薯云校正，进入静止画面时补做一次。
      //   函数内部自带节流与同一道闸门，不会重复发、也不会在动画现场发。
      if (next === 'leaderboard' || next === 'game_over') {
        try { resyncGiftFromCloudThrottled(15000); } catch (eResyncStaticScene) {}
      }
      // [v232] 存档回包丢失的那一次：等玩家真的离开结算/暂停后，隔 1.5 秒静默补发一次。
      // [v232] 存档回包丢失的那一次：只在**回到首页**这种静止画面里、隔 2 秒静默补发一次。
      //   不在对局/过渡/结算里发，避免补发这条同步云调用把正在播的动画冻住。
      if (next === 'menu') {
        try { flushMergedPersist(); } catch (eMergedFlushMenu) {}   // [v235] 首页画面静止，欠的落盘在这里补齐
        try { schedulePendingProgressSave(2000); } catch (ePendSched) {}
      }
    }
    function cameraTargetXForPlayer() {
      if (!player || !runtimeLevel) return cameraX;
      return clamp(player.x - VIEW_W * 0.5, 0, Math.max(0, runtimeLevel.width - VIEW_W));
    }
    function sceneUsesPlayerCamera() {
      return scene === 'playing' || scene === 'paused' || scene === 'golden_skill' ||
        scene === 'golden_skill_ad' || scene === 'death' || scene === 'game_over' ||
        scene === 'soul_departure' || scene === 'finish_slowmo' || scene === 'score_tally';
    }
    function updateCameraFollow(dt, immediate) {
      if (!player || !runtimeLevel || !sceneUsesPlayerCamera()) return;
      var maxCameraX = Math.max(0, runtimeLevel.width - VIEW_W);
      var targetX = cameraTargetXForPlayer();
      if (immediate || !cameraFollowInitialized || !isFinite(cameraX)) {
        cameraX = targetX;
        cameraFollowInitialized = true;
      } else {
        // 时间制阻尼：60 / 90 / 120Hz 下速度一致，不依赖物理步数量。
        var followDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
        var followAlpha = 1 - Math.exp(-13.5 * followDt);
        cameraX += (targetX - cameraX) * followAlpha;

        // 严格安全区：即使高速弹射或某个逻辑分支提前结束，角色也不会离开画面。
        var safeLeft = Math.max(58, VIEW_W * 0.18);
        var safeRight = VIEW_W - safeLeft;
        var playerScreenX = player.x - cameraX;
        if (playerScreenX < safeLeft) cameraX = player.x - safeLeft;
        else if (playerScreenX > safeRight) cameraX = player.x - safeRight;
      }
      cameraX = clamp(cameraX, 0, maxCameraX);
      cameraY = 0;
    }
    function centerCameraOnPlayer(lockSeconds, deathLock) {
      // 保留旧调用接口，但不再创建锁定状态；只执行一次立即定位。
      updateCameraFollow(0, true);
    }
    function releaseDeathCameraLock() {
      cameraFollowInitialized = false;
    }
    function createRunStats() {
      return {
        score: 0, food: 0, deaths: 0, hearts: LIVES_PER_PLAY, stages: 0,
        combo: 0, multiplier: 1, comboTimer: 0, stageStartDeaths: 0,
        submitted: false, rank: 0, scoreValid: true, adReviveUsed: false, shareReviveUsed: false,
        // [V5.9.50] 本命番薯复活已用格数（HUD 三格，用完需看短广告）。checkpoint 恢复时会自动带上。
        revivePotatoUsed: 0,
        // [v326] 每局主动复活已用次数（短/长广告、分享、消耗次数、番薯合计；冷却复活不占且清零）。
        activeRevives: 0,
        foodScore: 0, flightScore: 0, tongueScore: 0, heightScore: 0, levelScore: 0,
        stageFoodScore: 0, stageFlightDistance: 0, stageFlightScore: 0,
        stageTongueCount: 0, stageTongueScore: 0, stageHeightScore: 0,
        stageLevelScore: 0, stageTotalScore: 0,
        stageFartPenalty: 0, stageCrowPenalty: 0, stageTimeScore: 0, stageStartTime: 0,
        collectedFoodKinds: []
    };
    }
    function createFinishState() {
      return {
        timer: 0, zoom: 1, tallyScore: 0, tallyFood: 0, tallyTimer: 0,
        poseIndex: 0, confettiTimer: 0, clearBonus: 0,
        heightScore: 0, heightBand: 0, stageTotal: 0,
        scoreItems: [], tallyValues: [0,0,0,0,0,0,0,0,0], leaderboardShown: false,
        tallyComplete: false, roundPortalTimer: 0, roundPortalStarted: false
      };
    }
    function resetTransientStageState() {
      tutorialInputSeen = false; tutorialHintTimer = runtimeLevel.isTutorial ? 4.5 : 0;
      // 2026-10-10 蝠侠·连击滑翔：每局/每次重置清空连击状态，避免上一局的武装或计时串到下一局。
      batComboGlide.armed = false; batComboGlide.armedAt = 0; batComboGlide.active = false; batComboGlide.timer = 0;
      player = makePlayer(); cameraX = 0; cameraY = 0; cameraFollowInitialized = false; particles = []; floatingTexts = []; screenShake = 0; pointerHeld = false; deathTimer = 0; deathLeaderboardShown = false;
      finishState = createFinishState();
      tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
      runStats.combo = 0; runStats.multiplier = 1; runStats.comboTimer = 0;
      runStats.stageStartDeaths = runStats.deaths;
      runStats.stageFoodScore = 0; runStats.stageFlightDistance = 0; runStats.stageFlightScore = 0;
      runStats.stageTongueCount = 0; runStats.stageTongueScore = 0;
      runStats.stageHeightScore = 0; runStats.stageLevelScore = 0; runStats.stageTotalScore = 0;
      runStats.stageFartPenalty = 0; runStats.stageCrowPenalty = 0; runStats.stageTimeScore = 0; runStats.stageStartTime = nowMs();
      runStats.collectedFoodKinds = [];
      // 2026-10-01：蛇形态 / 水漫金山 / 超级贪吃 的一次性状态，切关与重开都要归零。
      resetSnakeForm();
      floodFountainUsed = false;
      floodFountainFx = { active: false, timer: 0, duration: 0.9, x: 0, y: 0, particleTimer: 0 };
      resetGreedyShot();
      resetCrowState();
      resetTutorialFlowForStage();
    }
    function resetSnakeForm() {
      snakeForm = {
        active: false, kind: 'bai', timer: 0, duration: SNAKE_FORM_DURATION,
        headX: 0, headY: 0, targetX: 0, targetY: 0,
        vx: 0, vy: 0, facing: 1, phase: 0, particleTimer: 0, segments: []
      };
    }
    function resetSoulState() {
      soulState = { active: false, timer: 0, duration: SOUL_ASCEND_DURATION, x: 0, y: 0, particleTimer: 0 };
    }
    function resetGameOverState() {
      gameOverState = { timer: 0, hold: GAME_OVER_HOLD_SECONDS, fade: GAME_OVER_FADE_SECONDS, leaderboardShown: false, recommendEligible: false, recommendShown: false };
    }
    function returnToMenuAfterGameOver() {
      // [游戏圈推荐] 先取本局推荐标记，下面 resetGameOverState() 会清空它。
      var shownRecommendThisRun = !!gameOverState.recommendShown;
      clearReviveCheckpoint();
      runStats = createRunStats();
      runtimeLevel = clone(level);
      rebuildRuntimeSpatialIndex();
      runtimeLevel.foods.forEach(function(f) { f.collected = false; });
      player = null; cameraX = 0; cameraY = 0; cameraFollowInitialized = false; particles = []; floatingTexts = []; crows = []; featherFx = []; crowVanishFx = []; screenShake = 0; pointerHeld = false;
      tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
      leaderboardOpen = false; leaderboardAutoReturnToMenu = false; leaderboardScrollY = 0; deathTimer = 0; deathLeaderboardShown = false; menuIntroOpen = false; stageSelectOpen = false;
      reviveOffer.busy = false; closeRewardDialog();
      resetSoulState(); resetGameOverState();
      stopBgm();
      // [v5.9.37] 插屏唯一展示点：整局结束、即将回首页。
      // 三条进入路径（点「返回首页」/ 排行榜自动退出 / 结算页退出）都是玩家已决定离开这一局，
      // 属于真正的自然断点；不会盖住对局画面、也不会打断复活决策。
      // 失败静默、180 秒节流，绝不阻塞回首页——show 是异步的，广告没拉到也不影响菜单出现。
      // [2026-12-08 游戏圈推荐] 与广告错开：本局结算页展示了推荐按钮 → 跳过插屏，
      // 同一次结算只出现一个推广（优先推荐，拉新价值更高），玩家跳过推荐时下局照常走广告。
      if (!shownRecommendThisRun) {
        try { maybeShowInterstitialAd(); } catch (ignoreInterstitialAtExit) {}
      }
      setScene('menu');
    }

    // ===== [v140] 暂停面板「回到首页保存进度」 =====
    // [v144] 两步确认：第一次点=上传云端（按钮就地变「再点一次确认回首页」），
    //   第二次点=确认回首页。避免"点一下没反应、误以为没生效又点一下落到首页 PLAY"。
    //   防误触：上传出手后 400ms 内的第二次点击忽略，避免双击穿透两步。
    var PAUSE_SAVE_HOME_ARM_GUARD_MS = 400;
    var PAUSE_SAVE_HOME_MIN_SAVING_MS = 1000;  // [v164] 「保存中...」最短显示 1s：第一拍立刻弹，云端秒回也不抢字，满 1s 才切完成态
    // [v305] 外层兜底从 8s 放宽到 15s：内层 8s 看门狗一定先到，外层只处理「连看门狗都没跑起来」的极端情况，
    //   而且那时按「已保存 + 后台补发」收尾，绝不误报没存好（线上真机就是这样被误报的）。
    var PAUSE_SAVE_HOME_DONE_TIMEOUT_MS = 15000;
    var pauseSaveHomeArmed = false;
    var pauseSaveHomeArmedAt = 0;
    var pauseSaveHomeSaving = false;   // [v164] 第一下点击 → 上传中（按钮显示「保存中...」）
    var pauseSaveHomeSaveDone = false; // [v150] 云端回调/超时 → 保存完成（按钮显示「保存完成。再点一次回首页」）
    var pauseSaveHomeCloudDone = false; // [v160] 云端是否已出结果（成功/失败都算）
    var pauseSaveHomeCloudOk = false;   // [v160] 云端结果，延迟到最短显示时间后再播提示
    var pauseSaveHomeFailed = false;    // [v305] 明确没存好：按钮变「没存好，点此重试」，再点＝重新保存
    function resetPauseSaveHomeArmed() {
      pauseSaveHomeArmed = false; pauseSaveHomeArmedAt = 0;
      pauseSaveHomeSaving = false; pauseSaveHomeSaveDone = false;
      pauseSaveHomeCloudDone = false; pauseSaveHomeCloudOk = false; // [v160]
      pauseSaveHomeFailed = false; // [v305]
    }

    // [v232] 存档待补发：只存最后一份快照（覆盖写，后写的才是最新的），离开静止画面后静默补一次。
    var pendingProgressSave = null;
    var pendingProgressSaveTimer = null;
    function schedulePendingProgressSave(delayMs) {
      if (!pendingProgressSave || pendingProgressSaveTimer) return;
      pendingProgressSaveTimer = setTimeout(function () {
        pendingProgressSaveTimer = null;
        var snapLate = pendingProgressSave;
        if (!snapLate) return;
        if (!giftCloudEnabled() || devFreshMode()) { pendingProgressSave = null; return; }
        // [v305b] 开发者工具里补发也不发真云（与 saveAttempt 同因：注入层深序列化爆栈 + 同步阻塞）。
        if (isDevtools) { pendingProgressSave = null; return; }
        try {
          safeCloudCall({
            name: 'account',
            data: { action: 'save_progress', data: snapLate },
            success: function (resLate) {
              var lateOk = !!(resLate && resLate.result && resLate.result.ok === true);
              if (lateOk) pendingProgressSave = null;
              try {
                if (typeof GameGlobal !== 'undefined') {
                  GameGlobal.__saveProgressLateRetry = { at: Date.now(), ok: lateOk };
                }
              } catch (eDiagLate) {}
              try { console.log('[存档] 补发 ' + (lateOk ? 'ok' : 'fail')); } catch (eLogLate) {}
            },
            fail: function () { try { console.log('[存档] 补发 fail'); } catch (eLogLateF) {} }
          });
        } catch (eLateThrow) {}
      }, delayMs || 1500);
    }

    // ===== [v225] 过关计分板最下方「保存进度」=====
    // [v231] 用户定案：这个按钮**就是暂停面板那个保存**，同一套动作、同一套判定、只发一次。
    //   暂停那套之所以稳，是因为一次点击只发一条 save_progress（单飞）；
    //   而 v230 在计分板一出现就后台预热一次，玩家再点时两条写入撞在同一条云端记录上，
    //   云数据库写入冲突 → 回包失败 → 于是总显示「没存好」。这次把预热彻底去掉：
    //   点下去才发、只发一次，与暂停完全同构。画面仍旧只说「保存中… / 已保存 / 没存好，点此重试」。
    var tallySaveBusy = false;      // 正在保存（按钮显示「保存中…」）
    var tallySaveDone = false;      // 云端已确认保存（按钮显示「已保存」）
    var tallySaveFailed = false;    // 明确没存好（按钮显示「没存好，点此重试」，可再点）
    var tallySaveSeq = 0;           // 代次：离开计分板/重置后，迟到的回包一律作废
    // [v234] 「保存中…」必须先画上屏，再去碰会阻塞主线程的同步写入 / 云调用。
    //   现场证据：[jank] 帧间隔 9365ms scene=score_tally、[perf] fps=5 upd=0ms draw=1ms ——
    //   逻辑和绘制都是 0ms，帧却走了 9 秒，说明按下那一刻主线程就被同步 IPC 占住了。
    var tallySaveKickTimer = null;        // 已排队、但还没真正开始写的定时器
    var TALLY_SAVE_KICK_DELAY_MS = 48;    // ≈3 帧@60：够把「保存中…」画上屏，玩家感知不到这 48ms
    // [v254] 玩家点了三角形「下一关」按钮时还在「保存中」：等那一条写入真正发出（最多 48ms）就立刻进下一关，
    //   既不让手指白点一下，也不会因为跳关把还没发出的备份丢掉。
    var tallyPendingAdvance = false;
    // [v326] 结算页「看广告 +1 命」（用户 2026-12-14 定案）：每日限 3 次，本地计数跨局共享。
    //   命写进 runStats.hearts → 随 v325 续玩令牌走（保存→回首页→PLAY 续局不丢）；
    //   上限 LIVES_PER_PLAY + 3，防止刷满无限命。内存缓存 + 跨天才读 storage（避免每帧同步 IO）。
    var TALLY_AD_HEARTS_KEY = 'super_tongue_axi_v326_tally_ad_hearts';
    var TALLY_AD_HEARTS_DAILY_CAP = 3;
    var TALLY_AD_HEARTS_LIVES_CAP_BASE = 3;   // 起始命之外最多广告补到 +3
    var tallyAdHeartCache = null;
    function ensureTallyAdHeartCache() {
      var today = localDayKey();
      if (tallyAdHeartCache && tallyAdHeartCache.day === today) return;
      var st = null;
      try { st = wx.getStorageSync(TALLY_AD_HEARTS_KEY); } catch (e) {}
      tallyAdHeartCache = (st && typeof st === 'object' && st.day === today)
        ? { day: today, count: Math.max(0, Math.round(Number(st.count) || 0)) }
        : { day: today, count: 0 };
    }
    function tallyAdHeartsRemaining() {
      ensureTallyAdHeartCache();
      return Math.max(0, TALLY_AD_HEARTS_DAILY_CAP - tallyAdHeartCache.count);
    }
    function consumeTallyAdHeart() {
      ensureTallyAdHeartCache();
      tallyAdHeartCache.count += 1;
      try { wx.setStorageSync(TALLY_AD_HEARTS_KEY, tallyAdHeartCache); } catch (e) {}
    }
    function grantTallyAdHeart() {
      runStats.hearts = Math.min(LIVES_PER_PLAY + TALLY_AD_HEARTS_LIVES_CAP_BASE,
        Math.max(1, Math.round(Number(runStats && runStats.hearts) || 0)) + 1);
    }
    function tallySaveReset() {
      tallySaveSeq += 1;
      if (tallySaveKickTimer) { clearTimeout(tallySaveKickTimer); tallySaveKickTimer = null; }   // [v234] 别在下一关里补写上一关
      tallySaveBusy = false; tallySaveDone = false; tallySaveFailed = false;
      tallyPendingAdvance = false;
    }
    // 唯一收尾口：云端回包、8 秒看门狗、同步抛错全部走这里，按钮不可能停在「保存中…」。
    function tallySaveSettle(ok) {
      tallySaveBusy = false;
      tallySaveDone = !!ok;
      tallySaveFailed = !ok;
      showToastMessage(ok ? '进度已保存' : '没存好，请再点一次', 2.4);
    }
    function tallySaveProgressNow() {
      if (tallySaveBusy || tallySaveDone) return;   // 保存中/已保存不重复上传；没存好可再点
      tallySaveSeq += 1;
      var mySeq = tallySaveSeq;
      tallySaveBusy = true; tallySaveFailed = false;
      try { triggerHaptic('light'); playUiClickSound(); } catch (eTallyTap) {}
      showToastMessage('保存中…', 8.0);                              // 与暂停一致：按下 0ms 就有反馈
      // [v234] 关键：这里只翻转界面状态并排一个 3 帧后的启动器，
      //   绝不在这同一拍里做本地落盘 / 云调用 —— 那会把主线程占住，
      //   玩家按下去三四秒内看不到「保存中…」，还以为按钮没反应。
      if (tallySaveKickTimer) { clearTimeout(tallySaveKickTimer); tallySaveKickTimer = null; }
      tallySaveKickTimer = setTimeout(function () {
        tallySaveKickTimer = null;
        try { tallySaveRun(mySeq); } catch (eKick) { if (mySeq === tallySaveSeq) tallySaveSettle(false); }
      }, TALLY_SAVE_KICK_DELAY_MS);
    }
    // [v234] 真正的写入：本地落盘 + 云端备份（与暂停面板完全同一套动作，只调用一次）。
    //   本局已过关：暂停时留下的续玩档已经过期（它记的是「通关前那一刻」），
    //   先清掉再备份，避免换机恢复后又回到通关前重复打这一关。
    function tallySaveRun(mySeq) {
      if (mySeq !== tallySaveSeq || !tallySaveBusy) return;          // 已离开计分板 / 已重置：不许再写
      try { clearPauseResumeCheckpoint(); } catch (eTallyClearCp) {}
      try {
        saveProgressToCloud(function (ok) {
          if (mySeq !== tallySaveSeq) return;                        // 迟到的回包不得污染下一轮计分板
          if (!tallySaveBusy) return;
          tallySaveSettle(ok);
        }, { silent: true });   // [v232] 结论由按钮给；回包丢失时 saveProgressToCloud 自己按「已保存」收尾并排队补发
        // [v254] 玩家在保存途中点了三角形「下一关」按钮：写入已经发出，可以放人走了（错开一拍，别和云调用的同步阻塞挤在一起）。
        if (tallyPendingAdvance) setTimeout(function () { try { tallyAdvanceNextStage(); } catch (eAdvKick) {} }, 0);
      } catch (eTallyCloud) {
        if (mySeq === tallySaveSeq) tallySaveSettle(false);          // 同步抛错也必须收尾
      }
    }
    // [v254] 计分板「进下一关」的唯一入口：三角形「下一关」按钮走它，保存按钮与重玩按钮各自先 return。
    function tallyAdvanceNextStage() {
      tallyPendingAdvance = false;
      queueUiAction('next', function () {
        var finTut = stageIndex < MAIN_STAGE_START && clampStageIndex(stageIndex + 1) >= MAIN_STAGE_START;
        if (finTut && tutorialRecapActive) {
          var recapEnd = endTutorialRecap(Number(tutorialRecapResumeStage) >= 0 ? tutorialRecapResumeStage : MAIN_STAGE_START);
          menuIntroOpen = false; launchStagePortalTransition(recapEnd); return;
        }
        if (finTut) {
          progress.tutorialSeen = true; progress.currentStage = MAIN_STAGE_START;
          progress.firstThreeCleared = firstSequenceClearedCount(progress);
          progress.unlockedStage = Math.max(Number(progress.unlockedStage) || 0, MIN_UNLOCKED_STAGE);
          saveProgress(); menuIntroOpen = false; launchStagePortalTransition(MAIN_STAGE_START); return;
        }
        if (isTutorialStage()) { advanceStage(); startRun(true); return; }
        attemptAdvanceAfterTally();
      }, 'medium');
    }
    // 保存正在「已排队、还没发出」时，等它发出即走（≤48ms）；已在飞 / 已保存 → 立刻走。
    function tallyAdvanceOrWait() {
      if (tallySaveBusy && tallySaveKickTimer) { tallyPendingAdvance = true; return; }
      tallyAdvanceNextStage();
    }

    // [v164] 云端结果与「保存中...」显示解耦：云端随时可回，按钮至少停 1s 再切完成态。
    // [v305] 失败不再切「保存完成」态。旧实现无论成功失败都置 saveDone，
    //   于是线上出现「按钮写着『保存完成。再点一次回首页』、提示却写着『没存好』」的自相矛盾，
    //   而且第二下会带着没上传成功的状态直接回首页。现在失败＝复位成可重试态。
    function pauseSaveHomeFinishSave(ok) {
      if (!pauseSaveHomeArmed || pauseSaveHomeSaveDone || !pauseSaveHomeCloudDone) return;
      if (nowMs() - pauseSaveHomeArmedAt < PAUSE_SAVE_HOME_MIN_SAVING_MS) return;
      pauseSaveHomeSaving = false;
      if (!ok) {
        pauseSaveHomeArmed = false; pauseSaveHomeArmedAt = 0;
        pauseSaveHomeCloudDone = false; pauseSaveHomeCloudOk = false;
        pauseSaveHomeFailed = true;                 // 按钮就地变「没存好，点此重试」，再点＝重新保存
        showToastMessage('没存好，请再点一次', 3.0);
        return;
      }
      pauseSaveHomeFailed = false;
      pauseSaveHomeSaveDone = true;
      showToastMessage('进度已保存，请再点一次回首页', 3.0);
    }
    // 只上传玩家进度类数据；黄金番薯余额是服务端权威账本，绝不由客户端覆盖。
    function buildProgressSnapshotForCloud() {
      var out = {};
      function grab(key, value) {
        try { out[key] = JSON.parse(JSON.stringify(value)); } catch (e) { out[key] = null; }
      }
      grab('progress', progress);
      grab('settings', settings);
      grab('skin', skinState);
      grab('jieqiOwned', jieqiOwned);
      grab('foodEaten', foodEatenLoad());
      grab('playerProfile', playerProfile);
      grab('pauseResume', (function () { try { return wx.getStorageSync(PAUSE_RESUME_KEY) || null; } catch (e) { return null; } })()); // [v151] 整局续玩档一并备份
      return out;
    }
    function saveProgressToCloud(onDone, opts) {
      var silent = !!(opts && opts.silent);   // [v230] true=全程不弹提示，由调用方统一给结论
      var finished = false;
      var watchdog = null;
      var snapshot = {};
      var fields = [];
      // [v164] 暂停保存中：本函数内部 toast 全部静音，避免云端同帧回调把「保存中...」抢掉；
      //   完成提示由 pauseSaveHomeFinishSave 在满 1s 后统一弹。
      function cloudToast(msg, sec) {
        if (silent) return;                                        // [v230] 计分板保存：按钮自己报结论
        if (pauseSaveHomeSaving || pauseSaveHomeSaveDone) return;
        showToastMessage(msg, sec);
      }
      function finish(ok, reason, fieldsList) {
        if (finished) return;
        finished = true;
        if (watchdog) { try { clearTimeout(watchdog); } catch (eWd) {} watchdog = null; }
        var fs2 = fieldsList || fields || [];
        try {
          if (typeof GameGlobal !== 'undefined') {
            GameGlobal.__saveProgressDiag = { at: Date.now(), ok: !!ok, reason: String(reason || ''), fields: fs2 };
          }
        } catch (eDiag) {}
        try { console.log('[存档] ' + (ok ? 'ok' : 'fail') + ' ' + String(reason || '') + ' fields=' + fs2.join(',')); } catch (eLog) {}
        try { if (onDone) onDone(!!ok, reason); } catch (eCb) {}
      }
      // [v228] 真机兜底：wx.cloud.callFunction 偶发 success / fail **两个回调都不来**
      //   （云函数超时、通道被吞时就是这样）。没有死线的话，这次保存会永远停在「保存中…」。
      //   [v230] 8 秒没回包 → 立刻如实收尾为「没存好」（本地那一步上面已同步落盘），
      //   同时后台用同一份快照补发一次（save_progress 是幂等覆盖写，重发无副作用）。
      function armWatchdog() {
        if (watchdog) { try { clearTimeout(watchdog); } catch (eClr) {} }
        watchdog = setTimeout(function () {
          watchdog = null;
          if (finished) return;
          var snapCopy = snapshot;
          // [v232] 8 秒没回包**不等于没存住**：本地那份上面已经同步落盘，云端那份是幂等覆盖写，
          //   真正缺的只是一个回包（真机/调试器偶发两个回调都不来）。这时如实告诉玩家「已保存」，
          //   把这份快照挂到待补发队列，等离开计分板/回到首页这类静止画面时再静默补一次 ——
          //   绝不在按钮按下的同一帧再发第二条请求（那会再卡一帧、还可能撞写入冲突）。
          finish(true, 'slow-queued', fields);
          try { pendingProgressSave = snapCopy; } catch (ePend) {}
        }, 8000);
      }
      // 无论云端是否可用，先完整落本地。
      try { saveProgress(); saveSettings(); saveSkinState(); savePlayerProfile(); } catch (eLocal) {}
      // [v228] 快照构建也不允许把流程带崩：任何一格序列化异常都只是少备份，
      //   绝不能抛出去让调用方永远等不到 onDone（这正是「一直保存中」的另一条成因）。
      try { snapshot = buildProgressSnapshotForCloud() || {}; } catch (eSnap) { snapshot = {}; }
      try { fields = Object.keys(snapshot); } catch (eKeys) { fields = []; }
      if (!giftCloudEnabled()) {
        cloudToast('没存好，请稍后再试', 2.6);
        finish(false, 'cloud-off', fields);
        return;
      }
      // [v305] 通道抖动自动重试：callFunction 失败 / 回包非 ok 时最多再试 2 次（500ms、1500ms）。
      //   save_progress 是幂等覆盖写，重发零副作用；旧实现一次抖动就直接判「没存好」。
      //   最终仍失败 → 把这份快照挂进后台补发队列，等静止画面再静默补一次，不让备份彻底丢。
      var saveAttempts = 0;
      function queuePendingSave() {
        try {
          if (!pendingProgressSave) { pendingProgressSave = snapshot; schedulePendingProgressSave(2000); }
        } catch (eQueuePend) {}
      }
      function saveRetry() {
        if (watchdog) { try { clearTimeout(watchdog); } catch (eRetryClr) {} watchdog = null; }
        var waitMs = saveAttempts === 1 ? 500 : 1500;
        setTimeout(function () {
          if (finished) return;
          try { saveAttempt(); } catch (eRetryRun) { finish(false, 'throw', fields); }
        }, waitMs);
      }
      // [v305] 重试第 2 次起丢掉 pauseResume（整局续玩档，单字段就能占 30~40KB，是体积最大的风险项）：
      //   进度/设置/皮肤/图鉴/美食这些主数据一个不落，先保证「存档」这件事本身成功。
      function payloadForAttempt() {
        var keepAll = saveAttempts < 2;
        var big = 0;
        try { big = (JSON.stringify(snapshot) || '').length; } catch (eSizeProbe) { big = 0; }
        if (keepAll && big <= 200000) return snapshot;
        var out = {};
        for (var k in snapshot) {
          if (!Object.prototype.hasOwnProperty.call(snapshot, k)) continue;
          if (k === 'pauseResume') continue;
          out[k] = snapshot[k];
        }
        return out;
      }
      function saveAttempt() {
        saveAttempts += 1;
        try {
          var payload = payloadForAttempt();
          // [v232] 打一行上传体积：8 秒没回包时，第一个要排除的就是「payload 太大传不上去」。
          try { console.log('[存档] 第' + saveAttempts + '次发送 ' + (JSON.stringify(payload) || '').length + 'B fields=' + Object.keys(payload).join(',')); } catch (eSize) {}
          // [v305c] 惰性补装回调加固：启动时 wx.cloud 可能未就绪，这里再补一次（幂等，装过直接返回）。
          try { hardenWxCloudCallbacks(); } catch (eHardenLazy) {}
          // [v305b] 开发者工具里绝不发真云调用。现场证据（2026-12-14 10:58 截图）：
          //   [存档] 第1次发送 17008B → 红字 RangeError（t.deepSerialize → Array.map 递归爆栈）
          //   → [jank] 间隔段 4534ms scene=score_tally → [存档] ok slow-queued。
          //   IDE 的 callFunction 是同步阻塞 1~2.6 秒、回包/异常还要过注入层深序列化，8 秒看门狗
          //   随后把它记成 slow-queued，内部测试看到的就是「保存很慢 / 没存好」。
          //   本地那份在发云之前已同步落盘（saveProgress/saveSettings/...），云端备份在 IDE 内没有验证价值。
          //   真机（isDevtools=false）路径完全不变：仍走真云 + 自动重试 + 8 秒看门狗。
          if (isDevtools) {
            setTimeout(function () {
              if (finished) return;
              try { console.log('[存档] devtools 本地模拟成功（跳过云端，真机才真发）'); } catch (eDevLog) {}
              cloudToast('进度已保存', 2.6);
              finish(true, 'ok-devtools', fields);
            }, 150);
            return;
          }
          armWatchdog();
          safeCloudCall({
            name: 'account',
            data: { action: 'save_progress', data: payload },
            success: function (res) {
              var ok = !!(res && res.result && res.result.ok === true);
              if (!ok && saveAttempts < 3) { saveRetry(); return; }
              cloudToast(ok ? '进度已保存' : '没存好，请稍后再试', 2.6);
              if (!ok) queuePendingSave();
              finish(ok, ok ? 'ok' : 'bad-result', fields);
            },
            fail: function (err) {
              if (saveAttempts < 3) { saveRetry(); return; }
              cloudToast('没存好，请稍后再试', 2.6);
              queuePendingSave();
              finish(false, 'call-fail', fields);
            }
          });
        } catch (eCall) {
          if (saveAttempts < 3) { saveRetry(); return; }
          cloudToast('没存好，请稍后再试', 2.6);
          queuePendingSave();
          finish(false, 'throw', fields);
        }
      }
      saveAttempt();
    }
    // 暂停主动回首页：与结算回首页区分开，不弹插屏，避免盖住存档结果提示。
    function returnToMenuFromPause() {
      clearReviveCheckpoint();
      runStats = createRunStats();
      player = null; cameraX = 0; cameraY = 0; cameraFollowInitialized = false;
      particles = []; floatingTexts = []; crows = []; featherFx = []; crowVanishFx = [];
      screenShake = 0; pointerHeld = false;
      tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
      leaderboardOpen = false; leaderboardAutoReturnToMenu = false; leaderboardScrollY = 0;
      deathTimer = 0; deathLeaderboardShown = false; menuIntroOpen = false;
      stageSelectOpen = false; skinPanelOpen = false;
      // [v142] 单纯回首页：清掉待弹的每日登入状态框，避免回到首页后自动弹选关面板。
      giftPendingStatusPopup = false;
      dailyLoginPopup.active = false; dailyLoginPopup.pending = false;
      dailyLoginPopup.continueToPlay = false; dailyLoginPopup.timer = 0;
      reviveOffer.busy = false; closeRewardDialog();
      resetSoulState(); resetGameOverState();
      resetPauseSaveHomeArmed();   // [v144] 回首页后清两步确认态
      stopBgm();
      setScene('menu');
    }

    function beginGameOverSequence() {
      // [2026-12-08 游戏圈推荐] 破纪录判定须在 submitRunToLeaderboard 更新 bestScore 之前取旧值。
      var bestBefore = Math.max(0, Number(progress.bestScore) || 0);
      var scoreNow = Math.max(0, Number(runStats.score) || 0);
      var isNewRecord = !!(runStats.scoreValid !== false && scoreNow > 0 && scoreNow > bestBefore);
      submitRunToLeaderboard('game_over');
      // [v5.9.29] 阵亡一局同样要对账（本局可能用番薯弹射/复活过），但绝不在这里发请求：
      // 只入静默队列，等排行榜/计分板出来后再补平差额。
      try { reportBankOnStageClear('run_end_' + String(stageIndex)); } catch (ignoreBankAtRunEnd) {}
      resetSoulState();
      resetGameOverState();
      // 只在「破纪录 + 未在推荐冷却 + 组件可用」时给结算页显示推荐按钮；
      // 没有基础库/冷却中不显示，避免玩家点了才被拒。
      gameOverState.recommendEligible = isNewRecord && !recommendCoolingDown() && gameRecommendApiReady();
      setScene('game_over');
    }
    function leaderboardMaxScroll() {
      // 未上榜时列表末尾多一 行「你还没有上榜噢」提示，可滚动量相应 +1 行
      var rows = LEADERBOARD_LIMIT + (leaderboardNotOnList ? 1 : 0);
      return Math.max(0, rows * LEADERBOARD_ROW_HEIGHT - LEADERBOARD_VIEW_HEIGHT);
    }
    function clampLeaderboardScroll() {
      leaderboardScrollY = clamp(leaderboardScrollY, 0, leaderboardMaxScroll());
    }
    function startLeaderboardAutoScroll() {
      var view = computeGlobalLeaderboardView();
      // [v242] myRank=0 表示本机根本没有上榜成绩（清零后不再强制插自己那一行）
      var myRank = view ? Math.max(0, Math.round(Number(view.myRank) || 0)) : 0;
      leaderboardNotOnList = !(myRank > 0) || myRank > LEADERBOARD_LIMIT;
      // [v292 用户] 取消开榜自动巡览（原：第1名停 1 秒 → 3 秒滚到本人名次/末页）：
      //   本机未上榜时会滚到最后一页，云端条目少时（如 17 条）末页=9~17 名，1~8 名全程看不到。
      //   现改为开榜直接显示第 1 名起的榜单；本人名次靠高亮行自见，未上榜提示行仍在末尾。
      cancelLeaderboardAutoScroll();
      leaderboardScrollY = 0;
    }
    function updateLeaderboardAutoScroll(dt) {
      var s = leaderboardAutoScroll;
      if (!s) return;
      s.timer += dt;
      if (s.timer <= s.holdSec) { leaderboardScrollY = 0; return; } // 第 1 名停留 1 秒
      var t = Math.min(1, (s.timer - s.holdSec) / s.durSec);
      var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // easeInOutCubic
      leaderboardScrollY = s.fromY + (s.toY - s.fromY) * e;
      if (t >= 1) leaderboardAutoScroll = null;
    }
    function cancelLeaderboardAutoScroll() { leaderboardAutoScroll = null; }
    function scrollLeaderboardToRank(rank) {
      rank = Math.max(0, Math.round(Number(rank) || 0));
      if (!rank) { leaderboardScrollY = 0; return; }
      leaderboardScrollY = (rank - 1) * LEADERBOARD_ROW_HEIGHT - (LEADERBOARD_VIEW_HEIGHT - LEADERBOARD_ROW_HEIGHT) * 0.5;
      clampLeaderboardScroll();
    }
    function findCurrentPlayerRank() {
      for (var i = 0; i < leaderboard.length; i++) {
        var e = leaderboard[i];
        if (e && (e.isCurrent || (e.playerId && e.playerId === playerProfile.playerId))) return i + 1;
      }
      return lastSubmittedRank || (runStats && runStats.rank) || 0;
    }
    function buildOpenDataLocalRows() {
      var rows = [];
      for (var i = 0; i < leaderboard.length && rows.length < LEADERBOARD_LIMIT; i++) {
        var item = leaderboard[i];
        if (!item) continue;
        rows.push({
          nickname: item.nickName || '微信玩家',
          avatarUrl: item.avatarUrl || '',
          score: Math.max(0, Math.round(Number(item.score) || 0)),
          city: item.city || '',
          playerId: item.playerId || item.id || ('local_' + i),
          isCurrent: !!item.isCurrent || (!!item.playerId && item.playerId === playerProfile.playerId)
        });
      }
      var foundCurrent = false;
      for (var r = 0; r < rows.length; r++) if (rows[r].isCurrent) { foundCurrent = true; break; }
      if (!foundCurrent) {
        rows.push({
          nickname: playerProfile.nickName || '微信玩家',
          avatarUrl: playerProfile.avatarUrl || '',
          score: Math.max(0, Math.round(Number(progress.totalScore) || Number(progress.bestScore) || 0)),
          city: playerProfile.city || '',
          playerId: playerProfile.playerId || 'current_player',
          isCurrent: true
        });
      }
      rows.sort(function(a, b) { return b.score - a.score; });
      return rows.slice(0, LEADERBOARD_LIMIT);
    }
    // 玩家本人的展示信息（来自微信用户资料，城市自动填充），用于开放数据域注入“我”的行。
    function buildSelfInfo() {
      return {
        nickname: playerProfile.nickName || '微信玩家',
        avatarUrl: playerProfile.avatarUrl || '',
        score: Math.max(0, Math.round(Number(progress.bestScore) || Number(progress.totalScore) || 0)),
        city: playerProfile.city || ''
      };
    }
    function hasOpenDataLeaderboard() { return !!(openDataLeaderboard && openDataLeaderboard.isAvailable && openDataLeaderboard.isAvailable()); }
    function postOpenDataLeaderboardTouch(phase, px, py) {
      if (!hasOpenDataLeaderboard() || !openDataLeaderboard.touch) return false;
      var panelX = 44, panelY = 112, panelW = VIEW_W - 88, panelH = 720;
      var x = (px - panelX) / panelW * 690;
      var y = (py - panelY) / panelH * 1100;
      openDataLeaderboard.touch(phase, x, y);
      return true;
    }
    // 同城榜已移除：微信自 2023-10-20 起不再向任何用户资料接口下发省份/城市，无法自动获取玩家城市。
    // 排行榜仅保留好友榜，弹窗始终由本地/云端榜单数据驱动渲染；开放数据域仅作后台同步。
    function openLeaderboardAtPlayer(autoReturn, tab) {
      if (scene !== 'game_over' && scene !== 'paused' && scene !== 'menu' && scene !== 'death') return;
      console.log('[云榜] open scene=' + scene + ' local=' + leaderboard.length + ' ready=' + cloudLeaderboardReady + ' connected=' + cloudLeaderboardConnected);
      // 兼容旧调用：'friend' 视为 'total'（旧项目里"好友榜"已合并到"总榜单"维度）。
      var normalized = (tab === 'personal' || tab === 'city') ? 'personal' : 'total';
      leaderboardPreviousScene = scene;
      leaderboardOpen = true;
      leaderboardTab = normalized;
      leaderboardAutoReturnToMenu = !!autoReturn;
      leaderboardDrag.active = false;
      leaderboardScrollY = 0;
      // [v198] 5 分钟缓存：云端刚查过、且本地分数没变（cloudLbFetchedAt 未被 submit 清零）时，
      //   直接用现有榜单秒开——不发请求、不出「查询中」，避免每次开榜都耗流量且慢。
      if (cloudLbFetchedAt > 0 && nowMs() - cloudLbFetchedAt < CLOUD_LB_TTL_MS) {
        leaderboardLoading = false;
        leaderboardLoadToken++; // 作废可能残留的在途查询
        if (leaderboardLoadTimeout) { clearTimeout(leaderboardLoadTimeout); leaderboardLoadTimeout = null; }
        computeGlobalLeaderboardView();
        if (normalized === 'total') startLeaderboardAutoScroll(); // [v292] 现为：算未上榜态 + 重置到顶部（自动巡览已取消）
        else { cancelLeaderboardAutoScroll(); leaderboardNotOnList = false; leaderboardScrollY = 0; }
        try { draw(); } catch (eLbCachedDraw) {}
        if (hasOpenDataLeaderboard()) {
          setTimeout(function () {
            try { openDataLeaderboard.show('total', buildOpenDataLocalRows(), buildSelfInfo()); } catch (ignoreShow) {}
          }, 0);
        }
        return;
      }
      // [v197] 关键：点击当帧只做「显示反馈」，绝不发云端请求。
      //   立刻置查询中状态并强制渲染一帧，玩家点下马上看到会动的「排行榜查询中…」；
      //   云端 list / 开放数据域通信全部延到下一拍，避免和 UI 反馈挤在同一帧造成假死。
      leaderboardLoading = true;
      var loadToken = ++leaderboardLoadToken;
      try { draw(); } catch (eLbImmediateDraw) {}
      setTimeout(function () {
        if (loadToken !== leaderboardLoadToken || !leaderboardOpen) return;
        // 先基于本地 / 云端已有数据算一次视图，再用云端最新结果覆盖（云端优先级最高）。
        computeGlobalLeaderboardView();
        if (normalized === 'total') startLeaderboardAutoScroll(); // [v292] 同上：重置到顶部，不再自动巡览
        else { cancelLeaderboardAutoScroll(); leaderboardNotOnList = false; leaderboardScrollY = 0; }
        function finishLoad() {
          if (loadToken !== leaderboardLoadToken) return;
          if (leaderboardLoadTimeout) { clearTimeout(leaderboardLoadTimeout); leaderboardLoadTimeout = null; }
          leaderboardLoading = false;
          computeGlobalLeaderboardView();
          clampLeaderboardScroll();
        }
        // 云端最迟 8s 也要放行：断网/慢网不能让玩家一直盯着转圈。
        leaderboardLoadTimeout = setTimeout(function () {
          if (loadToken !== leaderboardLoadToken) return;
          if (!leaderboardLoading) return;
          leaderboardLoadTimeout = null;
          leaderboardLoading = false;
          computeGlobalLeaderboardView();
          clampLeaderboardScroll();
        }, 8000);
        refreshLeaderboardFromCloud(finishLoad);
        if (hasOpenDataLeaderboard()) {
          try { openDataLeaderboard.show('total', buildOpenDataLocalRows(), buildSelfInfo()); } catch (ignoreShow) {}
        }
      }, 0);
    }
    function switchLeaderboardTab(tab) {
      var normalized = (tab === 'personal' || tab === 'city') ? 'personal' : 'total';
      if (leaderboardTab === normalized) return;
      leaderboardTab = normalized;
      leaderboardDrag.active = false;
      if (normalized === 'total') startLeaderboardAutoScroll(); // [v292] 切回总榜单重置到顶部
      else { cancelLeaderboardAutoScroll(); leaderboardNotOnList = false; leaderboardScrollY = 0; }
      if (hasOpenDataLeaderboard()) {
        try { openDataLeaderboard.show(normalized, buildOpenDataLocalRows(), buildSelfInfo()); } catch (ignoreSwitchTab) {}
      }
    }
    // 合成一份"全部美食家"列表（含玩家本人），按总分倒序，取前 10，并把玩家本人插回。
    // testMode / 离线云端情况下，若数据太少（<50 条），会临时注入 ~1000 名虚拟玩家用于榜单占位（不入库）。
    function ensureGlobalLeaderboardSeed(currentRows) {
      var rows = Array.isArray(currentRows) ? currentRows.slice() : [];
      var threshold = 50; // 总玩家数低于这个值就补
      var target = 1000; // 目标占位数
      // [v190] 修复空榜：旧判据 `rows.length >= threshold || cloudLeaderboardReady` 有致命漏洞——
      //   cloudLeaderboardReady 只表示 wx.cloud.init 成功，并不代表真的从云端拉到数据。
      //   一旦初始化成功但 leaderboard/list 拉取失败、且本地缓存被清（换设备/清存储/首次进入），
      //   rows 为空却被判为"云端已聚合"而跳过种子 → 首页奖杯榜 + 暂停榜同时全空（两处共用本视图）。
      //   新判据：只要已有真实数据（本地缓存或云端回包）就不补；完全没数据才用种子兜底，绝不空榜。
      //   cloudLeaderboardConnected = 云端 list 成功回过一次包，是"真的连通"的可靠标志。
      //   有真实对手（>=2 行，含本地缓存）或云端确实回过包时信任真实数据；只有自己孤零一行才算"空"。
      if (rows.length >= 2 || cloudLeaderboardConnected) return rows;
      // 把 playerId+分数 哈希成数字种子（直接 Number(字符串) 会得到 NaN，导致虚拟玩家分数全为 NaN）
      var seedStr = (playerProfile.playerId || 'seed') + ':' + (myBestScoreForLeaderboard() || 0);
      var seed = 0;
      for (var si = 0; si < seedStr.length; si++) { seed = (seed * 31 + seedStr.charCodeAt(si)) % 233280; }
      if (!seed) seed = 12345;
      function rand() {
        // 简易确定性伪随机，便于同一玩家两次会话结果稳定
        seed = (Number(seed) * 9301 + 49297) % 233280;
        return seed / 233280;
      }
      var surnames = ['美食家', '吃货王', '甜品控', '辣味狂', '减肥失败', '街头老饕', '大胃王', '夜市侠', '碳水怪', '清凉一夏'];
      // 虚拟玩家分数上界：玩家本人分数太低（<200）时也强制有合理梯度，避免前 10 全 0 分没看头
      var best = Math.max(0, Math.round(myBestScoreForLeaderboard() || 0));
      var maxOther = Math.max(2400, Math.round(best * 2.4));
      // 分数幂律分布：rand 取 0.05~1 之间，让高分玩家少、低分玩家多（与真实榜接近）
      while (rows.length < target) {
        var u = Math.max(0.05, rand());
        var u2 = Math.max(0.05, rand());
        var v = Math.round(maxOther * (u * u2)); // 平方后差距更明显
        var sk = surnames[Math.floor(rand() * surnames.length)] || '美食家';
        rows.push({
          id: 'synthetic_' + rows.length + '_' + Math.floor(rand() * 1e6),
          playerId: 'synthetic_' + rows.length,
          nickName: sk + (Math.floor(rand() * 9990) + 10),
          avatarUrl: '',
          score: Math.max(0, v),
          bestScore: 0,
          city: '',
          food: 0,
          stages: 0,
          deaths: 0,
          createdAt: 0,
          updatedAt: 0,
          isCurrent: false
        });
      }
      return rows;
    }
    function myBestScoreForLeaderboard() {
      var best = Math.max(Math.max(0, Number(progress.bestScore) || 0), Math.max(0, Number(progress.totalScore) || 0));
      return best;
    }
    // 计算「总榜单 + 个人榜」共用视图：top10 + 玩家本人名次 + 击败百分比。
    // 每帧都会被渲染层调用（含 1000 条注入数据的排序），因此用 数据版本号+本人信息 做缓存，数据未变时直接返回。
    var globalLeaderboardViewCache = null;
    var globalLeaderboardViewCacheKey = '';
    function computeGlobalLeaderboardView() {
      var cacheKey = leaderboardDataVersion + '|' + myBestScoreForLeaderboard() + '|' + (playerProfile.playerId || '') + '|' + (playerProfile.nickName || '') + '|' + (cloudLeaderboardReady ? 1 : 0);
      if (globalLeaderboardViewCache && globalLeaderboardViewCacheKey === cacheKey) return globalLeaderboardViewCache;
      // 1. 已有数据：本地 leaderboard（loadLeaderboard 或云端刷新后）+ 强制插入玩家本人条目（若缺）
      var rows = [];
      try {
        for (var i = 0; i < leaderboard.length && rows.length < 100; i++) {
          var it = leaderboard[i];
          if (!it) continue;
          rows.push({
            id: it.id || '',
            playerId: it.playerId || it.id || '',
            nickName: String(it.nickName || '微信玩家'),
            avatarUrl: String(it.avatarUrl || ''),
            score: Math.max(0, Math.round(Number(it.score) || 0)),
            city: '',
            isCurrent: !!it.isCurrent || (!!it.playerId && it.playerId === playerProfile.playerId)
          });
        }
      } catch (e) {}
      // 2. 把玩家本人强制插入（如果不存在）
      var myId = playerProfile.playerId || 'current_player';
      var myScore = myBestScoreForLeaderboard();
      var myName = playerProfile.nickName || '微信玩家';
      var myAvatar = playerProfile.avatarUrl || '';
      var foundSelf = false;
      for (var j = 0; j < rows.length; j++) {
        if (rows[j].playerId && rows[j].playerId === myId) { rows[j].score = Math.max(rows[j].score, myScore); rows[j].isCurrent = true; foundSelf = true; break; }
      }
      // [v242]→[v278 用户定案 2026-12-13]：本地分一律不再自造排名行。总榜只显示云端真实上榜数据
      //   （leaderboard_players / 本地缓存的云端拉取结果）：云端榜里没有自己＝没上榜，
      //   个人页走「本机还没有上榜成绩」未上榜态。本地 totalScore（测试/离线攒的分）不再进榜，
      //   杜绝「本地测试分排第 1」的假名次（用户测试号「坚挺中年」即此问题）。
      //   榜上已有自己记录时仍合并刷新（score 取 max，见上方循环），正常玩家行为不变。
      //   myScore 仍用于个人页总分显示与视图缓存 key。
      // 3. testMode/云端未启用：注入虚拟玩家到 ~1000
      rows = ensureGlobalLeaderboardSeed(rows);
      // 4. 排序（按 score 倒序，平局按 playerId 字典序稳定）
      rows.sort(function(a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return String(a.playerId || '').localeCompare(String(b.playerId || ''));
      });
      // 5. 找玩家本人名次（0 = 本机没有上榜成绩）
      var myRank = 0;
      for (var k = 0; k < rows.length; k++) {
        if (rows[k].isCurrent || (rows[k].playerId && rows[k].playerId === myId)) { myRank = k + 1; break; }
      }
      var totalPlayers = Math.max(1, rows.length);
      // 击败百分比：你击败了 (排名外的人数 / 总人数)；分数相同时仍按名次算
      var beatPercent = myRank > 0 ? Math.round(Math.max(0, Math.min(100, (1 - (myRank - 1) / totalPlayers) * 100))) : 0;
      var top10 = rows.slice(0, 10).map(function(e) { return { id: e.id, playerId: e.playerId, nickName: e.nickName, avatarUrl: e.avatarUrl, score: e.score, isCurrent: e.isCurrent }; });
      // [v250] 总榜单支持下滑查看前 100 名（原前200）
      var top100 = rows.slice(0, 100).map(function(e) { return { id: e.id, playerId: e.playerId, nickName: e.nickName, avatarUrl: e.avatarUrl, score: e.score, isCurrent: e.isCurrent }; });
      globalLeaderboardView = {
        top10: top10,
        top100: top100,
        myRank: myRank,
        myScore: myScore,
        totalPlayers: totalPlayers,
        beatPercent: beatPercent,
        hasSelf: myRank > 0
      };
      globalLeaderboardViewCache = globalLeaderboardView;
      globalLeaderboardViewCacheKey = cacheKey;
      return globalLeaderboardView;
    }
    function closeLeaderboard() {
      if (hasOpenDataLeaderboard() && openDataLeaderboard.hide) { try { openDataLeaderboard.hide(); } catch (ignoreHide) {} }
      leaderboardOpen = false;
      leaderboardDrag.active = false;
      cancelLeaderboardAutoScroll();
      // [v197] 关闭即作废在途查询：旧回调不得再改状态或触发自动滚动。
      leaderboardLoading = false;
      leaderboardLoadToken++;
      if (leaderboardLoadTimeout) { clearTimeout(leaderboardLoadTimeout); leaderboardLoadTimeout = null; }
      if (leaderboardAutoReturnToMenu) returnToMenuAfterGameOver();
      leaderboardAutoReturnToMenu = false;
    }
    function beginLeaderboardDrag(px, py) {
      if (!pointInRect(px, py, uiHotspots.leaderboardList)) return false;
      cancelLeaderboardAutoScroll(); // 玩家手动拖动即接管，停止自动巡览
      leaderboardDrag = { active: true, startY: py, lastY: py, scrollStart: leaderboardScrollY, moved: false };
      return true;
    }
    function updateLeaderboardDrag(py) {
      if (!leaderboardDrag.active) return;
      var dy = py - leaderboardDrag.startY;
      if (Math.abs(py - leaderboardDrag.lastY) > 1) leaderboardDrag.moved = true;
      leaderboardDrag.lastY = py;
      leaderboardScrollY = leaderboardDrag.scrollStart - dy;
      clampLeaderboardScroll();
    }
    function endLeaderboardDrag() { leaderboardDrag.active = false; }

    function shuffledCopy(items) {
      var out = (items || []).slice();
      for (var i = out.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var temp = out[i]; out[i] = out[j]; out[j] = temp;
      }
      return out;
    }

    function resolveFoodPoolKind(token) {
      if (token !== 'fruit') return token;
      return FRUIT_FOOD_KINDS[Math.floor(Math.random() * FRUIT_FOOD_KINDS.length)];
    }

    function applyStageFoodTheme(targetLevel) {
      if (!targetLevel || targetLevel.isTutorial) return;
      var pool = STAGE_FOOD_POOLS[targetLevel.cityId] || STAGE_FOOD_POOLS[targetLevel.name];
      if (!pool || !pool.length) return;
      var foods = targetLevel.foods || [];
      var bag = [];
      var bagIndex = 0;
      function nextKind() {
        if (bagIndex >= bag.length) {
          bag = shuffledCopy(pool);
          bagIndex = 0;
        }
        return resolveFoodPoolKind(bag[bagIndex++]);
      }
      for (var i = 0; i < foods.length; i++) {
        var food = foods[i];
        if (!food || food.skillItem || food.kind === 'golden_sweet_potato') continue;
        // 2026-10-01：雄黄酒是杭州关彩蛋，不能被关卡食物池随机洗掉。
        if (food.kind === 'xionghuangjiu') continue;
        food.kind = nextKind();
        food.points = NORMAL_FOOD_POINTS;
        food.localThemeFood = true;
      }
    }

    // [v205] 森林/农村关地图「确保有苹果 + 西瓜」：
    //   原 applyStageFoodTheme 的 L1/L2 池里只有通用 'fruit' 占位，随机解析成苹果/橙子/西瓜/葡萄之一
    //   （每次独立随机），导致苹果/西瓜只是「可能刷出」而非保证——某些局一个都没有。
    //   这里在主题覆盖之后兜底：森林(L1,forest)/农村(L2,rural)若缺苹果或西瓜，
    //   就在随机位置挑一个普通食物槽（跳过技能/彩蛋/金番薯）替换成缺失的水果，位置随机、不破坏关卡布局。
    //   两关 level_pack 均无 roundLayouts，第2轮 clone 也会继承本函数结果；仍在 startRun/编辑器返回两处都调用。
    function ensureForestRuralFruits(targetLevel) {
      if (!targetLevel || targetLevel.isTutorial) return;
      var name = targetLevel.name;
      var cityId = targetLevel.cityId || '';
      if (name !== 'L1' && name !== 'L2' && cityId !== 'forest' && cityId !== 'rural') return;
      var foods = targetLevel.foods || [];
      function countKind(kind) {
        var n = 0;
        for (var a = 0; a < foods.length; a++) if (foods[a] && foods[a].kind === kind) n++;
        return n;
      }
      var hadApple = countKind('fruit_apple') > 0, hadMelon = countKind('fruit_watermelon') > 0;
      // 可替换槽：非技能、非彩蛋、非金番薯，且当前不是苹果/西瓜本身。
      var candidates = [];
      for (var j = 0; j < foods.length; j++) {
        var f = foods[j];
        if (!f || f.skillItem || f.eggItem || f.kind === 'golden_sweet_potato'
          || f.kind === 'xionghuangjiu' || f.kind === 'fruit_apple' || f.kind === 'fruit_watermelon') continue;
        candidates.push(f);
      }
      candidates = shuffledCopy(candidates);  // 位置随机
      var ci = 0;
      if (!hadApple && ci < candidates.length) {
        var fa = candidates[ci++];
        fa.kind = 'fruit_apple'; fa.points = NORMAL_FOOD_POINTS; fa.localThemeFood = true;
      }
      if (!hadMelon && ci < candidates.length) {
        var fw = candidates[ci++];
        fw.kind = 'fruit_watermelon'; fw.points = NORMAL_FOOD_POINTS; fw.localThemeFood = true;
      }
      try {
        if (typeof GameGlobal !== 'undefined') {
          GameGlobal.__forestRuralFruitDiag = {
            name: name, cityId: cityId,
            apple: countKind('fruit_apple'), melon: countKind('fruit_watermelon'),
            addedApple: !hadApple, addedMelon: !hadMelon, foodCount: foods.length
          };
        }
      } catch (eFruitDiag) {}
    }

    // —— 雄黄酒彩蛋投放（2026-10-10 重写）——
    // 用户规则：只要穿戴白娘子/小青，任何关卡都会出现「有且仅有 1 盅」雄黄酒，位置每局随机。
    // 历史沿革：
    //   2026-10-01 初版只投杭州关；2026-10-09 改为尊重关卡 JSON 的固定设计位（杭州 @1367）；
    //   2026-10-10 用户要求放开到「所有关卡 + 随机位置」，固定位逻辑作废（JSON 里的 f_xionghuangjiu
    //   坐标只作为占位，会在下方被随机落点覆盖）。
    // 未穿戴蛇娘皮肤时把雄黄酒撤掉，避免普通玩家吃到彩蛋酒却没有任何反应（它会是 200 分普通食物）。
    function ensureSnakeMaidEggFood(targetLevel) {
      if (!targetLevel) return;
      var foods = targetLevel.foods || [];
      var egg = null;
      for (var i = 0; i < foods.length; i++) {
        if (foods[i] && foods[i].kind === 'xionghuangjiu') { if (!egg) egg = foods[i]; else foods.splice(i--, 1); }
      }
      if (!snakeMaidEggEnabled()) {
        if (egg) foods.splice(foods.indexOf(egg), 1);
        targetLevel.foods = foods;
        return;
      }
      if (!egg) {
        egg = { id: 'f_xionghuangjiu', x: 0, y: 360, kind: 'xionghuangjiu', points: XIONG_HUANG_JIU_POINTS, collected: false, eggItem: true };
        foods.push(egg);
      }
      var spot = pickRandomEggSpot(targetLevel);
      egg.x = spot.x;
      egg.y = spot.y;
      egg.kind = 'xionghuangjiu';
      egg.points = XIONG_HUANG_JIU_POINTS;
      egg.eggItem = true;
      egg.collected = false;
      targetLevel.foods = foods;
    }

    // 投放条件：穿戴白娘子/小青 + 非教学关（教学关加彩蛋会打断引导）。
    function snakeMaidEggEnabled() {
      return !isTutorialStage() && (isBainiangziSkinActive() || isXiaoqingSkinActive());
    }

    // 随机落点：在关卡可玩区域里采样，尽量避开墙体、离出生点/其它食物有距离。
    // 采样若干次取「离其它食物最远」的候选；一次都不合规则退回 1/3 处（与旧兜底一致）。
    function pickRandomEggSpot(targetLevel) {
      var W = Number(targetLevel.width) || 7000;
      var H = Number(targetLevel.height) || 960;
      var walls = targetLevel.walls || [];
      var foods = targetLevel.foods || [];
      var startX = Number((targetLevel.start && targetLevel.start.x) || 0);
      var minX = Math.min(320, W * 0.25), maxX = Math.max(minX + 1, W - 320);
      var minY = 140, maxY = Math.max(minY + 1, Math.min(H - 140, H * 0.62));
      var best = null;
      for (var t = 0; t < 80; t++) {
        // 先取整再判墙：否则浮点边界（x=墙边+46.4）取整后可能翻到墙内（46 → 47 越界）。
        var x = Math.round(minX + Math.random() * (maxX - minX));
        var y = Math.round(minY + Math.random() * (maxY - minY));
        if (eggSpotHitsWall(x, y, walls)) continue;
        if (Math.abs(x - startX) < 220) continue;
        var d = eggSpotFoodDistance(x, y, foods);
        if (!best || d > best.d) best = { x: x, y: y, d: d };
        if (d >= 130) break;
      }
      if (!best) best = scanEggSpotFallback(targetLevel, minX, maxX, minY, maxY, walls, startX);
      return best;
    }

    // 采样全被拒时的兜底（实测约 0~1% 概率）：从 1/3 处向两侧交替扫描，取第一个不压墙、
    // 离出生点够远的点 —— 保证酒盅不会埋进墙里吃不到。
    function scanEggSpotFallback(targetLevel, minX, maxX, minY, maxY, walls, startX) {
      var seed = clamp((Number(targetLevel.width) || 7000) / 3, minX, maxX);
      var baseY = clamp(360, minY, maxY);
      // 先扫 y=360 这条线；万一整条线都被墙占满（实测约 0.06%），再换几条高度重试，
      // 保证酒盅一定落在可吃的空处。
      var ys = [baseY, baseY - 100, baseY + 100, baseY - 200, baseY + 200, minY + 30, maxY - 30, (minY + maxY) * 0.5];
      var span = Math.max(0, maxX - minX);
      for (var yi = 0; yi < ys.length; yi++) {
        var y = clamp(ys[yi], minY, maxY);
        for (var step = 0; step <= span; step += 60) {
          var cands = step === 0 ? [seed] : [seed - step, seed + step];
          for (var i = 0; i < cands.length; i++) {
            var x = cands[i];
            if (x < minX || x > maxX) continue;
            if (eggSpotHitsWall(x, y, walls)) continue;
            if (Math.abs(x - startX) < 220) continue;
            return { x: Math.round(x), y: Math.round(y), d: 0 };
          }
        }
      }
      return { x: Math.round(seed), y: Math.round(baseY), d: 0 };
    }

    // 墙体是左上角基准 {x,y,w,h}；pad = 食物半径 + 余量，避免酒盅埋进墙里吃不到。
    function eggSpotHitsWall(x, y, walls) {
      var pad = 46;
      for (var i = 0; i < walls.length; i++) {
        var w = walls[i];
        if (!w) continue;
        var wx = Number(w.x) || 0, wy = Number(w.y) || 0, ww = Number(w.w) || 0, wh = Number(w.h) || 0;
        if (x >= wx - pad && x <= wx + ww + pad && y >= wy - pad && y <= wy + wh + pad) return true;
      }
      return false;
    }

    function eggSpotFoodDistance(x, y, foods) {
      var best = 1e9;
      for (var i = 0; i < foods.length; i++) {
        var f = foods[i];
        if (!f || f.kind === 'xionghuangjiu') continue;
        var dx = Number(f.x) - x, dy = Number(f.y) - y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) best = d;
      }
      return best;
    }

    // 2026-10-05：杭州关「随机放置重新设计」——每局沿全长随机散布锚点与食物，
    // 雄黄酒由 ensureSnakeMaidEggFood 重新投放（2026-10-10 起为随机位置）。地图已加长（level_pack.json 的 L4 width）。
    // 2026-10-09 已停用：用户在关卡编辑器手工设计了固定杭州地图（level_pack.json 的 L4），
    // startRun 不再调用本函数。想恢复随机布局，在 startRun 里恢复调用即可（雄黄酒钉位逻辑
    // 仍由 ensureHangzhouEggFood 兜底，但固定地图版本会尊重 JSON 里的设计位置）。
    function randomizeHangzhouLayout(targetLevel) {
      if (!targetLevel || targetLevel.cityId !== 'hangzhou') return;
      var W = Number(targetLevel.width) || 7000;
      var H = Number(targetLevel.height) || 960;
      // 2026-10-05 用户要求：杭州关锚点一律落在「地图上方 1/3」区域内（y ≤ H/3），不再出现在下方。
      // 2026-10-05 补充：关卡长度已与底图左右对齐（backgroundTravelRatio=1），沿全长加密散布足够多的闯关道具。
      var topZone = H / 3;
      var anchors = [];
      var gap = 230 + Math.random() * 70;
      var x = 360, aIdx = 0;
      while (x < W - 300) {
        anchors.push({ id: 'hz_a' + (aIdx++), x: Math.round(x), y: Math.round(130 + Math.random() * (topZone - 150)) });
        x += gap * (0.8 + Math.random() * 0.5);
      }
      targetLevel.anchors = anchors;
      var foods = [], fIdx = 0;
      for (var ai = 0; ai < anchors.length - 1; ai++) {
        var ax1 = anchors[ai].x, ax2 = anchors[ai + 1].x;
        var n = 2 + (Math.random() < 0.35 ? 1 : 0);
        for (var kk = 0; kk < n; kk++) {
          foods.push({
            id: 'hz_f' + (fIdx++),
            x: Math.round(ax1 + (ax2 - ax1) * ((kk + 1) / (n + 1)) + (Math.random() - 0.5) * 40),
            y: Math.round(140 + Math.random() * (topZone - 160)),
            kind: themedFoodPickForEditor(targetLevel), points: NORMAL_FOOD_POINTS, collected: false
          });
        }
      }
      targetLevel.foods = foods;
    }

    function addRandomVeniceAnchors(targetLevel) {
      if (!targetLevel || targetLevel.theme !== 'venice') return;
      targetLevel.anchors = targetLevel.anchors || [];
      var count = 4 + Math.floor(Math.random() * 4); // 每局随机增加 4–7 个锚点。
      var minX = 420;
      var maxX = Math.max(minX + 1, targetLevel.width - 260);
      var minY = 150;
      var maxY = Math.max(minY + 1, targetLevel.height - 170);
      var made = 0;
      var attempts = 0;
      while (made < count && attempts < 90) {
        attempts += 1;
        var candidate = {
          id: 'venice_random_anchor_' + (made + 1),
          x: Math.round(minX + Math.random() * (maxX - minX)),
          y: Math.round(minY + Math.random() * (maxY - minY)),
          runtimeRandom: true
        };
        var clear = true;
        for (var i = 0; i < targetLevel.anchors.length; i++) {
          var anchor = targetLevel.anchors[i];
          if (dist(candidate.x, candidate.y, anchor.x, anchor.y) < 145) { clear = false; break; }
        }
        if (!clear) continue;
        targetLevel.anchors.push(candidate);
        made += 1;
      }
    }

    // [v211 · 2026-12-12] 出现机制改造：
    //   ① 概率：GOLDEN_POTATO_SPAWN_RATE=0.25，即约 1/4 局出现，其余局这颗番薯不投放。
    //   ② 位置：x 沿地图全长随机（不再贴锚点）；y 以「中间与中高」为主。
    //      关卡高 960、y 越小越高；中间≈480、中高≈340；yFrac=min(3次随机)*0.43+0.30，范围 0.30~0.73、重心≈0.41H≈392，
    //      用三次随机取最小的分布 → 更集中在中高/中间（约 288~528），减少贴底（与函数内实现一致）。
    //   ③ 避障护栏不变：墙/弹床/终点/起点附近不放，36 次尝试仍找不到就放弃本局（宁可不出，不塞进墙里）。
    function addGoldenSweetPotatoes(targetLevel) {
      if (!targetLevel || targetLevel.isTutorial) return;
      targetLevel.foods = targetLevel.foods || [];
      targetLevel.foods = targetLevel.foods.filter(function(food) {
        return !food || (food.id !== 'golden_sweet_potato_route' && food.id !== 'golden_sweet_potato_sky');
      });
      // ① 概率门：约 75% 的局不出现这颗可吃番薯。
      if (Math.random() >= GOLDEN_POTATO_SPAWN_RATE) return;
      var H = Number(targetLevel.height) || 960;
      var W = Number(targetLevel.width) || 3200;
      var routeX = W * 0.5;
      var routeY = H * 0.42;
      function routeSpotIsClear(x, y) {
        var walls = targetLevel.walls || [], bumpers = targetLevel.bumpers || [];
        for (var wi = 0; wi < walls.length; wi++) {
          var w = walls[wi];
          if (!w || w.removed) continue;
          if (x >= w.x - 44 && x <= w.x + w.w + 44 && y >= w.y - 44 && y <= w.y + w.h + 44) return false;
        }
        for (var bi = 0; bi < bumpers.length; bi++) {
          var b = bumpers[bi];
          if (b && dist(x, y, b.x, b.y) < (Number(b.r) || 40) + 58) return false;
        }
        return x < targetLevel.finish.x - 120 && dist(x, y, targetLevel.start.x, targetLevel.start.y) > 190;
      }
      var placed = false;
      for (var routeAttempt = 0; routeAttempt < 36; routeAttempt++) {
        // ② x 沿全长随机：地图 12% ~ 88% 之间，避开起点/终点安全带。
        var candidateX = W * (0.12 + Math.random() * 0.76);
        // y 偏向中段：三次均匀随机取最小 → 密度高度集中在中高到中间（约 H*0.30~0.45），
        //   尾部收敛、几乎不贴底；整体不贴顶不贴底。
        var yA = Math.random(), yB = Math.random(), yC = Math.random();
        var yFrac = Math.min(yA, yB, yC) * 0.43 + 0.30;  // 0.30~0.73，重心≈0.41（中高/中间，整段落在本带内）
        var candidateY = clamp(H * yFrac, 150, H - 150);
        routeX = candidateX; routeY = candidateY;
        if (routeSpotIsClear(routeX, routeY)) { placed = true; break; }
      }
      if (!placed) return;  // 避障 36 次都没合适位 → 本局不出（不强行塞进障碍里）
      targetLevel.foods.push({
        id: 'golden_sweet_potato_route', kind: 'golden_sweet_potato', points: GOLDEN_SWEET_POTATO_POINTS,
        x: Math.round(routeX), y: Math.round(routeY), skillItem: true, goldenRoute: true,
        collected: false, runtimeRandom: true
      });
    }

    function resetGoldenSkillForRun(resetSession) {
      // [v5.9.21] 正式局不再硬发 1 次：本局临时加成从 0 起，
      // 实际可放次数 = 云端口袋库存 + 临时加成（见 skillCharges）。
      // 例外：教学关、以及云端不可用的纯本地环境，仍保底 1 次，避免无任何手段可用。
      if (resetSession) goldenSkillState.points = (isTutorialStage() || !giftCloudEnabled()) ? 1 : 0;
      // [v5.9.22] 出框奖励计数按「整局」算：新开一局清零，关间推进（startRun(false)）不清，防止刷卡。
      if (resetSession) goldenSkillState.topEdgeGrants = 0;
      // [v225] 局内番薯入账额度（拾取 + 出框合计每局 1 颗）同样按整局清零。
      if (resetSession) goldenSkillState.runPotatoGrants = 0;
      goldenSkillState.stageAdUsed = false;
      goldenSkillState.menuActive = false;
      goldenSkillState.trigger = '';
      goldenSkillState.deathCause = '';
      goldenSkillState.anchorIndex = null;
      goldenSkillState.selected = null;
      goldenSkillState.gestureActive = false;
      goldenSkillState.phase = 'ready';
      goldenSkillState.aimAngle = 0;
      goldenSkillState.pullDistance = 0;
      goldenSkillState.power = 0;
      goldenSkillState.armed = false;
      goldenSkillState.timer = 0;
      goldenSkillState.countdownLocked = false;
      goldenSkillState.adBusy = false;
      goldenSkillState.uiOffsetX = 0;
      goldenSkillState.uiOffsetY = 0;
      goldenSkillState.gestureStartX = 0;
      goldenSkillState.gestureStartY = 0;
      goldenSkillState.targetX = VIEW_W * 0.5;
      goldenSkillState.targetY = VIEW_H * 0.78;
      goldenSkillState.dockDistance = 158;
      goldenSkillState.dockProgress = 0;
      goldenSkillState.aimStartX = 0;
      goldenSkillState.aimStartY = 0;
      goldenSkillState.aimDragX = 0;
    }

    function crowEnabledForCurrentStage() {
      if (!runtimeLevel) return false;
      var roundNo = currentRoundNumber();
      // 第1轮前六关（T1/T2/T3 教学关 + L1/L2/L3 正式关，即森林 / 农村 / 上海 各两套）不出现乌鸦；
      // 第1轮第7关（L4）起及第2轮以后，所有关卡因难度需求出现乌鸦。
      // 注意：runtimeLevel 是 clone 出来的副本，STAGES.indexOf(runtimeLevel) 永远返回 -1，
      // 因此不能用它反查序号；必须依赖模块级 stageIndex 作为当前关序号的权威来源。
      if (roundNo === 1 && typeof stageIndex === 'number' && stageIndex >= 0 && stageIndex < 6) return false;
      return true;
    }
    function crowSpawnDelay(initial) {
      var roundNo = currentRoundNumber();
      // 第1轮：8-12秒；第2轮：7-11秒；第R轮：(9-R)~(13-R)秒（高度随机由 spawnCrow 决定）。
      var lo = Math.max(2, 9 - roundNo);
      var hi = Math.max(4, 13 - roundNo);
      var delay = lo + Math.random() * (hi - lo);
      if (initial) delay *= 0.62;
      return Math.max(1.2, delay);
    }
    function resetCrowState() {
      crows = [];
      featherFx = [];
      crowVanishFx = [];
      crowSpawnTimer = 0;
      crowSpawnCount = 0;   // 新关卡重新计数，保证「第一只」是本关第一只
      crowNextSpawn = crowEnabledForCurrentStage() ? crowSpawnDelay(true) : 9999;
    }
    function spawnCrow() {
      if (!crowEnabledForCurrentStage()) return false;
      var roundNo = currentRoundNumber();
      var minY = 135;
      var maxY = Math.max(minY + 40, runtimeLevel.height - 145);
      var speed = (CROW_BASE_SPEED + Math.random() * 75) * crowFlightSpeedMultiplierFor(roundNo);
      crows.push({
        id: 'crow_' + nowMs() + '_' + Math.floor(Math.random() * 100000),
        x: cameraX + VIEW_W + 80 + Math.random() * 95,
        y: minY + Math.random() * (maxY - minY),
        vx: -speed,
        size: 92 + Math.random() * 12,
        r: 30,
        animTime: Math.random() * 1.2,
        hitTongue: false,
        hitPlayer: false,
        isFirstCrow: crowSpawnCount === 0   // 本关第一只：小青在杭州会让它飞到画面中央就掉头
      });
      crowSpawnCount += 1;
      return true;
    }
    function activeTongueCollisionSegment() {
      if (!player) return null;
      var mouth = getMouthWorld();
      if (player.attachIndex !== null && runtimeLevel.anchors[player.attachIndex]) {
        var anchor = runtimeLevel.anchors[player.attachIndex];
        return { x1: mouth.x, y1: mouth.y, x2: anchor.x, y2: anchor.y };
      }
      if (tongueFx.mode === 'extend') {
        var progress = tongueFx.duration > 0 ? clamp(1 - tongueFx.timer / tongueFx.duration, 0, 1) : 1;
        return {
          x1: mouth.x,
          y1: mouth.y,
          x2: lerp(mouth.x, tongueFx.targetX, progress),
          y2: lerp(mouth.y, tongueFx.targetY, progress)
        };
      }
      return null;
    }
    function retractTongueFromCrow(crow) {
      pointerHeld = false;
      if (player.pressOpenTimer > 0) {
        player.pressOpenTimer = 0;
        player.pendingAttachIndex = null;
        player.pendingAimAngle = null;
        player.mouthOpen = 0;
      }
      if (player.attachIndex !== null || tongueFx.mode === 'extend') detachTongue();
      triggerHaptic('medium');
    }
    function hitPlayerByCrow(crow) {
      pointerHeld = false;
      if (player.attachIndex !== null || tongueFx.mode === 'extend') detachTongue();
      player.pressOpenTimer = 0;
      player.pendingAttachIndex = null;
      player.pendingAimAngle = null;
      player.mouthOpen = 0;
      player.skillInputLock = Math.max(Number(player.skillInputLock) || 0, CROW_TONGUE_DISABLE_SECONDS);
      player.crowBlinkDuration = CROW_BLINK_SECONDS;
      player.crowBlinkTimer = CROW_BLINK_SECONDS;
      player.crowHitCooldown = 0.82;
      var bodyLength = player.r * 2;
      player.x = clamp(player.x - bodyLength, player.r, Math.max(player.r, runtimeLevel.finish.x - player.r - 4));
      player.vx = -Math.max(120, Math.abs(player.vx) * 0.20);
      player.vy = Math.min(player.vy, -90);
      var crowDeducted = deductScore(CROW_COLLISION_PENALTY);
      runStats.stageCrowPenalty = Math.max(0, Math.round(Number(runStats.stageCrowPenalty) || 0)) + crowDeducted;
      markHit(-1, 0, 1.12);
      floatingTexts.push({
        x: player.x, y: player.y - 46, value: -CROW_COLLISION_PENALTY, label: '', age: 0, life: 1.15, negative: true,
        customText: '-' + CROW_COLLISION_PENALTY
      });
      for (var i = 0; i < 10; i++) spawnParticle(player.x, player.y, 0, false, i % 2 ? '#3d4350' : '#9ca7b9');
      triggerHaptic('heavy');
    }
    // 2026-10-09：小青吃乌鸦 —— 身体接触不受伤，直接把乌鸦吃掉，代价扣 50 分；
    // 乌鸦被吃时落下 3 片羽毛（随机方向、错落先后出现，各飘 2 秒再淡出 1 秒），
    // 同时在乌鸦位置闪一组放射线条 1 秒，表示乌鸦消失。
    function spawnCrowEatFeathers(crow) {
      var cx = Number(crow.x) || 0;
      var cy = Number(crow.y) || 0;
      for (var i = 0; i < 3; i++) {
        var ang = Math.random() * Math.PI * 2;           // 随机方向飘开（不固定左右）
        var speed = 16 + Math.random() * 22;
        var delay = i * 0.14;                            // 错落：三片先后出现
        featherFx.push({
          sprite: Math.random() < 0.5 ? 'A' : 'B',
          x: cx + (Math.random() - 0.5) * 18,
          y: cy + (Math.random() - 0.5) * 16,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 30,                // 任意方向 + 统一一点向上的初速
          delay: delay,                                 // 出现前的延迟（期间不画不动）
          swayPhase: Math.random() * Math.PI * 2,        // 左右摇摆相位
          swayFreq: 2.0 + Math.random() * 0.8,
          swayAmp: 20 + Math.random() * 10,              // 摇摆水平速度幅度 px/s
          rot0: (Math.random() - 0.5) * 1.2,             // 初始倾角
          rotFreq: 1.5 + Math.random() * 0.7,
          rotAmp: 0.42 + Math.random() * 0.24,           // 飘动中的倾角摆幅
          size: 24 + Math.random() * 8,                  // 素材缩小为一半（原 54/47 → 24~32）
          age: 0,
          life: FEATHER_LIFE_SECONDS
        });
      }
    }
    // 乌鸦消失特效：在乌鸦位置闪一组放射线条 1 秒（随机相位 + 高频闪烁 + 向外扩张）。
    function spawnCrowVanishFx(crow) {
      var rays = [];
      var rayCount = 8;
      var baseAng = Math.random() * Math.PI * 2;
      for (var i = 0; i < rayCount; i++) {
        rays.push({
          ang: baseAng + (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4,
          len: 16 + Math.random() * 20,                  // 每根线长短不一 → 错落感
          speed: 46 + Math.random() * 34                 // 向外扩张速度 px/s
        });
      }
      crowVanishFx.push({ x: Number(crow.x) || 0, y: Number(crow.y) || 0, rays: rays, age: 0, life: 1.0 });
    }
    function eatCrowByXiaoqing(crow) {
      var deducted = deductScore(CROW_EAT_PENALTY);
      runStats.stageCrowPenalty = Math.max(0, Math.round(Number(runStats.stageCrowPenalty) || 0)) + deducted;
      floatingTexts.push({
        x: player.x, y: player.y - 46, value: -CROW_EAT_PENALTY, label: '', age: 0, life: 1.15, negative: true,
        customText: '-' + CROW_EAT_PENALTY
      });
      spawnCrowEatFeathers(crow);
      spawnCrowVanishFx(crow);
      for (var i = 0; i < 6; i++) spawnParticle(crow.x, crow.y, 0, false, i % 2 ? '#2c313c' : '#4a5162');
      triggerHaptic('medium');
    }
    // 2026-10-05：乌鸦恢复正常行为，下列「受惊掉头」函数已移除：
    //   crowEnteredViewport / scareCrowAway（及 HANGZHOU_CROW_SCARE_RADIUS / SNAKE_MAID_FIRST_CROW_ENTER_INSET）。
    //   现在乌鸦正常飞入画面、正常撞人、可被舌头打。
    function updateCrows(dt) {
      if (!crowEnabledForCurrentStage()) {
        if (crows.length) crows = [];
        return;
      }
      crowSpawnTimer += dt;
      var maxActive = Math.min(4, 1 + Math.floor(Math.max(0, currentRoundNumber() - 2) / 2));
      if (crowSpawnTimer >= crowNextSpawn) {
        if (crows.length < maxActive) spawnCrow();
        crowSpawnTimer = 0;
        crowNextSpawn = crowSpawnDelay(false);
      }

      var tongue = activeTongueCollisionSegment();
      crowOnScreenThisFrame = false;
      for (var i = 0; i < crows.length; i++) {
        var crow = crows[i];
        crow.animTime += dt;
        crow.x += crow.vx * dt;
        // 2026-10-05：乌鸦恢复正常——不再受惊掉头，玩家需正常躲避或用舌头打乌鸦。
        maybeTriggerCrowWarning(crow);
        // 2026-09-29 用户澄清：预警效果持续到乌鸦飞离画面才消失——本帧记录是否有乌鸦在画面内。
        if (crowWarningState.timer > 0) {
          var crowCx = Number(crow.x);
          var crowOnScreen = Number(crow.vx || 0) < 0
            ? (crowCx < cameraX + VIEW_W + 6 && crowCx > cameraX - 40)   // 右侧飞来：在可视区内
            : (crowCx > cameraX - 6 && crowCx < cameraX + VIEW_W + 40);  // 左侧飞来：在可视区内
          if (crowOnScreen) crowOnScreenThisFrame = true;
        }
        // 2026-10-01：变蛇飞行 / 水漫金山上升途中，同样免疫乌鸦。
        if (isPotatoPhaseActive() || isFloodRising() || isSnakeFormActive()) continue;
        if (!crow.scared && !crow.hitTongue && tongue && segmentPointDistance(tongue.x1, tongue.y1, tongue.x2, tongue.y2, crow.x, crow.y) < crow.r + 7) {
          crow.hitTongue = true;
          retractTongueFromCrow(crow);
          tongue = null;
        }
        if (!crow.scared && !crow.hitPlayer && (Number(player.crowHitCooldown) || 0) <= 0 && dist(player.x, player.y, crow.x, crow.y) < player.r + crow.r) {
          crow.hitPlayer = true;
          if (isXiaoqingSkinActive()) {
            // 2026-10-09：小青身体碰乌鸦 = 吃掉（扣 50 分 + 3 片羽毛 + 消失闪光线条），不受伤不受击退。
            crow.eaten = true;
            eatCrowByXiaoqing(crow);
          } else {
            hitPlayerByCrow(crow);
          }
        }
      }
      updateFeatherFx(dt);
      updateCrowVanishFx(dt);
      var crowWrite = 0;
      var crowMinX = cameraX - 190;
      var crowMaxX = cameraX + VIEW_W + 320;
      for (var crowIndex = 0; crowIndex < crows.length; crowIndex++) {
        var activeCrow = crows[crowIndex];
        if (activeCrow.eaten) continue;   // 被小青吃掉的乌鸦直接移除
        if (activeCrow.x > crowMinX && activeCrow.x < crowMaxX) crows[crowWrite++] = activeCrow;
      }
      crows.length = crowWrite;
    }
    // 羽毛物理：随机方向飘开 → 缓慢下落，左右摇摆 + 倾角摆动；错落 = 每片带 delay 先后出现；
    // 寿命 = 2s 飘动 + 1s 淡出（淡出由渲染端按 age 画），delay 期间不计时不动。
    function updateFeatherFx(dt) {
      if (!featherFx.length) return;
      var w = 0;
      for (var i = 0; i < featherFx.length; i++) {
        var f = featherFx[i];
        if (f.delay > 0) { f.delay -= dt; featherFx[w++] = f; continue; }
        f.age += dt;
        if (f.age >= f.life) continue;
        f.vy = Math.min(f.vy + 110 * dt, 58);   // 重力小、终端速度低 → 羽飘感
        var swayVx = Math.sin(f.age * f.swayFreq + f.swayPhase) * f.swayAmp;
        f.x += (f.vx * 0.5 + swayVx) * dt;
        f.y += f.vy * dt;
        f.rot = f.rot0 + Math.sin(f.age * f.rotFreq + f.swayPhase) * f.rotAmp;
        featherFx[w++] = f;
      }
      featherFx.length = w;
    }
    // 乌鸦消失闪光线条：线条从乌鸦位置向外扩张 + 高频闪烁，1 秒后移除（渲染端按 age 画）。
    function updateCrowVanishFx(dt) {
      if (!crowVanishFx.length) return;
      var w = 0;
      for (var i = 0; i < crowVanishFx.length; i++) {
        var v = crowVanishFx[i];
        v.age += dt;
        if (v.age >= v.life) continue;
        v.r = 6 + (v.age / v.life) * 44;   // 扩张半径 6 → 50
        crowVanishFx[w++] = v;
      }
      crowVanishFx.length = w;
    }

    function startRun(resetSession) {
      if (resetSession === undefined) resetSession = true;
      clearReviveCheckpoint();
      clearPauseResumeCheckpoint();  // [v151] 真开新局才丢弃续玩档；续玩路径不经过 startRun
      ensureAudio();
      if (resetSession) runStats = createRunStats();
      resetSoulState(); resetGameOverState();
      runtimeLevel = clone(level);
      addRandomVeniceAnchors(runtimeLevel);
      applyStageFoodTheme(runtimeLevel);
      // 2026-10-09：杭州关改用编辑器固定地图（level_pack.json 的 L4：21 锚点/30 墙/9 弹床，
      // 由用户在关卡编辑器手工设计导出）——不再每局随机重排，randomizeHangzhouLayout 已停用。
      // 2026-10-10 修正：ensureSnakeMaidEggFood 必须放在 applyRoundStageRules 之后 ——
      //   round>1 时该函数会用 getStoredRoundLayout 的存档布局整体替换关卡（含 foods），
      //   先投的雄黄酒会被旧布局冲掉（实机复现：eggEnabled=true 但 foodKinds 无酒）。
      runtimeLevel = applyRoundStageRules(runtimeLevel) || runtimeLevel;
      // [v322] 每次进关打一行「本轮地图」摘要：轮次 / 长度 / 分段编排。
      //   上次的误判就是因为预览开关（DEV_ROUND_PREVIEW=2）把真实第3轮盖成了第2轮布局
      //   （×1.5、绿线后是正向半段、没有镜像段），玩家以为「镜像写错了」。
      //   现在只要预览与真实轮次不一致，日志里直接标【预览覆盖】，一眼能看出来。
      if (isDevtools) {
        try {
          var previewRoundNo = devRoundPreviewNumber();
          var layoutRoundNo = effectiveLayoutRoundNumber();
          var layoutPattern = roundMirrorPatternLabelFor(layoutRoundNo);
          console.log('[地图] 第' + layoutRoundNo + '轮 · 长度 ×' + roundLengthMultiplierFor(layoutRoundNo).toFixed(1) +
            ' · 编排 ' + (layoutPattern || '正（无镜像段）') +
            (previewRoundNo > 0 ? '  ←【预览覆盖】真实轮次是第' + currentRoundNumber() + '轮，把 DEV_ROUND_PREVIEW 改回 0 即恢复' : ''));
        } catch (eMapLog) {}
      }
      ensureForestRuralFruits(runtimeLevel);  // [v205] 森林/农村关确保有苹果+西瓜（放在轮次替换之后，防被冲掉）
      ensureSnakeMaidEggFood(runtimeLevel);   // 蛇娘皮肤 → 全关卡随机位雄黄酒（2026-10-10）
      addGoldenSweetPotatoes(runtimeLevel);
      ensureFoodAssetsForLevel(runtimeLevel);
      rebuildRuntimeSpatialIndex();
      runtimeLevel.foods.forEach(function(f) { f.collected = false; });
      resetGoldenSkillForRun(resetSession);
      clearPortalState();
      resetTransientStageState();
      leaderboardOpen = false; leaderboardAutoReturnToMenu = false; leaderboardScrollY = 0; deathTimer = 0; deathLeaderboardShown = false;
      setScene('playing');
      activateStageIntro();  // [2026-12-07] 关卡开场城市名字幕
      // [2026-10-31] 需求1：真正进过教学关（打过一局）就记档，后续不再弹教学引导大图。
      if (isTutorialStage()) markTutorialPlayed();
      maybeSpawnPortal(true);
      // 每日任务「完成 1 局」不再在开局记功（2026-10-09 用户反馈：没玩就白送 +1）——
      // 改为一局真正打完才记：最终阵亡见 soul_departure 分支、通关见 finish 分支的 creditDailyTask('play_run')。
    }
    function respawnAfterDeath() {
      ensureAudio();
      player = makePlayer(); cameraX = 0; cameraY = 0; cameraFollowInitialized = false; particles = []; floatingTexts = []; screenShake = 0; pointerHeld = false; deathTimer = 0; deathLeaderboardShown = false;
      tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
      runStats.combo = 0; runStats.multiplier = 1; runStats.comboTimer = 0;
      resetCrowState();
      setScene('playing');
    }
    function awardScore(points, label, x, y, alreadyRoundAdjusted) {
      points = Math.max(0, Math.round(Number(points) || 0));
      if (!alreadyRoundAdjusted) points = applyRoundScoreBonus(points);
      if (!points) return 0;
      runStats.score += points;
      progress.totalScore = Math.max(0, Math.round(Number(progress.totalScore) || 0)) + points;
      refreshScoreUnlocks(false);
      if (x !== undefined && y !== undefined) floatingTexts.push({ x: x, y: y, value: points, label: label || '', age: 0, life: 2.5 });
      return points;
    }
    function deductScore(points) {
      points = Math.max(0, Math.round(Number(points) || 0));
      if (!points) return 0;
      var before = Math.max(0, Math.round(Number(progress.totalScore) || 0));
      var deducted = Math.min(points, before);
      if (!deducted) return 0;
      progress.totalScore = before - deducted;
      runStats.score = Math.max(0, Math.round(Number(runStats.score) || 0) - deducted);
      // 扣分不会重新锁住已经开放的关卡，但会影响本轮后续尚未达到的解锁门槛。
      refreshScoreUnlocks(false);
      return deducted;
    }
    function submitRunToLeaderboard(reason) {
      console.log('[排行榜] submitRunToLeaderboard 被调用，playerProfile.city=' + (playerProfile.city || '(空)') + ' scoreValid=' + runStats.scoreValid + ' score=' + runStats.score);
      if (runStats.submitted) return runStats.rank || 0;
      runStats.submitted = true;
      // [v198] 本局有分数要提交 = 云端榜单即将变化，作废旧缓存，下次开榜必须重查。
      cloudLbFetchedAt = 0;
      if (!runStats.scoreValid) {
        // 玩家放弃广告复活：本局分数不计入累计分、最佳分和排行榜
        progress.totalScore = Math.max(0, (Number(progress.totalScore) || 0) - Math.max(0, Math.round(Number(runStats.score) || 0)));
        saveProgress();
        return 0;
      }
      progress.bestScore = Math.max(Number(progress.bestScore) || 0, runStats.score);
      progress.runs = Math.max(0, Math.round(Number(progress.runs) || 0)) + 1;
      saveProgress();
      if (openDataLeaderboard && openDataLeaderboard.submitHighestScore) {
        try { openDataLeaderboard.submitHighestScore(progress.bestScore); } catch (ignoreOpenData) {}
      }

      var now = nowMs();
      var candidateScore = Math.max(0, Math.round(Number(progress.totalScore) || 0));
      var entry = null;
      for (var i = 0; i < leaderboard.length; i++) {
        if (leaderboard[i] && leaderboard[i].playerId === playerProfile.playerId) {
          entry = leaderboard[i]; break;
        }
      }

      var qualifiesLocally = true;
      sortLeaderboard(leaderboard);
      if (!entry && leaderboard.length >= LEADERBOARD_LIMIT) {
        var cutoff = leaderboard[LEADERBOARD_LIMIT - 1];
        var cutoffScore = cutoff ? Math.max(0, Math.round(Number(cutoff.score) || 0)) : 0;
        qualifiesLocally = candidateScore > cutoffScore;
      }

      if (entry || qualifiesLocally || leaderboard.length < LEADERBOARD_LIMIT) {
        if (!entry) {
          entry = { id: 'local_' + playerProfile.playerId, playerId: playerProfile.playerId, createdAt: now };
          leaderboard.push(entry);
        }
        entry.nickName = playerProfile.nickName;
        entry.avatarUrl = playerProfile.avatarUrl;
        entry.city = playerProfile.city || '';
        entry.score = candidateScore;
        entry.bestScore = Math.max(0, Math.round(Number(progress.bestScore) || 0));
        entry.food = Math.max(0, Math.round(Number(progress.totalFood) || 0));
        entry.stages = Math.max(Number(entry.stages) || 0, runStats.stages);
        entry.deaths = runStats.deaths;
        entry.updatedAt = now;
        entry.isCurrent = true;
        sortLeaderboard(leaderboard);
        leaderboard = leaderboard.slice(0, LEADERBOARD_LIMIT);
        leaderboardDataVersion++;
      }

      var rank = 0;
      for (var r = 0; r < leaderboard.length; r++) {
        if (leaderboard[r] && leaderboard[r].playerId === playerProfile.playerId) { rank = r + 1; break; }
      }
      runStats.rank = rank;
      lastSubmittedRank = rank;
      saveLeaderboard();

      submitLeaderboardToCloud(entry || { id: '', playerId: playerProfile.playerId }, reason);
      return rank;
    }

    function isGameplayScene(value) {
      return value === 'playing' || value === 'paused' || value === 'death' || value === 'game_over' || value === 'finish_slowmo' || value === 'score_tally' || value === 'next_level';
    }
    function editorVisibleWorldWidth() { return EDITOR_VIEWPORT.w / Math.max(0.001, editorState.zoom); }
    function editorVisibleWorldHeight() { return EDITOR_VIEWPORT.h / Math.max(0.001, editorState.zoom); }
    function editorMapOffset() {
      return {
        x: Math.max(0, (EDITOR_VIEWPORT.w - runtimeLevel.width * editorState.zoom) * 0.5),
        y: Math.max(0, (EDITOR_VIEWPORT.h - runtimeLevel.height * editorState.zoom) * 0.5)
      };
    }
    function clampEditorCamera() {
      cameraX = clamp(cameraX, 0, Math.max(0, runtimeLevel.width - editorVisibleWorldWidth()));
      editorState.cameraY = clamp(editorState.cameraY, 0, Math.max(0, runtimeLevel.height - editorVisibleWorldHeight()));
    }
    function updateEditorZoomBounds() {
      var fit = Math.min(EDITOR_VIEWPORT.w / Math.max(1, runtimeLevel.width), EDITOR_VIEWPORT.h / Math.max(1, runtimeLevel.height));
      editorState.minZoom = clamp(fit, 0.025, 1);
      editorState.maxZoom = Math.max(EDITOR_MAX_ZOOM, editorState.minZoom);
      editorState.zoom = clamp(editorState.zoom, editorState.minZoom, editorState.maxZoom);
      clampEditorCamera();
    }
    function editorScreenToWorld(px, py) {
      var off = editorMapOffset();
      return {
        x: cameraX + (px - EDITOR_VIEWPORT.x - off.x) / editorState.zoom,
        y: editorState.cameraY + (py - EDITOR_VIEWPORT.y - off.y) / editorState.zoom
      };
    }
    function pointInEditorViewport(px, py) {
      return px >= EDITOR_VIEWPORT.x && px <= EDITOR_VIEWPORT.x + EDITOR_VIEWPORT.w && py >= EDITOR_VIEWPORT.y && py <= EDITOR_VIEWPORT.y + EDITOR_VIEWPORT.h;
    }
    function setEditorZoom(nextZoom, px, py) {
      if (scene !== 'editor') return;
      if (px === undefined) px = EDITOR_VIEWPORT.x + EDITOR_VIEWPORT.w * 0.5;
      if (py === undefined) py = EDITOR_VIEWPORT.y + EDITOR_VIEWPORT.h * 0.5;
      var before = editorScreenToWorld(px, py);
      editorState.zoom = clamp(nextZoom, editorState.minZoom, editorState.maxZoom);
      var off = editorMapOffset();
      cameraX = before.x - (px - EDITOR_VIEWPORT.x - off.x) / editorState.zoom;
      editorState.cameraY = before.y - (py - EDITOR_VIEWPORT.y - off.y) / editorState.zoom;
      clampEditorCamera();
    }
    function zoomEditorBy(factor, px, py) { setEditorZoom(editorState.zoom * factor, px, py); }
    function fitEditorMap() {
      editorState.zoom = editorState.minZoom;
      cameraX = 0; editorState.cameraY = 0;
      clampEditorCamera();
    }
    function editorAdjustTotalScore(delta, reset) {
      if (scene !== 'editor') return;
      if (reset) {
        progress.totalScore = 0;
        resetRoundUnlockProgress(progress, currentRoundNumber(), 0);
        progress.gateTutorialSeen = false;
        progress.unlockSystemVersion = UNLOCK_SYSTEM_VERSION;
      } else {
        progress.totalScore = Math.max(0, Math.round(Number(progress.totalScore) || 0) + Math.round(Number(delta) || 0));
        refreshScoreUnlocks(true);
      }
      if (clampStageIndex(progress.currentStage) > progress.unlockedStage) progress.currentStage = MAIN_STAGE_START;
      saveProgress();
      showToastMessage(reset ? '永久累计分数已归零' : ('永久累计 ' + progress.totalScore + ' 分'));
      triggerHaptic('light');
      playUiClickSound();
    }
    function editorResetRound() {
      if (scene !== 'editor') return;
      progress.round = 1;
      progress.pendingRoundTarget = 0;
      progress.roundUnlockBaseScore = 0;
      progress.roundUnlockRound = 1;
      progress.unlockSystemVersion = UNLOCK_SYSTEM_VERSION;
      refreshScoreUnlocks(true);
      saveProgress();
      showToastMessage('轮次已回到第1轮 · 计分无加成');
      triggerHaptic('medium');
      playUiClickSound();
    }
    function normalizeEditorJumpStage(value) {
      var n = Number(value);
      if (!isFinite(n)) n = Math.max(MAIN_STAGE_START, clampStageIndex(stageIndex));
      return Math.max(MAIN_STAGE_START, Math.min(STAGES.length - 1, Math.round(n)));
    }
    function adjustEditorJumpStage(delta) {
      var count = Math.max(1, STAGES.length - MAIN_STAGE_START);
      var current = normalizeEditorJumpStage(editorState.jumpStage);
      var formalOffset = current - MAIN_STAGE_START;
      var direction = Number(delta) < 0 ? -1 : 1;
      var nextOffset = (formalOffset + direction + count) % count;
      var next = normalizeEditorJumpStage(MAIN_STAGE_START + nextOffset);
      editorState.jumpStage = next;
      triggerHaptic('light');
      playUiClickSound();
      showToastMessage('目标：第' + (nextOffset + 1) + '关', 0.9);
      return next;
    }
    function jumpEditorToSelectedStage() {
      if (scene !== 'editor') return false;
      var target = normalizeEditorJumpStage(editorState.jumpStage);
      saveLevel(runtimeLevel);
      editorState.dirty = false;
      if (editorState.fileDialog) editorState.fileDialog.open = false;
      editorState.returnScene = 'menu';
      editorState.playerSnapshot = null;
      editorState.collectedById = {};
      editorState.cameraSnapshot = 0;
      loadStage(target);
      startRun(true);
      showToastMessage('已跳到第' + (target - MAIN_STAGE_START + 1) + '关');
      return true;
    }

    function enterEditor() {
      if (scene === 'loading' || scene === 'editor') return;
      editorButtonVisible = false;
      resetEditorSecretTap();
      var fromScene = scene;
      pointerHeld = false;
      if (player && (player.attachIndex !== null || tongueFx.mode !== 'none')) detachTongue();
      stopSpinLoop();
      // 首页（未进过游戏）直接进编辑器：先把当前关卡地图载入，保证编辑器里有可编辑的地图，
      // 而不是空数据（用户 2026-12-07 反馈「还没进游戏就无法编辑地图」）。
      if (!level || !level.foods || !runtimeLevel) {
        level = normalizeLevel(loadLevel(stageIndex));
        runtimeLevel = clone(level);
        rebuildRuntimeSpatialIndex();
      }
      editorState.returnScene = fromScene;
      editorState.selected = null; editorState.drag = null; editorState.dirty = false;
      if (editorState.fileDialog) editorState.fileDialog.open = false;
      editorState.cameraSnapshot = cameraX;
      editorState.playerSnapshot = player ? clone(player) : null;
      editorState.collectedById = {};
      editorState.cameraY = 0;
      editorState.jumpStage = normalizeEditorJumpStage(stageIndex);
      runtimeLevel = clone(level);
      rebuildRuntimeSpatialIndex();
      runtimeLevel.foods.forEach(function(f) { f.collected = false; });
      tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
      player = makePlayer();
      editorState.zoom = 0.72;
      updateEditorZoomBounds();
      cameraX = isGameplayScene(fromScene) ? editorState.cameraSnapshot : 0;
      editorState.cameraY = 0;
      clampEditorCamera();
      particles = []; floatingTexts = []; screenShake = 0;
      setScene('editor');
    }
    function openPortalPreview() {
      var info = stageDisplayInfo(stageIndex);
      portalPreviewState.timer = 0;
      portalPreviewState.targetStage = stageIndex;
      portalPreviewState.formalNumber = Math.max(1, Number(info.formalNumber) || 1);
      portalPreviewState.title = String(info.title || '穿越效果测试');
      portalPreviewState.titleEn = String(info.titleEn || 'PORTAL EFFECT PREVIEW');
      portalPreviewState.travelDuration = Math.max(2, Number(portalEffectConfig.previewDuration) || 6);
      portalPreviewState.whiteDuration = Math.max(0.2, Number(portalEffectConfig.previewWhiteDuration) || 1);
      portalPreviewState.paused = false;
      portalPreviewState.speed = 1;
      portalPreviewState.renderMode = portalEffectConfig.mode || 'auto';
      portalPreviewState.lastMode = 'none';
      portalPreviewState.lastError = '';
      portalPreviewState.returnScene = scene === 'editor' ? 'editor' : 'menu';
      setScene('portal_preview');
    }
    function closePortalPreview() {
      setScene(portalPreviewState.returnScene || 'editor');
    }
    function cyclePortalPreviewSpeed() {
      var values = [0.25, 0.5, 1, 1.5, 2];
      var current = Number(portalPreviewState.speed) || 1;
      var index = values.indexOf(current);
      portalPreviewState.speed = values[(index + 1 + values.length) % values.length];
    }
    function cyclePortalPreviewMode() {
      var values = ['auto', 'webgl', 'canvas'];
      var index = values.indexOf(String(portalPreviewState.renderMode || 'auto'));
      portalPreviewState.renderMode = values[(index + 1 + values.length) % values.length];
      portalPreviewState.timer = 0;
      if (portalEffect && portalEffect.reset) portalEffect.reset();
    }

    function saveAndExitEditor() {
      if (scene !== 'editor') return;
      if (editorState.fileDialog) editorState.fileDialog.open = false;
      var returnScene = editorState.returnScene || 'menu';
      var savedPlayer = editorState.playerSnapshot;
      var collectedById = editorState.collectedById || {};
      saveLevel(runtimeLevel);
      var editorSaveResult = exportLevelData(level);
      if (editorSaveResult.writeOk) showToastMessage('地图已保存并通过验证');
      else { editorState.dirty = true; showToastMessage('地图仅保存在当前运行，文件写入失败'); }
      runtimeLevel = clone(level);
      addRandomVeniceAnchors(runtimeLevel);
      applyStageFoodTheme(runtimeLevel);
      ensureForestRuralFruits(runtimeLevel);  // [v205] 编辑器返回也确保森林/农村关有苹果+西瓜
      addGoldenSweetPotatoes(runtimeLevel);
      rebuildRuntimeSpatialIndex();
      runtimeLevel.foods.forEach(function(f) { f.collected = !!collectedById[f.id]; });
      if (isGameplayScene(returnScene) && savedPlayer) {
        player = savedPlayer;
        if (player.attachIndex !== null && !runtimeLevel.anchors[player.attachIndex]) player.attachIndex = null;
        cameraX = clamp(editorState.cameraSnapshot, 0, Math.max(0, runtimeLevel.width - VIEW_W));
        cameraFollowInitialized = false;
        setScene(returnScene);
        clearPortalState();
        if (returnScene === 'playing') maybeSpawnPortal(true);
      } else {
        player = null;
        cameraX = 0;
        cameraFollowInitialized = false;
        setScene(returnScene === 'menu' ? 'menu' : 'menu');
      }
      editorState.selected = null; editorState.drag = null; editorState.dirty = !editorSaveResult.writeOk;
      suppressNextRelease = true;
    }
    function getEditorObject(selection) {
      if (!selection || !runtimeLevel) return null;
      if (selection.kind === 'start') return runtimeLevel.start;
      if (selection.kind === 'finish') return runtimeLevel.finish;
      var list = selection.kind === 'anchor' ? runtimeLevel.anchors
        : selection.kind === 'food' ? runtimeLevel.foods
        : selection.kind === 'bumper' ? runtimeLevel.bumpers
        : selection.kind === 'wall' ? runtimeLevel.walls : null;
      return list && list[selection.index] ? list[selection.index] : null;
    }
    function nextEditorId(prefix, list) {
      var max = 0;
      (list || []).forEach(function(item) {
        var m = String(item.id || '').match(new RegExp('^' + prefix + '(\\d+)$'));
        if (m) max = Math.max(max, Number(m[1]) || 0);
      });
      return prefix + (max + 1);
    }
    function editorInsertPoint() {
      return {
        x: clamp(cameraX + editorVisibleWorldWidth() * 0.5, 70, runtimeLevel.width - 70),
        y: clamp(editorState.cameraY + editorVisibleWorldHeight() * 0.5, 130, runtimeLevel.height - 70)
      };
    }
    function addEditorItem(kind) {
      if (scene !== 'editor') return;
      var addNow = nowMs();
      if (editorAddGuard.kind === kind && addNow - editorAddGuard.at < EDITOR_ADD_DEDUP_MS) return;
      editorAddGuard.kind = kind;
      editorAddGuard.at = addNow;
      var p = editorInsertPoint(), item, selection;
      if (kind === 'anchor') {
        item = { id: nextEditorId('a', runtimeLevel.anchors), x: Math.round(p.x), y: Math.round(p.y) };
        runtimeLevel.anchors.push(item); selection = { kind: 'anchor', index: runtimeLevel.anchors.length - 1 };
      } else if (kind === 'food') {
        item = { id: nextEditorId('f', runtimeLevel.foods), x: Math.round(p.x), y: Math.round(p.y), kind: themedFoodPickForEditor(runtimeLevel), points: NORMAL_FOOD_POINTS };
        runtimeLevel.foods.push(item); selection = { kind: 'food', index: runtimeLevel.foods.length - 1 };
      } else if (kind === 'bumper' || kind === 'hazard') {
        item = { id: nextEditorId('b', runtimeLevel.bumpers), x: Math.round(p.x), y: Math.round(p.y), r: kind === 'hazard' ? 32 : 40, power: kind === 'hazard' ? 1 : 1.44, hazard: kind === 'hazard' };
        runtimeLevel.bumpers.push(item); selection = { kind: 'bumper', index: runtimeLevel.bumpers.length - 1 };
      } else if (kind === 'wallH' || kind === 'wallV' || kind === 'stumpH' || kind === 'stumpV' || kind === 'wall' || kind === 'springH' || kind === 'springV' || kind === 'powerSpringH' || kind === 'oneShotSpringV' || kind === 'oneShotSpringH') {
        var vertical = kind === 'springV' || kind === 'oneShotSpringV' || kind === 'wallV' || kind === 'stumpV';
        var isPower = kind === 'powerSpringH';
        var isOneShot = kind === 'oneShotSpringV' || kind === 'oneShotSpringH';
        var isSpring = kind === 'springH' || kind === 'springV' || kind === 'powerSpringH' || kind === 'oneShotSpringV' || kind === 'oneShotSpringH';
        var isStump = kind === 'stumpH' || kind === 'stumpV';
        var w, h;
        if (vertical) { w = isSpring ? 30 : 34; h = isSpring ? (isOneShot ? 210 : 190) : 150; }
        else if (kind === 'oneShotSpringH') { w = 150; h = 34; } // 与横树桩同尺寸
        else { w = isSpring ? (isPower ? 220 : 190) : 150; h = isSpring ? 28 : 34; }
        item = {
          id: nextEditorId('w', runtimeLevel.walls),
          x: Math.round(clamp(p.x - w * 0.5, 0, runtimeLevel.width - w)),
          y: Math.round(clamp(p.y - h * 0.5, 86, runtimeLevel.height - h)),
          w: w, h: h,
          bounce: isSpring ? (isOneShot ? 1.72 : (isPower ? 1.52 : 1.24)) : (isStump ? (vertical ? STUMP_BOUNCE : HORIZONTAL_STUMP_BOUNCE) : WALL_BOUNCE),
          spring: isSpring,
          axis: vertical ? 'vertical' : 'horizontal',
          powerSpring: isPower,
          powerMultiplier: isPower ? POWER_SPRING_MULTIPLIER : 1,
          oneShot: isOneShot,
          springType: isPower ? 'power' : (isOneShot ? 'oneShot' : ''),
          material: isStump ? 'stump' : 'wall'
        };
        runtimeLevel.walls.push(item); selection = { kind: 'wall', index: runtimeLevel.walls.length - 1 };
      }
      if (selection) { editorState.selected = selection; editorState.dirty = true; }
    }
    function canDeleteEditorSelection(selection) {
      if (!selection || selection.kind === 'start' || selection.kind === 'finish') return false;
      var obj = getEditorObject(selection);
      return !!obj;
    }
    function deleteEditorSelection() {
      var selection = editorState.selected;
      if (!canDeleteEditorSelection(selection)) return false;
      var list = selection.kind === 'anchor' ? runtimeLevel.anchors
        : selection.kind === 'food' ? runtimeLevel.foods
        : selection.kind === 'bumper' ? runtimeLevel.bumpers
        : selection.kind === 'wall' ? runtimeLevel.walls : null;
      if (!list || !list[selection.index]) return false;
      list.splice(selection.index, 1);
      editorState.selected = null; editorState.drag = null; editorState.dirty = true;
      return true;
    }
    function editorObjectCenter(selection, obj) {
      if (selection.kind === 'wall') return { x: obj.x + obj.w * 0.5, y: obj.y + obj.h * 0.5 };
      if (selection.kind === 'finish') return { x: obj.x, y: VIEW_H * 0.5 };
      return { x: obj.x, y: obj.y };
    }
    function editorHitTest(worldX, worldY) {
      var candidates = [];
      var pad = clamp(12 / Math.max(0.05, editorState.zoom), 12, 92);
      function add(kind, index, score) { candidates.push({ kind: kind, index: index, score: score }); }
      var dStart = dist(worldX, worldY, runtimeLevel.start.x, runtimeLevel.start.y);
      if (dStart <= 30 + pad) add('start', 0, dStart - 30);
      var dFinish = Math.abs(worldX - runtimeLevel.finish.x);
      if (dFinish <= pad + 12) add('finish', 0, dFinish + 12);
      runtimeLevel.anchors.forEach(function(o, i) { var d = dist(worldX, worldY, o.x, o.y); if (d <= 18 + pad) add('anchor', i, d); });
      runtimeLevel.foods.forEach(function(o, i) { var d = dist(worldX, worldY, o.x, o.y); if (d <= 32 + pad) add('food', i, d + 2); });
      runtimeLevel.bumpers.forEach(function(o, i) { var d = dist(worldX, worldY, o.x, o.y); if (d <= o.r + pad) add('bumper', i, Math.max(0, d - o.r)); });
      runtimeLevel.walls.forEach(function(o, i) {
        if (worldX >= o.x - pad && worldX <= o.x + o.w + pad && worldY >= o.y - pad && worldY <= o.y + o.h + pad) {
          var cx = o.x + o.w * 0.5, cy = o.y + o.h * 0.5;
          add('wall', i, Math.hypot(worldX - cx, worldY - cy) * 0.05 + 5);
        }
      });
      if (!candidates.length) return null;
      candidates.sort(function(a, b) { return a.score - b.score; });
      return { kind: candidates[0].kind, index: candidates[0].index };
    }
    function beginEditorDrag(px, py) {
      if (!pointInEditorViewport(px, py)) return;
      var world = editorScreenToWorld(px, py);
      var selection = editorHitTest(world.x, world.y);
      if (!selection) {
        editorState.selected = null;
        editorState.drag = { mode: 'pan', startPx: px, startPy: py, startCameraX: cameraX, startCameraY: editorState.cameraY };
        return;
      }
      var obj = getEditorObject(selection), center = editorObjectCenter(selection, obj);
      editorState.selected = selection;
      editorState.drag = { mode: 'item', selection: selection, offsetX: world.x - center.x, offsetY: world.y - center.y };
    }
    function updateEditorDrag(px, py) {
      var drag = editorState.drag;
      if (!drag || scene !== 'editor') return;
      if (drag.mode === 'pan') {
        cameraX = drag.startCameraX - (px - drag.startPx) / editorState.zoom;
        editorState.cameraY = drag.startCameraY - (py - drag.startPy) / editorState.zoom;
        clampEditorCamera();
        return;
      }
      var selection = drag.selection, obj = getEditorObject(selection);
      if (!obj) return;
      var world = editorScreenToWorld(px, py);
      var worldX = world.x - drag.offsetX;
      var worldY = world.y - drag.offsetY;
      if (selection.kind === 'wall' || selection.kind === 'wind') {
        obj.x = Math.round(clamp(worldX - obj.w * 0.5, 0, Math.max(0, runtimeLevel.width - obj.w)));
        obj.y = Math.round(clamp(worldY - obj.h * 0.5, 86, Math.max(86, runtimeLevel.height - obj.h)));
      } else if (selection.kind === 'finish') {
        obj.x = Math.round(clamp(worldX, 400, runtimeLevel.width - 90));
      } else {
        var radius = selection.kind === 'bumper' ? obj.r : 26;
        obj.x = Math.round(clamp(worldX, radius, runtimeLevel.width - radius));
        obj.y = Math.round(clamp(worldY, 86 + radius, runtimeLevel.height - radius));
        if (selection.kind === 'start' && player) { player.x = obj.x; player.y = obj.y; }
      }
      editorState.dirty = true;
      rebuildRuntimeSpatialIndex();
    }
    function endEditorDrag() { editorState.drag = null; }

    function restartTutorialImmediately() {
      ensureAudio();
      runtimeLevel = clone(level);
      rebuildRuntimeSpatialIndex();
      runtimeLevel.foods.forEach(function(f) { f.collected = false; });
      resetGoldenSkillForRun(false);
      resetTransientStageState();
      setScene('playing');
    }

    function goldenSkillMenuOrigin(trigger) {
      var playerScreenX = player ? player.x - cameraX : VIEW_W * 0.5;
      var playerScreenY = player ? player.y - cameraY : VIEW_H * 0.78;
      var targetX = clamp(playerScreenX, 66, VIEW_W - 66);
      var targetY = clamp(playerScreenY, 300, VIEW_H - 74);
      var dockDistance = clamp(targetY - 156, 116, GOLDEN_SKILL_MAX_PULL);
      return {
        x: targetX,
        y: targetY - dockDistance,
        targetX: targetX,
        targetY: targetY,
        dockDistance: dockDistance
      };
    }

    function showGoldenSkillMenu(trigger, cause, anchorIndex, forceTutorial) {
      if (!player || (isTutorialStage() && !forceTutorial)) return false;
      if (trigger === 'death') centerCameraOnPlayer(1.0, true);
      var origin = goldenSkillMenuOrigin(trigger);
      goldenSkillState.menuActive = true;
      goldenSkillState.trigger = trigger || 'death';
      goldenSkillState.deathCause = cause || '';
      goldenSkillState.anchorIndex = typeof anchorIndex === 'number' ? anchorIndex : null;
      goldenSkillState.originX = origin.x;
      goldenSkillState.originY = origin.y;
      goldenSkillState.targetX = origin.targetX;
      goldenSkillState.targetY = origin.targetY;
      goldenSkillState.dockDistance = origin.dockDistance;
      goldenSkillState.selected = null;
      goldenSkillState.gestureActive = false;
      goldenSkillState.phase = 'ready';
      goldenSkillState.aimAngle = 0;
      goldenSkillState.pullDistance = 0;
      goldenSkillState.power = 0;
      goldenSkillState.armed = false;
      goldenSkillState.timer = forceTutorial ? 999 : GOLDEN_SKILL_CHOICE_SECONDS;
      goldenSkillState.countdownLocked = !!forceTutorial;
      goldenSkillState.adBusy = false;
      goldenSkillState.uiOffsetX = 0;
      goldenSkillState.uiOffsetY = 0;
      goldenSkillState.gestureStartX = 0;
      goldenSkillState.gestureStartY = 0;
      goldenSkillState.dockProgress = 0;
      goldenSkillState.aimStartX = 0;
      goldenSkillState.aimStartY = 0;
      goldenSkillState.aimDragX = 0;
      setScene('golden_skill');
      return true;
    }

    function finishGoldenSkillMenu() {
      goldenSkillState.menuActive = false;
      goldenSkillState.selected = null;
      goldenSkillState.gestureActive = false;
      goldenSkillState.phase = 'ready';
      goldenSkillState.aimAngle = 0;
      goldenSkillState.pullDistance = 0;
      goldenSkillState.power = 0;
      goldenSkillState.armed = false;
      goldenSkillState.timer = 0;
      goldenSkillState.countdownLocked = false;
      goldenSkillState.adBusy = false;
      goldenSkillState.uiOffsetX = 0;
      goldenSkillState.uiOffsetY = 0;
      goldenSkillState.gestureStartX = 0;
      goldenSkillState.gestureStartY = 0;
      goldenSkillState.dockProgress = 0;
      goldenSkillState.aimStartX = 0;
      goldenSkillState.aimStartY = 0;
      goldenSkillState.aimDragX = 0;
    }

    function applyGoldenSkill(angle, power) {
      // [v5.9.21] 可放次数 = 云端库存 + 本局临时加成；不再只看本地 points。
      if (!player || skillCharges() <= 0) return false;
      releaseShareResumeGuard();
      angle = clamp(Number(angle) || 0, -GOLDEN_SKILL_MAX_ANGLE, GOLDEN_SKILL_MAX_ANGLE);
      power = clamp(Number(power) || 0, 0, 1);
      var direction = angle < -0.01 ? -1 : (angle > 0.01 ? 1 : (player.faceDir < 0 ? -1 : 1));
      var launchSpeed = GOLDEN_SKILL_MIN_SPEED + (GOLDEN_SKILL_MAX_SPEED - GOLDEN_SKILL_MIN_SPEED) * power;
      var launchX = Math.sin(angle);
      var launchY = -Math.cos(angle);

      // [v5.9.21] 扣次数优先级：先扣本局临时加成（捡金番薯/出框奖励得来的），
      // 扣完再花口袋番薯（云端 spend 带 spendId 原子幂等，回包覆盖本地镜像）。
      if (Math.max(0, Math.round(Number(goldenSkillState.points) || 0)) > 0) {
        goldenSkillState.points = Math.max(0, goldenSkillState.points - 1);
      } else if (isTutorialStage() || !giftCloudEnabled()) {
        return false;
      } else if (!spendGoldenPotato(1)) {
        return false;
      }
      // [V5.9.51] 游戏内「番薯救援」= 本处弹射。此前只有死亡弹窗的番薯复活会累加
      //   runStats.revivePotatoUsed，导致玩家濒死弹射救援后左上角三格 HUD 不变黑。
      //   现与死亡弹窗番薯复活同口径：每成功用一次番薯救援就扣一格。教学关不占正式额度。
      if (!isTutorialStage()) {
        runStats.revivePotatoUsed = Math.max(0, Number(runStats && runStats.revivePotatoUsed) || 0) + 1;
      }
      pointerHeld = false;
      detachTongue();
      player.y = Math.min(player.y, runtimeLevel.height - player.r - 8);
      player.vx = launchX * launchSpeed;
      player.vy = launchY * launchSpeed;
      player.faceDir = direction;
      player.skillInputLock = GOLDEN_SKILL_INPUT_LOCK_SECONDS;
      player.fartTimer = GOLDEN_SKILL_BOOST_DURATION + 0.18;
      player.fartSpawnTimer = 0;
      player.fartDirection = direction;
      player.fartBoostTimer = GOLDEN_SKILL_BOOST_DURATION;
      player.fartBoostDuration = GOLDEN_SKILL_BOOST_DURATION;
      player.fartBoostAngle = angle;
      player.fartBoostPower = power;
      player.verticalTongueTimer = 0;
      finishGoldenSkillMenu();
      releaseDeathCameraLock();
      centerCameraOnPlayer(0.55, false);
      setScene('playing');

      var exhaustX = -launchX;
      var exhaustY = -launchY;
      var boostBurstCount = lowDevice ? 10 : (balancedDevice ? 14 : 18);
      for (var i = 0; i < boostBurstCount && particles.length < PARTICLE_LIMIT; i++) {
        var color = i % 3 === 0 ? '#d6b05c' : (i % 2 === 0 ? '#9fd36b' : '#dce69a');
        particles.push({
          x: player.x + exhaustX * (player.r * 0.55 + Math.random() * 14),
          y: player.y + exhaustY * (player.r * 0.55 + Math.random() * 14),
          vx: exhaustX * (85 + Math.random() * 180) + (Math.random() - 0.5) * 45,
          vy: exhaustY * (85 + Math.random() * 180) + (Math.random() - 0.5) * 45,
          age: 0, life: 0.42 + Math.random() * 0.34,
          r: 4 + Math.random() * 8, confetti: false, color: color, rot: 0
        });
      }
      floatingTexts.push({
        x: player.x, y: player.y - 46, value: 0, label: '放屁弹射！', age: 0, life: 0.9,
        customText: direction < 0 ? '↖ 放屁弹射' : (direction > 0 ? '放屁弹射 ↗' : '↑ 放屁弹射')
      });
      playFartSound();
      triggerHaptic('heavy');

      runStats.score = Math.max(0, runStats.score - FART_SKILL_PENALTY);
      progress.totalScore = Math.max(0, Math.round(Number(progress.totalScore) || 0) - FART_SKILL_PENALTY);
      runStats.stageFartPenalty += FART_SKILL_PENALTY;
      saveProgress();
      if (isTutorialStage()) {
        var isLifeLaunch = tutorialTaskIs('life') && tutorialFlow.lifeLost;
        var isRescueOnlyLaunch = tutorialTaskIs('rescue_only');
        var isRescueManualLaunch = tutorialTaskIs('rescue_manual') && tutorialFlow.rescuePulled && tutorialFlow.rescueAimed;
        if (isLifeLaunch || isRescueOnlyLaunch || isRescueManualLaunch) {
          tutorialFlow.lifeRescuePhase = 'launched';
          completeTutorialTask('golden_rescue_launched', { duration: 1.0 });
        } else if (tutorialTaskIs('rescue_manual')) {
          // 发射了但没先调整角度：重置步骤并重新打开菜单，避免卡死
          tutorialFlow.rescuePulled = false; tutorialFlow.rescueAimed = false;
          showToastMessage('请先左右拖动调整发射角度', 1.8);
          tutorialFlow.rescueStarted = false;
          startTutorialGoldenSkillTraining();
        }
      }
      return true;
    }

    function completeGoldenSkillWithoutUse() {
      releaseShareResumeGuard();
      var trigger = goldenSkillState.trigger;
      var cause = goldenSkillState.deathCause;
      var anchor = goldenSkillState.anchorIndex !== null ? runtimeLevel.anchors[goldenSkillState.anchorIndex] : null;
      finishGoldenSkillMenu();
      setScene('playing');
      pointerHeld = false;
      if (isTutorialStage() && ((tutorialTaskIs('life') && tutorialFlow.lifeLost) || tutorialTaskIs('rescue_only') || tutorialTaskIs('rescue_manual'))) {
        tutorialFlow.rescueStarted = false;
        goldenSkillState.points = Math.max(1, Number(goldenSkillState.points) || 0);
        startTutorialGoldenSkillTraining();
        return;
      }
      if (trigger === 'vertical') {
        if (anchor && player.attachIndex !== null) releaseVerticalTongue(anchor);
        else detachTongue();
        return;
      }
      queueDeath(cause, true);
    }

    function resolveGoldenSkillSelection(selection) {
      if (!goldenSkillState.menuActive) return;
      if (selection === 'none') { completeGoldenSkillWithoutUse(); return; }
      if (goldenSkillState.armed) {
        applyGoldenSkill(goldenSkillState.aimAngle, goldenSkillState.power);
        return;
      }
      pointerHeld = false;
      goldenSkillState.gestureActive = false;
      goldenSkillState.phase = 'ready';
      goldenSkillState.selected = null;
      goldenSkillState.pullDistance = 0;
      goldenSkillState.power = 0;
      goldenSkillState.armed = false;
      goldenSkillState.uiOffsetX = 0;
      goldenSkillState.uiOffsetY = 0;
      goldenSkillState.gestureStartX = 0;
      goldenSkillState.gestureStartY = 0;
      goldenSkillState.dockProgress = 0;
      goldenSkillState.aimStartX = 0;
      goldenSkillState.aimStartY = 0;
      goldenSkillState.aimDragX = 0;
      showToastMessage('先下拉圆形与角色重叠，再左右拖动调整方向');
    }


    function updateGoldenSkillSelection(px, py) {
      if (!goldenSkillState.menuActive) return;

      var originX = Number(goldenSkillState.originX) || VIEW_W * 0.5;
      var originY = Number(goldenSkillState.originY) || VIEW_H * 0.56;
      var targetX = Number(goldenSkillState.targetX);
      var targetY = Number(goldenSkillState.targetY);
      if (!isFinite(targetX)) targetX = originX;
      if (!isFinite(targetY)) targetY = originY + Math.max(96, Number(goldenSkillState.dockDistance) || 158);
      var dockDistance = Math.max(96, Number(goldenSkillState.dockDistance) || Math.hypot(targetX - originX, targetY - originY) || 158);
      var phase = String(goldenSkillState.phase || 'ready');

      var launchDirX = Math.sin(Number(goldenSkillState.aimAngle) || 0);
      var launchDirY = -Math.cos(Number(goldenSkillState.aimAngle) || 0);
      var groupX = phase === 'aiming' ? targetX + launchDirX * dockDistance : originX;
      var groupY = phase === 'aiming' ? targetY + launchDirY * dockDistance : originY;
      var cancelSide = groupX > VIEW_W * 0.62 ? -1 : 1;
      var cancel = { x: groupX + cancelSide * 126, y: groupY + 104, r: 42 };
      var controlProgress = phase === 'aiming' ? 1 : clamp(Number(goldenSkillState.dockProgress) || 0, 0, 1);
      var control = {
        x: lerp(originX, targetX, controlProgress),
        y: lerp(originY, targetY, controlProgress),
        r: phase === 'ready' ? 76 : 68
      };

      if (!goldenSkillState.gestureActive) {
        if (pointInCircle(px, py, cancel)) {
          goldenSkillState.selected = 'none';
          return;
        }
        if (!pointInCircle(px, py, control)) return;

        goldenSkillState.gestureActive = true;
        goldenSkillState.countdownLocked = true;
        goldenSkillState.phase = 'lowering';
        goldenSkillState.selected = null;
        goldenSkillState.armed = false;
        goldenSkillState.power = 0;
        goldenSkillState.pullDistance = 0;
        goldenSkillState.aimAngle = 0;
        goldenSkillState.dockProgress = 0;
        goldenSkillState.gestureStartX = px;
        goldenSkillState.gestureStartY = py;
        goldenSkillState.aimStartX = 0;
        goldenSkillState.aimStartY = 0;
        goldenSkillState.aimDragX = 0;
        triggerHaptic('light');
        return;
      }

      phase = String(goldenSkillState.phase || 'lowering');
      if (phase === 'lowering') {
        var startY = Number(goldenSkillState.gestureStartY);
        if (!isFinite(startY)) startY = originY;
        var down = Math.max(0, py - startY);
        var progress = clamp(down / dockDistance, 0, 1);
        goldenSkillState.dockProgress = progress;
        goldenSkillState.uiOffsetX = 0;
        goldenSkillState.uiOffsetY = 0;
        goldenSkillState.pullDistance = clamp(down, 0, GOLDEN_SKILL_MAX_PULL);
        goldenSkillState.power = 0;
        goldenSkillState.armed = false;
        goldenSkillState.selected = null;

        if (progress >= 0.985) {
          goldenSkillState.phase = 'aiming';
          goldenSkillState.dockProgress = 1;
          goldenSkillState.aimStartX = px;
          goldenSkillState.aimStartY = py;
          goldenSkillState.aimDragX = 0;
          goldenSkillState.aimAngle = 0;
          goldenSkillState.pullDistance = GOLDEN_SKILL_MAX_PULL * 0.84;
          goldenSkillState.power = 0.78;
          goldenSkillState.armed = true;
          goldenSkillState.selected = 'launch';
          triggerHaptic('medium');
        }
        return;
      }

      if (phase === 'aiming') {
        var aimStartX = Number(goldenSkillState.aimStartX);
        if (!isFinite(aimStartX)) aimStartX = px;
        var dragX = clamp(px - aimStartX, -170, 170);
        goldenSkillState.aimDragX = dragX;

        // 手指向前/向后拖时，上方弓形 UI 反向移动；发射方向指向弓形 UI。
        var normalized = clamp(dragX / 150, -1, 1);
        goldenSkillState.aimAngle = clamp(-normalized * GOLDEN_SKILL_MAX_ANGLE, -GOLDEN_SKILL_MAX_ANGLE, GOLDEN_SKILL_MAX_ANGLE);
        goldenSkillState.pullDistance = clamp(GOLDEN_SKILL_MAX_PULL * (0.84 + Math.abs(normalized) * 0.16), GOLDEN_SKILL_MIN_PULL, GOLDEN_SKILL_MAX_PULL);
        goldenSkillState.power = clamp(0.78 + Math.abs(normalized) * 0.22, 0, 1);
        goldenSkillState.armed = true;
        goldenSkillState.selected = 'launch';

        var dirX = Math.sin(goldenSkillState.aimAngle);
        var dirY = -Math.cos(goldenSkillState.aimAngle);
        goldenSkillState.uiOffsetX = targetX + dirX * dockDistance - originX;
        goldenSkillState.uiOffsetY = targetY + dirY * dockDistance - originY;
      }

      if (isTutorialStage() && tutorialTaskIs('rescue_manual')) {
        if (!tutorialFlow.rescuePulled && goldenSkillState.phase === 'aiming') {
          tutorialFlow.rescuePulled = true;
          showToastMessage('1/3 已往下拉到底', 1.3);
        }
        if (tutorialFlow.rescuePulled && !tutorialFlow.rescueAimed && Math.abs(Number(goldenSkillState.aimAngle) || 0) > 0.06) {
          tutorialFlow.rescueAimed = true;
          showToastMessage('2/3 已调整发射角度', 1.3);
        }
      }
    }


    function offerGoldenSkillAd(trigger, cause, anchorIndex) {
      if (goldenSkillState.adBusy) return;
      if (goldenSkillState.stageAdUsed) {
        showToastMessage('本关广告救援已使用');
        goldenSkillState.trigger = trigger;
        goldenSkillState.deathCause = cause || '';
        goldenSkillState.anchorIndex = typeof anchorIndex === 'number' ? anchorIndex : null;
        completeGoldenSkillWithoutUse();
        return;
      }
      goldenSkillState.adBusy = true;
      goldenSkillState.trigger = trigger;
      goldenSkillState.deathCause = cause || '';
      goldenSkillState.anchorIndex = typeof anchorIndex === 'number' ? anchorIndex : null;
      pointerHeld = false;
      setScene('golden_skill_ad');

      function decline() {
        goldenSkillState.adBusy = false;
        completeGoldenSkillWithoutUse();
      }
      if (typeof wx === 'undefined' || !wx.showModal) { decline(); return; }
      wx.showModal({
        title: '没有黄金番薯了',
        content: '观看完整广告可获得 1 颗黄金番薯（存入口袋，可用于技能与复活）。本关最多通过广告获得 1 次。',
        confirmText: '看广告',
        cancelText: '放弃救援',
        success: function(res) {
          if (!res || !res.confirm) { decline(); return; }
          showRewardedAd('golden_skill', function(ok) {
            goldenSkillState.adBusy = false;
            if (!ok) { showToastMessage('需完整观看广告才能获得技能'); completeGoldenSkillWithoutUse(); return; }
            goldenSkillState.stageAdUsed = true;
            // [v5.9.21] 救援广告同样真实入账 +1 颗口袋番薯（云端 grant_ad 幂等）
            earnGoldenPotato('救援广告奖励', true);
            triggerHaptic('medium'); playFoodSound();
            showGoldenSkillMenu(trigger, cause, anchorIndex);
          });
        },
        fail: decline
      });
    }

    function requestGoldenSkill(trigger, cause, anchorIndex) {
      if (isTutorialStage()) return false;
      // [V5.9.54] 本命 3 格番薯额度用尽后，游戏内「10 秒弹射救援窗口」不再开放：
      //   直接 return false → requestDeathOrSkill 走 queueDeath → 灵魂离体 → 复活弹窗（必须看广告）。
      //   此前只检查口袋库存 skillCharges()，导致三格全黑后仍有番薯就能继续弹射救援（额度涨到 4、5…）。
      //   ⚠ 看广告复活后的弹射走 enterRewardReviveStage → showGoldenSkillMenu，不经过本函数，不受此门禁影响。
      var quotaUsedNow = Math.max(0, Number(runStats && runStats.revivePotatoUsed) || 0);
      if (quotaUsedNow >= REVIVE_QUOTA_PER_LIFE) return false;
      // [v5.9.21] 门禁改用 skillCharges()（云端库存 + 本局临时加成）：
      // 旧条件只看本地 points，正式局临时加成从 0 起会让「有库存却弹不出技能」。
      if (skillCharges() > 0) return showGoldenSkillMenu(trigger, cause, anchorIndex);
      offerGoldenSkillAd(trigger, cause, anchorIndex);
      return true;
    }

    function requestDeathOrSkill(cause) {
      if (isTutorialStage()) {
        handleTutorialLifeLoss(cause || 'fall');
        return;
      }
      // 2026-10-01 白娘子·水漫金山：本关第一次落地必须被脚下喷泉接住、冲上空中。
      // ⚠ 拦截必须放在 requestGoldenSkill 之前：后者即使没有黄金番薯也会 offerGoldenSkillAd() 后 return true，
      //   于是 `if (!requestGoldenSkill(...)) queueDeath(...)` 几乎永远进不了 queueDeath ——
      //   写在 queueDeath 里的喷泉拦截就永远没机会执行（真实 bug：白娘子落地直接摔死，看不到水漫金山）。
      if (cause === 'ground' && hasFloodFountain() && triggerFloodFountain()) return;
      if (cause === 'hazard') { queueDeath(cause, true); return; }
      if (!requestGoldenSkill('death', cause || 'fall', null)) queueDeath(cause, true);
    }

    function queueDeath(cause, bypassSkill) {
      if (scene !== 'playing') return;
      // 2026-10-01 白娘子·水漫金山：本该判死的落地被拦截一次（每关 1 次，与广告/分享复活互不干扰）。
      if (cause === 'ground' && !isTutorialStage() && hasFloodFountain() && triggerFloodFountain()) return;
      if (!bypassSkill && !isTutorialStage()) { requestDeathOrSkill(cause); return; }
      if (isTutorialStage()) { handleTutorialLifeLoss(cause || 'fall'); return; }
      pointerHeld = false; detachTongue(); deathTimer = 0; deathLeaderboardShown = false;
      centerCameraOnPlayer(1.2, true);
      runStats.deaths += 1;
      runStats.hearts = Math.max(0, runStats.hearts - 1);
      if (cause === 'ground') {
        triggerHaptic('heavy');
        setTimeout(function() { triggerHaptic('long', true); }, 80);
      } else {
        triggerHaptic(runStats.hearts <= 0 ? 'long' : 'heavy');
      }
      runStats.combo = 0; runStats.multiplier = 1; runStats.comboTimer = 0;
      if (runStats.hearts <= 0) {
        reviveOffer.cause = cause || 'fall';
        var soulX = clamp(player.x, player.r, runtimeLevel.width - player.r);
        var landingY = runtimeLevel.height - Math.max(44, player.r + 18);
        player.x = soulX; player.y = landingY; player.vx = 0; player.vy = 0; player.attachIndex = null;
        soulState = { active: true, timer: 0, duration: SOUL_ASCEND_DURATION, x: soulX, y: landingY - 18, particleTimer: 0 };
        centerCameraOnPlayer(999, true);
        setScene('soul_departure');
        playSoulAscend8BitSound();
        // [v225] 每日任务「完成 1 局」已下线（用户 2026-12-12 定案：不再发番薯），此处不再上报。
        for (var si = 0; si < 24; si++) spawnParticle(soulX, landingY - 12, 0, false, si % 3 === 0 ? '#ffe89a' : '#d9fbff');
      } else {
        setScene('death');
        playDeath8BitSound();
        for (var i = 0; i < 18; i++) spawnParticle(player.x, runtimeLevel.height - 24, 0, false, '#ffffff');
      }
    }
    function victoryPoseForHeightScore(score) {
      score = clamp(Math.round(Number(score) || 0), 0, 100);
      if (score >= 81) return 3;
      if (score >= 61) return 2;
      if (score >= 41) return 4;
      if (score >= 21) return 1;
      return 0;
    }
    function syncStageLeaderboardScore() {
      progress.bestScore = Math.max(Math.max(0, Number(progress.bestScore) || 0), Math.max(0, Math.round(runStats.score || 0)));
      saveProgress();
      if (openDataLeaderboard && openDataLeaderboard.submitHighestScore) {
        try { openDataLeaderboard.submitHighestScore(progress.bestScore); } catch (ignoreOpenDataStage) {}
      }
      var current = null;
      for (var li = 0; li < leaderboard.length; li++) {
        if (leaderboard[li] && leaderboard[li].playerId === playerProfile.playerId) { current = leaderboard[li]; break; }
      }
      if (!current) {
        current = { id: 'stage_' + playerProfile.playerId, playerId: playerProfile.playerId, createdAt: nowMs() };
        leaderboard.push(current);
      }
      current.nickName = playerProfile.nickName;
      current.avatarUrl = playerProfile.avatarUrl;
      current.score = progress.bestScore;
      current.bestScore = progress.bestScore;
      current.food = Math.max(0, Math.round(Number(progress.totalFood) || 0));
      current.stages = Math.max(Number(current.stages) || 0, runStats.stages + 1);
      current.updatedAt = nowMs();
      current.isCurrent = true;
      sortLeaderboard(leaderboard);
      leaderboard = leaderboard.slice(0, LEADERBOARD_LIMIT);
      leaderboardDataVersion++;
      saveLeaderboard();
    }

    // [v235] 过关庆祝音效延后一帧再播：createInnerAudioContext + src + play 都是原生同步调用，
    //   和「切场景 + 44 颗彩带」挤在同一拍，就会把过关那一瞬间的转场卡住。
    function playClearCelebrationDelayed() {
      setTimeout(function () {
        try { playApplauseSound(); sayVoice('过关啦'); } catch (eClearSfx) {}
      }, 60);
    }
    function finishRun() {
      if (scene !== 'playing') return;
      var __finishRunT0 = nowMs();   // [v235] 过关整段同步耗时诊断
      if (runtimeLevel && runtimeLevel.isTutorial && !tutorialStageReadyForFinish()) {
        showTutorialFinishBlockedPrompt();
        return;
      }
      pointerHeld = false; detachTongue();

      // [v5.9.22] 过关瞬间：先补交离线入账，再把「口袋番薯数」上报云端做对账记录。
      // 教学关与正式关都走这里（kiosk 到达终点同样走 finishRun）。
      // [v5.9.23] 上报绝不允许影响过关主流程：这里再包一层 try，
      // 万一上报链路出现意外异常，也只是少一条对账记录，不会让过关卡死。
      try { reportBankOnStageClear('stage_' + (Number(stageIndex) + 1)); } catch (ignoreReportBank) {
        try { console.warn('[gift] 过关上报异常（已忽略，不影响过关）：' + (ignoreReportBank && ignoreReportBank.message)); } catch (e) {}
      }

      if (runtimeLevel.isTutorial) {
        runStats.stages += 1;
        finishState.tutorialPoints = tutorialTasksForLevel(runtimeLevel);
        finishState.tallyComplete = false;
        tallySaveReset();                       // [v225] 新一次计分板：保存按钮回到「保存进度」
        finishState.tallyTimer = 0;
        setScene('finish_slowmo');
        finishState.timer = 0; finishState.zoom = 1;
        finishState.poseIndex = 0; finishState.confettiTimer = 0;
        player.vx = Math.max(player.vx, 260); player.vy *= 0.2; player.spin = 0;
        for (var ti = 0; ti < 44; ti++) spawnParticle(player.x, player.y - 10, 0, true, ['#ff6688', '#ffd85f', '#85f3c0', '#8bd8ff'][ti % 4]);
        triggerHaptic('medium'); setTimeout(function () { triggerHaptic('medium', true); }, 100); setTimeout(function () { triggerHaptic('medium', true); }, 200); setTimeout(function () { triggerHaptic('medium', true); }, 300); setTimeout(function () { triggerHaptic('medium', true); }, 400);
        playClearCelebrationDelayed();
        try { var tutCost = nowMs() - __finishRunT0; if (tutCost > 60) console.log('[过关] 整段 ' + tutCost + 'ms'); } catch (eTutCost) {}
        return;
      }

      var rawFlightScore = Math.max(0, Math.floor(runStats.stageFlightDistance * 0.1 / 3));
      var rawTongueScore = Math.max(0, Math.floor(runStats.stageTongueCount));
      var heightRatio = (runtimeLevel.height - player.y) / Math.max(1, runtimeLevel.height);
      var rawHeightScore = Math.round(clamp(heightRatio, 0, 1) * 100);
      var formalStageNumber = runtimeLevel.isTutorial ? 0 : Math.max(1, stageIndex - MAIN_STAGE_START + 1);
      var rawLevelScore = formalStageNumber * 100;
      var elapsedSec = (nowMs() - (runStats.stageStartTime || nowMs())) / 1000;
      var overtime = Math.max(0, elapsedSec - TIME_SCORE_FULL_SECONDS);
      var rawTimeScore = Math.max(0, Math.round(TIME_SCORE_BASE - overtime * TIME_SCORE_DECAY_PER_SECOND));
      runStats.stageFlightScore = applyRoundScoreBonus(rawFlightScore);
      runStats.stageTongueScore = applyRoundScoreBonus(rawTongueScore);
      runStats.stageHeightScore = applyRoundScoreBonus(rawHeightScore);
      runStats.stageLevelScore = applyRoundScoreBonus(rawLevelScore);
      runStats.stageTimeScore = applyRoundScoreBonus(rawTimeScore);
      runStats.stageTotalScore = Math.max(0, runStats.stageFoodScore + runStats.stageFlightScore +
        runStats.stageTongueScore + runStats.stageHeightScore + runStats.stageLevelScore +
        runStats.stageTimeScore - runStats.stageFartPenalty - runStats.stageCrowPenalty);

      runStats.flightScore += runStats.stageFlightScore;
      runStats.tongueScore += runStats.stageTongueScore;
      runStats.heightScore += runStats.stageHeightScore;
      runStats.levelScore += runStats.stageLevelScore;

      var deferredScore = runStats.stageFlightScore + runStats.stageTongueScore +
        runStats.stageHeightScore + runStats.stageLevelScore + runStats.stageTimeScore;
      // [v235] 这一段原本会连着做 3~4 次同步落盘（解锁刷新 → 榜单同步 → 最终关存档），
      //   合并窗口内它们只更新内存状态，等 160ms 后统一写一次盘。
      var clearCostStart = nowMs();
      withMergedPersist(function () {
        awardScore(deferredScore, '', undefined, undefined, true);
        syncStageLeaderboardScore();
        runStats.stages += 1;
        markFirstSequenceStageCleared(stageIndex);
        // [v225] 每日任务「通关 1 个关卡」「完成 1 局」均已下线（用户 2026-12-12 定案），不再上报。
        if (isFinalFormalStage(stageIndex)) {
          progress.pendingRoundTarget = Math.max(currentRoundNumber() + 1, Math.round(Number(progress.pendingRoundTarget) || 0));
          saveProgress();
        }
      });
      // [v235] 诊断：过关这一拍还剩多少同步耗时，>60ms 才打一行，便于下次直接定位。
      try { var clearCostMs = nowMs() - clearCostStart; if (clearCostMs > 60) console.log('[过关] 收尾 ' + clearCostMs + 'ms'); } catch (eClearCost) {}

      finishState.heightScore = rawHeightScore;
      finishState.heightBand = clamp(Math.ceil(rawHeightScore / 20) - 1, 0, 4);
      finishState.clearBonus = deferredScore;
      finishState.stageTotal = runStats.stageTotalScore;
      finishState.scoreItems = [
        { en: '25 POINTS · GOLDEN 50', cn: '食物得分', value: runStats.stageFoodScore, icon: 'food' },
        { en: 'FLIGHT DISTANCE ×0.1 ÷3', cn: '飞行距离分', value: runStats.stageFlightScore, icon: 'flight' },
        { en: 'TONGUE COUNT · 1 PT EACH', cn: '吐舌次数分', value: runStats.stageTongueScore, icon: 'tongue' },
        { en: 'FINISH HEIGHT BONUS', cn: '终点高度分', value: runStats.stageHeightScore, icon: 'height' },
        { en: 'LEVEL DIFFICULTY BONUS', cn: '关卡难度分', value: runStats.stageLevelScore, icon: 'difficulty' },
        (function() {
          var deducted = TIME_SCORE_BASE - rawTimeScore;
          var timeEn = elapsedSec <= TIME_SCORE_FULL_SECONDS
            ? 'BASE 500 · ' + elapsedSec.toFixed(1) + 's PERFECT'
            : 'BASE 500 · ' + elapsedSec.toFixed(1) + 's  -' + deducted;
          return { en: timeEn, cn: '时间分（500起）', value: runStats.stageTimeScore, icon: 'time' };
        })(),
        { en: 'CROW HIT · -50 EACH', cn: '乌鸦扣分', value: -runStats.stageCrowPenalty, penalty: true, icon: 'crow' },
        { en: 'FART BOOST · -100 EACH', cn: '放屁扣分', value: -runStats.stageFartPenalty, penalty: true, icon: 'fart' },
        { en: 'TOTAL SCORE', cn: '总分', value: runStats.stageTotalScore, total: true, icon: 'total' }
      ];
      finishState.tallyValues = [0,0,0,0,0,0,0,0,0];
      finishState.tallyComplete = false;
      tallySaveReset();                          // [v225] 新一次计分板：保存按钮回到「保存进度」

      runStats.combo = 0; runStats.multiplier = 1; runStats.comboTimer = 0;
      setScene('finish_slowmo');
      finishState.timer = 0; finishState.zoom = 1; finishState.poseIndex = victoryPoseForHeightScore(rawHeightScore); finishState.confettiTimer = 0;
      player.vx = Math.max(player.vx, 260); player.vy *= 0.2; player.spin = 0;
      for (var i = 0; i < 44; i++) spawnParticle(player.x, player.y-10, 0, true, ['#ff6688','#ffd85f','#85f3c0','#8bd8ff'][i%4]);
      triggerHaptic('medium'); setTimeout(function() { triggerHaptic('medium', true); }, 100); setTimeout(function() { triggerHaptic('medium', true); }, 200); setTimeout(function() { triggerHaptic('medium', true); }, 300); setTimeout(function() { triggerHaptic('medium', true); }, 400);
      playClearCelebrationDelayed();
      try { var formalCost = nowMs() - __finishRunT0; if (formalCost > 60) console.log('[过关] 整段 ' + formalCost + 'ms'); } catch (eFormalCost) {}
    }

    function primeTongue() {
      if (!player || player.attachIndex !== null || player.skillInputLock > 0) return;
      runStats.stageTongueCount += 1;
      try {
        var cand = getAnchorCandidate();
        player.pendingAttachIndex = cand ? cand.index : null;
        player.pendingAimAngle = cand ? directionAngle(runtimeLevel.anchors[cand.index].x - player.x, runtimeLevel.anchors[cand.index].y - player.y) : player.angle;
        player.pressOpenDuration = PRESS_OPEN_DURATION; player.pressOpenTimer = PRESS_OPEN_DURATION; player.mouthOpen = 0.45;
        var mouth = getMouthWorld(), aim = player.pendingAimAngle != null ? player.pendingAimAngle : player.angle;
        var target = cand ? { x: runtimeLevel.anchors[cand.index].x, y: runtimeLevel.anchors[cand.index].y } : { x: mouth.x + Math.sin(aim)*170, y: mouth.y - Math.cos(aim)*170 };
        if (tutorialTaskIs('auto_target')) {
          tutorialFlow.tapGuideIndex = cand ? cand.index : -1;
          tutorialFlow.tapGuideTimer = 0.35;
        }
        tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: target.x, targetY: target.y, invert: false, aimAngle: aim };
      } catch (e) { reportCaughtError('primeTongue', e); }
      try { playTongueSound('extend'); } catch (e) {}
    }
    function attachTongue(forcedIndex) {
      if (!player || player.attachIndex !== null) return;
      // 2026-10-10 蝠侠·连击滑翔：滑翔 2.5s 内按住不放只为滑翔，本按不再挂锚点（否则滑翔会被立刻取消）。
      if (batComboGlide.active) return;
      // 小青·超级贪吃：正在伸舌够食物的过程中不挂锚点 —— 同一时刻只允许存在一根舌头。
      if (greedyTongueActive() && greedyShot.phase !== 'idle') return;
      try {
        var cand = null;
        if (typeof forcedIndex === 'number' && runtimeLevel.anchors[forcedIndex]) { var a = runtimeLevel.anchors[forcedIndex]; cand = { index: forcedIndex, distance: Math.hypot(a.x-player.x, a.y-player.y) }; }
        else cand = getAnchorCandidate();
        player.pressOpenTimer = 0;
        if (!cand) { player.pendingAttachIndex = null; player.pendingAimAngle = null; return; }
        player.attachIndex = cand.index; player.pendingAttachIndex = null; player.pendingAimAngle = null; player.verticalTongueTimer = 0; player.attachHoldTime = 0; player.tongueFailTimer = 0;
        tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
        player.ropeLength = Math.max(58, cand.distance * 0.93); player.attachSnapDuration = 0.10; player.attachSnapTimer = 0.10;
        player.mouthOpen = 1;
        noteTutorialAnchorConnected(cand.index);
      } catch (e) { reportCaughtError('attachTongue', e); }
      try { playTongueSound('attach'); } catch (e) {}
      triggerHaptic('medium');
    }
    function detachTongue() {
      if (!player) return;
      var target = null, aimAngle = player.angle;
      try {
        var mouth = getMouthWorld();
        if (player.attachIndex !== null && runtimeLevel.anchors[player.attachIndex]) {
          var a = runtimeLevel.anchors[player.attachIndex]; target = { x: a.x, y: a.y };
          // 2026-10-09 修正：松手回收时脸朝「刚松开的锚点」——舌根从锚点侧收回进嘴，方向自然。
          // 此前兜底 tongueFx.aimAngle || player.angle：attachTongue 把 aimAngle 清成 0（falsy），
          // 实际落到翻滚累积的 player.angle（随机垃圾角）→ 回收瞬间头朝乱方向、舌从背侧收回。
          aimAngle = directionAngle(a.x - player.x, a.y - player.y);
        }
        else if (tongueFx.mode === 'extend') target = { x: tongueFx.targetX, y: tongueFx.targetY };
        if (target === null) aimAngle = player.pendingAimAngle != null ? player.pendingAimAngle : (tongueFx.aimAngle || player.angle);
      } catch (e) { reportCaughtError('detachTongue', e); }
      player.attachIndex = null; player.pendingAttachIndex = null; player.pendingAimAngle = null; player.pressOpenTimer = 0; player.mouthOpen = 0; player.verticalTongueTimer = 0; player.tongueFailTimer = 0;
      if (target) tongueFx = { mode: 'retract', timer: TONGUE_RETRACT_DURATION, duration: TONGUE_RETRACT_DURATION, targetX: target.x, targetY: target.y, invert: true, aimAngle: aimAngle };
      try { playTongueSound('detach'); } catch (e) {}
      triggerHaptic('light');
    }
    function releaseVerticalTongue(anchor) {
      if (!player || player.attachIndex === null || !anchor) return;
      var mouth = getMouthWorld();
      var aimAngle = directionAngle(anchor.x - player.x, anchor.y - player.y);
      player.attachIndex = null; player.pendingAttachIndex = null; player.pendingAimAngle = null;
      player.pressOpenTimer = 0; player.mouthOpen = 0; player.verticalTongueTimer = 0; player.tongueFailTimer = 0;
      pointerHeld = false;
      tongueFx = {
        mode: 'limp', timer: LIMP_TONGUE_DURATION, duration: LIMP_TONGUE_DURATION,
        targetX: anchor.x, targetY: anchor.y, startX: mouth.x, startY: mouth.y,
        invert: false, aimAngle: aimAngle
      };
      try { playTongueSound('detach'); } catch (e) {}
    }

    function getAnchorCandidate() {
      var best = null, bestScore = Infinity;
      for (var i = 0; i < runtimeLevel.anchors.length; i++) {
        var a = runtimeLevel.anchors[i], dx = a.x-player.x, dy = a.y-player.y, d = Math.hypot(dx,dy);
        if (d > 360 || dx < -180 || dy > 250) continue;
        var score = d; // 自动选择当前可连接范围内的最近支点
        if (score < bestScore) { bestScore = score; best = { index: i, distance: d }; }
      }
      return best;
    }
    function getPlayerVisual() {
      var angle = player ? player.angle : 0, mode = 'curl';
      if (player && (scene === 'death' || scene === 'soul_departure' || scene === 'game_over')) { mode = 'dizzy'; }
      else if (player && (scene === 'finish_slowmo' || scene === 'score_tally')) { angle = normalizeAngle(player.angle + player.animTime * 1.8); mode = 'victory'; }
      // 2026-10-05 蝠侠·滑翔：正在滑翔 → 用展翼专用立绘。
      // 优先级：高于 curl（滑翔时不该用翻滚表），但**低于挂锚点/瞄准/吐舌** ——
      // 用户要求「使用锚点时恢复正常」，所以 attachIndex 分支必须排在 glide 前面。
      else if (player && player.attachIndex !== null) {
        var t = runtimeLevel.anchors[player.attachIndex];
        if (t) {
          // 经典约定：附挂 = 被舌头吊住 → 头朝支点方向（舌头自然从嘴里连向锚点，绝不穿身）。
          // 2026-10-09 下午：曾试过「头朝运动速度方向（attachFaceVelocity）」，实测舌头穿身、
          //   折返点残留 180° 朝向 → 用户反馈方向乱，已回退（详见 SKIN_DEFS.bat 注释）。
          angle = directionAngle(t.x-player.x, t.y-player.y); mode = 'air';
        } else { player.attachIndex = null; }
      }
      else if (player && (Number(player.gliding) || 0) > 0) { mode = 'glide'; }
      else if (player && player.pressOpenTimer > 0 && player.pendingAimAngle !== null) { angle = player.pendingAimAngle; mode = 'air'; }
      else if (player && (tongueFx.mode === 'retract' || tongueFx.mode === 'rebound' || tongueFx.mode === 'limp')) { angle = tongueFx.aimAngle != null ? tongueFx.aimAngle : player.angle; mode = 'air'; }
      // 2026-10-05 蝠侠：取消经典阿蜥替代图 —— 没有专属 360 表（SKIN_SPRITE_SPECS 未注册）的皮肤，
      // 空中姿态（挂锚点/瞄准/吐舌回收）一律改画自己的翻滚表（新图）。若将来给 bat 注册专属 360 表，本行自动失效。
      // 2026-10-05 修正：classic 走 sprite.manifest（axi_tongue 360 表），必须排除，否则原版阿蜥空中姿态被误切成翻滚球。
      var _airSkinId = activeSkinId();
      if (mode === 'air' && _airSkinId !== 'classic' && !skinSpriteManifests[_airSkinId]) mode = 'curl';
      var fi = angleToFrame(angle);
      var spriteCount = Math.max(1, Number(sprite && sprite.manifest && sprite.manifest.frameCount) || 24);
      var sampledSpriteAngle = fi / spriteCount * Math.PI * 2;
      // 主姿态同样补上离散帧之间的剩余角度，使吐舌瞄准与空中姿态连续旋转，不再在15度边界跳变。
      var spriteRotationOffset = shortestAngleDelta(sampledSpriteAngle, normalizeAngle(angle));
      var curlCount = Math.max(1, Number(curlConfig && curlConfig.frameCount) || 24);
      var curlAngle = normalizeAngle(player ? player.angle : 0);
      var curlFrameFloat = curlAngle / (Math.PI * 2) * curlCount;
      var cf = Math.round(curlFrameFloat) % curlCount;
      // 精灵帧只负责姿态细节，剩余的子帧角度由画布连续旋转补足。
      // 这样不再等待角色每转过 10 度才更新画面，同时仍只绘制一次精灵，避免增加帧开销。
      var sampledCurlAngle = cf / curlCount * Math.PI * 2;
      var curlRotationOffset = shortestAngleDelta(sampledCurlAngle, curlAngle);
      var scale = mode === 'dizzy' ? 0.448 : (scene === 'finish_slowmo' ? 0.78 : 0.74);
      return { angle: angle, frameIndex: fi, spriteRotationOffset: spriteRotationOffset, curlFrame: cf, curlRotationOffset: curlRotationOffset, scale: scale, mode: mode };
    }
    function getMouthWorld() {
      var v = getPlayerVisual(), m = currentSpriteManifest();
      var fw = m.logicalFrameWidth || m.frameWidth || 128, fh = m.logicalFrameHeight || m.frameHeight || 128;
      var anchors = m.mouthAnchors || [], anchor = anchors[v.frameIndex] || { x: fw*0.5, y: fh*0.24 };
      // 2026-10-05 用户要求：薯王 360 图绘制缩小为 90% → 吐舌起点锚点随同收缩，避免舌头悬空在头尖外。
      // 2026-10-10 用户要求：薯王 360 再缩 3% → 0.873（与 render skin360DrawScale() 的 potato 值必须相等）。
      // 2026-12-07 用户要求：薯王整体缩小为 0.95 倍 → 0.829（与 render skin360DrawScale() 的 potato 值必须相等）。
      // 2026-10-05 晚：蝠侠翻滚球放大为 1.2 倍 → 吐舌起点随球缘同步外扩（否则舌根缩进球里 6~7px）。
      // 2026-10-09 修正：蝠侠接入真实 360 表后姿态分两路 —— 空中姿态走 360 表（绘制缩放 1，
      //   见 render skin360DrawScale），团身球仍走 curl 表（缩放 1.2，见 skinCurlDrawScale）。
      //   所以 mouthK 必须按当前姿态取，固定 1.2 会把空中吐舌起点外扩 20%（舌头从脸前飘出去）。
      var _mouthSkinId = activeSkinId();
      var mouthK = _mouthSkinId === 'potato' ? 0.829 : (_mouthSkinId === 'bat' ? (v.mode === 'curl' ? 1.32 : 1) : 1);
      var ox = (anchor.x - fw*0.5) * v.scale * mouthK, oy = (anchor.y - fh*0.5) * v.scale * mouthK;
      var rr = Number(v.spriteRotationOffset) || 0, rc = Math.cos(rr), rs = Math.sin(rr);
      return { x: player.x + rc*ox - rs*oy, y: player.y + rs*ox + rc*oy };
    }

    function markHit(nx, ny, intensity) {
      if (!player) return;
      nx = Number(nx) || 0; ny = Number(ny) || 0;
      var len = Math.hypot(nx, ny);
      if (len < 0.001) {
        var speed = Math.hypot(Number(player.vx) || 0, Number(player.vy) || 0);
        if (speed > 0.001) { nx = -(Number(player.vx) || 0) / speed; ny = -(Number(player.vy) || 0) / speed; }
        else { nx = 1; ny = 0; }
      } else { nx /= len; ny /= len; }
      player.hitDuration = 0.18;
      player.hitTimer = player.hitDuration;
      player.hitNormalX = nx;
      player.hitNormalY = ny;
      player.hitIntensity = clamp(Number(intensity) || 1, 0.55, 1.35);
    }
    function isUnderwaterAt(y) {
      if (!runtimeLevel || !runtimeLevel.underwater) return false;
      var surface = Number(runtimeLevel.waterSurfaceY);
      if (!isFinite(surface)) surface = VIEW_H * 0.5;
      return Number(y) >= surface;
    }
    function segmentPointDistance(x1,y1,x2,y2,px,py) {
      var dx=x2-x1, dy=y2-y1, lenSq=dx*dx+dy*dy;
      var t = lenSq ? clamp(((px-x1)*dx+(py-y1)*dy)/lenSq, 0, 1) : 0;
      return Math.hypot(px-(x1+dx*t), py-(y1+dy*t));
    }
    function collideWall(wall) {
      if (!wall || wall.removed || (wall.oneShot && wall.used)) return;
      if (isPotatoPhaseActive()) return;
      var nX = clamp(player.x, wall.x, wall.x+wall.w), nY = clamp(player.y, wall.y, wall.y+wall.h);
      var dx = player.x-nX, dy = player.y-nY, d = Math.hypot(dx,dy);
      var nx, ny;
      if (d === 0) {
        // [v313] 圆心整个陷进墙矩形内部（高速/斜向隧穿；薄弹簧宽 30px < 玩家半径 29.9 尤其容易）。
        //   原实现在这里直接 return —— 玩家会永久卡死在墙里：既不反弹也不被推出，
        //   速度被摩擦吃干净 → 画面完全静止，而且本作没有跳跃键，玩家没有任何手段自救。
        //   现场：台北关树桩阶梯/弹簧上一跳之后卡住不动。
        //   改成沿最近的一条边把圆心推到墙外，再照常走下面的反弹/弹簧逻辑。
        var edgeL = player.x - wall.x, edgeR = wall.x + wall.w - player.x;
        var edgeT = player.y - wall.y, edgeB = wall.y + wall.h - player.y;
        var edgeMin = Math.min(edgeL, edgeR, edgeT, edgeB);
        if (edgeMin === edgeL) { nx = -1; ny = 0; player.x = wall.x - player.r - 0.01; }
        else if (edgeMin === edgeR) { nx = 1; ny = 0; player.x = wall.x + wall.w + player.r + 0.01; }
        else if (edgeMin === edgeT) { nx = 0; ny = -1; player.y = wall.y - player.r - 0.01; }
        else { nx = 0; ny = 1; player.y = wall.y + wall.h + player.r + 0.01; }
      } else {
        if (d >= player.r) return;
        nx = dx/d; ny = dy/d;
        player.x = nX+nx*player.r; player.y = nY+ny*player.r;
      }
      var landedOnTop = ny < -0.55 && player.vy >= 0;
      var fixedWallBounceApplied = false;
      var appliedWallBounceSpeed = 0;
      // [v313] 推出位置已在上面两个分支里各自定好，这里不再重复赋值（否则会用墙内旧 nX/nY 把玩家又塞回去）。
      var dot = player.vx*nx + player.vy*ny;
      if (wall.spring) {
        wall.springAnim = wall.powerSpring ? 1.25 : 1;
        wall.springAnimVelocity = wall.powerSpring ? -7.5 : -5.5;
        noteTutorialPropInteraction(wall.tutorialPropType || (wall.powerSpring ? 'power_spring' : 'spring'), wall);
        if (wall.axis === 'vertical') {
          var dir = player.x < wall.x+wall.w*0.5 ? -1 : 1;
          var verticalLaunch = clamp(
            (Math.abs(player.vx) * wall.bounce + 150) * VERTICAL_SPRING_SCALE,
            VERTICAL_SPRING_MIN_SPEED,
            VERTICAL_SPRING_MAX_SPEED
          );
          player.vx = dir * verticalLaunch;
          player.vy *= 0.70;
        } else {
          var horizontalLaunch = clamp(
            (Math.abs(player.vy) * wall.bounce + 130) * HORIZONTAL_SPRING_SCALE,
            HORIZONTAL_SPRING_MIN_SPEED,
            HORIZONTAL_SPRING_MAX_SPEED
          );
          if (wall.powerSpring) horizontalLaunch = Math.min(1750, horizontalLaunch * POWER_SPRING_MULTIPLIER);
          player.vy = -horizontalLaunch;
          player.vx += HORIZONTAL_SPRING_PUSH * (wall.powerSpring ? (POWER_SPRING_MULTIPLIER * 0.9) : 1);
        }
        if (wall.oneShot) {
          wall.used = true;
          wall.disappearTimer = 0.46;
        }
      } else if (dot < 0) {
        var stumpBounce = wall.axis === 'horizontal' ? HORIZONTAL_STUMP_BOUNCE : STUMP_BOUNCE;
        var stumpMinBounceSpeed = wall.axis === 'horizontal' ? HORIZONTAL_STUMP_MIN_BOUNCE_SPEED : STUMP_MIN_BOUNCE_SPEED;
        var wallBounceScale = wall.axis === 'vertical' ? VERTICAL_WALL_BOUNCE_SCALE : HORIZONTAL_WALL_BOUNCE_SCALE;
        var wallMinBounceSpeed = wall.axis === 'vertical' ? VERTICAL_WALL_MIN_BOUNCE_SPEED : HORIZONTAL_WALL_MIN_BOUNCE_SPEED;
        var sourceWallBounce = clamp(Number(wall.bounce) || WALL_BOUNCE, 0.05, 1.8);
        var enhancedWallBounce = clamp(sourceWallBounce * wallBounceScale, WALL_BOUNCE, 1.9);
        var solidBounce = wall.material === 'stump' ? stumpBounce : enhancedWallBounce;
        var tangentDamping = wall.material === 'stump' ? STUMP_TANGENTIAL_DAMPING : WALL_TANGENTIAL_DAMPING;
        var incomingNormalSpeed = -dot;
        var outgoingNormalSpeed = incomingNormalSpeed * solidBounce;
        if (wall.material === 'stump' && incomingNormalSpeed >= SOLID_MIN_CONTACT_SPEED) {
          outgoingNormalSpeed = Math.max(outgoingNormalSpeed, stumpMinBounceSpeed);
        } else if (wall.material !== 'stump') {
          outgoingNormalSpeed = Math.max(outgoingNormalSpeed, wallMinBounceSpeed);
          appliedWallBounceSpeed = outgoingNormalSpeed;
          fixedWallBounceApplied = true;
        }
        var normalImpulse = incomingNormalSpeed + outgoingNormalSpeed;
        player.vx += normalImpulse * nx;
        player.vy += normalImpulse * ny;
        if (tangentDamping < 1) {
          var tx = -ny, ty = nx;
          var tangentSpeed = player.vx * tx + player.vy * ty;
          player.vx += tangentSpeed * (tangentDamping - 1) * tx;
          player.vy += tangentSpeed * (tangentDamping - 1) * ty;
        }
      }
      if (isUnderwaterAt(player.y)) {
        var wallWaterScale = clamp(Number(runtimeLevel.collisionVelocityScale) || 0.72, 0.35, 1);
        if (fixedWallBounceApplied) {
          var waterTx = -ny, waterTy = nx;
          var waterTangentSpeed = (player.vx * waterTx + player.vy * waterTy) * wallWaterScale;
          player.vx = nx * appliedWallBounceSpeed + waterTx * waterTangentSpeed;
          player.vy = ny * appliedWallBounceSpeed + waterTy * waterTangentSpeed;
        } else {
          player.vx *= wallWaterScale; player.vy *= wallWaterScale;
        }
      }
      var intensity = clamp(Math.hypot(player.vx,player.vy)/700, 0.45, 1.5);
      markHit(nx, ny, intensity);
      playCollisionSound(wall.spring ? 'bumper' : 'wall', intensity);
      triggerHaptic(wall.powerSpring ? 'heavy' : (wall.spring ? 'medium' : 'light'));
      if (wall.spring) {
        var cx=clamp(player.x,wall.x,wall.x+wall.w), cy=clamp(player.y,wall.y,wall.y+wall.h);
        var particleColor = wall.powerSpring ? '#ff9df2' : (wall.oneShot ? '#c7b0ff' : (wall.axis==='vertical'?'#9eeaff':'#ffe69a'));
        for (var i=0;i<(wall.powerSpring?16:10);i++) spawnParticle(cx,cy,0,false,particleColor);
      }
    }

    function collideBumper(bumper) {
      if (isPotatoPhaseActive()) return;
      var d = dist(player.x,player.y,bumper.x,bumper.y), min = player.r+bumper.r;
      if (d >= min) return;
      var nx, ny;
      if (d === 0) {
        // [v313] 圆心与 bumper 圆心完全重合：原实现 return 会卡死，给一个朝上的默认法线。
        nx = 0; ny = -1;
      } else { nx=(player.x-bumper.x)/d; ny=(player.y-bumper.y)/d; }
      player.x = bumper.x+nx*min; player.y = bumper.y+ny*min;
      var sp = Math.max(340, Math.hypot(player.vx,player.vy));
      var tutorialPropResult = noteTutorialPropInteraction(bumper.tutorialPropType || (bumper.hazard ? 'hazard' : 'bumper'), bumper);
      if (tutorialPropResult === 'reset') return;
      if (bumper.hazard) {
        player.vx = nx*Math.max(300, sp*0.92)+30; player.vy = ny*Math.max(300, sp*0.92)-20;
        markHit(nx, ny, 1.18); playCollisionSound('wall', 0.9); triggerHaptic('heavy');
        for (var i=0;i<12;i++) spawnParticle(bumper.x,bumper.y,0,false,'#ff96aa'); return;
      }
      var bumperMultiplier = clamp(Number(bumper.power) || 1, 0.1, BUMPER_MAX_MULTIPLIER);
      var bumperLaunchSpeed = Math.min(BUMPER_MAX_BOUNCE_SPEED, sp * bumperMultiplier * BUMPER_POWER_SCALE);
      player.vx = nx * bumperLaunchSpeed + 90;
      player.vy = ny * bumperLaunchSpeed - 60;
      var bumperResultSpeed = Math.hypot(player.vx, player.vy);
      if (bumperResultSpeed > BUMPER_MAX_BOUNCE_SPEED) {
        player.vx *= BUMPER_MAX_BOUNCE_SPEED / bumperResultSpeed;
        player.vy *= BUMPER_MAX_BOUNCE_SPEED / bumperResultSpeed;
      }
      if (isUnderwaterAt(player.y)) {
        var bumperWaterScale = clamp(Number(runtimeLevel.collisionVelocityScale) || 0.72, 0.35, 1);
        player.vx *= bumperWaterScale; player.vy *= bumperWaterScale;
      }
      var intensity = clamp(Math.hypot(player.vx,player.vy)/700, 0.55, 1.3);
      markHit(nx, ny, intensity);
      playCollisionSound('bumper', intensity);
      triggerHaptic('medium');
      for (var j=0;j<10;j++) spawnParticle(bumper.x,bumper.y,0,false,'#ffe28b');
    }

    // —————— [v313] 「被挡住动不了」判定 ——————
    // 台北关树桩阶梯（w13~w16/w29）缝隙只有 35~47px，而玩家直径 59.8px：从上方掉到缝口后
    //   两侧墙顶角交替把玩家顶回去，重力又一直往下压 → 玩家骑在缝口静止，速度被摩擦吃干净。
    //   本作没有跳跃键，玩家没有任何手段自救，只能看着画面不动。
    // 判定放宽到「任意一堵墙贴身」：本作不存在玩家主动静止的操作（vx 每帧恒加 7*dt，
    //   球一直在滚），所以「位移≈0 且速度≈0」本身就已经只可能是被几何挡住了。
    function playerPinnedByWalls() {
      if (!runtimeLevel || !runtimeLevel.walls) return false;
      var walls = runtimeLevel.walls, reach = player.r + 9;
      for (var i = 0; i < walls.length; i++) {
        var w = walls[i];
        if (!w || w.removed) continue;
        var nX = clamp(player.x, w.x, w.x + w.w), nY = clamp(player.y, w.y, w.y + w.h);
        if (Math.hypot(player.x - nX, player.y - nY) <= reach) return true;
      }
      return false;
    }
    function collectFood(food) {
      food.collected = true;
      if (runStats.collectedFoodKinds.indexOf(food.kind) === -1) runStats.collectedFoodKinds.push(food.kind);
      try { foodEatenMark(food.kind); } catch (eFoodMark) {} // [v115] 吃到即永久点亮美食相册
      var isGolden = !!(food.skillItem || food.kind === 'golden_sweet_potato');
      var foodInfo = FOOD_LIBRARY[food.kind] || null;
      // 2026-10-01：雄黄酒是高分彩蛋，分数以 FOOD_LIBRARY 为准（默认 25 会把彩蛋奖励吃掉）。
      var base = isGolden ? GOLDEN_SWEET_POTATO_POINTS
        : (foodInfo && Number(foodInfo.points) ? Number(foodInfo.points) : NORMAL_FOOD_POINTS);
      var foodName = foodInfo && foodInfo.label ? foodInfo.label : '食物';

      // 2026-10-01 彩蛋：白娘子/小青 在杭州关吃到雄黄酒 → 变蛇飞行 5 秒。
      if (food.kind === 'xionghuangjiu' && canTransformSnake()) beginSnakeForm();

      runStats.food += 1;
      progress.totalFood = Math.max(0, Math.round(Number(progress.totalFood) || 0)) + 1;

      if (isGolden) {
        // [v225] 用户 2026-12-12 定案：局内获得的番薯「每局最多 1 颗」进库存（拾取与出框共用这一颗）。
        //   第 2 颗起只给分数与特效、不再入账；已入账的那颗走流水 + 待补队列，云端与显示始终一致。
        if (Math.max(0, Number(goldenSkillState.runPotatoGrants) || 0) < 1) {
          goldenSkillState.runPotatoGrants = Math.max(0, Number(goldenSkillState.runPotatoGrants) || 0) + 1;
          earnGoldenPotato('局内拾取金番薯', true);
        }
        var goldenAward = awardScore(base, '黄金蕃薯', food.x, food.y - 12, true);
        runStats.stageFoodScore += goldenAward;
        runStats.foodScore += goldenAward;
        for (var gi = 0; gi < 18; gi++) spawnParticle(food.x, food.y, 0, false, gi % 2 ? '#ffd85f' : '#fff2a8');
        playFoodSound();
        triggerHaptic('medium');
        return;
      }

      runStats.combo = runStats.comboTimer > 0 ? runStats.combo + 1 : 1;
      runStats.comboTimer = comboWindowSeconds();
      runStats.multiplier = Math.min(4, 1 + Math.floor((runStats.combo - 1) / 3));
      var foodAward = awardScore(base, foodName, food.x, food.y - 10, true);
      runStats.stageFoodScore += foodAward;
      runStats.foodScore += foodAward;
      for (var i=0;i<8;i++) spawnParticle(food.x,food.y,0,false,'#fff7bb');
      playFoodSound();
      triggerHaptic('light');
    }
    function spawnParticle(x,y,hue,confetti,color) {
      hue=hue||0; confetti=confetti||false; color=color||'#ffffff';
      if (particles.length >= PARTICLE_LIMIT) return;
      if (PARTICLE_EMISSION_SCALE < 1 && Math.random() > PARTICLE_EMISSION_SCALE) return;
      var angle=Math.random()*Math.PI*2, speed=confetti?90+Math.random()*200:40+Math.random()*120;
      particles.push({ x:x,y:y, vx:Math.cos(angle)*speed, vy:Math.sin(angle)*speed-50, age:0, life:confetti?1.2:0.7,
        r:confetti?4+Math.random()*4:2+Math.random()*4, confetti:confetti, color:color, rot:Math.random()*Math.PI });
    }
    function updateParticles(dt) {
      var write = 0;
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * 4;
        // 2026-10-08：粒子可选自定义重力 / 阻尼（蛇娘的云雾要缓缓上飘并堆积，用 grav<0 + 大 drag）。
        if (p.drag) { var keep = Math.max(0, 1 - Number(p.drag) * dt); p.vx *= keep; p.vy *= keep; }
        p.vy += (p.grav === undefined ? 240 : Number(p.grav)) * dt;
        if (p.age < p.life) particles[write++] = p;
      }
      particles.length = write;
    }

    // =====================================================================
    // 2026-10-01 杭州 · 雄黄酒彩蛋：变蛇飞行
    // =====================================================================
    function beginSnakeForm() {
      if (!player || snakeForm.active) return false;
      try { detachTongue(); } catch (e) {}
      try { resetGreedyShot(); } catch (e) {}   // 2026-10-13 红线修复：清掉残留的贪吃舌状态，避免蛇形期间拖出长舌线
      pointerHeld = false;
      var kind = snakeKindForSkin();
      snakeForm.active = true;
      snakeForm.kind = kind;
      snakeForm.timer = SNAKE_FORM_DURATION;
      snakeForm.duration = SNAKE_FORM_DURATION;
      snakeForm.headX = player.x; snakeForm.headY = player.y;
      snakeForm.vx = player.vx; snakeForm.vy = player.vy;
      snakeForm.facing = player.vx >= 0 ? 1 : -1;
      snakeForm.phase = 0; snakeForm.particleTimer = 0;
      // 【真蛇 V1】用 real_snake_runtime 初始化骨骼链（heading/wanderAngle/segments），
      // 头部刚性绘制、身体 18 节沿骨骼做 S 型蒙皮摆动。
      realSnake.start(snakeForm, Math.random, {segmentCount:SNAKE_FORM_SEGMENTS, segmentGap:SNAKE_FORM_SEGMENT_GAP});
      var tint = kind === 'qing' ? '#7ce0a8' : '#eaf6ff';
      for (var p = 0; p < 28; p++) spawnParticle(player.x, player.y, 0, false, p % 3 === 0 ? '#fff7bb' : tint);
      screenShake = Math.max(screenShake, 0.55);
      triggerHaptic('heavy');
      floatingTexts.push({
        x: player.x, y: player.y - 46, value: 0, label: '', age: 0, life: 2.2,
        customText: (kind === 'qing' ? '青蛇现身！' : '白蛇现身！') + '真蛇S型游动 · 点一下随机换向 · 撞弹跳轻弹'
      });
      return true;
    }
    function endSnakeForm() {
      if (!snakeForm.active) return;
      var kind = snakeForm.kind;
      snakeForm.active = false;
      if (player) {
        player.x = snakeForm.headX; player.y = snakeForm.headY;
        player.vx = clamp(snakeForm.vx, -430, 430);
        player.vy = clamp(snakeForm.vy, -430, 640);
        player.attachIndex = null; player.mouthOpen = 0;
        player.pendingAttachIndex = null; player.pendingAimAngle = null;
        tongueFx = { mode: 'none', timer: 0, duration: 0, targetX: 0, targetY: 0, invert: false, aimAngle: 0 };
      }
      var tint2 = kind === 'qing' ? '#2f9e63' : '#8fc9ff';
      for (var p2 = 0; p2 < 20; p2++) spawnParticle(snakeForm.headX, snakeForm.headY, 0, false, tint2);
      snakeForm.segments = [];
    }
    // 2026-10-12：蛇形态操控改为「保持同一方向飞行；每点按一下屏幕立即随机换方向；取消每秒自动换向」。
    // 撞到弹跳道具（bumper / 弹簧）会轻弹，但弹跳系数不高（SNAKE_FORM_BOUNCE_COEF < 1）。
    function updateSnakeForm(dt) {
      if (!snakeForm.active || !player || !runtimeLevel) return;
      var motionDt = Math.max(0.0001, dt * currentRoundPhysicsSpeedMultiplier());
      snakeForm.timer -= dt;
      snakeForm.phase += dt;
      // 【真蛇 V1】平滑转向：heading 以有限角速度向 wanderAngle 靠拢；点屏只改 wanderAngle。
      var turnDiff = shortestAngleDelta(snakeForm.heading, snakeForm.wanderAngle);
      var maxTurn = SNAKE_FORM_TURN_SPEED * motionDt;
      snakeForm.heading = Math.atan2(
        Math.sin(snakeForm.heading + clamp(turnDiff, -maxTurn, maxTurn)),
        Math.cos(snakeForm.heading + clamp(turnDiff, -maxTurn, maxTurn))
      );
      var ang = snakeForm.heading;
      var base = SNAKE_FORM_FORWARD_SPEED * motionDt;
      var stepX = Math.cos(ang) * base;
      var stepY = Math.sin(ang) * base;
      snakeForm.headX += stepX; snakeForm.headY += stepY;
      snakeForm.vx = stepX / motionDt; snakeForm.vy = stepY / motionDt;
      snakeForm.facing = stepX >= 0 ? 1 : -1;
      // —— 变蛇期间撞弹跳道具轻弹（低系数）—— 用自由飞行速度做反射，反射后重设 wanderAngle ——
      var svx = Math.cos(snakeForm.heading) * SNAKE_FORM_FORWARD_SPEED;
      var svy = Math.sin(snakeForm.heading) * SNAKE_FORM_FORWARD_SPEED;
      var snakeBounced = false;
      // 圆形弹跳道具（bumper，含 hazard）—— 仍会轻弹（变蛇期间无敌，不会因 hazard 阵亡）
      var snakeBumpers = querySpatial('bumpers', snakeForm.headX - 96, snakeForm.headX + 96, spatialBumpersQuery);
      for (var bi = 0; bi < snakeBumpers.length; bi++) {
        var bmp = snakeBumpers[bi];
        if (!bmp) continue;
        var bdx = snakeForm.headX - bmp.x, bdy = snakeForm.headY - bmp.y;
        var bd = Math.hypot(bdx, bdy) || 0.0001;
        var bmin = player.r + bmp.r;
        if (bd < bmin) {
          var bnx = bdx / bd, bny = bdy / bd;            // 由道具指向蛇（外侧）
          snakeForm.headX = bmp.x + bnx * bmin;
          snakeForm.headY = bmp.y + bny * bmin;
          var bvdotn = svx * bnx + svy * bny;
          svx = (svx - 2 * bvdotn * bnx) * SNAKE_FORM_BOUNCE_COEF;
          svy = (svy - 2 * bvdotn * bny) * SNAKE_FORM_BOUNCE_COEF;
          snakeBounced = true;
          for (var bp = 0; bp < 8; bp++) spawnParticle(bmp.x + bnx * bmp.r, bmp.y + bny * bmp.r, 0, false, '#ffe28b');
        }
      }
      // 弹簧墙（spring）：只弹跳类墙体参与，实心墙/树桩保持原「穿行」行为
      var snakeWalls = querySpatial('walls', snakeForm.headX - 110, snakeForm.headX + 110, spatialWallsQuery);
      for (var wi = 0; wi < snakeWalls.length; wi++) {
        var wll = snakeWalls[wi];
        if (!wll || !wll.spring) continue;
        var wcx = clamp(snakeForm.headX, wll.x, wll.x + wll.w);
        var wcy = clamp(snakeForm.headY, wll.y, wll.y + wll.h);
        var wdx = snakeForm.headX - wcx, wdy = snakeForm.headY - wcy;
        var wd = Math.hypot(wdx, wdy) || 0.0001;
        if (wd < player.r) {
          var wnx = wdx / wd, wny = wdy / wd;            // 由墙指向蛇（外侧）
          snakeForm.headX = wcx + wnx * player.r;
          snakeForm.headY = wcy + wny * player.r;
          var wvdotn = svx * wnx + svy * wny;
          svx = (svx - 2 * wvdotn * wnx) * SNAKE_FORM_BOUNCE_COEF;
          svy = (svy - 2 * wvdotn * wny) * SNAKE_FORM_BOUNCE_COEF;
          snakeBounced = true;
          for (var wp = 0; wp < 8; wp++) spawnParticle(wcx, wcy, 0, false, wll.powerSpring ? '#ff9df2' : '#9eeaff');
        }
      }
      if (snakeBounced) {
        var ssp = Math.hypot(svx, svy) || 0.0001;
        if (ssp < SNAKE_FORM_BOUNCE_MIN) { svx = svx / ssp * SNAKE_FORM_BOUNCE_MIN; svy = svy / ssp * SNAKE_FORM_BOUNCE_MIN; }
        var bouncedAng = Math.atan2(svy, svx);
        snakeForm.wanderAngle = bouncedAng;
        snakeForm.heading = bouncedAng;                  // 反弹瞬间立即改向，避免穿入道具
        snakeForm.phase = 0;                              // 重置摆动相位，避免反弹瞬间抖动错乱
        playCollisionSound('bumper', 0.45);
        triggerHaptic('light');
      }
      // 边界反弹（撞墙/上下界）：平滑转向，不越界
      var sfMinX = player.r, sfMaxX = Math.max(player.r, runtimeLevel.width - player.r);
      var sfMinY = -70, sfMaxY = Math.max(0, runtimeLevel.height - player.r - 4);
      if (snakeForm.headX <= sfMinX) { snakeForm.headX = sfMinX; var wa = Math.atan2(Math.sin(Math.PI - snakeForm.heading), Math.cos(Math.PI - snakeForm.heading)); snakeForm.heading = wa; snakeForm.wanderAngle = wa; }
      else if (snakeForm.headX >= sfMaxX) { snakeForm.headX = sfMaxX; var wa = Math.atan2(Math.sin(Math.PI - snakeForm.heading), Math.cos(Math.PI - snakeForm.heading)); snakeForm.heading = wa; snakeForm.wanderAngle = wa; }
      if (snakeForm.headY <= sfMinY) { snakeForm.headY = sfMinY; var ca = Math.atan2(Math.sin(-snakeForm.heading), Math.cos(-snakeForm.heading)); snakeForm.heading = ca; snakeForm.wanderAngle = ca; }
      else if (snakeForm.headY >= sfMaxY) { snakeForm.headY = sfMaxY; var ca = Math.atan2(Math.sin(-snakeForm.heading), Math.cos(-snakeForm.heading)); snakeForm.heading = ca; snakeForm.wanderAngle = ca; }
      player.x = snakeForm.headX; player.y = snakeForm.headY;
      player.vx = snakeForm.vx; player.vy = snakeForm.vy;
      player.attachIndex = null; player.mouthOpen = 0;
      player.faceDir = snakeForm.facing;
      player.animTime += dt;
      // 蛇身：逐节延迟跟随，形成摆动
      var px = snakeForm.headX, py = snakeForm.headY;
      for (var i = 0; i < snakeForm.segments.length; i++) {
        var seg = snakeForm.segments[i];
        var sdx = px - seg.x, sdy = py - seg.y;
        var sd = Math.hypot(sdx, sdy) || 0.0001;
        if (sd > SNAKE_FORM_SEGMENT_GAP) {
          seg.x = px - sdx / sd * SNAKE_FORM_SEGMENT_GAP;
          seg.y = py - sdy / sd * SNAKE_FORM_SEGMENT_GAP;
        }
        px = seg.x; py = seg.y;
      }
      // 尾迹粒子
      snakeForm.particleTimer += dt;
      while (snakeForm.particleTimer >= 0.07) {
        snakeForm.particleTimer -= 0.07;
        spawnParticle(snakeForm.headX - snakeForm.facing * 12, snakeForm.headY + 4, 0, false,
          snakeForm.kind === 'qing' ? 'rgba(124,224,168,.9)' : 'rgba(234,246,255,.9)');
      }
      // 变蛇期间可以正常吃食物 / 计分
      var snakeFoods = querySpatial('foods', snakeForm.headX - 96, snakeForm.headX + 96, spatialFoodsQuery);
      for (var fi = 0; fi < snakeFoods.length; fi++) {
        var sf = snakeFoods[fi];
        if (!sf || sf.collected) continue;
        if (dist(snakeForm.headX, snakeForm.headY, sf.x, sf.y) < SNAKE_FORM_RADIUS + 24 * foodHitScale()) collectFood(sf);
      }
      if (snakeForm.timer <= 0) { endSnakeForm(); return; }
      if (player.x + player.r >= runtimeLevel.finish.x) { endSnakeForm(); finishRun(); }
    }

    // =====================================================================
    // 2026-10-01 白娘子 · 水漫金山：每关 1 次落地不死
    // =====================================================================
    var floodRiseTimer = 0;   // > 0 表示正在被喷泉托举上升，期间无视障碍与乌鸦
    function isFloodRising() { return floodRiseTimer > 0; }
    function triggerFloodFountain() {
      if (!player || !runtimeLevel || floodFountainUsed) return false;
      floodFountainUsed = true;   // 每关仅首次落地生效，第二次照常摔死
      try { detachTongue(); } catch (e) {}
      // 明确「不放屁」：清掉放屁计时与推进，避免残留的放屁粒子/推进力混进喷泉上升段。
      player.fartTimer = 0; player.fartSpawnTimer = 0;
      player.fartBoostTimer = 0; player.fartBoostPower = 0; player.fartBoostAngle = 0;
      pointerHeld = false;
      player.y = Math.max(player.r, runtimeLevel.height - player.r - 8);
      player.vy = -FLOOD_FOUNTAIN_LAUNCH_SPEED;
      player.vx = Math.max(Math.abs(player.vx) * 0.45, FLOOD_FOUNTAIN_FORWARD_SPEED);
      player.attachIndex = null; player.mouthOpen = 0;
      player.pendingAttachIndex = null; player.pendingAimAngle = null;
      floodRiseTimer = FLOOD_FOUNTAIN_RISE_SECONDS;
      floodFountainFx = { active: true, timer: 0, duration: 1.0, x: player.x, y: runtimeLevel.height - 10, particleTimer: 0 };
      for (var i = 0; i < 26; i++) spawnParticle(player.x + (Math.random() - 0.5) * 46, runtimeLevel.height - 14, 0, false, i % 2 ? '#8fc9ff' : '#eaf6ff');
      screenShake = Math.max(screenShake, 0.7);
      triggerHaptic('heavy');
      floatingTexts.push({
        x: player.x, y: player.y - 60, value: 0, label: '', age: 0, life: 2.0,
        customText: '水漫金山！'
      });
      return true;
    }
    function updateFloodFountain(dt) {
      if (floodRiseTimer > 0) floodRiseTimer = Math.max(0, floodRiseTimer - dt);
      if (!floodFountainFx.active) return;
      floodFountainFx.timer += dt;
      floodFountainFx.particleTimer += dt;
      while (floodFountainFx.particleTimer >= 0.045) {
        floodFountainFx.particleTimer -= 0.045;
        spawnParticle(floodFountainFx.x + (Math.random() - 0.5) * 52, floodFountainFx.y - Math.random() * 26, 0, false,
          Math.random() < 0.5 ? '#8fc9ff' : '#dff3ff');
      }
      if (floodFountainFx.timer >= floodFountainFx.duration) floodFountainFx.active = false;
    }

    // =====================================================================
    // 2026-10-01 小青 · 超级贪吃：长按锚定时自动连吃附近食物
    // =====================================================================
    function resetGreedyShot() {
      greedyShot.phase = 'idle'; greedyShot.food = null;
      greedyShot.timer = 0; greedyShot.duration = 0; greedyShot.progress = 0; greedyShot.cooldown = 0;
      greedyTongueTimer = 0;
    }
    // 与 stepGameplay 里食物渲染/拾取用的浮动一致，保证「看到的食物位置」就是「舌尖要碰的位置」。
    function greedyFoodWaveY(food) {
      return food.y + Math.sin(nowSec() * 4 + food.x * 0.01) * 4;
    }
    // 小青·超级贪吃：食物与锚点都算「伸舌对象」，优先伸向更近的那个。
    // 返回 { kind:'food', food } 或 { kind:'anchor' }。
    function findGreedyTarget() {
      var minX = player.x - GREEDY_TONGUE_RADIUS, maxX = player.x + GREEDY_TONGUE_RADIUS;
      var list = querySpatial('foods', minX, maxX, spatialFoodsQuery);
      var best = null, bestD = Infinity;
      for (var i = 0; i < list.length; i++) {
        var f = list[i];
        if (!f || f.collected) continue;
        var d = dist(player.x, player.y, f.x, f.y);
        if (d > GREEDY_TONGUE_RADIUS || d >= bestD) continue;
        bestD = d; best = f;
      }
      if (!best) return { kind: 'anchor' };
      var anchorCand = getAnchorCandidate();
      var anchorD = anchorCand ? anchorCand.distance : Infinity;
      // 锚点更近（含一样近）就让位给锚点：挂上之后持续晃荡，中途不再分心去够食物。
      if (anchorD <= bestD) return { kind: 'anchor' };
      return { kind: 'food', food: best };
    }
    function updateGreedyTongue(dt) {
      // 已挂在锚点上 → 什么都不做：让它持续晃荡，直到玩家放手才恢复正常。
      // （这条同时保证同一时刻只有一根舌头：挂锚点时不会再伸出去够食物。）
      if (!greedyTongueActive() || !runtimeLevel || !player || player.attachIndex !== null) { resetGreedyShot(); return; }
      var mouth = getMouthWorld();
      var f = greedyShot.food;
      // 目标已被吃掉或关卡已切换 → 立刻收舌，不残留一条空舌头。
      // 注意只在 extend 阶段判：retract 时 food 本来就是 null，若一起判会把 timer 每帧清零、收舌永远结束不了。
      if (greedyShot.phase === 'extend' && (!f || f.collected)) {
        greedyShot.phase = 'retract'; greedyShot.timer = 0; greedyShot.food = null;
        f = null;
      }
      if (greedyShot.phase === 'extend') {
        greedyShot.timer += dt;
        var fx = f.x, fy = greedyFoodWaveY(f);
        greedyShot.targetX = fx; greedyShot.targetY = fy;
        var p = greedyShot.duration > 0 ? clamp(greedyShot.timer / greedyShot.duration, 0, 1) : 1;
        greedyShot.progress = p;
        greedyShot.tipX = lerp(mouth.x, fx, p);
        greedyShot.tipY = lerp(mouth.y, fy, p);
        // 真实命中：舌尖真的碰到食物才吃到（不再是范围内瞬吃）
        if (dist(greedyShot.tipX, greedyShot.tipY, fx, fy) <= GREEDY_TONGUE_TIP_HIT) {
          collectFood(f);
          greedyShot.phase = 'retract'; greedyShot.timer = 0; greedyShot.food = null;
          return;
        }
        if (p >= 1) { greedyShot.phase = 'retract'; greedyShot.timer = 0; greedyShot.food = null; }
        return;
      }
      if (greedyShot.phase === 'retract') {
        greedyShot.timer += dt;
        greedyShot.progress = Math.max(0, 1 - greedyShot.timer / GREEDY_TONGUE_RETRACT_SECONDS);
        greedyShot.tipX = lerp(mouth.x, greedyShot.targetX, greedyShot.progress);
        greedyShot.tipY = lerp(mouth.y, greedyShot.targetY, greedyShot.progress);
        if (greedyShot.timer >= GREEDY_TONGUE_RETRACT_SECONDS) {
          greedyShot.phase = 'idle'; greedyShot.timer = 0; greedyShot.progress = 0;
          greedyShot.cooldown = GREEDY_TONGUE_INTERVAL;
        }
        return;
      }
      // idle：冷却结束后自动瞄准最近的食物，把舌头朝它伸过去
      greedyShot.cooldown = Math.max(0, greedyShot.cooldown - dt);
      greedyShot.tipX = mouth.x; greedyShot.tipY = mouth.y;
      if (greedyShot.cooldown > 0) return;
      var target = findGreedyTarget();
      if (!target || target.kind !== 'food') {
        // 让位给锚点。这里要补一次挂锚点：attachTongue 只在「吐舌窗口」到点时触发一次，
        // 若那一次正好被伸舌挡掉，玩家一直按住也挂不上锚点（除非松手重按），故贪吃结束后补上。
        if (pointerHeld && player.attachIndex === null && player.pendingAttachIndex != null
            && (Number(player.pressOpenTimer) || 0) <= 0) {
          attachTongue(player.pendingAttachIndex);
        }
        return;
      }
      var best = target.food;
      var bx = best.x, by = greedyFoodWaveY(best);
      var bd = dist(mouth.x, mouth.y, bx, by);
      greedyShot.food = best;
      greedyShot.phase = 'extend';
      greedyShot.timer = 0;
      greedyShot.duration = Math.max(GREEDY_TONGUE_MIN_EXTEND, bd / GREEDY_TONGUE_EXTEND_SPEED);
      greedyShot.progress = 0;
      greedyShot.targetX = bx; greedyShot.targetY = by;
      greedyShot.tipX = mouth.x; greedyShot.tipY = mouth.y;
    }

    function stepGameplay(dt) {
      // 只加速游戏内物理位移，不加速 UI、计分计时、乌鸦生成间隔或受击失效时长。
      var motionDt = dt * currentRoundPhysicsSpeedMultiplier();
      // 2026-10-01：变蛇期间接管整帧 —— 不受重力、不跑舌头物理、不碰障碍与乌鸦。
      if (isSnakeFormActive()) { updateFloodFountain(dt); updateSnakeForm(dt); return; }
      updateFloodFountain(dt);
      var prevPlayerX = player.x, prevPlayerY = player.y;
      player.animTime += dt; player.hitTimer = Math.max(0, player.hitTimer-dt);
      player.crowBlinkTimer = Math.max(0, (Number(player.crowBlinkTimer) || 0) - dt);
      player.crowHitCooldown = Math.max(0, (Number(player.crowHitCooldown) || 0) - dt);
      player.tapGuideTimer = Math.max(0, Number(player.tapGuideTimer || 0) - dt);
      player.skillInputLock = Math.max(0, (Number(player.skillInputLock) || 0) - dt);
      player.fartTimer = Math.max(0, (Number(player.fartTimer) || 0) - dt);
      player.fartBoostTimer = Math.max(0, (Number(player.fartBoostTimer) || 0) - dt);
      if (player.fartBoostTimer > 0) {
        var boostDuration = Math.max(0.001, Number(player.fartBoostDuration) || GOLDEN_SKILL_BOOST_DURATION);
        var boostProgress = clamp(1 - player.fartBoostTimer / boostDuration, 0, 1);
        var thrust = (520 + 980 * boostProgress * boostProgress) * (0.72 + 0.28 * (Number(player.fartBoostPower) || 0));
        var boostAngle = clamp(Number(player.fartBoostAngle) || 0, -GOLDEN_SKILL_MAX_ANGLE, GOLDEN_SKILL_MAX_ANGLE);
        var thrustX = Math.sin(boostAngle);
        var thrustY = -Math.cos(boostAngle);
        player.vx += thrustX * thrust * dt;
        player.vy += thrustY * thrust * dt;
      }
      if (player.fartTimer > 0) {
        player.fartSpawnTimer = (Number(player.fartSpawnTimer) || 0) - dt;
        if (player.fartSpawnTimer <= 0) {
          player.fartSpawnTimer = lowDevice ? 0.064 : (balancedDevice ? 0.046 : 0.032);
          var boostAngleFx = clamp(Number(player.fartBoostAngle) || 0, -GOLDEN_SKILL_MAX_ANGLE, GOLDEN_SKILL_MAX_ANGLE);
          var exhaustFxX = -Math.sin(boostAngleFx), exhaustFxY = Math.cos(boostAngleFx);
          if (particles.length < PARTICLE_LIMIT) {
            // [v324] 白娘子（白蛇）皮肤的专属白色云雾已删除 —— 用户实测云雾会涌到头部上方
            //   （发射点跟玩家姿态方向走，倒挂/贴墙时正好落在头顶），观感像「头部出现白雾」。
            //   现在所有皮肤统一走下面的通用粒子路径；render 侧的 soft 柔雾渲染分支保留兜底，
            //   但全工程已无 soft 发射源（验收 _verify_v324_no_snake_cloud.js 固化）。
            particles.push({
              x: player.x + exhaustFxX * (player.r * 0.72), y: player.y + exhaustFxY * (player.r * 0.72),
              vx: exhaustFxX * (100 + Math.random() * 115) + (Math.random() - 0.5) * 42,
              vy: exhaustFxY * (100 + Math.random() * 115) + (Math.random() - 0.5) * 42,
              age: 0, life: 0.32 + Math.random() * 0.22,
              r: 4 + Math.random() * 7, confetti: false,
              color: Math.random() < 0.5 ? '#a9d66f' : '#d7c77b', rot: 0
            });
          }
        }
      }
      if (runStats.comboTimer > 0) {
        runStats.comboTimer = Math.max(0, runStats.comboTimer - dt);
        if (runStats.comboTimer <= 0) { runStats.combo = 0; runStats.multiplier = 1; }
      }
      player.attachSnapTimer = Math.max(0, player.attachSnapTimer-dt);
      screenShake = Math.max(0, screenShake-dt*1.6);
      var gameplayWalls = runtimeLevel.walls;
      for (var wallIndex = 0; wallIndex < gameplayWalls.length; wallIndex++) {
        var wall = gameplayWalls[wallIndex];
        if (!wall || !wall.spring) continue;
        if (wall.disappearTimer > 0) {
          wall.disappearTimer = Math.max(0, wall.disappearTimer - dt);
          if (wall.disappearTimer <= 0) wall.removed = true;
        }
        var sx = Number(wall.springAnim) || 0, sv = Number(wall.springAnimVelocity) || 0;
        if (Math.abs(sx) > 0.002 || Math.abs(sv) > 0.002) {
          sv += (-72 * sx - 10 * sv) * dt;
          sx += sv * dt;
          wall.springAnim = sx; wall.springAnimVelocity = sv;
        } else { wall.springAnim = 0; wall.springAnimVelocity = 0; }
      }
      if (player.pressOpenTimer > 0) {
        player.pressOpenTimer = Math.max(0, player.pressOpenTimer-dt);
        if (player.pressOpenTimer <= 0 && pointerHeld && player.attachIndex === null) attachTongue(player.pendingAttachIndex);
      }
      if (player.attachIndex !== null) {
        var a = runtimeLevel.anchors[player.attachIndex];
        if (!a) { player.attachIndex = null; }
        else {
          var dx=player.x-a.x, dy=player.y-a.y, d=Math.hypot(dx,dy)||0.001;
          var nx=dx/d, ny=dy/d, over=d-player.ropeLength;
          player.attachHoldTime += dt;
          // 小青·超级贪吃：一旦挂在锚点开始晃荡，就持续晃荡到玩家放手为止，
          // 中途不再伸舌去够食物（同一时刻只保留一根舌头 = 这根锚点绳）。
          resetGreedyShot();
          var snapPull = 0;
          if (player.attachHoldTime > ATTACH_SHORTEN_DELAY) {
            snapPull = (player.attachSnapTimer>0 && player.attachSnapDuration>0) ? Math.sin((1-(player.attachSnapTimer/player.attachSnapDuration))*Math.PI)*20 : 0;
            player.ropeLength = Math.max(54, player.ropeLength-(26+snapPull)*motionDt);
          }
          if (over > 0) { player.x -= nx*over; player.y -= ny*over; }
          var rv = player.vx*nx+player.vy*ny; if (rv>0) { player.vx -= rv*nx; player.vy -= rv*ny; }
          var tx=-ny, ty=nx, tang=player.vx*tx+player.vy*ty;
          player.vx += tx*tang*0.002+36*dt; player.vy += ty*tang*0.002; player.mouthOpen = 1;
          var verticalDeviation = Math.asin(clamp(Math.abs(dx) / d, 0, 1));
          // 规则：舌头在 ±25° 范围内（接近竖直向下，0°=垂直）长按超过 3 秒 → 自动失效
          if (pointerHeld && verticalDeviation <= TONGUE_FAIL_ANGLE && canTongueFailRule()) {
            player.tongueFailTimer += dt;
            if (player.tongueFailTimer >= tongueFailSeconds()) {
              if (isBatSkinActive()) performBatVerticalRebound(a);
              else releaseVerticalTongue(a);
              noteTutorialTongueFail();
              return;
            }
          } else player.tongueFailTimer = 0;
        }
      } else {
        player.verticalTongueTimer = 0; player.mouthOpen = Math.max(0, player.mouthOpen-dt*8);
        // 小青·超级贪吃：没挂锚点时，长按会朝「更近的那个 —— 食物或锚点」伸舌。
        if (pointerHeld && greedyTongueActive()) updateGreedyTongue(dt);
        else resetGreedyShot();
      }
      if (isNaN(player.x) || isNaN(player.y) || isNaN(player.vx) || isNaN(player.vy)) {
        player.x = runtimeLevel.start.x; player.y = runtimeLevel.start.y;
        player.vx = 170; player.vy = 10; player.attachIndex = null;
      }
      var playerInWater = isUnderwaterAt(player.y);
      var gravityScale = playerInWater ? Math.max(0.05, Number(runtimeLevel.gravityScale) || 0.38) : 1;
      player.vy += GRAVITY * gravityScale * dt; player.vx += 7 * dt; player.vx *= 0.999;
      if (playerInWater) {
        var waterScale = clamp(Number(runtimeLevel.waterVelocityScale) || 0.991, 0.80, 0.9999);
        var waterDrag = Math.pow(waterScale, dt * 60);
        player.vx *= waterDrag; player.vy *= waterDrag;
      }
      // 蝠侠·滑翔：仅由「连击两次」触发（第1下没挂到锚点、第2下长按启动 2.5s）。
      // 内部会扣回本帧重力，改为「往前飞 + 5° 微微下降」；松手或到点自动恢复。
      updateBatGlide(dt, motionDt);
      player.x += player.vx*motionDt; player.y += player.vy*motionDt;
      if (player.x < player.r) { player.x=player.r; player.vx=Math.abs(player.vx)*0.75; markHit(1, 0, 0.92); triggerHaptic('medium'); }
      if (player.y + player.r > runtimeLevel.height) {
        player.y = runtimeLevel.height - player.r;
        player.vy = 0;
        centerCameraOnPlayer(1.0, true);
        requestDeathOrSkill('ground');
        return;
      }
      // 白娘子·水漫金山：被喷泉托举上升的这段路上无视所有障碍物。
      if (!isFloodRising()) {
        var nearbyWalls = querySpatial('walls', player.x - player.r - 96, player.x + player.r + 96, spatialWallsQuery);
        for (var collideWallIndex = 0; collideWallIndex < nearbyWalls.length; collideWallIndex++) collideWall(nearbyWalls[collideWallIndex]);
        var nearbyBumpers = querySpatial('bumpers', player.x - player.r - 112, player.x + player.r + 112, spatialBumpersQuery);
        for (var bumperIndex = 0; bumperIndex < nearbyBumpers.length; bumperIndex++) collideBumper(nearbyBumpers[bumperIndex]);
      }
      updateCrows(dt);
      var mouth = getMouthWorld(), attachAnchor = player.attachIndex !== null ? runtimeLevel.anchors[player.attachIndex] : null;
      var foodWaveTime = nowSec() * 4;
      // 拾取半径：保留统一入口（2026-10-01 起无皮肤再改写它，恒为 0），空间查询范围随之计算。
      var pickupBonus = foodPickupBonus();
      // 2026-12-07 广州关食物放大 1.32 倍：拾取半径 / 预筛范围 / 锚点线段判定同步缩放，避免「看着碰到却吃不到」。
      var foodScale = foodHitScale();
      var foodMinX = player.x - player.r - 28 * foodScale - pickupBonus, foodMaxX = player.x + player.r + 28 * foodScale + pickupBonus;
      if (attachAnchor) { foodMinX = Math.min(foodMinX, mouth.x, attachAnchor.x) - 24; foodMaxX = Math.max(foodMaxX, mouth.x, attachAnchor.x) + 24; }
      var gameplayFoods = querySpatial('foods', foodMinX, foodMaxX, spatialFoodsQuery);
      // 薯王·黄金番薯磁力吸附（被动能力）：在拾取循环前先把它吸过来，本帧即可被收掉
      updatePotatoMagnet(motionDt);
      for (var foodIndex = 0; foodIndex < gameplayFoods.length; foodIndex++) {
        var food = gameplayFoods[foodIndex];
        if (food.collected) continue;
        var fy = food.y + Math.sin(foodWaveTime + food.x * 0.01) * 4;
        var hit = dist(player.x, player.y, food.x, fy) < player.r + 30 * foodScale + pickupBonus;
        if (!hit && attachAnchor) hit = segmentPointDistance(mouth.x, mouth.y, attachAnchor.x, attachAnchor.y, food.x, fy) < 32 * foodScale + pickupBonus;
        if (hit) collectFood(food);
      }
      var frameDistance = Math.hypot(player.x - prevPlayerX, player.y - prevPlayerY);
      if (isFinite(frameDistance)) runStats.stageFlightDistance += Math.min(frameDistance, 120);
      runStats.stageFlightScore = Math.max(0, Math.floor(runStats.stageFlightDistance * 0.1 / 3));
      // —————— [v313] 卡死自愈：被左右两堵墙夹住且完全动不了 → 给一次向上的脱困冲量 ——————
      // 只在「位移≈0 + 速度≈0 + 左右同时贴墙」三条同时成立时累计，0.5s 后弹一次（冷却 0.9s 防抖）。
      // 不用画面文案提示，玩家只会看到角色自己蹦出来。
      var escapeSpeed = Math.hypot(Number(player.vx) || 0, Number(player.vy) || 0);
      if (player.escapeCooldown > 0) player.escapeCooldown = Math.max(0, player.escapeCooldown - dt);
      if (player.attachIndex === null && !isPotatoPhaseActive() && !isFloodRising() &&
          frameDistance < 0.5 && escapeSpeed < 26 && playerPinnedByWalls()) {
        player.escapeTimer = (Number(player.escapeTimer) || 0) + dt;
      } else {
        player.escapeTimer = 0;
      }
      if (player.escapeTimer >= 0.5 && player.escapeCooldown <= 0) {
        player.escapeTimer = 0;
        player.escapeCooldown = 0.9;
        player.vy = -780;
        player.vx = Math.max(0, Number(player.vx) || 0) + 220;
        markHit(0, -1, 0.9);
        for (var escapeP = 0; escapeP < 10; escapeP++) spawnParticle(player.x, player.y + player.r * 0.6, 0, false, '#ffe9a8');
        playCollisionSound('bumper', 0.7);
        triggerHaptic('light');
      }
      if (portalState.active && !portalState.triggered && portalState.spawnTimer >= PORTAL_SPAWN_SECONDS * 0.78) {
        var portalScale = easeOutCubic(clamp(portalState.spawnTimer / PORTAL_SPAWN_SECONDS, 0, 1));
        var portalScreenX = portalState.x - cameraX;
        var portalFrame = portalFrameForScreenX(portalScreenX);
        var frameRatio = PORTAL_FRAME_WIDTH_RATIOS[Math.min(PORTAL_FRAME_WIDTH_RATIOS.length - 1, portalFrame)] || 1;
        var portalRx = Math.max(25, (Number(portalState.halfWidth) || PORTAL_HALF_WIDTH) * portalScale * 0.76 * frameRatio);
        var portalRy = Math.max(42, (Number(portalState.halfHeight) || PORTAL_HALF_HEIGHT) * portalScale * 0.58);
        var pdx = (player.x - portalState.x) / portalRx;
        var pdy = (player.y - portalState.y) / portalRy;
        if (pdx * pdx + pdy * pdy <= 1) { beginPortalTravel(); return; }
      }
      if (player.x + player.r >= runtimeLevel.finish.x) {
        if (isTutorialStage() && !tutorialStageReadyForFinish()) {
          player.x = runtimeLevel.finish.x - player.r - 8;
          player.vx = -Math.max(120, Math.abs(player.vx) * 0.42);
          if (tutorialFlow.finishPromptTimer <= 0 && tutorialFlow.finishNoticeTimer <= 0) showTutorialFinishBlockedPrompt();
          return;
        }
        finishRun(); return;
      }
      if (player.y - player.r > runtimeLevel.height + 40) { requestDeathOrSkill('fall'); return; }
      player.faceDir = player.vx >= -12 ? 1 : -1;
      if (player.attachIndex !== null) {
        var a2 = runtimeLevel.anchors[player.attachIndex];
        if (a2) { var ta = directionAngle(a2.x-player.x, a2.y-player.y); player.angle = normalizeAngle(player.angle + shortestAngleDelta(player.angle, ta)*0.34); player.spin *= 0.90; }
        else { player.attachIndex = null; }
      } else {
        var ts = clamp(Math.abs((player.vx - player.vy*0.16)/260), 1.6, 3.2);
        player.spin = lerp(player.spin, ts, 0.055); player.angle = normalizeAngle(player.angle + player.spin*motionDt);
      }
      var sp = Math.hypot(player.vx, player.vy);
      if (sp > 760 && nowSec()-audioState.lastWoohoo > 1.9) { audioState.lastWoohoo = nowSec(); sayVoice('呜呼'); }
      if (!runtimeLevel.isTutorial && player.y < 0) {
        var now = nowSec();
        if (!player.topEdgeSweetPotatoAt || now - player.topEdgeSweetPotatoAt >= 2.0) {
          player.topEdgeSweetPotatoAt = now;
          // [v225] 与局内拾取共用「每局 1 颗」额度（runPotatoGrants）；额度用完后不再飘字，避免误以为又到账。
          //   仍然每 2 秒最多触发一次判定（1/3 概率），但不再单独计数、不再额外发番薯。
          if (Math.random() < (1/3) && Math.max(0, Number(goldenSkillState.runPotatoGrants) || 0) < 1) {
            goldenSkillState.topEdgeGrants = Math.max(0, Number(goldenSkillState.topEdgeGrants) || 0) + 1;
            goldenSkillState.runPotatoGrants = Math.max(0, Number(goldenSkillState.runPotatoGrants) || 0) + 1;
            earnGoldenPotato('出框奖励', true);
            floatingTexts.push({
              x: player.x, y: 24, value: 1, label: '黄金番薯', age: 0, life: 1.6,
              customText: '✦ 出框奖励：黄金番薯 +1'
            });
            triggerHaptic('medium');
          }
        }
      }
    }

    function update(dt) {
      if (uiPressTimer > 0) {
        uiPressTimer = Math.max(0, uiPressTimer-dt);
        if (uiPressTimer === 0 && pendingUiAction) { var action = pendingUiAction; pendingUiAction = null; uiPressVisual = ''; action(); }
      }
      // 黄金番薯同步完成、且用户此前点过「开始」但被延后弹窗 → 补弹一次（显示同步后正确余额）。
      if (giftReady && giftPendingStatusPopup && !dailyLoginPopup.active) {
        giftPendingStatusPopup = false;
        showMenuPlayStatusPopup();
      }
      // [v164] 暂停保存按钮：云结果到达且「保存中...」停满 1s 才切完成态；8s 回调丢失仍强制放行。
      if (pauseSaveHomeArmed && pauseSaveHomeSaving && !pauseSaveHomeSaveDone) {
        var elapsedSave = nowMs() - pauseSaveHomeArmedAt;
        if (pauseSaveHomeCloudDone && elapsedSave >= PAUSE_SAVE_HOME_MIN_SAVING_MS) {
          pauseSaveHomeFinishSave(pauseSaveHomeCloudOk);
        } else if (elapsedSave >= PAUSE_SAVE_HOME_DONE_TIMEOUT_MS) {
          // [v305] 连内层 8s 看门狗都没回话（通道被整个吞掉）。本地那份早已同步落盘、
          //   云端是幂等覆盖写，这里按「已保存」收尾并把快照挂进后台补发队列，
          //   绝不把「没回包」当成「没存好」报给玩家。
          pauseSaveHomeCloudDone = true;
          pauseSaveHomeCloudOk = true;
          try {
            if (!pendingProgressSave) { pendingProgressSave = buildProgressSnapshotForCloud(); schedulePendingProgressSave(1500); }
          } catch (eOuterPend) {}
          pauseSaveHomeFinishSave(true);
        }
      }
      if (leaderboardOpen) updateLeaderboardAutoScroll(dt);
      updateSkinWheel(dt);
      updateJieqi(dt);
      if (scene === 'menu' && jieqiHintActive) jieqiHintT += dt;
      if (scene === 'menu' && dailyLoginPopup.active) {
        dailyLoginPopup.timer = Math.max(0, Number(dailyLoginPopup.timer) - dt);
        if (dailyLoginPopup.timer <= 0) {
          dismissMenuPlayStatusPopup(true);
        }
      }
      updateExternalAudioWatchdog();
      updateCrowWarning(dt);
      if (scene === 'loading') {
        // 只有加载动作资源真正可用后才从第 0 帧起计时，确保用户能完整看到一遍。
        if (!loadingState.animationStarted) {
          var warmupReady = !!(warmupSprite && warmupSprite.ready && warmupSprite.image);
          // 只在指定精灵图解码完成后从第 0 帧开始；载入失败由启动层重试，绝不使用替代动作。
          if (warmupReady) {
            loadingState.animationStarted = true;
            loadingState.startedAtMs = nowMs();
            loadingState.timer = 0;
          }
        } else {
          loadingState.timer = Math.max(0, (nowMs() - loadingState.startedAtMs) / 1000);
        }
        loadingState.progress = Math.max(loadingState.progress, Math.min(1, startupResourceProgress()));
        var animationComplete = loadingState.animationStarted && loadingState.timer >= loadingState.duration;
        var warmupStillReady = !!(warmupSprite && warmupSprite.ready && warmupSprite.image);
        if (loadingState.progress >= 1 && animationComplete && warmupStillReady) {
          // 先绘制一帧 100% 和动作末帧，下一帧记录已加载状态并进入首页。
          if (loadingState.completeFrameShown) {
            if (!loadingCompleteSaved) {
              loadingCompleteSaved = true;   // [v233] 只写一次，后续帧不再同步落盘
              try { wx.setStorageSync(loadingCompleteKey, 1); } catch (ignoreLoadingCacheSave) {}
            }
            if (!bootReviveResumePending) setScene('menu');
          } else loadingState.completeFrameShown = true;
        }
        return;
      }
      if (!player && scene !== 'menu') player = makePlayer();
      // 眨眼计时独立于物理旋转：暂停、复活弹窗或技能界面都不会把半闭眼状态冻结。
      if (player) updateCurlBlink(dt);
      if (rewardDialog.active) {
        syncRewardDialogAvailability();
        if (rewardDialog.cooldownUntil > 0 && nowMs() >= rewardDialog.cooldownUntil && !rewardDialog.claimed) {
          grantCooldownRevive();
          return;
        }
        if (rewardDialog.mode === 'play' && !rewardDialog.busy && (economyState.dailyPlays + economyState.recoveredPlay) > 0) {
          var recoveredStage = rewardDialog.stageToLoad;
          var recoveredReset = rewardDialog.resetSession;
          closeRewardDialog();
          if (consumePlayEnergy()) beginFormalPlay(recoveredStage, recoveredReset);
          return;
        }
        return;
      }
      // 全局冷却到期检测：即使弹窗关闭/在首页，冷却到时间也自动复活
      if (rewardDialog.cooldownUntil > 0 && nowMs() >= rewardDialog.cooldownUntil && !rewardDialog.claimed) {
        // 更新 cooldownText 为最终状态
        rewardDialog.cooldownText = '';
        grantCooldownRevive();
        return;
      }
      if (scene === 'playing') {
        var tutorialBlocked = false;
        if (isTutorialStage() && (tutorialFlow.phase === 'intro' || tutorialFlow.phase === 'check' || tutorialFlow.finishPromptTimer > 0)) tutorialBlocked = updateTutorialFlow(dt);
        if (!tutorialBlocked) {
          updatePortal(dt);
          if (scene === 'playing' && !portalState.entryActive) stepGameplay(dt);
          if (scene === 'playing' && isTutorialStage()) updateTutorialFlow(dt);
        }
        if (isTutorialStage() && tutorialInputSeen && tutorialHintTimer > 0) tutorialHintTimer = Math.max(0, tutorialHintTimer-dt);
      }
      else if (scene === 'golden_skill') {
        player.animTime += dt * 0.25;
        if (!goldenSkillState.countdownLocked) {
          goldenSkillState.timer = Math.max(0, goldenSkillState.timer - dt);
          if (goldenSkillState.timer <= 0) resolveGoldenSkillSelection('none');
        }
      }
      else if (scene === 'golden_skill_ad') { player.animTime += dt * 0.15; }
      else if (scene === 'editor') {}
      else if (scene === 'portal_preview') {
        if (!portalPreviewState.paused) portalPreviewState.timer += dt * Math.max(0.05, Number(portalPreviewState.speed) || 1);
        var previewTotal = Math.max(0.1, portalPreviewState.travelDuration) + Math.max(0.1, portalPreviewState.whiteDuration);
        if (portalPreviewState.timer >= previewTotal) portalPreviewState.timer %= previewTotal;
      }
      else if (scene === 'tutorial_comic') {
        tutorialComicState.pageTimer += dt;
        if (tutorialComicState.pageTimer >= Math.max(0.1, Number(tutorialComicState.autoAdvanceSeconds) || 5)) {
          advanceTutorialComicPage(false);
        }
      }
      else if (scene === 'paused') {}
      else if (scene === 'unlock_gate') {
        if (unlockGateState.celebrating) updateUnlockGateCelebration(dt);
        updateUnlockGateWheel(dt);
      }
      else if (scene === 'portal_transition') {
        portalTransitionState.timer += dt;
        // [v317] 时长按 state 取，不再写死全局常量 —— 换轮白幕要停留 ROUND_ADVANCE_WHITE_SECONDS 秒。
        var portalTravelSec = Math.max(0.1, Number(portalTransitionState.travelDuration) || PORTAL_TRAVEL_SECONDS);
        var portalWhiteSec = Math.max(0.1, Number(portalTransitionState.whiteDuration) || PORTAL_WHITE_SECONDS);
        if (!portalTransitionState.whiteStarted && portalTransitionState.timer >= portalTravelSec) {
          portalTransitionState.whiteStarted = true;
          stopPortalTransitSound();
          playPortalArrivalSound();
          triggerHaptic('light', true);
        }
        if (portalTransitionState.timer >= portalTravelSec + portalWhiteSec) completePortalTransition();
      }
      else if (scene === 'death') {
        player.animTime += dt;
        if (!leaderboardOpen) deathTimer += dt;
        if (!deathLeaderboardShown && deathTimer >= 3.0) {
          deathLeaderboardShown = true;
          openLeaderboardAtPlayer(false, 'friend');
        }
      }
      else if (scene === 'game_over') {
        player.animTime += dt;
        gameOverState.timer += dt;
        if (!gameOverState.leaderboardShown && gameOverState.timer >= gameOverState.hold + gameOverState.fade) {
          gameOverState.leaderboardShown = true;
          openLeaderboardAtPlayer(false, 'friend');
        }
      }
      else if (scene === 'soul_departure') {
        player.animTime += dt * 0.35;
        soulState.timer = Math.min(soulState.duration, soulState.timer + dt);
        soulState.particleTimer += dt;
        while (soulState.particleTimer >= 0.10) {
          soulState.particleTimer -= 0.10;
          var progressSoul = soulState.duration > 0 ? soulState.timer / soulState.duration : 1;
          var sy = soulState.y - progressSoul * 150;
          spawnParticle(soulState.x + (Math.random() - 0.5) * 42, sy + 18, 0, false, Math.random() < 0.45 ? '#ffe89a' : '#d9fbff');
        }
        if (soulState.timer >= soulState.duration) offerRewardedRevive();
      }
      else if (scene === 'finish_slowmo') {
        var sdt = dt*0.22; finishState.timer += dt; finishState.confettiTimer += dt;
        player.animTime += sdt; player.vx *= 0.989; player.vy *= 0.972; player.vy += GRAVITY*sdt*0.16;
        player.x += player.vx*sdt; player.y += player.vy*sdt;
        player.angle = normalizeAngle(player.angle + player.spin*sdt);
        finishState.zoom = 1 + easeOutCubic(Math.min(1, finishState.timer/1.0))*1.45;
        while (finishState.confettiTimer > 0.05) { finishState.confettiTimer -= 0.05; for (var i=0;i<3;i++) spawnParticle(player.x+(Math.random()-0.5)*180, player.y-180-Math.random()*60, 0, true, ['#ff6688','#ffd85f','#85f3c0','#8bd8ff'][Math.floor(Math.random()*4)]); }
        if (finishState.timer > 1.35) {
          setScene('score_tally'); finishState.tallyTimer = 0;
          if (runtimeLevel.isTutorial) finishState.tallyComplete = false;
        }
      } else if (scene === 'score_tally') {
        finishState.tallyTimer += dt;
        if (isTutorialStage()) {
          if (finishState.tallyTimer >= 0.55) finishState.tallyComplete = true;
        } else {
        var tallyIntroDelay = 0.64, itemDelay = 0.58, scoreDelay = 0.28, rollDuration = 0.46;
        var items = finishState.scoreItems || [];
        finishState.tallyValues = finishState.tallyValues || [];
        for (var ti = 0; ti < items.length; ti++) {
          // 每一项先播放圆形图标翻入，再开始滚动该项分数。
          var scoreStart = tallyIntroDelay + ti * itemDelay + scoreDelay;
          var localT = clamp((finishState.tallyTimer - scoreStart) / rollDuration, 0, 1);
          finishState.tallyValues[ti] = Math.round(items[ti].value * easeOutCubic(localT));
        }
        finishState.tallyScore = finishState.tallyValues[items.length - 1] || 0;
        finishState.tallyFood = finishState.tallyValues[0] || 0;
        var tallyEndTime = items.length ? (tallyIntroDelay + (items.length - 1) * itemDelay + scoreDelay + rollDuration + 0.18) : 0.8;
        if (finishState.tallyTimer > tallyEndTime) finishState.tallyComplete = true;
        if (finishState.tallyComplete && isFinalFormalStage(stageIndex) && !finishState.roundPortalStarted) {
          finishState.roundPortalTimer = Math.max(0, Number(finishState.roundPortalTimer) || 0) + dt;
          if (finishState.roundPortalTimer >= 0.75) {
            finishState.roundPortalStarted = true;
            launchRoundCompletionPortalTransition();
          }
        }
        }
      }
      updateSpinLoop();
      if (tongueFx.mode !== 'none') {
        tongueFx.timer = Math.max(0, tongueFx.timer-dt);
        if (tongueFx.mode === 'retract' && tongueFx.timer <= 0 && player && player.attachIndex === null) { tongueFx.mode='rebound'; tongueFx.duration=TONGUE_REBOUND_DURATION; tongueFx.timer=TONGUE_REBOUND_DURATION; }
        else if (tongueFx.mode === 'rebound' && tongueFx.timer <= 0) tongueFx.mode = 'none';
        else if (tongueFx.timer <= 0 && player && player.attachIndex === null && player.pressOpenTimer <= 0) tongueFx.mode = 'none';
      }
      updateParticles(dt);
      var floatingWrite = 0;
      for (var floatingIndex = 0; floatingIndex < floatingTexts.length; floatingIndex++) {
        var floatingItem = floatingTexts[floatingIndex];
        floatingItem.age += dt;
        floatingItem.y -= 18 * dt;
        if (floatingItem.age < floatingItem.life) floatingTexts[floatingWrite++] = floatingItem;
      }
      floatingTexts.length = floatingWrite;
    }

    function pointInCircle(px,py,c) { return !!c && dist(px,py,c.x,c.y) <= c.r; }
    function pointInRect(px,py,r) { return !!r && px >= r.x-r.w/2 && px <= r.x+r.w/2 && py >= r.y-r.h/2 && py <= r.y+r.h/2; }
    function pointInHotspot(px, py, hotspot) {
      if (!hotspot) return false;
      if (hotspot.w && hotspot.h) return pointInRect(px, py, hotspot);
      return pointInCircle(px, py, hotspot);
    }
    function skinPanelCloseHit(px, py) {
      if (!skinPanelOpen) return false;
      // 首选渲染层热区；同时保留固定的宽松兜底区域，避免真机首帧热区未刷新或右上系统区域抢触控。
      if (pointInHotspot(px, py, uiHotspots.skinPanelClose)) return true;
      var fallbackX = VIEW_W - 72;
      var fallbackY = 125;
      return Math.hypot(Number(px) - fallbackX, Number(py) - fallbackY) <= 52;
    }
    function sliderValueFromX(px, slider) {
      var x0 = slider.x - slider.w * 0.5;
      return clamp((px - x0) / slider.w, 0, 1);
    }
    function updatePauseSettingsDrag(px) {
      if (scene !== 'paused' || !pauseSettingsDrag) return;
      if (pauseSettingsDrag === 'music' && uiHotspots.pauseMusicSlider) setMusicVolume(sliderValueFromX(px, uiHotspots.pauseMusicSlider));
      else if (pauseSettingsDrag === 'sfx' && uiHotspots.pauseSfxSlider) setSfxVolume(sliderValueFromX(px, uiHotspots.pauseSfxSlider));
    }
    function resumeFromPause() {
      pauseSettingsDrag = '';
      skinPanelOpen = false;
      resetPauseSaveHomeArmed();   // [v144] 离开暂停即取消两步确认
      saveSettings();
      saveSkinState();
      setScene('playing');
    }
    function queueUiAction(visual, action, hapticKind) {
      triggerHaptic(hapticKind || 'light');
      playUiClickSound();
      uiPressVisual = visual || '';
      uiPressTimer = 0.08;
      pendingUiAction = action;
    }
    function resetEditorSecretTap() {
      editorSecretTapCount = 0;
      editorSecretTapStartedAt = 0;
      editorSecretTapLastAt = 0;
    }
    function handleEditorSecretTap(px, py) {
      if (scene === 'loading' || scene === 'editor') {
        resetEditorSecretTap();
        return false;
      }
      // [24节气图鉴] 覆盖层打开期间必须让路：隐藏编辑入口监听区(498..582, 92..176)正好压在
      // 右上角 ✕ 下方，命中即吞点击（return true），导致 ✕「点了没反应」。图鉴开着时直接放行。
      if (jieqiOpened) {
        resetEditorSecretTap();
        return false;
      }
      // 隐藏编辑入口热区：首页/游戏中都可连点开启（用户 2026-12-07 要求首页就能编辑地图）。
      // 区域覆盖右上角整片空地（避开微信胶囊由系统自行拦截），连点 3 次即可显示「编辑地图」按钮。
      var zone = { x: VIEW_W - 140, y: 40, w: 140, h: 150 };
      if (!pointInRect(px, py, zone)) {
        if (editorSecretTapCount && nowMs() - editorSecretTapLastAt > 700) resetEditorSecretTap();
        return false;
      }
      var t = nowMs();
      if (!editorSecretTapCount || t - editorSecretTapLastAt > 700 || t - editorSecretTapStartedAt > 1800) {
        editorSecretTapCount = 1;
        editorSecretTapStartedAt = t;
      } else editorSecretTapCount += 1;
      editorSecretTapLastAt = t;
      if (editorSecretTapCount >= 3) {
        resetEditorSecretTap();
        editorButtonVisible = true;
        triggerHaptic('medium');
        playUiClickSound();
        showToastMessage('地图编辑入口已开启');
      }
      return true;
    }

    function handlePress(px, py) {
      lastInputX = px; lastInputY = py; lastInputAt = nowMs();
      ensureAudio();
      if (scene === 'loading') return;
      if (editorButtonVisible && pointInHotspot(px, py, uiHotspots.editorEnter)) {
        queueUiAction('editor_enter', function() {
          editorButtonVisible = false;
          if (rewardDialog.active && rewardDialog.claimed) continueRewardRevive();
          else if (rewardDialog.active) { closeRewardDialog(); reviveOffer.busy = false; }
          try {
            enterEditor();
          } catch (eEditorOpen) {
            // 首页直接进编辑器若因地图数据未就绪失败，必须让用户看见，不能静默无反应。
            reportCaughtError('enterEditor', eEditorOpen);
            showToastMessage('编辑入口打开失败，请先进一局再试');
          }
        }, 'medium');
        return;
      }
      // 暂停键必须优先于右上角隐藏编辑入口的连点检测。
      // 两个区域原先有重叠，点在暂停键下半部时会被隐藏入口吞掉，表现为偶发无响应。
      var pausePressAllowed = scene === 'paused' || (scene === 'playing' && !portalState.entryActive);
      if (pausePressAllowed && !leaderboardOpen && !rewardDialog.active && pointInHotspot(px, py, uiHotspots.pause)) {
        if (scene === 'playing') queueUiAction('pause', function() { pauseSettingsDrag = ''; setScene('paused'); }, 'light');
        else queueUiAction('play', resumeFromPause, 'light');
        return;
      }
      if (handleEditorSecretTap(px, py)) return;
      if (rewardDialog.active) {
        if (pointInHotspot(px, py, uiHotspots.rewardContinue)) { queueUiAction('reward_continue', function() { handleRewardDialogChoice('continue'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardAd)) { queueUiAction('reward_ad', function() { handleRewardDialogChoice('ad'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardShare)) { queueUiAction('reward_share', function() { handleRewardDialogChoice('share'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardEnergy)) { queueUiAction('reward_energy', function() { handleRewardDialogChoice('energy'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardPotato)) { queueUiAction('reward_potato', function() { handleRewardDialogChoice('potato'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardPotatoShortAd)) { queueUiAction('reward_potato_short_ad', function() { handleRewardDialogChoice('potato_short_ad'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardPotatoLongAd)) { queueUiAction('reward_potato_long_ad', function() { handleRewardDialogChoice('potato_long_ad'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardFreeRevive)) { queueUiAction('reward_free_revive', function() { handleRewardDialogChoice('free_revive'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardCooldown)) { queueUiAction('reward_cooldown', function() { handleRewardDialogChoice('cooldown'); }, 'medium'); return; }
        if (pointInHotspot(px, py, uiHotspots.rewardCancel)) { queueUiAction('reward_cancel', function() { handleRewardDialogChoice('cancel'); }, 'light'); return; }
        return;
      }
      if (scene === 'portal_preview') {
        if (pointInRect(px, py, uiHotspots.portalPreviewExit)) { triggerHaptic('light'); playUiClickSound(); closePortalPreview(); return; }
        if (pointInRect(px, py, uiHotspots.portalPreviewPause)) { triggerHaptic('light'); portalPreviewState.paused = !portalPreviewState.paused; return; }
        if (pointInRect(px, py, uiHotspots.portalPreviewRestart)) { triggerHaptic('light'); portalPreviewState.timer = 0; portalPreviewState.paused = false; return; }
        if (pointInRect(px, py, uiHotspots.portalPreviewSpeed)) { triggerHaptic('light'); cyclePortalPreviewSpeed(); return; }
        if (pointInRect(px, py, uiHotspots.portalPreviewMode)) { triggerHaptic('light'); cyclePortalPreviewMode(); return; }
        return;
      }
      if (scene === 'tutorial_comic') {
        pointerHeld = true;
        if (pointInRect(px, py, uiHotspots.tutorialComicSkip)) {
          triggerHaptic('medium');
          playUiClickSound();
          suppressNextRelease = true;
          startTutorialSequenceFromComic();
        }
        return;
      }
      if (leaderboardOpen) {
        if (pointInCircle(px, py, uiHotspots.leaderboardClose) || pointInHotspot(px, py, uiHotspots.leaderboardReturn)) {
          queueUiAction('leaderboard_return', closeLeaderboard, 'light'); return;
        }
        if (pointInHotspot(px, py, uiHotspots.leaderboardTotalTab)) { queueUiAction('leaderboard_total', function() { switchLeaderboardTab('total'); }, 'light'); return; }
        if (pointInHotspot(px, py, uiHotspots.leaderboardPersonalTab)) { queueUiAction('leaderboard_personal', function() { switchLeaderboardTab('personal'); }, 'light'); return; }
        // 开放数据域仅做后台同步，不再接管排行榜触摸（否则会吞掉拖动导致列表无法滚动）
        beginLeaderboardDrag(px, py);
        return;
      }
      if (scene === 'golden_skill') {
        // 不在按下阶段清除分享复活检查点。
        // 微信“转发成功”原生弹窗的“查看分享页”触摸在部分机型会穿透到小游戏；
        // 若此处清除存档，随后小游戏被重新拉起时就会错误进入首页。
        // 保护存档只在黄金番薯真正发射，或玩家明确放弃技能时清除。
        pointerHeld = true;
        if (!goldenSkillState.gestureActive) {
          goldenSkillState.selected = null;
          goldenSkillState.armed = false;
          goldenSkillState.power = 0;
          goldenSkillState.pullDistance = 0;
          goldenSkillState.uiOffsetX = 0;
          goldenSkillState.uiOffsetY = 0;
          goldenSkillState.dockProgress = 0;
          goldenSkillState.aimStartX = 0;
          goldenSkillState.aimStartY = 0;
          goldenSkillState.aimDragX = 0;
          goldenSkillState.phase = 'ready';
        }
        updateGoldenSkillSelection(px, py);
        if (!goldenSkillState.gestureActive && goldenSkillState.selected !== 'none') pointerHeld = false;
        return;
      }
      if (scene === 'golden_skill_ad') return;
      if (scene === 'editor') {
        if (handleEditorFileDialogPress(px, py)) return;
        // [删除选中·就地删除] 选中物体旁的红色 ✕ 徽标（优先于拖动/其他按钮，命中即删）
        if (pointInCircle(px, py, uiHotspots.editorDeleteInline)) {
          triggerHaptic('medium'); playUiClickSound();
          if (deleteEditorSelection()) showToastMessage('已删除选中');
          return;
        }
        if (pointInRect(px, py, uiHotspots.editorSave)) { triggerHaptic('medium'); playUiClickSound(); openEditorFileDialog(); return; }
        if (pointInRect(px, py, uiHotspots.editorPortalPreview)) { triggerHaptic('medium'); playUiClickSound(); openPortalPreview(); return; }
        if (pointInRect(px, py, uiHotspots.editorDelete)) { triggerHaptic('medium'); deleteEditorSelection(); return; }
        if (pointInRect(px, py, uiHotspots.editorFit)) { triggerHaptic('light'); fitEditorMap(); return; }
        if (pointInRect(px, py, uiHotspots.editorZoomIn)) { triggerHaptic('light'); zoomEditorBy(1.24); return; }
        if (pointInRect(px, py, uiHotspots.editorZoomOut)) { triggerHaptic('light'); zoomEditorBy(1 / 1.24); return; }
        var addButtons = uiHotspots.editorAdd || [];
        for (var abi = 0; abi < addButtons.length; abi++) {
          if (pointInRect(px, py, addButtons[abi])) { triggerHaptic('light'); addEditorItem(addButtons[abi].kind); return; }
        }
        if (pointInHotspot(px, py, uiHotspots.editorJumpMinus)) { adjustEditorJumpStage(-1); return; }
        if (pointInHotspot(px, py, uiHotspots.editorJumpPlus)) { adjustEditorJumpStage(1); return; }
        if (pointInHotspot(px, py, uiHotspots.editorJumpConfirm)) {
          triggerHaptic('medium'); playUiClickSound();
          jumpEditorToSelectedStage();
          return;
        }
        if (pointInRect(px, py, uiHotspots.editorScoreMinus)) { editorAdjustTotalScore(-1000, false); return; }
        if (pointInRect(px, py, uiHotspots.editorScorePlus)) { editorAdjustTotalScore(1000, false); return; }
        if (pointInRect(px, py, uiHotspots.editorScoreReset)) { editorAdjustTotalScore(0, true); return; }
        if (pointInRect(px, py, uiHotspots.editorRoundReset)) { editorResetRound(); return; }
        beginEditorDrag(px, py);
        return;
      }
      if (scene === 'unlock_gate') {
        if (!unlockGateState.unlocked && pointInHotspot(px, py, uiHotspots.unlockGateWheel)) {
          beginUnlockGateWheel(py);
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.unlockGateConfirm)) {
          if (unlockGateState.unlocked) queueUiAction('next', continueToUnlockedStageFromGate, 'medium');
          else {
            // [v155] 确认瞬间锁定选项并捕获目标，避免队列回调前状态再变；旧版只 stop 不锁，偶发回到当前关。
            var lockedIndex = lockUnlockGateWheelSelection();
            var lockedStage = lockedIndex >= 0 ? clampStageIndex(unlockGateState.wheelSelectedStage) : null;
            queueUiAction('play', function() { continueToSelectedStageFromGate(lockedStage); }, 'medium');
          }
        }
        return;
      }
      if (scene === 'portal_transition') return;
      if (scene === 'playing' && portalState.entryActive) return;
      if (scene === 'playing' && isTutorialStage() && tutorialFlow.finishPromptTimer > 0) {
        tutorialFlow.finishPromptTimer = 0; tutorialFlow.finishPromptTask = null;
        triggerHaptic('light'); playUiClickSound();
        return;
      }
      if (scene === 'playing' && isTutorialStage() && tutorialFlow.phase === 'intro') {
        if (pointInHotspot(px, py, uiHotspots.tutorialContinue)) dismissTutorialIntro();
        return;
      }
      if (scene === 'playing' && isTutorialStage() && tutorialFlow.phase === 'check') return;

      if (scene === 'paused') {
        if (skinPanelOpen) {
        // [v327] 购买确认弹窗打开时只认 是/否，吞掉面板其它点击（含关闭按钮）。
        if (skinBuyConfirm.active) {
          if (pointInHotspot(px, py, uiHotspots.skinBuyYes)) { executeSkinBuyAfterConfirm(); return; }
          if (pointInHotspot(px, py, uiHotspots.skinBuyNo)) { triggerHaptic('light'); playUiClickSound(); closeSkinBuyConfirm(); return; }
          return;
        }
          if (skinPanelCloseHit(px, py)) { triggerHaptic('light'); playUiClickSound(); closeSkinPanel(); return; }
          if (pointInHotspot(px, py, uiHotspots.skinWearButton)) { if (skinCelebrate.active) return; equipSelectedSkinFromPanel(); return; }
          // 侧卡/箭头：先记录点击意图，松手时若未发生拖动才翻页 —— 同一片区域既能点、也能跟手拖拽滚轮。
          if (pointInHotspot(px, py, uiHotspots.skinWheelPrev) || pointInHotspot(px, py, uiHotspots.skinWheelLeftCard)) { armSkinWheelTap('prev'); return; }
          if (pointInHotspot(px, py, uiHotspots.skinWheelNext) || pointInHotspot(px, py, uiHotspots.skinWheelRightCard)) { armSkinWheelTap('next'); return; }
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.pauseSkin)) { triggerHaptic('light'); playUiClickSound(); openSkinPanel(); return; }
        if (pointInHotspot(px, py, uiHotspots.pauseMusicToggle)) { triggerHaptic('light'); playUiClickSound(); setMusicOn(!settings.musicOn); return; }
        if (pointInHotspot(px, py, uiHotspots.pauseSfxToggle)) { triggerHaptic('light'); playUiClickSound(); setSfxOn(!settings.sfxOn); return; }
        if (pointInHotspot(px, py, uiHotspots.pauseMusicSlider)) {
          pauseSettingsDrag = 'music';
          setMusicVolume(sliderValueFromX(px, uiHotspots.pauseMusicSlider));
          triggerHaptic('light');
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.pauseSfxSlider)) {
          pauseSettingsDrag = 'sfx';
          setSfxVolume(sliderValueFromX(px, uiHotspots.pauseSfxSlider));
          triggerHaptic('light');
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.pauseTrackPrevious)) { queueUiAction('previous', function() { changeBgmTrack(-1); }, 'light'); return; }
        if (pointInHotspot(px, py, uiHotspots.pauseTrackNext)) { queueUiAction('next', function() { changeBgmTrack(1); }, 'light'); return; }
        if (pointInHotspot(px, py, uiHotspots.pauseLeaderboard)) { openLeaderboardAtPlayer(false, 'friend'); return; }
        // [v144] 回到首页保存进度：两步确认，按钮位置不变。
        //   第一下 = 本地落盘 + 云端上传，按钮就地变「再点一次确认回首页」；
        //   第二下（>400ms 防误触）= 确认正式回首页。中途点「继续游戏」或离开暂停则复位。
        if (pointInHotspot(px, py, uiHotspots.pauseSaveHome)) {
          triggerHaptic('light'); playUiClickSound();
          if (pauseSaveHomeArmed) {
            if (nowMs() - pauseSaveHomeArmedAt < PAUSE_SAVE_HOME_ARM_GUARD_MS) return;
            // [v150] 必须等云端传完（回调或 8s 兜底）才允许确认回首页；上传中再点只提示等待。
            if (!pauseSaveHomeSaveDone) { showToastMessage('正在保存中，请稍候…', 1.6); return; }
            resetPauseSaveHomeArmed();
            returnToMenuFromPause();
            return;
          }
          pauseSaveHomeArmed = true;
          pauseSaveHomeArmedAt = nowMs();
          pauseSaveHomeSaving = true;
          pauseSaveHomeSaveDone = false;
          pauseSaveHomeCloudDone = false; // [v164] 云结果独立记录；按钮文案至少显示 1s「保存中...」
          pauseSaveHomeCloudOk = false;
          pauseSaveHomeFailed = false; // [v305] 重新点＝重新保存
          // [v164] 第一拍先弹「保存中...」：用户 0ms 见到反馈，绝不会以为挂机；
          //   抓整局续玩档 + 云端上传都放到提示之后，后台慢慢跑。
          showToastMessage('保存中...', 8.0);
          // [v151] 保存当前整局（命/关卡/分数/位置），回来点 PLAY 直接续玩，不重复扣游戏机会。
          // [v305] 续玩档只是附赠品：它内部要深拷贝整局状态（clone=JSON 序列化），
          //   一旦遇到循环引用/超大对象就会抛异常，把后面的云端保存整个打断 ——
          //   线上「没存好」正是这条：云调用根本没发出去（云端日志里一条 save_progress 都没有）。
          //   这里彻底隔开：续玩档存不进去也绝不影响存档。
          try { capturePauseResumeCheckpoint(); } catch (ePauseCp) { try { reportCaughtError('pause-cp', ePauseCp); } catch (ePauseCpLog) {} }
          saveProgressToCloud(function (ok) {
            // [v160] 云端回调只登记结果；「保存完成」由最小显示时间 + update 统一切换，秒回也不闪没。
            if (pauseSaveHomeArmed) {
              pauseSaveHomeCloudDone = true;
              pauseSaveHomeCloudOk = !!ok;
              pauseSaveHomeFinishSave(!!ok);
            }
          });   // 本地先落盘，云端异步上传
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.pauseContinue)) { queueUiAction('play', resumeFromPause, 'medium'); return; }
        return;
      }
      if (scene === 'menu') {
        // [24节气图鉴] 覆盖层打开时吞掉所有点击。规则（用户 2026-12-07 / 12-08 定案）：
        //   · 右上角 ✕ ＝ 唯一退出方式（任何阶段，含对话框打开时）；
        //   · 打开过程中（飞入/翻牌/展示，含首次跑马灯）点一下 ＝ 快进到 24 张全开；
        //   · 已经全开的网格上：点**彩色**卡＝放大，点**黑白**卡＝问「愿意花 10 颗番薯解锁吗？」，
        //     点空白＝什么都不做；看大图时快按＝收回网格、长按＝存相册（黑白卡存黑白版）；
        //   · 解锁对话框打开时独占输入（是/否 → 二次确认 → 真扣番薯）。
        if (jieqiOpened) {
          // 右上角 ✕ 最高优先级：core 固定热区，任何阶段（含过渡/放大相片/美食相册）都先判定，确保一定关得掉。
          if (jieqiCloseHitNow(px, py)) {
            triggerHaptic('light'); playUiClickSound();
            jieqiUnlockReset();
            jieqiBeginClose(); return;
          }
          // [v185] 解锁对话框必须比美食相册先吃点击：旧版这段排在相册分支后面，
          //   只要 jieqiFood.pageT>=0.55（滑到相册页），点的「是/确认」会被相册当卡片点击吞掉 → 看着像卡住。
          if (jieqiUnlockDlg.active) {
            var uHit = jieqiUnlockHit(px, py);
            if (!uHit) return;
            // [v203] 先改状态、再播反馈：震动/音效在个别机型抛错时，也绝不能让「否」失效。
            // [v222] 「处理中…」期间这一个按钮不是「关闭」而是进度指示：点了不关弹窗、也不触发任何事务，
            //   只补踢一下云端任务泵（自愈），等待态一定在有限时间内给结论后才变回可关闭。
            var jobBusyBtn = (jieqiUnlockDlg.step === 3 && jieqiUnlockDlg.busy
              && (jieqiUnlockDlg.code === 'ad_pending' || jieqiUnlockDlg.code === 'reconcile_pending'
                || jieqiUnlockDlg.code === 'timeout' || jieqiUnlockDlg.code === 'unlocking'));
            if (jobBusyBtn) {
              try { jieqiJobKick(); } catch (eKickTap) {}
              try { triggerHaptic('light'); } catch (eHapBusyTap) {}
              return;
            }
            if (uHit === 'no' || uHit === 'ok') { jieqiUnlockDismiss(uHit); }    // 否/取消/关闭 → 一次退干净
            // [v207] 余额不足的「知道了」走关闭，不再对账；只有结果未知才重试对账。
            // [v210] 余额不足时右按钮=「是·看广告」：点它播 30 秒广告 → 看完 +1 颗（可无限次）。
            else if (uHit === 'retry') {
              // [v225] 恢复「番薯不足 → 看广告 +1」（用户定案：分享不够实在，看广告更直接）。
              //   播放期间 busy=true → 按钮显示「处理中…」；看完同一帧乐观入账 +1 并出「到账成功」动画。
              if (jieqiUnlockDlg.step === 3 && jieqiUnlockDlg.code === 'insufficient') {
                // [v326] 每日 10 次上限（本地预检，权威在服务端）：超限不拉广告，收弹窗给结论。
                if (jieqiAdDailyRemaining() <= 0) {
                  jieqiUnlockDismiss('ok');
                  showToastMessage('今日广告换番薯已达上限（10/10），明天再来', 2.6);
                  return;
                }
                jieqiUnlockDlg.busy = true;                                        // 防连点：广告播放期间锁住
                try { jieqiAdPrewarm(); } catch (ePrewarm) {}                      // 只备料（幂等 ID / 通道预热），不发送
                jieqiAdGrantPotato(function (ok) { if (!ok && jieqiUnlockDlg.active) jieqiUnlockDlg.busy = false; });
              }
              else if (jieqiUnlockDlg.step === 3 && jieqiUnlockDlg.code === 'ad_pending') {
                jieqiUnlockDlg.busy = true;                                        // 广告已看完：只重试到账，绝不重播广告
                jieqiAdGrantRetryPending();
              }
              else jieqiUnlockRetry();                                             // [v185] 先对账再重试，不直接扣费
            }
            else if (uHit === 'yes') {
              if (jieqiUnlockDlg.step === 1) {
                // [v219] 余额闸门：本地不够就直接给「番薯不足 + 看广告」结论，绝不进「再确认一次」
                //   让玩家白点一次再等 5 秒（现场：7 颗却出现「将花费 10 颗」的确认页）。
                var askBank = jieqiUnlockBank();
                if (!devFreshMode() && askBank < JIEQI_UNLOCK_COST) {
                  jieqiUnlockDlg.step = 3;
                  jieqiUnlockDlg.code = 'insufficient';
                  jieqiUnlockDlg.err = '番薯不足，还差 ' + (JIEQI_UNLOCK_COST - askBank) + ' 颗';
                  jieqiUnlockDlg.detail = '当前 ' + askBank + ' 颗 · 解锁需要 ' + JIEQI_UNLOCK_COST + ' 颗';
                  jieqiUnlockDlg.bank = askBank;
                  jieqiUnlockDlg.busy = false;
                  // 后台用只读快照校准一次真实余额（不阻塞界面），避免本地缓存偏旧误判。
                  try {
                    jieqiRefreshOwnedFromCloud(function () {
                      if (jieqiUnlockDlg.active && jieqiUnlockDlg.code === 'insufficient') jieqiUnlockDlg.bank = jieqiUnlockBank();
                    });
                  } catch (eAskSync) {}
                } else {
                  jieqiUnlockDlg.step = 2;            // 是 → 二次确认
                }
              }
              else if (jieqiUnlockDlg.step === 2) jieqiUnlockConfirmStep();      // 确认 → 真扣番薯
            }
            try { triggerHaptic('light'); playUiClickSound(); } catch (eUnlockTapFx) {}
            return;
          }
          // [v115] 美食相册：记录按下点，抬起时决定放大/缩小；拖动由 onTouchMove 处理。
          // [v169] 过渡期 pageT 0.55~0.999 节气卡仍可见时，让给节气分支（弹相片/解锁窗），别吞。
          // [v263] 取消 pageT>=0.55 门槛：只要点落在已露出的相册卡上就吃点击（长卷过渡期卡片一出现即可点、飞入画面中央）；
          //   jieqiFoodHit 命中坐标已含过渡偏移，点不到卡自然返回 -1 落到下面的节气分支。仍让位给仍可见的节气卡。
          if (jieqiFood.active && jieqiPhase === 'viewGrid'
            && !jieqiGridCardVisibleHit(px, py)) {  // [v118/v169/v263] 可见节气卡仍走卡片判定，其余交给相册命中
            var _tapIdx = jieqiFoodHit(px, py);
            jieqiPhotoTapArmedAt = nowMs();
            jieqiPhotoTapIdx = _tapIdx;
            return;
          }
          // 还没全开（enter/reveal/sweep/focus/hold/gridIn）→ 任何点按都快进到 24 张全开，绝不收回。
          if (jieqiFastForwardGrid()) {
            triggerHaptic('light'); playUiClickSound();
            return;
          }
          triggerHaptic('light');
          playUiClickSound();
          if (jieqiMode === 'view') {
            if (jieqiSelected >= 0) {
              // 相片打开时按下不立即收起：抬起时按时长判定——快按(<650ms)=收回相片、长按(≥650ms)=保存到相册。
              if (jieqiPhase === 'viewPhoto' || jieqiPhase === 'viewPhotoIn') {
                jieqiPhotoTapArmedAt = nowMs();
                jieqiPhotoTapIdx = jieqiSelected;
              }
              return;
            }
            if (jieqiPhase === 'viewGrid') {
              // [v154] 网格里：点卡片＝弹相片 / 黑白卡问 10 颗番薯解锁（快按<650ms），长按＝存相册；
              //   点空白＝第三下，开始缓慢下滑看美食相册。退出仍只靠右上角 ✕。
              var jHit = jieqiHitCell(px, py + (jieqiFood.active ? jieqiFood.pageT * VIEW_H : 0));  // [v118] 节气页已上移
              if (jHit >= 0) {
                jieqiPhotoTapArmedAt = nowMs();
                jieqiPhotoTapIdx = jHit;
              } else if (!jieqiFood.active && jieqiAutoTourBegin(false)) {
                // [v154] 点空白启动下滑导览，抬起不再当作卡片点击
              }
              return;
            }
            // 收放相片的过渡里也不做退出，避免误触把整页关掉。
            return;
          }
          // 兜底：能走到这里的只可能是「已经全开/正在看大图」（上面已各自 return），
          // 图鉴打开期间不做任何「点一下就把整页关掉」的动作——退出只留右上角 ✕。
          return;
        }
        // [2026-11-16] 现场扫码获得弹窗优先级最高：任意点击推进到下一张，最后一张后关闭。
        //   用 venueRewardVisible() 而不是 active：立绘还在解码、弹窗尚未画出来时不拦截点击。
        if (venueRewardVisible()) {
          triggerHaptic('light');
          playUiClickSound();
          if (venueReward.index + 1 < venueReward.skins.length) venueReward.index++;
          else dismissVenueReward();
          return;
        }
        // PLAY 状态弹窗可再次点击任意位置立即关闭，不强制等待 1 秒。
        if (dailyLoginPopup.active) {
          triggerHaptic('light');
          playUiClickSound();
          dismissMenuPlayStatusPopup(true);
          return;
        }
        if (skinPanelOpen) {
        // [v327] 购买确认弹窗打开时只认 是/否，吞掉面板其它点击（含关闭按钮）。
        if (skinBuyConfirm.active) {
          if (pointInHotspot(px, py, uiHotspots.skinBuyYes)) { executeSkinBuyAfterConfirm(); return; }
          if (pointInHotspot(px, py, uiHotspots.skinBuyNo)) { triggerHaptic('light'); playUiClickSound(); closeSkinBuyConfirm(); return; }
          return;
        }
          if (skinPanelCloseHit(px, py)) { triggerHaptic('light'); playUiClickSound(); closeSkinPanel(); return; }
          if (pointInHotspot(px, py, uiHotspots.skinWearButton)) { if (skinCelebrate.active) return; equipSelectedSkinFromPanel(); return; }
          // 侧卡/箭头：先记录点击意图，松手时若未发生拖动才翻页 —— 同一片区域既能点、也能跟手拖拽滚轮。
          if (pointInHotspot(px, py, uiHotspots.skinWheelPrev) || pointInHotspot(px, py, uiHotspots.skinWheelLeftCard)) { armSkinWheelTap('prev'); return; }
          if (pointInHotspot(px, py, uiHotspots.skinWheelNext) || pointInHotspot(px, py, uiHotspots.skinWheelRightCard)) { armSkinWheelTap('next'); return; }
          return;
        }
        if (stageSelectOpen) {
          if (pointInHotspot(px, py, uiHotspots.stageSelectClose)) { triggerHaptic('light'); playUiClickSound(); closeStageSelect(); return; }
          if (pointInHotspot(px, py, uiHotspots.stageSelectPrev)) { adjustStageSelect(-1); return; }
          if (pointInHotspot(px, py, uiHotspots.stageSelectNext)) { adjustStageSelect(1); return; }
          if (pointInHotspot(px, py, uiHotspots.stageSelectStart)) { queueUiAction('play', startSelectedStage, 'medium'); return; }
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.menuLeaderboard)) { triggerHaptic('light'); playUiClickSound(); openLeaderboardAtPlayer(false, 'friend'); return; }
        if (pointInHotspot(px, py, uiHotspots.menuSkin)) { triggerHaptic('light'); playUiClickSound(); openSkinPanel(); return; }
        // [24节气图鉴] 封面底部最右侧「图鉴」图标热区。
        if (pointInHotspot(px, py, uiHotspots.menuJieqi)) { triggerHaptic('light'); jieqiOpen(false, true); return; }
        if (menuIntroOpen) {
          if (pointInCircle(px,py,uiHotspots.menuClose)) {
            triggerHaptic('light'); playUiClickSound();
            closeMenuIntroAndOpenStageSelect();
            return;
          }
          if (pointInRect(px,py,uiHotspots.menuStartTutorial)) { triggerHaptic('light'); playUiClickSound(); menuIntroOpen = false; requestPlayerProfile(function(){ openTutorialComic(0); }); return; }
          return;
        }
        if (pointInHotspot(px,py,uiHotspots.play)) {
          triggerHaptic('light');
          playUiClickSound();
          // [v151] 有暂停保存的续玩档 → 直接回到刚才那局（命还在），不扣次数、不弹次数不足面板。
          if (restorePauseResumeCheckpoint()) { showToastMessage('已继续上次保存的进度', 2.2); return; }
          // [v325] 有计分板保存留下的续玩令牌 → 从下一关起点续局（命还在），同样不扣次数。
          if (resumeTallyContinueToken()) { showToastMessage('已继续上次保存的进度', 2.2); return; }
          showMenuPlayStatusPopup();
        }
        return;
      }
      if (scene === 'score_tally') {
        // [v254] 用户定案：第一下点击只把滚分动画快进到记分板完全出现，不进下一关。
        //   之后只有点三角形「下一关」按钮才进下一关；点画面其它位置一律不动。
        if (!finishState.tallyComplete) {
          var tallyItems = finishState.scoreItems || [];
          finishState.tallyValues = tallyItems.map(function(item) {
            return Math.round(Number(item.value) || 0);
          });
          finishState.tallyScore = finishState.tallyValues.length ? finishState.tallyValues[finishState.tallyValues.length - 1] : 0;
          finishState.tallyFood = finishState.tallyValues[0] || 0;
          finishState.tallyTimer = 99;
          finishState.tallyComplete = true;
          triggerHaptic('light'); playUiClickSound();
          return;   // [v254] 只快进，不跳关
        }

        if (getNextStageUnlockView().wrap) return;   // 穿越门/未解锁：交给专门的开门口子

        // 「再玩一次」圆形按钮：重打本关，不消耗额外游戏次数（首页进入时已扣）。
        if (pointInHotspot(px, py, uiHotspots.replay)) {
          if (isTutorialStage()) { queueUiAction('restart', function(){ startRun(true); }, 'medium'); return; }
          queueUiAction('restart', function(){ submitRunToLeaderboard('restart'); beginFormalPlay(stageIndex, true); }, 'medium');
          return;
        }

        // [v338 用户 2026-12-14] 结算页「看广告 +1 命」已撤除：看广告补命只属于死亡复活场景，
        //   过关计分板不放广告入口（v326 的 tallyAdHeart 点击分支整体移除）。

        // [v225] 计分板底部「保存进度」：只负责备份，不进下一关。按下那刻 onTouchStart 已动过手，这里抬起再判一次（busy 去重）。
        // [v304 用户] 保存完成后按钮就地变成「已保存 · 回到首页」——此前变成「已保存」后就再点没反应，
        //   下一关未解锁时玩家除了「再玩一次」没有任何回首页的出口。现在已保存态点它即回首页（幂等提交分数）。
        if (pointInHotspot(px, py, uiHotspots.tallySave)) {
          if (tallySaveDone) {
            queueUiAction('home', function () {
              tallySaveReset();
              // [v325→v339] 能点保存＝这局还有命：先抓续玩令牌（目标关起点 + runStats + 黄金点）。
              //   [v339 用户定案] 能保存 = 活着 = 必须能回：活着时抓取恒成功（下一关可进存下一关，
              //   锁关/穿越门降级存「重打本关」），回首页不提交榜单、不清局、不弹插屏；
              //   首页 PLAY 用令牌续局，不扣次数。
              //   仅 hearts<=0（不可能出现）/存储异常才走原口径：提交榜单 + 整局结束。
              if (captureTallyContinueToken()) {
                returnToMenuFromPause();
              } else {
                submitRunToLeaderboard('tally_home');
                returnToMenuAfterGameOver();
              }
            }, 'medium');
            return;
          }
          tallySaveProgressNow(); return;
        }

        // [v254] 唯一进下一关入口：三角形「下一关」按钮（保存正排队则等它发出，最多 48ms）。
        if (pointInHotspot(px, py, uiHotspots.nextLevel)) { tallyAdvanceOrWait(); return; }
        return;
      }
      if (scene === 'death') { if (pointInHotspot(px,py,uiHotspots.play)) { queueUiAction('play', respawnAfterDeath, 'medium'); } return; }
      if (scene === 'game_over') {
        // [2026-12-08 游戏圈推荐] 破纪录结算页的「推荐游戏 +10番薯」按钮。
        if (gameOverState.recommendEligible && pointInHotspot(px, py, uiHotspots.gameOverRecommend)) {
          gameOverState.recommendShown = true;   // 本局弹过推荐 → 回首页跳过插屏
          triggerHaptic('light'); playUiClickSound();
          showGameRecommend('game_over');
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.gameOverLeaderboard)) {
          gameOverState.leaderboardShown = true;
          openLeaderboardAtPlayer(false, 'friend');
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.gameOverRestart)) {
          queueUiAction('restart', function() { releaseDeathCameraLock(); requestFormalPlay(stageIndex, true); }, 'medium');
          return;
        }
        if (pointInHotspot(px, py, uiHotspots.gameOverHome)) {
          queueUiAction('play', function() { releaseDeathCameraLock(); returnToMenuAfterGameOver(); }, 'medium');
          return;
        }
        return;
      }
      if (scene === 'finish_slowmo') return;
      if (scene !== 'playing') return;
      // 2026-10-01：变蛇期间手指只负责拖拽蛇头，不再触发伸舌。
      if (isSnakeFormActive()) { pointerHeld = false; return; }
      if (isTutorialStage() && pointInHotspot(px,py,uiHotspots.skip)) { queueUiAction('next', function() { skipTutorialSequence(); }, 'medium'); return; }
      if (isTutorialStage() && (tutorialTaskIs('life') || tutorialTaskIs('rescue_only')) && !tutorialFlow.lifeLost) { pointerHeld = false; return; }
      tutorialInputSeen = true; tutorialHintTimer = Math.max(tutorialHintTimer, 2.6);
      // 2026-10-10 蝠侠·连击滑翔：第1下没挂到锚点且仍在连击窗口内 → 这一按(第2下)启动 2s 滑翔，不再吐舌。
      if (isBatSkinActive() && batComboGlideArmed()) {
        startBatComboGlide();
        pointerHeld = true;
        return;
      }
      pointerHeld = true;
      if (player.attachIndex === null) primeTongue();
    }

    function handleRelease() {
      if (scene === 'tutorial_comic') {
        // 菜单教学按钮与漫画共用同一次触摸时，只消费 touchend，不翻到第 2 页。
        if (Number(tutorialComicState.entryTouchStartMs) >= 0 && Number(lastTouchStartMs) === Number(tutorialComicState.entryTouchStartMs)) {
          tutorialComicState.entryTouchStartMs = -1;
          pointerHeld = false;
          return;
        }
        var dxComic = (Number(lastInputX) || 0) - (Number(lastTouchStartX) || 0);
        var dyComic = (Number(lastInputY) || 0) - (Number(lastTouchStartY) || 0);
        var tappedSkip = pointInRect(Number(lastTouchStartX) || 0, Number(lastTouchStartY) || 0, uiHotspots.tutorialComicSkip) ||
          pointInRect(Number(lastInputX) || 0, Number(lastInputY) || 0, uiHotspots.tutorialComicSkip);
        pointerHeld = false;
        if (tappedSkip) return;
        if (dxComic > 48 && Math.abs(dyComic) < 84) { advanceTutorialComicPage(false); return; }
        if (Math.abs(dxComic) < 18 && Math.abs(dyComic) < 18) { advanceTutorialComicPage(false); return; }
        return;
      }
      if (scene === 'golden_skill' && goldenSkillState.menuActive) {
        var hadSkillGesture = pointerHeld || goldenSkillState.gestureActive || goldenSkillState.selected === 'none';
        pointerHeld = false;
        var completedDock = goldenSkillState.phase === 'aiming' && Number(goldenSkillState.dockProgress) >= 0.985;
        goldenSkillState.gestureActive = false;
        if (!hadSkillGesture) return;
        if (goldenSkillState.selected === 'none') resolveGoldenSkillSelection('none');
        else if (completedDock && goldenSkillState.armed) resolveGoldenSkillSelection('launch');
        else resolveGoldenSkillSelection('retry');
        return;
      }
      pointerHeld = false;
      if (leaderboardOpen) { endLeaderboardDrag(); return; }
      if (suppressNextRelease) { suppressNextRelease = false; return; }
      if (scene === 'paused') { pauseSettingsDrag = ''; return; }
      if (scene === 'editor') { endEditorDrag(); return; }
      if (scene === 'unlock_gate') { endUnlockGateWheel(); return; }
      if (!player) return;
      try {
        var pendingTapIndex = player.pendingAttachIndex;
        var wasQuickTap = player.pressOpenTimer > 0;
        if (player.pressOpenTimer > 0) { player.pressOpenTimer = 0; player.pendingAttachIndex = null; player.pendingAimAngle = null; player.mouthOpen = 0; }
        if (scene === 'playing') {
          if (wasQuickTap && pendingTapIndex !== null) {
            player.tapGuideIndex = pendingTapIndex; player.tapGuideTimer = 1.0;
          }
          // 2026-10-10 蝠侠·连击滑翔：本轮按住结束时 detachTongue() 之前判断有没有挂到锚点。
          //   滑翔中松手 → 立刻 finishBatComboGlide() 恢复正常（用户要求：滑翔期间放开按钮即恢复）。
          //   非滑翔且仍为 null → 这一按没成功锚点 → 武装「连击滑翔」，供连击窗口内的第2下触发。
          //   已挂上 → 第1下成功锚点，非本机制场景 → 解除武装。
          if (isBatSkinActive() && batComboGlide.active) {
            finishBatComboGlide();                 // 松手即中断滑翔
          } else if (isBatSkinActive()) {
            if (player.attachIndex === null) armBatComboGlide();
            else disarmBatComboGlide();
          }
          if (tutorialTaskIs('connect_release') && player.attachIndex !== null) {
            var releaseSpeed = Math.hypot(Number(player.vx) || 0, Number(player.vy) || 0);
            var highEnough = player.y < runtimeLevel.height * 0.58;
            if (tutorialFlow.attachedHoldTimer >= 0.35 && highEnough && releaseSpeed >= 165) completeTutorialTask('high_release', { duration: 1.0, requireAirborne: true });
            else if (tutorialFlow.attachedHoldTimer >= 0.35) showToastMessage('再摆荡高一点、速度更快时放手');
          }
          detachTongue();
        }
      } catch (err) { reportCaughtError('handleRelease', err); }
    }

    // —————— [v5.9.27] 卡顿探针 ——————
    // 现场「一有状况就卡住 1 秒」但 Console 已经没有任何红字，说明不是异常，
    // 而是某段同步代码把主线程占住了。这里只量时间、不打业务日志：
    // 帧间隔 / update / draw 超过阈值各打一行，最多 20 行，全部单字符串。
    var jankLogged = 0;
    var jankLastFrameAt = 0;
    // [v232] 帧率日报：每 2 秒一个窗口，只有低于 52 帧才打一行，最多 40 行。
    //   一行里带 update / draw 的平均耗时和粒子数，用来判断到底是「算得慢」还是「画得慢」。
    var perfWindowStart = 0;
    var perfUpdTotal = 0;
    var perfDrawTotal = 0;
    var perfFrames = 0;
    var perfDrawFrames = 0;
    var perfLogged = 0;
    // [v233] 修正：旧版 perfAccum 在 update 后和 draw 后各调一次 → 每帧帧数 +2，
    //   fps 被算高一倍（截图 fps=20 其实只有约 10 帧）。帧数只按「一次 rAF」计，
    //   draw 平均耗时按「实际绘制次数」除，低档设备降频绘制时这两个数不是一回事。
    function perfUpdate(costMs) { perfUpdTotal += costMs; perfFrames += 1; }
    function perfDraw(costMs) { perfDrawTotal += costMs; perfDrawFrames += 1; }
    function perfFlush(t) {
      if (!perfWindowStart) { perfWindowStart = t; return; }
      var span = t - perfWindowStart;
      if (span < 2000) return;
      var frames = perfFrames;
      var fps = frames > 0 ? frames * 1000 / span : 0;
      if (fps < 52 && perfLogged < 40) {
        perfLogged += 1;
        try {
          console.log('[perf] fps=' + Math.round(fps) +
            ' upd=' + (frames ? Math.round(perfUpdTotal / frames) : 0) + 'ms' +
            ' draw=' + (perfDrawFrames ? Math.round(perfDrawTotal / perfDrawFrames) : 0) + 'ms' +
            ' p=' + particles.length + ' t=' + floatingTexts.length +
            ' scene=' + scene + ' tier=' + performanceTier);
        } catch (ePerfLog) {}
      }
      perfWindowStart = t; perfUpdTotal = 0; perfDrawTotal = 0; perfFrames = 0; perfDrawFrames = 0;
    }
    function jankNote(field, value, extra) {
      if (jankLogged >= 20) return;
      jankLogged += 1;
      try { console.log('[jank] ' + field + ' ' + Math.round(value) + 'ms' + (extra ? ' ' + extra : '')); } catch (e) {}
    }

    // —————— [帧率自检] 运行时探针 ——————
    // 微信开发者工具 Console：__fpsProbe() 打最近 2 秒实测帧率/帧间隔/掉帧，
    //   __fpsProbe(true) 打开每 2 秒自动打印，__fpsProbe(false) 关闭。
    // 纯计数，不改任何游戏逻辑，也不影响画面。
    var fpsCount = 0, fpsWindowStart = 0, fpsAutoLog = false, fpsLastLogAt = 0;
    function fpsTick(t) {
      fpsCount++;
      if (!fpsWindowStart) fpsWindowStart = t;
    }
    function fpsReport() {
      var t = nowMs();
      var span = t - fpsWindowStart;
      if (span <= 0) return null;
      var fps = fpsCount * 1000 / span;
      var out = {
        fps: Math.round(fps * 10) / 10,
        frames: fpsCount,
        windowMs: Math.round(span),
        targetFps: targetFps,
        tier: performanceTier,
        lowDevice: lowDevice,
        renderIntervalMs: Math.round(renderInterval * 1000 * 10) / 10,
        scene: scene
      };
      fpsCount = 0; fpsWindowStart = t;
      try { console.log('[fps] ' + JSON.stringify(out)); } catch (eFpsLog) {}
      return out;
    }
    try {
      var _gFps = resolveGlobalObject();
      if (_gFps) {
        _gFps.__fpsProbe = function (auto) {
          if (auto === true) fpsAutoLog = true;
          else if (auto === false) fpsAutoLog = false;
          return fpsReport();
        };
        // 与其余调试入口一样镜像到 wx，规避 GameGlobal 上读不到的机型。
        if (typeof wx !== 'undefined' && wx) { try { wx.__fpsProbe = _gFps.__fpsProbe; } catch (eFpsWx) {} }
      }
    } catch (eFpsProbe) {}

    function loop() {
      try {
        var t = nowMs();
        fpsTick(t);
        if (fpsAutoLog && t - fpsLastLogAt >= 2000) { fpsLastLogAt = t; fpsReport(); }
        if (jankLastFrameAt) {
          var jankGap = t - jankLastFrameAt;
          if (jankGap > 350) jankNote('帧间隔', jankGap, 'scene=' + scene);
        }
        jankLastFrameAt = t;
        perfFlush(t);
        var delta = (t - lastTime) / 1000;
        lastTime = t;
        if (isNaN(delta) || delta < 0) delta = 0;
        if (delta > 0.1) delta = 0.1;
        // 帧率自适应采样：仅在正式关卡游玩时调节，菜单/过场不干预。
        if (!lowDevice && scene === 'playing') {
          // [v233] 判定依据已换成实测绘制耗时（lastDrawCostMs），不再依赖帧间隔。
          // [v233] 关键修正：降频必须由「这一帧画得慢」驱动，不能由「帧间隔大」驱动。
          //   帧间隔大还有一个常见来源——同步云调用/存储阻塞主线程，那种情况下降频完全无效，
          //   只会把 60 帧永久压到 46 帧以下，玩家看到的就是「一直不流畅」。
          //   只有实测 draw 超过 16ms（60 帧预算耗尽）才认为是渲染压力，才允许降。
          if (lastDrawCostMs >= 16) {
            renderSlowStreak++;
            renderFastStreak = 0;
            if (renderSlowStreak >= 60 && renderInterval < renderAdaptiveMax - 0.0001) {
              // 连续 60 帧都画不完（约 1 秒），抬升渲染间隔 5%，缓解填充压力。
              renderInterval = Math.min(renderAdaptiveMax, renderInterval * 1.05);
              renderSlowStreak = 0;
            }
          } else if (lastDrawCostMs > 0 && lastDrawCostMs <= 10) {
            renderFastStreak++;
            renderSlowStreak = 0;
            if (renderFastStreak >= 60 && renderInterval > renderAdaptiveMin + 0.0001) {
              // [v233] 连续 60 帧都很轻（约 1 秒）就立刻往回收，不再等 2 秒。
              renderInterval = Math.max(renderAdaptiveMin, renderInterval * 0.92);
              renderFastStreak = 0;
            }
          } else {
            renderSlowStreak = 0;
            renderFastStreak = 0;
          }
        }
        // [帧率修复] 0.9 倍速从「少走物理步」改为「每步少走时间」：
        //   旧：accumulator += delta*0.9 → 60Hz 下每秒仅 54 步，约每 10 帧有 1 帧玩家位置完全不更新 → 肉眼「抖一下」。
        //   新：累加真实帧间隔，每个渲染帧必有 1 步 update(DT*0.9)，游戏总速度仍为 0.9 倍（60×DT×0.9=0.9s/s）。
        accumulator += delta;
        renderAccumulator += delta;
        if (lowDevice && runtimeLevel && !runtimeLevel.backgroundImage) lowDeviceBgSkip = (lowDeviceBgSkip + 1) % 2;
        else lowDeviceBgSkip = 0;
        var steps = 0;
        var jankUpdateStart = nowMs();
        while (accumulator >= DT && steps < MAX_STEPS) {
          try { update(DT * GAME_SPEED); } catch(e) { reportCaughtError('update', e); }
          accumulator -= DT; steps++;
        }
        var jankUpdateCost = nowMs() - jankUpdateStart;
        // [v233] 阈值按 60 帧预算收紧：逻辑单帧一旦超过 12ms 就已经吃掉 3/4 帧预算，
        //   60ms 才报等于「等到必然掉帧才记录」，抓不到开端。
        if (jankUpdateCost > 12) jankNote('update', jankUpdateCost, 'scene=' + scene + ' steps=' + steps);
        perfUpdate(jankUpdateCost);
        // 丢弃过量积压，避免低帧后连续追帧造成长时间卡顿；优先保证下一帧及时绘制。
        if (steps >= MAX_STEPS && accumulator >= DT) accumulator = accumulator % DT;
        // 每个实际显示帧只更新一次镜头；不受物理提前 return 或补帧次数影响。
        updateCameraFollow(delta, false);
        // 低档设备以稳定 45FPS 为目标；场景切换及画布恢复时强制立即绘制。
        var sceneChanged = scene !== lastRenderedScene;
        var gateOn = gateActive();
        // [v340] 非对局场景渲染节流：只在场景稳定（非切帧/非强刷/非封面）时按 30fps 出帧。
        var uiThrottleOn = !lowDevice && !sceneChanged && !forceCanvasReset && !gateOn &&
          !!UI_THROTTLE_SCENES[scene] &&
          !(scene === 'menu' && skinCelebrate && skinCelebrate.active);
        var uiRenderInterval = uiThrottleOn ? UI_SCENE_THROTTLE_INTERVAL : renderInterval;
        var shouldRender = !lowDevice || renderAccumulator + 0.0005 >= renderInterval || sceneChanged || forceCanvasReset;
        if (uiThrottleOn && renderAccumulator + 0.0005 < uiRenderInterval) shouldRender = false;
        if (gateOn) shouldRender = true;   // 封面显示期间每帧都重画，保证盖住任何底层画面
        if (shouldRender) {
          if (renderAccumulator >= uiRenderInterval) renderAccumulator = renderAccumulator % uiRenderInterval;
          else renderAccumulator = 0;
          var jankDrawStart = nowMs();
          try { draw(); } catch(e) { reportCaughtError('draw', e); }
          var jankDrawCost = nowMs() - jankDrawStart;
          // [v233] 60 帧预算 16.6ms：绘制超过 16ms 即已无法维持 60 帧，必须记录。
          lastDrawCostMs = jankDrawCost;   // [v233] 供帧率自适应判断「是不是真的画得慢」
          if (jankDrawCost > 16) jankNote('draw', jankDrawCost, 'scene=' + scene);
          perfDraw(jankDrawCost);
          if (gateOn) {
            // 封面按逻辑屏幕坐标绘制：draw() 之后 ctx 处于视口变换，这里临时切回 dpr 逻辑坐标
            try {
              ctx.save();
              if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
              kioskGate.render(ctx, canvas);
              ctx.restore();
            } catch (gateDrawErr) { reportCaughtError('kiosk gate draw', gateDrawErr); }
          }
          lastRenderedScene = scene;
        }
      } catch(e) {
        reportCaughtError('loop', e);
      }
      requestAnimationFrame(loop);
    }

    var renderFrameConfig = {};
    var renderEconomyCache = null;
    var renderEconomyCacheAt = 0;
    var renderTutorialTasksLevel = null;
    var renderTutorialTasksCache = [];
    var renderAudioSettingsCache = null;
    var renderWorldToScreenX = function(wx, fx) { if (fx === undefined) fx = cameraX; return wx - fx; };
    var renderSetUiHotspots = function(h) { uiHotspots = h; };

    function draw() {
      var renderNow = nowMs();
      if (!renderEconomyCache || renderNow - renderEconomyCacheAt >= 500) {
        renderEconomyCache = economyView();
        renderEconomyCacheAt = renderNow;
      }
      if (renderTutorialTasksLevel !== runtimeLevel) {
        renderTutorialTasksLevel = runtimeLevel;
        renderTutorialTasksCache = tutorialTasksForLevel(runtimeLevel);
      }
      if (tutorialFlow) tutorialFlow.currentTask = currentTutorialTask();
      if (scene === 'paused' || !renderAudioSettingsCache) renderAudioSettingsCache = getAudioSettingsView();

      var r = renderFrameConfig;
      r.VIEW_W = VIEW_W; r.VIEW_H = VIEW_H; r.dpr = dpr; r.fitScale = fitScale; r.offX = offX; r.offY = offY; r.gameSpeed = GAME_SPEED;
      r.scene = scene; r.player = player; r.runtimeLevel = runtimeLevel; r.cameraX = cameraX; r.cameraY = cameraY; r.screenShake = screenShake;
      r.particles = particles; r.floatingTexts = floatingTexts; r.uiHotspots = uiHotspots; r.runStats = runStats;
      r.finishState = finishState; r.progress = progress;
      r.leaderboard = leaderboard; r.leaderboardOpen = leaderboardOpen; r.leaderboardTab = leaderboardTab;
      r.leaderboardLoading = leaderboardLoading; // [v197] 查询中动画状态下发渲染层
      // [v232] 只有排行榜覆盖层会读这份视图；没开榜时不下发，省掉每帧一次全量拼装。
      r.globalLeaderboardView = leaderboardOpen ? computeGlobalLeaderboardView() : null;
      r.leaderboardScrollY = leaderboardScrollY; r.lastSubmittedRank = lastSubmittedRank;
      r.leaderboardNotOnList = leaderboardNotOnList;
      r.playerProfile = playerProfile; r.gameOverState = gameOverState; r.cloudLeaderboardReady = cloudLeaderboardReady; r.cloudLeaderboardConnected = cloudLeaderboardConnected;
      // [2026-12-08 游戏圈推荐] 下发能力/冷却状态给渲染端决定按钮显示。
      r.recommendView = { apiReady: gameRecommendApiReady(), cooling: recommendCoolingDown() };
      // [2026-12-07] 开场城市名字幕：计算剩余时间后下发渲染端
      (function () {
        var _siAge = Date.now() - stageIntroState.startedAt;
        var _siTotal = STAGE_INTRO_HOLD_MS + STAGE_INTRO_FADE_MS;
        var _siAlpha = 1;
        if (!stageIntroState.title || _siAge < 0 || _siAge >= _siTotal) _siAlpha = 0;
        else if (_siAge > STAGE_INTRO_HOLD_MS) _siAlpha = 1 - (_siAge - STAGE_INTRO_HOLD_MS) / STAGE_INTRO_FADE_MS;
        r.stageIntro = _siAlpha > 0
          ? { title: stageIntroState.title, titleEn: stageIntroState.titleEn, alpha: _siAlpha,
              titleAsset: stageIntroTitleAssets[stageIntroState.title] || null }
          : null;
      })();
      r.playRewardBanner = playRewardBanner;
      r.skinSwitchBanner = skinSwitchBanner;
      r.batComboGlide = batComboGlide;
      r.sprite = sprite; r.skinSpriteAssets = skinSpriteAssets; r.skinSpriteManifests = skinSpriteManifests; r.curlSprite = curlSprite; r.curlBlinkHalfSprite = curlBlinkHalfSprite; r.curlBlinkClosedSprite = curlBlinkClosedSprite;
      r.victorySprite = victorySprite; r.soulSprite = soulSprite; r.dizzySprite = dizzySprite; r.fartSprite = fartSprite;
      r.curlConfig = curlConfig; r.victoryConfig = victoryConfig; r.soulConfig = soulConfig; r.dizzyConfig = dizzyConfig; r.fartConfig = fartConfig;
      r.skinAuxSpriteAssets = skinAuxSprites; r.skinAuxConfigs = skinAuxConfigs;
      r.skinPortraitAssets = skinPortraitAssets;
      // 穿戴中的皮肤 + 滚轮正中的卡片：按需触发解码（幂等，已加载的不会重复）。
      ensureSkinArt(activeSkinId());
      if (skinPanelOpen) {
        var centerDef = SKIN_DEFS[normalizeSkinPanelIndex(skinPanelIndex)];
        if (centerDef) ensureSkinArt(centerDef.id);
        // 2026-10-09 修复「侧卡预览是一团绿色」：面板打开时只解中央卡的全套美术，
        // 左右侧卡的立绘（portrait）永远不触发解码 → 立绘 / 360 精灵 / 翻滚图全部
        // not ready，render 端从 drawSkinPortrait 一路跌到最底下的矢量兜底（绿团）。
        // 真机才暴露：mock 回归里资源恒 ready，测不出这条链。
        // 这里给**全部**皮肤补触发立绘小图解码（每张 260×320，共 5 张，开销可控；
        // startImageAsset 幂等 + 分包未就绪自动排队，可放心每帧调用）。
        // 360 / curl 等大图仍只随中央卡解（滚到中央或穿戴时 ensureSkinArt 会解）。
        for (var _spi = 0; _spi < SKIN_DEFS.length; _spi++) {
          var _spDef = SKIN_DEFS[_spi];
          if (_spDef && skinPortraitAssets[_spDef.id]) startImageAsset(skinPortraitAssets[_spDef.id], false);
        }
      }
      r.crowSprite = crowSprite; r.crowSpriteConfig = crowSpriteConfig; r.crows = crows;
      r.feathers = featherFx; r.featherSpriteA = featherSpriteA; r.featherSpriteB = featherSpriteB;
      r.crowVanishFx = crowVanishFx;
      r.warmupSprite = warmupSprite; r.warmupConfig = warmupConfig;
      r.foodArtAssets = foodArtAssets; r.foodIconCache = render.foodIconCache; r.dailyRewardIcon = dailyRewardIcon; r.homePoster = homePosterMenu; r.tutorialPoster = tutorialPoster;
      r.tutorialComicAssets = tutorialComicAssets; r.tutorialAnimationAssets = tutorialAnimationAssets; r.tutorialFlow = tutorialFlow; r.tutorialStageTasks = renderTutorialTasksCache;
      r.uiButtonAssets = uiButtonAssets; r.scoreTallyUiAssets = scoreTallyUiAssets; r.fingerPullDownAsset = fingerPullDownAsset; r.overlayUiAssets = overlayUiAssets;
      r.characterUi = characterUiConfig; r.characterPortrait = characterPortrait;
      r.portalSprite = portalSprite; r.portalSpriteConfig = portalSpriteConfig; r.stageBackgroundAssets = stageBackgroundAssets;
      r.THEMES = THEMES; r.FOOD_LIBRARY = FOOD_LIBRARY;
      r.isTutorialStage = isTutorialStage; r.currentTutorialKind = currentTutorialKind; r.getAnchorCandidate = getAnchorCandidate;
      r.getPlayerVisual = getPlayerVisual; r.getMouthWorld = getMouthWorld; r.worldToScreenX = renderWorldToScreenX;
      r.nowSec = nowSec; r.menuIntroOpen = menuIntroOpen; r.dailyLoginPopup = dailyLoginPopup; r.stageIndex = stageIndex; r.MAIN_STAGE_START = MAIN_STAGE_START; r.stageCount = STAGES.length;
      r.stageSelectOpen = stageSelectOpen;
      r.stageSelectInfo = stageSelectOpen ? stageDisplayInfo(clampSelectableStageIndex(stageSelectIndex)) : null;
      r.stageSelectMinFormal = stageSelectOpen ? formalStageNumber(lowestSelectableStageIndex()) : 0;
      r.stageSelectMaxFormal = stageSelectOpen ? formalStageNumber(highestSelectableStageIndex()) : 0;
      r.stageSelectSequential = stageSelectOpen ? firstSequenceLocked(progress) : false;
      r.tongueFailSeconds = tongueFailSeconds();
      r.stageSelectSequenceCleared = stageSelectOpen ? firstSequenceClearedCount(progress) : 0;
      r.stageSelectRound = stageSelectOpen ? currentRoundNumber() : 0;
      // [24节气图鉴] 图鉴状态 + 资源 + 今日节气信息下发渲染层。
      r.jieqi = {
        opened: jieqiOpened,
        mode: jieqiMode,
        phase: jieqiPhase,
        phaseT: jieqiPhaseT,
        zoom: jieqiZoom,
        selected: jieqiSelected,
        photoK: jieqiPhotoK,
        photoAutoClosing: jieqiPhotoAutoClosing, // [v156] 下滑同拍收回相片
        photoT: JIEQI_T_PHOTO,
        grid: jieqiGridInfo(),
        photoInfo: jieqiOpened ? jieqiPhotoInfoForSelected() : null,   // [v232] 图鉴没打开就不用算
        albumPattern: jieqiOpened ? foodPattern() : null, // [v302] 长卷底纹提升到顶层：节气页翻牌期间 foodAlbum 为 null 时也能画底纹
        foodAlbum: (jieqiOpened && jieqiFood.active) ? jieqiFoodSnapshot() : null, // [v115]
        cityAlbum: (jieqiOpened && jieqiFood.active) ? cityAlbumSnapshot() : null, // [v257] 城市相册第2页
        jieqiStories: (cityAlbumData && cityAlbumData.JIEQI_STORIES) || [],          // [v257] 节气相片右侧两句介绍
        gridT: JIEQI_T_GRID,
        sweepIndex: jieqiSweepIndex,
        sweepStep: JIEQI_T_SWEEP_STEP,
        sweepTotal: jieqiSweepTotal(),
        focusT: JIEQI_T_FOCUS,
        openT: JIEQI_T_OPEN,
        closeT: JIEQI_T_CLOSE,
        enterT: JIEQI_T_ENTER,
        revealT: JIEQI_T_REVEAL,
        flipT: JIEQI_T_FLIP,
        glowT: JIEQI_GLOW_FADE,
        closeX: jieqiClosePos().x,
        closeY: jieqiClosePos().y,
        assets: jieqiAssets,
        today: jieqiTodayInfo,
        viewMusicReady: JIEQI_VIEW_MUSIC_READY,
        clock: jieqiClockView(),
        titleSheet: jieqiTitleSheet,
        cardNamesSheet: jieqiCardNamesSheet,   // [v187] 卡片名毛笔字贴图（白字透明底 6×4）
        cardNamesBrown: jieqiCardNamesBrown,   // [v202] 放大卡毛笔字：离线染色+净化后的静态贴图
        titleFont: jieqiTitleFont, // 东方大楷 family（空串＝还没加载/不支持，渲染层回退 UI_FONT）
        tilt: jieqiTilt,
        pkgReady: jieqiPkgReady,
        autoPending: jieqiAutoPending,
        hintActive: jieqiHintActive,
        hintT: jieqiHintT,
        // [2026-12-08] 彩色/黑白 + 解锁对话框
        owned: jieqiLoadOwned() && jieqiOwnedView,   // 已解锁节气（只在集合变化时重建，不每帧 new）
        ownedMap: jieqiOwnedMapView,
        unlockCost: JIEQI_UNLOCK_COST,
        grayFor: jieqiGrayFor,              // 渲染层按格取灰度图（命中缓存即同步返回 canvas）
        unlock: jieqiUnlockDlg.active ? {
          step: jieqiUnlockDlg.step,
          term: jieqiUnlockDlg.term,
          name: jieqiTermName(jieqiUnlockDlg.term),
          cost: JIEQI_UNLOCK_COST,
          bank: Math.max(0, Math.round(Number(jieqiUnlockDlg.bank) || 0)),   // [v185] 打开弹窗时取一次，不再每帧刷新
          gainFrom: Math.max(0, Math.round(Number(jieqiUnlockDlg.gainFrom) || 0)), // [v212] 广告+1动画起点
          gainAt: Number(jieqiUnlockDlg.gainAt) || 0,                          // [v212] 广告+1动画时间戳
          busy: !!jieqiUnlockDlg.busy,
          err: jieqiUnlockDlg.err,
          detail: jieqiUnlockDlg.detail || '',
          code: jieqiUnlockDlg.code || '',   // [v201] 渲染层据此区分「没扣」与「结果未知」
          adAvailable: rewardedAdIsUsable(), // [v210] 余额不足时「是·看广告」按钮是否可用
          card: jieqiUnlockLayout()
        } : null
      };
      r.skinPanelOpen = skinPanelOpen;
      r.skinPanelIndex = skinPanelIndex;
      r.skinWheelScroll = skinWheelScroll;
      r.skinWheelDragging = skinWheelDragging;
      // [v232] 皮肤卡视图只在皮肤面板/扫码获得弹窗打开时才需要，其余场景每帧构建 5 张卡纯属浪费。
      r.skinCards = (skinPanelOpen || venueReward.active) ? buildSkinCardsView() : null;
      r.skinTestUnlockAll = SKIN_TEST_UNLOCK_ALL;
      // [2026-11-15] 皮肤「获得条件」弹出说明：剩余秒数 > 0 才下发，渲染端据 remain 做淡出。
      //   ⚠ 原实现写的是 `skinUnlockTipRemain()`，但该函数从未定义过 —— 每帧 draw 都会抛
      //   ReferenceError: skinUnlockTipRemain is not defined，被外层 catch 吞成 [caught] draw #N，
      //   结果是整块画面一帧都画不出来 = 全黑屏。现在直接由 until 时间戳现算，不再依赖外部函数。
      var _skinTipRemain = skinUnlockTip.until > 0
        ? Math.max(0, (skinUnlockTip.until - nowMs()) / 1000)
        : 0;
      r.skinUnlockTip = _skinTipRemain > 0
        ? { title: skinUnlockTip.title, text: skinUnlockTip.text, remain: _skinTipRemain, total: SKIN_UNLOCK_TIP_SECONDS }
        : null;
      // [v327] 番薯购买确认弹窗状态（render 据此画遮罩 + 是/否 按钮）
      r.skinBuyConfirm = skinBuyConfirm.active
        ? { name: skinBuyConfirm.name, cost: skinBuyConfirm.cost } : null;
      // [v328] 购买庆祝过场状态（render 据此画立绘光晕 + 按钮两段变化）；p 为 0→1 进度
      r.skinCelebrate = skinCelebrate.active
        ? { skinId: skinCelebrate.skinId, p: Math.max(0, Math.min(1, skinCelebrate.t / Math.max(0.001, skinCelebrate.dur))) } : null;
      // [2026-11-16] 现场扫码获得弹窗：当前皮肤 id + 名称，渲染端按 id 取立绘画在文案上方。
      //   立绘解码未完成时先不下发（见 venueRewardVisible），避免弹出只有色块的空卡；
      //   每帧补一次 startImageAsset（幂等），翻到下一张时也能立刻开始解码。
      if (venueReward.active) {
        try { var _vrAsset = venueRewardPortraitAsset(); if (_vrAsset) startImageAsset(_vrAsset, false); } catch (eVRFrame) {}
      }
      var _vrShow = venueRewardVisible();
      r.venueReward = _vrShow
        ? { skinId: venueRewardSkinId(),
            skinName: (getSkinDef(venueRewardSkinId()).name || ''),
            index: venueReward.index, count: venueReward.skins.length }
        : null;
      r.activeSkin = activeSkinDef();
      // 2026-10-01：旧的水波圈（tide_pull）/ 疾影拖影（swift_grip）随能力替换一并移除。
      // 渲染端改用下面这批：蛇形态、喷泉、超级贪吃范围圈。
      r.snakeForm = snakeForm;
      r.isSnakeFormActive = isSnakeFormActive();
      r.snakeRemaining = snakeForm.active ? Math.max(0, snakeForm.timer) : 0;
      r.floodFountainFx = floodFountainFx;
      r.floodAvailable = hasFloodFountain();
      // 2026-10-01 修订：贪吃不再绑定锚点 —— 未挂锚点时也能伸舌，候选是「食物 vs 锚点」取近的。
      r.greedyTongueActive = greedyTongueActive() && !!player;
      r.greedyAnchor = null;
      r.greedyCenter = player ? { x: player.x, y: player.y } : null;
      r.greedyRadius = GREEDY_TONGUE_RADIUS;
      r.greedyShot = greedyShot;
      r.greedyShotActive = greedyShot.phase !== 'idle';
      r.isHangzhouStage = isHangzhouStage();
      r.foodPickupBonus = foodPickupBonus();
      r.activeSkinId = activeSkinId();
      r.crowWarning = crowWarningState;
      r.goldenPotatoBank = goldenPotatoBank();
      // [v5.9.21] 对局内 HUD 显示的「番薯数」= 云端口袋库存 + 本局临时加成，口径与首页一致
      r.goldenSkillCharges = skillCharges();
      r.reviveQuotaPerLife = REVIVE_QUOTA_PER_LIFE; // [V5.9.50] HUD 左上角三格番薯额度上限
      r.tongueFx = tongueFx; r.soulState = soulState; r.uiPressVisual = uiPressVisual;
      r.pauseSaveHomeArmed = pauseSaveHomeArmed;  // [v144] 暂停「回到首页保存进度」两步确认态
      r.pauseSaveHomeSaving = pauseSaveHomeSaving; r.pauseSaveHomeSaveDone = pauseSaveHomeSaveDone; // [v150] 保存中 / 保存完成态
      r.pauseSaveHomeFailed = pauseSaveHomeFailed; // [v305] 没存好（按钮显示「没存好，点此重试」）
      r.tallySaveBusy = tallySaveBusy; r.tallySaveDone = tallySaveDone; r.tallySaveFailed = tallySaveFailed; // [v230] 计分板保存：保存中 / 已保存 / 没存好
      // [v338] 结算页「看广告 +1 命」按钮已撤除（死亡复活场景专属），不再向渲染端下发状态。
      r.loadingState = loadingState; r.tutorialHintTimer = tutorialHintTimer; r.tutorialInputSeen = tutorialInputSeen; r.economy = renderEconomyCache; r.rewardDialog = rewardDialog; r.recoveryFullSeconds = Math.max(60, Math.round(RECOVERY_MS / 1000));
      r.tutorialComicState = tutorialComicState; r.audioSettings = renderAudioSettingsCache; r.goldenSkillState = goldenSkillState;
      r.portalState = portalState; r.portalTarget = portalState.targetStage >= 0 ? stageDisplayInfo(portalState.targetStage) : null;
      r.portalTransitionState = portalTransitionState; r.portalPreviewState = portalPreviewState; r.unlockGateState = unlockGateState;
      r.nextUnlock = (scene === 'score_tally' || scene === 'unlock_gate' || scene === 'menu') ? getNextStageUnlockView() : null;
      r.unlockScores = unlockScoreTable; r.clampStageIndex = clampStageIndex; r.setUiHotspots = renderSetUiHotspots;
      r.menuFadeAlpha = getMenuFadeAlpha(); r.spawnParticle = spawnParticle;
      r.pointerHeld = pointerHeld; r.touchActiveCount = touchActiveCount;
      r.lastTouchStartMs = lastTouchStartMs; r.lastTouchEndMs = lastTouchEndMs; r.lastInputX = lastInputX; r.lastInputY = lastInputY;
      r.editorState = editorState; r.editorButtonVisible = editorButtonVisible;
      r.lowDevice = lowDevice; r.lowDeviceBgSkip = lowDeviceBgSkip;
      r.performanceTier = performanceTier; r.targetFps = targetFps;
      r.forceCanvasReset = forceCanvasReset;
      render.draw(ctx, canvas, r);
      forceCanvasReset = false;
    }

    function onTouchStart(e) {
      try {
        // 现场启动封面显示期间：触摸只交给封面（点按钮=confirm），底层游戏完全不响应。
        if (gateActive()) { try { kioskGate.tap(e, canvas); } catch (gateTapErr) {} return; }
        if (!e || !e.touches || e.touches.length === 0) return;
        // 2026-10-09：变蛇期间任意点按立即随机换一个方向（不再走舌头按下逻辑）。
        if (isSnakeFormActive()) {
          realSnake.changeDirection(snakeForm, Math.random);  // 真蛇：点一下随机换向，方向明显不同，由 heading 平滑转过去
          return;
        }
        var t = e.touches[0];
        var px = (t.clientX - offX) / fitScale;
        var py = (t.clientY - offY) / fitScale;
        var tongueBusy = scene !== 'editor' && scene !== 'golden_skill' && scene !== 'golden_skill_ad' && player && (player.attachIndex !== null || (tongueFx.mode !== 'none' && tongueFx.mode !== 'rebound'));
        if (scene !== 'editor' && scene !== 'golden_skill' && scene !== 'golden_skill_ad' && (pointerHeld || tongueBusy)) {
          handleRelease();
        }
        touchActiveCount = e.touches.length;
        lastTouchStartMs = nowMs();
        lastTouchStartX = px;
        lastTouchStartY = py;
        if (jieqiOpened && jieqiFood.active) { jieqiFood.flinging = false; jieqiFood.vel = 0; jieqiFood.dragging = true; jieqiFood.enterK = 1; jieqiAutoTourCancel(); }  // [v118/v143] 按下掐断自动导览，交还手动浏览
        // 皮肤滚轮：起点不在箭头/侧卡等点击控件上时，本次触摸可演变成跟手拖拽。
        // [v234] 计分板「保存进度」：手指按下就进「保存中…」，不等抬起。
        //   抬起时 onTouchEnd 还会判一次，靠 tallySaveBusy 去重，不会重复写。
        if (scene === 'score_tally' && finishState.tallyComplete && pointInHotspot(px, py, uiHotspots.tallySave)) tallySaveProgressNow();
        beginSkinWheelDrag(px, py);
        handlePress(px, py);
      } catch (err) { reportCaughtError('onTouchStart', err); }
    }
    function onTouchEnd(e) {
      try {
        if (gateActive()) return;   // 封面期间吞掉抬起，不触发 handleRelease
        touchActiveCount = Math.max(0, (e && e.touches ? e.touches.length : 0));
        lastTouchEndMs = nowMs();
        // [v203] 解锁弹窗「否/关闭」真机兜底：按下阶段若被系统手势/注入层吞掉，这里用抬起坐标再判一次。
        //   必须放在所有相册/卡片分支之前：否则旧 tapIdx 会在抬起阶段把弹窗重新唤起（用户看到的就是「点否卡住」）。
        if (jieqiOpened && jieqiUnlockDlg.active && e && e.changedTouches && e.changedTouches.length) {
          var et0 = e.changedTouches[0];
          var ux = (et0.clientX - offX) / fitScale;
          var uy = (et0.clientY - offY) / fitScale;
          var uHitEnd = jieqiUnlockHit(ux, uy);
          if (uHitEnd === 'no' || uHitEnd === 'ok') {
            jieqiUnlockDismiss('touchend:' + uHitEnd);
            try { triggerHaptic('light'); playUiClickSound(); } catch (eUnlockEndFx) {}
            handleRelease();
            return;
          }
        }
        // [24节气图鉴] 相片/卡片长按判定：快按=收回相片（或放大网格里那张）；长按≥650ms=保存到手机相册（含隐私+授权链）。
        // [v115] 美食相册点击：快按(<650ms)放大/缩小，拖动过的不算点击。
        if (jieqiOpened && jieqiFood.active && (nowMs() - jieqiFood.justEntered) > 300) {
          jieqiFood.dragging = false;
          jieqiFood.flinging = Math.abs(jieqiFood.vel) > 90;  // 慢速松手不惯性，避免误滑
          if (!jieqiFood.flinging) jieqiFood.vel = 0;
          // [v168] 与 onTouchStart 同一关卡：起手落在可见节气卡时不吃「相册卡点击」，否则弹窗消失。
          // [v169] 过渡期节气卡仍可见时同样让给节气分支，与 onTouchStart 同口径。
          // [v263] 取消 pageT>=0.55 门槛：起手 armed 时 jieqiFoodHit 已用含过渡偏移的坐标确认点在相册卡上，
          //   长卷过渡期一露出即可点。仍用「起手点不是可见节气卡」复核，避免吞掉 10 颗番薯解锁窗。
          if (jieqiPhotoTapArmedAt
            && jieqiSelected < 0   // [v278] 节气相片打开时点按必须落到下面分支走 jieqiPhotoClose 收回——相册分支会吞掉这次点按（用户实测「再次点击没有收回去」的根因）
            && !jieqiGridCardVisibleHit(lastTouchStartX, lastTouchStartY)) {
            var foodHeldMs = nowMs() - jieqiPhotoTapArmedAt;
            var foodTap = jieqiPhotoTapIdx;
            jieqiPhotoTapArmedAt = 0; jieqiPhotoTapIdx = -1;
            if (foodHeldMs < 650) {
              triggerHaptic('light'); playUiClickSound();
              if (jieqiFood.sel >= 0) jieqiFoodClose();
              else if (foodTap === -2) jieqiFoodClose();
              else if (foodTap >= 0) jieqiFoodOpen(foodTap);
            }
            return;
          }
        }
        if (jieqiOpened && jieqiPhotoTapArmedAt) {
          var heldMs = nowMs() - jieqiPhotoTapArmedAt;
          var tapIdx = jieqiPhotoTapIdx;
          jieqiPhotoTapArmedAt = 0;
          jieqiPhotoTapIdx = -1;
          if (heldMs >= 650) {
            triggerHaptic('medium');
            jieqiSaveSelectedPhoto(tapIdx);
          } else {
            triggerHaptic('light');
            // [v208] 只保留 handlePress 按下阶段那一次点击音（14435）：
            //   这里抬起原本再播一次 playUiClickSound = 点节气卡片响两声。
            //   删掉本次后：点卡片/相片收回=1 声、长按存相册=0 声（本分支本就不播）、
            //   美食相册(15106)=1 声、点空白导览(14435)=1 声、快进(14431)=1 声，全部正常。
            if (jieqiSelected < 0) {
              if (tapIdx >= 0) {
                // [2026-12-08] 黑白卡点一下 = 问「愿意花 10 颗番薯解锁吗？」；只有已解锁的彩色卡才放大看。
                //   长按（≥650ms）不受影响：黑白卡长按仍然直接存**黑白版**到相册。
                if (jieqiIsOwned(tapIdx + 1)) jieqiPhotoOpen(tapIdx);
                else jieqiUnlockAsk(tapIdx + 1);
              }
            } else jieqiPhotoClose();
          }
          return;
        }
        if (skinPanelOpen && (scene === 'menu' || scene === 'paused') && e && e.changedTouches && e.changedTouches.length) {
          var et = e.changedTouches[0];
          var endX = (et.clientX - offX) / fitScale;
          var endY = (et.clientY - offY) / fitScale;
          // 跟手拖拽收尾：吸附到最近一张，并消费掉本次触摸（不再触发点击）。
          if (endSkinWheelDrag()) { skinWheelPendingTap = ''; handleRelease(); return; }
          // 侧卡/箭头点击确认：整段触摸未演变成拖拽，才把它当作一次翻页点击。
          if (skinWheelPendingTap) {
            var pendingDir = skinWheelPendingTap;
            skinWheelPendingTap = '';
            rotateSkinWheel(pendingDir === 'prev' ? -1 : 1);
            handleRelease();
            return;
          }
          // 真机兜底：即使 touchstart 当帧热区尚未刷新，touchend 落在关闭区域也立即关闭。
          if (skinPanelCloseHit(endX, endY)) {
            triggerHaptic('light');
            playUiClickSound();
            closeSkinPanel();
            handleRelease();
            return;
          }
          var swipeDx = endX - lastTouchStartX;
          // 未进入拖拽的快速横扫：用位移兜底翻页，保证轻扫也能滚动滚轮。
          if (lastTouchStartX > 145 && lastTouchStartX < VIEW_W - 145 && Math.abs(swipeDx) >= 54) {
            rotateSkinWheel(swipeDx < 0 ? 1 : -1);
          }
        }
        handleRelease();
      } catch (err) { reportCaughtError('onTouchEnd', err); }
    }
    function onTouchCancel(e) {
      try {
        if (gateActive()) return;   // 封面期间吞掉取消
        touchActiveCount = 0;
        lastTouchEndMs = nowMs();
        jieqiPhotoTapArmedAt = 0; // 触摸被打断：取消长按/收回判定
        jieqiPhotoTapIdx = -1;
        if (jieqiFood.active) { jieqiFood.flinging = false; jieqiFood.vel = 0; jieqiFood.dragging = false; }
        handleRelease();
      } catch (err) { reportCaughtError('onTouchCancel', err); }
    }
    function onTouchMove(e) {
      try {
        if (gateActive()) return;   // 封面期间吞掉拖动
        if (!e || !e.touches) return;
        touchActiveCount = e.touches.length;
        if (e.touches.length) {
          var t = e.touches[0];
          var tx = (t.clientX - offX) / fitScale, ty = (t.clientY - offY) / fitScale;
          lastInputX = tx; lastInputY = ty; lastInputAt = nowMs();
          var _fdy = ty - lastTouchStartY;
          // [v229] 解锁弹窗独占输入：弹出期间不响应节气长卷 / 美食相册的滚动，
          //   否则弹窗（固定在屏幕中央）背后整页跟着滑，玩家会以为弹窗「挪走/卡住」。
          if (jieqiOpened && jieqiUnlockDlg.active) { lastTouchStartY = ty; return; }
          // [v154] 下滑随时打断：跑马灯/相片阶段上滑 → 直接落回全开网格并进美食相册，不等导览走完。
          //   只在还没进相册时拦截；已在相册里走下面的跟手滚动。上滑 = ty 变小（_fdy < -46）。
          // [v278] 节气照片打开态不再走「上滑瞬间收照片」拦截：滑动改由下面跟手滚动承担——
          //   照片随长卷页面上移，出框时由 jieqiFoodScroll 触发缩回动画（不再瞬间消失）。
          var _photoPhase = (jieqiPhase === 'viewPhoto' || jieqiPhase === 'viewPhotoIn' || jieqiPhase === 'viewPhotoOut');
          if (jieqiOpened && jieqiPhase !== 'closeOut' && !jieqiFood.active && _fdy < -46 && !_photoPhase) {
            jieqiPhotoTapArmedAt = 0; jieqiPhotoTapIdx = -1;
            if (jieqiPhase !== 'viewGrid') {
              jieqiMode = 'view'; jieqiSweepIndex = 24; jieqiPhase = 'viewGrid';
              jieqiPhaseT = 0; jieqiSelected = -1; jieqiPhotoK = 0; jieqiZoom = 1;
              jieqiFoodReset(); jieqiMusicStop(); jieqiViewMusicStart();
            }
            jieqiAutoTourCancel();
            if (jieqiFoodEnter()) lastTouchStartY = ty;
          }
          // [v278] 照片态也可跟手滚动：首次滑动先进长卷（照片保持打开、随页面位移），
          //   之后与网格态同一条路径滚动；拖动过清点击 arm，防止滚完抬起误判「快按收回」。
          if (jieqiOpened && (jieqiPhase === 'viewGrid' || _photoPhase) && jieqiFood.active) {
            if (Math.abs(_fdy) > 2) { jieqiPhotoTapArmedAt = 0; jieqiPhotoTapIdx = -1; }  // 拖动过不算点击
            jieqiFoodScroll(-_fdy); lastTouchStartY = ty; // 跟手滚动
          } else if (jieqiOpened && _photoPhase && !jieqiFood.active && _fdy < -46) {
            jieqiFoodEnter(); lastTouchStartY = ty;   // [v278] 照片态首次上滑：先进长卷，本手势从下一帧开始滚
          }
          if (skinPanelOpen && skinWheelDragArmed) updateSkinWheelDrag(tx);
          else if (leaderboardOpen) { updateLeaderboardDrag(ty); }
          else if (scene === 'golden_skill') updateGoldenSkillSelection(tx, ty);
          else if (scene === 'paused') updatePauseSettingsDrag(tx);
          else if (scene === 'unlock_gate') updateUnlockGateWheelDrag(ty);
          else if (scene === 'editor' && !(editorState.fileDialog && editorState.fileDialog.open)) updateEditorDrag(tx, ty);
        }
      } catch (err) { reportCaughtError('onTouchMove', err); }
    }

    wx.onTouchStart(onTouchStart);
    wx.onTouchEnd(onTouchEnd);
    wx.onTouchCancel(onTouchCancel);
    wx.onTouchMove(onTouchMove);

    var editorMouseDown = false;
    function mousePoint(e) {
      var cx = e && e.clientX !== undefined ? e.clientX : (e && e.x !== undefined ? e.x : screenW * 0.5);
      var cy = e && e.clientY !== undefined ? e.clientY : (e && e.y !== undefined ? e.y : screenH * 0.5);
      return { x: (cx - offX) / fitScale, y: (cy - offY) / fitScale };
    }
    function onEditorMouseDown(e) {
      if (scene !== 'editor' && !leaderboardOpen && scene !== 'paused' && scene !== 'unlock_gate') return;
      var p = mousePoint(e);
      var pressNow = nowMs();
      if (pressNow - lastTouchStartMs < EDITOR_MOUSE_AFTER_TOUCH_IGNORE_MS &&
          Math.hypot(p.x - lastTouchStartX, p.y - lastTouchStartY) < 12) return;
      if (pressNow - lastEditorMousePress.at < EDITOR_MOUSE_EVENT_DEDUP_MS &&
          Math.hypot(p.x - lastEditorMousePress.x, p.y - lastEditorMousePress.y) < 3) return;
      lastEditorMousePress.at = pressNow;
      lastEditorMousePress.x = p.x;
      lastEditorMousePress.y = p.y;
      editorMouseDown = true;
      handlePress(p.x, p.y);
    }
    function onEditorMouseMove(e) {
      if (!editorMouseDown) return;
      var p = mousePoint(e); lastInputX = p.x; lastInputY = p.y;
      if (leaderboardOpen) updateLeaderboardDrag(p.y);
      else if (scene === 'paused') updatePauseSettingsDrag(p.x);
      else if (scene === 'unlock_gate') updateUnlockGateWheelDrag(p.y);
      else if (scene === 'editor' && !(editorState.fileDialog && editorState.fileDialog.open)) updateEditorDrag(p.x, p.y);
    }
    function onEditorMouseUp() {
      if (scene !== 'editor' && !leaderboardOpen && scene !== 'paused' && scene !== 'unlock_gate') return;
      editorMouseDown = false;
      if (leaderboardOpen) endLeaderboardDrag();
      else if (scene === 'paused') pauseSettingsDrag = '';
      else if (scene === 'unlock_gate') endUnlockGateWheel();
      else endEditorDrag();
    }
    function onEditorMouseWheel(e) {
      var p = mousePoint(e);
      var delta = e && e.deltaY !== undefined ? e.deltaY : (e && e.wheelDelta !== undefined ? -e.wheelDelta : (e && e.detail !== undefined ? e.detail * 20 : 0));
      if (!delta) return;
      if (leaderboardOpen) {
        if (!pointInRect(p.x, p.y, uiHotspots.leaderboardList)) return;
        cancelLeaderboardAutoScroll();
        leaderboardScrollY += delta * 0.72; clampLeaderboardScroll(); return;
      }
      if (scene === 'unlock_gate') {
        if (!pointInRect(p.x, p.y, uiHotspots.unlockGateWheel)) return;
        adjustUnlockGateWheel(delta); return;
      }
      if (scene !== 'editor' || (editorState.fileDialog && editorState.fileDialog.open) || !pointInEditorViewport(p.x, p.y)) return;
      zoomEditorBy(Math.exp(-delta * 0.0015), p.x, p.y);
    }
    function onEditorKeyDown(e) {
      if (scene !== 'editor' || (editorState.fileDialog && editorState.fileDialog.open)) return;
      var key = String((e && (e.key || e.code)) || '').toLowerCase();
      var code = e && (e.keyCode || e.which);
      if (key === 'delete' || key === 'backspace' || code === 8 || code === 46) deleteEditorSelection();
    }
    try { if (wx.onMouseDown) wx.onMouseDown(onEditorMouseDown); } catch(e) {}
    try { if (wx.onMouseMove) wx.onMouseMove(onEditorMouseMove); } catch(e) {}
    try { if (wx.onMouseUp) wx.onMouseUp(onEditorMouseUp); } catch(e) {}
    try { if (wx.onMouseWheel) wx.onMouseWheel(onEditorMouseWheel); else if (wx.onWheel) wx.onWheel(onEditorMouseWheel); } catch(e) {}
    try { if (wx.onKeyDown) wx.onKeyDown(onEditorKeyDown); } catch(e) {}
    try {
      if (canvas && canvas.addEventListener) {
        canvas.addEventListener('wheel', onEditorMouseWheel);
        canvas.addEventListener('mousedown', onEditorMouseDown);
        canvas.addEventListener('mousemove', onEditorMouseMove);
        canvas.addEventListener('mouseup', onEditorMouseUp);
      }
    } catch(e) {}

    wx.onHide(function() {
      try {   // [v236] 整段兜底：onHide 由 SDK 用 forEach 分发，回调抛错会被上报器接走并爆栈
      // [v226] 广告是全屏原生页，展示期间必然进后台；记下来作为兜底结算的旁证。
      if (pendingRewardedCallback) pendingRewardedHideSeen = true;
      try { saveProgress(); } catch (ignoreProgressSaveOnHide) {}
      try { flushMergedPersist(); } catch (ignoreMergedFlushOnHide) {}   // [v235] 合并窗口里还没写盘的进度，切后台前必须落地
      // [v5.9.26] 切后台/可能被回收前，把合并写盘还没落地的待补队列强制同步落盘。
      try { flushGiftOpsStorage(); } catch (ignoreOpsFlushOnHide) {}
      // 进入后台时同样静音（微信会暂停内部音频；这里保证 WebAudio 音效也不残留）
      if (settings.autoMuteExternalAudio) setExternalAudioBusy(true);
      stopSpinLoop();
      stopPortalTransitSound();
      if (scene === 'playing') setScene('paused');
      if (pendingShareRewardCallback) {
        // 原生通讯录/聊天选择界面已打开。保留当前死亡现场，回到小游戏时直接复活。
        shareReviveHideObserved = true;
        shareReviveHiddenAt = nowMs();
        persistReviveCheckpoint('share_pending');
      } else if (shareResumeGuardActive && scene === 'golden_skill') {
        // 玩家点击微信系统“查看分享页”可能导致小游戏进程被回收。
        // 保存已经发奖后的黄金番薯操作现场，冷启动时不重复发奖。
        persistShareResumeGuardCheckpoint();
      }
      } catch (eOnHide) { reportCaughtError('onHide', eOnHide); }
    });
    wx.onShow(function(options) {
      try {   // [v236] 同上：onShow 回调整段兜底，任何异常都不许进 errorReport
      lastTime = nowMs(); accumulator = 0;
      // 部分 iOS 设备从系统分享页/后台返回时可能得到零尺寸画布；仅在异常时恢复原始高质量尺寸。
      var expectedCanvasW = Math.max(1, Math.round(screenW * dpr));
      var expectedCanvasH = Math.max(1, Math.round(screenH * dpr));
      if (!canvas.width || !canvas.height || canvas.width !== expectedCanvasW || canvas.height !== expectedCanvasH) {
        canvas.width = expectedCanvasW;
        canvas.height = expectedCanvasH;
      }
      forceCanvasReset = true;
      renderAccumulator = renderInterval;
      ensureAudio();
      // 回到前台：外部声音（通话 / 其它 App 的音频）此时已不再占用，按静音前的快照恢复原本设置。
      // 无条件解除，避免玩家中途关掉开关后卡在静音状态。
      setExternalAudioBusy(false);
      refreshEconomyState();
      // [2026-11-15] 累计登入天数：跨天挂后台再回来也算今天登入过（函数内部按日期去重）。
      try { markLoginDay(); } catch (ignoreMarkLogin) {}
      try { autoGrantLoginDaysSkins(); } catch (ignoreSkinGrantShow) {}
      // [2026-11-16] 先读待弹奖励，再跑组合解锁：让解锁能判断「弹窗已覆盖该皮肤」而不重复叠横幅。
      try { loadVenueReward(); } catch (ignoreVenueRewardShow) {}
      try { autoGrantComboVenueSkin(); } catch (ignoreComboGrantShow) {}
      // [2026-10-31 需求2] 回到前台：用云端台账校正黄金番薯（并补交离线期间的发放/消耗），节流 60 秒。
      resyncGiftFromCloudThrottled(60000);
      // [v223] 回到前台：节气广告的番薯如果还在等待中，立刻踢一次任务泵（挂起期间云端多半已经到账，
      //   回来第一跳就按云端事实判定，玩家一眼看到「到账成功 +1」，不用重看广告也不用再点任何东西）。
      try { if (jieqiJob) jieqiJobKick(); } catch (eJieqiShowKick) {}
      // [v226] 看完广告回到小游戏 → 先让广告收口（onClose 优先，丢了/玩家停久了就按展示时长兜底判定），
      //   保证「看完了就必到账」，不需要玩家再去点任何领取按钮。
      try { rewardedAdSettleOnResume(); } catch (eAdResumeSettle) {}
      if (pendingShareRewardCallback) {
        var elapsed = nowMs() - pendingShareRewardStartedAt;
        // 微信不提供可靠的收件人与发送结果。只有经历分享界面的前后台切换后才计奖；
        // 极少数基础库不触发 onHide 时，以停留时间作为兼容兜底。
        if (shareReviveHideObserved || elapsed >= 900) {
          restoreReviveCheckpoint(false);
          rewardDialogInputLockedUntil = 0;
          completePendingShareReward(true, '');
        }
      }
      if (shareResumeGuardActive && scene === 'golden_skill') {
        // 分享返回后原生“转发成功”弹窗仍可能覆盖在游戏上方。
        // 立即刷新保护检查点，保证点击“查看分享页”触发重新载入时仍能恢复原死亡现场。
        shareViewPageResumePending = true;
        persistShareResumeGuardCheckpoint();
      }
      if (rewardDialog.active) syncRewardDialogAvailability();
      flushPendingLeaderboardSubmission();
      } catch (eOnShow) { reportCaughtError('onShow', eOnShow); }
    });
    // 音频被系统/其它 App 占用（来电、语音或视频通话、闹钟、其它 App 放视频或音乐）：
    // 进入"外部有声"状态，游戏 BGM 与全部音效静音；中断结束后再按玩家自己的开关恢复。
    wx.onAudioInterruptionBegin && wx.onAudioInterruptionBegin(function() {
      try {   // [v243] SDK 用 forEach 分发，回调抛错会被上报器接走并爆栈
      if (!settings.autoMuteExternalAudio) { stopSpinLoop(); stopPortalTransitSound(); return; }
      setExternalAudioBusy(true);
      } catch (eAudIntBegin) { reportCaughtError('audioInterruptBegin', eAudIntBegin); }
    });
    wx.onAudioInterruptionEnd && wx.onAudioInterruptionEnd(function() {
      try {   // [v243] 同上：任何异常降级成 [caught] warn，不进 errorReport
      ensureAudio();
      // 外部声音结束：立刻按快照恢复原本的音乐 / 音效设置
      setExternalAudioBusy(false);
      // 极少数机型在中断结束后内部音频仍处在挂起态，延迟一拍再补一次恢复，确保真的出声。
      if (typeof setTimeout === 'function') {
        setTimeout(function() {
          ensureAudio();
          setExternalAudioBusy(false);
          refreshSfxOutput();
          // 中断期间被系统回收的 BGM 实例在这里补播回来
          if (settings.musicOn && bgmState.enabled && bgmState.currentPath && !bgmState.inner) playBgmPath(bgmState.currentPath);
          if (scene === 'playing' && player && !portalState.entryActive) updateSpinLoop();
        }, 400);
      }
      } catch (eAudIntEnd) { reportCaughtError('audioInterruptEnd', eAudIntEnd); }
    });

    initCloudLeaderboard();
    // [v190] 启动预拉一次云端榜：换设备/清存储后本地 leaderboard 为空，旧版只在开榜时才拉，
    //   拉取失败首页奖杯榜与暂停榜就是空白。启动后错峰 1.5s 拉一次并落地缓存，开榜即有真实数据。
    try { if (typeof setTimeout === 'function') setTimeout(function () { refreshLeaderboardFromCloud(function () { try { computeGlobalLeaderboardView(); } catch (eRevLB) {} }); }, 1500); } catch (eBootLB) {}
    initRewardedVideoAd();
    initInterstitialAd();
    initNativeAd();
    logAdUnitStatus();
    // [2026-11-15] 启动即计入「累计登入天数」（同一天去重），皮肤解锁条件依赖它。
    // 必须在 claimDailyLogin 之前跑：每日登录奖励回包会覆盖 loginStreak，但不影响 loginDays。
    try { markLoginDay(); } catch (ignoreMarkLoginBoot) {}
    // 达成累计天数门槛 → 当场发放对应皮肤（蛛侠 3 天 / 蝠侠 7 天），并写云端台账。
    try { autoGrantLoginDaysSkins(); } catch (ignoreSkinGrantBoot) {}
    // [2026-11-16] 小青组合解锁（蛛侠+蝠侠+现场扫码），在累计皮肤发放之后跑。
    //   先读待弹奖励（loadVenueReward）再解锁：弹窗已宣告同一皮肤时不重复叠横幅。
    try { loadVenueReward(); } catch (ignoreVenueRewardBoot) {}
    try { autoGrantComboVenueSkin(); } catch (ignoreComboGrantBoot) {}
    initAudio();
    warmCelebrationAudio();   // [v240] 庆祝音效在静止画面预热
    // 黄金番薯云端账户：进游戏先从云端拉取权威余额（get 直接覆盖本地，修掉本地污染值 60 泄漏），
    // 拉完再发每日登录奖励（claim_login 服务端幂等，最终余额覆盖本地）。串行避免 get 旧快照覆盖奖励。
    // 整条异步链（get → claim_login）完成才置 giftReady=true，在此之前「每日登录」弹窗不弹，
    // 确保首屏显示的是同步后的正确余额，不再闪现陈旧的「口袋里尚有 0 颗」。
    try {
      initGiftFromCloud(function () {
        try {
          claimDailyLogin(function () {
            giftReady = true;
            lastGiftResyncAt = Date.now();   // 刚同步过：首页 15 秒内不再重复拉取
            flushGiftOps();                  // 补交离线期间没送达的发放/消耗
          });
        } catch (ignoreDailyLogin) { giftReady = true; }
      });
    } catch (ignoreGiftCloud) { giftReady = true; }
    // 看门狗：云端异常卡住时最多 3 秒后放行弹窗（回退本地余额），避免清缓存后点「开始」无反应。
    try { if (typeof setTimeout === 'function') setTimeout(function () { giftReady = true; }, 3000); } catch (e) {}
    var bootStoredReviveCheckpoint = loadPersistedReviveCheckpoint();
    bootReviveResumePending = !!(bootStoredReviveCheckpoint &&
      (bootStoredReviveCheckpoint.action === 'share_pending' || bootStoredReviveCheckpoint.action === 'ad_pending' ||
       bootStoredReviveCheckpoint.action === 'claimed' || bootStoredReviveCheckpoint.action === 'share_resumed'));
    if (bootReviveResumePending) reviveCheckpoint = bootStoredReviveCheckpoint;
    setScene(bootReviveResumePending ? 'loading' : (skipLoadingPage ? 'menu' : 'loading'));
    if (scenePackageReady) ensureStageBackgroundAsset(runtimeLevel);
    requestAnimationFrame(loop);
    // 首个可交互画面先提交，再分批解码非首屏图片与音频，避免启动瞬间主线程拥塞。
    startDeferredImageBatch(2, 45);
    onPackageReady('res_core', function () { if (typeof setTimeout === 'function') setTimeout(loadAllAudioFiles, 1200); else loadAllAudioFiles(); });
    resumeStoredReviveCheckpoint(bootStoredReviveCheckpoint);
  }
};

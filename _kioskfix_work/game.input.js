// 超级舌阿蜥·三侠版 V5.9.68（[2026-11-18] 用户真机验证短广告已成功调用，撤回 V5.9.67 的文案替换：
//   把玩家可见文案里的「广告」恢复为「短广告」（共 10 处，还原到 V5.9.67 改动前状态）。
//   仅文案回滚；multiton:true 根因修复、广告位ID、分发规则、玩法零改动。V5.9.66 的 multiton 修复仍保留）。
// 超级舌阿蜥·三侠版 V5.9.66（[2026-11-18] ★真·根因修复★ 短广告真机仍播 30 秒长广告：
//   官方文档确认「MP 后台对单个广告位设的时长档(6-15/6-30秒)，只有启用多例模式 multiton:true 的广告单元才生效」。
//   此前 wx.createRewardedVideoAd 未传 multiton（默认 false）→ 后台给短位 adunit-5de428... 设的 6-15 秒不生效 →
//   微信按默认广告池下发(常见30秒)。本次仅 core_runtime.js getRewardedAdByKind 加 multiton:true；广告位ID/分发规则/HUD/网页端零改动）。
// 超级舌阿蜥·三侠版 V5.9.65（[2026-11-18] 澄清广告日志文案，零玩法改动：用户把启动自检日志「长=回退默认(30秒位待建)」误读成
//   「点短广告走了长广告」。经查点击链路正确（reward_potato_short_ad→potato_short_ad→showRewardedAd('revive_short',...,'short')→短位ID）。
//   ① 启动清单日志加「【仅配置清单·非点击结果】」前缀并说明长位留空与点击无关；② 点击日志加「★本次点击实际播放★」标记。
//   仅改 core_runtime.js 两行 console 文案；广告位ID/分发规则/HUD/网页大屏端/云端口径零改动）。
// 超级舌阿蜥·三侠版 V5.9.64（[2026-11-18] 用户要小青大小与白娘子一样：撤回 V5.9.63 的「整图宽+scale0.88 缩小」（脸偏小），
//   改回与白娘子同档 span0.83/scale1.0/fy0.30 填满圆——脸/头等大、半身照、头不裁；发辫末梢轻微贴边可接受。仅 render_runtime.js）。
// 超级舌阿蜥·三侠版 V5.9.63（[2026-11-18] ①小青头发仍被圆边切：span 已到图宽上限仍切，改「源框整图宽 + 目标按 scale 0.88 缩小居中」，
//   几何验证发辫/发饰最小边缘余量 0.087、脸居中清楚(四周露金底)。②薯王头像偏左，fx 0.50→0.44 右移置中。仅 render_runtime.js）。
// 超级舌阿蜥·三侠版 V5.9.62（[2026-11-18] 修小青头像头发被切：小青发辫/花饰/绿发带横向跨度大，0.83 半身取景切两侧发辫。
//   为小青单独加专属取景 BADGE_HALF_OVERRIDE{xiaoqing: fx.50/fy.30/span.95}，头发完整收进圆且脸清楚；其余皮肤 0.83 不变，阿蜥像素图不变。仅 render_runtime.js）。
// 超级舌阿蜥·三侠版 V5.9.61（[2026-11-18] 用户口径变「面部居中的半身照」：其余 5 皮肤徽章由 V5.9.60 全身 contain
//   改为按脸中心(fx/fy)取景、span 统一 0.83——脸居中偏上、清楚、含肩和上身、头饰完整；比头部特写取景大、比全身照脸大。
//   阿蜥 V5.9.59 像素图整图 cover 不变。删去不再用的 BADGE_FULL_BOX 表。仅 render_runtime.js）。
// 超级舌阿蜥·三侠版 V5.9.60（[2026-11-18] 用户要求「其他所有人物头像也全身照」：其余 5 皮肤徽章由头部焦点裁剪
//   改为整张全身照——按预标内容框(BADGE_FULL_BOX)裁透明边后，整图等比 contain 进圆(留4%边距)，
//   全身从头到脚+头饰手脚完整不裁，宽度方向露金底为必然取舍。阿蜥 V5.9.59 正方形全身 cover 不变。仅 render_runtime.js）。
// 超级舌阿蜥·三侠版 V5.9.59（[2026-11-18] 阿蜥徽章头像改用官方像素肖像 res_ui/ui/axi_avatar_pixel.jpg 的
//   「整张全身照」——用户要求全身照且头不可裁切。720x720 正方形整图 cover 填满圆，圆切四角蓝底不影响角色，
//   头完整居中；暖身动画降为未加载时兜底。其余 5 皮肤头部焦点裁剪不变。仅 render_runtime.js）。
// 超级舌阿蜥·三侠版 V5.9.58（[2026-11-18] 左上角徽章改为「以头部为中心」裁剪：立绘都是全身像、头在上半部，
//   原整图 contain 进小圆会把头挤到边缘被弧线切掉。现按每皮肤头部焦点(fx/fy/span)裁一块正方形填满圆，
//   6 皮肤头部完整居中；阿蜥暖身帧同样按头焦点裁并保留动效。仅 render_runtime.js，三格番薯/名称逻辑不变）。
// 超级舌阿蜥·三侠版 V5.9.57（[2026-11-18] 左上角 HUD 新规则：徽章图片改为「当前穿戴皮肤的立绘」、
//   徽章下方文字改为「皮肤名称」（阿蜥/蛛侠/蝠侠/薯王/白娘子/小青），取代原微信头像+玩家昵称。
//   立绘未就绪时回退 360 精灵首帧/通用头像，极端情况再退微信头像，保证不留空；三格番薯 UI 与位置不变。
//   仅改 render_runtime.js 的 drawCharacterBadge；皮肤数据走 cfg.activeSkin（每帧刷新，换装实时生效）。
//   仅微信小游戏端；网页大屏端/复活广告规则/云端账本/纯净沙盒口径零改动。
// 超级舌阿蜥·三侠版 V5.9.56（[2026-11-18] 修正复活广告判定维度 + 加诊断日志：
//   ① 根因：复活弹窗旧逻辑用「库存 bank>0/bank<=0」判定短/长广告 → 用户用掉 3 格番薯后库存同时归零，
//      被判去长广告（回退默认 30 秒位），表现为「点复活弹 30 秒」。现改为按「3 格额度 quotaLeft」判定：
//      3 格用尽→短广告(15秒档)复活主路径（无论库存）；长广告降为此外规则（额度未用尽却库存=0 时兜底）。
//   ② 闭环：3 格用尽后库存往往=0，短广告看完补 1 颗（送1用1净0）→ 保证能弹射复活、不卡死。
//   ③ 诊断日志：showRewardedAd 打印 reason/kind/adUnitId，区分「代码走错分支」与「后台广告位时长档未设15秒」。
//   广告位 ID 配置不变；网页大屏端/云端账本/纯净沙盒口径不变。
// 超级舌阿蜥·三侠版 V5.9.55（[2026-11-18] 填入短广告位真实 ID adunit-5de42852a3b83ae6 到 shortRewardedAdUnitId：
//   此前短广告位留空 →「看短广告」复活回退到默认 30 秒位；现已填 15 秒档真实 ID，分发逻辑零改动。
//   仅填配置 ID；复活规则/HUD/云端账本/网页大屏端口径不变）。
// 超级舌阿蜥·三侠版 V5.9.54（[2026-11-18] 修复「三格番薯额度扣满后仍能继续游戏内弹射救援」：
//   游戏内 10 秒救援窗口入口 requestGoldenSkill 此前只查口袋库存、不查本命额度 → 三格全黑后继续弹射。
//   现额度满(revivePotatoUsed>=3)直接 return false → 走真实死亡 → 复活弹窗（必须看广告）。复活路径不受影响。
//   仅微信小游戏端；网页大屏端、云端账本口径不变）。
// 超级舌阿蜥·三侠版 V5.9.53（[2026-11-18] HUD 再次对调：三格番薯回头像右侧、昵称到头像正下方；
//   仅调整 render_runtime.js 两个绘制函数的坐标，玩法/复活规则/扣格/云端口径零改动；仅微信小游戏端）。
// 超级舌阿蜥·三侠版 V5.9.52（[2026-11-18] HUD 上下对调回来：昵称回头像右侧上方、三格番薯到头像正下方；
//   仅调整 render_runtime.js 两个绘制函数的坐标，玩法/复活规则/扣格/云端口径零改动；仅微信小游戏端）。
// 超级舌阿蜥·三侠版 V5.9.51（[2026-11-18] HUD 对调 + 番薯救援扣格 + 复活必看广告：
//   ① 左上角 HUD 对调：微信头像「正下方」= 玩家昵称，头像「右侧」= 三格放大番薯(30px)；
//   ② 修复「死亡时救援没扣格」根因：游戏内落地 10 秒窗口的番薯弹射救援(applyGoldenSkill)
//      此前只扣库存/点数、未累加额度计数 → 左上角三格不变黑。现成功弹射一次扣一格；
//      超时不用则直接死亡、不扣番薯（原本就不扣，符合规则）。救援窗口 4.5s→10s；
//   ③ 真死后复活必须先看短广告 → 恢复落地状态 → 用 1 颗番薯弹射复活，短广告不赠送；
//      库存=0 强制长广告送 1 颗再弹射。关闭免广告「直接扣番薯原地复活」出口；
//   ④ 仅微信小游戏端；网页大屏端（无复活）、云端账本、幂等、纯净沙盒口径不变。
// 超级舌阿蜥·三侠版 V5.9.50（[2026-11-18] 复活规则改版：每命 HUD 三格番薯额度 + 短/长两段广告复活：
//   ① 每命 HUD 左上角新增 3 格番薯额度，每次「番薯复活」消耗 1 格并置黑；
//   ② 三格用尽后再次死亡→看「短广告位」(后台 15 秒档) 才能用 1 颗黄金番薯复活，短广告不赠送番薯；
//   ③ 账户番薯库存=0 时→强制看「长广告位」(后台 30 秒档)，看完赠送 1 颗并复活；
//   ④ 新增配置项 reviveQuotaPerLife / shortRewardedAdUnitId / longRewardedAdUnitId；
//      长短广告位未填时自动回退到现有 rewardedVideoAdUnitId（时长暂不区分，后台建好再填）。
//   ⑤ 云端账本、幂等、纯净沙盒口径不变；网页大屏端（无复活）不受影响。
// 超级舌阿蜥·三侠版 V5.9.49（[2026-11-16] 审核合规文案调整，逻辑与玩法零改动：
//   ① 玩家可见文案去掉「扫码」动作词，改为「现场参与可获得 / 现场活动解锁」，
//      依据《微信小程序平台常见拒绝情形》3.2.1 仅禁诱导分享/关注/下载/添加，
//      线下活动奖励本身合规，但含动作词的表述易被机械判定为站外引流，故回避。
//   ② 判定逻辑、解锁口径、弹窗、云端、网页版全部未改；仅改 5 处展示字符串。
// 超级舌阿蜥·三侠版 V5.9.48（[2026-11-16] 上线前复核修复，玩法未动：
//   ① 只按云端真实发放结果弹「你已获得 X」：venueGrant=null（非杭州站点，如上海 sh01）不弹也不记「曾扫码」；
//      granted=false（本来就拥有白娘子）不重复弹，避免老玩家每次扫码开局都被「你已获得」骚扰；
//      小青仅在「本地已有蛛侠+蝠侠且尚未拥有小青」时计入（本次扫码会真正解锁它）。
//   ② 弹窗立绘是按需解码资产：解码未完成先不弹（最多等 2.5s 兜底），主标题按卡片宽度自动缩字号，
//      窄屏（320pt）不再顶出卡边；弹窗已宣告的皮肤不再叠一条「已解锁」横幅。
// 超级舌阿蜥·三侠版 V5.9.47（[2026-11-16] 现场扫码解锁白娘子/小青正式开放，玩法未动：
//   ① 白娘子、小青从「现场限定锁」移除（SKIN_EVENT_LOCKED 清空），确认开放可穿戴。
//   ② 小青解锁口径改为「蛛侠 + 蝠侠 均已解锁 + 现场曾扫码」（unlock.type='combo_venue'），
//      达标自动解锁并写云端台账；面板按钮/条件文案同步，未达标弹条件说明。
//   ③ 现场扫码 confirm_start 成功后，进游戏 menu 弹出「你已获得 X」带立绘卡片（白娘子/小青，可点击翻页关闭），
//      数据只走本地 storage（venue_scan_done / venue_reward），不改云函数、不碰网页版。
//   ④ 现场限定提示文案改为「杭州开心宇宙现场 / 扫码可获得」。
//   现场扫码标记双证据：本地 storage 标记 或 已拥有白娘子（云端 venue_grant 只来自现场扫码）。
// 超级舌阿蜥·三侠版 V5.9.46（[2026-11-15] 发版数据安全加固，玩法未动：
//   用户红线：「这个版本不可以影响现在玩家已解锁的皮肤，以及番薯数量」。
//   ① 沙盒开关判定收紧：devFreshMode 由 `String(v)==='1'` 改为 `v === '1'` 严格比对。
//      旧写法下 storage 里存数字 1 也会命中沙盒（String(1)==='1'），属潜在误触发面；
//      现在只认字符串 '1'，其他任何形态（0/true/'yes'/数字1/空/对象）一律视为未开启，走真实数据。
//   ② 新增发版数据安全门禁 `_release_safety_test.js`（38 项，抽真函数 + mock storage 跑行为断言）：
//      A 真实玩家皮肤不被收回（老档 4 皮肤全在 / 只买过蝠侠的不缩水 / 穿戴保持 / 残缺档仍不白送）；
//      B 真实玩家番薯不动（37→37、0→0、totalEarned/cloudBank 不变、残缺档不产生 NaN）；
//      C 真实玩家不碰沙盒键、三个存档照常写盘、剩余次数不被强制重置；
//      D 沙盒只在本机有 '1' 时生效，且三个存档一个都不写盘；
//      E 机制层：syncGiftToCloud 不发云调用、flushGiftOps 推事件而非绝对余额、
//        结算对账在 cloudBank 未知时先 get、单次补扣/补发有上限（20/5）、
//        启动以服务端 potatoBank 为权威、生产代码零写入沙盒键。
//   结论：线上玩家（无该 storage 键）的皮肤 owned、穿戴、番薯 potatoBank/totalEarned/cloudBank
//        全部按原值读写，唯一的增量是「累计登入天数」新字段（只加不减，用于新皮肤解锁条件）。）
// 超级舌阿蜥·三侠版 V5.9.45（[2026-11-15] 本地「纯净新玩家沙盒」扩到番薯与次数，玩法未动：
//   需求：本地开发者工具要能反复回到「无皮肤解锁 / 番薯 0 颗 / 每日 2 条命」，且每日赠送 2 颗照常生效。
//   难点：番薯台账按 openid 存在云端 account 集合，只清本地缓存必然被 account.get 覆盖回来。
//   做法：storage 里置 super_tongue_axi_dev_fresh='1' 后进入沙盒（线上玩家永远没有这个键 → 零影响）：
//     ① 皮肤只 classic（不读存档、不迁移、不回填云端 unlockedSkins）；
//     ② 番薯从 0 颗起；initGiftFromCloud 不拉云端；每日登录 / 每日任务走本地记账（登录 +2 颗，弹每日福利）；
//     ③ 今日次数按配置重发（dailyFreePlays=2），无冷却、无残留；
//     ④ 所有沙盒值 **不写盘**、云端零写入（claim_login / credit_task / grant_ad / spend / grant_skin
//        全部绕开），因此本机真实存档与云端台账一个字节都不会被改。
//   退出：wx.removeStorageSync('super_tongue_axi_dev_fresh') 后重新编译，立刻回到真实数据。
//   门禁：`_skin_fresh_mode_test.js` 扩到 44 项（皮肤迁移 + 番薯/次数的源码接线全断言）。）
// 超级舌阿蜥·三侠版 V5.9.44（[2026-11-15] 修「新号也能穿蛛侠/蝠侠/薯王」+ 加本地纯净测试开关，玩法未动：
//   用户现场：清过本地缓存，三个收费/条件皮肤依旧能直接穿戴。
//   ① 真因1（代码 bug）：sanitizeSkinState 只判 `!isFinite(skinGrantVersion)` 就当测试期老存档 →
//      把 owned 全部置 true。于是 `{}` 这种残缺存档（含调试命令手动写入的对象）也被判为老存档 → 三皮肤白送。
//      修法：老存档迁移必须同时满足「确实带 owned 记录（非空对象）」；新玩家/残缺档只拥有 classic。
//   ② 真因2（我之前判断错了）：皮肤**有**云端回填——initGiftFromCloud 收到 account.get 的
//      unlockedSkins 后会把本地 owned 置 true。本机账号历史解锁记录在云端台账里，所以清本地缓存必然被补回来。
//   ③ 新增本地测试开关 storage `super_tongue_axi_dev_fresh = '1'`（仅本机有该键才生效，线上玩家永远没有 → 零影响）：
//      强制新玩家皮肤态（只 classic、穿戴 classic）+ 跳过云端皮肤回填 + 跳过累计登入自动发放 + **不写盘**
//      （避免把本机真实皮肤存档覆盖掉）。删掉该键重新编译即恢复，云端记录全程只读不写。
//   ④ 顺带：迁移补 unlockedAt 时只给「确实拥有」的皮肤写时间戳（旧写法把未拥有的蛇娘也记成已解锁）。
//   ⑤ 新增门禁 `_skin_fresh_mode_test.js`（28 项，抽真函数注入 mock storage 跑行为断言）。）
// 超级舌阿蜥·三侠版 V5.9.43（[2026-11-15] 紧急修黑屏，玩法未动：
//   现场 Console：`[caught] draw #2..#5 → skinUnlockTipRemain is not defined`，画面全黑一帧都画不出。
//   ① 根因：V5.9.41 下发皮肤弹层时写了 `var _skinTipRemain = skinUnlockTipRemain();`，
//      但 `skinUnlockTipRemain` 这个函数从来没定义过（皮肤弹层只有 skinUnlockTip.until 时间戳）。
//      调用点位于每帧都会跑的 render 数据组装里 → 每帧抛 ReferenceError →
//      被外层 try/catch 吞成 [caught] draw #N，等于整个绘制流程每帧中断，所以是黑屏而不是缺少某个元素。
//   ② 修法：不再依赖外部函数，直接由 until 时间戳现算
//      `Math.max(0, (skinUnlockTip.until - nowMs()) / 1000)`，未触发时 until=0 → 下发给渲染端 null。
//   ③ 新增门禁 `_undef_fn_check.js`：node --check 只查语法、查不出「调用了不存在的函数」；
//      该脚本逐行扫全工程「无点号前缀」的调用名与本文件声明集比对（正则/CSS/提示文案等误报走带注释白名单），
//      当前 989 个调用全部有声明。以后每次改动建议先跑它。
//   ④ 教训：任何新增在 draw/update 热路径上的引用，必须先跑一次全工程门禁再编译，
//      「语法通过」不等于「能跑起来」。）
// 超级舌阿蜥·三侠版 V5.9.42（[2026-11-15] 修「获得条件弹层的字超出格子」，玩法未动：
//   用户截图现场：金框底边 y=520，第二行白字底部 y=525 → 压出边框 5px。
//   ① 根因：drawSkinUnlockTipOverlay 从未显式设置 ctx.textBaseline，继承了上游绘制残留的基线模式；
//      边框走绝对坐标、文字却随基线模式浮动，两者相对关系失配，行数一多就压边；
//   ② 修法：显式 ctx.textBaseline='middle'，并把排版改成「框高撑满可用区 + 每行文字按 lineH 行槽居中」，
//      最后一行槽底 ≤ 框内内容底边 → 数学上不可能出框；
//   ③ 框的顶边贴能力框上沿之上 8px（不顶滚轮箭头）、底边贴「查看条件」按钮上沿 -14（不压按钮），
//      顺带消除旧版浮层顶部露出半截「能力」标题的观感问题；
//   ④ 极端长文案（≥4 行）自动压缩行距至最低 22px，仍保证完整可见；
//   ⑤ 新增门禁 _skin_tip_layout_test.js：从源码抽真函数 + mock ctx，跑 3 种继承基线 × 2/3/4 行文案，
//      断言每行文字上下边界均落在框内且不压按钮。）
// 超级舌阿蜥·三侠版 V5.9.41（[2026-11-15] 皮肤获得条件正式化 + 皮肤栏位点击弹说明，玩法未动：
//   用户口径「目前已解锁的人物皮肤保持原状态；新玩家累计登入三天(可不连续)得蛛侠，累计登入七天得蝠侠；
//   薯王需消耗 25 颗黄金番薯购买解锁；在皮肤栏位做会弹出的字体，点击时说明获得条件」。
//   ① SKIN_TEST_UNLOCK_ALL true → false，条件判定正式生效；
//   ② 新增 giftState.loginDays / loginDaysMark 与 markLoginDay()：打开小游戏的自然日累计 +1，
//      同一天去重、不要求连续；启动与 wx.onShow 各调一次（老存档按 loginStreak 兜底，不会凭空多给）；
//   ③ 蛛侠 unlock 改 login_days:3、蝠侠改 login_days:7（原 login_streak 连续口径，语义已改）；
//      薯王 cost 20 → 25；
//   ④ 已解锁不收回：新增 SKIN_GRANT_VERSION，旧存档（无版本号，即测试期全开期间玩过）一次性固化当时
//      全部可用皮肤，之后新建档只拥有 classic，走新条件；
//   ⑤ 皮肤面板点击弹层：skinUnlockTip + showSkinUnlockTip（翻卡/点按钮/未达成时弹出「获得条件」多行文字），
//      渲染端 drawSkinUnlockTipOverlay 画金边浮层（自动折行 + 淡入淡出），未获得时按钮上方提示「点击卡片查看获得条件」；
//   ⑥ 薯王购买 25 颗走 spendGoldenPotato 真实扣减，买完立刻把净值补进静默云队列（避免退出后番薯回滚）。）
// 超级舌阿蜥·三侠版 V5.9.40（[2026-11-15] 每日 2 次游戏机会 + 20 分钟冷却修复，玩法未动：
//   用户口径「每天送两次游戏次数，更多需要看广告，或是冷却 20 分钟（首页右上角倒计时）」。
//   ① dailyFreePlays 1 → 2；新增 PLAYS_GRANT_VERSION，改配置当天立即按新额度重新授额
//      （否则老存档当天仍按旧上限钳制，表现为"改成 2 次了还是只给 1 次"）；
//   ② 根因：consumePlayEnergy 只减次数、从不写 recoverAt，renders 层拿到的 recoverSeconds 恒为 0，
//      回退到常量显示成**静止的 20:00** —— 这就是"倒计时没有成功启用"。
//      现由 startRecoveryIfNeeded() 在次数归零时起钟，tickEconomyRecovery() 纯时间戳推进，
//      到点自动 recoveredPlay=1 并在首页变绿字「满血复活!」；
//   ③ 「次数不足」弹窗原来只有"看广告"一条路，现补上同款冷却区（或等待 20:00 自动恢复 1 次）。）
// 超级舌阿蜥·三侠版 V5.9.39（[2026-11-15] 根治结算卡顿，玩法未动：
//   现场 `[jank] 帧间隔 2660ms scene=score_tally` 有两个阻塞源叠在一起：
//   ① 开放数据域首次创建（wx.getOpenDataContext）是同步阻塞的，上一版固定在「提交成绩后 500ms」
//      预热，正好砸进仍在滚动的计分板 → 现改为轮询等待安全窗口：只有当前场景是 menu 且已停留
//      ≥800ms 才创建，滚分/对局/下一关一律不碰开放域；
//   ② 静默云队列原本在「滚分结束」就发（tallyComplete），而工具里 wx.cloud.callFunction 同步
//      阻塞约 1 秒，会把滚分结尾的传送门过渡/下一关浮现整段冻住 → 现改为计分板整段不发，
//      等玩家真正离场（next_level / menu / leaderboard / game_over）才同步。
//      数据安全由 flushGiftOps 落盘队列兜底，强杀也不丢。）
// 超级舌阿蜥·三侠版 V5.9.38（[2026-11-15] 三个广告位全部接通（激励视频 / 插屏 / 原生模板），玩法未动：
//   ① nativeAdUnitId = adunit-77f110fbf727823e（后台自定义模板「多格子」样式）；
//   ② 官方示例的 createCustomAd 只给 left/top/width 且缺必填 adIntervals、还把 top 写 0（会盖在画面左上角），
//      本项目实现为：adIntervals=30、初始贴屏幕底边、真实高度在 onResize 里取、留白不足直接不展示；
//   ③ 至此 [ad] 自检应显示 3/3 就绪）
// 超级舌阿蜥·三侠版 V5.9.37（[2026-11-15] 插屏改到「回首页前」触发，玩法未动：
//   ①原触发点在 openReviveRewardDialog()——死亡瞬间、复活面板同时打开，全屏插屏会把
//     「要不要看视频复活」的决策盖住，直接压低本作最值钱的激励视频观看率；
//   ②现统一到 returnToMenuAfterGameOver()（点返回首页 / 排行榜自动退出 / 结算页退出三条路径）
//     ——此时玩家已决定离开本局，是真正的自然断点；因只在回首页触发，天然每局最多一次；
//   ③节流 90 秒 → 180 秒，避免「复活后再死」被判超频；调用处 try/catch，广告失败不影响回菜单；
//   ④复活面板不再与插屏互斥，底部原生模板广告改回按留白无条件判断。
//   插屏 ID：adunit-5b721694ac7b1518（后台「超舌·插屏_阵亡结算」））
// 超级舌阿蜥·三侠版 V5.9.36（[2026-11-15] 广告位填写体验改造 + 启动自检，玩法未动：
//   ① monetization_config 重排为「★只有这三个空需要你填★」，把三个 ID 集中在最上面，
//      每个 ID 上方直接写清后台选哪个类型、用在哪、拿到长什么样、留空会怎样；
//   ② 新增 logAdUnitStatus()：编译启动时打印一行 `[ad] 广告位自检：…（n/3 就绪）`，
//      填完 ID 不用猜有没有生效，看这一行即可；格式不对（缺 adunit- 前缀/偏短）会直接点出来；
//   ③ devGrant* 若被误改为 true，自检会打 warn 提醒上传前改回 false）
// 超级舌阿蜥·三侠版 V5.9.35（[2026-11-15] 接入腾讯广告·原生模板广告位，玩法未动：
//   ①官方核实：wx.createGridAd 自基础库 2.30.2 起停止维护（本项目 2.30.4 已超过），
//     wx.createBannerAd 自 3.5.5 起停维，官方统一推荐 wx.createCustomAd（2.11.1+），
//     后台选「原生模板广告 → 矩阵格子」模板即得到格子广告的视觉形态；
//   ②新增 nativeAdUnitId（留空=不展示），只放奖励弹窗打开时的屏幕底边，
//     面板底部留白 = (960-panelH)/2 不足就直接不展示，绝不压住按钮；
//     首页底部 828~960 全是热区（PLAY/排行榜/皮肤），所以首页不放；
//   ③与插屏互斥（插屏已全屏覆盖就不叠底部广告），弹窗关闭/回到对局立即 hide；
//   ④全链路 try/catch，广告任何异常都不影响玩法。激励视频与插屏逻辑原样保留）
// 超级舌阿蜥·三侠版 V5.9.34（[2026-11-14] 结算卡 2.6 秒的真凶＝结算时顺带创建了开放数据域，玩法未动：
//   上一版把兜底放行写成 setTimeout(1500ms) 是错的——现场 `[jank] 帧间隔 2603ms` 正好说明开放域首次加载
//   要 2.6 秒，1.5 秒放行时它还在加载，消息照样被缓冲、注册后批量分发、IDE 注入层递归爆栈。
//   现在改成「榜单没被真正打开过就一条消息都不发」（openDataLive 闸门，删掉一切定时放行）；
//   更进一步：提交成绩/设置测试数据**不再触发开放域初始化**（原路径是 submitHighestScore →
//   ensureOpenDataLeaderboard → init → wx.getOpenDataContext，这一步同步加载就把结算帧卡住 2.6 秒），
//   只有玩家真的打开排行榜（show/getCanvas/isAvailable）时才创建。结算路径从此零开放域开销）
// 超级舌阿蜥·三侠版 V5.9.33（[2026-11-14] 定位到红字真正触发源＝开放域注册前投递被缓冲，玩法未动：
//   截图里 `本次分数 5328 未超过…`(game.js:1271) 的下一行就是 `注册 onMessage`，证明那条 testScore 是在
//   开放域还没注册 onMessage 时 post 出去的；微信会缓冲这类消息，注册完成时用 _1 → Array.forEach →
//   afterCallback 批量分发，这条路径在开发者工具里递归到 shouldIgnoreError → Array.some 爆栈（卡 2.6 秒）。
//   所以不是回调抛错（safeOnMessage/safeApplyRows 早已兜底），而是投递时机。现在：①init 阶段只设画布尺寸、
//   一条消息都不发；②新增 post 预热队列，开放域就绪前只入队不投递；③show() 打开排行榜时统一放行，
//   1.5 秒兜底放行；④上一版的 defineProperty 覆盖保留（[guard] 已生效，仍是最后一道保险））
// 超级舌阿蜥·三侠版 V5.9.32（[2026-11-14] 排行榜提交回调加固，玩法未动：
//   现场日志显示红字**前移**到「成绩已提交至微信关系链成功，分数=3836」之后（上一版卡在 onMessage 注册处，
//   说明 safeOnMessage 已修好那一处）；栈 afterCallback → forEach → _1 → afterCallback → errorReport 证明
//   微信在分发 setUserCloudStorage 的 success/fail 时把回调里的异常抓去 errorReport，IDE 注入层再爆栈卡 2.6 秒。
//   现在：①success/fail 整段 try/catch；②postMessage 用 safeTickPost 延后一个 tick，立刻退出 wx 回调栈；
//   ③console.error 改用 defineProperty 强制覆盖并回读校验，控制台会打 [guard] 一行说明拦截是否真的生效；
//   ④失败日志不再 JSON.stringify(err)，避免循环引用二次爆栈）
// 超级舌阿蜥·三侠版 V5.9.31（[2026-11-14] 开放域消息分发兜底，玩法未动：
//   现场栈 afterCallback → errorReport → console.error → shouldIgnoreError 无限递归爆栈，
//   afterCallback 正是微信分发开放域消息的地方；而 openDataContext 的 onMessage 函数体**没有 try/catch**，
//   任何一条畸形消息（resize/testScore/touch）抛异常都会逃进上报器，把主线程占住 2~5 秒
//   （同屏 [jank] 帧间隔 2589ms scene=score_tally 正卡在开放域首次加载那一刻）。
//   现在 onMessage 统一由 safeOnMessage 包起来，异常降级为 [排行榜-开放域] onMessage 异常：… 打出）
// 超级舌阿蜥·三侠版 V5.9.30（[2026-11-14] 打断开发者工具上报器递归，玩法未动：
//   现场栈为 shouldIgnoreError(ide:///inject) ← console.error ← errorReport ← afterCallback，
//   即上报器用 console.error 打印时又触发一次 errorReport，无限递归直到爆栈，主线程被占住数秒
//   （同屏 [jank] update 4746ms / 帧间隔 4774ms；而存储/云调用探针全程无 >30ms 记录）。
//   处置：console.error 改为本地缓冲并降级为 console.warn 输出，递归链即断，真实错误反而可见；
//   console.warn 不进 errorReport、保持原样；真机无 ide:/// 层，零影响）
// 超级舌阿蜥·三侠版 V5.9.29（[2026-11-14] 过关瞬间零云调用，玩法未动：
//   用户要求「过关时不要马上传云端，进计分板后再无感同步」。旧版过关瞬间会连发 3 次云调用
//   （clear_level 任务 + play_run 任务 + 番薯净值），开发者工具里每次同步阻塞约 1 秒 → 慢动作过场被冻住。
//   现在：①新增「静默云端队列」，任务/番薯对账全部入队；②**记分板滚分结束后**才后台同步
//   （用户最终口径，滚分过程中不发），一次只发一条、间隔 1 秒，对局中（playing/death/finish_slowmo）绝不发；
//   ③过关/阵亡/分享三处任务领取全部 deferred；④阵亡一局也补一次对账（用过番薯不会白用）；
//   ⑤回首页拉云端前先看队列，避免抹平差额）
// 超级舌阿蜥·三侠版 V5.9.28（[2026-11-14] 番薯云同步改为「只在每局结算同步一次」，玩法未动：
//   现场 [jank] 实测 update 1285ms(playing) / 5247ms(finish_slowmo)，根因是每次获得/消耗都发
//   wx.cloud.callFunction，而开发者工具里该调用是秒级同步阻塞。现在：①对局中只改本地镜像，云端一次不碰；
//   ②结算时用「本地−云端已知(cloudBank)」的净值一次补平（少则一次 spend、多则逐颗 grant_ad）；
//   ③首次才 get 一次拿权威值；④结算同步延迟 700ms，不卡过场；⑤新增 callFunction 耗时探针）
// 超级舌阿蜥·三侠版 V5.9.27（[2026-11-14] 卡顿探针 + 写盘去重，玩法未动：①新增 [jank] 探针，
//   帧间隔>350ms / update>60ms / draw>60ms / wx 同步API>30ms 各打一行，最多 20 行，用来定位「卡 1 秒」；
//   ②saveProgress / saveLeaderboard 加 JSON 快照去重（内容没变不写盘，排行榜一次写 200 条是最重的一笔））
// 超级舌阿蜥·三侠版 V5.9.26（[2026-11-14] 卡顿专项，玩法未动：①番薯状态写盘去重（内容没变就不写）；
//   ②待补队列改「内存镜像 + 合并写盘」（同一事件循环只落一次盘，切后台强制同步落盘兜底）；
//   ③wx.cloud.callFunction 回调统一 try/catch 兜底，异常降级成单字符串 [caught] warn，
//   不再冲进开发者工具的 errorReport（IDE 注入层 Array.map 爆栈 → 红字 + 卡数秒）；
//   ④全工程清零 console.error（只保留 console.warn），杜绝 errorReport 自我递归）
// 超级舌阿蜥·三侠版 V5.9.25（[2026-11-14] 黄金番薯云端同步加固，玩法未动：①获得/消耗改为「预写待补队列→成功出队」，
//   修掉云调用静默中断（切后台/锁屏/杀进程）导致「本地扣了云端没扣」的丢账；②补交收尾只移除已落库条目，
//   不再整批清空误删期间新增的获得；③过关结算改为双向补交：本地少于云端补 spend、多于云端补 grant_ad，
//   不再无条件用云端值覆盖本地（旧逻辑会把「消耗没落库」掩盖成白用一次）。客户端仍绝不直接推余额）
// 超级舌阿蜥·三侠版 V5.9.24（[2026-11-14] 卡顿与报错可观测性：①缓存 isPhysicalWeChatDevice，消除每次震动同步调
//   wx.getDeviceInfo 的桥开销（也是 Console 每秒刷「HarmonyOS 兼容」提示的来源）；②热路径 catch 全部改走 console.warn
//   并按 tag 限流，绕开开发者工具 shouldIgnoreError→Array.some 递归爆栈；③主域+开放数据域各加全局错误兜底，
//   让「真正的异常」以单字符串 [global]/[caught] 打出来，不再被 IDE 红字淹没）
// 超级舌阿蜥·三侠版 V5.9.23（[2026-11-14] 过关/排行榜链路日志加固：全部改为「单字符串」打印，
//   规避开发者工具 IDE 注入层 RangeError（多参数或大对象会爆栈、并连带把真实错误吞成 undefined）；
//   过关上报外加 try 兜底，上报异常绝不影响过关主流程）
// 超级舌阿蜥·三侠版 V5.9.22（[2026-11-14] 番薯台账闭环：①局内拾取金番薯/出框奖励改为真实入账云端（grant_ad，出框每局限 3 颗防刷）；
//   ②过关瞬间先补交离线入账、再上报口袋番薯数到云端做对账记录（account 新增 report_bank，只写观测字段、绝不覆盖权威余额）；
//   ③修复多颗并发入账时 HUD 数字乱序回退）
// 超级舌阿蜥·三侠版 V5.9.21（[2026-11-14] 番薯口径统一：对局内 HUD 显示「口袋番薯」= 云端库存 + 本局临时加成；
//   发动技能先扣临时加成、再花云端库存（spendId 幂等）；取消每局硬发 1 次的免费券；
//   广告/分享补次改为真实入账 +1 颗（云函数 account 新增 grant_ad，grantId 幂等 + 每日上限 10）；教学关仍保底 1 次）
// 超级舌阿蜥·三侠版 V5.9.20（[2026-10-31] 教学关大图：玩过即不弹；连续 3 天（含）未登入则回归时重弹一次，且不覆盖正式关进度）
// 超级舌阿蜥·三侠版 V5.9.19（[2026-10-31] ①老玩家不再弹教学关卡大图 ②黄金番薯改为云端台账唯一存取（本地只做镜像 + 待补队列 + spendId 幂等））
// 超级舌阿蜥·三侠版 V5.9.18（第四阶段：现场专属码 hz1_ 启动封面 + 手机确认 + 大屏空格开局；普通线上入口零改动）
// V5.9.17 遗留：番薯账本零操作清污——启动同步发现库存≥50 自动云端 reset 重拉，阈值/有效期/单次三护栏，2026-10-12 失效
// 【线下网页版·扫码核验】V5.9.13 新增：仅当从线下网页专属小程序码进入时触发——
// 解析会话号 → wx.checkIsAddedToMyMiniProgram 核验「已添加到我的小程序」→ 云函数 offline_session 上报。
// 纯新增旁路，不参与任何游戏逻辑；普通启动（无会话参数）只补码池后跳过。
// 线下现场专属入口（第四阶段）：只有官方小游戏码 scene=hz1_<随机会话号> 才启用启动封面。
// 普通微信搜索/分享/好友转发/线上二维码不会触发此入口，玩法与界面零改动。
// 流程：扫码 → validate_kiosk 校验会话 → 显示杭州限定版封面（PLAY 按钮） → 点 PLAY → confirm_start
//       → 云端原子 pending→confirmed → 封面关闭进入正常小游戏。
// 大屏轮询到 confirmed 后保留二维码并提示按空格；空格/USB 实体键才真正开局。
// [v90] 授权按钮改版：授权热区精确对齐封面自带的 PLAY（含像素白框，实测归一化 0.516×0.093）。
// [v90b] 不在封面上叠加任何按钮/光晕——封面自带的 PLAY 即按钮本体，仅由 authZone(=playZone) 上的
//        原生透明热区承载点击（用户要求：用热区启动封面按钮即可）。兜底「随机昵称」为封面下方细长
//        半透明胶囊；封面图未就绪时才给纯文字提示（不画按钮框）。
// —————— [v5.9.24] 全局错误兜底：让「真实异常」可见 ——————
// 背景：微信把未捕获异常交给 errorReport，而开发者工具在 shouldIgnoreError → Array.some 里递归爆栈，
// 屏幕上只剩 IDE 的「Maximum call stack size exceeded」红字，真正的错误被完全淹没；
// 更糟的是 console.error 会再次进入 errorReport，形成自我递归。
// 这里抢先用 console.warn（不进 errorReport 通道）打一条单字符串，附调用栈首行，最多打 6 条防刷屏。
(function () {
  'use strict';
  if (typeof wx === 'undefined') return;
  var dumped = 0;
  function dump(tag, err) {
    try {
      if (dumped >= 6) return;
      dumped += 1;
      var msg = (err && err.message) ? String(err.message) : String(err);
      if (msg.length > 400) msg = msg.slice(0, 400);
      var where = '';
      if (err && err.stack) {
        var lines = String(err.stack).split('\n');
        if (lines.length > 1) where = ' @' + String(lines[1]).replace(/^\s+at\s+/, '').slice(0, 140);
      }
      console.warn('[global] ' + tag + ' #' + dumped + where + ' → ' + msg);
    } catch (ignoreDump) {}
  }
  // —————— [v5.9.30] 打断开发者工具的「上报器自我递归」 ——————
  // 现场栈（2026-11-14 20:03）：
  //   shouldIgnoreError(ide:///inject/document.start) ← console.error(ide:///) ← e.<computed> ← errorReport ← afterCallback
  // 即：某个未捕获异常交给 errorReport → 上报器用 console.error 打印 → ide 注入层的 shouldIgnoreError
  // 再触发一次 errorReport → 无限递归，直到 Maximum call stack size exceeded。
  // 这个循环全部发生在 ide:/// 注入层里，没有任何一行业务代码，但会把主线程占住数秒
  // （同屏 [jank] update 4746ms / 帧间隔 4774ms 正是它；存储/云调用探针全程没有 >30ms 记录，可证）。
  // 处置：把 console.error 换成本地缓冲（同时降级成 console.warn 显示原文），链路即断：
  //   上报器打印一次就返回，不再自我递归。console.warn 不进 errorReport，不参与该循环，保持原样。
  // 真机不存在 ide:/// 注入层，此改动对真机零影响。
  // [v5.9.32] 补强：上一轮用 `console.error =` 赋值没能拦住（现场栈里 IDE 的 console.error 仍在跑），
  // 说明 ide 注入层是用 defineProperty 装的访问器，普通赋值被它的 setter 吞掉了。
  // 这里改成 defineProperty 强制替换 getter/setter（configurable:true 才能覆盖），
  // 并回读校验是否真的换成功；换不掉就退回赋值，两条路都留。
  try {
    if (typeof console !== 'undefined' && typeof console.error === 'function' && !console.error.__sxGuarded) {
      var guardedError = function () {
        try {
          var parts = [];
          for (var i = 0; i < arguments.length; i++) {
            var v = arguments[i], s;
            if (v instanceof Error) s = 'Error: ' + (v.message || '');
            else if (v && typeof v === 'object') { try { s = JSON.stringify(v); } catch (eJ) { s = '[object]'; } }
            else s = String(v);
            parts.push(String(s).slice(0, 300));
          }
          console.warn('[err] ' + parts.join(' ').slice(0, 600));
        } catch (ignoreGuarded) {}
      };
      guardedError.__sxGuarded = true;
      var errPatched = false;
      try {
        Object.defineProperty(console, 'error', {
          configurable: true, enumerable: false, writable: true, value: guardedError
        });
        errPatched = (console.error === guardedError);
      } catch (ignoreDefine) {}
      if (!errPatched) {
        try { console.error = guardedError; errPatched = (console.error === guardedError); } catch (ignoreAssign) {}
      }
      // 打一行自检：能直接在控制台看到拦截到底生效没有（真机同样无害）。
      try {
        console.warn('[guard] console.error 拦截' + (errPatched ? '已生效（defineProperty）' : '未生效（注入层锁定，改由回调兜底）'));
      } catch (ignoreGuardLog) {}
    }
  } catch (ignoreErrPatch) {}
  try { if (wx.onError) wx.onError(function (err) { dump('onError', err); }); } catch (ignoreOnError) {}
  try {
    if (wx.onUnhandledRejection) {
      wx.onUnhandledRejection(function (res) { dump('unhandledRejection', res && (res.reason || res)); });
    }
  } catch (ignoreOnRejection) {}
})();

var __hzKioskGate = (function () {
  'use strict';
  var ENV = 'cloud1-d6gu6meu3ce6fd439';
  var sid = '', state = 'off', message = '', requestInFlight = false, cover = null;
  var winW = 540, winH = 960;
  // 杭州限定版封面图（res_boot/hz_cover.jpg，主包资源，启动即可用）；加载失败回退到纯绘制封面
  var coverImg = null, coverImgState = '';
  function loadCoverImg() {
    if (coverImgState) return;
    coverImgState = 'loading';
    try {
      if (typeof wx === 'undefined' || !wx.createImage) { coverImgState = 'failed'; return; }
      var img = wx.createImage();
      img.onload = function () { coverImg = img; coverImgState = 'ready'; };
      img.onerror = function () { coverImgState = 'failed'; };
      img.src = 'res_boot/hz_cover.jpg';
    } catch (e) { coverImgState = 'failed'; }
  }
  // 只匹配我们自己签发的现场二维码标记 hz1_<12-24位>；普通 query/scene 一律不算现场入口。
  function extract(options) {
    var q = options && options.query;
    if (!q || !q.scene) return '';
    var scene = '';
    try { scene = decodeURIComponent(String(q.scene)); } catch (e) { scene = String(q.scene); }
    var m = /^hz1_([A-Za-z0-9_-]{12,24})$/.exec(scene);
    return m ? m[1] : '';
  }
  // [v26] 固定备用码：scene = kzf_<kiosk>（池空降级用，一张码长期复用）；返回门店号
  function extractFixed(options) {
    var q = options && options.query;
    if (!q || !q.scene) return '';
    var scene = '';
    try { scene = decodeURIComponent(String(q.scene)); } catch (e) { scene = String(q.scene); }
    var m = /^kzf_([A-Za-z0-9_-]{1,20})$/.exec(scene);
    return m ? m[1] : '';
  }
  function cloudReady() {
    if (typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) return false;
    try { if (wx.cloud.init) wx.cloud.init({ env: ENV, traceUser: true }); } catch (e) {}
    return true;
  }
  // 静默补充大屏专属码池（云函数侧低于目标数量才真正生成；与旧版 offlineVerifyBootstrap 行为一致）
  function topupPool() {
    try {
      if (!cloudReady()) return;
      wx.cloud.callFunction({ name: 'offline_session', data: { action: 'topup_qr' }, success: function () {}, fail: function () {} });
    } catch (e) {}
  }
  // [v26] 静默生成/刷新固定备用码（幂等：云端已存在则不重复生成）
  function topupFixed(kiosk) {
    try {
      if (!cloudReady()) return;
      wx.cloud.callFunction({ name: 'offline_session', data: { action: 'topup_fixed', kiosk: kiosk || 'hz01' }, success: function () {}, fail: function () {} });
    } catch (e) {}
  }
  // 用真实会话号做一次云端校验（普通专属码与固定码解析后共用同一段逻辑）
  function validateSid(s) {
    if (!cloudReady()) { state = 'error'; message = '网络连接失败，请重新扫码'; return; }
    topupPool();
    // [v97 看门狗] 云调用若长时间无回调（客户端网络挂起 / 云函数冷启动卡死），旧版 state
    // 永远停在 checking，重新扫同一码又被 begin() 重入锁吞掉 → 只能退出微信重进才恢复。
    // 超时后落 error 态并解锁，顾客重扫一次即可重来，不必杀微信进程。
    var wd = setTimeout(function () {
      if (s !== sid || state !== 'checking') return;
      state = 'error'; message = '验证超时，请重新扫码（无需退出微信）';
    }, 12000);
    wx.cloud.callFunction({
      name: 'offline_session',
      data: { action: 'validate_kiosk', sessionId: s },
      success: function (r) {
        clearTimeout(wd);
        var d = r && r.result;
        if (d && d.sessionId && d.sessionId !== s) return;   // 串码防护：回包会话不一致直接丢弃
        if (s !== sid) return; // Discard late validation for a previous QR session.
        if (d && d.ok === true && d.valid === true && (d.status === 'pending' || d.status === 'confirmed')) {
          state = 'ready';
          kioskCanvasBtnMode = '';
          kioskUserInfoErrMsg = '';
          if (isRealProfile(readStoredProfileLocal())) {
            message = d.status === 'confirmed' ? '本码已确认过，点击 PLAY 即可进入' : '点击 PLAY 确认启动';
          } else {
            message = AUTH_HINT;
            kioskCanvasBtnMode = 'guest';
          }
        } else { state = 'error'; message = '现场二维码已失效，请重新扫码' + (d && d.error ? '（' + d.error + '）' : ''); }
      },
      fail: function () { clearTimeout(wd); if (s !== sid) return; state = 'error'; message = '现场连接失败，请重新扫码'; }
    });
  }
  function begin(options) {
    var incoming = extract(options);
    var fixedKiosk = extractFixed(options);
    if (!incoming && !fixedKiosk) { topupPool(); topupFixed(); return; }
    loadCoverImg();   // 现场入口才加载封面图，普通玩家零开销
    // [v26] 固定备用码：scene=kzf_<kiosk>，先向云端解析出「网页刚建的最新待确认会话」，再走正常校验
    if (fixedKiosk && !incoming) {
      if (sid === '__kzf__' + fixedKiosk && (state === 'checking' || state === 'ready' || state === 'sending' || state === 'done')) return;
      resetKioskAuthorization();
      sid = '__kzf__' + fixedKiosk;
      state = 'checking'; message = '正在验证现场二维码…'; requestInFlight = false;
      if (!cloudReady()) { state = 'error'; message = '网络连接失败，请重新扫码'; return; }
      topupPool(); topupFixed(fixedKiosk);
      var resolvingFixed = sid;
      // [v97 看门狗] 固定码解析同样是云调用；卡住时旧版停在 checking、重扫被重入锁吞掉。
      var wdFixed = setTimeout(function () {
        if (sid !== resolvingFixed || state !== 'checking') return;
        state = 'error'; message = '验证超时，请重新扫码（无需退出微信）';
      }, 12000);
      wx.cloud.callFunction({
        name: 'offline_session',
        data: { action: 'kiosk_resolve', kiosk: fixedKiosk },
        success: function (r) {
          clearTimeout(wdFixed);
          if (sid !== resolvingFixed) return;
          var d = r && r.result;
          if (d && d.ok === true && d.resolved === true && d.sessionId) {
            sid = d.sessionId;                       // 解析到真实会话号，后续确认照旧
            validateSid(sid);
          } else {
            state = 'error';
            message = '现场二维码暂不可用，请在大屏重新生成' + (d && d.error ? '（' + d.error + '）' : '');
          }
        },
        fail: function () { clearTimeout(wdFixed); if (sid !== resolvingFixed) return; state = 'error'; message = '现场连接失败，请重新扫码'; }
      });
      return;
    }
    // 正常现场专属码（hz1_<sid>）
    if (sid === incoming && (state === 'checking' || state === 'ready' || state === 'sending' || state === 'done')) return;
    resetKioskAuthorization();
    sid = incoming;
    state = 'checking'; message = '正在验证现场二维码…'; requestInFlight = false;
    validateSid(incoming);
  }
  // v89: no privacy preflight. The native UserInfoButton directly owns the gesture
  // and any platform-provided privacy/identity dialog. Never auto-enter as a guest
  // when an API is absent or fails.
  function confirm() {
    if (state !== 'ready' || requestInFlight) return;
    if (hasSubmissionProfile()) {
      doConfirmWithProfile(submissionProfile);
      return;
    }
    var stored = readStoredProfileLocal();
    if (isRealProfile(stored)) {
      doConfirmWithProfile({ nick: stored.nick, avatarUrl: stored.avatarUrl, source: 'wechat' });
      return;
    }
    kioskCanvasBtnMode = 'guest';
    if (typeof wx === 'undefined' || typeof wx.createUserInfoButton !== 'function') {
      setUserInfoError('A01', 'no_api', '当前微信环境不支持资料授权，点灰色按钮可使用随机昵称');
      return;
    }
    if (!ensureAuthBtn()) {
      setUserInfoError('A01', authBtnError || 'create_null', '授权按钮创建失败，请重试或主动选择随机昵称');
      return;
    }
    message = AUTH_HINT; // The native overlay, not canvas, must receive the next tap.
  }
  function doConfirmWithProfile(profile) {
    if (state !== 'ready' || requestInFlight) return;
    var source = profile && profile.source;
    var nick = String((profile && profile.nick) || '').trim().slice(0, 20);
    var avatarUrl = String((profile && profile.avatarUrl) || '').trim().slice(0, 1024);
    if (source !== 'guest' && source !== 'wechat') {
      authCode('A10', '非法资料来源，拒绝提交'); return;
    }
    if (source === 'wechat' && !isUsableWechatUserInfo({ nickName: nick, avatarUrl: avatarUrl })) {
      authCode('A02b', '资料不完整，不能标记为微信身份'); return;
    }
    if (source === 'guest') avatarUrl = '';
    // A failed network request must retry *the same identity*, never generate a new
    // guest name or silently change profileSource. Server confirm_start is idempotent.
    if (!submissionProfile || submissionSid !== sid) {
      submissionSid = sid;
      submissionProfile = { nick: nick, avatarUrl: avatarUrl, source: source };
    } else {
      nick = submissionProfile.nick;
      avatarUrl = submissionProfile.avatarUrl;
      source = submissionProfile.source;
    }
    if (!cloudReady()) { message = '网络连接失败，点击 PLAY 重试'; return; }
    requestInFlight = true; state = 'sending'; message = '正在授权现场大屏…';
    var submittingSid = sid;
    // [v97 看门狗] confirm_start 若永不回调，旧版 requestInFlight 永久 true、state 停在 sending，
    // 之后点 PLAY 全被 `if (requestInFlight) return` 吞掉 → 只能退出微信重进。
    // 超时强制解锁回 ready 态，玩家点一次 PLAY 即可重试（云端 confirm_start 幂等）。
    var wdSend = setTimeout(function () {
      if (submittingSid !== sid || state !== 'sending') return;
      requestInFlight = false; state = 'ready'; message = '启动超时，请点击 PLAY 重试';
    }, 12000);
    try { wx.cloud.callFunction({
      name: 'offline_session',
      data: { action: 'confirm_start', sessionId: submittingSid, nick: nick, avatarUrl: avatarUrl, profileSource: source },
      success: function (r) {
        clearTimeout(wdSend);
        if (submittingSid !== sid) return;
        requestInFlight = false;
        var d = r && r.result;
        if (d && d.ok === true && d.verified === true && d.status === 'confirmed' && d.sessionId === sid) {
          state = 'done';
          destroyAuthBtn();
          // [2026-11-16] 现场扫码成功 → 落「曾扫码」标记 + 待弹奖励，交给进游戏后的 core 展示带立绘卡片。
          //   ★ 只按云端真实发放结果弹窗：
          //     · d.venueGrant 为 null（非杭州站点，如上海 sh01）→ 不弹、也不记「曾扫码」，避免谎称已获得；
          //     · granted=false（本来就拥有白娘子）→ 不弹白娘子，否则老玩家每次扫码开局都被「你已获得」骚扰；
          //     · 小青仅当本地已有蛛侠+蝠侠、且尚未拥有小青时计入（本次扫码会真正解锁它）。
          //   key 与 runtime/core_runtime.js 约定一致；只写本地 storage，不写云端、不碰网页版。
          try {
            var _vg = d.venueGrant;
            if (_vg && typeof _vg === 'object') {
              wx.setStorageSync('super_tongue_axi_venue_scan_done', { at: Date.now(), sid: sid });
              var _rewardSkins = [];
              if (_vg.granted === true) _rewardSkins.push('bainiangzi');
              try {
                var _sk = wx.getStorageSync('super_tongue_axi_v5860_skins');
                var _own = (_sk && _sk.owned) || {};
                if (_own.spider && _own.bat && !_own.xiaoqing) _rewardSkins.push('xiaoqing');
              } catch (eRewardSkin) {}
              if (_rewardSkins.length) {
                wx.setStorageSync('super_tongue_axi_venue_reward', { at: Date.now(), skins: _rewardSkins });
              }
            }
          } catch (eVenueMark) {}
        } else { state = 'ready'; message = '启动失败，点击 PLAY 重试'; }
      },
      fail: function () {
        clearTimeout(wdSend);
        if (submittingSid !== sid) return;
        requestInFlight = false; state = 'ready'; message = '网络异常，点击 PLAY 重试';
      }
    }); } catch (eSend) {
      clearTimeout(wdSend);
      if (submittingSid === sid) {
        requestInFlight = false; state = 'ready';
        message = '提交异常，点击 PLAY 重试';
      }
    }
  }
  function active() { return state !== 'off' && state !== 'done'; }
  function refreshWin() {
    try {
      var info = wx.getSystemInfoSync();
      if (info && info.windowWidth) { winW = Number(info.windowWidth) || winW; winH = Number(info.windowHeight) || winH; }
    } catch (e) {}
  }
  // 全部按【逻辑屏幕坐标】绘制/判定（调用点负责把 ctx 变换摆到逻辑坐标）。
  // 封面：杭州限定版 COVER 图铺满（图 940×1672 ≈ 屏 540×960 比例一致，直接拉伸）；
  // PLAY 按钮热区按图中 PLAY 位置换算（约 x 26%-74% / y 73.5%-82.5%，热区略放大便于点按）。
  // ————— v90：封面(hz_cover.jpg, 760×1352)内 PLAY 按钮位置 —————
  //   实测：含像素白框整体 x 184..575 / y 986..1109 → 归一化 cx/cy/w/h 如下。
  //   render() 用 contain 铺封面，这里用同一套换算，热区随屏幕尺寸自动对齐封面 PLAY。
  var COVER_PLAY = { cx: 0.4993, cy: 0.7748, w: 0.5158, h: 0.0930 };
  function coverLayout(w, h) {
    var iw = Number((coverImg && coverImg.width)) || 760;
    var ih = Number((coverImg && coverImg.height)) || 1352;
    var k = Math.min(w / iw, h / ih);
    var dw = iw * k, dh = ih * k;
    return { k: k, dw: dw, dh: dh, ox: (w - dw) / 2, oy: (h - dh) / 2 };
  }
  // [v90] PLAY 热区 = 封面自带的 PLAY 美术按钮（原生授权按钮直接叠在它上面，不再自绘大按钮）。
  function playZone(w, h) {
    var L = coverLayout(w, h);
    var bw = COVER_PLAY.w * L.dw, bh = COVER_PLAY.h * L.dh;
    return {
      x: Math.round(L.ox + COVER_PLAY.cx * L.dw - bw / 2),
      y: Math.round(L.oy + COVER_PLAY.cy * L.dh - bh / 2),
      w: Math.round(bw), h: Math.round(bh)
    };
  }

  // ————— v89: WeChat native UserInfoButton; platform default privacy dialog —————
  // Do NOT register wx.onNeedPrivacyAuthorization or call requirePrivacyAuthorize,
  // wx.getSetting(scope.userInfo), wx.getUserInfo or wx.openSetting in this path.
  // Registering onNeed changes the platform to custom-dialog mode and obliges
  // a resolve for EVERY pending request; v88 repeatedly hit errno=104.
  var PROFILE_KEY_LOCAL = 'super_tongue_axi_v58_player_profile';
  var AUTH_HINT = '点击金色「微信授权」按钮获取头像昵称，或选「随机昵称」开始';
  var AUTH_BTN_TEXT = '微信授权 · 开始游戏';
  // [v89-btn] canvas 绘制用的主/副标题；原生按钮改为透明热区，仅承载点击
  var AUTH_BTN_TITLE = '微信授权';
  var AUTH_BTN_SUB = '授权后大屏仅展示您的头像与昵称';
  // 原生 UserInfoButton 兜底开关：个别微信客户端对纯透明按钮点击不稳，
  // 设 true 则原生用实色金底可见（视觉由原生+canvas 共用，降级但稳）。默认透明好看。
  var AUTH_BTN_NATIVE_OPAQUE = false;
  var authBtn = null, authGeomKey = '', authBtnError = '', authBtnTries = 0, authDiag = '';
  var authBtnEpoch = 0;
  var kioskCanvasBtnMode = '';  // '' | 'guest': guest is always an explicit canvas action
  var kioskUserInfoErrMsg = ''; // full errno + errMsg for onsite screenshot
  var kioskSettingBtnZone = null;
  var submissionProfile = null, submissionSid = '';

  // A0x codes retained: A01 create/no API; A02 missing; A02b anonymous/incomplete;
  // A03u privacy failure from native button; A08 explicit guest choice/denial;
  // A10 unexpected; A13 unresolved old privacy request (errno=104).
  function authCode(code, text) {
    authDiag = code + ':' + text;
    message = '授权未完成(' + code + ') ' + text;
  }
  function normalizeAuthDiag(res) {
    var raw = '';
    try {
      if (res && res.errno != null) raw += 'errno=' + res.errno + ' ';
      if (res && res.errMsg) raw += String(res.errMsg);
      if (!raw && res && res.userInfo) raw = 'userinfo_incomplete';
    } catch (e) {}
    return raw || 'empty_res';
  }
  function rawErrorText(res) {
    var errno = res && res.errno != null ? String(res.errno) : 'unknown';
    var errMsg = res && (res.errMsg || res.message) ? String(res.errMsg || res.message) : 'empty_result';
    return 'errno=' + errno + '\nerrMsg=' + errMsg;
  }
  function setUserInfoError(code, error, hint) {
    kioskUserInfoErrMsg = rawErrorText(error && typeof error === 'object' ? error : { errMsg: String(error || 'unknown') });
    kioskCanvasBtnMode = 'guest';
    authCode(code, hint);
    try { console.warn('[KIOSK_AUTH_V89_' + code + '] ' + kioskUserInfoErrMsg); } catch (eLog) {}
  }
  // [v92] 顶栏头像/昵称：把授权到的小游戏玩家资料写到全局键，供
  //   render_runtime.drawCharacterBadge 读取。网页版读 window.__kioskPlayerProfile，
  //   小游戏端全局是 GameGlobal —— 两种运行时都要能读到。
  function kioskGlobal() {
    try {
      if (typeof GameGlobal !== 'undefined') return GameGlobal;
      if (typeof window !== 'undefined') return window;
      if (typeof globalThis !== 'undefined') return globalThis;
    } catch (eG) {}
    return null;
  }
  function setGlobalPlayerProfile(nick, avatarUrl) {
    var g = kioskGlobal();
    if (!g) return;
    if (nick || avatarUrl) g.__kioskPlayerProfile = { nickname: String(nick || ''), avatarUrl: String(avatarUrl || '') };
    else g.__kioskPlayerProfile = null;
  }
  function resetKioskAuthorization() {
    destroyAuthBtn();
    kioskCanvasBtnMode = '';
    kioskUserInfoErrMsg = '';
    kioskSettingBtnZone = null;
    authDiag = ''; authBtnError = ''; authBtnTries = 0;
    submissionProfile = null; submissionSid = '';
    requestInFlight = false;
    // [v92] 现场每次新扫码都清掉「上一位玩家」缓存的微信资料。否则第 2 位顾客扫码时
    //   needAuth() 会因本地残留的真实 profile 判定「已授权」→ 跳过隐私弹窗，
    //   直接沿用上一个人的头像昵称（现场张冠李戴）。这里强制每个新会话重新授权。
    try { if (wx.removeStorageSync) wx.removeStorageSync(PROFILE_KEY_LOCAL); } catch (eV92) {}
    setGlobalPlayerProfile('', '');   // [v92] 顶栏也清掉上一位玩家的头像昵称
  }
  function hasSubmissionProfile() {
    return !!(submissionProfile && submissionSid === sid);
  }
  // Do not silently upgrade v88's __auth flag: it was writable by several paths.
  // Only a valid v89 native onTap can seed a trusted local WeChat profile.
  function readStoredProfileLocal() {
    try {
      var pf = wx.getStorageSync ? wx.getStorageSync(PROFILE_KEY_LOCAL) : null;
      pf = pf && typeof pf === 'object' ? pf : {};
      return { nick: String(pf.nickName || '').trim().slice(0, 20),
        avatarUrl: String(pf.avatarUrl || '').trim().slice(0, 1024),
        auth: pf.__auth === true && pf.__guest !== true && pf.__kioskVerifiedVersion === 89,
        guest: pf.__guest === true };
    } catch (e) { return { nick: '', avatarUrl: '', auth: false, guest: false }; }
  }
  function isUsableWechatUserInfo(u) {
    var nick = String((u && u.nickName) || '').trim();
    var avatar = String((u && u.avatarUrl) || '').trim();
    return !!(nick && nick !== '微信用户' && nick !== '微信玩家' && nick !== '现场玩家' &&
      /^https?:\/\//i.test(avatar) && avatar.length <= 1024);
  }
  function isRealProfile(p) {
    return !!(p && p.auth === true && !p.guest &&
      isUsableWechatUserInfo({ nickName: p.nick, avatarUrl: p.avatarUrl }));
  }
  function saveProfileLocal(nick, avatarUrl, isGuest) {
    try {
      if (!wx.setStorageSync) return;
      wx.setStorageSync(PROFILE_KEY_LOCAL, {
        nickName: String(nick || '').trim().slice(0, 20),
        avatarUrl: isGuest ? '' : String(avatarUrl || '').trim().slice(0, 1024),
        __guest: isGuest === true,
        __auth: isGuest !== true,
        __kioskVerifiedVersion: isGuest === true ? 0 : 89
      });
    } catch (e) {}
  }
  function destroyAuthBtn() {
    authBtnEpoch++; // Invalidate any late onTap callback from a destroyed native button.
    try { if (authBtn && authBtn.destroy) authBtn.destroy(); } catch (e) {}
    authBtn = null; authGeomKey = '';
  }
  function needAuth() {
    return state === 'ready' && !hasSubmissionProfile() && !isRealProfile(readStoredProfileLocal());
  }
  // [v91] 恢复「独立」授权按钮区域（不再跟随封面 PLAY 换算）。
  //   v90/v90b 把 authZone 绑死在封面 PLAY 的 contain 换算坐标上，实际点击常常落不进
  //   原生 UserInfoButton，于是走了 canvas tap 的兜底分支 confirm() —— 直接开局，
  //   整条隐私授权被跳过（拿不到头像/昵称，连 v89 时的错误浮层都不出现）。
  //   这里回到 v89 已验证能触发原生 onTap 的固定比例区域，不依赖封面图与换算。
  function authZone(w, h) {
    var aw = Math.round(w * 0.62), ah = Math.round(h * 0.126);
    return { x: Math.round((w - aw) / 2), y: Math.round(h * 0.684), w: aw, h: ah };
  }
  function guestZone(w, h) {
    // [v90] 灰色兜底「随机昵称」改为封面下方的细长半透明胶囊（原来 0.58×0.066 实色大块，压住封面美术）。
    var gw = Math.round(w * 0.52), gh = Math.round(h * 0.044);
    return { x: Math.round((w - gw) / 2), y: Math.round(h * 0.872), w: gw, h: gh };
  }
  function fitFont(ctx, text, maxW, startPx, minPx, bold) {
    var px = startPx, weight = bold ? 'bold ' : '';
    ctx.font = weight + px + 'px sans-serif';
    try {
      while (px > minPx && ctx.measureText(text).width > maxW) {
        px--;
        ctx.font = weight + px + 'px sans-serif';
      }
    } catch (eF) {}
    return px;
  }
  function ensureAuthBtn() {
    if (typeof wx === 'undefined' || typeof wx.createUserInfoButton !== 'function') {
      authBtnError = 'no_api'; return null;
    }
    var z = authZone(winW, winH);
    var geomKey = z.x + ',' + z.y + ',' + z.w + ',' + z.h;
    if (authBtn && authGeomKey === geomKey) return authBtn;
    destroyAuthBtn();
    var createdForSid = sid;
    var myEpoch = authBtnEpoch;
    try {
      // [v89-btn] 原生按钮改为「透明点击热区」：只承载微信隐私授权点击
      // （平台强制要求点的是真实原生控件），视觉全由 canvas 的像素金属按钮绘制。
      // 个别客户端对纯透明按钮点击不稳时，把 AUTH_BTN_NATIVE_OPAQUE 设 true 切回实色兜底。
      // [v90] 热区尺寸已改为封面 PLAY 的大小（比原自绘大按钮小），实色兜底的字号随之自适应。
      var nativeStyle = {
        left: z.x, top: z.y, width: z.w, height: z.h,
        textAlign: 'center',
        fontSize: AUTH_BTN_NATIVE_OPAQUE ? Math.max(13, Math.round(z.h * 0.40)) : 1,
        borderRadius: Math.round(z.h * 0.12)
      };
      var nativeText = ' ';
      if (AUTH_BTN_NATIVE_OPAQUE) {
        nativeStyle.backgroundColor = '#ffcf52';
        nativeStyle.borderColor = '#5b3d0e';
        nativeStyle.borderWidth = 3;
        nativeStyle.color = '#4a2c05';
        nativeText = AUTH_BTN_TITLE;
      } else {
        nativeStyle.backgroundColor = 'rgba(255,255,255,0.01)';
        nativeStyle.borderColor = 'rgba(0,0,0,0)';
        nativeStyle.borderWidth = 0;
        nativeStyle.color = 'rgba(0,0,0,0)';
      }
      authBtn = wx.createUserInfoButton({
        type: 'text', text: nativeText, withCredentials: false, lang: 'zh_CN',
        style: nativeStyle
      });
    } catch (eCreate) {
      authBtn = null;
      authBtnError = 'create_fail:' + String((eCreate && (eCreate.errMsg || eCreate.message)) || eCreate);
      return null;
    }
    if (!authBtn || typeof authBtn.onTap !== 'function') {
      authBtnError = 'create_null_or_no_onTap'; destroyAuthBtn(); return null;
    }
    authGeomKey = geomKey; authBtnError = '';
    try { if (authBtn.show) authBtn.show(); } catch (eShow) {}
    authBtn.onTap(function (res) {
      if (createdForSid !== sid || myEpoch !== authBtnEpoch || state !== 'ready' || requestInFlight || hasSubmissionProfile()) return;
      // Consume ONLY onTap's original result. Never chain new privacy/setting APIs.
      var u = res && res.userInfo;
      if (isUsableWechatUserInfo(u)) {
        handleAuthGranted({ nick: String(u.nickName).trim(), avatarUrl: String(u.avatarUrl).trim(), source: 'wechat' });
        return;
      }
      var raw = normalizeAuthDiag(res);
      // Only precise, user-originated refusal is interpreted as consent to guest.
      // Generic privacy failure/cancel/empty response is NOT a refusal.
      if (/getuserinfo:fail auth deny|user (?:deny|reject)|authorization denied by user/i.test(raw)) {
        authCode('A08', '玩家明确拒绝资料授权，改用随机昵称');
        startAsGuest('已按玩家拒绝授权的选择使用随机昵称');
        return;
      }
      var code = /104|click action before resolve is needed/i.test(raw) ? 'A13' :
        /privacy|permission is not authorized/i.test(raw) ? 'A03u' : 'A02';
      if (code === 'A13') {
        // [v97] 旧文案要求「彻底关闭小游戏」= 现场顾客被迫退出微信，正是本次卡住投诉的来源。
        //   平台残留的隐私请求代码层无法清理，但随机昵称入口始终可用 —— 直接引导走它，无需退出微信。
        setUserInfoError(code, res, '授权未完成，点下方「随机昵称开始」即可正常游玩，无需退出微信');
      } else if (code === 'A03u') {
        setUserInfoError(code, res, '平台隐私授权未完成，可重试或选随机昵称');
      } else {
        setUserInfoError(!u || !u.nickName ? 'A02' : 'A02b', res,
          '平台未返回真实头像昵称，可重试或选随机昵称');
      }
    });
    return authBtn;
  }
  function handleAuthGranted(p) {
    if (!p || !isUsableWechatUserInfo({ nickName: p.nick, avatarUrl: p.avatarUrl })) {
      setUserInfoError('A02b', { errMsg: 'invalid_wechat_profile' }, '资料不完整，请重试');
      return;
    }
    saveProfileLocal(p.nick, p.avatarUrl, false);
    setGlobalPlayerProfile(p.nick, p.avatarUrl);   // [v92] 游戏内顶栏显示玩家微信头像/昵称
    kioskUserInfoErrMsg = '';
    kioskCanvasBtnMode = '';
    destroyAuthBtn();
    doConfirmWithProfile({ nick: p.nick, avatarUrl: p.avatarUrl, source: 'wechat' });
  }
  function randomXieName() {
    var pool = ['阿蜥侠', '小蜥侠', '蜥勇士', '蜥斗士', '蜥骑士', '蜥大王', '蜥狂魔', '蜥飞侠', '蜥萌新', '蜥游侠'];
    return pool[Math.floor(Math.random() * pool.length)] + (Math.floor(Math.random() * 90) + 10);
  }
  // Called ONLY by a deliberate canvas guest tap or a precise onTap user refusal.
  function startAsGuest(reasonMsg) {
    if (state !== 'ready' || requestInFlight || hasSubmissionProfile()) return;
    var nick = randomXieName();
    saveProfileLocal(nick, '', true);
    setGlobalPlayerProfile('', '');   // [v92] 游客无微信资料，清掉全局（顶栏保持阿蜥）
    kioskCanvasBtnMode = '';
    kioskUserInfoErrMsg = '';
    destroyAuthBtn();
    message = reasonMsg || '已选择随机昵称，正在确认…';
    doConfirmWithProfile({ nick: nick, avatarUrl: '', source: 'guest' });
  }
  function ensureAuthBtnLifecycle() {
    try {
      if (state === 'ready' && needAuth()) {
        kioskCanvasBtnMode = 'guest';
        if (typeof wx === 'undefined' || typeof wx.createUserInfoButton !== 'function') {
          if (!kioskUserInfoErrMsg) setUserInfoError('A01', { errMsg: 'wx.createUserInfoButton unavailable' }, '此环境无资料按钮，可选随机昵称');
        } else if (!ensureAuthBtn()) {
          if (!kioskUserInfoErrMsg) setUserInfoError('A01', { errMsg: authBtnError }, '创建资料按钮失败，可重试或选随机昵称');
        }
      } else if (authBtn) {
        destroyAuthBtn();
      }
    } catch (e) {
      if (!kioskUserInfoErrMsg) setUserInfoError('A10', e, '资料按钮异常，可重试或选随机昵称');
    }
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  // [v89-btn] 切角（倒角）矩形路径：四角 45° 斜切，像素金属按钮用
  function bevelRectPath(ctx, x, y, w, h, c) {
    c = Math.min(c, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }
  // [v91] 恢复像素金属倒角金色授权按钮（v89-btn 定稿视觉）。
  //   v90b 曾把它降级成纯文字兜底；但授权热区已不在封面 PLAY 上，若没有可见按钮，
  //   玩家根本不知道点哪里 —— 授权入口必须看得见、点得到。
  function drawAuthButton(ctx, w, h) {
    var z = authZone(w, h);
    var minSide = Math.min(z.w, z.h);
    var bz = Math.max(6, Math.round(minSide * 0.15));          // 倒角（切角）尺寸
    var ring = Math.max(3, Math.round(minSide * 0.045));        // 金属内环厚度
    var fin = ring + Math.max(2, Math.round(ring * 0.6));       // 面内缩
    var gx0 = z.x + fin, gy0 = z.y + fin, gxw = z.w - fin * 2, gyh = z.h - fin * 2;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // 1) 硬边投影（像素风：无模糊）
    ctx.fillStyle = 'rgba(18,10,0,0.38)';
    bevelRectPath(ctx, z.x + 5, z.y + 7, z.w, z.h, bz); ctx.fill();
    // 2) 金属外框（深铜金）
    ctx.fillStyle = '#5b3d0e';
    bevelRectPath(ctx, z.x, z.y, z.w, z.h, bz); ctx.fill();
    // 3) 亮金内环
    ctx.fillStyle = '#d8b24a';
    bevelRectPath(ctx, z.x + ring, z.y + ring, z.w - ring * 2, z.h - ring * 2, Math.max(2, bz - ring)); ctx.fill();
    // 4) 金色面（内嵌，轻微渐变）
    var grad = null;
    try { grad = ctx.createLinearGradient(0, gy0, 0, gy0 + gyh); } catch (eG) {}
    if (grad) { grad.addColorStop(0, '#fff0b8'); grad.addColorStop(0.45, '#ffcf52'); grad.addColorStop(1, '#e89a22'); ctx.fillStyle = grad; }
    else ctx.fillStyle = '#ffcf52';
    bevelRectPath(ctx, gx0, gy0, gxw, gyh, Math.max(2, bz - fin)); ctx.fill();
    // 5) 像素金属倒角高光（上+左亮条）
    ctx.fillStyle = 'rgba(255,246,210,0.92)';
    ctx.fillRect(gx0 + gxw * 0.06, gy0, gxw * 0.88, Math.max(2, Math.round(gyh * 0.10)));
    ctx.fillRect(gx0, gy0 + gyh * 0.06, Math.max(2, Math.round(gxw * 0.06)), gyh * 0.88);
    // 5b) 像素金属倒角阴影（下+右暗条）
    ctx.fillStyle = 'rgba(120,72,10,0.85)';
    ctx.fillRect(gx0 + gxw * 0.06, gy0 + gyh - Math.max(2, Math.round(gyh * 0.12)), gxw * 0.88, Math.max(2, Math.round(gyh * 0.12)));
    ctx.fillRect(gx0 + gxw - Math.max(2, Math.round(gxw * 0.07)), gy0 + gyh * 0.06, Math.max(2, Math.round(gxw * 0.07)), gyh * 0.88);
    // 6) 主标题（[v92] 字号调小一些，自动缩号不出框）
    var titleStart = Math.min(gyh * 0.36, gxw / (AUTH_BTN_TITLE.length * 1.05));
    var titleFs = fitFont(ctx, AUTH_BTN_TITLE, gxw * 0.82, Math.round(titleStart), 12, true);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillText(AUTH_BTN_TITLE, z.x + z.w / 2 + 2, gy0 + gyh * 0.38 + 2);
    ctx.fillStyle = '#3d2404';
    ctx.fillText(AUTH_BTN_TITLE, z.x + z.w / 2, gy0 + gyh * 0.38);
    // 7) 副标题（[v92] 白字 + 新文案，带轻阴影保证金字底上可读）
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(70,40,0,0.60)'; ctx.shadowBlur = 3;
    fitFont(ctx, AUTH_BTN_SUB, gxw * 0.94, Math.round(gyh * 0.165), 9, false);
    ctx.fillText(AUTH_BTN_SUB, z.x + z.w / 2, gy0 + gyh * 0.71);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    ctx.restore();
  }
  // [v90b] 呼吸光晕已移除：封面自带的 PLAY 即按钮本体，不在封面上叠加任何光晕/按钮
  //   （仅 authZone 上的原生透明热区承载点击）；保留 playZone() 供热区换算使用。
  function render(ctx, canvas) {
    ensureAuthBtnLifecycle();   // [v27] 授权按钮随状态创建/销毁（off/done 一律销毁，避免残留盖住游戏）
    if (!active() || !ctx) return;
    refreshWin();
    var w = winW, h = winH, sz = Math.min(w, h);
    var pz = playZone(w, h);
    var needNow = needAuth();
    // [v47] 需要授权时用金色按钮热区（覆盖 PLAY 位置）；否则用 PLAY 热区
    cover = needNow ? authZone(w, h) : pz;
    ctx.save();
    ctx.fillStyle = '#091a30'; ctx.fillRect(0, 0, w, h);
    var imgReady = coverImgState === 'ready' && coverImg;
    if (imgReady) {
      // 2026-10-11 晚：改为 contain 完整显示（保持比例、不拉伸、不裁切），上下留深色衬边
      try {
        var iw = Number(coverImg.width) || 940, ih = Number(coverImg.height) || 1672;
        var k = Math.min(w / iw, h / ih);
        var dw = iw * k, dh = ih * k;
        ctx.drawImage(coverImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } catch (e) { imgReady = false; }
    }
    if (!imgReady) {
      // 兜底：图未就绪/加载失败时的纯绘制封面（样式与杭州版呼应）
      ctx.fillStyle = '#7ec8e8'; ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold ' + Math.round(sz * 0.096) + 'px sans-serif';
      ctx.fillText('超级舌阿蜥', w / 2, h * 0.24);
      ctx.fillStyle = '#0d3b57'; ctx.font = 'bold ' + Math.round(sz * 0.05) + 'px sans-serif';
      ctx.fillText('杭州限定版', w / 2, h * 0.315);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // Status banner: wrap text to three lines, independent of native UI.
    {
      var msgY = needNow ? h * 0.565 : h * 0.615, msgFs = Math.round(sz * 0.036);
      ctx.font = 'bold ' + msgFs + 'px sans-serif';
      var msgLines = [message];
      try {
        var maxMsgW = w * 0.90;
        if (ctx.measureText(message).width > maxMsgW) {
          msgLines = [];
          var mcur = '';
          for (var mi = 0; mi < message.length; mi++) {
            var mtest = mcur + message.charAt(mi);
            if (mcur && ctx.measureText(mtest).width > maxMsgW) { msgLines.push(mcur); mcur = message.charAt(mi); }
            else mcur = mtest;
          }
          if (mcur) msgLines.push(mcur);
          if (msgLines.length > 3) msgLines = msgLines.slice(0, 3);
        }
      } catch (eWrap) {}
      var msgLh = Math.round(msgFs * 1.32);
      var msgBandH = msgLines.length * msgLh + Math.round(msgFs * 0.9);
      ctx.fillStyle = 'rgba(6,22,40,0.74)';
      ctx.fillRect(w * 0.03, msgY - msgBandH / 2, w * 0.94, msgBandH);
      ctx.fillStyle = '#ffe9a3';
      for (var li = 0; li < msgLines.length; li++) {
        ctx.fillText(msgLines[li], w / 2, msgY + (li - (msgLines.length - 1) / 2) * msgLh);
      }
    }
    if (state === 'ready' && imgReady) {
      // [v20 2026-10-11] 用户要求去掉黄色高亮框：热区 pz 仍生效，只是不再绘制描边/填充
    }
    // [v91] 需要授权时**始终**绘制可见授权按钮：v90b 只在封面未就绪时兜底绘制，导致封面就绪后
    //   画面上没有任何授权入口提示，玩家点 PLAY 落进 canvas 兜底直接开局、跳过隐私授权。
    //   授权入口必须看得见、点得到（按钮本体=原生透明热区，视觉由本函数绘制）。
    if (state === 'ready' && needNow) {
      drawAuthButton(ctx, w, h);
    }
    if (state === 'checking' || state === 'error') {
      ctx.fillStyle = 'rgba(4,14,28,0.55)'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = state === 'error' ? '#ffb3a3' : '#eaf4ff';
      ctx.font = 'bold ' + Math.round(sz * 0.044) + 'px sans-serif';
      ctx.fillText(message, w / 2, h * 0.47);
      if (state === 'error') {
        ctx.fillStyle = '#c9d8e6'; ctx.font = Math.round(sz * 0.03) + 'px sans-serif';
        ctx.fillText('请重新扫描大屏上的现场二维码', w / 2, h * 0.53);
      }
    }
    if (imgReady && (state === 'ready' || state === 'sending')) {
      // [v49] 引导文字加大 + 黑色描影保证封面上可读
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 6;
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.font = Math.round(sz * 0.031) + 'px sans-serif';
      var hint1 = state === 'sending' ? '正在授权现场大屏…'
        : (needNow ? '点击金色按钮授权 · 用微信头像昵称上现场大屏' : '点击 PLAY 开始游戏');
      var hint2 = state === 'sending' ? ''
        : (needNow ? '' : '手机启动后，请在大屏按空格开始');
      ctx.fillText(hint1, w / 2, needNow ? h * 0.963 : h * 0.900);
      if (hint2) ctx.fillText(hint2, w / 2, h * 0.940);
      ctx.restore();
    }
    // Persistent grey guest choice, always reachable even when a native API fails.
    // It is CANVAS-owned, outside the native UserInfoButton rectangle.
    if (state === 'ready' && needNow) {
      var gz = guestZone(w, h);
      kioskSettingBtnZone = gz;
      ctx.save();
      // [v90] 细长半透明胶囊：不抢封面视觉，仅作「无资料也能玩」的兜底入口。
      ctx.fillStyle = 'rgba(8,20,36,0.62)';
      roundRectPath(ctx, gz.x, gz.y, gz.w, gz.h, Math.round(gz.h * 0.5)); ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(216,226,239,0.55)'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      fitFont(ctx, '不用微信资料 · 随机昵称开始', gz.w * 0.90, Math.round(gz.h * 0.46), 12, true);
      ctx.fillText('不用微信资料 · 随机昵称开始', w / 2, gz.y + gz.h * 0.52);
      ctx.restore();
    } else {
      kioskSettingBtnZone = null;
    }
    // Opaque, photo-readable diagnostics: unabridged errno/errMsg, wrapped per line.
    if (state === 'ready' && kioskUserInfoErrMsg && needNow) {
      var rawLines = String(kioskUserInfoErrMsg).split('\n');
      var dispLines = [];
      for (var ri = 0; ri < rawLines.length; ri++) {
        var rl = rawLines[ri];
        if (!rl) { dispLines.push(' '); continue; }
        while (rl.length > 27) { dispLines.push(rl.slice(0, 27)); rl = rl.slice(27); }
        dispLines.push(rl);
      }
      var errFs = Math.max(10, Math.round(sz * 0.023));
      var lineH = Math.round(errFs * 1.32);
      var panelH = Math.min(h * 0.265, lineH * (dispLines.length + 1) + 24);
      var panelY = Math.round(h * 0.300);
      ctx.save();
      ctx.fillStyle = 'rgba(8,16,28,0.96)';
      roundRectPath(ctx, w * 0.045, panelY, w * 0.91, panelH, 12); ctx.fill();
      ctx.strokeStyle = '#ff9090'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffb0b0'; ctx.font = 'bold ' + errFs + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText('[资料授权错误 / ' + (authDiag.split(':')[0] || 'A02') + ']', w / 2, panelY + 6);
      ctx.fillStyle = '#ffffff'; ctx.font = errFs + 'px sans-serif';
      var maxLines = Math.max(1, Math.floor((panelH - lineH - 10) / lineH));
      for (var di = 0; di < dispLines.length && di < maxLines; di++) {
        ctx.fillText(dispLines[di], w / 2, panelY + 6 + lineH * (di + 1));
      }
      ctx.restore();
    }
    // [v68] 版本角标（左下角小字）：一眼确认手机跑的是哪个包（体验版/正式版排查）
    try {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.40)';
      ctx.font = '10px sans-serif';
      ctx.fillText('v97', 8, h - 8);
    } catch (eV68) {} finally { try { ctx.restore(); } catch (eV68b) {} }
    ctx.restore();
  }
  function tap(e, canvas) {
    if (!active()) return false;
    if (state !== 'ready') return true;
    var t = e && e.touches && e.touches[0];
    if (!t) return true;
    var x = Number(t.clientX !== undefined ? t.clientX : t.pageX);
    var y = Number(t.clientY !== undefined ? t.clientY : t.pageY);
    if (needAuth()) {
      var gz = guestZone(winW, winH);
      if (x >= gz.x && x <= gz.x + gz.w && y >= gz.y && y <= gz.y + gz.h) {
        authCode('A08', '玩家主动选择随机昵称开始');
        startAsGuest('已用随机昵称开始');
        return true;
      }
      // This normally belongs to the native UI. Canvas is just a fallback when
      // createUserInfoButton did not materialize on this device.
      var az = authZone(winW, winH);
      if (x >= az.x && x <= az.x + az.w && y >= az.y && y <= az.y + az.h) confirm();
      return true;
    }
    var pz = playZone(winW, winH);
    if (x >= pz.x && x <= pz.x + pz.w && y >= pz.y && y <= pz.y + pz.h) confirm();
    return true;
  }
  try { refreshWin(); } catch (e) {}
  try { topupPool(); } catch (e) {}
  try { topupFixed(); } catch (e) {}   // [v26] 冷启动顺带生成固定备用码（普通玩家也触发，池空时大屏才有码可降级展示）
  try { begin(typeof wx !== 'undefined' && wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : null); } catch (e) {}
  // onShow：后台运行的小游戏被现场码再次拉起时，能重新进入专属封面（新会话号才触发）。
  try { if (typeof wx !== 'undefined' && wx.onShow) wx.onShow(function (o) { begin(o); }); } catch (e) {}
  return { active: active, render: render, tap: tap, confirm: confirm,
           debugState: function () { return state; }, debugSession: function () { return sid; },
           debugAuth: function () { return { needAuth: needAuth(), hasBtn: !!authBtn, err: authBtnError, diag: authDiag, tries: authBtnTries, geom: authGeomKey, win: winW + 'x' + winH }; } };
})();
(function (modules, nativeRequire) {
  'use strict';
  var cache = Object.create(null);
  function localRequire(id) {
    if (cache[id]) return cache[id].exports;
    if (!modules[id]) {
      if (typeof nativeRequire === 'function') return nativeRequire(id);
      throw new Error('Module not found: ' + id);
    }
    var module = cache[id] = { exports: {} };
    modules[id](localRequire, module, module.exports);
    return module.exports;
  }
  localRequire('./game');
})({
"./sprite_manifest": function (require, module, exports) {
module.exports = {
  "image": "res_core/sprites/axi_tongue_24_288_grid.png",
  "frameWidth": 288,
  "frameHeight": 288,
  "logicalFrameWidth": 173.70,
  "logicalFrameHeight": 173.70,
  "frameCount": 24,
  "columns": 6,
  "rows": 4,
  "mouthAnchors": [
    { "x": 86.84, "y": 44.31 },
    { "x": 97.85, "y": 45.80 },
    { "x": 108.53, "y": 49.31 },
    { "x": 118.23, "y": 55.47 },
    { "x": 126.32, "y": 64.05 },
    { "x": 131.62, "y": 74.85 },
    { "x": 134.78, "y": 86.84 },
    { "x": 134.51, "y": 99.63 },
    { "x": 130.34, "y": 111.95 },
    { "x": 121.77, "y": 121.77 },
    { "x": 111.83, "y": 130.10 },
    { "x": 100.08, "y": 136.22 },
    { "x": 86.84, "y": 138.08 },
    { "x": 73.55, "y": 136.48 },
    { "x": 61.61, "y": 130.57 },
    { "x": 51.43, "y": 122.27 },
    { "x": 43.25, "y": 112.02 },
    { "x": 39.02, "y": 99.67 },
    { "x": 38.50, "y": 86.86 },
    { "x": 41.62, "y": 74.73 },
    { "x": 47.22, "y": 63.96 },
    { "x": 55.63, "y": 55.63 },
    { "x": 65.30, "y": 49.52 },
    { "x": 75.78, "y": 45.54 }
  ],
  "animations": {
    "idle":       { "row": 0, "start": 0, "frames": 24, "fps": 1 },
    "air_curl":   { "row": 0, "start": 0, "frames": 24, "fps": 12 },
    "tongue_up":  { "row": 0, "start": 0, "frames": 24, "fps": 1 },
    "tongue_mid": { "row": 0, "start": 0, "frames": 24, "fps": 1 },
    "tongue_down":{ "row": 0, "start": 0, "frames": 24, "fps": 1 },
    "hit":        { "row": 0, "start": 0, "frames": 24, "fps": 1 },
    "victory":    { "row": 0, "start": 0, "frames": 24, "fps": 12 }
  }
};
},
"./aux_manifest": function (require, module, exports) {
module.exports = {
  "curl": {
    "image": "res_core/sprites/axi_curl_36_160_grid.png",
    "frameWidth": 160,
    "frameHeight": 160,
    "logicalFrameWidth": 115.2,
    "logicalFrameHeight": 115.2,
    "frameCount": 36,
    "columns": 6,
    "rows": 6,
    // 2026-09-07：翻滚精灵暂只用 axi_curl_36_160_grid.png，闭眼/半闭眼两张先不使用（路径清空即不加载不切换，恢复时填回路径即可）
    "blinkHalfImage": "",
    "blinkClosedImage": "",
    "directional": true,
    "sourceFacing": "right"
  },
  "victory": {
    "image": "res_core/sprites/axi_victory_5_128.png",
    "frameWidth": 228,
    "frameHeight": 128,
    "logicalFrameWidth": 228,
    "logicalFrameHeight": 128,
    "frameCount": 5
  },
  "soul": {
    "image": "res_core/sprites/axi_soul_4_64.png",
    "frameWidth": 64,
    "frameHeight": 64,
    "logicalFrameWidth": 64,
    "logicalFrameHeight": 64,
    "frameCount": 4
  },
  "dizzy": {
    "image": "res_core/sprites/axi_dizzy_1_128.png",
    "frameWidth": 247,
    "frameHeight": 128,
    "logicalFrameWidth": 247,
    "logicalFrameHeight": 128,
    "frameCount": 1
  },
  "fart": {
    "image": "res_core/sprites/axi_fart_1_128.png",
    "frameWidth": 110,
    "frameHeight": 110,
    "logicalFrameWidth": 110,
    "logicalFrameHeight": 110,
    "frameCount": 1
  }
};
},
"./audio_manifest": function (require, module, exports) {
module.exports = {
  masterVolume: 0.62,
  sfx: {
    collision_wall:   'res_core/audio/collision_wall.wav',
    collision_bumper:  'res_core/audio/collision_bumper.wav',
    score_food:        'res_core/audio/score_food.wav',
    tongue_extend:     'res_core/audio/tongue_extend.wav',
    tongue_attach:     'res_core/audio/tongue_attach.wav',
    tongue_detach:     'res_core/audio/tongue_detach.wav',
    spin_loop:         'res_core/audio/spin_loop.wav',
    portal_travel:     'res_core/audio/portal_travel.mp3',
    fart_boost:        'res_core/audio/fart_boost.wav',
    death_8bit:        'res_core/audio/death_8bit.wav',
    soul_ascend_8bit:  'res_core/audio/soul_ascend_8bit.wav',
    finish_applause:   'res_core/audio/finish_applause.wav',
    finish_confetti:   'res_core/audio/finish_confetti.wav',
    voice_wuhoo:       'res_core/audio/voice_wuhoo.wav',
    voice_clear:       'res_core/audio/voice_clear.wav'
  }
};
},
"./bgm_manifest": function (require, module, exports) {
module.exports = {
  tracks: [
    { id: 'fruit_loop_dash', name: 'Fruit Loop Dash', path: 'res_scene/BGM/Fruit Loop Dash-LOOP.mp3' },
    { id: 'pixel_carnival', name: 'Pixel Carnival Stroll', path: 'res_scene/BGM/3.Pixel Carnival Stroll.mp3' }
  ],

  day: 'res_scene/BGM/Fruit Loop Dash-LOOP.mp3',
  night: 'res_scene/BGM/3.Pixel Carnival Stroll.mp3',

  stageTracks: {
    T1: 'day',
    T2: 'day',
    T3: 'day',
    L1: 'day',    // 森林
    L2: 'day',    // 农村
    L3: 'day',    // 上海
    L4: 'day',    // 杭州（2026-10-01 新增，其后关卡整体顺延一位）
    L5: 'day',    // 香港
    L6: 'day',    // 迪拜
    L7: 'night',  // 东京
    L8: 'day',    // 巴黎
    L9: 'night',  // 纽约
    L10: 'day',   // 墨西哥城
    L11: 'night'  // 台北夜市
  },

  nightThemes: ['cave', 'taipei_night', 'newyork', 'tokyo'],

  volume: 0.6
};
},
"./unlock_config": function (require, module, exports) {
'use strict';

module.exports = {
  unlockScores: {
    4: 5000,
    5: 8000,
    6: 12000,
    7: 17000,
    8: 23000,
    9: 30000,
    10: 38000
  },

  // 传送过程完全使用 Canvas + WebAudio 程序化效果，不载入影片。
  portalSprite: 'res_core/sprites/portal_distance_8_320x512.png',
  portalFrameWidth: 256,
  portalFrameHeight: 409,
  portalFrameCount: 8,

  portalWidth: 120,
  portalHeight: 190,

  portalSpawnAhead: 170,
  portalSpawnSeconds: 0.35,

  portalEntrySeconds: 0.72,
  portalTravelSeconds: 2.00,
  portalWhiteSeconds: 1.00
};
},
"./cloud_config": function (require, module, exports) {
// —— 云开发配置（排行榜 + 黄金番薯云端账户）——
// 【只需填一处】把下面 env 换成你的云开发环境 ID（形如 cloud1-xxxxxxxx 或 super-tongue-xxxxxxxx）。
// 填好后 enabled 会自动开启，无需手动改 enabled。
// 环境 ID 获取：微信开发者工具 → 顶部「云开发」→ 环境名称旁的 ID。
// 填完后还需：右键 cloudfunctions/account 与 cloudfunctions/leaderboard → 上传并部署（云端安装依赖）。
var CLOUD_ENV = 'cloud1-d6gu6meu3ce6fd439';   // 云开发环境 ID
module.exports = {
  enabled: CLOUD_ENV.trim() !== '',  // 填了环境 ID 即自动开启
  env: CLOUD_ENV
};
},
"./monetization_config": function (require, module, exports) {
module.exports = {
  /* ══════════════════════════════════════════════════════════════════════
     ★★★ 只有这三个空需要你填，位置就在下面三行 ★★★

     去哪里拿：微信公众平台（mp.weixin.qq.com）登录本小游戏
              → 左侧「收入变现」→「流量主」（有些账号左侧直接显示「流量主」）
              →「广告位管理」→「新建广告位」
     拿到什么样：一串以 adunit- 开头的字符，例如  adunit-1a2b3c4d5e6f7a8b
                 只复制 ID 本身，不要带引号、空格、换行
     怎么填：把 ID 粘到下面单引号中间，例如
             rewardedVideoAdUnitId: 'adunit-1a2b3c4d5e6f7a8b',
     没建好怎么办：留空字符串 '' 即可。留空 = 该广告位完全不展示，
                  程序不会报错、也不会白送黄金番薯（安全预留态）。
     填完怎么验证：保存 → 开发者工具点「编译」→ 控制台会打印一行
                  [ad] 广告位自检：激励视频 已就绪 / 插屏 已就绪 / 原生模板 已就绪（3/3 就绪）
                  三处都显示「已就绪」才算真的接好了。
     ══════════════════════════════════════════════════════════════════════ */

  // ① 激励视频 —— 后台类型选「激励视频广告」【主力收入，先建这个】
  //    用在：死亡复活、次数不足追加一局、黄金番薯弹射技能
  rewardedVideoAdUnitId: 'adunit-90262c023ee480a2',   // [2026-11-15] 后台「超舌·激励视频」已创建（默认/兜底广告位）
  devGrantRewardedAd: false,      // 上传前必须保持 false（true = 跳过真实广告直接发奖励，仅本地调试用）

  // [V5.9.50] 复活规则改版 —— 短/长两段广告位 + 每命番薯额度
  //   ★ 微信激励视频「分长短」：时长档由广告位后台配置决定（后台新建时选 15 秒 / 30 秒），代码无法指定秒数。
  //     → 一个广告位 = 一个时长档；要「短广告 / 30 秒长广告」两种，必须在后台建两个激励视频广告位、拿两个 ID。
  //   ★ 后台建设（微信公众平台 → 流量主 → 广告位管理 → 新建「激励视频广告」）：
  //       ① 时长选「15 秒」→ 名称建议「超舌·短广告_额度复活」→ ID 填到 shortRewardedAdUnitId；
  //       ② 时长选「30 秒」→ 名称建议「超舌·长广告_番薯耗尽」→ ID 填到 longRewardedAdUnitId。
  //   ★ 现状 [V5.9.55]：短广告位已填真实 ID（后台 15 秒档）→「看短广告」复活不再回退长广告位；长广告位仍空 → 回退默认位。
  shortRewardedAdUnitId: 'adunit-5de42852a3b83ae6',  // 短广告位（后台 15 秒档）：每命 3 格番薯用尽后看，看完用 1 颗番薯复活；不赠送番薯
  longRewardedAdUnitId: '',       // 长广告位（后台 30 秒档）：账户番薯=0 时强制观看，看完赠送 1 颗并复活
  reviveQuotaPerLife: 3,          // 每命免费/直接番薯复活额度（HUD 左上角三格）；用完需看短广告

  // ② 插屏 —— 后台类型选「插屏广告」，名称「超舌·插屏_阵亡结算」
  //    [v5.9.37] 触发点已从「死亡瞬间」挪到「整局结束、回首页之前」（returnToMenuAfterGameOver）：
  //    原来它会在复活面板打开的同时全屏盖上来，玩家关掉广告才能看到「是否要看视频复活」，
  //    等于在自己最值钱的激励视频门口放了个闸机。现在只在玩家已经决定离开这一局时收一次费用。
  //    节流 180 秒；因只在回首页触发，天然每局最多一次。
  interstitialAdUnitId: 'adunit-5b721694ac7b1518',  // [2026-11-15] 后台「超舌·插屏_阵亡结算」已建（组件审核已通过）
  devGrantInterstitialAd: false,  // 上传前必须保持 false

  // ③ 原生模板（矩阵格子形态）—— 后台类型选「原生模板广告」，模板选「矩阵格子」
  //    ⚠ 不要选「格子广告」：wx.createGridAd 自基础库 2.30.2 起停止维护，本项目 2.30.4 已超过；
  //      wx.createBannerAd 自 3.5.5 起也停维，官方统一推荐 wx.createCustomAd（2.11.1+ 支持）。
  //    用在：仅奖励弹窗打开、且面板底部留白足够时贴屏幕底边；
  //      首页底部 828~960 全是点击热区（PLAY/排行榜/皮肤），所以首页不放。
  nativeAdUnitId: 'adunit-77f110fbf727823e',   // [2026-11-15] 后台自定义模板「超舌·矩阵格子_奖励弹窗」（多格子样式）
  // 每日免费游戏次数：2 次（[2026-11-15] 用户口径「每天送两次游戏次数」）。
  // 用完后首页右上角显示 20:00 倒计时，到点自动恢复 1 次；
  // 中途想继续玩就看激励视频（看广告无次数上限，立即 +1 次并取消冷却）。
  dailyFreePlays: 2,
  // 每天仅 1 命：取消原本的「每局 3 命」。命用完后只能看广告复活或等 20 分钟冷却。
  livesPerPlay: 1,
  recoveryMinutes: 20,
  // 分享复活每日上限（每次分享消耗 1 次额度，不可选文件传输助手）。
  dailyShareRevives: 3,
  // —— 黄金番薯奖励数值（可调）——
  dailyLoginReward: 2,  // 每日登录基础奖励（个）。2026-10-10：与 account 云函数 DAILY_LOGIN_REWARD=2 对齐（此前本地 1 / 云端 2 不一致，登录弹窗文案会显示错值）
  streak7Bonus: 5       // 连续登录满 7 天额外奖励（个）
  // 广告可无限重复使用获取游戏次数/复活（无每日上限、无本局限制）。
};
},
"./character_ui": function (require, module, exports) {
'use strict';

module.exports = {
  name: '阿蜥AXI',
  portrait: {
    image: 'res_ui/ui/axi_avatar_pixel.jpg',
    focusX: 0.50,
    focusY: 0.50,
    zoom: 1.08,
    pixelated: true
  }
};
},
"./open_data_leaderboard": function (require, module, exports) {
'use strict';

var context = null;
var canvasReady = false;
var OPEN_DATA_W = 690;
var OPEN_DATA_H = 1100;
var bestKey = 'super_tongue_axi_open_data_best';
var uidKey = 'super_tongue_axi_leaderboard_uid';
var uid = '';
var testMode = false;
var testRows = [];

function ensureUid() {
  try { uid = String(wx.getStorageSync(uidKey) || ''); } catch (e) {}
  if (!uid) {
    uid = 'u_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    try { wx.setStorageSync(uidKey, uid); } catch (e2) {}
  }
  return uid;
}
function detectDevtools() {
  try {
    var info = wx.getDeviceInfo ? wx.getDeviceInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : {});
    return String((info && info.platform) || '').toLowerCase() === 'devtools';
  } catch (e) { return false; }
}
function makeTestRows() {
  var names = ['阿蜥本尊','珍珠猎人','水都飞侠','沙漠旅人','舌尖高手','弹簧骑士','天空漫游者','夜市冠军'];
  var rows = [];
  for (var i = 0; i < 50; i++) {
    rows.push({
      nickname: names[i % names.length] + (i > 7 ? String(i + 1) : ''),
      avatarUrl: '',
      score: Math.max(10, 9800 - i * 173),
      city: i % 3 === 0 ? '台北市' : (i % 3 === 1 ? '新北市' : '台中市'),
      uid: i === 11 ? ensureUid() : 'test_' + i,
      source: 'test'
    });
  }
  return rows;
}
function normalizeBridgeRows(rows) {
  rows = Array.isArray(rows) ? rows : [];
  return rows.slice(0, 50).map(function(row, index) {
    row = row || {};
    var current = !!row.isCurrent;
    return {
      nickname: String(row.nickname || row.nickName || ('本地玩家' + (index + 1))).slice(0, 12),
      avatarUrl: String(row.avatarUrl || '').slice(0, 1024),
      score: Math.max(0, Math.floor(Number(row.score) || 0)),
      city: String(row.city || '').slice(0, 24),
      uid: current ? ensureUid() : String(row.uid || row.playerId || ('local_' + index)),
      isCurrent: current,
      source: 'local'
    };
  });
}
function ensureCanvasSize(notifyOpenData) {
  if (!context || !context.canvas) return false;
  var changed = false;
  if (context.canvas.width !== OPEN_DATA_W) { context.canvas.width = OPEN_DATA_W; changed = true; }
  if (context.canvas.height !== OPEN_DATA_H) { context.canvas.height = OPEN_DATA_H; changed = true; }
  canvasReady = true;
  if (notifyOpenData || changed) {
    post({ type: 'resize', canvasWidth: OPEN_DATA_W, canvasHeight: OPEN_DATA_H });
  }
  return true;
}
function init() {
  ensureUid();
  // [v5.9.34] 只在没被预设过时才覆盖：setTestMode 现在可以在 init 之前调用
  // （它不再触发开放域初始化），若这里无条件赋值会把之前塞进去的演示数据冲掉。
  if (!testMode) testMode = detectDevtools();
  if (!testRows.length) testRows = makeTestRows();
  try {
    if (wx.getOpenDataContext) {
      context = wx.getOpenDataContext();
      // [v5.9.23] 一律拼成单个字符串：开发者工具 Console 对多参数会触发
      // RangeError: Maximum call stack size exceeded（IDE 注入层序列化爆栈）。
      console.log('[排行榜] wx.getOpenDataContext 返回：' + (context ? '有 context' : 'null'));
      if (context && context.canvas) {
        console.log('[排行榜] openDataContext canvas 尺寸：' + context.canvas.width + 'x' + context.canvas.height);
      } else if (context) {
        console.warn('[排行榜] openDataContext 有 context 但缺少 canvas，尝试兼容获取...');
        try {
          if (typeof sharedCanvas !== 'undefined') context.canvas = sharedCanvas;
          else if (wx.getSharedCanvas) context.canvas = wx.getSharedCanvas();
        } catch (canvasFixErr) {
          console.warn('[排行榜] 兼容获取 canvas 失败：' + (canvasFixErr && canvasFixErr.message));
        }
      } else {
        console.warn('[排行榜] openDataContext 返回 null，当前环境不支持关系链排行榜');
      }
      // [v5.9.33] init 阶段**只设尺寸、不发消息**：以前这里走 ensureCanvasSize(true) 会 post 一条 resize，
      // 而此刻开放域多半还没执行到 wx.onMessage 注册，这条消息会被微信缓冲并在注册时批量分发（红字来源）。
      // 开放域脚本自己已经用 WIDTH/HEIGHT 初始化过画布，show() 消息里也带 canvasWidth/canvasHeight，
      // 所以这里完全不需要通知。
      if (context && context.canvas) {
        try {
          context.canvas.width = OPEN_DATA_W;
          context.canvas.height = OPEN_DATA_H;
          canvasReady = true;
        } catch (eInitSize) { canvasReady = false; }
      } else {
        ensureCanvasSize(true);
      }
    } else {
      console.warn('[排行榜] 当前环境不存在 wx.getOpenDataContext，无法使用微信关系链排行榜');
      context = null; canvasReady = false;
    }
  } catch (e2) {
    console.warn('[排行榜] wx.getOpenDataContext 初始化失败：' + (e2 && (e2.message || e2.errMsg || String(e2))));
    context = null; canvasReady = false;
  }
  return module.exports;
}
function submitHighestScore(score) {
  score = Math.max(0, Math.floor(Number(score) || 0));
  var old = 0;
  try { old = Math.max(0, Number(wx.getStorageSync(bestKey)) || 0); } catch (e) {}
  if (score > old) {
    try { wx.setStorageSync(bestKey, score); } catch (e2) {}
  }
  if (!wx.setUserCloudStorage) {
    console.log('[排行榜] 当前环境无 setUserCloudStorage（预览/开发者工具），仅使用本地测试成绩，分数=' + Math.max(score, old));
    post({ type: 'testScore', score: Math.max(score, old), uid: ensureUid() });
    return false;
  }
  if (score <= old) {
    console.log('[排行榜] 本次分数 ' + score + ' 未超过历史最高 ' + old + '，不更新微信云端成绩');
    post({ type: 'testScore', score: old, uid: ensureUid() });
    return false;
  }
  console.log('[排行榜] 检测到新最高分 ' + score + '（原 ' + old + '），准备提交微信关系链');
  // [v5.9.32] 回调必须整体兜底 + 立刻退出 wx 回调栈。
  // 现场栈 afterCallback → forEach → _1 → afterCallback → errorReport 说明：
  // 微信在分发某条 API 的 success/fail 时，回调里抛出的任何东西都会被 SDK 抓去 errorReport，
  // 而 IDE 注入层会在 shouldIgnoreError 里再次爆栈（卡 2.6 秒）。所以回调里只做赋值，
  // postMessage 一律 setTimeout(0) 挪到回调栈之外，且整段 try/catch。
  wx.setUserCloudStorage({
    KVDataList: [
      { key: 'score', value: String(score) },
      { key: 'uid', value: ensureUid() }
    ],
    success: function() {
      try { console.log('[排行榜] 成绩已提交至微信关系链成功，分数=' + score); } catch (ignoreOkLog) {}
      safeTickPost({ type: 'refresh' });
    },
    fail: function(err) {
      try { console.log('[排行榜] 成绩提交失败：' + (err && err.errMsg ? err.errMsg : '接口无返回') + '，分数=' + score); } catch (ignoreFailLog) {}
      safeTickPost({ type: 'testScore', score: score, uid: ensureUid() });
    }
  });
  return true;
}
// [v5.9.32] 把消息投递挪出 wx 回调栈：直接同步 postMessage 会在 afterCallback 里再嵌套一层
// 微信内部调用，一旦 IDE 注入层出错就是整条栈爆掉。延后一个 tick 投递，回调立刻返回。
function safeTickPost(message) {
  try {
    setTimeout(function () {
      try { post(message); } catch (ignoreTickPost) {}
    }, 0);
  } catch (ignoreTickSet) {
    try { post(message); } catch (ignoreTickPost2) {}
  }
}
// 手动设置城市已移除：城市由微信根据关系链数据自动提供，玩家无需手动设置；无城市则不计入同城榜。
function setTestMode(enabled, rows) {
  testMode = !!enabled;
  if (Array.isArray(rows) && rows.length) testRows = rows.slice(0, 50);
  else if (!testRows.length) testRows = makeTestRows();
  post({ type: 'testData', enabled: testMode, rows: testRows, uid: ensureUid() });
}
// [v5.9.34] 排行榜没被真正打开之前，一条消息都不发（v5.9.33 的 1.5 秒兜底时间设短了）。
// 现场证据（2026-11-14 20:37 截图）：`本次分数 5328 未超过历史最高 5328`(game.js:1293) 之后
// 紧跟 `注册 onMessage`(index.js:588)，然后红字 + `[jank] 帧间隔 2603ms`。
// 关键就是那个 **2603ms**：开放域首次加载要 2.6 秒，而我上一版写的是「1.5 秒定时放行」
// —— 1.5 秒时消息就放出去了，开放域还在加载，照样被微信缓冲，注册后再批量分发（_1 → forEach → afterCallback）
// 从而在 IDE 注入层递归爆栈。也就是说：**任何早于开放域注册的投递都会触发，固定时长兜底不可能安全**。
// 现在的口径是最保守也最正确的一种：
//   · 排行榜从未被打开过（openDataLive=false）→ post 直接丢弃，不入队、不延迟、不投递；
//     这些消息本来都是「榜单可见时才有意义」的（resize/testScore/testData），榜单没开就毫无作用；
//   · 只有 show()（玩家真的打开排行榜）才把 openDataLive 置 true 并放出 show 消息，
//     那一刻开放域必然已完成加载与注册，消息直接分发，不产生任何缓冲。
// 这样「注册前投递」这条路被彻底封死，不再依赖任何猜测的等待时长。
var openDataLive = false;
var postQueue = [];
function armPostQueue() {
  if (openDataLive) return;
  openDataLive = true;
  var list = postQueue;
  postQueue = [];
  for (var qi = 0; qi < list.length; qi++) {
    try { context.postMessage(list[qi]); } catch (eFlush) {}
  }
}
function post(message) {
  if (!context || !context.postMessage) return;
  if (!openDataLive) return; // 榜单未打开：丢弃，绝不制造「注册前到达」的消息
  try {
    context.postMessage(message || {});
  } catch (e) {}
}
function isAvailable() { return !!(context && context.canvas); }
function getCanvas() {
  if (!ensureCanvasSize(false)) return null;
  return context.canvas;
}
function show(tab, localRows, self) {
  // [v5.9.33] 排行榜真正被打开时，开放域必然已完成脚本加载与 onMessage 注册，
  // 这时才把预热期积压的消息（resize/testScore 等）一次性放出去，保证不再产生缓冲消息。
  armPostQueue();
  ensureCanvasSize(true);
  post({
    type: 'show',
    tab: tab || 'friend',
    uid: ensureUid(),
    testMode: testMode,
    testRows: testRows,
    localRows: normalizeBridgeRows(localRows),
    self: (self && self.nickname) ? {
      nickname: String(self.nickname || '微信玩家').slice(0, 20),
      avatarUrl: String(self.avatarUrl || '').slice(0, 1024),
      score: Math.max(0, Math.floor(Number(self.score) || 0)),
      city: String(self.city || '').slice(0, 24)
    } : null,
    canvasWidth: OPEN_DATA_W,
    canvasHeight: OPEN_DATA_H
  });
}
function hide() { post({ type: 'hide' }); }
function touch(phase, x, y) { post({ type: 'touch', phase: phase, x: Number(x) || 0, y: Number(y) || 0 }); }

module.exports = {
  init: init,
  submitHighestScore: submitHighestScore,
  setTestMode: setTestMode,
  post: post,
  isAvailable: isAvailable,
  getCanvas: getCanvas,
  show: show,
  hide: hide,
  touch: touch
};
},
"./game": function (require, module, exports) {
'use strict';

var canvas = wx.createCanvas();
var ctx = canvas.getContext('2d');
var sysInfo = wx.getSystemInfoSync();

// —— 微信社交分享：右上角菜单同时开放“发送给朋友”和“分享到朋友圈”。——
// 只补充平台分享入口，不改动既有“分享复活”流程；主动复活分享仍由 core_runtime 独立处理。
// 2026-09-30 三侠版：分享文案与封面同步更新为三侠版海报。
var SOCIAL_SHARE_TITLE = '超级舌阿蜥 · 三侠版：甩出长舌，挑战世界美食关卡！';
// 聊天转发用 5:4 横图；朋友圈缩略图按方形展示，必须用 1:1 方图，
// 否则 LOGO 两侧的「超级」「阿蜥」会被左右居中裁掉。
var SOCIAL_SHARE_IMAGE_FRIEND = 'assets/share_cover_5x4.jpg';
var SOCIAL_SHARE_IMAGE_TIMELINE = 'assets/share_cover_1x1.jpg';
var SOCIAL_SHARE_IMAGE = SOCIAL_SHARE_IMAGE_FRIEND; // 兼容既有引用
function buildSocialSharePayload(source, imageUrl) {
  return {
    title: SOCIAL_SHARE_TITLE,
    imageUrl: imageUrl || SOCIAL_SHARE_IMAGE_FRIEND,
    query: 'from=' + String(source || 'share_menu') + '&ts=' + String(Date.now())
  };
}
function enableWechatSocialShareMenu() {
  if (typeof wx === 'undefined') return;
  try {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline']
      });
    }
  } catch (ignoreShowShareMenuError) {}
}
try {
  enableWechatSocialShareMenu();
  // 从聊天/朋友圈/后台返回小游戏时再次刷新分享菜单，避免部分客户端菜单状态失效。
  if (typeof wx.onShow === 'function') {
    wx.onShow(function () { enableWechatSocialShareMenu(); });
  }
  if (typeof wx.onShareAppMessage === 'function') {
    wx.onShareAppMessage(function () {
      return buildSocialSharePayload('friend_share', SOCIAL_SHARE_IMAGE_FRIEND);
    });
  }
  // 部分基础库/终端才提供朋友圈监听，因此必须做能力检测；无此 API 时仍保留系统分享菜单兼容。
  if (typeof wx.onShareTimeline === 'function') {
    wx.onShareTimeline(function () {
      return buildSocialSharePayload('timeline_share', SOCIAL_SHARE_IMAGE_TIMELINE);
    });
  }
} catch (ignoreShareInitError) {}

// 云测试显示性能瓶颈集中在中高档 Android 设备：vivo X100/X200、nova 7 SE、Mate 30、P40 Pro、
// 24129RT7CC 等机型 CPU 均值 10%~21%、部分 FPS 低至 41~44。
// 根因：原分级只看 benchmarkLevel/内存，导致高分辨率(≥2K)机型被误判为 high 档，以 dpr=1.5 满特效
// 运行，canvas2d 的像素填充率成为瓶颈。现加入【屏幕分辨率/像素填充率】维度，并把安卓中端阈值放宽：
// 高分屏或中端机一律降到 balanced（dpr 1.25 / 粒子 76），低内存机降到 low（dpr 1.0 / 粒子 48）。
// 低档请求 45FPS，其余 60FPS；运行时若仍掉帧，core_runtime 会进一步动态降 dpr 兜底。
var PERFORMANCE_TIER = 'high';
var TARGET_FPS = 60;
var LOW_DEVICE = false;
function screenPixels() {
  var w = Number(sysInfo && (sysInfo.screenWidth || sysInfo.windowWidth)) || 0;
  var h = Number(sysInfo && (sysInfo.screenHeight || sysInfo.windowHeight)) || 0;
  if (w > 0 && h > 0) return w * h;
  return 0;
}
try {
  var platformName = String((sysInfo && sysInfo.platform) || '').toLowerCase();
  var benchmarkLevel = Number(sysInfo && sysInfo.benchmarkLevel);
  var memorySizeMB = Number(sysInfo && (sysInfo.memorySize || sysInfo.memorySizeMB)) || 0;
  var pixelRatio = Number(sysInfo && sysInfo.pixelRatio) || 1;
  var hasBenchmark = isFinite(benchmarkLevel) && benchmarkLevel > 0;
  // 像素总量（物理分辨率 × dpr²）是 canvas2d 填充率最直接的瓶颈指标。
  var totalPixels = screenPixels() * pixelRatio * pixelRatio;
  var highRes = totalPixels >= 2500000; // ≈1080p@1.5dpr 或 2K 屏，填充率压力大

  if (platformName === 'android') {
    if ((hasBenchmark && benchmarkLevel <= 10) || (memorySizeMB > 0 && memorySizeMB <= 3072)) {
      PERFORMANCE_TIER = 'low';
    } else if (
      (hasBenchmark && benchmarkLevel <= 25) ||
      (memorySizeMB > 0 && memorySizeMB <= 8192) ||
      highRes
    ) {
      // 放宽中端阈值(跑分≤25/内存≤8G)，并将高分屏纳入 balanced，避免 high 档填充率爆表。
      PERFORMANCE_TIER = 'balanced';
    }
  } else if (platformName === 'ios') {
    if (memorySizeMB > 0 && memorySizeMB <= 3072) PERFORMANCE_TIER = 'balanced';
    else if (highRes) PERFORMANCE_TIER = 'balanced'; // iPhone Plus/Pro Max 高分屏同样降一档
  }

  LOW_DEVICE = PERFORMANCE_TIER === 'low';
  TARGET_FPS = LOW_DEVICE ? 45 : 60;
  if (wx.setPreferredFramesPerSecond) wx.setPreferredFramesPerSecond(TARGET_FPS);
} catch(e) {
  PERFORMANCE_TIER = 'high';
  TARGET_FPS = 60;
  LOW_DEVICE = false;
  try { if (wx.setPreferredFramesPerSecond) wx.setPreferredFramesPerSecond(60); } catch (ignorePreferredFps) {}
}
var LOW_DEVICE_BG_SKIP = 0;

var spriteManifest = require('./sprite_manifest');
var auxManifest = require('./aux_manifest');
var audioManifest = require('./audio_manifest');
var bgmManifest = require('./bgm_manifest');
var unlockConfig = require('./unlock_config');
var cloudConfig = require('./cloud_config');
var monetizationConfig = require('./monetization_config');
var characterUi = require('./character_ui');
var openDataLeaderboardModule = require('./open_data_leaderboard');
var openDataLeaderboardInstance = null;
function ensureOpenDataLeaderboard() {
  if (!openDataLeaderboardInstance) {
    openDataLeaderboardInstance = openDataLeaderboardModule && openDataLeaderboardModule.init ? openDataLeaderboardModule.init() : openDataLeaderboardModule;
  }
  return openDataLeaderboardInstance || {};
}
// [v5.9.34] 提交成绩 / 设置测试数据**不触发**开放数据域初始化。
// 现场 `[jank] 帧间隔 2603ms scene=score_tally` 的真正来源就是这里：
// 结算时第一次 submitHighestScore → ensureOpenDataLeaderboard() → init() → wx.getOpenDataContext()，
// 首次创建开放数据域要同步加载并初始化，把整个结算帧卡住 2.6 秒（开发者工具尤为明显）。
// 而提交成绩只需要 wx.setUserCloudStorage，根本用不到 openDataContext 的 context；
// setTestMode 也只是给榜单塞演示数据（show 消息里本来就带 testRows）。
// 所以这两个方法直连模块本身，等玩家真去打开排行榜（show/getCanvas/isAvailable）时才创建开放域。
// [v5.9.39] 预热时机必须落在「静止场景」。
// 现场 `[jank] 帧间隔 2660ms scene=score_tally` 已实锤：开放数据域首次创建（wx.getOpenDataContext）
// 是**同步阻塞**的，上一版固定在「提交成绩后 500ms」，正好砸进仍在滚动的计分板。
// 现在改为轮询等待安全窗口：当前场景必须是 menu（首页待机：画面静止、玩家无操作），
// 且已在该场景停留 ≥800ms（躲开场景切换动画），才真正创建。
// 若等到放弃（约 42 秒）都没回首页，就不预热，等玩家真正点开排行榜时由 show() 同步创建。
var openDataPrewarmTimer = 0;
var openDataPrewarmTries = 0;
var openDataPrewarmDone = false;
var OPEN_DATA_PREWARM_POLL_MS = 700;
var OPEN_DATA_PREWARM_SETTLE_MS = 800;
var OPEN_DATA_PREWARM_MAX_TRIES = 60;
var openDataSafeScene = '';
var openDataSafeSceneAt = 0;
function openDataCurrentScene() {
  try {
    if (typeof GameGlobal !== 'undefined' && GameGlobal.__sxScene) return String(GameGlobal.__sxScene);
  } catch (eSceneRead) {}
  return '';
}
function openDataPrewarmReady() {
  var s = openDataCurrentScene();
  if (s !== 'menu') { openDataSafeScene = s; openDataSafeSceneAt = 0; return false; }
  var now = Date.now();
  if (openDataSafeScene !== s || !openDataSafeSceneAt) { openDataSafeScene = s; openDataSafeSceneAt = now; return false; }
  return (now - openDataSafeSceneAt) >= OPEN_DATA_PREWARM_SETTLE_MS;
}
function scheduleOpenDataPrewarm() {
  if (openDataLeaderboardInstance || openDataPrewarmDone || openDataPrewarmTimer) return;
  openDataPrewarmTries = 0;
  try { openDataPrewarmTimer = setTimeout(tryOpenDataPrewarm, OPEN_DATA_PREWARM_POLL_MS); }
  catch (eSetPrewarm) { openDataPrewarmDone = true; }
}
function tryOpenDataPrewarm() {
  openDataPrewarmTimer = 0;
  if (openDataLeaderboardInstance) { openDataPrewarmDone = true; return; }
  if (++openDataPrewarmTries > OPEN_DATA_PREWARM_MAX_TRIES) { openDataPrewarmDone = true; return; }
  if (!openDataPrewarmReady()) {
    try { openDataPrewarmTimer = setTimeout(tryOpenDataPrewarm, OPEN_DATA_PREWARM_POLL_MS); } catch (eNextPrewarm) {}
    return;
  }
  openDataPrewarmDone = true;
  try { ensureOpenDataLeaderboard(); } catch (ePrewarm) {}
}
// 开放数据域直到排行榜真正被打开时才初始化，避免冷启动/结算阶段创建额外 Canvas。
var openDataLeaderboard = {};
var LAZY_WITHOUT_INIT = { submitHighestScore: 1, setTestMode: 1 };
['submitHighestScore','setTestMode','post','isAvailable','getCanvas','show','hide','touch'].forEach(function(method) {
  openDataLeaderboard[method] = function() {
    var target = LAZY_WITHOUT_INIT[method] ? openDataLeaderboardModule : ensureOpenDataLeaderboard();
    // 提交成绩后只「排队等安全窗口」预热，绝不在结算帧同步创建（见上方 scheduleOpenDataPrewarm）。
    if (LAZY_WITHOUT_INIT[method]) scheduleOpenDataPrewarm();
    return target && typeof target[method] === 'function' ? target[method].apply(target, arguments) : (method === 'isAvailable' ? false : null);
  };
});
try { if (typeof GameGlobal !== 'undefined') GameGlobal.openDataLeaderboard = openDataLeaderboard; } catch (ignoreLeaderboardTestBridge) {}
// 关卡数据唯一来源：项目根目录 level_pack.json。
// 不使用 require(JSON)：微信开发者工具会把它改写为 level_pack.json.js，
// 与本项目的自定义模块加载器冲突。改用文件系统同步读取代码包内的 JSON。
// 通过编辑器验证保存的 TOOLS/level_pack.json 可在同一 releaseId 下优先载入；发布版本变更会自动失效旧本地地图。
function loadRootLevelPack() {
  var fs = wx.getFileSystemManager && wx.getFileSystemManager();
  if (!fs || typeof fs.readFileSync !== 'function') {
    throw new Error('[level-pack] 当前环境不支持读取根目录 level_pack.json');
  }

  var candidates = ['level_pack.json', './level_pack.json'];
  var text = '';
  var loadedPath = '';
  var errors = [];

  for (var i = 0; i < candidates.length; i++) {
    try {
      text = fs.readFileSync(candidates[i], 'utf8');
      loadedPath = candidates[i];
      if (text) break;
    } catch (readError) {
      errors.push(candidates[i] + ': ' + String(readError && (readError.errMsg || readError.message) || readError));
    }
  }

  if (!text) {
    var detail = errors.length ? ('；' + errors.join('；')) : '';
    throw new Error('[level-pack] 无法读取项目根目录 level_pack.json' + detail);
  }

  // 兼容带 UTF-8 BOM 的 JSON 文件。
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

  var rootPack;
  try {
    rootPack = JSON.parse(text);
  } catch (parseError) {
    throw new Error('[level-pack] 根目录 level_pack.json 解析失败：' + String(parseError && parseError.message || parseError));
  }

  if (!rootPack || !Array.isArray(rootPack.stages) || !rootPack.stages.length) {
    throw new Error('[level-pack] 根目录 level_pack.json 格式错误：stages 必须是非空数组');
  }

  // 启动时固定使用包内根目录 level_pack.json，不再自动覆盖成本地编辑器保存的旧草稿。
  // 手机编辑器「载入地图」按钮（confirmEditorLoad）仍有独立路径可加载本地草稿。
  try {
  } catch (ignoreRootMapLog) {}
  return rootPack;
}
var levelPack = null;
var levelPackLoadError = null;
function ensureRootLevelPackLoaded() {
  if (levelPack) return levelPack;
  try {
    levelPack = loadRootLevelPack();
    levelPackLoadError = null;
  } catch (error) {
    levelPackLoadError = error;
    throw error;
  }
  return levelPack;
}
var core = null;

var booted = false;
var LOADING_COMPLETE_KEY = 'super_tongue_axi_v5810_warmup_metrics';
var BOOT_REVIVE_CHECKPOINT_KEY = 'super_tongue_axi_v5823_revive_checkpoint';
var bootReviveResumeHint = false;
var bootShareReturnLaunch = false;
try {
  var bootLaunchOptions = wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : {};
  var bootLaunchQuery = bootLaunchOptions && bootLaunchOptions.query ? bootLaunchOptions.query : {};
  bootShareReturnLaunch = String(bootLaunchQuery.from || '') === 'revive_share' && String(bootLaunchQuery.resume || '') === '1';
  var bootReviveCheckpoint = wx.getStorageSync(BOOT_REVIVE_CHECKPOINT_KEY);
  var bootReviveAction = bootReviveCheckpoint && String(bootReviveCheckpoint.action || '');
  bootReviveResumeHint = !!(bootReviveCheckpoint &&
    (bootReviveAction === 'share_pending' || bootReviveAction === 'ad_pending' ||
     bootReviveAction === 'claimed' || bootReviveAction === 'share_resumed'));
  // “查看分享页”会以分享卡片查询参数重新拉起小游戏；只要同步存档存在，启动层必须走恢复通道。
  if (bootShareReturnLaunch && bootReviveCheckpoint) bootReviveResumeHint = true;
} catch (ignoreBootReviveHint) {}
// 每次启动都显示暖身动画；资源加载完成时间单独记录，不把暖身播放时间计入资源加载测试。
var bootSkipLoadingPage = false;
var bootResourceLoadStartedMs = Date.now();
var bootAssetsReadyMs = 0;

var BOOT_WARMUP_CONFIG = {
  image: 'assets/sprites/axi_warmup_40f_160.png',
  frameWidth: 160,
  frameHeight:   160,
  frameCount: 40,
  columns: 8,
  rows: 5,
  fps: 16,
  duration: 2.6,
  lastFrameHold: 0.1,
  displaySize:  160
};

var bootWarmup = { image: null, ready: false, failed: false, src: BOOT_WARMUP_CONFIG.image };
var bootWarmupAttempt = 0;
var bootWarmupRetryTimer = 0;
var bootAnimationStartMs = 0;
var bootAssetsReady = false;
var bootLoadingProgress = 0;
var bootLoadingLoopStarted = false;
var bootLastDrawnFrame = -1;
var bootSkipRequested = bootReviveResumeHint;
var bootTouchHandler = null;
var BOOT_MIN_VISIBLE_SECONDS = bootReviveResumeHint ? 0.12 : BOOT_WARMUP_CONFIG.duration;
var bootCanvasWidth = 0;
var bootCanvasHeight = 0;
var bootCanvasDpr = 0;
function getMenuFadeAlpha() { return 1; }
function ensureBootCanvasSize(screenW, screenH, dpr) {
  var targetW = Math.max(1, Math.round(screenW * dpr));
  var targetH = Math.max(1, Math.round(screenH * dpr));
  if (bootCanvasWidth !== targetW || bootCanvasHeight !== targetH || bootCanvasDpr !== dpr) {
    canvas.width = targetW;
    canvas.height = targetH;
    bootCanvasWidth = targetW;
    bootCanvasHeight = targetH;
    bootCanvasDpr = dpr;
  }
  if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}


function loadBootWarmupImage() {
  if (bootSkipLoadingPage || booted) return;
  bootWarmupAttempt += 1;
  bootWarmup.ready = false;
  bootWarmup.failed = false;
  var image = wx.createImage();
  bootWarmup.image = image;
  image.onload = function () {
    if (bootWarmup.image !== image || booted) return;
    bootWarmup.ready = true;
    bootWarmup.failed = false;
    bootAnimationStartMs = Date.now();
    bootLastDrawnFrame = -1;
  };
  image.onerror = function () {
    if (bootWarmup.image !== image || booted) return;
    bootWarmup.ready = false;
    bootWarmup.failed = true;
    // 某些基础库对根目录相对路径的写法兼容性不同；仅切换同一个文件的路径形式。
    if (!bootWarmupRetryTimer && typeof setTimeout === 'function') {
      bootWarmupRetryTimer = setTimeout(function () {
        bootWarmupRetryTimer = 0;
        loadBootWarmupImage();
      }, Math.min(1000, 120 + bootWarmupAttempt * 100));
    }
  };
  // 奇数次使用标准相对路径，偶数次使用显式 ./；两者都指向包内唯一的同一张精灵图。
  image.src = bootWarmupAttempt % 2 === 1 ? BOOT_WARMUP_CONFIG.image : './' + BOOT_WARMUP_CONFIG.image;
}

function bootGame() {
  if (booted) return;
  try {
    if (!levelPack) ensureRootLevelPackLoaded();
    if (!core) {
      try { core = require('./runtime/core_runtime.js'); }
      catch (relativeRuntimeError) { core = require('runtime/core_runtime.js'); }
    }
  } catch (runtimeLoadError) {
    try { console.warn('[boot] core runtime load failed:' + ' ' + (runtimeLoadError && runtimeLoadError.message)); } catch (ignoreRuntimeLog) {}
    if (typeof setTimeout === 'function') setTimeout(bootGame, 180);
    return;
  }
  booted = true;
  if (bootTouchHandler) {
    try { wx.offTouchStart(bootTouchHandler); } catch(ignoreTouchOff) {}
    bootTouchHandler = null;
  }
  if (bootWarmupRetryTimer && typeof clearTimeout === 'function') {
    clearTimeout(bootWarmupRetryTimer);
    bootWarmupRetryTimer = 0;
  }
  core.startGame({
    canvas: canvas,
    ctx: ctx,
    sysInfo: sysInfo,
    spriteManifest: spriteManifest,
    auxManifest: auxManifest,
    audioManifest: audioManifest,
    bgmManifest: bgmManifest,
    unlockConfig: unlockConfig,
    cloudConfig: cloudConfig,
    monetizationConfig: monetizationConfig,
    characterUi: characterUi,
    openDataLeaderboard: openDataLeaderboard,
    levelPack: levelPack,
    loadingBaseProgress: 1,
    loadingAnimationStartMs: 0,
    loadingAnimationHasStarted: false,
    // 启动层已经负责完整播放热身动画；核心直接进入主页，避免二次加载页等待图片/音频而卡住。
    skipLoadingPage: true,
    loadingCompleteKey: LOADING_COMPLETE_KEY,
    preloadedWarmupAsset: bootWarmup.ready ? bootWarmup : null,
    lowDevice: LOW_DEVICE,
    performanceTier: PERFORMANCE_TIER,
    targetFps: TARGET_FPS,
    getMenuFadeAlpha: getMenuFadeAlpha,
    // 第四阶段：现场专属封面（全局门禁），core 主循环用它画覆盖层并拦截触摸
    kioskGate: __hzKioskGate
  });
}

function bootRoundRect(context, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, Math.min(w, h) * 0.5));
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function drawUnifiedAssetLoading(progress) {
  var nativeDpr = Number(sysInfo.pixelRatio) || 1;
  var bootDprCap = PERFORMANCE_TIER === 'low' ? 1.0 : (PERFORMANCE_TIER === 'balanced' ? 1.25 : 1.5);
  var dpr = Math.min(nativeDpr, bootDprCap);
  var screenW = Number(sysInfo.windowWidth || sysInfo.screenWidth) || 375;
  var screenH = Number(sysInfo.windowHeight || sysInfo.screenHeight) || 667;
  var viewW = 540;
  var viewH = 960;
  ensureBootCanvasSize(screenW, screenH, dpr);

  // 上下留黑框，游戏有效画面保持在中间视口。
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, screenW, screenH);
  var scale = Math.min(screenW / viewW, screenH / viewH);
  var offX = (screenW - viewW * scale) * 0.5;
  var offY = (screenH - viewH * scale) * 0.5;
  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  var g = ctx.createLinearGradient(0, 0, 0, viewH);
  g.addColorStop(0, '#83c9ff');
  g.addColorStop(0.58, '#bdeab0');
  g.addColorStop(1, '#f8f0c1');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.fillStyle = 'rgba(255,255,255,.72)';
  ctx.beginPath(); ctx.ellipse(94, 112, 56, 23, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(282, 82, 66, 25, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(472, 136, 58, 23, 0, 0, Math.PI * 2); ctx.fill();

  var elapsed = bootAnimationStartMs ? Math.max(0, (Date.now() - bootAnimationStartMs) / 1000) : 0;
  var frameIndex = Math.min(BOOT_WARMUP_CONFIG.frameCount - 1, Math.floor(elapsed * BOOT_WARMUP_CONFIG.fps));
  var displaySize = BOOT_WARMUP_CONFIG.displaySize;
  var drawX = Math.round((viewW - displaySize) * 0.5);
  var drawY = Math.round((viewH - displaySize) * 0.5);
  if (bootWarmup.ready && bootWarmup.image) {
    var sx = (frameIndex % BOOT_WARMUP_CONFIG.columns) * BOOT_WARMUP_CONFIG.frameWidth;
    var sy = Math.floor(frameIndex / BOOT_WARMUP_CONFIG.columns) * BOOT_WARMUP_CONFIG.frameHeight;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bootWarmup.image, sx, sy, BOOT_WARMUP_CONFIG.frameWidth, BOOT_WARMUP_CONFIG.frameHeight,
      drawX, drawY, displaySize, displaySize);
    ctx.restore();
    bootLastDrawnFrame = Math.max(bootLastDrawnFrame, frameIndex);
  }

  var titleY = Math.min(viewH - 220, drawY + displaySize + 64);
  ctx.fillStyle = '#153a2b';
  ctx.font = 'bold 46px "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bootReviveResumeHint ? '正在返回当前关卡' : (bootWarmup.ready ? '阿蜥暖身中' : '阿蜥准备中'), viewW * 0.5, titleY);

  var barX = 48;
  var barY = titleY + 54;
  var barW = viewW - barX * 2;
  var barH = 28;
  ctx.fillStyle = '#153a2b';
  bootRoundRect(ctx, barX, barY, barW, barH, 5); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.fillRect(barX + 4, barY + 4, barW - 8, barH - 8);

  var realProgress = Math.max(0, Math.min(1, Number(progress) || 0));
  var blockCount = 40;
  var completed = realProgress >= 1 ? blockCount : Math.floor(realProgress * blockCount);
  var gap = 1;
  var blockW = 9;
  var runW = blockCount * blockW + (blockCount - 1) * gap;
  var blockX = Math.round(barX + (barW - runW) * 0.5);
  for (var i = 0; i < blockCount; i++) {
    ctx.fillStyle = i < completed ? '#54e69a' : 'rgba(21,58,43,.12)';
    ctx.fillRect(blockX + i * (blockW + gap), barY + 7, blockW, barH - 14);
  }
  var percent = realProgress >= 1 ? 100 : Math.floor(realProgress * 100);
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 20px "Source Han Sans SC", "Noto Sans CJK SC", "Courier New", "Menlo", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#153a2b';
  ctx.fillText(bootReviveResumeHint ? 'RESTORING' : 'LOADING', barX, barY + 62);
  ctx.textAlign = 'right';
  ctx.fillText(('000' + percent).slice(-3) + '%', barX + barW, barY + 62);

  if (!bootSkipRequested && !bootReviveResumeHint) {
    var enterBtnW = 176, enterBtnH = 46, enterBtnR = 12;
    var enterBtnX = Math.round((viewW - enterBtnW) * 0.5);
    var enterBtnY = Math.round(viewH - enterBtnH - 28);
    ctx.save();
    ctx.globalAlpha = 0.90;
    ctx.fillStyle = '#153a2b';
    bootRoundRect(ctx, enterBtnX, enterBtnY, enterBtnW, enterBtnH, enterBtnR); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bootAssetsReady ? '点击任意位置跳过' : '点击可跳过动画', enterBtnX + enterBtnW * 0.5, enterBtnY + enterBtnH * 0.5);
    ctx.restore();
  }

  ctx.restore();
}

function bootLoadingLoop() {
  if (booted) return;
  var elapsed = bootAnimationStartMs ? Math.max(0, (Date.now() - bootAnimationStartMs) / 1000) : 0;
  var minimumVisibleComplete = elapsed >= BOOT_MIN_VISIBLE_SECONDS;
  var warmupUnavailable = bootWarmup.failed && (Date.now() - bootResourceLoadStartedMs) >= 1600;

  drawUnifiedAssetLoading(bootLoadingProgress);

  // 仅现场专属 scene 入口：游戏资源照常预加载，但用户点确认前不启动游戏引擎。
  // （boot 阶段 ctx 处于 setTransform(dpr) 的逻辑屏幕坐标，与封面坐标系一致，可直接绘制）
  if (__hzKioskGate.active()) {
    __hzKioskGate.render(ctx, canvas);
    requestAnimationFrame(bootLoadingLoop);
    return;
  }

  // 默认完整播放暖身动画；玩家点击后可跳过。资源仍未就绪时只记录跳过意图，待资源完成再进入。
  if (bootAssetsReady && (bootSkipRequested || minimumVisibleComplete || warmupUnavailable)) {
    bootGame();
    return;
  }
  requestAnimationFrame(bootLoadingLoop);
}

function ensureBootLoadingLoop() {
  if (bootLoadingLoopStarted) return;
  bootLoadingLoopStarted = true;
  bootTouchHandler = function(e) {
    // 现场启动封面的按键只有一项职责：送云端确认；不能透传跳过加载/游戏操作。
    if (__hzKioskGate.active()) { __hzKioskGate.tap(e, canvas); return; }
    if (booted || bootSkipRequested) return;
    if (!e || !e.touches || e.touches.length === 0) return;
    bootSkipRequested = true;
  };
  try { wx.onTouchStart(bootTouchHandler); } catch(ignoreTouchReg) {}
  // 同步绘制第一帧，避免等待首个 RAF 时画布保持系统默认黑色。
  drawUnifiedAssetLoading(0);
  // 根关卡 JSON 的读取与解析放到首帧提交后，在暖身动画期间完成，避免阻塞首屏。
  if (typeof setTimeout === 'function') {
    setTimeout(function() {
      if (levelPack || booted) return;
      try { ensureRootLevelPackLoaded(); } catch (levelError) {
        try { console.warn('[level-pack] deferred load failed:' + ' ' + (levelError && levelError.message)); } catch (ignoreLevelLog) {}
      }
    }, 32);
  } else {
    try { ensureRootLevelPackLoaded(); } catch (ignoreDeferredLevelLoad) {}
  }
  requestAnimationFrame(bootLoadingLoop);
}

function markAssetsReady() {
  if (bootAssetsReady) return;
  bootAssetsReady = true;
  bootAssetsReadyMs = Date.now();
  bootLoadingProgress = 1;
  // 首页可显示后分层加载高画质资源，避免三个大分包与首帧争抢下载、解压和注入。
  // res_core 优先保证角色；res_scene 紧随其后；大型后续 UI 最后加载。
  if (!bootDeferredSubpackagesStarted) {
    bootDeferredSubpackagesStarted = true;
    loadOneBootSubpackage('res_core');
    if (typeof setTimeout === 'function') {
      setTimeout(function () { loadOneBootSubpackage('res_scene'); }, 90);
      setTimeout(function () { loadOneBootSubpackage('res_ui_extra'); }, 420);
    } else {
      loadOneBootSubpackage('res_scene');
      loadOneBootSubpackage('res_ui_extra');
    }
  }
  try {
    wx.setStorageSync(LOADING_COMPLETE_KEY, {
      resourceLoadMs: Math.max(0, bootAssetsReadyMs - bootResourceLoadStartedMs),
      measuredAt: bootAssetsReadyMs
    });
  } catch (ignoreStartupMetric) {}
}

var BOOT_REQUIRED_SUBPACKAGES = ['runtime', 'res_ui'];
// 首屏只等待约 0.8MB 的运行时代码与首页 UI；高画质角色、关卡、后续 UI 在首页显示后分层加载。
// 2026-09-30：新增 res_skins（皮肤美术，蛛侠/白娘子/小青的 360 与辅助图集），
// 全部挪出主包；按需解码，加载顺序排在最后，不影响首屏。
var BOOT_DEFERRED_SUBPACKAGES = ['res_core', 'res_scene', 'res_ui_extra', 'res_skins'];
var BOOT_SUBPACKAGES = BOOT_REQUIRED_SUBPACKAGES.concat(BOOT_DEFERRED_SUBPACKAGES);
var bootSubpackageProgress = Object.create(null);
var bootSubpackageDone = Object.create(null);
var bootSubpackageLoading = Object.create(null);
var bootSubpackageRetry = Object.create(null);
var bootDeferredSubpackagesStarted = false;

function ensureGlobalPackageBridge() {
  try {
    if (typeof GameGlobal === 'undefined') return null;
    GameGlobal.__superTonguePackageReady = GameGlobal.__superTonguePackageReady || Object.create(null);
    GameGlobal.__superTonguePackageReadyListeners = GameGlobal.__superTonguePackageReadyListeners || Object.create(null);
    return GameGlobal;
  } catch (e) { return null; }
}
function notifyGlobalPackageReady(name) {
  var globalState = ensureGlobalPackageBridge();
  if (!globalState) return;
  globalState.__superTonguePackageReady[name] = true;
  var byName = globalState.__superTonguePackageReadyListeners;
  var listeners = byName && byName[name] ? byName[name].slice() : [];
  if (byName) byName[name] = [];
  for (var i = 0; i < listeners.length; i++) {
    try { listeners[i](); } catch (listenerError) {}
  }
  // Legacy scene bridge retained for compatibility with the existing runtime.
  if (name === 'res_scene') {
    globalState.__superTongueSceneReady = true;
    globalState.__superTongueSceneLoadError = '';
    var legacy = globalState.__superTongueSceneReadyListeners || [];
    for (var li = 0; li < legacy.length; li++) try { legacy[li](); } catch (legacyError) {}
    globalState.__superTongueSceneReadyListeners = [];
  }
}

function refreshSubpackageProgress() {
  var total = 0;
  for (var i = 0; i < BOOT_REQUIRED_SUBPACKAGES.length; i++) {
    var name = BOOT_REQUIRED_SUBPACKAGES[i];
    total += bootSubpackageDone[name] ? 1 : Math.max(0, Math.min(0.99, Number(bootSubpackageProgress[name]) || 0));
  }
  bootLoadingProgress = Math.max(bootLoadingProgress, total / BOOT_REQUIRED_SUBPACKAGES.length);
}

function checkAllSubpackagesReady() {
  for (var i = 0; i < BOOT_REQUIRED_SUBPACKAGES.length; i++) {
    if (!bootSubpackageDone[BOOT_REQUIRED_SUBPACKAGES[i]]) return false;
  }
  markAssetsReady();
  return true;
}

function loadOneBootSubpackage(name) {
  if (bootSubpackageDone[name] || bootSubpackageLoading[name]) return;
  // res_scene 是进入主页后仍需继续加载的延迟分包，不能因 booted=true 而中止。
  // 其他首屏分包在核心启动后无需重复请求。
  var isDeferred = BOOT_DEFERRED_SUBPACKAGES.indexOf(name) >= 0;
  if (booted && !isDeferred) return;
  if (typeof wx === 'undefined' || typeof wx.loadSubpackage !== 'function') {
    console.warn('[subpackage] wx.loadSubpackage unavailable:' + ' ' + (name));
    return;
  }
  bootSubpackageLoading[name] = true;
  try {
    var globalState = ensureGlobalPackageBridge();
    if (globalState) {
      globalState.__superTonguePackageLoadStarted = globalState.__superTonguePackageLoadStarted || Object.create(null);
      globalState.__superTonguePackageLoadError = globalState.__superTonguePackageLoadError || Object.create(null);
      globalState.__superTonguePackageLoadStarted[name] = true;
      globalState.__superTonguePackageLoadError[name] = '';
      if (name === 'res_scene') {
        globalState.__superTongueSceneLoadStarted = true;
        globalState.__superTongueSceneLoadError = '';
      }
    }
  } catch (packageStartError) {}
  var task;
  try {
    task = wx.loadSubpackage({
      name: name,
      success: function () {
        bootSubpackageLoading[name] = false;
        bootSubpackageDone[name] = true;
        bootSubpackageProgress[name] = 1;
        bootSubpackageRetry[name] = 0;
        notifyGlobalPackageReady(name);
        if (!isDeferred) {
          refreshSubpackageProgress();
          checkAllSubpackagesReady();
        }
      },
      fail: function (error) {
        bootSubpackageLoading[name] = false;
        bootSubpackageProgress[name] = 0;
        refreshSubpackageProgress();
        var count = (bootSubpackageRetry[name] || 0) + 1;
        bootSubpackageRetry[name] = count;
        try {
          var failGlobal = ensureGlobalPackageBridge();
          var failMessage = String(error && (error.errMsg || error.message) || error || 'load failed');
          if (failGlobal) {
            failGlobal.__superTonguePackageLoadError = failGlobal.__superTonguePackageLoadError || Object.create(null);
            failGlobal.__superTonguePackageLoadError[name] = failMessage;
            if (name === 'res_scene') failGlobal.__superTongueSceneLoadError = failMessage;
          }
        } catch (packageFailError) {}
        if (typeof setTimeout === 'function') {
          setTimeout(function () { loadOneBootSubpackage(name); }, Math.min(5000, 500 + count * 400));
        }
      }
    });
  } catch (error) {
    bootSubpackageLoading[name] = false;
    try {
      var catchGlobal = ensureGlobalPackageBridge();
      var catchMessage = String(error && error.message || error);
      if (catchGlobal) {
        catchGlobal.__superTonguePackageLoadError = catchGlobal.__superTonguePackageLoadError || Object.create(null);
        catchGlobal.__superTonguePackageLoadError[name] = catchMessage;
        if (name === 'res_scene') catchGlobal.__superTongueSceneLoadError = catchMessage;
      }
    } catch (packageCatchError) {}
    if (typeof setTimeout === 'function') setTimeout(function () { loadOneBootSubpackage(name); }, 1000);
    return;
  }
  if (task && typeof task.onProgressUpdate === 'function') {
    task.onProgressUpdate(function (res) {
      bootSubpackageProgress[name] = Math.max(0, Math.min(0.99, (Number(res && res.progress) || 0) / 100));
      if (!isDeferred) refreshSubpackageProgress();
    });
  }
}

// 核心运行时可在玩家点击开始、应用回到前台等时机主动确认任意延迟分包。
try {
  var packageBridgeGlobal = ensureGlobalPackageBridge();
  if (packageBridgeGlobal) {
    packageBridgeGlobal.__superTongueEnsurePackage = function (name) {
      if (BOOT_SUBPACKAGES.indexOf(name) >= 0) loadOneBootSubpackage(name);
    };
    packageBridgeGlobal.__superTongueEnsureScenePackage = function () {
      loadOneBootSubpackage('res_scene');
    };
  }
} catch (packageEnsureBridgeError) {}

function loadAssetsAndBoot() {
  // 暖身图与三个资源分包并行加载；暖身播放时长不计入上方记录的资源加载耗时。
  loadBootWarmupImage();
  ensureBootLoadingLoop();
  for (var i = 0; i < BOOT_REQUIRED_SUBPACKAGES.length; i++) {
    bootSubpackageProgress[BOOT_REQUIRED_SUBPACKAGES[i]] = 0;
    loadOneBootSubpackage(BOOT_REQUIRED_SUBPACKAGES[i]);
  }
  for (var di = 0; di < BOOT_DEFERRED_SUBPACKAGES.length; di++) bootSubpackageProgress[BOOT_DEFERRED_SUBPACKAGES[di]] = 0;
  if (bootReviveResumeHint) {
    // 从微信分享页返回时优先准备角色与关卡资源；运行时仍负责去重和失败重试。
    loadOneBootSubpackage('res_core');
    loadOneBootSubpackage('res_scene');
  }
  // 场景包不参与普通首屏门槛；复活恢复时会提前并行加载。
}

loadAssetsAndBoot();
}
}, typeof require === 'function' ? require : null);

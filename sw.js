// [D3-V81-COST-THROTTLE] 2026-12-08 云端调用爆量止血：现场网页三处轮询空刷修复。①门禁 startPolling 有人扫码前2分钟保持2.5s快响应，无人时段退避到10s；found:false 或 error:'NOT_FOUND' 连续2次自动换码（兼容线上旧云函数未部署 found:false 的情况），杜绝会话失效后永久空刷。②登录卡 pollStart 同样兼容 NOT_FOUND 换码并修掉30s定时器泄漏。③session_profile 每6s拉昵称改为连续失败后退避到30s。仅改 index.html 内联逻辑，不碰 sw 缓存策略(CACHE=stwx-hz-main 不变)、不动 dian3.js。本行注释确保 sw 字节变化触发新 SW 安装→install 主动 reload index.html → 现场大屏拿到修复版。
// [D3-V80-AXI-REPLAY] 用户 2026-12-05：九龙救白蛇教学补齐「打空重播」——开场阿蜥示范结束后开始正式游戏；若这一发完全没碰到塔（落水/落岸/飞出画框，说明没理解蓄力），自动再播一次阿蜥示范，示范中按任意按钮（空格）立即快进到选人轮盘选下一个人；只要没碰到塔就继续自动重播。碰到塔但一根柱子没倒 → 白娘子漫画框+语音「看来要从塔的上方，才能动摇呢」（沿用 v0.88 每关最多 3 次）。修正旧 bug：打空时不再错喊「从上方动摇」。重播跳过全员集合、不再重复弹计分规则、命中后 1.5s 自动回选人。同步 dian3.js：jv=80replay→jv=80axireplay；dian3.html：dian3.js?v=76→77。
// [D3-V75-JL-AXI-DEMO] 用户 2026-12-04：第四关「九龙救白蛇」教学重做——不再在第一回合里插播浮窗教程，改成开场动画（小青「求求了…请救救我的姐姐」+ 三龙登场）全部播完、九位全员站好之后，单独播一段【阿蜥示范动画】：① 阿蜥上弹弓真拉弹力绳蓄力两次来回 → ② 真实抛物线上下两次、落到塔中段高度 → ③ 真发射打到塔中间高度（弹道截在塔面，不穿塔）。全程任意时刻按一下按钮（空格）→ 收掉示范、直接进「人物准备上场」选第一个人。正常回合不再弹任何教学浮窗。同步 dian3.js：jv=57qingthenbai→jv=79demo（iframe 强刷），L4 按键转发把 tutorial 并入宿主消息通道；dian3.html：dian3.js?v=74→75。
// [D3-V74-FOCUS-SECOND-GUEST] 用户 2026-12-03 现场 bug：①「玩完前三关再进九龙 / 反过来」按按钮进不去；②「上一位客人玩完、第二位客人扫码成功，但按按钮不启动游戏」。根因（CDP 实测复现）：__d3ClosePick() 把 #d3Frame 设成 about:blank 后，浏览器把 activeElement 继续钉在这只 iframe 上，document.hasFocus() 仍是 true（旧 kioskRefocus 看门狗因此判定正常、什么都不做），真实按键全部路由进空白文档 —— 跨文档不冒泡，顶层 onKioskKeyDown 一次都收不到，kioskAction 根本没被调用。修法：① 关层/开层都强制 blur #d3Frame 并把焦点收回顶层（window.__kioskReclaimTopFocus）；② 给空白文档挂 keydown 转发器，即使焦点被困在里面也能走同一条链路；③ 看门狗按 activeElement 再判一次；④ dian3 侧 forwardKeyToGame 直接读 __kioskStartGate 放行开始门（不再只依赖合成事件路由），关卡还在加载时按键排队、就绪后补放行；⑤ 穿越影片 10.9s 期间按下的那一下记下来，影片结束、封面切台后自动补送（影片仍不可快进）。验收 _verify_v74.js 14/0（含现场失败场景「客人2 一下按键即开局」），回归 v70 11/0、v71 19/19。
// [D3-V73-CLEAN-STROKE] 用户 2026-12-02：白描边有颗粒噪点。根因＝text-shadow 用 8 向硬方块拼边，斜边/转角处白块堆积成锯齿。改为 -webkit-text-stroke:4px 矢量描边（沿字形轮廓、零颗粒，4px 中约 2px 可见外框），并按用户要求去掉全部立体效果：不加投影、不加深墨绿外框，只要干净的纯白框。字重/字号/文案/位置不变。
// [D3-V72B-QR-COPY] 用户 2026-12-02：两行文案更正为「微信爆款小游戏上线 / 扫码限时免费体验」（data-text 描边与 fill 显示文字同步改），排版/字体/描边沿用 v72 不变。
// [D3-V72-QR-TEXT-BELOW] 用户 2026-12-02：待机二维码文案重排——两行卖点字从码上方移到码下方、上方留空；按键才在码上方弹出「微信扫一扫启动游戏」。字体在 A/B/C/D 四套中选系统黑体中等（system-ui/PingFang SC/Microsoft YaHei，500 字重），字号 36→28px，白框在 6 套配色中选 F6（3px 纯白内框 + 3px 深墨绿外框，用户嫌原白框不明显）。原码下方两行黄色小字 #gateHint 暂时移除。背景轮播/Logo 墙不动。
// [D3-V71-GATE-RING] 用户 2026-12-02：前三关进门后角色悬停在关卡左上角等按键，光有底部一行字看不出「这个小人为什么不动 / 该按哪儿」。修法：角色外圈加【一个】黄色虚线圆环，持续循环放大缩小（0.93↔1.09，1.5s）+ 顺时针匀速旋转（9s/圈）。用户同日二次确认：只要一个圈、要加粗、要黄色、顺时针 —— 因此去掉了最初垫在下面的深色描边圈，单笔 7 单位（≈6.4px）圆头虚线、一圈 10 段；浅色山水底上的对比靠同一条线的两层投影（紧深色压边 + 宽暖黄发光）解决，不是第二根线。位置不写死：每帧从 __kioskRunState().playerPos + __kioskGameState().fitScale/offX/offY 反解到屏幕坐标，与 core 的 setTransform 同源；并等 dian3「正在进入」面板撤掉（父页 #loading 不再 .on）才淡入，避免在启动插画上凭空飘圈。纯 DOM/SVG 叠加、pointer-events:none，不碰门禁与物理。三人几何校验 _check_v71_ring_fit.js 6/6；浏览器验收 _verify_v71_ring.js 19/19。
// [D3-V70-RESULT-RESCAN] 用户 2026-12-01：结算页（500强榜）看完回待机后，按空白键还能继续玩。根因：3.0 的关卡全跑在 #d3Layer 的 iframe 里，顶层 index.html 的 canvas 从没进过 playing 场景，所以「场景回 menu → __armGate()」那条 1.2s 轮询一次都没命中；dian3.js backToIdle() 只发 {cmd:close} → __d3ClosePick() 仅关弹层，qrDismissed 与 __kioskSessionAuthorized 仍停在「本局已收码」，kioskAction() ③ 于是跳过出码、跳过门禁直接 __kioskRunStart() 开局。修法：新增 __kioskGateResetHard()（无视 skipgate/active_run 硬复位授权+会话+码状态并重摆新码），__d3ClosePick() 在 was=true 时先调它。验收 _verify_v70_space.js 11/0。
// [D3-V68-RANK-GOLD-F] 用户 2026-12-01：收尾一致性——无挑战数据时结算底部那句「第 N 名 / 暂时没上榜」原来还是旧版黄色+8 向硬描边，统一换成方案 F（Noto Sans SC 900 + 金色柔光，未上榜改浅紫白），全页字体配色不再混搭。
// [D3-V67-HUD-TOPRIGHT] 用户 2026-12-01：前三关计分区（★ 本局得分 + 番薯数量）从屏幕正中搬到右上角，整簇单行右对齐、连击倍率放数字下方，版面中央不再有任何 HUD 遮挡人物动作。
// [D3-V66-TOPBAR-GOLD-F] 用户 2026-12-01：①前三关游戏顶栏那条深色底（画布 98px 深绿黑渐变 + 外壳 44px 黑渐变）整条去掉，分数/头像/昵称/本局得分胶囊直接叠在游戏画面上，数字加深色描边保读；②待机页「微信爆款小游戏 / 限时扫码免费体验」渐变由红→橘改为绿→黄，外描边由深红改深琥珀；③结算挑战文案改用方案 F「极简金白」：Noto Sans SC 900 + 只用金/浅紫白两色、去硬描边。
// [D3-V65-CHALLENGE-LAYOUT] 用户 2026-12-01：结算挑战文案按指定层级重排并居中——①「恭喜过关」红色大字 ②「但挑战自己最高分失败」绿色小字 ③「本次总分 N 分」黄色大字（数字再放大） ④「最高分 N 分」黄色小字（数字略大）⑤「你依旧保持」绿色小字 ⑥「第 N 名」黄色超大；成功分支＝红「恭喜挑战自己成功」+ 黄大字总分 + 绿「你获得了」+ 黄超大「第 N 名」。
// [D3-V64-QING-THEN-BAI] 用户 2026-12-01：第四关通关顺序定死为「小青漫画框+配音 → 白素贞(白娘子)漫画框+配音」，两句都真正播完才结束本关并开始计分；快进(空格/点画面)在台词播完前一律无效。
// [D3-V63-YELLOW-CHALLENGE-BAI-VOICE] 用户 2026-12-01：①结算挑战文案 head/cur/rk 由金字渐变改为纯黄（亮黄 + 深褐描边），现场不再土黄发灰；②第四关通关白娘子「白素贞感谢恩公的大恩大德。」改到队首先播，且台词没播完前快进一律不生效（不再 stopVoice 掐配音），播完才 settleWin 进计分板算分。
// [D3-V62-CHALLENGE-REAL-FIELD] 用户 2026-12-01：结算仍看不到挑战文案。根因＝v61 读 me.best，而云函数 leaderboard_top 的 me 只有 rank/total/pkey，从无 best → 整块被隐藏。改按 me.total（每人最高分口径）判定成败。
// [D3-V61-CHALLENGE-COPY] 用户 2026-12-01：结算缺「与过去的自己比」的说明。破纪录=恭喜挑战自己成功/总分X分/你获得了第N名；没破=恭喜过关但挑战自己最高分失败/本次总分X分/最高分X分/你依旧保持第N名。
// [D3-V60-FORCED-LEVEL] 用户 2026-12-01：三关仍全丙。真凶＝loadLevel() 优先读编辑器覆盖层（LEVEL_OVERRIDES_KEY），kioskApplyMap 只写 STAGES → 现场机器三关永远渲染覆盖层那张。改为本轮强制关卡压过覆盖层。
// [D3-V59-MAP-HARD-DISTINCT] 用户 2026-12-01：三关仍全丙。根因＝现场三张图/甲槽被改成同一张时，去重只能补出 2 种布局（丙/乙/乙）。改为内置甲硬编码 + 整盘强校验 + 跨局记忆内存优先。
// [D3-V56-MAP-NO-REPEAT] 用户 2026-12-01：前三关地图同一局三张不重复（签名记账硬兜底），跨局不重演上一局顺序、不以刚玩过的图开场。
// [D3-V55-GRAY-TALK-GATE] 用户 2026-12-01：①九龙胜利演出期返回选择也补记灰卡；②空格逐条快进小青+三龙登场台词，不整段跳过。
// [D3-V54-PAD-HALF] 用户 2026-12-01：弹弓垫子统一缩小 1/2（含尺寸下限），空兜/坐人/蓄力恒定。
// [D3-V53-FIXED-PAD-ENTER-SFX] 用户 2026-12-01：①弹弓垫子恒定大小，人物上去不再突然变大；②进入音效改在选关页选中九龙右卡时播。
// [D3-V51-PICK-SFX] 用户 2026-12-01：选关页阿蜥摆动加钟摆滴答；选卡播选择音效+JUMP，进九龙播进入音效，进前三关播选择音效。
// [D3-V50-SLING-PAD-UNDER-HEROES] 用户 2026-12-01：弹弓垫子上人时不再淡出消失；垫子画在所有人物下方，坐兜角色仍在最上层。
// [D3-V49-MOUNT-TALK-BGV-SILENCE] 用户 2026-12-01：出场仍抽 3 位，其余 6 位上场补本人开场白+配音；开选关层第一时间掐掉待机视频原声。
// [D3-V48-PICK3-ENTER] 用户 2026-12-01 二次要求：登场发言收回「每局随机抽 3 位」；抽中者仍台词+配音配对、快进不掐配音。
// [D3-V47-JIEQI-HARDSTOP] 线上实测补刀：进对局后 24 节气页的 24jieqi.mp3 还在响。
//   两个原因：① #jieqiFrame 靠 CSS 隐藏，display:none 不停音频；② 唯一停法是 postMessage('jieqi_stop')，
//   但 jieqiActive 已为 false 时被提前 return，子页那条 500ms「停了就重播」的自愈定时器又把音乐拉回来。
//   现在新增 __jieqiHardStop()：同源直接 pause+mute 子文档全部 audio/video，并补发 jieqi_stop 清定时器；
//   __gmHideVideo 里按 0 / 400 / 900 / 1600ms 阶梯压四次，跨过子页自愈窗口。
// [D3-V46-NOIDLEAUDIO-MAPS-DIALOGUE] 用户 2026-12-01 三条：
//   ① 进前三关「没有画面了却还有待机音效」：真凶是前三关宿主页自己的待机轮播转到 24 节气页，
//      jieqi.html 在放 24jieqi.mp3，随后 skipgate 自动开局、dian3 的 loading 遮罩把画面全盖住 →
//      只剩声音。宿主页（dian3=1 / skipgate=1）现在不排节气页、不解除待机视频静音。
//   ② 前三关三次都是地图丙：甲槽取默认值时用的是「已被上一关覆盖的 STAGES[杭州]」→ 甲槽漂移，
//      一局内出现重复；另外存储里若三张存成同一样子就永远同一张。现在甲槽钉死快照 + 读取去重。
//   ③ 九龙人物出现必配台词+配音（全员，不再只抽 3 位），空格快进只收气泡、配音必须播完。jv=47dialogue
// [D3-V45-RANK-LARGER] 名次文案砍成「第 N 名」后字号上调一档：主规则 22/4.6vh/56 → 26/5.8vh/68，
//   窄屏 14/3.6vw/22 → 16/4.4vw/26，矮屏 13/2.8vh/22 → 15/3.6vh/26；
//   同时把父页待机结算记分板 #winRank 的「云端总榜 · 第 N 名 / 500」统一成「第 N 名」。
// [D3-V44-RANK-ONLY] 结算榜底部名次只写「第 N 名」：去掉「云端总榜」前缀与「/ 500」分母；
//   加载占位改「名次计算中…」、未上榜改「暂时没上榜 / 扫码确认后计入榜单」。
// [D3-V43-PICKIDLE90-L4WATCH] ①回选关页的兜底结算 30s→90s（30 秒太短，玩家刚打完一关还没选另一边
//   就被结算回待机，现场再看只剩全新选关页，很容易被当成「灰卡没生效」）；
//   ②九龙 win/lose 消息丢了也有收尾看门狗（盯 phase=won/lost 连续 2.4s）；
//   ③美宝大招漫画框「蝴蝶结扶好别乱了」+ 复用 v5_hit 配音，jiulong jv=38enter→43skill。
// [D3-V42-CELEBRATE-BEFORE-IDLE] 结算：总分→名次公布→彩带庆祝 6s→彩带淡出 0.7s→才起 3s 自动回待机倒计时。
//   修 v39「出分就回待机」——彩带被 3 秒倒计时掐断的问题。
// [D3-V41-FOCUS-RECLAIM] 过关回选关页/结算页/待机前把焦点从游戏 iframe 收回（gameFrame.blur + focus body）：
//   焦点留在 about:blank 的 iframe 上时键盘事件跨文档不冒泡，选关页「按按钮完全没反应」只能等 30s 兜底。
// [D3-V40-STARTGATE-AIRWAIT] 进左卡不再直接开局：关卡加载后物理冻结，阿蜥悬在空中等「按下按钮开始」，
//   玩家按第一下空白键才放行 → 阿蜥自由下落开始本关；每关各等一次，40s 无人按自动放行兜底
// [D3-V39-RESULT-AUTOBACK3-LEFT-NOIDLE] 结算页删「再玩一次/返回待机画面」两按钮、榜落地后 3 秒自动回待机；
//   进左卡（前三关）不再露出 1 秒启动插画：撤加载遮罩的条件从「active 连续2拍」改为「active 后再稳定 1500ms」
//   （实测 active 只代表逻辑开局，引擎把青蛙市集启动插画换成游戏首帧还要 1.2~1.5s）
// [D3-V38-ENTER-VOICE-BG-SMOOTH] 恢复登场漫画框+配音同帧；背景位图放大时开平滑消除大屏块状撕裂
// [D3-V36-LABEL-PICK] 对外文案统一「杭州限定版关卡」；只剩一关时空格/轻触强制直进那关（与阿蜥摆向无关）+ 可选卡常亮红框
// [D3-V35-ROLL-PIC-WARP-SHIELD] 翻滚遮罩改半透明保留关卡卡片图片 + 穿越期键盘盾（焦点钉外壳+iframe捕获盾）保影片看完停在首页
// [D3-V34-PICK-FIX] 过关后按空格直进剩余关卡（修卡住/无法选下一关）+ 选卡瞬间铺翻滚遮罩无缝衔接
// [D3-V33-LB-2TO-LAYOUT] 500强榜恢复9:16竖版居中+左右LOGO墙；v32 左卡视频
// [D3-V32-LEFT-CARD-VIDEO] 左卡首页2s→白娘子片段循环；v31 防闪待机
// 超级舌阿蜥 · 杭州线下版 —— 本地缓存 Service Worker（2026-10-11）
// [D3-V31-NO-IDLE-FLASH 2026-11-30 用户] 修「选完关卡还会切回待机画面再进去关卡」：
//   根因：前三关 iframe 是完整 index.html，它会先渲染自己的待机画面（待机视频/海报/卖点字），
//   再等 skipgate 轮询把游戏开起来（实测选卡后 0.9~2.0s 才 __kioskRunState().active）。
//   而 dian3.js 原来固定 500ms 就撤「关卡加载中」遮罩 → 遮罩一撤就露出那张待机画面。
//   ① 撤罩时机改成「这一关真的开局」：120ms 轮询 iframe 内 __kioskRunState().active，
//      或收到 index.html skipgate 分支 postMessage 的 {source:'dian3-game-ready'}，最长 8s 兜底；
//   ② 遮罩重做：底 rgba(3,6,12,.975) 几乎不透（原来 .9 会透出待机），中间放所选关卡封面图
//      + 「正在进入 · 关卡名」+ 进度条，等引擎的 1~2 秒也是品牌画面；
//   ③ 遮罩封面素材复用现成的 dian3_assets/left/logo.jpg 与 right/f01.png，不新增资源。
//   改 dian3.html + dian3.js(?v=30→31)；本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main。
// [D3-V30-CARD-VIDEO 2026-11-30 用户] 选关页右卡（九龙救白蛇）预览改成「首页停 2 秒 → 播实机视频 →
//   再首页 2 秒」无限循环。素材原片 2560x1440/30fps/11.7MB → 转 1280x720 CRF24 无音轨 1.2MB，
//   落 media/right_card.mp4；dian3.html 里给 #frameR 加了 <video id="cardVid" muted playsinline>。
//   ① 视频必须 muted：kiosk 无手势，带声 play() 会被 Chrome 拒绝（NotAllowedError），卡面永远停在首页。
//   ② 只认 .on 显隐：首页态露出下方 .home 静态图（视频首帧同一画面），循环不闪黑。
//   ③ 右卡 10 张静态游戏帧（dian3_assets/right/f02~f10.png）退役，不再注入；左卡 12 帧 8fps 照旧。
//   ④ 选关层关闭/已过关/页面隐藏 一律 pause（父页 #d3Layer display:none，iframe 收不到通知，
//      用 1s 轮询 #cardR 尺寸判断）。
//   改 dian3.html + dian3.js(?v=29→30)；本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main。
// [D3-V29-MOM-SKILL-VOICE 2026-11-30 用户] 第四关妈妈龙的大招配音：去掉「站稳喽——！」，
//   只留「这一下如何？」。做法：SKILL_SHOUT[7] 文案改成「这一下如何？」，新增
//   SKILL_SHOUT_STAGE={7:'hit'}，shoutOf() 按 stage 取文件 → 妈妈龙大招直接复用已内嵌的
//   assets/voice/v7_hit.mp3（实测 1.85s、静音头 0.202s，「这一下如何？」），不新造音频、
//   不动 ASSET_DATA。其它 8 位角色的喊叫仍走各自 v{i}_skill.mp3。大招气泡（技能名）不变。
//   改 jiulong.html（48MB 本体，单文件字符串补丁）+ dian3.js(?v=28→29，九龙 URL 的 jv=28nodlg→29momhit 强制回源)；
//   本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main，缓存不清、视频/音频不重下。
// [D3-V28-L4-NO-DIALOGUE 2026-11-30 用户] 第四关九龙救白蛇：游戏过程中「人物使用大招之前」一律不出对话框，
//   只保留放大招那一刻的漫画框 + 配音。
//   ① 停用三类台词（气泡 + 配音一起）：选人登场 enter（含走向弹弓时的补声）、发射 launch、撞塔命中 hit。
//      原 v0.15/v0.27 逻辑全部注释留档，需要恢复时逐行放开即可。
//   ② playCastLine() 里加闸门 if(phase!=='cinema'&&stage!=='rescue'&&stage!=='win')return false;
//      —— 任何遗漏调用点都不会再带出气泡或声音；开场动画台词与获救/通关演出不受影响。
//   ③ 大招那一刻（fireSkill 里 showRoleBubble(c.name,SKILLS[i]) + playSkillShout(i)）保持不变：气泡与真人有声配音同帧。
//   ④ 白娘子塔内喊话特写（一根柱子都没打倒时的引导）保留：那是塔内求救提示，不是场上人物闲聊。
//   改 jiulong.html（48MB 本体，单文件重打包）+ dian3.js(?v=27→28，九龙 URL 的 jv=18perf→28nodlg 强制回源)；
//   本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main，缓存不清、视频/音频不重下。
// [D3-V27-PICK-PROGRESS 2026-11-30 用户] 一关一回合 + 选关页过关进度：
//   ① 拆开连打：一次扫码只打一关（左卡=前三关，右卡=九龙救白蛇，右卡仍完整播有声穿越），
//      本关打完回【选择画面】，另一关可选；两关都打完才弹两关总分 → 飞入 500 强榜（写榜仍一次）。
//   ② 已过关的卡：卡面从 8fps 动态游戏帧退回【静态首页图】，灰化（只灰画面/说明条，绿勾保持彩色），
//      叠绿色勾 + 「已过关」（未通关显示暗金勾 + 「未通关」）；不再显示 active 红框、不再轮播帧。
//   ③ 灰卡不可选：choose() 直接拦下 + 卡片抖动 + 提示变红；阿蜥照旧左右摇摆（灰卡侧不高亮）。
//   ④ 只打完一关就停在选关页时起 30 秒兜底倒计时，超时按已得分结算上榜并回待机，成绩不丢。
//   改 dian3.html / dian3.js(?v=26→27)；本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main。
// [D3-V26-LB-STYLE-CONFETTI 2026-11-30 用户] 结算 500 强榜与杭州店2.0 完全对齐 + 上榜庆祝：
//   ① 榜从「居中小卡（1180×860、圆角24、金色描边）」改成店2.0 的满屏铺满面板：无圆角/无边框/无阴影，
//      深紫渐变 linear-gradient(rgba(56,20,82,.985)→rgba(22,10,36,.985))，标题拆成两行「超级舌500强 / 杭州现场排行榜」
//      且字号 = 行字号 × 2.3 的金色渐变大字；「云端总榜 · 第 N 名 / 500」移到榜单底部做金色大字（店2.0 的 #lbFoot 位置）。
//   ② 行排版改店2.0 口径：三栏 grid 4.9em | 1fr | 3.2em、行高 = 视口高/行数、字号 = 行高/1.52（原 0.38×行高，字明显偏小）、
//      头像 = 字号×1.1 且带 1px 金色圆环、命中行闪光改店2.0 的 scale 弹一下 + 2px 金框 + 外发光。
//   ③ 上榜庆祝：新增 #lbConfetti（DOM 粒子 + confFall 关键帧，z-index 5 压在榜文字之上）——定格瞬间撒 80 片，
//      其后每 900ms 补 8 片持续飘落；同时播 res_core/audio/胜利音效.mp3（0.8 音量，被自动播放策略拦截时静音起播再解静音）。
//      回待机/再玩一次/重新结算三处都会清空粒子并停音，不溢出到下一段。
//   只改 dian3.html / dian3.js(?v=25→26)；本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main。
// [D3-V25-WARP-SOUND-HOME 2026-11-30 用户] 右卡（九龙救白蛇）进场顺序修正：
//   ① 穿越影片 media/l4_transition.mp4 自带 AAC 音轨，之前写死静音（<video muted> + 失败重试直接 muted=true）→ 现场无声。
//      现在 dian3.html 去掉 muted 属性，playWarp 先带声音播放；只有自动播放策略拒绝(NotAllowedError)才临时静音，
//      并挂一次性手势监听在片内补开声音，其余错误只重试、不钉死静音。
//   ② armL4SpaceStart 原先会往九龙 canvas 合成一次 pointerdown/click（店2.0 用来激活 browsing context），
//      而九龙 phase==='intro'（首页封面）的 canvas pointerdown 就是 startGame() → 封面被点掉、影片一完就自动开局。
//      现在只钉焦点、不合成点击：影片完整播完 → 停在第四关首页 → 玩家按空格/按钮才正式进入游戏。
//   只改 dian3.html / dian3.js(?v=23→25)；本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main。
// [D3-V24-CARD-JUMP 2026-11-30 用户] 选定关卡时阿蜥的落点改成「所选卡片的正中央」：
//   原来 enter() 终点写死画面正中（G.vw*0.5, G.vh*0.5），选左卡也往两张卡中间跳 → 观感不对。
//   现在 dian3_hero.js 新增 cardCenter(side)：读 #cardL / #cardR 的 getBoundingClientRect 现算中心，
//   选左卡跳左卡中心、选右卡跳右卡中心；飞行中整体尺寸由 1 线性缩到 **1/2**（球径 0.62→0.31×原尺寸）
//   并淡出，冲击波也画在卡片中心。卡片量不到时兜底回画面正中，流程不会卡。
//   只改 dian3_hero.js(?v=2→3)；本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main。
// [D3-V23-AUTO-BACK 2026-11-29 用户] 「500 强排行榜完成后就完成游戏，自动回到待机画面，等待下一位玩家扫码启动」：
//   结算动画（分数气泡飞入 + 榜淡入 + 滚到本人 + 高亮）落地的瞬间起 15s 倒计时，屏幕下部出现
//   「15 秒后自动返回待机画面 · 等待下一位玩家扫码」，到 0 自动 backToIdle()：
//   overlay 模式 → postMessage close → 父页 index.html 关掉 #d3Layer、恢复待机视频、重新出码；
//   独立打开 → location.href='index.html'。期间点「再玩一次 / 返回待机画面」会立刻取消倒计时。
//   面板数据没回来时 4.6s 兜底也会正常走到放行 → land() → 倒计时，不会卡在结算页。
//   只改 dian3.html / dian3.js(?v=23)；本行注释触发一次 SW 更新，CACHE 仍固定 stwx-hz-main。
// [D3-V22-RESULT-FLY 2026-11-29 用户] ①过关计分板「图标/项目名/分数」三列落回居中面板内
//   （render_runtime.js 的 iconX/labelX 还是竖屏屏幕绝对坐标 74/103，面板居中后图标与项目名被画到
//   屏幕最左边、只剩分数贴在面板右缘 → 改回面板相对坐标 PANEL_X+36 / PANEL_X+65，等价于原竖屏比例）。
//   ②结算页拆两段：两关合计总分先进独立弹窗（数字 0→总分滚动），再让分数气泡飞入 500 强榜，
//   榜淡入后名单自动滚到本人名次并金色闪光。③500 强榜样式照搬杭州店2.0（深紫渐变卡 + 金色渐变标题
//   + 一屏多行三栏 grid：像素奖杯/小红花图标 | 微信头像+昵称 | 分数 + 隔行底纹 + top3 金 + 本人行高亮）。
//   只改 dian3.html / dian3.js(?v=22) / runtime/render_runtime.js→index.html（?v 走内容哈希），
//   游戏本体、九龙、云端零改动。本行注释触发一次 SW 更新让现场大屏重载；CACHE 仍固定 stwx-hz-main。
// [D3-V21-STAGE-LABEL 2026-11-29 用户] 左上角关卡名定稿：①九龙救白蛇阶段把外壳那行小字整条去掉
//   （它压住九龙自带的「龍」图标 + 「九龙救白蛇」品牌条 → 视觉重叠），44px 渐变底一起去掉，
//   只留右侧「返回选择」；②前三关阶段不再写「第 1 / 2 关 · 前三关」，改成本轮实际角色关卡名
//   「第一关 原版阿蜥 / 第二关 白娘子阿蜥 / 第三关 小青阿蜥」，由 core 的 __kioskRunState().round
//   实时驱动（阿蜥→白娘子→小青 打完一关自动换名）。只改 dian3.html / dian3.js（?v=21 强制回源），
//   游戏本体与云端零改动。本行注释触发一次 SW 更新让现场大屏重载；CACHE 仍固定 stwx-hz-main。
// [LB-V20-FILL 2026-11-29 用户] 500 强榜「480 名之后全是虚位以待」改回正常 500 名：
//   空位一律补「XI 谐音昵称（希熙曦汐溪西喜昔悉烯熹夕兮稀浠茜樨晞惜 / 小希 阿熙 晨曦 西柚在逃 / XI18）
//   + 从榜尾真实分往下随机递减」的展示行；补位分严格低于榜尾真实分、只追加在真实行之后，
//   合并后按显示分稳定排序 → 真实玩家的名次/分数零改动（前 480 行逐行比对一致）。
//   注：线上实测「480 位」里只有 104 条有微信头像，其余 376 条无头像（其中 315 条 sessionId 前缀 hzm
//   是历次自动化验收刷出来的虚拟号）—— 那批虚拟号本轮未动（未删云端任何数据），待用户确认后再处理。
// 本行注释触发一次 SW 更新让现场大屏重载；CACHE 仍固定 stwx-hz-main，静态资源版本走 ?v= 内容哈希。
// [D3-V19-FLOW 2026-11-29 用户] 双关卡串联两个真 bug（都是「从左卡走」才暴露的）：
//   ① 「先过前三关再进第四关，九龙首页按空白键无效」：
//      前三关 iframe 里是完整 index.html，同样绑了 kiosk 捕获阶段 keydown（preventDefault + 吞键）。
//      焦点滞留其中时实体空格被它吃掉，顶层收不到→不转发，dian3 也收不到→九龙等不到 space。
//      修法：一旦轮到九龙，在起穿越动画前就把前三关实例 src 置 about:blank（dataset.url 一起清空，
//      否则下一轮「URL 没变→跳过加载」会白屏），焦点自然回到外壳；再补 window/body.focus 兜底，
//      并加一条前三关→外壳的空格键盘桥（外壳仅在 l4 阶段接受，避免长按挂舌双触发）。
//   ② 「从右卡玩完九龙又自己重开一局、总分只有前三关」：
//      九龙 notify() 用 window.parent.postMessage（jiulong.html:1870），而 dian3-report.js 注入在
//      九龙 iframe 内部监听自己 window 的 message —— iframe 永远收不到自己发给父页的消息，
//      所以 report('l4') 从未执行。改为外壳 dian3.js 直接接 jiulong-baishe 消息推进关卡，
//      700ms 缓冲（这段时间的按键由 l4Settled 吞掉，防止触发九龙 won→startGame 重开）。
//   版本：dian3.js?v=17、dian3-report.js?v=v19a。本行注释触发一次 SW 更新让现场大屏重载；
//   CACHE 仍固定 stwx-hz-main，缓存不清、视频不重下、玩法与云端零改动。
// [D3-V18CD 2026-11-29 用户] 记分板最终口径（覆盖上面 V18-PERF 里「去居中」那句）：
//   ①「宽度跟之前竖版的一样」→ PANEL_W 锁死 464（竖屏 540 减左右各 38），不再 VIEW_W-76 跟着 1707 拉满；
//   ②「高度也居中」→ 恢复原版 tallyDy=(VIEW_H-PANEL_H)/2-PANEL_Y，面板在 960 高画面里垂直居中；
//   ③ 内部坐标全部改为按面板左右边界推算（字体 21/24/25/33px、行高 50、图标 39px 一律不动），
//      水平居中、垂直居中，四档视口几何一致（w=464 / y=116 / h=728 for kiosk）。
//   另外修掉「再玩一次/下一关」的双重偏移：面板已 translate 时绘制用 BTN_Y，hotspot 单独 +tallyDy。
//   本行注释触发一次 SW 更新让现场大屏重载；CACHE 仍固定 stwx-hz-main，缓存不清、视频不重下、玩法与云端零改动。
// [D3-V18-PERF 2026-11-29 用户] 一、记分板：用户明确「跟之前一样的竖版尺寸规格就好，不用改，
//   也不要置中居中」→ v18 临时的横屏双列版已整体回滚，字体/行高/行距/坐标与原版逐字一致，
//   唯一差异是去掉原来那句「整格上下居中」的 tallyDy：面板从 PANEL_Y=54 开始自然往下排。
//   二、前三关横屏 60fps：a) 后台九龙 preload 实例在台前不是它时 dom-sleep（主循环 early-return，
//   实测主线程 TaskDuration 1209→767ms/4s，-58%），b) 关卡背景改成「按设备像素预缩放一次 + 每帧
//   1:1 整块拷贝」，不再每帧整屏双线性重采样，c) 新增只在真掉帧才动的画布分辨率阶梯（连续 3.2s
//   <50fps 才降一档 ×0.88，最低 0.75；?q=off 可锁死，帧率达标时永不触发）。
//   改 dian3.js?v=16 / jiulong.html / runtime。本行注释触发一次 SW 更新让现场大屏重载；
//   CACHE 仍固定 stwx-hz-main，缓存不清、视频不重下、玩法与云端零改动。
// [D3-V17-HERO 2026-11-29 用户] 选关页阿蜥整体重做：不再用 CSS 拼的圆+绳子+精灵站立帧，
//   改为「游戏本体原始阿蜥」——res_core/sprites/axi_tongue_24_288_grid.png（24 帧 360° 姿态表，
//   frame 0 = 头朝上的挂姿，与 game.js sprite_manifest 同一份数据与 mouthAnchors），
//   舌头 + 阿蜥 作为一个刚性装配体绕「游戏 forest 树桩锚点」圆心真钟摆旋转（周期按单摆 T=2π√(L/g)），
//   舌头用 render_runtime.drawTongueStraightTapered 同款锥形算法从嘴里画到锚点。
//   选定后阿蜥用游戏 36 帧团身表翻滚跳入关卡中央并淡出，总时长 1000ms，动画结束才切关卡。
//   新增 dian3_hero.js?v=2 / dian3.js?v=15；本行注释触发一次 SW 更新让现场大屏重载拿到新页面，
//   CACHE 仍固定 stwx-hz-main，缓存不清、视频不重下、游戏与云端零改动。
// [HZ-LANDSCAPE-CACHE-FIX 2026-11-29] 现场进左卡仍竖屏黑边根因修复：PRECACHE 数组从未被 install 使用，缓存里的 index.html 一直是竖屏时代旧副本，导航 network-first 超时即回退它。现在 install 用 cache:'reload' 主动刷新导航键 index.html/dian3.html 为横屏最新版。本行注释+install改动确保字节变化触发新 SW 安装；CACHE 仍固定 stwx-hz-main，视频/音频/图片不重下。
// [XQ-VICTORY-FIX 202611270343] 小青过关序列帧换回手部完整的原图（旧调色板版右侧手指被抠掉）。本行注释是 sw.js 唯一变更，安装时 cache:'reload' 会把新图装进缓存。CACHE 仍固定 stwx-hz-main，不清缓存、视频不重下。
// 作用：首次打开后把全部游戏资源（JS/图片/音频/关卡）缓存在本机，
//       之后每次进入都直接读本地 —— 不走网络、断网也能完整运行，画面不再因加载卡顿。
// ⚠️ 发版规则 [A1 2026-11-12 起]：CACHE 名永久固定为 stwx-hz-main，**禁止再 bump**。
//    换资源 = 改文件 + 跑 _build_release.js（按文件内容写 ?v=<hash>）；URL 变 → 精确缓存
//    自然不命中旧条目 → 回源拿新版，同时老缓存继续服务未变资源。换 CACHE 名会整锅清掉
//    现场几天的缓存，正是 2026-11-12「待机视频没了 / 游戏卡住」事故的根因。
// 视频文件（intro-video/*.mp4 约 78MB、video/*.mp4 变身视频）特意不缓存：交给浏览器自身的 HTTP 缓存。
// [A2 2026-11-13] 上线「现场扫码记录」旁路埋点：本行注释是 sw.js 唯一变更，
//   目的是触发一次 SW 更新 → 现场大屏自动重载拿到新 index.html（由首屏占位图顶住，不黑屏）。
//   CACHE 名与缓存策略一概不动，缓存不清、视频不重下。
// [LB-FIX 2026-11-13 13:2x] 修复 500 强榜单显示分「3→999」反升断崖（仅改 index.html 内联显示逻辑，
//   外部资源哈希未变）。本行注释同样是 sw.js 唯一变更，只为触发一次 SW 更新 → install 里的
//   clients.navigate 让现场大屏自动重载一次，拿到修复后的页面；CACHE 仍固定 stwx-hz-main，
//   缓存不清、视频不重下、游戏逻辑与云函数零改动。
// [LB-RESTORE 2026-11-13 13:4x] 用户确认口径：500 强恢复显示腾讯云真实总分（取消 -1000），
//   虚拟补位行分数恒 >=500，合并后自动按分数排列一次。同样只改 index.html 内联显示逻辑，
//   本行注释仅为触发一次 SW 更新让现场自动重载；CACHE 名与缓存策略一概不动。
// [LB-JANK-FIX 2026-11-19] 修复待机榜 transitionend 僵尸监听器逐局累积导致的掉帧：
//   roll() 每次挂监听但被 cancelRoll 取代的旧监听永不摘除，几小时后闭包堆积卡帧。
//   仅改 index.html 内联逻辑（curOnEnd 登记位 + cancelRoll 无条件移除 + finish 收尾清理）。
//   本行注释为 sw.js 唯一变更，只为触发一次 SW 更新 → clients.navigate 让现场常驻大屏
//   自动重载拿到修复；CACHE 名仍固定 stwx-hz-main，缓存不清、视频不重下。
// [JIEQI-CALENDAR 2026-11-19] 待机轮播新增 24 节气日历页 jieqi.html（每轮视频播完后插一次）。
//   install 里预缓存该 HTML；导航白名单放行 jieqi.html，避免被统一重写成 index.html。
//   本行注释为触发一次 SW 更新用；CACHE 名、缓存策略一概不动。
// [LB-STRIP-RELOAD 2026-11-26 用户] 500 强榜首仍是联调测试号「杭州店2.0测试 / 12345」。
//   根因：剔除逻辑 2026-11-24 就写进 index.html 并在线上（云端原始数据未动，展示层已剔除），
//   但现场常驻大屏从 11-24 前就没重载过页面 → 屏上跑的仍是旧内联脚本（只去重、不剔测试号）。
//   本次仅改 sw.js 注释触发一次 SW 更新 → install 的 clients.navigate 让现场大屏重载，
//   拿到已含剔除逻辑的 index.html。CACHE 名与缓存策略一概不动，不写云端、不删数据。
// [L4-NOSKIP 2026-11-27 用户] 第三关过关后的过场影片改为【不可跳过】（必须播完才进第四关首页）：
//   改动在 l4-bridge.js（内容哈希 726508254c…，空格/点击/按钮三种跳过入口全部关闭），
//   index.html 的 ?v 已由 _build_release.js 同步为新哈希。本行注释是 sw.js 唯一变更，只为触发
//   一次 SW 更新 → install 里的 clients.navigate 让现场大屏自动重载拿到新桥接。CACHE 仍固定
//   stwx-hz-main，缓存不清、视频不重下，第四关本体 jiulong.html(v2.12) 与云端零改动。
// [XQ-PORTRAIT 2026-11-27 用户] 旧的小青「正面站姿立绘」画得不好，已弃用并换新：
//   新图由游戏内小青 360 环形图第 0 帧（正面站姿）生成，260×320、内容高 300，路径不变
//   （res_skins/portraits/xiaoqing_portrait.png，md5 03049989b7…）。图片 URL 不带 ?v，
//   靠 SW 预缓存 cache:'reload' 换新 —— 本段注释是本次 sw.js 的唯一变更，只为触发一次
//   install 把新图装进缓存。CACHE 仍固定 stwx-hz-main，缓存不清、视频不重下。
// [LB-NOFILL-RELOAD 2026-11-27 用户] 500 强榜仍有虚拟号：前端补位行已由 index.html 的 LB-NO-FILL 开关关闭，
//   历史测试号已由 LB-TEST-FILTER 剔除，但现场常驻大屏未重载、仍在跑缓存里的旧内联脚本。
//   本行注释是 sw.js 唯一变更，只为触发一次 SW 更新 → install 的 clients.navigate 让现场大屏重载，
//   拿到已关闭补位 + 已剔除测试号的 index.html。CACHE 名与缓存策略一概不动，不写云端、不删数据。
// [SLOGAN-FONT-I 2026-11-28 用户] 待机二维码上方卖点字字体换成方案 I（Noto Sans SC 900 特粗黑 +
//   字间距 .05em + 深粉浓橘渐变），旧站酷庆科黄油体 5 个子集下线。本行注释是 sw.js 唯一逻辑外变更，
//   只为触发一次 SW 更新 → install 的 clients.navigate 让现场大屏重载拿到新 index.html；
//   CACHE 名与缓存策略一概不动，缓存不清、视频不重下、游戏与云端零改动。
// [D3-V8-PICK-LAYER 2026-11-28 用户] 3.0 入口改回「店2.0 待机画面」为第一屏：不再跳页，
//   空格/扫码确认后把 dian3.html?overlay=1 这张「两卡 + 钟摆阿蜥」弹层浮在待机画面上，
//   阿蜥碰到哪张卡、空格就进哪一关。新版更新只对空闲机器生效（对局/弹层在场时挂起等待）。
//   本行注释为触发一次 SW 更新用；CACHE 名与缓存策略一概不动。
// [D3-V9-BLACK-LOGO 2026-11-28 用户] 选关弹层背景从「虚化的待机画面」改为「纯黑底 + 主视觉 Logo」：
//   Logo 居中偏上、压暗成品牌底纹、四边羽化融进黑底；桌面两卡/阿蜥比例与矮屏（手机横屏）尺寸
//   同步校准，阿蜥在矮屏上也能压到卡片上缘。另统一「阿蜥摆左=左卡」的文案口径。
//   本行注释为触发一次 SW 更新用（install 的 clients.navigate 让空闲大屏重载拿到新 index.html）；
//   CACHE 名与缓存策略一概不动，缓存不清、视频不重下、游戏与云端零改动。
// [D3-V10-IDLE-QR 2026-11-29 用户] 待机画面恢复成杭州店2.0 原样：删掉 v9 的「▶ 立即开始」大圆按钮，
//   中间换回游戏启动二维码（手机/预览端走「门店长期码」fixed_code，不建 pending 会话，避免串号），
//   待机视频与店2.0 完全一致，二维码上方保留两行卖点字。
//   本行注释为触发一次 SW 更新用；CACHE 名与缓存策略一概不动。
// [D3-V11-3ADJ 2026-11-29 用户] 杭州店3.0 三处调整：①选关页锚点改树桩年轮圆圈+绿叶、舌根从阿蜥口中伸出（复刻第1关 forest 主题）②修复选卡进游戏后键盘焦点滞留选关层导致「玩不了」——进游戏后转焦点+按键转发 ③进九龙前先播穿越动画 media/l4_transition.mp4（可跳过/15s兜底）。仅改 dian3.html/dian3.js，本行注释为触发一次 SW 更新让现场大屏重载；CACHE 仍固定 stwx-hz-main，缓存不清、视频不重下、游戏与云端零改动。
// [HZ-LANDSCAPE-TRUE 2026-11-29 用户] 独立目录真横屏版：前三关取景窗 540×960→1707×960（16:9，core+render+runtime-sources 三处同步），画面正立、人物比例正常、铺满整屏无黑边；对局隐藏左右 LOGO 侧栏；顶栏分数居中/技能靠右。物理/关卡坐标/重力零改动。本行注释触发一次 SW 更新；CACHE 仍固定 stwx-hz-main，缓存不清、视频不重下、云端零改动。
// [D3-V12-TONGUE-CACHE 2026-11-29 用户] 两处修复：①选关页舌头舌根落在阿蜥口中（rope 加长 --mouth 并压在阿蜥之上）②dian3.js?v=9→v=10——旧浏览器里 v9 被 SW 精确缓存命中仍跑旧布局，导致左卡前三关看着像竖屏；换版本号强制回源。本行注释触发一次 SW 更新让空闲大屏重载；CACHE 仍 stwx-hz-main，缓存不清、视频不重下。
// [D3-V13-L4-WARP 2026-11-29 用户] 右卡九龙：穿越影片改成店2.0 第4关同款【不可快进】（空格/触屏只吞不推进，有声优先+静音重试，45s 坏片兜底）；影片播完后按店2.0 armSpaceStart 把焦点钉进 iframe/canvas，启动类阶段用 postMessage command:'space' 走 handleSpace，修「只出现第四关、按空格玩不了」。dian3.js?v=12 强制回源；本行注释触发 SW 更新，CACHE 仍 stwx-hz-main。
// [D3-V14-CARDS 2026-11-29 用户] 选关卡片：阿蜥摆到哪侧，哪张卡播 8fps 真实游戏画面连续帧（左卡=前三关真横屏截图 12 张 jpg、右卡=九龙游戏画面 10 帧），没碰到的卡显示 16:9 首页封面（宽度撑满、高度按比例缩小）；选关背景改回黑底+动态 LOGO 墙三行跑马灯（父页 #d3Layer 与 iframe #bg 双处）。dian3.js?v=14 强制回源；本行注释触发 SW 更新，CACHE 仍 stwx-hz-main，缓存不清、游戏与云端零改动。
// [D3-V15-HERO-GAMEASSET 2026-11-29 用户] 选关页阿蜥+舌头改为直接调用游戏本体素材：Canvas 加载游戏精灵 assets/sprites/axi_warmup_40f_160.png（正立站立帧 f00），舌头用 render_runtime.js 同款 drawTongueStraightTapered 算法绘制（#ff6fa9 锥形+口腔内缩+舌尖圆点），从精灵嘴部画到树桩锚点——不再用手工抠图 axi_swing.png + CSS 舌头，舌头位置由代码算、永远从嘴出，用户不用再反复调。新增 dian3_hero.js?v=1；dian3.js?v=14 不变（摆动逻辑未动）。本行注释触发 SW 更新，CACHE 仍 stwx-hz-main，缓存不清、游戏与云端零改动。
var CACHE = 'stwx-hz-main';

// 预缓存清单（构建脚本自动生成，全部为本站真实存在的文件）
var PRECACHE = [
  // [2026-11-15] 左下角二维码文案字体（抖音美好体 DouyinSans，SIL OFL 1.1）
  //   改 sw.js 内容即触发一次 SW 更新 → install 用 cache:'reload' 把字体装进包，断网也能正确显示
  'assets/fonts/douyin-sans-qr.woff2',
  // [2026-11-28 方案I] 中央二维码上方卖点字字体（Noto Sans SC 900 特粗黑，5 个 woff2 子集共 144KB）
  'assets/fonts/noto900-1.woff2',
  'assets/fonts/noto900-2.woff2',
  'assets/fonts/noto900-3.woff2',
  'assets/fonts/noto900-4.woff2',
  'assets/fonts/noto900-5.woff2',
  'assets/logo_side_l.jpg',
  'assets/logo_side_r.jpg',
  'assets/share_cover_1x1.jpg',
  'assets/share_cover_5x4.jpg',
  'assets/sprites/axi_warmup_40f_160.png',
  'display.html',
  // [D3-V8] 选关弹层本体（两卡 + 钟摆阿蜥），断网也要能弹出来
  'dian3.html',
  // [D3-V15] 选关页阿蜥+舌头 = 游戏原生素材 Canvas 渲染器（与 axi_warmup 精灵图配套）
  'dian3_hero.js',
  'entry.html',
  'game.js',
  'hangzhou-cover.jpg',
  'index.html',
  // [JIEQI-CALENDAR] 24 节气待机页本体（图片/音频体积大，走运行时缓存，不塞进预缓存）
  'jieqi.html',
  // [v22] 角色玩法说明图（阿蜥/白娘子/小青 各一张，WebP 无损观感、合计约 1.5MB）
  //   开局/变身之前淡入播放，必须断网也能出图 → 纳入预缓存
  'intro-guide/guide_axi.webp',
  'intro-guide/guide_bainiangzi.webp',
  'intro-guide/guide_xiaoqing.webp',
  'kiosk-qr.png',
  // [v94] 地图种子纳入预缓存：原先只在页面运行时按需拉，靠「runtime cache miss」才回源，
  //   一旦 CACHE 没换名就会被旧的 runtime 副本命中（?seed=Date.now() 因 ignoreSearch 失效）。
  //   放进 PRECACHE 后由 install 用 cache:'reload' 无条件回源，换种子＝只改此文件 + CACHE 换名。
  'kiosk_maps_override.json',
  'level_pack.json',
  // [v2 两侧黑边丰富] LOGO 底图素材 + 清单纳入预缓存（清单用 cache:'reload' 装包 → 换素材只需重发+CACHE 换名）
  'logo/manifest.json',
  'logo/LOGO_axi_white.png',
  'logo/LOGO_open_white.png',
  'logo/qr_mini.png',
  'minigame-code.jpg',
  'openDataContext/index.js',
  'res_core/audio/collision_bumper.wav',
  'res_core/audio/collision_wall.wav',
  'res_core/audio/death_8bit.wav',
  'res_core/audio/fart_boost.wav',
  'res_core/audio/finish_applause.wav',
  'res_core/audio/finish_confetti.wav',
  'res_core/audio/portal_travel.mp3',
  'res_core/audio/score_food.wav',
  'res_core/audio/soul_ascend_8bit.wav',
  'res_core/audio/spin_loop.wav',
  'res_core/audio/tongue_attach.wav',
  'res_core/audio/tongue_detach.wav',
  'res_core/audio/tongue_extend.wav',
  'res_core/audio/voice_clear.wav',
  'res_core/audio/voice_wuhoo.wav',
  'res_core/foods/bubble_tea.png',
  'res_core/foods/congbaohui.png',
  'res_core/foods/guihuatangou.png',
  'res_core/foods/pianercuan.png',
  'res_core/foods/cake.png',
  'res_core/foods/char_siu_bao.png',
  'res_core/foods/cola.png',
  'res_core/foods/dingsheng_gao.png',
  'res_core/foods/falafel.png',
  'res_core/foods/fried_chicken.png',
  'res_core/foods/fruit_apple.png',
  'res_core/foods/fruit_grapes.png',
  'res_core/foods/fruit_orange.png',
  'res_core/foods/fruit_watermelon.png',
  'res_core/foods/golden_sweet_potato.png',
  'res_core/foods/gua_bao.png',
  'res_core/foods/hamburger.png',
  'res_core/foods/har_gow.png',
  'res_core/foods/hk_yuanyang_milk_tea.png',
  'res_core/foods/hummus.png',
  'res_core/foods/kebab.png',
  'res_core/foods/longjing_xiaren.png',
  'res_core/foods/lurou_fan.png',
  'res_core/foods/mexico_churro.png',
  'res_core/foods/mexico_taco.png',
  'res_core/foods/mexico_tamale.png',
  'res_core/foods/newyork_cheesecake.png',
  'res_core/foods/newyork_hotdog.png',
  'res_core/foods/newyork_pizza.png',
  'res_core/foods/old_shanghai_scallion_pancake.png',
  'res_core/foods/oyster_omelet.png',
  'res_core/foods/paris_crepe.png',
  'res_core/foods/paris_croissant.png',
  'res_core/foods/paris_macaron.png',
  'res_core/foods/pineapple_cake.png',
  'res_core/foods/red_braised_pork.png',
  'res_core/foods/rice_noodle_roll.png',
  'res_core/foods/roast_chicken.png',
  'res_core/foods/roast_goose.png',
  'res_core/foods/samosa.png',
  'res_core/foods/scallion_oil_noodles.png',
  'res_core/foods/scallion_pancake.png',
  'res_core/foods/shawarma.png',
  'res_core/foods/shengjian_bao.png',
  'res_core/foods/siu_mai.png',
  'res_core/foods/squid_ink_risotto.png',
  'res_core/foods/sushi_lvdoutang.png',
  'res_core/foods/taipei_pig_blood_cake.png',
  'res_core/foods/taipei_stinky_tofu.png',
  'res_core/foods/tiramisu.png',
  'res_core/foods/tofu_pudding.png',
  'res_core/foods/tokyo_sushi.png',
  'res_core/foods/tokyo_taiyaki.png',
  'res_core/foods/tokyo_takoyaki.png',
  'res_core/foods/venice_cicchetti.png',
  'res_core/foods/wonton_noodles.png',
  'res_core/foods/xihu_cuyu.png',
  'res_core/foods/xionghuangjiu.png',
  'res_core/game.js',
  'res_core/sprites/axi_curl_36_160_grid.png',
  'res_core/sprites/axi_dizzy_1_128.png',
  'res_core/sprites/axi_fart_1_128.png',
  'res_core/sprites/axi_soul_4_64.png',
  'res_core/sprites/axi_tongue_24_288_grid.png',
  'res_core/sprites/axi_victory_5_128.png',
  'res_core/sprites/crow_flight_12_352.png',
  'res_core/sprites/feather_dark_1.png',
  'res_core/sprites/feather_dark_2.png',
  'res_core/sprites/portal_distance_8_320x512.png',
  'res_scene/BGM/3.Pixel Carnival Stroll.mp3',
  'res_scene/BGM/Fruit Loop Dash-LOOP.mp3',
  // [2026-10-14 精简] 网页版只保留杭州 3 关卡（甲/乙/丙共用 bg_hangzhou.jpg），
  // 其余 10 城市背景图已删除（super_tongue_wx 权威源留有同名备份），不再预缓存。
  'res_scene/backgrounds/bg_hangzhou.jpg',
  'res_scene/game.js',
  'res_skins/game.js',
  'res_skins/portraits/bainiangzi_portrait.png',
  'res_skins/portraits/xiaoqing_portrait.png',
  'res_skins/real_snakes/green_body.png',
  'res_skins/real_snakes/white_body.png',
  'res_skins/sprites/bainiangzi_360_24_288_grid.png',
  'res_skins/sprites/bainiangzi_curl_36_160_grid.png',
  'res_skins/sprites/bainiangzi_fart_1_128.png',
  'res_skins/sprites/bainiangzi_victory_5_128.png',
  'res_skins/sprites/xiaoqing_360_24_288_grid.png',
  'res_skins/sprites/xiaoqing_curl_36_160_grid.png',
  'res_skins/sprites/xiaoqing_fart_1_128.png',
  'res_skins/sprites/xiaoqing_victory_5_128.png',
  // [2026-10-31] 恢复蛛俠/蝠俠/薯王 精灵表 + 立绘（从 super_tongue_wx 拷回）纳入预缓存，保证离线大屏可加载
  'res_skins/portraits/spider_portrait.png',
  'res_skins/portraits/bat_portrait.png',
  'res_skins/portraits/potato_portrait.png',
  'res_skins/sprites/spider_360_24_288_grid.png',
  'res_skins/sprites/spider_curl_36_160_grid.png',
  'res_skins/sprites/spider_fart_1_128.png',
  'res_skins/sprites/spider_victory_5_128.png',
  'res_skins/sprites/bat_360_24_288_grid.png',
  'res_skins/sprites/bat_curl_36_160_grid.png',
  'res_skins/sprites/bat_glide_4_320_grid.png',
  'res_skins/sprites/potato_360_24_288_grid.png',
  'res_skins/sprites/potato_curl_36_160_grid.png',
  'res_skins/sprites/potato_fart_1_128.png',
  'res_skins/sprites/potato_victory_5_128.png',
  'res_ui/game.js',
  'res_ui/ui/UI-press.png',
  'res_ui/ui/UI.png',
  'res_ui/ui/axi_avatar_pixel.jpg',
  'res_ui/ui/home_poster.jpg',
  'res_ui/ui/tutorial_popup.jpg',
  'res_ui_extra/game.js',
  'res_ui_extra/ui/comic/comic_p1.jpg',
  'res_ui_extra/ui/comic/comic_p2.jpg',
  'res_ui_extra/ui/comic/comic_p3.jpg',
  'res_ui_extra/ui/comic/comic_p4.jpg',
  'res_ui_extra/ui/daily_reward_potato.png',
  'res_ui_extra/ui/death_1_life.png',
  'res_ui_extra/ui/death_2_lives.png',
  'res_ui_extra/ui/finger_pull_down.png',
  'res_ui_extra/ui/gameover_panel.png',
  'res_ui_extra/ui/ranking_panel.png',
  'res_ui_extra/ui/score_tally/icon_crow.png',
  'res_ui_extra/ui/score_tally/icon_difficulty.png',
  'res_ui_extra/ui/score_tally/icon_fart.png',
  'res_ui_extra/ui/score_tally/icon_flight.png',
  'res_ui_extra/ui/score_tally/icon_food.png',
  'res_ui_extra/ui/score_tally/icon_height.png',
  'res_ui_extra/ui/score_tally/icon_time.png',
  'res_ui_extra/ui/score_tally/icon_tongue.png',
  'res_ui_extra/ui/score_tally/icon_total.png',
  'res_ui_extra/ui/score_tally/laurel_left.png',
  'res_ui_extra/ui/score_tally/laurel_right.png',
  'res_ui_extra/ui/tutorial/tutorial_01_auto_target_sheet.png',
  'res_ui_extra/ui/tutorial/tutorial_02_connect_release_sheet.png',
  'res_ui_extra/ui/tutorial/tutorial_03_shrink_sheet.png',
  'res_ui_extra/ui/tutorial/tutorial_06_props_sheet.png',
  'runtime/core_runtime.js',
  'runtime/game.js',
  'runtime/portal_effect.js',
  'runtime/portal_effect_config.js',
  'runtime/portal_shader_source.js',
  'runtime/real_snake_runtime.js',
  'runtime/render_runtime.js',
  'web-require.js',
  'wx-shim.js'
];

self.addEventListener('install', function (e) {
  // [v39e 2026-11-12 自杀开关 —— 清剿上午遗留的旧版 SW 劫持]
  //   现场（杭州大屏）浏览器还控制着旧版 SW（如 sw.js?v=33 / sw.js?sharecode=… 等）：
  //   这些 scriptURL 带 query 的注册，其字节今天从没变过 → 浏览器永远认为「无需更新」→
  //   旧 SW 永生，cache-first 顶掉一切导航，连 fresh=1 清理代码都执行不到
  //   （表现：待机视频黑屏、游戏卡死、地址栏停在 fresh=1 不跳转）。
  //   但它们的更新检查 URL 指向本文件 —— 字节一变就会触发 install 跑到这里。
  //   本段逻辑：注销所有 scriptURL 与自身不一致的注册 + 删掉所有非本版缓存 + 接管 + 强制重载。
  //   结果：现场只需刷新一次，旧劫持者即被注销，页面回到干净的网络加载。
  e.waitUntil((async function () {
    try {
      if (self.navigator && self.navigator.serviceWorker &&
          self.navigator.serviceWorker.getRegistrations) {
        var regs = await self.navigator.serviceWorker.getRegistrations();
        var mine = self.serviceWorker.scriptURL;
        await Promise.all(regs.map(function (r) {
          var urls = [];
          try { if (r.active) urls.push(r.active.scriptURL); } catch (e0) {}
          try { if (r.waiting) urls.push(r.waiting.scriptURL); } catch (e0) {}
          try { if (r.installing) urls.push(r.installing.scriptURL); } catch (e0) {}
          if (urls.indexOf(mine) === -1) { try { return r.unregister(); } catch (e1) {} }
          return null;
        }));
      }
    } catch (e2) {}
    try {
      var keys = await caches.keys();
      await Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    } catch (e3) {}
    // [HZ-LANDSCAPE-CACHE-FIX 2026-11-29 用户] 现场进入左卡仍是竖屏黑边的根因修复：
    //   PRECACHE 数组从未被 install 使用（死代码），缓存里的 index.html 一直是竖屏时代
    //   首次存的旧副本；导航 network-first 3.5s 超时就回 caches.match('index.html',ignoreSearch)
    //   → 竖屏旧页。这里在新 SW 安装时用 cache:'reload' 强制回源刷新「导航缓存键」，
    //   让缓存里立刻就是 16:9 横屏首页 + 最新选关页，网络慢时回退也不会再变回竖屏。
    //   只刷这两个导航页（几百 KB），视频/音频/图片一律不动，不重下、不 bump CACHE。
    try {
      var navCache = await caches.open(CACHE);
      await Promise.all(['index.html', 'dian3.html'].map(function (p) {
        // 带时间戳 + reload：既绕 CDN 也绕 HTTP 缓存；put 到无查询串键（与导航 caches.match 的 target 一致）
        return fetch(new Request(p + '?__swfix=' + Date.now(), { cache: 'reload' })).then(function (resp) {
          if (resp && resp.ok) return navCache.put(p, resp.clone());
        }).catch(function () {});
      }));
    } catch (eNav) {}
    await self.skipWaiting();
    try {
      // —— [MULTI-KIOSK 2026-11-28 用户需求：正在玩的用户不可中断] ——
      //   这里原来是 clients.navigate(c.url)「立刻强刷所有页面」，多地同时开着同一网页时，
      //   只要有一次发版，所有地方（含正在闯关的那一处）会被同时打断。
      //   现在只「通知」：页面自己判断忙不忙（扫码交接中 / 关卡进行中 / 编辑器打开），
      //   忙就先挂起，等这一轮结束回到待机才刷新；空闲的页面立刻刷新拿到新版本。
      var cs = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
      cs.forEach(function (c) {
        try { c.postMessage({ type: 'SW_UPDATED', at: Date.now(), cache: CACHE }); } catch (e4) {}
      });
    } catch (e5) {}
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;          // 云函数 API 等跨域请求：直接放行
  if (/\.mp4$/i.test(url.pathname)) return;            // 视频：交回浏览器（含 Range 分段播放）
  // [2026-10-14 v31] 音频也交回浏览器直连：实测 SW respondWith 链路下媒体元素的
  //   资源选择可能卡死（networkState=0、play() 永远挂起 → BGM「假播放」全程无声）。
  //   音频文件都很小且带 HTTP 缓存，直连最稳。
  if (/\.(mp3|wav|m4a|aac|ogg)$/i.test(url.pathname)) return;
  // 导航要保留显示屏 display.html 与入口 entry.html，不能全部改写为 index.html。
  if (req.mode === 'navigate') {
    var file = url.pathname.split('/').pop();
    // [D3-V8 2026-11-28] dian3.html 也要原样保留：它是「两卡选关弹层」的 iframe 本体，
    //   被重写成 index.html 会让弹层里再套一层待机页（无限套娃）。
    var target = (file === 'display.html' || file === 'entry.html' || file === 'jieqi.html' || file === 'dian3.html') ? file : 'index.html';
    // [v39 2026-11-12 关键策略变更 —— 导航改「网络优先，3.5s 超时回退缓存」]
    //   教训：v38 及之前导航是 cache-first（有缓存永远不回源），导致每次发布新 index.html
    //   都必须换 CACHE 名 → activate 删旧缓存 → 现场浏览器几天的缓存被整锅清掉，
    //   190MB 视频从零重下 → 「没有待机视频」。这是 2026-11-12 现场事故的根因。
    //   现在起：CACHE 名固定为 stwx-hz-main 永不再换，导航每次尝试网络（拿最新页面并回填
    //   缓存），网络慢/挂了 3.5s 内回退缓存，断网也照样能打开 —— 发布即刻生效，缓存永不清空。
    e.respondWith((async function () {
      var t0 = Date.now();
      try {
        var net = await Promise.race([
          fetch(req),
          new Promise(function (res) { setTimeout(function () { res(null); }, 3500); })
        ]);
        if (net && net.ok) {
          try { var c = await caches.open(CACHE); c.put(target, net.clone()); } catch (e1) {}
          return net;
        }
        if (net && !net.ok && net.status !== 403) { /* 异常状态也试缓存 */ }
      } catch (e2) { /* 网络失败 → 走缓存 */ }
      var hit = await caches.match(target, { ignoreSearch: true });
      if (hit) return hit;
      // 缓存也没有（首次）且刚才网络没走完 → 再给网络一次完整机会
      if (Date.now() - t0 < 3600) {
        try {
          var resp = await fetch(req);
          try {
            if (resp && resp.ok) {
              caches.open(CACHE).then(function (c) { c.put(target, resp.clone()); }).catch(function () {});
            }
          } catch (e3) {}
          return resp;
        } catch (e4) {}
      }
      return new Response('<h1>离线中，请稍后刷新</h1>', { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 });
    })());
    return;
  }
  e.respondWith((async function () {
    // [v39] 先按「含查询串」精确匹配：game.js?v=53 这类带版本号的请求，更新 ?v 后
    //   必须命中新条目而不是旧缓存（v38 及之前的 ignoreSearch:true 会把 ?v=52/53 混在一起，
    //   导致改了 ?v 也永远拿旧 JS —— 这也是以前只能靠换 CACHE 名整锅清缓存的另一个原因）。
    //   精确未命中 → 回源并写入（不带查询串的老条目留在缓存里当断网兜底，不主动清理）。
    var hit = await caches.match(req);
    if (hit) return hit;
    var legacy = await caches.match(req, { ignoreSearch: true });
    var resp = await fetch(req);
    try {
      if (resp && resp.ok && resp.type === 'basic') {
        var c = await caches.open(CACHE);
        c.put(req, resp.clone());
      } else if (!resp || !resp.ok) {
        if (legacy) return legacy;   // 回源失败（网关抖动）→ 用旧版本兜底，页面不白屏
      }
    } catch (err) {
      if (legacy) return legacy;
      throw err;
    }
    return resp;
  })());
});

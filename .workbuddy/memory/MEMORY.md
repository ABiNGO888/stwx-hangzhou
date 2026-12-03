# 超级舌阿蜥·三侠版 — 长期记忆（2026-11-30 精简 v3）

## 一、杭州店3.0（横屏双关卡 1707×960，线上 v48）
- 发布源 `../_deploy_hangzhou_dian3_landscape_20261129`；app `wbapp_W2fxasgrPOM1FmnfKxJl44`；sandbox `2e560e03d37c4f7e92b43d335d8a7512`；`?sharecode=5O7TQQ6JTR`。
- **易错**：`.wbapp_W2fxasgrPOM1FmnfKxJl44.genie` localDir 自 v16 绑 landscape 目录；`_deploy_hangzhou_dian3_20261128` 停在 ?v=9，从它发布会回滚 v9。
- 结构：`dian3.html` 选关/外壳/结算、`dian3.js` 流程、`dian3_hero.js` 选关阿蜥 canvas、`dian3-report.js` 前三关上报+空格桥、父页 `index.html` 待机+`#d3Layer`+500强榜；iframe `nosw=1`。
- 两路：左卡=前三关→穿越→九龙，右卡=九龙→前三关；失败也继续、分数相加进结算；扫码 sessionId 才写榜。
- 发布后核对 4 文件 md5+`dian3.js?v=`，跑 `_smoke_v18_live.js`（10/0）；发布前必 `rm -rf cdp_*`（1.4G+ profile ECONNRESET）。

## 二、迭代史（细节见 `2026-11-29.md`/`2026-11-30.md`）
- v3 九龙 46MB：**先 layoutIframe 再设 src**（否则 300×150 错位）。
- 旧版常数：v7 `Noto Sans SC 900`｜v8 `__d3OpenPick`｜v18 PANEL_W=464｜v23 `AUTO_BACK_SEC=15`｜v24 0.62→0.31×size0、t≈0.9。
- v16 SW：`PRECACHE` 死代码（未 addAll），install 里 `fetch(?__swfix=)`→`navCache.put`；**改 install 必须让 sw.js 字节变化才生效**。
- v19 ①左卡空格失效=iframe kiosk 吞键→`gameFrame.src='about:blank'`+`dataset.url=''`；②缺九龙分=`parent.postMessage` 漏→外壳监听 `{source:'jiulong-baishe'}`，win 取 `levelScore`/lose 0，700ms 缓冲+`l4Settled`+press 150ms 去重。
- v21 九龙删 `#gameBar`、按 `__kioskRunState().round` 显关名；**`#gameLabel` 禁 padding（压头像圆 36,37,r27），用 `__kioskGameState()` 的 fitScale/offX/offY 反解到 VIEW(75,47) 下方。**
- v25 ①`l4_transition.mp4` 有 AAC 却静音→去 `muted`，`playWarp` 先 `muted=false/volume=1`，仅 `NotAllowedError` 静音+手势 `warpUnmuteNow()`；②`armL4SpaceStart()` 原合成 pointerdown（`intro` 的 pointerdown 即 `startGame()`），现**只钉焦点**。sw `[D3-V25-WARP-SOUND-HOME]`；16/0。
- v26 榜：行 `grid 4.9em|1fr|3.2em`、**字号=行高/1.52**；行数横 `vpH/48`/竖 `vpH/28`；`#lbConfetti` 80 片+900ms 补 8；`playWinSfx()`→`胜利音效.mp3`；`_verify_v26_lb.js` 20/0。
- v27 一卡一关+灰卡：`sess{scores,cleared,done}`（**须在 tickSwing 首次同步前定义**）；两关 done 才 `showResult()`，否则 `backToPick(true)`；**只认 `=== true`**；灰卡只灰 `.frame/.cap/.badge`（**不能 filter 整个 .card**）；`armPickIdle()` 30s；`_verify_v27_flow.js` 37/0。
- v28 台词闸门：`playCastLine()` 开头 `if(phase!=='cinema'&&stage!=='rescue'&&stage!=='win')return false;`，停用 4 处台词（登场/配音/发射/撞塔），**保留**大招 `showRoleBubble`+`playSkillShout`、CINE_BEATS、获救、塔内；改 `jiulong.html`+`v0.34/game.js`，`jv=28nodlg`、`?v=28`、sw `[D3-V28-L4-NO-DIALOGUE]`；32/0。
- **v39~v45（已上线，`dian3.js?v=42`）**
  - v39 删 `#resultBtns`→3s 回待机；进左卡补 `PRE_GAME_SETTLE_MS=1500`（换首帧还要 1.2~1.5s）。
  - v40 `kioskRun.waitStart`+`armKioskStartGate()` 冻结 `stepGameplay`，`#d3ShowStartHint`「按下按钮开始」，40s 自动放行；`__kioskStartGate()` 排在 `kioskHoldStart` 前。
  - v41 `backToPick` 只置 `gameFrame.src='about:blank'`，**焦点仍挂 iframe**→按键无反应；`reclaimFocus()` 三处调。**按键必用 CDP `Input.dispatchKeyEvent`，焦点先放游戏 iframe 内。**
  - v42 `CELEBRATE_MS=6000`→700ms `.fade`→`armAutoBack()`(3s) 共 ~9.7s；`cancelCelebration()` 三处；**`confettiBurst` left 用 %（9:16 容器，vw 裁 2/3）**。
  - v43 ①灰卡真凶＝v27 兜底 30s 太短→`PICK_IDLE_SEC` 90；②`startL4Watch/stopL4Watch`：`phase` 连续 2.4s won/lost 且 `l4Settled` false→补 `onLevelDone`、取 `#score-total`；`enterL4` 启，onLevelDone/backToPick/showResult/backToIdle 停；③`SKILL_LINES={5:'蝴蝶结扶好别乱了'}`、`SKILL_SHOUT_STAGE={7:'hit',5:'hit'}` 播 `v5_hit.mp3`；`jv=43skill`。
  - v44 榜底只写 `'第 '+rank+' 名'`（去「云端总榜」「/500」）；未上榜「暂时没上榜 / 扫码确认后计入榜单」，占位「名次计算中…」。
  - v45 `#lbRank` 22/4.6vh/56→26/5.8vh/68（1080=62.64px）、窄屏 16/4.4vw/26、矮屏 15/3.6vh/26；父页 `#winRank` 同步。
  - v47 补刀：线上仍响 `top>jieqiFrame`（父页正停在节气页）→ `#jieqiFrame` 靠 CSS 隐藏
    （`display:none` 不停音频）+ `jieqiHide()` 在 `jieqiActive=false` 时提前 return，子页 500ms 自愈定时器
    又把音乐拉回 → 新增 `jieqiHardStop()`（同源进子文档 pause+muted + 补发 jieqi_stop 清定时器），
    `__gmHideVideo` 按 0/400/900/1600ms 阶梯压四次；`_verify_v46_live.js` 7/7；线上 md5 index `ac5b9fa62c`、sw `65eebb1148`。
  - v46（2026-12-01 三条）①进前三关「没画面还有待机音效」＝宿主页（dian3=1/skipgate=1）自己在轮播 24 节气页、
    `jieqi.html` 放 `24jieqi.mp3` → 新增 `window.__d3HostPage`，`refillOrder` 不排 JIEQI_SEG、`showJieqi` 短路、
    `bgvWantSound=!__d3HostPage`；②三关都是地图丙＝`kioskMapDefaults()` 现取 `STAGES[杭州]`（已被上一关覆盖）→
    甲槽漂移，改 `KIOSK_MAP_BASE` 首次快照；存储三张若重复用 `kioskMapSig/kioskDistinctMaps` 去重补齐；
    ③九龙登场当版改全员 `playCastLine(selected,'enter')`（**v48 又收回抽 3 位，见下**）+ `skipAnnounce/settleDialogueAt/endCinema`
    全部去掉 `stopVoice()`（快进不掐配音）+ 新探针 `JiulongGame.debugVoice()`（音频是 base64，靠 `voiceCur={index,stage}`，
    不能正则解析 src）；`jv=47dialogue`、`dian3.js?v=46`、sw `[D3-V46-NOIDLEAUDIO-MAPS-DIALOGUE]`、`_verify_v46.js` 47/47。
  - **地图随机（v56~v60 定案，用户 2026-12-01 确认已解决）**：前三关「三关同一张」真凶不是洗牌，而是
    `loadLevel()` 先读编辑器覆盖层 `super_tongue_axi_v68_level_overrides`，有值就 return；而 `kioskApplyMap()`
    只写 `STAGES` → 随机地图被整体绕过，现场机器只要存过覆盖层就永远渲染那一张（＝地图丙）。上面 v46 ②的
    「甲槽漂移」只是表层。v60 新增 `kioskForcedLevel`（`kioskApplyMap` 里 `{idx, level:clone(copy)}`），`loadLevel`
    开头 `if(kioskRun.active && kioskForcedLevel.idx===idx && !window.__kioskEditorMode) return applyPackStageMetadata(...)`
    压过覆盖层。**验收铁律**：必须照现场脏数据跑（`_diag_override.js` 注入覆盖层=全丙），并断言
    `__kioskRunState().mapSig.a0`（= runtimeLevel 实际渲染指纹），不能只断言自己写的中间变量；现场仍需 Ctrl+F5。
  - v61（2026-12-01）结算按「过去最高分」写成败：破纪录＝`恭喜挑战自己成功`／`总分 X 分`／`你获得了第 N 名`；
    没破＝`恭喜过关但挑战自己最高分失败`／`本次总分 X 分`／`最高分 X 分`／`你依旧保持第 N 名`。
    名次行并入 `#lbChallenge .rk`（金色大字），此时隐藏 `#lbRank`；`resetResultView` 必须恢复 `rk.hidden=false`。
  - v48（用户二次要求「登场只抽 3 位发言就好」）：只回退 `chooseHero` 一个调用点 → 
    `if(enterVoiceSet.has(selected))playCastLine(selected,'enter'); else showRoleBubble(...)+bubbleClock=1.6;`
    （`rollEnterVoices()` 每局抽 3 位一直在，`stageStart` 里调）。v47 的配对/快进不掐配音/探针全保留。
    `jv=48pick3`、`dian3.js?v=47`、sw 首行 `[D3-V48-PICK3-ENTER]`；`_verify_v46.js` 51/51、线上 7/7。
    **验收坑**：select 阶段 `getState().selected` 恒 -1，要读 `getState().voice.enterVoices` + `debugForcePick()`，
    登场后再核对 who/src。线上最终 md5：index `ac5b9fa62c`/dian3.html `99623d209b`/dian3.js `6a78d55e8b`/
    sw `35d247b6cc`/runtime-sources `b946392e40170145b2b67f5130278d69`；jiulong 48034635 字节。
  - v49（本地完成，**用户暂缓发布，线上仍 v48**）：用户澄清「出场时随机三位，游戏中只要上场就要发言」→
    `toMount()` 恢复 v0.27 被 v28 删掉的补台词：`if(selected>=0&&!enterVoiceSet.has(selected))playCastLine(selected,'enter');`
    （6 位上场补本人 enter 台词+配音，抽中者不重复）；index.html 新增 `window.__bgvSilenceNow()` 扫所有 iframe 的
    待机 video/audio 强制 muted+pause，`__d3OpenPick` 第一拍 + 260/700ms 补刀 + game-on 补刀。
    `jv=49mounttalk`、`dian3.js?v=48`、sw `[D3-V49-MOUNT-TALK-BGV-SILENCE]`；`_verify_v46.js` 59/59，老回归全绿。
  - **48MB `jiulong.html` 补丁必须二进制读写**（`'rb'`+`bytes.replace`+`'wb'`，文本模式 CRLF→LF 瘦 6786 字节）；改完提取内嵌 `<script>` 跑 `node --check`。

## 三、发布铁律
- 目标由 directory 定：独立目录=独立 app，绝不碰现场；新 app 用一次性 automation（cwds=新目录、不传 appId）deploy 出 `.genie`，再同目录 deploy 取 shareLink；deploy 后 genie 名重置为「超级舌阿蜥上海店」，须改回店名。
- 基线 `../hangzhou_web_deploy_20261101`（`wbapp_vBSSwrMyU4ud5Rt0KbmqN4`/stwx-hangzhou/UTLU3GBTEL）；店2.0 `../_deploy_hangzhou_dian2_20261124`（`wbapp_1Lm2P8SprfX58zVSCS6iU5`/7X6YVMVAKI）；完整版 `../_deploy_complete_20261124`（221MB，GH complete-v169；GH 仅 main/ref=main、`git fetch --filter=blob:none --depth 1`）。
- 源码 `../最后关卡-九龙救白蛇/九龙救白蛇_v0.34`；预览 `../_preview_l4_20261120`（缺资源不能当底）。
- 桥接：`enter()` 判 `summary.failed` 交回 `origOnComplete`；`finish(score,title,cleared)` false→`merged.failed=true`；`kioskRefocus` 必 `_refocusing` 重入锁；bridge md5 `f61439325b`；未扫码 `leaderboard_submit` 403 属预期。

## 四、大屏 / 云 / 日报
- CACHE=`stwx-hz-main` 禁 bump/禁手工 `?v=N`；平台只增不删；sw 变更打断对局须报告；改基线→`_build_release.js`→`--check`→deploy→curl 验 md5→CDP。
- 固定码 `kzf_<kiosk>`；授权在小游戏 `__hzKioskGate`→offline_session，网页只读；kiosk 无复活；失败也结算→前 150→18s 回首页。网页榜 150/小游戏 200 互不读写、禁 lb_reset；500 强 ROWS=500/LB_FILL_MIN=500；待机榜两段 27655/36689ms。
- 微信云 `cloud1-d6gu6meu3ce6fd439`；新 appid `wx46325ca61ed6d888`（旧 `wx34f8e2c7f47f1b25`）；软著王盛业；`account+potato_ledger_v2` 唯一账本、spendId 幂等、禁客户端推余额；沙盒键 `super_tongue_axi_dev_fresh='1'` 零云写入；mock 全绿≠真云；误标 failed 以 `=== PASS ===`+退出码 0 为准。

## 五、第四关铁律（jiulong）
- VERSION=1.79；下标 0大大 1一条龙 2史太龙 3龙宝 4阿蜥 5美宝 6龙博士 7妈妈龙 8蛋宝。
- 镜头：平移/变焦必走 `setCameraFromScreen()` 反解，禁 tween x/y/z；一层窗 CINE_BAI_WIN=4.85~13.30 右缘切齐，z 2.00→3.50；`camRightBleed/CINE_BLEED` 已删勿复活；drawGround 只许一条 drawImage。
- 阶段：`intro`（空格/pointerdown→`startGame()`）→`cinema`（三段快进）→选人/playing→`won`/`lost`（空格重开）；`jiulong-host`：start/restart/pause/dom-sleep/dom-wake/resume/space/home-visible。
- 音频：iframe 封面曲静默，`home-visible` 才起 bgm_cover（`WAIT_HOME_MUSIC` 判 embed/l4fill）；bgm_game 循环；bgmStop 延时 pause+clearTimeout；撞塔 `sfx_building_hit.mp3`、其它 `sfx_impact.mp3`。
- 蓄力 v1.78：layerWeightStep=0.2；JL_LAYER_LOCK 只最高未倒层吃伤害；layerEnergyNeed=[2600,2300,2000,1700,1100]；MaxPerShot=3800/breakCooldown=1.4s；v1.77 撞后停 5s 可空格跳过、concludeImpactTurn 只 freezeWorld(false)、physicsActive()。
- v1.79 通关：drawWinComicBubble tail.baseX=屏幕绝对坐标；头像从 白青.png 裁；救援 FIFO 11.2s；末柱 tweenPillarDown(0.28s)。
- 公平性：柱倒只由本发冲量+角度决定、禁兜底；aimTarget={x:left.x-6,y:baseTop-6} 不许改；sweepTowerApron() 勿删。
- 尺寸 v1.58：可见高=0.34×身高cm；HERO_TOP_FRAC=[.01875,.05,.042582,.085327,.091904,.0625,.031768,.022222,.23125]；高 5 后排矮 4 前排、组内洗牌、slot 升序；v1.59 整图 `assets/characters/窗棂间的白蛇少女.png`、fixedCore level:0；v1.60 PX=770、slingWaistOf 钳 -0.30~0.20。
- 漫画框：3px #171717 零 shadow；尖角 45° 白块只画右下两边；头像 `transform:none`+50% 蒙版；白烟 `spawnMist(...,low=true)`；24 节气已嵌（jieqi.html+jieqi/）；配音按 CAST 真人风格、禁 TTS。

## 六、通用坑
- 带 `?v=N` 的脚本必须同步 bump，否则老浏览器/SW 缓存不更新（导航网络优先）。
- 本地验收静态服务必须支持 HTTP Range(206)；`playWarp` 里禁调 `video.load()`，否则判 err=4 收片。
- `_verify_v8_e2e.js` 需先起 `_srv8901.js`，否则 404 误判回归挂。
- 自检别用真实 sessionId 调 submit；https 分块读流要 `Buffer.concat().toString('utf8')`，逐块 `d+=chunk` 会切坏汉字。

# 超级舌阿蜥 · 杭州店 3.0（横屏双关卡版）

线下大屏网页版：待机轮播 → 微信扫码启动 → 选关（左卡「前三关闯关」/ 右卡「九龙救白蛇」）→ 结算 → 现场 500 强榜。

- 屏幕：1707×960 横屏（现场 1080 高度，等比适配）
- 当前版本：v81（2026-12-10）
  - v81：云函数调用节流与稳定性收尾。
  - v80：阿蜥教学回放。
  - v75：九龙阿蜥演示关。
  - v74：现场双关卡/换人按键失效修复。
  - v74：现场双关卡/换人按键失效修复——① 玩完一关再进另一关、② 上一位客人结束后第二位客人扫码成功但按键不启动。根因：`__d3ClosePick()` 把 `#d3Frame` 设成 `about:blank` 后浏览器仍把焦点钉在该 iframe 上（`document.hasFocus()` 仍为 true，旧看门狗判定正常），真实按键全部进入空白文档、跨文档不冒泡，顶层 `onKioskKeyDown` 收不到。修法：关层/开层强制把焦点收回顶层（`__kioskReclaimTopFocus`）+ 空白文档挂 keydown 转发器 + 看门狗按 `activeElement` 复检；dian3 侧 `forwardKeyToGame` 直接读 `__kioskStartGate` 放行开始门，加载期按键排队补放行，穿越影片期间按下的那一下在封面切台后自动补送（影片仍不可快进）。验收 `_verify_v74.js` 14/0。
  - v73：白描边的颗粒噪点修复——根因是 8 向 `text-shadow` 硬拼描边在斜边/转角堆积白块，改用 `-webkit-text-stroke:4px` 矢量描边（零颗粒）；按用户要求去掉全部立体效果（无投影、无深绿外框），只留干净的纯白框。字重/字号/文案不变。
  - v72b：两行文案更正为「微信爆款小游戏上线 / 扫码限时免费体验」（描边 data-text 与显示文字同步改）；排版、字体、描边沿用 v72 不变。
  - v72：待机二维码文案重排——两行卖点字从码上方移到**码下方**，上方留空，按键才弹出「微信扫一扫启动游戏」（简体）。字体选系统黑体中等（system-ui / PingFang SC / Microsoft YaHei，500 字重），字号 28px，描边用 3px 纯白内框 + 3px 深墨绿外框（F6）；码下方原黄色小字 `#gateHint` 暂时移除。背景轮播与左右 Logo 墙不动。
  - v71：前三关开局待发时，角色外圈加**一个黄色加粗虚线圆环**（1.5s 呼吸式放大缩小 + 顺时针 9s/圈匀速旋转），提示「按一下才开始」。位置每帧由 `playerPos + fitScale/offX/offY` 反解，等 dian3 加载面板撤掉才淡入；纯视觉层，不改门禁与物理。验收 `_verify_v71_ring.js` 19/19、`_check_v71_ring_fit.js` 6/6（三人逐个几何校验）。
  - v70：结算页（500 强榜）看完回待机后按空格还能继续玩 → 新增 `__kioskGateResetHard()` 硬复位（清授权/会话/码状态并重摆新码），由 `__d3ClosePick()` 调用；下一位客人必须重新扫码。
- 第四关：`jiulong.html` 单文件，全部素材内嵌（约 48MB）
- 云端：共用 `kiosk_leaderboard` / `kiosk_events`，门店号由 URL `?kiosk=<id>` 决定，默认 `hz01`

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `index.html` | 主站外壳：待机轮播 / 扫码门禁 / 选关层 / 结算 / 500 强榜 |
| `dian3.html` | 选关页与游戏外壳（左右两张关卡卡、结算面板） |
| `dian3.js` | 双关卡串联控制器：进关、计分、上报、回选关 |
| `dian3_hero.js` | 选关页阿蜥 canvas 动画 |
| `dian3-report.js` | 前三关上报与空格桥 |
| `runtime/` | 前三关引擎（渲染、物理、关卡包） |
| `runtime-sources.js` | 上述 runtime 的打包产物（`?v=` 命中内容哈希） |
| `jiulong.html` | 第四关「九龙救白蛇」（单文件，素材内嵌） |
| `l4-bridge.js` | 第四关接入桥：三关结算 → 过场影片 → 第四关 → 回传合计 |
| `jieqi.html` + `jieqi/` | 24 节气待机页 |
| `intro-video/` `media/` `video/` | 待机与过场视频 |
| `res_*` `assets/` | 美术与云端 SDK |
| `sw.js` | Service Worker（`CACHE` 固定 `stwx-hz-main`，首行标注版本标记） |
| `_build_release.js` | 发布前自检：`node _build_release.js --check` |

## 运行方式（URL 参数）

| 参数 | 行为 |
| --- | --- |
| 无参数 | 现场同款：待机 → 扫码 → 选关 |
| `?kiosk=<id>` | 指定门店号（默认 `hz01`；台湾站为 `tw01`） |
| `?dian3=1` | 直接进入店 3.0 外壳（内嵌游戏用） |
| `?nosw=1` | 关闭 Service Worker（排查缓存问题时用） |

## 发布纪律

1. 改了 `runtime/*.js` → 跑 `node _build_runtime_sources.js <目录>` 重新打包，并同步 `index.html` 里的 `runtime-sources.js?v=<md5前10>`。
2. 改了带 `?v=` 的脚本 → 必须同步 bump，否则现场浏览器/SW 不会更新。
3. `sw.js` 首行是版本标记，内容字节必须变化才会触发安装更新。
4. 发布前必须 `node _build_release.js --check` 全绿，并删掉 `cdp_*` 临时目录。
5. 线上核对必须带 `?sharecode=`，否则静态资源 403（会误判成所有文件 md5 相同）。

# 超级舌阿蜥 · 台湾店 3.0（横屏双关卡版）

> 这是**台湾站**（`/taiwan/` 子路径），内容 = 杭州店 3.0 同版本 + 台湾本地化：
> 可见文案「杭州」→「台湾」（标题 / 关卡名 / 现场排行榜），门店号默认 `tw01`（与杭州 `hz01` 数据隔离），
> 保留台湾原来的手机落地页 `phone-start.html`。
>
> 部署：推 `taiwan-v185` 分支 → GitHub Actions `deploy-taiwan.yml` 自动发布到
> `https://abingo888.github.io/stwx-hangzhou/taiwan/`。

---

# 超级舌阿蜥 · 杭州店 3.0（横屏双关卡版）

线下大屏网页版：待机轮播 → 微信扫码启动 → 选关（左卡「前三关闯关」/ 右卡「九龙救白蛇」）→ 结算 → 现场 500 强榜。

- 屏幕：1707×960 横屏（现场 1080 高度，等比适配）
- 当前版本：v71（2026-12-02）
  - v71：同步杭州 v71 的前三关待发黄色虚线提示圈（单圈加粗、顺时针 9s/圈、1.5s 呼吸），台湾文案与 `tw01`、资源路径全部保持原样。
  - v70：同步杭州 v70 的结算回待机重扫码修复（`__kioskGateResetHard()`）。
  - v70：同步杭州 v70 的结算回待机重扫码修复（`__kioskGateResetHard()`）；台湾本地化与 `tw01` 标识、资源路径均保持原样。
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

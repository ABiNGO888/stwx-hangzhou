# 自动化执行记忆：网页版每日健康检查（id=5c9a710e）

## 任务定位
每天 09:00 自动检查杭州大屏网页版（超级舌阿蜥）是否正常，异常则重部署并刷新分享码。

## 检查方法与结论要点（踩坑修正）
- 分享码来源：先读 .workbuddy/memory 最新 YYYY-MM-DD.md 里的 `sharecode=` 记录，找不到回退 UTLU3GBTEL。
- curl 带 `?sharecode=<码>&kiosk=hz01` → 期望 HTTP 200 + 正常 index.html（无「链接不完整」403 整页）。
- CDP 真实加载（headless Chrome 后台 + `node` 内置 WebSocket 连 127.0.0.1:9333）：
  - 初始化判定：`window.__perfInfo` 与 `window.__kioskRunStart` 为 function、`document.querySelector("canvas")` 存在。
  - 开局判定：场景变量不暴露为全局，须用 `window.__kioskGameState().scene` 读取；`__kioskRunStart()` 要求 `window.__kioskSessionAuthorized===true`（线上由扫码触发），健康检测在测试浏览器内临时置 `true` 再调用以验证引擎能跑一局。
  - fps 用 `window.__perfInfo().measuredFps`，开局首帧常为 0，需进入 playing 后连续采样数秒取稳定值；>45 视为正常。
- 结论口径：init OK + playing/active + fps>45 → 正常；否则异常→ 重部署。

## 历次运行
- 2026-11-12 09:56（首次自动运行，晚于计划 09:00）：正常。分享码 UTLU3GBTEL，HTTP 200、CDP 进入 playing、fps≈60。未重部署。
- 2026-11-12 10:20（第二次自动运行，10:20 触发）：正常。分享码 UTLU3GBTEL，HTTP 200/276KB；CDP 暖态复测就绪 1.04s、playing/59.9fps/tier high/hasSrc=7、主线程无阻塞、0 报错/0 异常/0 响应≥400。首次冷加载曾现 19.36s 就绪+8 个 ERR_ABORTED(Media)，经诊断确认为「全新浏览器配置 SW 179 条资源首次预缓存预热」+「headless 视频自动播放中止」的环境伪影，非代码回归（暖态即 1.04s）。未重部署。
- 2026-11-12 11:18（第三次自动运行）：正常，未重部署。分享码 UTLU3GBTEL；线上 sw.js CACHE=`stwx-hz-20261112-restore-v37` 与本地一致；curl HTTP 200 + 正常 index.html。全新 Chrome 共 4 次冷启动：3 次健康（就绪 5.8~6.8s、0 报错、playing@60fps）；1 次遇平台网关抖动（就绪 85.5s、HTTP2 协议错误 + 1 个 502、module fetch fail 被 v33 内联兜底自愈），但最终仍 playing@59.9fps、0 代码报错、selfheal_log 无新增 → 判定为网关瞬时抖动非代码回归。代码版本 restore-v37 与线上一致，未改动 game.js/runtime。现场链接 `https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=hz01`。经验：冷启动偶发卡顿多为网关侧，勿盲目重发（重发仅换 sharecode 不修网关）。
- 2026-11-13 09:38（第四次自动运行）：正常，未重部署。分享码 UTLU3GBTEL 不变；curl HTTP 200 + 正常 index.html(350KB)；线上 sw.js `CACHE='stwx-hz-main'` 与真实权威发布副本 `hangzhou_web_deploy_20261101/sw.js` 完全一致（diff 退出码 0）。全新 headless Chrome（直连 `--no-proxy-server`）CDP：冷启动就绪 **4.3s**、主线程无阻塞、`scene=playing`、avgFps **59.8**（20 帧 56.4~60）、0 响应≥400、0 报错、`sx_selfheal_log` 无新增；仅 3 个 mp4 `ERR_ABORTED`（headless 自动播放中止伪影）。判健康。现场链接 `https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=hz01`。
  - 修正点：本自动化指令把「权威源」标为 `hangzhou_web_deploy`，但该目录已废弃（11-11 前，CACHE 仍是旧 bump 风格 `stwx-hz-20261111-staticlogo-v32`，与线上差 115 行）。真实权威/发布副本是 `hangzhou_web_deploy_20261101`（CACHE 永久固定 `stwx-hz-main`，与线上一致）。建议改自动化指令的「权威源」路径，否则按字面比对会误判漂移。
- 2026-11-13 09:53（第五次自动运行）：正常，未重部署。分享码 UTLU3GBTEL 不变；curl HTTP 200 + 正常 index.html(350KB) 无 403；线上 sw.js `CACHE='stwx-hz-main'` 与 `hangzhou_web_deploy_20261101/sw.js` 完全一致（diff 0）。全新 headless（直连 `--no-proxy-server`，因 54461 代理不可用）CDP：冷启动就绪 **4.2s**、主线程无阻塞、scene=playing、avgFps **59.2**（56.4~60）、0 响应≥400、0 报错、selfheal_log 无新增；仅 3 个 mp4 `ERR_ABORTED`（环境伪影）。判健康。现网 CACHE 名 `stwx-hz-main` 即永久固定名，指令头 `stwx-hz-20261112-restore-v37` 为内容版本标签、非漂移。
- 2026-11-13 13:55（第六次自动运行，6 小时轮询近似调度）：正常，未重部署。分享码 UTLU3GBTEL 不变；curl HTTP 200 + 正常 index.html(357KB) 无 403；线上 sw.js `CACHE='stwx-hz-main'` 与 `hangzhou_web_deploy_20261101/sw.js` 完全一致（diff 0）。全新 headless（直连 `--no-proxy-server`）CDP：冷启动就绪 **4.0s**、主线程无阻塞、scene=playing、avgFps **59.7**（55.4~60）、响应≥400 仅 1(favicon.ico 404)、0 报错、selfheal_log 无新增；失败请求 4 个全为 mp4 `ERR_ABORTED`（环境伪影）。判健康。
- 2026-11-13 16:00（第七次自动运行，6 小时轮询）：健康，未重部署。分享码 UTLU3GBTEL 不变；curl HTTP 200+357KB 正常 index.html 无 403；线上 sw.js `CACHE='stwx-hz-main'` 与基线逐字节 md5 一致（sw `1a2c4dd5…`、index `e0543b1a…`）。全新 headless(`--no-proxy-server`) CDP：冷启动就绪 **4.3s**、主线程阻塞 0、scene=playing、avgFps **58.7**、0 响应≥400/0 报错/selfheal 0；5 个 mp4 `ERR_ABORTED` 环境伪影。榜单巡检 `DAILY LB CHECK FAIL (8/9)`：唯一 FAIL 是断言「原临界区 1003→999→999 不再反升」要求 `[999,1007]` 段内 ≥3 真实账号、当前仅 2 个（均显示真实分无钳制）→ 数据脆弱断言误报，非回归；其余 8 项全 PASS。半局排查 `kiosk_events` 当天 `HAVING count<>2` 返回 1 行（`4ew805gusdw7crj1` 仅 scan_confirmed，疑似扫码未结算/中途离场），非服务回归。结论：运行时与发布副本均健康，未重部署；建议放宽该脆弱断言消除误报。
- 2026-11-13 16:13（第八次自动运行，6 小时轮询）：健康，未重部署。分享码 UTLU3GBTEL 不变；curl HTTP 200+357KB、sw CACHE=`stwx-hz-main`、线上 index/sw 与基线逐字节 md5 一致（e0543b1a…/1a2c4dd5…）。全新 headless(`--no-proxy-server`) CDP：冷启动就绪 **4.4s**、主线程阻塞 0、scene=playing、avgFps **58.8**、0 响应≥400/0 报错/selfheal 0；2 个 mp4 `ERR_ABORTED` 伪影。榜单巡检复测两次均 `FAIL (8/9)`：唯一 FAIL 仍是同一数据脆弱断言（[999,1007] 段仅 2 真实账号，误报）；其余 8 项 + 10/11 榜单子断言全 PASS。半局排查当天 `HAVING count<>2` 仍只 1 行（`4ew805gusdw7crj1` 仅 scan_confirmed，用户扫码未结算）。**index/sw 与基线逐字节一致＝无代码/文件回归 → 判误报，不重部署、不清缓存、不 bump CACHE、第 5 步只读未改文件/库。** 建议放宽 `_lb_restore_unit_test.js` 该断言。
- 2026-11-13 16:08（用户改调度）：原「每 6 小时轮询」改为**每天 09:00 / 15:00 / 21:00 三次定点**。因平台 rrule 校验器只接受单个 `BYHOUR` 整数、不支持多值列表，故拆分为三条自动化：09:00=`5c9a710e-de0f-4a7a-8aab-1ad8eab56162`（原，rrule 改 `FREQ=DAILY;BYHOUR=9;BYMINUTE=0`）、15:00=`5906aa32-f59e-4f28-84b1-97ad04da40ae`、21:00=`9cc9779c-4eff-4e1f-915a-85360b721efa`，三者 prompt 相同（仅负责班次说明不同），均 ACTIVE、cwd 同。本文件第 107 行「rrule 仍 FREQ=HOURLY;INTERVAL=6」已作废。

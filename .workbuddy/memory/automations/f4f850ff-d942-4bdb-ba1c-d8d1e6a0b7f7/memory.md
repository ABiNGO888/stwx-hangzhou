# 自动化执行记录：杭州大屏网页版 21:00 健康检查（f4f850ff）

## 2026-11-13 21:00 运行 — 健康，未重部署
- 分享码 UTLU3GBTEL（不变）；现场链接 `https://stwx-hangzhou.app.workbuddy.host/?sharecode=UTLU3GBTEL&kiosk=hz01`。
- 代理 env 为空 → headless Chrome 用 `--no-proxy-server`。
- 步骤1/2：index.html 与 sw.js 线上 md5 均 == 权威基线 `hangzhou_web_deploy_20261101`（index e0543b1a / sw 1a2c4dd5），CACHE 固定 stwx-hz-main、未 bump；HTTP 200、无 403。
- 步骤3/4：CDP 冷启动就绪 2.8s、主线程无阻塞、scene=playing、avgFps 59.6、零响应≥400、零报错、sx_selfheal_log 空；3 个 mp4 ERR_ABORTED 伪影（<10）。
- 步骤5a：DAILY LB CHECK FAIL (8/9) — 复测一致；唯一 FAIL＝已知数据脆弱断言误报（[999,1007] 段仅 2 真实账号，非回归）。其余 8 项全 PASS（含两个 md5 一致、真实分=total、虚拟号≥500 递减、零断崖、名次不变、腾讯云榜单可达、A2 数据面 401）。判定不重部署、不 bump。
- 步骤5c：当天半局 3 条（仅 scan_confirmed）：4ew805gusdw7crj1（全天持续）、el661a4coajs4pbk、ge1gv6lbo7b2r77z（均晚间新增）。非服务回归；未改库/未删数据。
- 动作：仅追加今日 memory 日志；未重部署、未清缓存、未 bump CACHE、未改断言脚本（第5步只读）。

## 判读备忘（沿用 16:00/16:13 同班结论）
- LB 巡检「原临界区 1003→999→999 不再反升」FAIL 为数据脆弱断言，每次必现，非真实回归；消除须改 `_lb_restore_unit_test.js`（段内账号<3 时跳过），但属非紧急、不在健康巡检内自动改。
- 半局「扫码未结算」= 用户扫码后未完局/离场，或当下正在进行的对局；非 SW 自动重载事故（无批量中断时序）。
- 真正异常（需重部署）信号：index/sw md5 与基线不符、CACHE 被 bump、主线程阻塞、就绪>60s、无法开局、fps<30、失败请求>10、或 LB 巡检里**除该误报项外的真实断言** FAIL。

# offline_session 重传提醒（自动化）

## 执行历史

### 2026-10-13 09:00 (首次运行)
- 任务：提醒用户现场二维码失效根因 = TCB 跑旧版 offline_session（expiresIn 仅 600s），需重传 v23 全量版。
- 已核对源码：
  - `cloudfunctions/offline_session/index.js` = v23/v24 全量版，`SESSION_TTL_MS = 6*60*60*1000` → expiresIn 应为 21600（6 小时）；含滚动续期、固定备用码、version 诊断接口。
  - `node --check` 通过（SYNTAX_OK）。
  - `package.json` 已声明 `wx-server-sdk ~2.6.3`。
- 结论：源码已修好，用户只需在微信开发者工具手动重传部署；重传后线上 POST /api/offline/session 返回 expiresIn 应变 21600。
- 状态：仅提醒，未代传（代传需微信开发者工具 IDE 运行 + CLI 端口，属用户手动操作）。

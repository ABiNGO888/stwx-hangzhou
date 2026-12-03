# 自动化执行记忆：杭州店3.0 独立站点发布

## 2026-11-28 17:27 (GMT+8)
- 首次执行，无历史记录。目标：把当前目录作为全新独立 app 发布，不得复用/覆盖任何现有现场 app。
- 发布前检查：目录内无 `.genie`、`applications.yaml`、`project.config.json` / `app.json` / `package.json`，仅有 index.html，属纯静态站点。
- 关键约束：部署工具强制要求 `domainPrefix`；按用户参数省略会直接报错（domainPrefix is required when action is "deploy"）。无人值守默认策略：使用全新未用 slug `hangzhou-dian3-20261128`，未传 `appId`。
- 结果：发布成功，`verified=true`，`deployedAs=web-page`，分享链接 `https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR`，appId `wbapp_W2fxasgrPOM1FmnfKxJl44`。
- 冲突检查：未复用已有 app；域名不属于 stwx-hangzhou / wbapp-1lm2p8sprfx58zvscs6iu5 / jiulong-baishe-demo。
- 完整返回已写入当前目录 `_deploy_result.json`（error 为 null）。未修改任何游戏代码、未查云、未发邮件。
- 后续注意：此目录现在已有 `.wbapp_W2fxasgrPOM1FmnfKxJl44.genie` 记录；再次从同一目录部署会覆盖同一 app，若仍需独立新链接，需换新目录并确认无绑定标记。

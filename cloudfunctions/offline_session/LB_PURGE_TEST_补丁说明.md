# 精确清除榜单测试号接口（LB-PURGE-TEST，2026-11-27 备好，未部署）

## 目的
物理删除微信云 `kiosk_leaderboard`（或降级 `offline_sessions`）集合里**名字含「杭州店2.0测试」的 20 条历史测试记录**，
严格保留 480 位真实玩家。**不使用 `lb_reset`**——那会删掉全部 `_lb` 行，连真实玩家一起清空。

## 为什么需要部署
本机没有 cloudbase/tcb CLI、没有微信云凭证、没有微信开发者工具，无法直接操作微信云数据库，
也无法把新接口发布到线上。部署需你在微信开发者工具里右键 `cloudfunctions/offline_session` →「上传并部署」。

## 第 1 步：在 `index.js` 的 `handleLbReset` 函数之后插入

```js
// [LB-PURGE-TEST 2026-11-27] 精确清除测试号：只删名字含「杭州店2.0测试」的榜单行，
//   绝不触碰真实玩家。默认 dry-run；确认后带 confirm:true 才真删。
async function handleLbPurgeTest(body) {
  if (String((body && body.key) || '') !== ADMIN_KEY) return { ok: false, error: 'BAD_KEY' };
  var store = await resolveLbStore();
  var all = await lbFetchAll(store);
  var victims = all.filter(function (d) {
    return String(d.name || '').indexOf('杭州店2.0测试') >= 0;
  });
  var preview = victims.map(function (d) {
    return { id: String(d._id), name: d.name, total: Math.max(0, Math.round(Number(d.total) || 0)) };
  });
  preview.sort(function (a, b) { return b.total - a.total; });
  if (!body || body.confirm !== true) {
    return { ok: true, dryRun: true, store: store, matched: preview.length,
             rows: preview, hint: '核对无误后加 confirm:true 重发即真删' };
  }
  var removed = 0, failed = 0;
  for (var i = 0; i < victims.length; i++) {
    try { await db.collection(store).doc(victims[i]._id).remove(); removed++; }
    catch (e) { failed++; }
  }
  return { ok: true, dryRun: false, store: store, matched: preview.length,
           removed: removed, failed: failed };
}
```

## 第 2 步：在直调入口（约 1024 行 admin 分支后）加

```js
if (event.action === 'lb_purge_test') return await handleLbPurgeTest(event);
```

## 第 3 步：在 HTTP 网关入口 `lb_reset` 分支附近（约 1156 行）加

```js
if (body.action === 'lb_purge_test') {
  var lpt = await handleLbPurgeTest(body);
  return { statusCode: lpt.ok ? 200 : 403, headers: jsonHeaders, body: JSON.stringify(lpt) };
}
```

## 部署后调用（ADMIN_KEY 用项目现有值，勿写入公开仓库）

```bash
# 预览（不删除）
curl -sS -X POST "https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session" \
  -H "Content-Type: application/json" \
  -d '{"action":"lb_purge_test","key":"<ADMIN_KEY>"}'

# 确认删除
curl -sS -X POST "https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session" \
  -H "Content-Type: application/json" \
  -d '{"action":"lb_purge_test","key":"<ADMIN_KEY>","confirm":true}'
```

## 验收
- 预览应返回 `matched:20`（分数 12345×3 / 6500 / 6200×2 … 3848）。
- 删除后 `leaderboard_top` 真实玩家仍 480 条、榜首小林 9065 不变。
- 现场大屏无需重载：展示层 `LB-TEST-FILTER` 已剔除，`LB-NO-FILL` 已禁补位。

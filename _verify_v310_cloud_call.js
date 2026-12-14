/**
 * v310 验收：云调用「调用点级」兜底
 *
 * 现场依据（2026-12-14 11:38）：暂停面板「保存 → 回首页」后红字 + [jank] 间隔帧 2615ms scene=menu。
 *   路径：setScene('menu') → resyncGiftFromCloudThrottled → initGiftFromCloud
 *        → wx.cloud.callFunction({name:'account',action:'get'})  ← v309 没兜这条
 */
const fs = require('fs');
const vm = require('vm');

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass += 1; }
  else { fail += 1; failures.push(name + (extra ? ' :: ' + extra : '')); }
  console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (cond || !extra ? '' : ' :: ' + extra));
}

const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

// ── 抽取函数体（括号配平） ────────────────────────────────────────────────────
function extractFn(src, header) {
  const start = src.indexOf(header);
  if (start < 0) return null;
  const braceStart = src.indexOf('{', start);
  let depth = 0, i = braceStart;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') { depth -= 1; if (depth === 0) { i += 1; break; } }
  }
  return src.slice(start, i);
}

console.log('=== A. 结构 ===');
ok('A1 core 有 safeCloudCall 定义', /function safeCloudCall\(opts\)/.test(core));
ok('A2 core 17 处调用点全部改走 safeCloudCall', (core.match(/safeCloudCall\(\{/g) || []).length === 17,
  'count=' + (core.match(/safeCloudCall\(\{/g) || []).length);
ok('A3 core 无残留 wx.cloud.callFunction({ 调用', (core.match(/wx\.cloud\.callFunction\(\{/g) || []).length === 0);
ok('A4 game.js 有 safeCloudCall 定义', /function safeCloudCall\(opts\)/.test(game));
ok('A5 game.js 5 处调用点全部改走 safeCloudCall', (game.match(/safeCloudCall\(\{/g) || []).length === 5,
  'count=' + (game.match(/safeCloudCall\(\{/g) || []).length);
ok('A6 game.js 无残留 wx.cloud.callFunction({ 调用', (game.match(/wx\.cloud\.callFunction\(\{/g) || []).length === 0);

console.log('=== B. 实现要点 ===');
ok('B1 包 success', /wrapKey\('success'\)/.test(core));
ok('B2 包 fail', /wrapKey\('fail'\)/.test(core));
ok('B3 包 complete', /wrapKey\('complete'\)/.test(core));
ok('B4 异常走 reportCaughtError（warn 通道，不进 errorReport）', /reportCaughtError\(tag \+ '\.' \+ k/.test(core));
ok('B5 同步抛错也兜', /catch \(eCallSync\)/.test(core));
ok('B6 同步抛错返回空 thenable（防 ret\.then 崩）', /then: function \(\) \{ return noop; \}, catch: function \(\) \{ return noop; \}/.test(core));
ok('B7 同步抛错仍回调 fail 让调用方继续', /if \(o && typeof o\.fail === 'function'\) o\.fail\(\{ errMsg: 'callFunction threw' \}\)/.test(core));
ok('B8 tag 带 name.action 便于定位', /'cloud\.' \+ String\(o\.name/.test(core));
ok('B9 game.js 侧同样兜底', /catch \(eSync\)/.test(game) && /\[caught\]/.test(game));

console.log('=== C. 行为（假 wx 实跑） ===');
const fnCore = extractFn(core, 'function safeCloudCall(opts)');
ok('C0 抽取到 core 的 safeCloudCall', !!fnCore);
if (fnCore) {
  function makeCtx(fakeCloud) {
    const caught = [];
    const sandbox = {
      reportCaughtError: function (tag, e) { caught.push({ tag: tag, msg: e && e.message }); },
      console: { warn: function () {}, log: function () {} },
      wx: fakeCloud === null ? {} : { cloud: fakeCloud }
    };
    vm.createContext(sandbox);
    vm.runInContext(fnCore + '\nthis.__safe = safeCloudCall;', sandbox);
    return { safe: sandbox.__safe, caught: caught };
  }

  // C1 success 抛错不外泄
  {
    let escaped = false, seenTag = null;
    const ctx = makeCtx({
      callFunction: function (o) { try { o.success({ ok: 1 }); } catch (e) { escaped = true; } return 'RET'; }
    });
    ctx.sandboxCaught = ctx.caught;
    const safe = ctx.safe;
    let ret;
    try { ret = safe({ name: 'account', data: { action: 'get' }, success: function () { throw new Error('boom-success'); } }); }
    catch (e) { escaped = true; }
    ok('C1 success 抛错不外泄', !escaped);
    ok('C2 异常被记为 cloud.account.get.success', ctx.caught.some(function (c) { return c.tag === 'cloud.account.get.success'; }),
      JSON.stringify(ctx.caught));
    ok('C3 原返回值透传', ret === 'RET', String(ret));
  }

  // C4 正常回调仍执行
  {
    let got = null;
    const ctx = makeCtx({ callFunction: function (o) { o.success({ v: 42 }); return 1; } });
    ctx.safe({ name: 'account', data: { action: 'get' }, success: function (r) { got = r; } });
    ok('C4 正常 success 仍执行并拿到数据', got && got.v === 42, JSON.stringify(got));
    ok('C5 无异常时不打 caught', ctx.caught.length === 0);
  }

  // C6 同步抛错降级
  {
    let failCalled = false;
    const ctx = makeCtx({ callFunction: function () { throw new Error('sync-boom'); } });
    let ret;
    try {
      ret = ctx.safe({ name: 'account', data: { action: 'save_progress' }, fail: function () { failCalled = true; } });
    } catch (e) { ok('C6 同步抛错不外泄', false, e.message); }
    ok('C6 同步抛错不外泄', true);
    ok('C7 同步抛错时 fail 被调用（调用方能收尾）', failCalled);
    ok('C8 同步抛错返回 thenable（ret.then 不崩）', ret && typeof ret.then === 'function' && typeof ret.catch === 'function');
    ok('C9 同步抛错记为 .sync', ctx.caught.some(function (c) { return /\.sync$/.test(c.tag); }));
  }

  // C10 fail 抛错也不外泄
  {
    let escaped = false;
    const ctx = makeCtx({ callFunction: function (o) { try { o.fail({ errMsg: 'x' }); } catch (e) { escaped = true; } return 1; } });
    try { ctx.safe({ name: 'leaderboard', data: { action: 'list' }, fail: function () { throw new Error('boom-fail'); } }); }
    catch (e) { escaped = true; }
    ok('C10 fail 抛错不外泄', !escaped);
  }

  // C11 wx.cloud 不存在 → 安全返回
  {
    const ctx = makeCtx(null);
    let threw = false, ret;
    try { ret = ctx.safe({ name: 'account', data: { action: 'get' } }); } catch (e) { threw = true; }
    ok('C11 无 wx.cloud 时安全返回 null', !threw && ret === null, String(ret));
  }

  // C12 无 success 的调用不崩
  {
    const ctx = makeCtx({ callFunction: function () { return 1; } });
    let threw = false;
    try { ctx.safe({ name: 'account', data: { action: 'get' } }); } catch (e) { threw = true; }
    ok('C12 没传 success/fail 也不崩', !threw);
  }
}

console.log('=== D. 不回归 ===');
ok('D1 hardenWxCloudCallbacks 仍在', /function hardenWxCloudCallbacks/.test(core));
ok('D2 v309 的 list 局部兜底仍在', /cloud\.list\.apply/.test(core));
ok('D3 v309 的 defineProperty 强写仍在', /defineProperty\(cloud, 'callFunction'/.test(core) || /eDefineCloud/.test(core));
ok('D4 v307 开放域早退仍在', /devtools 不创建开放数据域/.test(game));
ok('D5 v305c 存档 devtools 旁路仍在', /ok-devtools/.test(core));
ok('D6 v305 存档重试仍在', /payloadForAttempt/.test(core));
ok('D7 角标存在且为版本无关格式', /fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('');
console.log('PASS ' + pass + ' / FAIL ' + fail);
if (fail) { console.log('失败项：'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }

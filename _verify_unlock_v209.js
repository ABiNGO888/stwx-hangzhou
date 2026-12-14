/* [v209 · 2026-12-12] 正式版「购买节气 → 云端核对失败 / reconcile callback timeout」根治验收。
   真因（云端 CLS 已证）：account 云函数的 jieqi_unlock / get 都在 200ms 内成功返回（有 Response 日志），
   但真机 wx.cloud.callFunction 的 success 回调偶发被吞 → 6s 看门狗误判 timeout → 自动对账 → 回调又被吞
   → 「解锁未完成 / 云端核对失败」死结。
   修复：buy / reconcile 的云调用改用「callback + Promise 双通道 + 幂等 finish」，任一通道兑现即结算，
   谁先到用谁，迟到的一路被 settled/done 闸门丢弃 —— 绝不重复扣费、绝不重复解锁。
   本脚本用可控 stub 真跑函数：模拟「success 回调被吞、只有 Promise.then 兑现」，断言仍正确结算。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function extractFn(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return null;
  let i = src.indexOf('{', at), depth = 0, inS = null;
  for (let p = i; p < src.length; p++) {
    const ch = src[p];
    if (inS) { if (ch === '\\') { p++; continue; } if (ch === inS) inS = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { inS = ch; continue; }
    if (ch === '/' && src[p + 1] === '/') { const nl = src.indexOf('\n', p); p = nl < 0 ? src.length : nl; continue; }
    if (ch === '/' && src[p + 1] === '*') { const nc = src.indexOf('*/', p); p = nc < 0 ? src.length : nc + 1; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(at, p + 1); }
  }
  return null;
}
function extractVar(src, re) {
  const out = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!re.test(ln)) continue;
    let body = ln.trim(), guard = 0;
    while (!/;\s*(\/\/.*)?$/.test(body) && i + 1 < lines.length && guard < 14) { i++; body += ' ' + lines[i].trim(); guard++; }
    if (/;\s*(\/\/.*)?$/.test(body)) out.push(body.replace(/;\s*\/\/.*$/, ';'));
  }
  return out;
}

console.log('=== A. 静态指纹：双通道代码确实存在 ===');
ok('buy 有 handleBuyOk/handleBuyFail 局部幂等 handler', /var handleBuyOk = function\(res\)[\s\S]{0,80}if \(settled\) return;/.test(core) && /var handleBuyFail = function\(err\)[\s\S]{0,80}if \(settled\) return;/.test(core), '');
ok('buy 的 callFunction 回调改用 handler', /success: handleBuyOk,\s*fail: handleBuyFail,/.test(core), '');
ok('buy 的 Promise 兜底通道存在', /buyCallRet && typeof buyCallRet\.then === 'function'[\s\S]{0,60}buyCallRet\.then\(handleBuyOk, handleBuyFail\)/.test(core), '');
ok('reconcile 有 handleRecOk/handleRecFail 局部幂等 handler', /var handleRecOk = function \(res\)[\s\S]{0,60}if \(done\) return;/.test(core) && /var handleRecFail = function \(err\)[\s\S]{0,60}if \(done\) return;/.test(core), '');
ok('reconcile 的 Promise 兜底通道存在', /recCallRet && typeof recCallRet\.then === 'function'[\s\S]{0,60}recCallRet\.then\(handleRecOk, handleRecFail\)/.test(core), '');
ok('两条通道前都保留 settled/done 闸门（幂等不重扣）', /var finish = function\(ok, payload\) \{\s*if \(settled\) return;/.test(core) && /var finish = function \(owned, p\) \{\s*if \(done\) return;/.test(core), '');

console.log('\n=== B. 真跑：success 回调被吞，只有 Promise 兑现 ===');
// 只抽 buy/reconcile 需要的最小函数集；jieqiIsOwned/jieqiMergeOwned 用轻量桩（不抽 core 版），避免覆盖
const FNS = ['jieqiUnlockBuy', 'jieqiUnlockReconcile'];
const parts = FNS.map((n) => extractFn(core, n)).filter(Boolean);
ok('抽到 buy/reconcile 两个函数', parts.length === 2, parts.length + '/2');
const varC = extractVar(core, /^\s*var JIEQI_[A-Z0-9_]*\s*=/);

let ledgerApplied = null;
let ownedLocal = [];       // 桩维护的本地彩色集合
let bank = 30;
let resolveBy = 'promise'; // 'promise' | 'callback' | 'both'
let lastPayload = null;
let callCount = 0;

function makeCtx() {
  return {
    console, Math, Date, Number, JSON, Array, Object, isFinite,
    wx: {
      getStorageSync: () => '',
      setStorageSync: () => {},
      cloud: {
        callFunction: (opts) => {
          callCount++;
          const p = lastPayload;
          const ret = {
            then: function (onOk, onFail) {
              if (resolveBy === 'promise' || resolveBy === 'both') onOk({ result: p });
              return ret;
            }
          };
          if (resolveBy === 'callback') opts.success && opts.success({ result: p });
          if (resolveBy === 'both') opts.success && opts.success({ result: p });
          return ret;
        }
      }
    },
    devFreshMode: () => false,
    giftCloudEnabled: () => true,
    applyCloudLedger: (p) => { ledgerApplied = p; },
    jieqiIsOwned: (t) => ownedLocal.indexOf(t) >= 0,
    jieqiMergeOwned: (arr) => { arr.forEach((t) => { if (ownedLocal.indexOf(t) < 0) ownedLocal.push(t); }); },
    jieqiTermName: (t) => '节气' + t,
    makeOnDemandImageAsset: () => ({ ready: false, image: null }),
    triggerHaptic: () => {},
    GameGlobal: {}
  };
}
// 每个用例全新上下文 + 全量隔离状态
function fresh(payload, mode) {
  lastPayload = payload; resolveBy = mode; callCount = 0; ownedLocal = []; ledgerApplied = null;
  const ctx = makeCtx();
  // [v310] 调用点已改走 safeCloudCall，这里补一个行为一致的仿真实现
ctx.safeCloudCall = function (opts) {
  var o = opts;
  try {
    if (o && typeof o === "object") {
      ['success', 'fail', 'complete'].forEach(function (k) {
        var fn = o[k];
        if (typeof fn !== 'function') return;
        o[k] = function () { try { return fn.apply(this, arguments); } catch (eCb) {} };
      });
    }
  } catch (eW) {}
  try {
    if (ctx.wx && ctx.wx.cloud && typeof ctx.wx.cloud.callFunction === 'function') return ctx.wx.cloud.callFunction(o);
  } catch (eSync) {
    try { if (o && typeof o.fail === 'function') o.fail({ errMsg: 'callFunction threw' }); } catch (eF) {}
  }
  return null;
};
vm.createContext(ctx);
  vm.runInContext(varC.join('\n') + '\n' + parts.join('\n'), ctx);
  return ctx;
}

// B1: buy 成功回包只走 Promise → cb 收到 ok:true，账本/owned 落库
let c1 = fresh({ ok: true, term: 6, mode: 'buy', charged: 10, potatoBank: 20, jieqiOwned: [6] }, 'promise');
vm.runInContext('jieqiUnlockBuy(6, function(okFlag,p){ globalThis.__r = {ok:okFlag, p:p}; })', c1);
let got = c1.__r;
ok('[B1] success 回调被吞、Promise 兑现 → buy 仍结算成功', got && got.ok === true, JSON.stringify(got && got.ok));
ok('[B1] 云端 jieqiOwned 正确合并到本地', JSON.stringify(ownedLocal) === '[6]', JSON.stringify(ownedLocal));
ok('[B1] 权威账本已落库', ledgerApplied && ledgerApplied.potatoBank === 20, JSON.stringify(ledgerApplied && ledgerApplied.potatoBank));

// B2: buy 不足回包只走 Promise → cb 收到 insufficient（不是误报 timeout）
let c2 = fresh({ ok: false, code: 'insufficient', need: 10, potatoBank: 2 }, 'promise');
vm.runInContext('jieqiUnlockBuy(6, function(okFlag,p){ globalThis.__r = {ok:okFlag, p:p}; })', c2);
got = c2.__r;
ok('[B2] 余额不足回包走 Promise → 结算为 insufficient 而非 timeout', got && got.ok === false && got.p && got.p.code === 'insufficient', JSON.stringify(got && got.p && got.p.code));

// B3: reconcile 的 get 只走 Promise → 拿到 jieqiOwned，owned=true
let c3 = fresh({ ok: true, potatoBank: 20, jieqiOwned: [6] }, 'promise');
vm.runInContext('jieqiUnlockReconcile(6, function(owned,p){ globalThis.__r = {owned:owned, p:p}; })', c3);
got = c3.__r;
ok('[B3] 对账 get 回调被吞、Promise 兑现 → owned=true', got && got.owned === true, JSON.stringify(got && got.owned));
ok('[B3] 对账成功后本地点亮', JSON.stringify(ownedLocal) === '[6]', JSON.stringify(ownedLocal));

// B4: 幂等——callback 与 Promise 都兑现，cb 只被调用一次（不重复结算）
let c4 = fresh({ ok: true, term: 6, mode: 'buy', charged: 10, potatoBank: 20, jieqiOwned: [6] }, 'both');
vm.runInContext('jieqiUnlockBuy(6, function(){ globalThis.__cbTimes = (globalThis.__cbTimes||0)+1; })', c4);
ok('[B4] callback+Promise 双通道都兑现 → cb 只结算一次', (c4.__cbTimes || 0) === 1, 'cbTimes=' + (c4.__cbTimes || 0));
ok('[B4] 只发一次云端 buy 请求（无重复扣费）', callCount === 1, 'calls=' + callCount);

// B5: 旧行为不回退——只有 callback 兑现（测试桩老路径）仍正常
let c5 = fresh({ ok: true, term: 6, mode: 'buy', charged: 10, potatoBank: 20, jieqiOwned: [6] }, 'callback');
vm.runInContext('jieqiUnlockBuy(6, function(okFlag,p){ globalThis.__r = {ok:okFlag, p:p}; })', c5);
got = c5.__r;
ok('[B5] 仅 callback 通道兑现（旧环境）仍正常结算', got && got.ok === true, JSON.stringify(got && got.ok));

// ============================================================
// C. [v214] 购买对账死结修复：对账失败不再停「暂不敢重扣」让玩家反复点，
//    改为 reconcile_pending + 后台退避自动只读对账，文案明确不重扣、联网自动核对。
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
console.log('\n=== C. [v214] 对账死结修复静态指纹 ===');

ok('[v214] 对账失败进入 reconcile_pending 状态', /code = 'reconcile_pending'/.test(core) && /code !== 'reconcile_pending'/.test(core));
ok('[v216] 对账失败文案为自然等待语，移除旧机制词「不会重复扣·联网后自动继续核对」',
  /马上就好，正在为你确认/.test(core) && !/不会重复扣 · 联网后自动继续核对/.test(core));
ok('[v214] 旧死结文案「暂不敢重扣」已移除（仅注释可提及）',
  core.split(/\r?\n/).filter((l) => l.indexOf('暂不敢重扣') >= 0 && !/^\s*\/\//.test(l)).length === 0);
ok('[v214] 旧死结文案「扣费结果未知，请点」已移除（仅注释可提及）',
  [core, render].every((s) => s.split(/\r?\n/).filter((l) => l.indexOf('扣费结果未知，请点') >= 0 && !/^\s*\/\//.test(l)).length === 0));

const schedFn = extractFn(core, 'jieqiScheduleAutoReconcile') || '';
ok('[v214] 有后台自动对账调度函数', !!schedFn);
ok('[v214] 退避间隔 1.5s/3s/6s 三次', /\[1500, 3000, 6000\]/.test(schedFn));
ok('[v214] 自动重试只走 jieqiUnlockRetry（只读对账），绝不重发 buy',
  /jieqiUnlockRetry\(/.test(schedFn) && schedFn.indexOf('jieqiUnlockBuy') < 0 && schedFn.indexOf("mode: 'buy'") < 0);
ok('[v214] 自动重试仅在 reconcile_pending 且非 busy 时触发',
  /code !== 'reconcile_pending'/.test(schedFn) && /jieqiUnlockDlg\.busy/.test(schedFn));

const retryFn = extractFn(core, 'jieqiUnlockRetry') || '';
ok('[v214] 每次重试先清旧定时器避免叠加', /cancelRec\(\)/.test(retryFn) && /jieqiCancelReconcileRetry\(\)/.test(retryFn));
ok('[v214] 失败后调度下一次自动重试', /scheduleRec\(term, attempt \+ 1\)/.test(retryFn) && /jieqiUnlockScheduleReconcile\(/.test(retryFn));
ok('[v214] 成功/余额不足/未扣费三条路径都停掉后台重试',
  (retryFn.match(/cancelRec\(\)/g) || []).length >= 4);
ok('[v214] reset 关闭弹窗时清掉自动重试定时器', /function jieqiUnlockReset\(\)\s*\{[\s\S]{0,140}jieqiCancelAutoReconcile\(\)/.test(core));

console.log('\n=== D. [v216] 渲染层文案/按钮（画面无内部机制词/事务按钮）===');
const titleSeg = render.slice(render.indexOf('U.code === \'ad_pending\' ? \'马上就好\''), render.indexOf("cx, C.y + 40"));
ok('[v216] 标题 reconcile_pending 显示「马上就好」', /reconcile_pending' \? '马上就好'/.test(titleSeg));
ok('[v216] 画面移除旧机制文案「不会重复扣·联网后自动核对解锁」',
  !/不会重复扣 · 联网后自动核对解锁/.test(render));
const btnAt = render.lastIndexOf("U.code === 'reconcile_pending'");
const btnEnd = render.indexOf('else if (U.step === 3)', btnAt);
const btnSeg = render.slice(btnAt, btnEnd > 0 ? btnEnd : btnAt + 220);
ok('[v216] 等待态只留「关闭」，无「重试核对/重试解锁」', /关闭/.test(btnSeg) && !/重试核对|重试解锁/.test(btnSeg));
ok('[v230] 角标 v230', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));

console.log('\n=== E. [v214] 真跑：对账 get 失败 → 触发失败分支前提 ===');
// reconcile 的 get 回包 ok:false（模拟云端核对失败）→ cb 拿到 owned=false, p.ok!=true → retry 失败分支
let c6 = fresh({ ok: false, code: 'timeout', errMsg: 'reconcile callback timeout(6s)' }, 'promise');
vm.runInContext('jieqiUnlockReconcile(6, function(owned,p){ globalThis.__r = {owned:owned, p:p}; })', c6);
got = c6.__r;
ok('[v214] 对账失败 cb 收到 owned=false 且 p.ok!=true（会进 reconcile_pending）',
  got && got.owned === false && got.p && got.p.ok !== true, JSON.stringify(got && got.p && got.p.code));

console.log('\n=== 结果：' + pass + ' PASS, ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

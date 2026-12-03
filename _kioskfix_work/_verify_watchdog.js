// 验证 v97 三处看门狗：云调用永不回调时，state 能自动解锁，重扫可恢复（无需退出微信）
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const gateCode = fs.readFileSync(path.join(__dirname, 'gate.iife.js'), 'utf8');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}

function makeEnv(callBehavior) {
  const timers = [];
  let nextId = 1;
  const storage = {};
  const calls = [];
  let showCb = null;
  const sandbox = {
    console: { warn() {}, log() {}, error() {} },
    Math, Date, Number, String, Object, JSON, RegExp, Array, isFinite, parseInt,
    setTimeout(fn, ms) { timers.push({ id: nextId, fn, ms }); return nextId++; },
    clearTimeout(id) { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    GameGlobal: {},
    wx: {
      getSystemInfoSync() { return { windowWidth: 540, windowHeight: 960 }; },
      cloud: {
        init() {},
        callFunction(arg) {
          calls.push(arg.data && arg.data.action);
          if (callBehavior) callBehavior(arg, sandbox);
        }
      },
      createImage() { return { set src(v) {}, width: 760, height: 1352 }; },
      createUserInfoButton() { return { show() {}, onTap(cb) { sandbox.__tapCb = cb; }, destroy() {} }; },
      getStorageSync(k) { return storage[k]; },
      setStorageSync(k, v) { storage[k] = v; },
      removeStorageSync(k) { delete storage[k]; },
      getLaunchOptionsSync() { return { query: {} }; },
      onShow(cb) { showCb = cb; }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.gateExposed = null;
  vm.createContext(sandbox);
  // 追加导出：把内部 begin 也暴露出来，便于模拟扫码进入
  vm.runInContext(gateCode + '\n;gateExposed = __hzKioskGate; gateExposed.__begin = gateExposed.beginForTest;', sandbox);
  const gate = sandbox.gateExposed;
  function advance(ms) {
    const due = timers.slice().filter(t => t.ms <= ms);
    due.forEach(t => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); t.fn(); });
    return due.length;
  }
  return { G: gate, calls, advance, sandbox, getShowCb: () => showCb };
}

console.log('=== v97 看门狗 mock 验收 ===\n');

console.log('[1] 专属码：validate_kiosk 永不回调 → 12s 解锁为 error，重扫可恢复');
{
  const e = makeEnv(function () { /* 永不回调 */ });
  e.G.__begin({ query: { scene: 'hz1_abcdefgh1234' } });
  ok(e.G.debugState() === 'checking', '初始进入 checking', e.G.debugState());
  e.advance(12000);
  ok(e.G.debugState() === 'error', '12s 看门狗解锁为 error', e.G.debugState());
  const before = e.calls.filter(c => c === 'validate_kiosk').length;
  e.G.__begin({ query: { scene: 'hz1_abcdefgh1234' } });
  const after = e.calls.filter(c => c === 'validate_kiosk').length;
  ok(after === before + 1, '重扫重新发起 validate_kiosk（无需退出微信）', before + '->' + after);
}

console.log('[2] 固定码：kiosk_resolve 永不回调 → 12s 解锁为 error');
{
  const e = makeEnv(function () { /* 永不回调 */ });
  e.G.__begin({ query: { scene: 'kzf_hz01' } });
  ok(e.G.debugState() === 'checking', '固定码初始 checking', e.G.debugState());
  ok(e.calls.indexOf('kiosk_resolve') >= 0, '调用了 kiosk_resolve');
  e.advance(12000);
  ok(e.G.debugState() === 'error', '12s 看门狗解锁为 error', e.G.debugState());
}

console.log('[3] confirm_start 永不回调 → requestInFlight 解锁，state 回 ready 可重试');
{
  const e = makeEnv(function (arg) {
    if (arg.data.action === 'validate_kiosk') {
      arg.success({ result: { ok: true, valid: true, status: 'pending', sessionId: 'abcdefgh1234' } });
    }
    // confirm_start 永不回调
  });
  e.G.__begin({ query: { scene: 'hz1_abcdefgh1234' } });
  ok(e.G.debugState() === 'ready', 'validate 成功后 ready', e.G.debugState());
  // 预置真实资料，使 confirm() 直接走 doConfirmWithProfile
  e.sandbox.wx.getStorageSync = function (k) {
    if (k === 'super_tongue_axi_v58_player_profile') return {
      nickName: '测试玩家', avatarUrl: 'https://example.com/a.png',
      __auth: true, __guest: false, __kioskVerifiedVersion: 89
    };
  };
  e.G.confirm();
  ok(e.calls.indexOf('confirm_start') >= 0, '调用了 confirm_start', e.G.debugState());
  ok(e.G.debugState() === 'sending', '进入 sending', e.G.debugState());
  e.advance(12000);
  ok(e.G.debugState() === 'ready', '12s 看门狗解锁回 ready', e.G.debugState());
  // 重试应能再次发起 confirm_start
  const before = e.calls.filter(c => c === 'confirm_start').length;
  e.G.confirm();
  const after = e.calls.filter(c => c === 'confirm_start').length;
  ok(after === before + 1, '解锁后可点 PLAY 重试（无需退出微信）', before + '->' + after);
}

console.log('[4] 正常路径：云调用正常回调不受看门狗影响');
{
  const e = makeEnv(function (arg) {
    if (arg.data.action === 'validate_kiosk') {
      arg.success({ result: { ok: true, valid: true, status: 'pending', sessionId: 'abcdefgh1234' } });
    }
  });
  e.G.__begin({ query: { scene: 'hz1_abcdefgh1234' } });
  ok(e.G.debugState() === 'ready', '正常进入 ready', e.G.debugState());
  e.advance(12000); // 快进后看门狗应已被 clearTimeout，不再改变状态
  ok(e.G.debugState() === 'ready', '看门狗已清除，状态稳定', e.G.debugState());
}

console.log('\n结果: PASS=' + pass + ' FAIL=' + fail);
process.exit(fail ? 1 : 0);

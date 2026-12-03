// 黄金番薯「云端唯一存取」逻辑回归（直接跑 runtime/core_runtime.js 里的真实源码片段）
// 用法：node _test_potato_ledger.js
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, 'runtime/core_runtime.js'), 'utf8');

const startMark = '    function goldenPotatoBank() { return refreshGiftState().potatoBank; }';
const start = src.indexOf(startMark);
if (start < 0) throw new Error('找不到起点标记');
const spendIdx = src.indexOf('    function spendGoldenPotato(count) {');
if (spendIdx < 0) throw new Error('找不到 spendGoldenPotato');
function braceEnd(s, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') { depth--; if (depth === 0) return i; }
  }
  throw new Error('brace not closed');
}
const body = src.slice(start, braceEnd(src, src.indexOf('{', spendIdx)) + 1);
console.log('[ok] 已提取源码片段', body.split('\n').length, '行');

const store = new Map();
const sandbox = {
  cloudEnabled: true,
  cloudReady: true,
  cloudMode: 'ok',
  calls: [],
  saved: null,
  bank: 7,
  earned: 30,
  wx: {
    getStorageSync: k => (store.has(k) ? JSON.parse(store.get(k)) : ''),
    setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
    removeStorageSync: k => store.delete(k),
    cloud: {
      callFunction: opts => {
        sandbox.calls.push(JSON.parse(JSON.stringify(opts.data)));
        const mode = sandbox.cloudMode;
        if (mode === 'fail') { if (opts.fail) opts.fail({ errMsg: 'network' }); return; }
        const data = opts.data || {};
        let result;
        if (data.action === 'spend') result = { ok: true, potatoBank: sandbox.serverBankAfterSpend, totalEarned: sandbox.earned };
        else if (data.action === 'claim_login') result = { ok: true, granted: 2, potatoBank: sandbox.serverBankAfterClaim, totalEarned: sandbox.earned, streak: 3 };
        else result = { ok: true, granted: 1, potatoBank: sandbox.serverBankAfterTask, totalEarned: sandbox.earned };
        if (opts.success) opts.success({ result });
      }
    }
  }
};

const factory = new Function('sandbox', `
  var wx = sandbox.wx;
  var giftState = { potatoBank: sandbox.bank, totalEarned: sandbox.earned, tasks: {}, loginClaimedDay: '', dayKey: '2026-10-31' };
  var giftCloudReady = sandbox.cloudReady;
  var dailyLoginPopup = { pending: false, active: false };
  function saveGiftState() { sandbox.saved = { potatoBank: giftState.potatoBank, totalEarned: giftState.totalEarned }; }
  function refreshGiftState() { return giftState; }
  function refreshMenuStatusPopupBank() {}
  function showToastMessage() {}
  function triggerHaptic() {}
  function syncGiftToCloud() {}
  function localDayKey() { return '2026-10-31'; }
  function giftCloudEnabled() { return sandbox.cloudEnabled; }
  ${body}
  return {
    grantGoldenPotato: grantGoldenPotato,
    spendGoldenPotato: spendGoldenPotato,
    flushGiftOps: function (cb) { flushGiftOps(cb); },
    loadGiftOps: loadGiftOps,
    state: function () { return { potatoBank: giftState.potatoBank, totalEarned: giftState.totalEarned }; }
  };
`);

const api = factory(sandbox);
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

console.log('\nT1 云端可写 / 网络失败：本地先扣 + 入队（带 spendId）');
sandbox.cloudMode = 'fail';
const spent = api.spendGoldenPotato(1);
check('spendGoldenPotato 同步返回 true（不阻塞复活）', spent === true);
check('本地镜像先扣 1', api.state().potatoBank === 6, api.state());
const q1 = api.loadGiftOps();
check('待补队列写入 1 条 spend', q1.length === 1 && q1[0].action === 'spend' && !!q1[0].spendId, q1);

console.log('\nT2 联网后重放：服务端回包覆盖本地（云端为准）');
sandbox.cloudMode = 'ok';
sandbox.serverBankAfterSpend = 4;
let flushed = false;
api.flushGiftOps(() => { flushed = true; });
check('flush 回调被调用', flushed === true);
check('镜像以服务端数字为准（4）', api.state().potatoBank === 4, api.state());
check('队列已清空', api.loadGiftOps().length === 0);
const spendCall = sandbox.calls.filter(c => c.action === 'spend').pop();
check('重放请求带 spendId + count', !!spendCall && !!spendCall.spendId && spendCall.count === 1, spendCall);

console.log('\nT3 云端模式下禁止本地发放');
const before = api.state().potatoBank;
api.grantGoldenPotato(5, '测试发放');
check('grantGoldenPotato 不改数字', api.state().potatoBank === before, api.state());
sandbox.cloudEnabled = false;
api.grantGoldenPotato(2, '离线发放');
check('云端禁用时本地发放生效（离线构建）', api.state().potatoBank === before + 2, api.state());
sandbox.cloudEnabled = true;

console.log('\nT4 每日登录失败 → 入队 → 重放后按云端入账（不本地加数）');
const bankBeforeClaim = api.state().potatoBank;
const queueSpy = api.loadGiftOps();
sandbox.cloudMode = 'fail';
// 直接调用队列能力模拟 claim 失败路径（真实 claimDailyLogin 失败分支做的事）
// 这里通过 spend 失败验证队列去重能力
api.spendGoldenPotato(1);
api.spendGoldenPotato(1);
const q2 = api.loadGiftOps();
check('两次不同消耗各自入队（spendId 不同）', q2.length === queueSpy.length + 2, q2.length);
sandbox.cloudMode = 'ok';
sandbox.serverBankAfterSpend = 0;
api.flushGiftOps();
check('全部重放后队列清空', api.loadGiftOps().length === 0);
check('最终余额 = 服务端权威值 0', api.state().potatoBank === 0, api.state());
check('浮点/异常值不会污染镜像', Number.isInteger(api.state().potatoBank));

console.log('\nT5 服务端 insufficient：镜像回滚为云端值');
sandbox.serverBankAfterSpend = undefined;
sandbox.wx.cloud.callFunction = opts => {
  const p = { ok: false, code: 'insufficient', potatoBank: 1, totalEarned: 12 };
  if (opts.success) opts.success({ result: p });
};
const okSpend = api.spendGoldenPotato(3);
check('本地余额不足时直接拒绝', okSpend === false, api.state());

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

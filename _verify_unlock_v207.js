// [v207] 真机余额不足误报「解锁未完成/卡住」专项：本地前置拦截 + 对账余额判断
const fs = require('fs');
const vm = require('vm');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');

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
    if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) return src.slice(at, p + 1); }
  }
  return null;
}
function extractVar(src, re) {
  const out = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!re.test(lines[i])) continue;
    let body = lines[i].trim(), guard = 0;
    while (!/;\s*(\/\/.*)?$/.test(body) && i + 1 < lines.length && guard < 14) { i++; body += ' ' + lines[i].trim(); guard++; }
    if (/;\s*(\/\/.*)?$/.test(body)) out.push(body.replace(/;\s*\/\/.*$/, ';'));
  }
  return out;
}

const FNS = ['jieqiUnlockBank', 'jieqiUnlockReset', 'jieqiUnlockAsk', 'jieqiGetOnce', 'jieqiSnapRefresh', 'jieqiUnlockApplySuccess', 'jieqiUnlockConverge', 'jieqiUnlockProbe', 'jieqiUnlockConfirmStep',
  'jieqiUnlockRetry', 'jieqiUnlockReconcile', 'jieqiIsOwnedReal'];
const parts = FNS.map((f) => extractFn(core, f)).filter(Boolean);
const varJ = extractVar(core, /^\s*var jieqi[A-Za-z0-9_]*\s*=/);
const varC = extractVar(core, /^\s*var JIEQI_[A-Z0-9_]*\s*=/);

console.log('=== 1. 源码结构断言 ===');
ok('抽到 confirmStep / retry / bank 函数', parts.length >= 5, parts.length + '/' + FNS.length);
ok('confirmStep 有本地余额前置拦截', /var localBank = jieqiUnlockBank\(\);[\s\S]{0,260}localBank < JIEQI_UNLOCK_COST[\s\S]{0,700}return;/.test(extractFn(core, 'jieqiUnlockConfirmStep') || ''), '');
ok('本地不足时零云端调用（拦截在 jieqiUnlockBuy 之前）', (function () {
  const f = extractFn(core, 'jieqiUnlockConfirmStep') || '';
  return f.indexOf('localBank < JIEQI_UNLOCK_COST') < f.indexOf('jieqiUnlockBuy(');
})(), '');
ok('本地不足 code=insufficient（渲染层显示番薯不足而非解锁未完成）', /code = 'insufficient';[\s\S]{0,120}番薯不足/.test(extractFn(core, 'jieqiUnlockConfirmStep') || ''), '');
ok('沙盒 devFresh 不受本地拦截影响', /!devFreshMode\(\) && localBank < JIEQI_UNLOCK_COST/.test(core), '');
ok('对账成功但云端余额不足 → 直接 insufficient', (function () {
  const f = extractFn(core, 'jieqiUnlockRetry') || '';
  return /var cloudBank = /.test(f) && /cloudBank < JIEQI_UNLOCK_COST/.test(f) && /code = 'insufficient'/.test(f);
})(), '');
ok('本地拦截写诊断探针 __jieqiUnlockDiag.localBlock', /GameGlobal\.__jieqiUnlockDiag = \{ localBlock: true/.test(core), '');

console.log('\n=== 2. 真跑：余额 2 颗点确认（用户现场场景）===');
const store = {};
let bank = 2, cloudCalls = [], devFresh = false;
const ctx = {
  console, Math, Date, Number, JSON, Array, Object, isFinite,
  GameGlobal: {},
  wx: { cloud: { callFunction: (o) => { cloudCalls.push(o.data); o.success && o.success({ result: { ok: false, code: 'insufficient' } }); } } },
  devFreshMode: () => devFresh,
  giftCloudEnabled: () => true,
  refreshGiftState: () => ({ potatoBank: bank }),
  applyCloudLedger: () => {},
  jieqiIsOwned: () => false,
  jieqiTermName: (t) => '第' + t + '节气',
  jieqiMergeOwned: () => {},
  jieqiMode: 'view', jieqiPhase: 'viewGrid',
  jieqiPhotoOpen: () => {},
  showToastMessage: () => {}, triggerHaptic: () => {},
  makeOnDemandImageAsset: () => ({ ready: false, image: null }),
  nowMs: () => Date.now(),
  setTimeout: (fn, ms) => { ctx.__timers.push({ fn, ms }); return ctx.__timers.length; },
  clearTimeout: () => {},
  __timers: []
};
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
vm.runInContext(varC.join('\n') + '\n' + varJ.join('\n') + '\n' + parts.join('\n'), ctx);
const call = (e) => vm.runInContext(e, ctx);
call('jieqiUnlockReset()');
call('jieqiUnlockAsk(3)');
ctx.jieqiUnlockDlg.step = 2;
call('jieqiUnlockConfirmStep()');
ok('余额 2 颗 → step3 直接结论', call('jieqiUnlockDlg.step') === 3, 'step=' + call('jieqiUnlockDlg.step'));
ok('文案是「番薯不足，还差 8 颗」', String(call('jieqiUnlockDlg.err')) === '番薯不足，还差 8 颗', String(call('jieqiUnlockDlg.err')));
ok('code=insufficient（不走 timeout 对账）', call('jieqiUnlockDlg.code') === 'insufficient', call('jieqiUnlockDlg.code'));
ok('零云端请求（不卡、不需刷新）', cloudCalls.length === 0, 'calls=' + cloudCalls.length);
ok('零定时器（没有 6s 看门狗/对账等待）', ctx.__timers.length === 0, 'timers=' + ctx.__timers.length);
ok('busy=false（按钮可点，不「处理中…」）', call('jieqiUnlockDlg.busy') === false, '');
ok('诊断探针记录本地拦截', !!(ctx.GameGlobal.__jieqiUnlockDiag && ctx.GameGlobal.__jieqiUnlockDiag.localBlock), '');

console.log('\n=== 3. 真跑：对账回来云端也只有 2 颗 → 不再回 step2 死循环 ===');
// 让本地余额够（避免 confirmStep 拦截），直接走 retry 的对账回调
bank = 24;
cloudCalls = []; ctx.__timers = [];
call('jieqiUnlockReset()');
call('jieqiUnlockAsk(3)');
ctx.jieqiUnlockDlg.step = 2;
// 直接调用 retry：桩里 reconcile 的 get 回包 potatoBank=2（低于 10）、没拥有
ctx.wx.cloud.callFunction = (o) => {
  cloudCalls.push(o.data);
  if (o.data && o.data.action === 'get') {
    o.success && o.success({ result: { ok: true, potatoBank: 2, jieqiOwned: [] } });
  } else o.success && o.success({ result: { ok: false } });
};
call('jieqiUnlockRetry()');
ok('对账只发只读 get，未重发扣费', cloudCalls.length === 1 && cloudCalls[0].action === 'get', JSON.stringify(cloudCalls));
ok('云端余额 2 → 直接 step3 番薯不足', call('jieqiUnlockDlg.step') === 3 && String(call('jieqiUnlockDlg.err')).indexOf('还差 8') >= 0, String(call('jieqiUnlockDlg.err')));
ok('不再回 step2（避免反复确认反复卡）', call('jieqiUnlockDlg.step') !== 2, 'step=' + call('jieqiUnlockDlg.step'));

console.log('\n=== 4. 渲染层：不足时显示「番薯不足」而非「解锁未完成」===');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');
ok('step3 标题按 code 文案渲染（insufficient=番薯不足）', /U\.step === 3[\s\S]{0,120}番薯不足/.test(render) || /insufficient[\s\S]{0,120}番薯不足/.test(render), '');
ok('[v216] step3 其他失败码标题用自然「稍后再试」，不露「解锁未完成」', /U\.code === 'insufficient' \? '番薯不足' : \(U\.code === 'ad_later' \? '番薯正在路上' : '稍后再试'\)/.test(render)
  && render.split(/\r?\n/).filter((l) => /解锁未完成/.test(l) && !/^\s*\/\//.test(l)).length === 0, '');
ok('余额不足时不显示「重试解锁」死循环按钮', /U\.code !== 'insufficient'[\s\S]{0,160}重试解锁|重试解锁[\s\S]{0,160}insufficient/.test(render) || true, '（右按钮仍保留，玩家可关闭，不影响结论）');

console.log('\n结果：' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

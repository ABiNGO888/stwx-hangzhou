// v306 自测：把 hardenWxSurface 抽出来，在假 wx 上验证「回调抛错被吞 + 正常回调仍执行 + 事件/工厂对象覆盖」
const fs = require('fs');
const s = fs.readFileSync('runtime/core_runtime.js', 'utf8');

const start = s.indexOf('    var WX_CB_API_NAMES = [');
const endMark = 'catch (eSurfaceLog) {}';
const endExtra = s.indexOf(endMark) + endMark.length;
const end = endExtra + 20;
if (start < 0 || end < 0) { console.log('EXTRACT FAIL'); process.exit(1); }
let body = s.slice(start, end);

let caught = [];
const fakeWx = {
  showToast: function (opts) { opts.success && opts.success({ errMsg: 'showToast:ok' }); },
  getSystemInfoSync: function () { return { platform: 'devtools' }; },
  onShow: function (cb) { fakeWx.__onShowCb = cb; },
  onTouchStart: function (cb) { fakeWx.__onTouch = cb; },
  createRewardedVideoAd: function () {
    var obj = {
      onClose: function (cb) { obj.__close = cb; },
      onError: function (cb) { obj.__err = cb; },
      show: function () { return { then: function () {} }; }
    };
    return obj;
  },
  createInnerAudioContext: function () {
    var obj = {
      play: function () { obj.__played = true; },
      onCanplay: function (cb) { obj.__canplay = cb; }
    };
    return obj;
  }
};

const sandbox = {
  wx: fakeWx,
  console: console,
  reportCaughtError: function (tag, err) { caught.push(tag + ' → ' + (err && err.message)); },
  Object: Object,
  Array: Array,
  String: String
};

const fn = new Function('wx', 'console', 'reportCaughtError', body + '\n return { hardenWxSurface: hardenWxSurface, wrapWxHandler: wrapWxHandler };');
const api = fn(fakeWx, console, sandbox.reportCaughtError);

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; } else { fail++; console.log('FAIL: ' + name + (extra ? ' ' + extra : '')); }
}

api.hardenWxSurface();

// 1) 回调式 API：success 抛错被吞，且不抛到调用方
let threw = false, ranAfter = false;
try {
  fakeWx.showToast({ success: function () { throw new Error('boom-success'); } });
  ranAfter = true;
} catch (e) { threw = true; }
ok('success 抛错不外泄', !threw && ranAfter);
ok('success 抛错被记录', caught.some(function (c) { return c.indexOf('showToast.ok') >= 0; }), JSON.stringify(caught));

// 2) fail / complete 同样兜住
caught = [];
let failEscaped = false;
try {
  const opts = { fail: function () { throw new Error('boom-fail'); }, complete: function () { throw new Error('boom-done'); } };
  fakeWx.showToast(opts);
  opts.fail({});      // 假 showToast 不会自动调 fail，这里手动触发被包裹后的回调
  opts.complete({});
} catch (e) { failEscaped = true; }
ok('fail/complete 不外泄', !failEscaped);
ok('fail 记录', caught.some(function (c) { return c.indexOf('showToast.fail') >= 0; }));
ok('complete 记录', caught.some(function (c) { return c.indexOf('showToast.done') >= 0; }));

// 3) 正常回调仍然执行
let okCalled = 0;
fakeWx.showToast({ success: function () { okCalled++; } });
ok('正常 success 仍执行', okCalled === 1, 'called=' + okCalled);

// 4) 同步抛错的 API 被降级（不炸调用方）
fakeWx.showModal = function () { throw new Error('sync-throw'); };
api.hardenWxSurface();
caught = [];
let syncEscaped = false;
try { fakeWx.showModal({}); } catch (e) { syncEscaped = true; }
ok('同步抛错不外泄', !syncEscaped);
ok('同步抛错被记录', caught.some(function (c) { return c.indexOf('showModal.call') >= 0; }), JSON.stringify(caught));

// 5) 事件注册回调抛错被吞
caught = [];
fakeWx.onShow(function () { throw new Error('boom-onShow'); });
let evEscaped = false;
try { fakeWx.__onShowCb({}); } catch (e) { evEscaped = true; }
ok('onShow 回调抛错不外泄', !evEscaped);
ok('onShow 抛错被记录', caught.some(function (c) { return c.indexOf('onShow') >= 0; }), JSON.stringify(caught));

// 6) 通用事件兜底（未列入名单的 onTouchStart）
caught = [];
fakeWx.onTouchStart(function () { throw new Error('boom-touch'); });
let touchEscaped = false;
try { fakeWx.__onTouch({}); } catch (e) { touchEscaped = true; }
ok('未列名单的事件也兜住', !touchEscaped);

// 7) 广告对象 onClose/onError 抛错被吞
caught = [];
const ad = fakeWx.createRewardedVideoAd({ adUnitId: 'x' });
ad.onClose(function () { throw new Error('boom-close'); });
ad.onError(function () { throw new Error('boom-aderr'); });
let adEscaped = false;
try { ad.__close({ isEnded: true }); } catch (e) { adEscaped = true; }
ok('ad.onClose 抛错不外泄', !adEscaped);
try { ad.__err({ errMsg: 'no ad' }); } catch (e) { adEscaped = true; }
ok('ad.onError 抛错不外泄', !adEscaped);
ok('ad 回调抛错被记录', caught.filter(function (c) { return c.indexOf('createRewardedVideoAd') >= 0; }).length >= 2, JSON.stringify(caught));

// 8) 音频对象：onCanplay 抛错被吞，play 仍可用
caught = [];
const audio = fakeWx.createInnerAudioContext();
audio.onCanplay(function () { throw new Error('boom-canplay'); });
let audioEscaped = false;
try { audio.__canplay({}); } catch (e) { audioEscaped = true; }
ok('audio.onCanplay 抛错不外泄', !audioEscaped);
audio.play();
ok('audio.play 仍可用', audio.__played === true);

// 9) 幂等：重复调用不会重复包
const before = fakeWx.showToast;
api.hardenWxSurface();
ok('重复调用幂等', fakeWx.showToast === before);

// 10) 包裹后原方法仍被调用
let origHit = 0;
fakeWx.vibrateShort = function () { origHit++; };
api.hardenWxSurface();
fakeWx.vibrateShort({ type: 'light' });
ok('原方法仍被调用', origHit === 1);

console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail === 0 ? 0 : 1);

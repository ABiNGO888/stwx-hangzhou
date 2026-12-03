// 开放数据域自测：用 Node 模拟 wx / sharedCanvas，跑一遍 onMessage 的所有分支，
// 目的是把「开发者工具里 afterCallback 抛出、被 errorReport 吞掉」的异常在本地复现出来。
// 用法：node _opendata_selftest.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = __dirname;
const src = fs.readFileSync(path.join(root, 'openDataContext/index.js'), 'utf8');

const warns = [];
const logs = [];

function makeCtx() {
  const target = {
    canvas: { width: 690, height: 1100 },
    measureText: (t) => ({ width: String(t || '').length * 10 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    getImageData: () => ({ data: [] }),
    putImageData: () => {},
    setLineDash: () => {},
  };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      // 任何未声明的绘图方法都当空实现，避免假阴性
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

const fakeCtx = makeCtx();
const sharedCanvas = { width: 690, height: 1100, getContext: () => fakeCtx };

let onMessageHandler = null;
const failures = [];

function safeRun(label, fn) {
  try { fn(); } catch (e) {
    failures.push({ label, msg: (e && e.message) || String(e), stack: (e && e.stack) ? String(e.stack).split('\n').slice(0, 4).join('\n') : '' });
  }
}

const wx = {
  onMessage(fn) { onMessageHandler = fn; },
  onError() {},
  getSharedCanvas() { return sharedCanvas; },
  getFriendCloudStorage(opt) {
    // 模拟两种返回：先给正常结构
    if (opt && opt.success) opt.success({ data: [{ nickname: 'A', avatarUrl: '', KVDataList: [{ key: 'score', value: '123' }, { key: 'uid', value: 'u1' }, { key: 'city', value: '台北市' }] }] });
  },
  getStorageSync() { return ''; },
  setStorageSync() {},
  setUserCloudStorage() {},
  getSystemInfoSync() { return { windowWidth: 375, windowHeight: 812, platform: 'devtools' }; },
  getDeviceInfo() { return { platform: 'devtools' }; },
};

const sandbox = {
  wx,
  sharedCanvas,
  console: {
    log: (...a) => logs.push(a.join(' ')),
    warn: (...a) => warns.push(a.join(' ')),
    error: (...a) => warns.push('[error] ' + a.join(' ')),
  },
  setTimeout, clearTimeout, setInterval, clearInterval,
  Math, Date, JSON, Array, Object, String, Number, Boolean, isFinite, isNaN, parseInt, parseFloat,
  requestAnimationFrame: (fn) => setTimeout(fn, 0),
  cancelAnimationFrame: (id) => clearTimeout(id),
};
sandbox.globalThis = sandbox;

console.log('— 1) 加载开放数据域脚本 —');
safeRun('bootstrap', () => {
  vm.runInNewContext(src, sandbox, { filename: 'openDataContext/index.js', timeout: 8000 });
});
if (!onMessageHandler) failures.push({ label: 'bootstrap', msg: 'onMessage 未注册', stack: '' });

console.log('— 2) 走一遍 onMessage 全部分支 —');
const self = { nickname: '阿蜥本尊', avatarUrl: '', score: 1873, city: '台北市' };
const rows = [];
for (let i = 0; i < 50; i++) rows.push({ nickname: 'T' + i, score: 9000 - i * 100, city: '台北市', uid: 'test_' + i, source: 'test' });

const messages = [
  { type: 'resize', canvasWidth: 390, canvasHeight: 844 },
  { type: 'show', tab: 'friend', uid: 'u_me', testMode: true, testRows: rows, self, localRows: [] },
  { type: 'testScore', score: 1873, uid: 'u_me' },
  { type: 'testData', enabled: true, rows, uid: 'u_me' },
  { type: 'touch', phase: 'start', x: 100, y: 140 },
  { type: 'touch', phase: 'move', x: 100, y: 260 },
  { type: 'touch', phase: 'end', x: 100, y: 300 },
  { type: 'touch', phase: 'start', x: 100, y: 129 },
  { type: 'touch', phase: 'end', x: 100, y: 130 },
  { type: 'refresh' },
  { type: 'hide' },
  { type: 'show', tab: 'city', uid: 'u_me', testMode: false, testRows: [], self: null, localRows: [] },
  { type: 'testScore', score: 0, uid: '' },
  { type: 'unknown-type' },
  {},
  null,
];
messages.forEach((m, i) => {
  safeRun('onMessage #' + i + ' type=' + (m && m.type), () => {
    if (onMessageHandler) onMessageHandler(m);
  });
});

console.log('— 3) 好友数据异常形状（生产环境常见） —');
const badShapes = [
  { data: null },
  { data: [null, undefined, 0, 'x'] },
  { data: [{ nickname: null, KVDataList: null }] },
  { data: [{ KVDataList: 'not-an-array' }] },
];
badShapes.forEach((res, i) => {
  wx.getFriendCloudStorage = (opt) => { if (opt && opt.success) opt.success(res); };
  safeRun('badFriendShape #' + i, () => {
    if (onMessageHandler) onMessageHandler({ type: 'refresh' });
  });
});

console.log('');
console.log('warn 输出 ' + warns.length + ' 条');
warns.slice(0, 8).forEach((w) => console.log('  ' + w));
const myFail = failures.filter((f) => f.label !== 'bootstrap' || f.msg !== 'onMessage 未注册');
if (myFail.length) {
  console.log('');
  console.log('=== OPENDATA SELFTEST FAIL (' + myFail.length + ') ===');
  myFail.forEach((f) => {
    console.log('  ✗ ' + f.label + ' → ' + f.msg);
    if (f.stack) console.log('    ' + f.stack.replace(/\n/g, '\n    '));
  });
  process.exitCode = 1;
} else {
  console.log('=== OPENDATA SELFTEST PASS (0 throw) ===');
}

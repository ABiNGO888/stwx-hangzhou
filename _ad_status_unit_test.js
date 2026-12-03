// 广告位自检单元测试：直接从 core_runtime.js 抽取 validateAdUnitId / logAdUnitStatus 真实源码执行，
// 验证「填了 ID 就能看到 n/3 就绪」这个承诺是真的，而不是只在文档里写着。
// 用法：node _ad_status_unit_test.js
'use strict';
const fs = require('fs');
const path = require('path');

const CORE = path.join(__dirname, 'runtime', 'core_runtime.js');
const src = fs.readFileSync(CORE, 'utf8');

function extract(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('未找到函数 ' + name);
  let depth = 0, i = src.indexOf('{', start);
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('括号不配对：' + name);
}

const body = extract('validateAdUnitId') + '\n' + extract('logAdUnitStatus') +
  '\nreturn { validateAdUnitId: validateAdUnitId, logAdUnitStatus: logAdUnitStatus };';
// eslint-disable-next-line no-new-func
const factory = new Function('monetizationConfig', 'rewardedVideoAd', 'interstitialAd', 'nativeAd', 'console', body);

let pass = 0, fail = 0;
function ok(name, cond, hint) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (hint ? '  ← ' + hint : '')); }
}
function run(cfg, adState, devFlags) {
  const logs = [], warns = [];
  const fakeConsole = {
    log: function (m) { logs.push(String(m)); },
    warn: function (m) { warns.push(String(m)); }
  };
  const conf = Object.assign({}, cfg, devFlags || {});
  const api = factory(conf, !!(adState && adState.rewarded), !!(adState && adState.interstitial), !!(adState && adState.native), fakeConsole);
  api.logAdUnitStatus();
  return { api: api, text: logs.join('\n'), warns: warns.join('\n') };
}

const VALID = 'adunit-1a2b3c4d5e6f7a8b';
const EMPTY = { rewardedVideoAdUnitId: '', interstitialAdUnitId: '', nativeAdUnitId: '' };
const FULL = { rewardedVideoAdUnitId: VALID, interstitialAdUnitId: VALID, nativeAdUnitId: VALID };

console.log('— 1) validateAdUnitId 判定 —');
{
  const api = factory(EMPTY, false, false, false, { log() {}, warn() {} });
  ok('空字符串 → 不通过', api.validateAdUnitId('').ok === false);
  ok('undefined → 不通过', api.validateAdUnitId(undefined).ok === false);
  ok('全空说明是「未填写」', api.validateAdUnitId('  ').why.indexOf('未填写') >= 0);
  ok('合法 ID → 通过', api.validateAdUnitId(VALID).ok === true);
  ok('带前后空格也能通过（trim）', api.validateAdUnitId('  ' + VALID + '  ').ok === true);
  ok('大小写前缀宽容', api.validateAdUnitId('ADUNIT-1a2b3c4d5e6f7a8b').ok === true);
  const badPrefix = api.validateAdUnitId('abc1234567890');
  ok('缺 adunit- 前缀 → 不通过且说明格式', badPrefix.ok === false && badPrefix.why.indexOf('adunit-') >= 0);
  const tooShort = api.validateAdUnitId('adunit-abc');
  ok('ID 偏短 → 不通过且说明没复制完整', tooShort.ok === false && tooShort.why.indexOf('偏短') >= 0);
  ok('常见误填（带引号）会被判格式错', api.validateAdUnitId("'adunit-1a2b3c4d5e6f7a8b'").ok === false);
}

console.log('— 2) 三种默认状态（用户当前：三个 ID 全空） —');
{
  const r = run(EMPTY, null);
  ok('打印出「广告位自检」一行', r.text.indexOf('[ad] 广告位自检：') >= 0);
  ok('三个都报「未填写」', (r.text.match(/未填写/g) || []).length === 3);
  ok('结论为 0/3 就绪', r.text.indexOf('0/3 就绪') >= 0);
  ok('附带说明「留空即不展示」', r.text.indexOf('留空即不展示') >= 0);
  ok('未误报 devGrant 警告', r.warns === '');
}

console.log('— 3) 三个 ID 填好且广告对象创建成功 —');
{
  const r = run(FULL, { rewarded: true, interstitial: true, native: true });
  ok('结论为 3/3 就绪', r.text.indexOf('3/3 就绪') >= 0);
  ok('激励视频 已就绪', r.text.indexOf('激励视频 已就绪') >= 0);
  ok('插屏 已就绪', r.text.indexOf('插屏 已就绪') >= 0);
  ok('原生模板 已就绪', r.text.indexOf('原生模板 已就绪') >= 0);
  ok('3/3 时不再打「留空」提示', r.text.indexOf('留空即不展示') < 0);
}

console.log('— 4) ID 填了但广告对象没创建出来（最需要排查的情况） —');
{
  const r = run(FULL, { rewarded: true, interstitial: false, native: false });
  ok('报「ID 已填但未创建成功」', (r.text.match(/ID 已填但未创建成功/g) || []).length === 2);
  ok('结论为 1/3 就绪', r.text.indexOf('1/3 就绪') >= 0);
}

console.log('— 5) 用户漏填/填错时的定位信息 —');
{
  const mixed = { rewardedVideoAdUnitId: VALID, interstitialAdUnitId: '', nativeAdUnitId: 'adunit-xyz' };
  const r = run(mixed, { rewarded: true, interstitial: false, native: false });
  ok('激励视频 已就绪', r.text.indexOf('激励视频 已就绪') >= 0);
  ok('插屏 未填写', r.text.indexOf('插屏 未填写') >= 0);
  ok('原生模板 报偏短', r.text.indexOf('原生模板 ID 偏短') >= 0);
  ok('结论为 1/3 就绪', r.text.indexOf('1/3 就绪') >= 0);
}

console.log('— 6) devGrant 被误改为 true 时必须告警 —');
{
  const r = run(EMPTY, null, { devGrantRewardedAd: true });
  ok('出现「devGrant* 仍为 true」警告', r.warns.indexOf('devGrant* 仍为 true') >= 0);
  ok('警告里点名「上传前务必改回 false」', r.warns.indexOf('上传前务必改回 false') >= 0);
  const r2 = run(EMPTY, null, { devGrantInterstitialAd: true });
  ok('插屏 devGrant=true 同样告警', r2.warns.indexOf('devGrant* 仍为 true') >= 0);
  const r3 = run(EMPTY, null, { devGrantRewardedAd: false, devGrantInterstitialAd: false });
  ok('两个都 false 时零告警', r3.warns === '');
}

console.log('— 7) 自检绝不炸（异常配置也不能抛） —');
{
  const weird = { rewardedVideoAdUnitId: null, interstitialAdUnitId: 12345, nativeAdUnitId: {} };
  let threw = false;
  try { run(weird, null); } catch (e) { threw = true; }
  ok('null/数字/对象混填不抛异常', threw === false);
}

console.log('');
if (fail === 0) console.log('=== AD STATUS UNIT TEST PASS (' + pass + '/' + (pass + fail) + ') ===');
else { console.log('=== AD STATUS UNIT TEST FAIL (' + pass + ' passed, ' + fail + ' failed) ==='); process.exitCode = 1; }

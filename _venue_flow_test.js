// 端到端流程模拟：扫码确认 → 落标记 → 重启 → 组合解锁 → 弹窗数据 → 点击翻页关闭
// 用法：node _venue_flow_test.js → 期望「=== VENUE FLOW PASS ===」
const fs = require('fs');
const vm = require('vm');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) { pass++; console.log('  PASS  ' + n + (d ? '  ' + d : '')); } else { fail++; console.log('  FAIL  ' + n + (d ? '  ' + d : '')); } };

// —— 用最小 mock 复刻本次涉及的真实函数（从源码抽取执行）——
function extractFn(src, name) {
  const a = src.indexOf('function ' + name + '(');
  if (a < 0) throw new Error('no fn ' + name);
  let depth = 0, started = false, i = a;
  for (; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') { depth--; if (started && depth === 0) { i++; break; } }
  }
  return src.slice(a, i);
}

const store = {};
const owned = {};
const sandbox = {
  wx: {
    getStorageSync: k => store[k],
    setStorageSync: (k, v) => { store[k] = v; },
    removeStorageSync: k => { delete store[k]; }
  },
  nowMs: () => Date.now(),
  devFreshMode: () => false,
  ownSkin: id => !!owned[id],
  getSkinDef: id => ({ id, name: id === 'bainiangzi' ? '白娘子' : id === 'xiaoqing' ? '小青' : id }),
  skinState: { owned },
  SKIN_DEFS: [
    { id: 'spider', unlock: { type: 'login_days', days: 3 }, name: '蛛侠' },
    { id: 'bat', unlock: { type: 'login_days', days: 7 }, name: '蝠侠' },
    { id: 'bainiangzi', unlock: { type: 'venue_grant' }, name: '白娘子' },
    { id: 'xiaoqing', unlock: { type: 'combo_venue' }, name: '小青' }
  ],
  getSkinRequirementStatus: null,
  markSkinUnlocked: id => { owned[id] = true; return true; },
  isSkinEventLocked: () => false,
  activateSkinSwitchBanner: () => {},
  grantSkinToCloud: () => {},
  setTimeout: (fn) => fn(),
  // 立绘按需解码：真实实现里由 startImageAsset 置 ready，这里用可控开关模拟
  skinPortraitAssets: {
    bainiangzi: { ready: true, failed: false, image: {} },
    xiaoqing: { ready: true, failed: false, image: {} }
  },
  startImageAsset: () => {},
  console
};
sandbox.getSkinRequirementStatus = function (def) {
  const spiderOk = sandbox.ownSkin('spider'), batOk = sandbox.ownSkin('bat'), scanOk = sandbox.hasVenueScanDone();
  return { met: !!(spiderOk && batOk && scanOk) };
};
vm.createContext(sandbox);
vm.runInContext(
  "var VENUE_SCAN_KEY='super_tongue_axi_venue_scan_done';\n" +
  "var VENUE_REWARD_KEY='super_tongue_axi_venue_reward';\n" +
  "var VENUE_REWARD_TTL_MS = 24*60*60*1000;\n" +
  extractFn(core, 'hasVenueScanDone') + '\n' +
  extractFn(core, 'loadVenueReward') + '\n' +
  extractFn(core, 'dismissVenueReward') + '\n' +
  extractFn(core, 'autoGrantComboVenueSkin') + '\n' +
  extractFn(core, 'venueRewardSkinId') + '\n' +
  extractFn(core, 'venueRewardPortraitAsset') + '\n' +
  extractFn(core, 'venueRewardVisible') + '\n' +
  'var VENUE_REWARD_WAIT_MS = 2500;\n' +
  'var venueReward = { active:false, skins:[], index:0, shownAt:0 };',
  sandbox
);

console.log('=== 端到端流程模拟 ===');
// 场景：玩家已解锁蛛侠+蝠侠（累计登录），未在现场扫码
owned.spider = true; owned.bat = true;
ok('初始：未扫码，小青未解锁', sandbox.hasVenueScanDone() === false && !owned.xiaoqing);

// 现场扫码确认（复刻 game.js 写的两个 key）
store['super_tongue_axi_venue_scan_done'] = { at: Date.now(), sid: 'test' };
store['super_tongue_axi_venue_reward'] = { at: Date.now(), skins: ['bainiangzi'] };
ok('扫码后：venue_scan_done 标记落盘', !!store['super_tongue_axi_venue_scan_done']);

// 进游戏：核心启动加载弹窗 + 组合解锁
sandbox.loadVenueReward();
ok('弹窗激活', sandbox.venueReward.active === true, 'skins=' + JSON.stringify(sandbox.venueReward.skins));

// 立绘就绪 → 立刻可见（这是「文案上方有皮肤图」的前提）
ok('立绘就绪 → 弹窗可见', sandbox.venueRewardVisible() === true);
// 立绘解码中（未就绪、未失败、未超时）→ 先不显示，避免空卡
sandbox.skinPortraitAssets.bainiangzi.ready = false;
sandbox.venueReward.shownAt = Date.now();
ok('立绘解码中 → 暂不显示', sandbox.venueRewardVisible() === false);
sandbox.skinPortraitAssets.bainiangzi.ready = true;
ok('解码完成后 → 正常显示', sandbox.venueRewardVisible() === true);
sandbox.autoGrantComboVenueSkin();
ok('扫码后+蛛侠蝠侠 → 小青自动解锁', owned.xiaoqing === true);

// 弹窗卡片：应显示白娘子，点击推进（本例 payload 只写了白娘子）
ok('弹窗首张=白娘子', sandbox.venueReward.skins[0] === 'bainiangzi');

// 若 payload 含小青（蛛侠蝠侠已解锁时 game.js 会写入），点击翻页
store['super_tongue_axi_venue_reward'] = { at: Date.now(), skins: ['bainiangzi', 'xiaoqing'] };
sandbox.venueReward.active = false;
sandbox.loadVenueReward();
ok('两皮肤 payload 加载 2 张卡', sandbox.venueReward.skins.length === 2);
sandbox.venueReward.index++;
ok('点击翻页到第 2 张', sandbox.venueReward.index === 1 && sandbox.venueReward.skins[1] === 'xiaoqing');
sandbox.dismissVenueReward();
ok('关闭后标记清除', sandbox.venueReward.active === false && !store['super_tongue_axi_venue_reward']);

// 纯净沙盒：不弹窗
sandbox.devFreshMode = () => true;
sandbox.venueReward.active = false;
store['super_tongue_axi_venue_reward'] = { at: Date.now(), skins: ['bainiangzi'] };
sandbox.loadVenueReward();
ok('纯净沙盒不弹窗', sandbox.venueReward.active === false);

console.log('\n=== ' + (fail === 0 ? 'VENUE FLOW PASS' : 'VENUE FLOW FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
process.exit(fail === 0 ? 0 : 1);

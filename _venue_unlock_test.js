// 现场扫码解锁白娘子/小青 门禁测试（2026-11-16）
// 用法：node _venue_unlock_test.js → 期望「=== VENUE UNLOCK PASS (n/n) ===」，退出码 0
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const core = fs.readFileSync(path.join(process.cwd(), 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(process.cwd(), 'game.js'), 'utf8');
const render = fs.readFileSync(path.join(process.cwd(), 'runtime/render_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name + (detail ? '  ' + detail : '')); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  ' + detail : '')); }
}

console.log('=== 现场扫码解锁门禁 ===');

// 1. 现场限定总闸清空（白娘子/小青可穿戴）
ok('SKIN_EVENT_LOCKED 已清空', /var SKIN_EVENT_LOCKED\s*=\s*\{\s*\}\s*;/.test(core));
ok('总闸提示文案改为 现场参与可获得（合规：不含扫码动作词）', /杭州开心宇宙现场\\n现场参与可获得/.test(core) && !/扫码可获得/.test(core));

// 2. 小青解锁类型 = combo_venue
const xqBlock = core.slice(core.indexOf("id: 'xiaoqing'"), core.indexOf("id: 'xiaoqing'") + 700);
ok('小青 unlock.type = combo_venue', /unlock:\s*\{\s*type:\s*'combo_venue'\s*\}/.test(xqBlock));
ok('小青不再是 login_streak 14', !/login_streak,\s*days:\s*14/.test(xqBlock));

// 3. 组合解锁判定三要素（蛛侠 + 蝠侠 + 现场扫码）
const comboBlock = core.slice(core.indexOf("unlock.type === 'combo_venue'"), core.indexOf("unlock.type === 'combo_venue'") + 900);
ok('组合判定含 ownSkin(spider)', /ownSkin\('spider'\)/.test(comboBlock));
ok('组合判定含 ownSkin(bat)', /ownSkin\('bat'\)/.test(comboBlock));
ok('组合判定含 hasVenueScanDone()', /hasVenueScanDone\(\)/.test(comboBlock));

// 4. 现场扫码双证据 + 自动解锁
ok('hasVenueScanDone 白娘子旁证', /function hasVenueScanDone\(\)[\s\S]*?ownSkin\('bainiangzi'\)/.test(core));
ok('有 autoGrantComboVenueSkin', /function autoGrantComboVenueSkin\(\)/.test(core));
ok('组合解锁写云端 grantSkinToCloud', /autoGrantComboVenueSkin[\s\S]*?grantSkinToCloud\(grantIds\[g\]\)/.test(core));

// 5. 行为级：用真实函数跑 combo 判定（vm 抽 hasVenueScanDone + getSkinRequirementStatus 的 combo 分支）
function extractFn(src, name) {
  const a = src.indexOf('function ' + name + '(');
  if (a < 0) return null;
  let depth = 0, started = false, i = a;
  for (; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') { depth--; if (started && depth === 0) { i++; break; } }
  }
  return src.slice(a, i);
}
const sandbox = {
  wx: { getStorageSync(k){ return sandbox._store[k]; }, setStorageSync(k,v){ sandbox._store[k]=v; }, removeStorageSync(k){ delete sandbox._store[k]; } },
  _store: {},
  nowMs: () => Date.now(),
  devFreshMode: () => false,
  ownSkin: (id) => !!sandbox._owned[id],
  skinState: { owned: {} },
  getSkinDef: (id) => ({ id, name: id }),
  _owned: {}
};
sandbox.skinState.owned = sandbox._owned;
const hasScanSrc = extractFn(core, 'hasVenueScanDone');
const venueScanKey = "var VENUE_SCAN_KEY = 'super_tongue_axi_venue_scan_done';";
vm.createContext(sandbox);
try { vm.runInContext(venueScanKey + '\n' + hasScanSrc, sandbox); } catch (e) { ok('hasVenueScanDone 可执行', false, String(e)); }

// 5a 未扫码 + 无白娘子 → false
sandbox._owned = {}; sandbox.skinState.owned = sandbox._owned; sandbox._store = {};
ok('未扫码时 hasVenueScanDone=false', sandbox.hasVenueScanDone() === false);
// 5b 有白娘子 → true（云端旁证）
sandbox._owned.bainiangzi = true;
ok('拥有白娘子 → 视为已扫码', sandbox.hasVenueScanDone() === true);
// 5c 本地标记 → true
sandbox._owned = {}; sandbox.skinState.owned = sandbox._owned;
sandbox._store['super_tongue_axi_venue_scan_done'] = { at: Date.now() };
ok('本地扫码标记 → 视为已扫码', sandbox.hasVenueScanDone() === true);

// 6. 弹窗：game.js 写两个 key，与 core 读取 key 一致
ok('game.js 写 venue_scan_done', /super_tongue_axi_venue_scan_done/.test(game));
ok('game.js 写 venue_reward', /super_tongue_axi_venue_reward/.test(game));
ok('core 读 venue_reward', /VENUE_REWARD_KEY\s*=\s*'super_tongue_axi_venue_reward'/.test(core));
ok('core 读 venue_scan_done', /VENUE_SCAN_KEY\s*=\s*'super_tongue_axi_venue_scan_done'/.test(core));
ok('confirm 成功后才写标记', /status === 'confirmed'[\s\S]{0,1400}venue_scan_done/.test(game));
// 6b. [2026-11-16 复核修复] 只按云端真实发放结果弹窗：非杭州站点不弹、已拥有不重复弹
ok('仅有 venueGrant 时才记扫码', /var _vg = d\.venueGrant;[\s\S]{0,120}if \(_vg && typeof _vg === 'object'\)/.test(game));
ok('白娘子仅 granted===true 才弹', /if \(_vg\.granted === true\) _rewardSkins\.push\('bainiangzi'\)/.test(game));
ok('小青仅未拥有且含蛛侠蝠侠才弹', /_own\.spider && _own\.bat && !_own\.xiaoqing/.test(game));
ok('无新获得则不写弹窗 key', /if \(_rewardSkins\.length\) \{[\s\S]{0,160}venue_reward/.test(game));

// 6c. 行为级：直接用 game.js 里那段真实代码跑 4 种扫码结果
(function () {
  const start = game.indexOf('var _vg = d.venueGrant;');
  const endMark = game.indexOf('} catch (eVenueMark) {}', start);
  let block = game.slice(start, endMark).trimEnd();   // 起点在 try 内，末尾自带 if 的收尾大括号 → 括号自平衡
  const store = {};
  const box = {
    wx: {
      getStorageSync: k => store[k],
      setStorageSync: (k, v) => { store[k] = v; },
      removeStorageSync: k => { delete store[k]; }
    },
    sid: 's1', Date, console
  };
  vm.createContext(box);
  vm.runInContext('function __venueGate(d){\n' + block + '\n}', box);

  // ① 杭州首次扫码（云端新发白娘子）
  box.store = store;
  let d = { venueGrant: { granted: true } };
  vm.runInContext('__venueGate(__d)', Object.assign(box, { __d: d, __store: store }));
  ok('① 首次扫码 → 记扫码标记', !!store['super_tongue_axi_venue_scan_done']);
  ok('① 首次扫码 → 弹白娘子', JSON.stringify((store['super_tongue_axi_venue_reward'] || {}).skins) === '["bainiangzi"]');

  // ② 老玩家已拥有白娘子再扫码（granted=false）→ 不重复弹
  for (const k in store) delete store[k];
  box.__d = { venueGrant: { granted: false, alreadyOwned: true } };
  vm.runInContext('__venueGate(__d)', box);
  ok('② 已拥有 → 仍记扫码标记', !!store['super_tongue_axi_venue_scan_done']);
  ok('② 已拥有 → 不弹「你已获得白娘子」', !store['super_tongue_axi_venue_reward']);

  // ③ 非杭州站点（上海 sh01，云端 venueGrant=null）→ 既不记也不弹
  for (const k in store) delete store[k];
  box.__d = { venueGrant: null };
  vm.runInContext('__venueGate(__d)', box);
  ok('③ 非杭州站点 → 不记「曾扫码」', !store['super_tongue_axi_venue_scan_done']);
  ok('③ 非杭州站点 → 不弹任何奖励', !store['super_tongue_axi_venue_reward']);

  // ④ 已解锁蛛侠+蝠侠、尚无小青 + 已拥有白娘子 → 只弹小青
  for (const k in store) delete store[k];
  store['super_tongue_axi_v5860_skins'] = { owned: { classic: true, spider: true, bat: true, bainiangzi: true } };
  box.__d = { venueGrant: { granted: false, alreadyOwned: true } };
  vm.runInContext('__venueGate(__d)', box);
  ok('④ 满足组合 → 只弹小青', JSON.stringify((store['super_tongue_axi_venue_reward'] || {}).skins) === '["xiaoqing"]');

  // ⑤ 已拥有小青 → 什么都不弹
  store['super_tongue_axi_v5860_skins'] = { owned: { classic: true, spider: true, bat: true, bainiangzi: true, xiaoqing: true } };
  delete store['super_tongue_axi_venue_reward'];
  vm.runInContext('__venueGate(__d)', box);
  ok('⑤ 已拥有小青 → 不再弹', !store['super_tongue_axi_venue_reward']);
})();

// 7. 弹窗渲染：有立绘 + 文案 + 点击翻页
ok('render 有 drawVenueRewardPopup', /function drawVenueRewardPopup\(\)/.test(render));
ok('弹窗用 skinPortraitAssets 立绘', /skinPortraitAssets\[sid\]/.test(render));
ok('弹窗文案 你已获得', /你已获得/.test(render));
ok('弹窗挂到 menu 分支', /cfg\.venueReward\)\s*drawVenueRewardPopup\(\)/.test(render));
ok('触摸点击翻页/关闭', /venueRewardVisible\(\)\)[\s\S]*?venueReward\.index\+\+[\s\S]*?dismissVenueReward\(\)/.test(core));

// 7b. [2026-11-16 复核修复] 弹窗立绘必须自己触发解码，否则 menu 首屏只有代码色块圆
ok('loadVenueReward 触发立绘解码', /venueReward\.active = true;[\s\S]{0,300}startImageAsset\(_asset, false\)/.test(core));
ok('cfg 每帧补触发立绘解码', /if \(venueReward\.active\) \{\s*\n\s*try \{ var _vrAsset = venueRewardPortraitAsset\(\); if \(_vrAsset\) startImageAsset\(_vrAsset, false\); \}/.test(core));
ok('立绘未就绪时先不下发弹窗', /var _vrShow = venueRewardVisible\(\);\s*\n\s*r\.venueReward = _vrShow/.test(core));
ok('未可见时不拦截点击', /if \(venueRewardVisible\(\)\) \{\s*\n\s*triggerHaptic\('light'\)/.test(core));

// 7c. 行为级：venueRewardVisible 的四种状态（就绪立即显示 / 解码中先等 / 超时兜底 / 解码失败兜底）
(function () {
  const T = Date.now();
  const box = {
    nowMs: () => T,
    venueReward: { active: true, skins: ['bainiangzi'], index: 0, shownAt: T },
    skinPortraitAssets: { bainiangzi: { ready: false, failed: false } }
  };
  vm.createContext(box);
  const src = ['venueRewardSkinId', 'venueRewardPortraitAsset', 'venueRewardVisible']
    .map(n => extractFn(core, n)).filter(Boolean).join('\n')
    + '\nvar VENUE_REWARD_WAIT_MS = 2500;';
  vm.runInContext(src, box);
  ok('解码中且未超时 → 不显示', box.venueRewardVisible() === false);
  box.skinPortraitAssets.bainiangzi.ready = true;
  ok('解码完成 → 显示', box.venueRewardVisible() === true);
  box.skinPortraitAssets.bainiangzi.ready = false; box.skinPortraitAssets.bainiangzi.failed = true;
  ok('解码失败 → 显示（画兜底色块）', box.venueRewardVisible() === true);
  box.skinPortraitAssets.bainiangzi.failed = false; box.venueReward.shownAt = T - 3000;
  ok('超时 2.5s → 兜底显示', box.venueRewardVisible() === true);
  box.venueReward.active = false;
  ok('未激活 → 不显示', box.venueRewardVisible() === false);
})();

// 8. 不碰云端 / 网页版：本次只改 3 个客户端文件（检查云函数与网页基线未被本次标记污染）
const ofs = fs.readFileSync(path.join(process.cwd(), 'cloudfunctions/offline_session/index.js'), 'utf8');
ok('云函数未引入 venue_reward 标记', !/venue_reward|super_tongue_axi_venue_scan/.test(ofs));

console.log('\n=== ' + (fail === 0 ? 'VENUE UNLOCK PASS' : 'VENUE UNLOCK FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
process.exit(fail === 0 ? 0 : 1);

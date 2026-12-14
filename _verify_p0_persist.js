/* [v227 · P0 · 2026-12-12 18:56] 两个数字永不因版本改动归零：
     ① 永久累计分数 / 最高分（玩家资产，线上已大量玩家在玩）
     ② 云端番薯余额 potatoBank（权威台账）
   用户原话：「这个不行…他们的分数是要保持的，千万不可以因为更新版本把分数归零」「也不可以更新版本
   把云端数据的番薯数字改动…这两个数字都不能因为版本改动而归零，或者是有什么变化」。
   本脚本守的就是这两条：结构性保证 + 危险通道已删除。 */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const account = fs.readFileSync(path.join(ROOT, 'cloudfunctions/account/index.js'), 'utf8');
const offline = fs.readFileSync(path.join(ROOT, 'cloudfunctions/offline_session/index.js'), 'utf8');
const lb = fs.readFileSync(path.join(ROOT, 'cloudfunctions/leaderboard/index.js'), 'utf8');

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

console.log('=== A. 永久累计分数：只增不减 ===');
ok('独立水位线 key 已定义（与 progress 分开存）', /var SCORE_HWM_KEY = 'super_tongue_axi_v50_score_hwm';/.test(core));
ok('progress key 未被改名（线上旧存档必须还能读到）', /var PROGRESS_KEY = 'super_tongue_axi_v50_progress';/.test(core));
ok('启动加载 progress 后立刻与水位线取大', /raiseScoreToHighWater\(out\)[\s\S]{0,80}needsProgressResave = true/.test(core));
ok('每次落盘都抬高水位线（且在写盘去重之前）', /function saveProgress\(\) \{[\s\S]{0,200}saveScoreHighWater\(progress\.totalScore, progress\.bestScore\)[\s\S]{0,300}if \(snap !== null && snap === lastProgressSnap\) return;/.test(core));
ok('暂停续玩档回退不得降分', /keepTotalScore[\s\S]{0,400}progress\.totalScore = Math\.max\(keepTotalScore/.test(core) && /keepBestScore[\s\S]{0,400}progress\.bestScore = Math\.max\(keepBestScore/.test(core));
ok('云端榜单拉到自己那条时可反向补回本地（只升不降）',
  /isSelfRow[\s\S]{0,600}cloudScoreVal > Math\.max\(0, Math\.round\(Number\(progress\.totalScore\)/.test(core)
  && !/progress\.totalScore = Math\.min/.test(core));
ok('代码里不存在把 totalScore 归零的玩家路径（编辑器调试按钮除外）', (() => {
  const hits = (core.match(/progress\.totalScore = 0/g) || []).length;
  return hits === 1;   // 唯一一处是 editorAdjustTotalScore(reset)，非玩家场景
})(), 'count=' + (core.match(/progress\.totalScore = 0/g) || []).length);
ok('云端排行榜写入只增不减（_.max）', /score: _\.max\(incoming\.score\)/.test(lb) && /bestScore: _\.max\(incoming\.bestScore\)/.test(lb));

console.log('\n=== B. 云端番薯：任何版本都不得改写 ===');
ok('account.reset 已禁用（不再清零台账）', /code: "reset_disabled"/.test(account) && !/grantLog: pushLog\(\[logEntry\('reset'/.test(account));
ok('客户端不再有任何 action: reset 调用', !/action: 'reset'/.test(core));
ok('「库存 ≥ 50 自动清零」炸弹已删除', !/POTATO_PURGE_EXPIRE_TS/.test(core) && !/自动调用云端 reset/.test(core));
ok('Console 一键清零函数 __resetPotatoLedger 已删除', !/__resetPotatoLedger = function/.test(core));
ok('offline_session 批量清零函数已删除', !/async function adminPurgePotato/.test(offline) && /PURGE_DISABLED/.test(offline));
ok('番薯只有增量写入（_.inc）/ 原子扣减（_.inc(-count) + _.gte）', /potatoBank: _\.inc\(1\)/.test(account) && /potatoBank: _\.inc\(-count\)/.test(account));
ok('客户端从不把本地余额推给云端（save_progress 只写进度）', !/save_progress[\s\S]{0,200}potatoBank/.test(core));

console.log('\n=== C. 逻辑沙盒：水位线行为 ===');
const fLoad = extractFn(core, 'loadScoreHighWater');
const fSave = extractFn(core, 'saveScoreHighWater');
const fRaise = extractFn(core, 'raiseScoreToHighWater');
ok('三个水位函数均可抽取', !!(fLoad && fSave && fRaise));
if (fLoad && fSave && fRaise) {
  const harness = [
    'var __store = {};',
    'var SCORE_HWM_KEY = "super_tongue_axi_v50_score_hwm";',
    'var wx = { getStorageSync: function(k){ return __store[k]; }, setStorageSync: function(k,v){ __store[k] = v; } };',
    fLoad, fSave, fRaise,
    'var API = { load: loadScoreHighWater, save: saveScoreHighWater, raise: raiseScoreToHighWater, raw: function(){ return __store[SCORE_HWM_KEY]; } };',
    'return API;'
  ].join('\n');
  const api = new Function(harness)();
  ok('空存储 → 水位 0/0', api.load().totalScore === 0 && api.load().bestScore === 0);
  api.save(1200, 300);
  ok('写入后记住 1200 / 300', api.load().totalScore === 1200 && api.load().bestScore === 300);
  api.save(5, 1);
  ok('再写入更小的值（版本更新/被清档）→ 水位不降', api.load().totalScore === 1200 && api.load().bestScore === 300, JSON.stringify(api.load()));
  let p = { totalScore: 0, bestScore: 0 };
  ok('progress 被清空 → raise 抬回 1200/300', api.raise(p) === true && p.totalScore === 1200 && p.bestScore === 300, JSON.stringify(p));
  let p2 = { totalScore: 9999, bestScore: 5000 };
  ok('progress 更高时 raise 不动它（只抬不压）', api.raise(p2) === false && p2.totalScore === 9999 && p2.bestScore === 5000);
}

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

#!/usr/bin/env node
// [v325] 计分板「保存进度→回到首页」续玩令牌验收
//   用户口径：能用「保存」＝这局还有命，回首页再点 PLAY 不该再扣游戏次数。
//   实现：轻量令牌（下一关序号 + runStats + 黄金技能点），首页 PLAY 时走
//   loadStage(下一关) + startRun(false)（与「下一关」按钮同一条路径），不经过 consumePlayEnergy。
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS  ' + name + (note ? '  [' + note + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (note ? '  [' + note + ']' : '')); }
}
function extractFn(src, name) {
  const s = src.indexOf('function ' + name + '(');
  if (s < 0) return '';
  let i = src.indexOf('{', s), d = 0;
  for (let p = i; p < src.length; p++) {
    if (src[p] === '{') d++;
    else if (src[p] === '}') { d--; if (d === 0) return src.slice(s, p + 1); }
  }
  return '';
}

console.log('== A. 令牌基建 ==');
ok('A1 存储键 TALLY_CONTINUE_KEY 已定义（v325 专属键名）', /var TALLY_CONTINUE_KEY = 'super_tongue_axi_v325_tally_continue';/.test(core));
ok('A2 clearTallyContinueToken 存在', /function clearTallyContinueToken\(\)/.test(core));
ok('A3 tallyContinueNextStageAllowed 存在', /function tallyContinueNextStageAllowed\(next\)/.test(core));
ok('A4 captureTallyContinueToken 存在', /function captureTallyContinueToken\(\)/.test(core));
ok('A5 resumeTallyContinueToken 存在且注释声明跳过扣次数', /返回 true 表示已从令牌续局（调用方必须跳过 consumePlayEnergy）/.test(core));
ok('A6 令牌时效沿用 24h（PAUSE_RESUME_MAX_AGE_MS）', /nowMs\(\) - Number\(tk\.savedAt\) > PAUSE_RESUME_MAX_AGE_MS/.test(core));
ok('A7 令牌版本号 version:1 校验', /Number\(tk\.version\) !== 1/.test(core));

console.log('== B. 抓取条件（与 attemptAdvanceAfterTally 同口径） ==');
const capSrc = extractFn(core, 'captureTallyContinueToken');
ok('B1 只在 score_tally 场景抓', /scene !== 'score_tally'/.test(capSrc));
ok('B2 没命不抓（hearts <= 0 早退）', /Number\(runStats\.hearts\) <= 0\) return false/.test(capSrc));
ok('B3 [v339] 下一关可进才存下一关，否则降级存「重打本关」（活着抓取恒成功）', /var target = tallyContinueNextStageAllowed\(next\) \? next : stageIndex;/.test(capSrc) && /next >= STAGES\.length\) return false/.test(extractFn(core, 'tallyContinueNextStageAllowed')));
ok('B4 解锁门槛校验仍在抓取端（4 关教学 + unlockedStage + lastCelebratedUnlockStage）', /formalStageNumber\(next\) === 4 && !progress\.gateTutorialSeen/.test(core) &&
  /next > Math\.max\(MIN_UNLOCKED_STAGE, Number\(progress\.lastCelebratedUnlockStage\) \|\| MIN_UNLOCKED_STAGE\)/.test(extractFn(core, 'tallyContinueNextStageAllowed')));
ok('B5 令牌内容 = 目标关序号 + runStats 快照 + 黄金技能点', /nextStage: target,/.test(capSrc) && /runStats: clone\(runStats\)/.test(capSrc) && /goldenPoints: Math\.max\(0, Number\(goldenSkillState && goldenSkillState\.points\) \|\| 0\)/.test(capSrc));
ok('B6 抓取全程 try/catch，异常只降级不外抛', /catch \(eTok\)/.test(capSrc));

console.log('== C. 恢复路径 ==');
const resSrc = extractFn(core, 'resumeTallyContinueToken');
ok('C1 过期/坏令牌清除并回退 false', /clearTallyContinueToken\(\); return false;/.test(resSrc));
ok('C2 [v339] 恢复端不再重验解锁（解锁只增不减，云端进度回拉不杀令牌）', !/!tallyContinueNextStageAllowed\(next\)/.test(resSrc) && /rawNext >= STAGES\.length\)/.test(resSrc));
ok('C3 令牌用后即焚（防重复恢复）', /clearTallyContinueToken\(\);\s*\n\s*loadStage\(next\);/.test(resSrc));
ok('C4 走「下一关」同款路径：loadStage(next) + startRun(false)（保留 runStats）', /loadStage\(next\);/.test(resSrc) && /startRun\(false\);/.test(resSrc));
ok('C5 恢复全程 try/catch，失败清令牌回退扣次数路径', /catch \(eRes\)/.test(resSrc) && /clearTallyContinueToken\(\); \} catch \(eClr\)/.test(resSrc));

console.log('== D. 接线点 ==');
ok('D1 首页 PLAY：暂停档优先，其次令牌续局，最后才弹次数面板',
  /if \(restorePauseResumeCheckpoint\(\)\) \{ showToastMessage\('已继续上次保存的进度', 2\.2\); return; \}[\s\S]{0,200}if \(resumeTallyContinueToken\(\)\) \{ showToastMessage\('已继续上次保存的进度', 2\.2\); return; \}[\s\S]{0,120}showMenuPlayStatusPopup\(\);/.test(core));
ok('D2 计分板回首页：抓到令牌走 returnToMenuFromPause（不提交榜单/不清局/不弹插屏）',
  /if \(captureTallyContinueToken\(\)\) \{\s*\n\s*returnToMenuFromPause\(\);/.test(core));
ok('D3 抓不到才保持原口径：提交榜单 + returnToMenuAfterGameOver',
  /\} else \{\s*\n\s*submitRunToLeaderboard\('tally_home'\);\s*\n\s*returnToMenuAfterGameOver\(\);/.test(core));
ok('D4 consumePlayEnergy 成功扣次数后清令牌（真开新局＝放弃续玩档）',
  /saveEconomyState\(\);[\s\S]{0,300}try \{ clearTallyContinueToken\(\); \} catch \(eClrTok\) \{\}/.test(core));

console.log('== E. stub 实跑：抓取 → 恢复 全链路 ==');
(function () {
  const fns = ['clearTallyContinueToken', 'tallyContinueNextStageAllowed', 'captureTallyContinueToken', 'resumeTallyContinueToken']
    .map(n => extractFn(core, n)).join('\n');
  const pre = [
    'var store = {};',
    'var wx = {',
    '  setStorageSync: function (k, v) { store[k] = JSON.parse(JSON.stringify(v)); },',
    '  getStorageSync: function (k) { return store[k] !== undefined ? JSON.parse(JSON.stringify(store[k])) : ""; },',
    '  removeStorageSync: function (k) { delete store[k]; }',
    '};',
    'var TALLY_CONTINUE_KEY = "k_tally";',
    'var PAUSE_RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000;',
    'var STAGES = [{}, {}, {}, {}, {}, {}, {}];',
    'var MIN_UNLOCKED_STAGE = 4;',
    'var ALWAYS_UNLOCKED_FORMAL_COUNT = 3;',
    'var nowMs = function () { return NOW; };',
    'var NOW = 1000000;',
    'var clone = function (o) { return JSON.parse(JSON.stringify(o)); };',
    'var scene = "score_tally";',
    'var stageIndex = 4;',
    'var progress = { unlockedStage: 6, gateTutorialSeen: true, lastCelebratedUnlockStage: 6 };',
    'var formalStageNumber = function (i) { return i + 1; };',
    'var runStats = { hearts: 2, score: 8000, stages: 1, revivePotatoUsed: 1, submitted: false };',
    'var goldenSkillState = { points: 12 };',
    'var loadCalls = [], startCalls = [];',
    'var loadStage = function (i) { loadCalls.push(i); };',
    'var startRun = function (r) { startCalls.push(r); };',
    'var errors = [];',
    'var reportCaughtError = function (tag, e) { errors.push(tag + ":" + (e && e.message || e)); };',
    'var clampStageIndex = function (i) { return Math.max(0, Math.min(STAGES.length - 1, Math.round(Number(i) || 0))); };',
    ''
  ].join('\n');
  const api = new Function(pre + '\n' + fns + '\nreturn { capture: captureTallyContinueToken, resume: resumeTallyContinueToken, clear: clearTallyContinueToken, store: function(){return store;}, state: function(){return {scene:scene, stageIndex:stageIndex, runStats:runStats, goldenSkillState:goldenSkillState, loadCalls:loadCalls, startCalls:startCalls, errors:errors};}, setScene:function(s){scene=s;}, setHearts:function(h){runStats.hearts=h;}, setProgressUnlock:function(n){progress.unlockedStage=n;}, setNow:function(t){NOW=t;} };')();

  // E1 正常抓取：写令牌
  ok('E1 score_tally + 有命 + 下一关已解锁 → 抓取成功', api.capture() === true);
  const tok = api.store()['k_tally'];
  ok('E2 令牌已落库且 nextStage=5', !!tok && tok.nextStage === 5, 'nextStage=' + (tok && tok.nextStage));
  ok('E3 令牌携带 runStats（hearts=2/score=8000/revivePotatoUsed=1）',
    !!tok && tok.runStats && tok.runStats.hearts === 2 && tok.runStats.score === 8000 && tok.runStats.revivePotatoUsed === 1);
  ok('E4 令牌携带黄金技能点 12', !!tok && tok.goldenPoints === 12);

  // E5 恢复：runStats 还原、loadStage(5)、startRun(false)、令牌焚毁
  api.state().runStats = { hearts: 0, score: 0, stages: 0 };   // 模拟内存已被清场
  api.state().goldenSkillState.points = 0;
  const resumed = api.resume();
  ok('E5 恢复返回 true', resumed === true);
  const st = api.state();
  ok('E6 runStats 整份还原（hearts=2, score=8000, 复活格数=1）',
    st.runStats.hearts === 2 && st.runStats.score === 8000 && st.runStats.revivePotatoUsed === 1);
  ok('E7 黄金技能点还原为 12', st.goldenSkillState.points === 12);
  ok('E8 loadStage 落在下一关（5）', st.loadCalls.length === 1 && st.loadCalls[0] === 5, 'calls=' + JSON.stringify(st.loadCalls));
  ok('E9 startRun(false)（保留 runStats，与「下一关」按钮同路径）', st.startCalls.length === 1 && st.startCalls[0] === false);
  ok('E10 令牌用后已焚毁', !api.store()['k_tally']);

  // E11 没命不抓
  api.setScene('score_tally'); api.setHearts(0);
  ok('E11 hearts=0 不抓', api.capture() === false && !api.store()['k_tally']);
  // E12 非计分板场景不抓
  api.setHearts(2); api.setScene('playing');
  ok('E12 非 score_tally 场景不抓', api.capture() === false && !api.store()['k_tally']);
  // E13 下一关未解锁 → [v339] 降级抓「重打本关」（活着保存必须能回）
  api.setScene('score_tally'); api.setProgressUnlock(4);
  const capOk = api.capture() === true;
  const tokReplay = api.store()['k_tally'];
  ok('E13 [v339] 下一关未解锁（unlockedStage=4 < next=5）→ 抓取成功且 nextStage=4（重打本关）', capOk && !!tokReplay && tokReplay.nextStage === 4, 'cap=' + capOk + ' nextStage=' + (tokReplay && tokReplay.nextStage));
  // E14 过期令牌：恢复失败并清除
  api.setProgressUnlock(6); api.capture();
  api.setNow(1000000 + 24 * 60 * 60 * 1000 + 1000);
  ok('E14 超 24h 令牌恢复失败且被清除', api.resume() === false && !api.store()['k_tally']);
  // E15 全程无未捕获异常
  ok('E15 stub 实跑零报错', st.errors.length === 0, st.errors.join(','));
})();

console.log('== F. 角标 ==');
ok('F1 角标已是 v325+', /ctx\.fillText\('v3\d\d', 8, h - 8\)/.test(game));

console.log('\n结论: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);

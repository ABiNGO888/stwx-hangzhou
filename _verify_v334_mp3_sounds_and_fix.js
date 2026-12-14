// [v334] 用户提供的两个音效接入 + 购买后跳选关修复验收
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const manifest = fs.readFileSync('audio_manifest.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (note ? ' —— ' + note : '')); }
}

const skinSeg = core.slice(core.indexOf('function playSkinUnlockSound'), core.indexOf('function playSkinUnlockSound') + 900);
const rewardSeg = core.slice(core.indexOf('function playPotatoRewardSound'), core.indexOf('function playPotatoRewardSound') + 500);
const equipSeg = core.slice(core.indexOf('function equipSelectedSkinFromPanel'), core.indexOf('function equipSelectedSkinFromPanel') + 1100);

ok('A1 清单注册 reward_potato.mp3', /reward_potato:\s+'res_core\/audio\/reward_potato\.mp3'/.test(manifest) && fs.existsSync('res_core/audio/reward_potato.mp3'));
ok('A2 清单注册 skin_unlock.mp3', /skin_unlock:\s+'res_core\/audio\/skin_unlock\.mp3'/.test(manifest) && fs.existsSync('res_core/audio/skin_unlock.mp3'));
// [v336] game.js 内嵌的 "./audio_manifest" 模块映射是运行时真正 require 到的副本 —— 两个新音效必须同步进这份拷贝，
//   否则清单缺失 → 解码缓存缺失 → playBuffer 永远回落合成音（v334 事故根因）。
const bundledSeg = game.slice(game.indexOf('"./audio_manifest"'), game.indexOf('"./bgm_manifest"'));
ok('A3 game.js 内嵌清单同步 reward_potato.mp3', bundledSeg.includes('res_core/audio/reward_potato.mp3'));
ok('A4 game.js 内嵌清单同步 skin_unlock.mp3', bundledSeg.includes('res_core/audio/skin_unlock.mp3'));
ok('A5 内嵌清单与独立清单条目数一致', (bundledSeg.match(/res_core\/audio\//g) || []).length >= (manifest.match(/res_core\/audio\//g) || []).length);
ok('B1 解锁音效：skin_unlock.mp3 优先', /playBuffer\('skin_unlock', 0\.9, 1\)/.test(skinSeg));
ok('B2 解锁音效：缓冲缺失回落合成琶音（不死音）', skinSeg.indexOf('playSoulAscend8BitSound') < 0 && skinSeg.indexOf('soul_ascend_8bit') < 0 && /var notes = \[523\.25, 587\.33/.test(skinSeg));
ok('C1 奖励音效：playPotatoRewardSound 定义，reward_potato.mp3 优先', /playBuffer\('reward_potato', 0\.85, 1\)/.test(rewardSeg));
ok('C2 挂点 earnGoldenPotato ×2 + grantGoldenPotato ×1（共 3 处非静默到账）', (core.match(/playPotatoRewardSound\(\); showToastMessage/g) || []).length === 3);
ok('C3 挂点 grantGoldenPotato（本地非静默）', /if \(!silent\) \{ playPotatoRewardSound\(\); showToastMessage\(\(label \? label \+ '：'/.test(core));
ok('C4 挂点 claim_login 云端到账', /playPotatoRewardSound\(\);   \/\/ \[v334\] 登录奖励到账音/.test(core));
ok('C5 挂点 credit_task 云端到账', /playPotatoRewardSound\(\);   \/\/ \[v334\] 任务奖励到账音/.test(core));
ok('C6 挂点 节气广告到账', /playPotatoRewardSound\(\);   \/\/ \[v334\] 广告番薯到账音/.test(core));
ok('D1 购买成功不跳选关（celebrate 活跃时跳过收面板/进选关）', /if \(skinCelebrate\.active && skinCelebrate\.skinId === def\.id\) return true;/.test(equipSeg) && equipSeg.indexOf('enterGameAfterSkinConfirm') > equipSeg.indexOf('skinCelebrate.active'));
ok('D2 购买链路仍先 startSkinCelebrate', /startSkinCelebrate\(def\.id\);/.test(core));
ok('E1 角标 ≥ v336', /ctx\.fillText\('v(33[6-9]|3[4-9]\d|\d{4,})', 8, h - 8\)/.test(game));

console.log('\n==== v334 结果: ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);

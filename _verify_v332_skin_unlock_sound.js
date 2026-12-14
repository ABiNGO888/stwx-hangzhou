// [v333] 皮肤解锁庆祝音效验收（v332 误用死亡兜底音 soul_ascend_8bit.wav，v333 换成纯合成「嘚嘚嘚嘚」上行琶音）
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (note ? ' —— ' + note : '')); }
}

const seg = core.slice(core.indexOf('function playSkinUnlockSound'), core.indexOf('function playSkinUnlockSound') + 900);

ok('A1 playSkinUnlockSound 定义', /function playSkinUnlockSound\(\)/.test(core));
ok('A2 不再引用死亡兜底音 soul_ascend_8bit（v332 误用已纠正）', seg.indexOf('soul_ascend_8bit') < 0 && seg.indexOf('playSoulAscend8BitSound') < 0);
ok('A3 不再引用彩带 finish_confetti（改 mp3 优先，合成兜底）', seg.indexOf('finish_confetti') < 0 && /playBuffer\('skin_unlock', 0\.9, 1\)/.test(seg));
ok('A4 「嘚嘚嘚嘚」快速上行：8 音 × 72ms 间隔', (seg.match(/i \* 0\.072/g) || []).length >= 2 && /523\.25, 587\.33, 659\.25, 783\.99, 880\.00, 1046\.50, 1174\.66, 1318\.51/.test(seg));
ok('A5 短促方波颗粒（0.072s 短音）', /playTone\('square', notes\[i\], notes\[i\] \* 1\.002, 0\.072/.test(seg));
ok('A6 后半段叠高八度闪音', /playTone\('triangle', notes\[i\] \* 2/.test(seg));
ok('A7 收尾亮和弦（3 声部）', (seg.match(/chordAt/g) || []).length >= 4);
ok('B1 startSkinCelebrate 起播音效（与发光过场同步）', /function startSkinCelebrate\(skinId\) \{[\s\S]{0,180}playSkinUnlockSound\(\);/.test(core));
ok('B2 确认「是」不叠 click 音', core.indexOf('[v332] 确认反馈音由 startSkinCelebrate') > 0);
ok('B3 executeSkinBuyAfterConfirm 内无 playUiClickSound（购买路径）', (core.slice(core.indexOf('function executeSkinBuyAfterConfirm'), core.indexOf('function executeSkinBuyAfterConfirm') + 1300).match(/playUiClickSound\(\)/g) || []).length === 0);
ok('B4 与死亡音型反向（死亡=下行 5 音，本音=上行 8 音）', core.indexOf('var notes = [523.25, 392.00, 311.13, 233.08, 174.61];') > 0);
ok('C1 角标 v333+', /ctx\.fillText\('v3\d\d', 8, h - 8\)/.test(game));

console.log('\n==== v333 结果: ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);

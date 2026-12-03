/**
 * V5.9.56 验证：复活广告判定按「3格额度 quotaLeft」而非「库存 bank」。
 * 关键回归场景：3格用尽(quotaLeft=0) + 库存=0 → 必须走短广告（旧逻辑会误判长广告）。
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime', 'core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime', 'render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS  ' + name); } else { fail++; console.log('  FAIL  ' + name + (extra ? '  -> ' + extra : '')); } }

// 复刻 syncRewardDialogAvailability 里的判定表达式（与源码保持一致）
function judge(quotaLeft, bank, usable, reviveMode) {
  var quotaExhaustedNow = quotaLeft <= 0;
  return {
    short: reviveMode && (quotaExhaustedNow || bank > 0) && usable,
    long:  reviveMode && !quotaExhaustedNow && bank <= 0 && usable
  };
}
function oldJudge(quotaLeft, bank, usable, reviveMode) {
  return {
    short: reviveMode && bank > 0 && usable,
    long:  reviveMode && bank <= 0 && usable
  };
}

console.log('\n--- 真值表（reviveMode=true, us able=true）---');
const cases = [
  // quotaLeft, bank, 说明
  { q: 0, b: 0, name: '3格用尽 + 库存=0（用户报告场景）' },
  { q: 0, b: 3, name: '3格用尽 + 还有库存' },
  { q: 2, b: 0, name: '额度未用尽 + 库存=0（此外规则）' },
  { q: 2, b: 3, name: '额度未用尽 + 有库存' },
  { q: 1, b: 1, name: '额度剩1 + 库存1' }
];
cases.forEach(c => {
  const n = judge(c.q, c.b, true, true);
  const o = oldJudge(c.q, c.b, true, true);
  console.log('  ' + c.name + ' → 新[short=' + n.short + ',long=' + n.long + '] 旧[short=' + o.short + ',long=' + o.long + ']');
});

const key = judge(0, 0, true, true);
const keyOld = oldJudge(0, 0, true, true);
ok('关键回归：3格用尽+库存=0 → 短广告=true', key.short === true);
ok('关键回归：3格用尽+库存=0 → 长广告=false', key.long === false);
ok('关键回归：旧逻辑在此场景确实误判长广告（证明修复有效）', keyOld.long === true && keyOld.short === false);
ok('此外规则：额度未用尽+库存=0 → 长广告=true', judge(2, 0, true, true).long === true);
ok('此外规则：额度未用尽+库存=0 → 短广告=false', judge(2, 0, true, true).short === false);
ok('广告不可用时短广告=false', judge(0, 0, false, true).short === false);
ok('非复活模式两种广告都=false', judge(0, 0, true, false).short === false && judge(2, 0, true, false).long === false);

// 源码特征检查
ok('源码判定已引入 quotaExhaustedNow', /var quotaExhaustedNow = quotaLeft <= 0;/.test(core));
ok('源码短广告条件含 quotaExhaustedNow', /potatoShortAdAvailable = reviveMode && \(quotaExhaustedNow \|\| bank > 0\)/.test(core));
ok('源码长广告条件含 !quotaExhaustedNow', /potatoLongAdAvailable = reviveMode && !quotaExhaustedNow && bank <= 0/.test(core));
ok('短广告复活补1颗闭环存在', /if \(bank <= 0\) earnGoldenPotato\('短广告复活补 1 颗', true\)/.test(core));
ok('诊断日志存在', /\[ad\] show reason=/.test(core));
ok('渲染底部文案已改为短广告主路径', /用尽看短广告复活（主路径）/.test(render));
ok('版本号 V5.9.56', /V5\.9\.56/.test(game));

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
process.exit(fail === 0 ? 0 : 1);

// V5.9.50 复活三档判定的真值表验证（把判定表达式按源码语义独立复现，逐档断言）
'use strict';
const REVIVE_QUOTA = 3;

function decide({ quotaUsed, bank, adUsable }) {
  const quotaLeft = Math.max(0, REVIVE_QUOTA - Math.max(0, quotaUsed | 0));
  const potatoAvailable       = bank > 0 && quotaLeft > 0;                 // ① 额度内直接扣
  const potatoShortAdAvail    = bank > 0 && quotaLeft <= 0 && adUsable;    // ② 额度用尽看短广告
  const potatoLongAdAvail     = bank <= 0 && adUsable;                     // ③ 库存=0 看长广告
  return { quotaLeft, potatoAvailable, potatoShortAdAvail, potatoLongAdAvail };
}
function label(d) {
  if (d.potatoAvailable) return 'DIRECT_POTATO';
  if (d.potatoShortAdAvail) return 'SHORT_AD_POTATO';
  if (d.potatoLongAdAvail) return 'LONG_AD_GRANT';
  return 'NONE';
}

const cases = [
  // name, quotaUsed, bank, adUsable, expect
  ['额度未满+有库存 → 直接扣番薯',        0, 5, true, 'DIRECT_POTATO'],
  ['额度用2格+有库存 → 直接扣番薯',        2, 5, true, 'DIRECT_POTATO'],
  ['额度刚满3格+有库存 → 短广告',          3, 5, true, 'SHORT_AD_POTATO'],
  ['额度超额+有库存 → 短广告',             4, 1, true, 'SHORT_AD_POTATO'],
  ['库存=0(额度未满) → 长广告领番薯',      1, 0, true, 'LONG_AD_GRANT'],
  ['库存=0(额度已满) → 长广告领番薯',      3, 0, true, 'LONG_AD_GRANT'],
  ['额度用尽+广告不可用 → 无路(等冷却)',   3, 5, false, 'NONE'],
  ['库存=0+广告不可用 → 无路(等冷却)',     0, 0, false, 'NONE'],
];

let pass = 0;
for (const [name, used, bank, adOk, expect] of cases) {
  const d = decide({ quotaUsed: used, bank, adUsable: adOk });
  const got = label(d);
  const ok = got === expect;
  if (ok) pass++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}  => ${got} (额度剩 ${d.quotaLeft})`);
}
console.log(`\n=== REVIVE TRUTH TABLE ${pass}/${cases.length} ===`);
if (pass !== cases.length) process.exit(1);
console.log('=== ALL PASS ===');

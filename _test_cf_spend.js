// 云函数 account.handleSpend：spendId 幂等回归（不连真云，用内存假 db 替换 wx-server-sdk）
// 用法：node _test_cf_spend.js
const path = require('path');
const Module = require('module');

const store = { doc: null };
const _ = { gte: v => ({ $gte: v }), inc: n => ({ $inc: n }), push: o => ({ $push: o }) };
function applyPatch(doc, patch) {
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v && typeof v === 'object' && '$inc' in v) doc[k] = (Number(doc[k]) || 0) + v.$inc;
    else if (v && typeof v === 'object' && '$push' in v) {
      const arr = Array.isArray(doc[k]) ? doc[k].slice() : [];
      (v.$push.each || []).forEach(x => arr.push(x));
      doc[k] = v.$push.slice ? arr.slice(v.$push.slice) : arr;
    } else doc[k] = v;
  }
}
const fakeDb = {
  createCollection: async () => {},
  command: _,
  collection: () => ({
    where: cond => ({
      limit: () => ({ get: async () => ({ data: store.doc ? [store.doc] : [] }) }),
      update: async ({ data }) => {
        if (!store.doc) return { stats: { updated: 0 } };
        if (cond.potatoBank && cond.potatoBank.$gte !== undefined && (Number(store.doc.potatoBank) || 0) < cond.potatoBank.$gte) {
          return { stats: { updated: 0 } };
        }
        applyPatch(store.doc, data);
        return { stats: { updated: 1 } };
      }
    }),
    add: async ({ data }) => { store.doc = Object.assign({ _id: 'doc1' }, data); return { _id: 'doc1' }; },
    doc: () => ({ update: async ({ data }) => { applyPatch(store.doc, data); return { stats: { updated: 1 } }; } })
  })
};

const stubPath = path.join(__dirname, '_stub_wx_server_sdk.js');
require('fs').writeFileSync(stubPath, `
module.exports = {
  init: function(){},
  DYNAMIC_CURRENT_ENV: 'test',
  getWXContext: function(){ return { OPENID: 'openid_test' }; },
  database: function(){ return global.__fakeDb; }
};`);
global.__fakeDb = fakeDb;
const orig = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'wx-server-sdk') return stubPath;
  return orig.call(this, request, ...rest);
};

const cf = require('./cloudfunctions/account/index.js');
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}

(async () => {
  // 建档：10 颗
  store.doc = { _id: 'doc1', playerId: 'openid_test', potatoBank: 10, totalEarned: 10, grantLog: [], tasks: {}, unlockedSkins: [] };
  console.log('\nT1 首次消耗 spendId=A：扣 3 → 7');
  let r = await cf.main({ action: 'spend', count: 3, spendId: 'A' });
  check('ok 且余额 7', r.ok === true && r.potatoBank === 7, r);
  check('spentIds 记录 A', Array.isArray(store.doc.spentIds) && store.doc.spentIds.includes('A'), store.doc.spentIds);

  console.log('\nT2 同 spendId=A 重放（响应丢失场景）：不得重复扣');
  r = await cf.main({ action: 'spend', count: 3, spendId: 'A' });
  check('幂等返回，余额仍 7', r.ok === true && r.potatoBank === 7 && r.dup === true, r);

  console.log('\nT3 新 spendId=B：正常扣 2 → 5');
  r = await cf.main({ action: 'spend', count: 2, spendId: 'B' });
  check('余额 5', r.ok === true && r.potatoBank === 5, r);

  console.log('\nT4 余额不足：insufficient 且不扣');
  r = await cf.main({ action: 'spend', count: 9, spendId: 'C' });
  check('code=insufficient 且余额 5', r.ok === false && r.code === 'insufficient' && r.potatoBank === 5, r);
  check('不足的 C 不写入 spentIds', !(store.doc.spentIds || []).includes('C'), store.doc.spentIds);

  console.log('\nT5 老客户端不带 spendId：仍可正常消耗（向后兼容）');
  r = await cf.main({ action: 'spend', count: 1 });
  check('余额 4', r.ok === true && r.potatoBank === 4, r);

  console.log('\nT6 流水可对账（grantLog 里每笔 spend 都有记录）');
  const spends = (store.doc.grantLog || []).filter(l => l.type === 'spend');
  check('3 笔消耗流水', spends.length === 3, spends.length);

  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();

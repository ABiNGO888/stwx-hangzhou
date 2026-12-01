/* 排名规则离线验收：从线上云函数源码里抽出真实实现（lbPlayerKey / lbToMs / lbAggregateBest），
   用 520 名合成玩家跑「提交 → 自动排名 → 名次顺移 → 第 500 名被挤出榜外」。
   纯内存，不写云端、不动现场数据。 */
const fs = require('fs');
const path = require('path');

const SRC = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/super_tongue_wx/cloudfunctions/offline_session/index.js';
const code = fs.readFileSync(SRC, 'utf8');

function grab(name) {
  const start = code.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing ' + name);
  let i = code.indexOf('{', start), depth = 0;
  for (let j = i; j < code.length; j++) {
    if (code[j] === '{') depth++;
    else if (code[j] === '}') { depth--; if (depth === 0) return code.slice(start, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}

const factory = new Function(grab('lbPlayerKey') + '\n' + grab('lbToMs') + '\n' + grab('lbAggregateBest') +
  '\nreturn { lbPlayerKey: lbPlayerKey, lbToMs: lbToMs, lbAggregateBest: lbAggregateBest };');
const lib = factory();

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('PASS ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL ' + label + (extra ? ' | ' + extra : '')); }
}

// —— 合成榜单：520 名玩家，每人 1~2 局（total = 2000 - i*3，最高 2000）——
const now = Date.now();
const rows = [];
const N = 520;
for (let i = 0; i < N; i++) {
  const total = 2000 - i * 3;
  const openid = 'oid_' + i;
  rows.push({ openid, name: 'P' + i, total, lastSessionId: 's_' + i, lastSubmittedAt: new Date(now - (N - i) * 1000) });
  if (i % 7 === 0) {   // 部分玩家多打一局（低分），验证「每人最高分一条」
    rows.push({ openid, name: 'P' + i, total: Math.max(0, total - 500), lastSessionId: 's2_' + i, lastSubmittedAt: new Date(now - (N - i) * 500) });
  }
}
const agg = lib.lbAggregateBest(rows);
ok(agg.length === N, '聚合后每人一条记录', 'rows=' + rows.length + ' players=' + agg.length);
ok(agg[0].total === 2000 && agg[N - 1].total === 2000 - 519 * 3, '按总分降序', agg[0].total + ' → ' + agg[N - 1].total);

function boardAfter(list) {
  return list.slice(0, 500).map(function (e, i) {
    return { rank: i + 1, name: (e.doc && e.doc.name) || '', total: e.total, pkey: e.pkey };
  });
}
const before = boardAfter(agg);
ok(before.length === 500, '榜面恒为 500 行', 'len=' + before.length);
ok(before[499].total === 2000 - 499 * 3, '第 500 名分数', String(before[499].total));
const dropped = agg[500];
ok(!!dropped, '第 501 名存在但不展示', dropped ? 'P(total=' + dropped.total + ')' : 'none');

// —— 插入一条新高分（模拟某地玩家结算上传：库里新增一行，再按每人最高分重新聚合）——
function appendAndAgg(raw, openid, name, total, sid, atMs) {
  raw.push({ openid, name, total, lastSessionId: sid, lastSubmittedAt: new Date(atMs) });
  return lib.lbAggregateBest(raw);
}
const NEW = { oid: 'oid_news', name: '新玩家', total: 2500, sid: 's_news' };
let raw = rows.slice();
let cur = appendAndAgg(raw, NEW.oid, NEW.name, NEW.total, NEW.sid, now);
let rank = -1;
for (let i = 0; i < cur.length; i++) if (cur[i].pkey === lib.lbPlayerKey({ openid: NEW.oid })) { rank = i + 1; break; }
ok(rank === 1, '新最高分自动排到第 1 名', 'rank=' + rank);
let b2 = boardAfter(cur);
ok(b2.length === 500, '榜面仍为 500 行', 'len=' + b2.length);
ok(b2[0].name === '新玩家' && b2[0].total === 2500, '第 1 名＝新玩家 2500');
ok(b2[1].total === 2000, '原第 1 名顺移为第 2 名', '第2名=' + b2[1].total);
ok(b2[499].total === 2000 - 498 * 3, '第 500 名顺移下移一位', String(b2[499].total));
const evicted = agg[499];
ok(!b2.some(function (r) { return r.pkey === evicted.pkey; }), '原第 500 名被挤出榜外',
  '原第500名 total=' + evicted.total);

// —— 插入一个中等分数：名次应落在中段，且榜尾再挤掉一名 ——
let cur2 = appendAndAgg(raw, 'oid_mid', '中段玩家', 1200, 's_mid', now + 10);
let rank2 = -1;
for (let i = 0; i < cur2.length; i++) if (cur2[i].pkey === lib.lbPlayerKey({ openid: 'oid_mid' })) { rank2 = i + 1; break; }
const b3 = boardAfter(cur2);
ok(rank2 > 1 && rank2 <= 500, '中等分数落在中段名次', 'rank=' + rank2);
ok(b3[rank2 - 1] && b3[rank2 - 1].total === 1200, '该名次行分数正确');
ok(b3.length === 500, '榜面仍为 500 行');

// —— 插入一个低于第 500 名的分数：不入榜 ——
let cur3 = appendAndAgg(raw, 'oid_low', '低分玩家', 100, 's_low', now + 20);
let rank3 = -1;
for (let i = 0; i < cur3.length; i++) if (cur3[i].pkey === lib.lbPlayerKey({ openid: 'oid_low' })) { rank3 = i + 1; break; }
ok(rank3 > 500, '低分玩家名次 > 500（不上榜）', 'rank=' + rank3);
const b4 = boardAfter(cur3);
ok(!b4.some(function (r) { return r.pkey === lib.lbPlayerKey({ openid: 'oid_low' }); }), '低分玩家不出现在榜面');

// —— 同一玩家再打一局更低分：仍取最高分（不重复占行）——
let cur4 = appendAndAgg(raw, NEW.oid, NEW.name, 900, 's_news2', now + 30);
const newRows = cur4.filter(function (e) { return e.pkey === lib.lbPlayerKey({ openid: NEW.oid }); });
ok(newRows.length === 1 && newRows[0].total === 2500, '同一玩家多条成绩只取最高分上榜',
  'rows=' + newRows.length + ' best=' + (newRows[0] && newRows[0].total));

console.log('\n=== ' + pass + '/' + (pass + fail) + ' ===');
process.exit(fail ? 1 : 0);

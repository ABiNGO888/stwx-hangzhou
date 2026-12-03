// 榜单「恢复真实分数」单测：从 index.html 提取页面真实函数，用云端实时数据断言。
// 只读，不改任何文件、不写库。运行：node _lb_restore_unit_test.js
const fs = require('fs');
const vm = require('vm');
const path = require('path');

// 可传入线上下载的真实 HTML 路径，验证「线上跑的就是这一份代码」
const HTML = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, '..', 'hangzhou_web_deploy_20261101', 'index.html');
const API = 'https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session';

let pass = 0, fail = 0;
function ck(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const h = fs.readFileSync(HTML, 'utf8');
const s = h.indexOf('    function lbDisplayScore(raw, prev) {');
const e = h.indexOf('    // [v93 榜单合并]', s);
if (s < 0 || e < 0) { console.error('FAIL 源码段提取失败'); process.exit(1); }
const code = h.slice(s, e);
const ctx = { ROWS: 500, console: console };
vm.createContext(ctx);
vm.runInContext(code, ctx);
console.log('提取源码段 = ' + code.length + ' bytes, buildBoardArray=' + typeof ctx.buildBoardArray);

(async () => {
  const r = await fetch(API, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'leaderboard_top', sessionId: '', limit: 500 })
  });
  const d = await r.json();
  const top = d.top || [];
  // 复刻网页 dedupeLeaderboard：同账号（name+avatarUrl）只留最高分
  const best = Object.create(null);
  for (const it of top) {
    const k = String(it.name || '微信玩家') + '|' + String(it.avatarUrl || '');
    if (!best[k] || (it.total || 0) > (best[k].total || 0)) best[k] = it;
  }
  const arr = Object.values(best)
    .sort((a, b) => (b.total || 0) - (a.total || 0))
    .map((x, i) => Object.assign({}, x, { rank: i + 1 }));
  console.log('云端 ok=%s 总榜=%s 返回=%d 去重真实账号=%d', d.ok, d.players, top.length, arr.length);

  const built = ctx.buildBoardArray(arr, null, null, null);
  const out = built.arr;
  const real = out.filter(x => !x.__fill);
  const fill = out.filter(x => x.__fill);
  const shown = out.map(x => x.shown);

  console.log('\n=== 断言 ===');
  ck('总行数 = 500', out.length === 500, '实际 ' + out.length);
  ck('真实账号 = ' + arr.length + ' / 虚拟补位 = ' + (500 - arr.length),
     real.length === arr.length && fill.length === 500 - arr.length,
     '实际 ' + real.length + ' / ' + fill.length);
  ck('真实行显示分 = 腾讯云真实 total（取消 -1000）',
     real.every(x => x.shown === x.total),
     'top3=' + real.slice(0, 3).map(x => x.total).join('/'));
  ck('虚拟账号显示分全部 >= 500',
     fill.every(x => x.shown >= 500),
     'min=' + Math.min.apply(null, fill.map(x => x.shown)) +
     ' max=' + Math.max.apply(null, fill.map(x => x.shown)));
  ck('虚拟账号分数严格递减',
     fill.every((x, i) => i === 0 || fill[i - 1].shown > x.shown));
  ck('整列 500 行显示分单调不增（零断崖）',
     shown.every((v, i) => i === 0 || shown[i - 1] >= v));
  ck('真实玩家名次/顺序不变（1..' + arr.length + ' 依次在前）',
     real.every((x, i) => x.rank === i + 1),
     '首=' + real[0].rank + ' 末=' + real[real.length - 1].rank);
  ck('虚拟行仍排在真实行之后（未插进中段）',
     out.findIndex(x => x.__fill) === real.length);
  ck('虚拟首位低于榜尾真实分（衔接无缝）',
     fill[0].shown < real[real.length - 1].shown,
     '榜尾真实=' + real[real.length - 1].shown + ' 虚拟首位=' + fill[0].shown);
  // [2026-11-27 修复] 原断言把「临界区」写死为绝对分数区间 [999,1007]：当年真实分被 -1000
  // 处理时，这段是真实分与虚拟补位的交错带（曾出 1003→999→999 反升）。取消 -1000 恢复真实分后，
  // 榜单分数整体上涨（榜尾真实已达 1484），[999,1007] 内真实账号归零，v.length>=3 恒不成立 → 恒 FAIL。
  // 这是数据夹具脆弱误报，非线上回归（衔接无缝 + 零断崖两条断言已证明榜单显示正常）。
  // 改为按「真实末段 + 虚拟首段」动态取衔接带，守护同一性质（衔接处显示分不反升），不受分数漂移影响。
  ck('原临界区 1003→999→999 不再反升（动态衔接带）',
     (() => {
       const seam = real.slice(-5).map(x => x.shown).concat(fill.slice(0, 5).map(x => x.shown));
       return seam.length >= 2 && seam.every((x, i) => i === 0 || seam[i - 1] >= x);
     })(),
     (() => {
       const tail = real.slice(-5).map(x => x.shown), head = fill.slice(0, 5).map(x => x.shown);
       return '衔接带=' + tail.join(',') + '|' + head.join(',') +
              ' ; 旧写死999-1007段真实账号=' + real.filter(x => x.total >= 999 && x.total <= 1007).length;
     })());
  ck('mePos（无我方高亮时）保持 null/未定义', !built.mePos, '实际 ' + built.mePos);

  console.log('\n=== 榜单抽样 ===');
  console.log('真实 top3 : ' + real.slice(0, 3).map(x => x.name + ' ' + x.shown).join(' | '));
  console.log('真实末3   : ' + real.slice(-3).map(x => x.name + ' ' + x.shown).join(' | '));
  console.log('虚拟首3   : ' + fill.slice(0, 3).map(x => x.name + ' ' + x.shown).join(' | '));
  console.log('虚拟末3   : ' + fill.slice(-3).map(x => x.name + ' ' + x.shown).join(' | '));

  console.log('\n=== ' + (fail === 0 ? 'RESTORE VERIFY PASS' : 'RESTORE VERIFY FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(ex => { console.error('ERROR', ex); process.exit(1); });

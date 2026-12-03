// 500强排行榜离线单测：从店2.0 index.html 抽取榜单核心函数，用真实云端数据验证
// 验证点：① 500 行铺满无空白 ② 显示分单调不增 ③ 虚拟行分数>=LB_FILL_MIN ④ 补位确定性（同输入同输出）
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', '_deploy_hangzhou_dian2_20261124', 'index.html'), 'utf8');

// 切出 lbDisplayScore(4256) ~ buildBoardArray 结束区段
const start = html.indexOf('function lbDisplayScore');
const endMark = 'function buildBoardArray';
const end = html.indexOf(endMark, start);
if (start < 0 || end < 0) { console.error('FAIL: 切片失败'); process.exit(1); }
// buildBoardArray 之后取到 renderBoard 共用渲染之前 —— 直接切到 fillList 前即可
const end2 = html.indexOf('function fillList', end);
let slice = html.slice(start, end2);
// 去掉缩进即可 eval；提供 ROWS 常量与 LB_FILL 容器
const sandbox = { ROWS: 500 };
const ctx = `
var ROWS = 500;
${slice}
`;
let api;
try {
  api = new Function(ctx + '; return { lbDisplayScore, makeFillRows, buildBoardArray };')();
} catch (e) { console.error('FAIL: eval 异常', e.message); process.exit(1); }

const top = JSON.parse(fs.readFileSync(path.join(__dirname, '_lb_top_check.json'), 'utf8')).top;

function assert(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else console.log('PASS:', msg); }

// 场景A：真实 500 行 → 无补位、单调不增
let r = api.buildBoardArray(top, null, null, null);
assert(r.arr.length === 500, `A1 真实500行铺满 (${r.arr.length})`);
let mono = true; for (let i = 1; i < r.arr.length; i++) if ((r.arr[i].shown || 0) > (r.arr[i - 1].shown || 0)) mono = false;
assert(mono, 'A2 显示分单调不增');
assert(r.arr.filter(x => x.__fill).length === 0, 'A3 无虚拟补位行');
assert(r.arr[0].rank === 1 && r.arr[0].name === '杭州店2.0测试', 'A4 榜首正确');

// 场景B：只有 3 行真实 → 补 497 行、严格>=500、单调
const top3 = top.slice(0, 3);
r = api.buildBoardArray(top3, null, null, null);
assert(r.arr.length === 500, `B1 补位后仍500行 (${r.arr.length})`);
const fills = r.arr.filter(x => x.__fill);
assert(fills.length === 497, `B2 补位497行 (${fills.length})`);
mono = true; for (let i = 1; i < r.arr.length; i++) if ((r.arr[i].shown || 0) > (r.arr[i - 1].shown || 0)) mono = false;
assert(mono, 'B3 合并后单调不增');
assert(fills.every(x => x.shown >= 500), 'B4 虚拟行分数>=LB_FILL_MIN(500)');
// 严格递减校验（补位段）
let strict = true; for (let i = 1; i < fills.length; i++) if (!(fills[i].shown < fills[i - 1].shown)) strict = false;
assert(strict, 'B5 虚拟段严格递减');

// 场景C：确定性 —— 同输入两次结果一致
const r2 = api.buildBoardArray(top3, null, null, null);
assert(JSON.stringify(r.arr) === JSON.stringify(r2.arr), 'C1 补位确定性（同输入同输出）');

// 场景D：0 行真实 → 全 500 行虚拟、末位 >=500
r = api.buildBoardArray([], null, null, null);
assert(r.arr.length === 500, 'D1 空榜补满500行');
assert(r.arr.every(x => x.shown >= 500), 'D2 全虚拟行分数>=500');
mono = true; for (let i = 1; i < r.arr.length; i++) if ((r.arr[i].shown || 0) > (r.arr[i - 1].shown || 0)) mono = false;
assert(mono, 'D3 全虚拟榜单调不增');

console.log(process.exitCode ? '=== 500强榜单单测存在失败 ===' : '=== 500强榜单单测全绿 ===');

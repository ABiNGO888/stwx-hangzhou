// _verify_leaderboard_self.js  [v242 → v278]
// 铁律：榜单只显示云端真实上榜数据，本地分一律不得自造排名行；未上榜状态必须如实显示。
// 背景：v242 曾改为 myScore>0 才插入本地自造行；v278 用户定案（2026-12-13）彻底删除——
//       测试机本地攒的分（如「坚挺中年」）被自造成总榜第 1 名，属假名次。
//       云端榜里没有自己＝没上榜，个人页走「本机还没有上榜成绩」未上榜态。
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8').replace(/\r\n/g, '\n');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8').replace(/\r\n/g, '\n');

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

console.log('=== A. 榜单视图：本机无成绩不插自己 ===');
const viewBody = extractFn(core, 'computeGlobalLeaderboardView') || '';
ok('A1 提取到 computeGlobalLeaderboardView', viewBody.length > 0, viewBody ? '' : 'body 未取到');
ok('[v278] 本地分不再自造排名行（云端榜没有自己＝不插入，杜绝假名次）',
  !/rows\.push\(\{ id: '', playerId: myId/.test(viewBody) &&
  /本地分一律不再自造排名行/.test(viewBody));
ok('A3 榜上已有自己记录时仍标 isCurrent（正常玩家行为不变）',
  /rows\[j\]\.isCurrent = true; foundSelf = true;/.test(viewBody));
ok('A4 myRank 初值为 0（0 = 本机未上榜）', /var myRank = 0;/.test(viewBody));
ok('A5 未上榜时击败率不得算成 100%', /var beatPercent = myRank > 0 \?/.test(viewBody), '否则 myRank=0 会被 clamp 成 100%');
ok('A6 视图暴露 hasSelf 给渲染层', /hasSelf: myRank > 0/.test(viewBody));

console.log('\n=== B. 自动滚动：未上榜视为不在榜上 ===');
const scrollBody = extractFn(core, 'startLeaderboardAutoScroll') || '';
ok('B1 myRank 允许取 0', /Math\.max\(0, Math\.round\(Number\(view\.myRank\) \|\| 0\)\)/.test(scrollBody));
ok('B2 myRank=0 判为未上榜（滚到末页提示行）', /leaderboardNotOnList = !\(myRank > 0\) \|\|/.test(scrollBody));

console.log('\n=== C. 渲染：「我的战绩」未上榜态 ===');
ok('C1 渲染层读取 hasSelf', /var hasSelf = cfg\.globalLeaderboardView \? !!cfg\.globalLeaderboardView\.hasSelf : true;/.test(render));
ok('C2 myRank 允许取 0', /Math\.max\(0, Math\.round\(Number\(cfg\.globalLeaderboardView\.myRank\) \|\| 0\)\)/.test(render));
ok('C3 未上榜文案存在', /本机还没有上榜成绩/.test(render) && /先吃一局，成绩就会出现在榜上/.test(render));
ok('C4 未上榜分支用 if/else 包裹在「你已击败」之前',
  /\} else \{\n\s*\/\/ 大字「你已击败/.test(render));
ok('C5 奖牌只在已上榜且前 3 时显示', /var isTop3 = myRank > 0 && myRank <= 3;/.test(render));
ok('C6 未上榜时总分行显示 0', /ctx\.fillText\('0', cx, py\(1022\)\)/.test(render));
ok('C7 未上榜分支已闭合（cheer 之后紧跟右括号）',
  /ctx\.fillText\(cheer, cx, py\(1160\)\);[\s\S]{0,300}?\n      \}\n    \}/.test(render));

console.log('\n=== D. 反向保护：正常玩家不受影响 ===');
ok('[v278] 自造插入代码已彻底删除（不是保留条件）',
  !/rows\.push\(\{ id: '',/.test(viewBody));
ok('D2 云端记录合并逻辑未被改动（score 取 max）',
  /rows\[j\]\.score = Math\.max\(rows\[j\]\.score, myScore\)/.test(viewBody));

console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);

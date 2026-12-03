// 未定义函数调用扫描（2026-11-15）
// 起因：`skinUnlockTipRemain()` 从未定义，每帧 draw 抛 ReferenceError（被外层 catch 吞成 [caught] draw #N），
//      整块画面一帧都画不出来 → 全黑屏。node --check 只查语法，查不出"调用了不存在的函数"。
// 做法：逐行扫描（不剥注释，避免把正则字面量 /xxx/ 误当注释把后文吞掉）→
//      跳过整行注释 → 收集本文件声明（function / var|let|const / 赋值 / 形参 / catch 参数）→
//      与本文件内"无点号前缀"的调用名比对 → 差额即可疑（JS 内置与惯用全局走白名单）。
// 局限：同名跨文件调用、字符串里的调用可能误报，故输出为"需人工确认"而非硬断言；
//      但只要出现真正每帧调用的未定义函数，一定会被列出来。
// 用法：node _undef_fn_check.js
const fs = require('fs');
const path = require('path');

const FILES = ['game.js', 'runtime/core_runtime.js', 'runtime/render_runtime.js', 'openDataContext/index.js'];

const BUILTIN = new Set(['Object','Array','Function','String','Number','Boolean','Symbol','Error',
  'TypeError','RangeError','Date','RegExp','Promise','Map','Set','WeakMap','WeakSet','JSON','Math',
  'parseInt','parseFloat','isNaN','isFinite','decodeURI','decodeURIComponent','encodeURI',
  'encodeURIComponent','escape','unescape','setTimeout','clearTimeout','setInterval','clearInterval',
  'requestAnimationFrame','cancelAnimationFrame','console','require','module','exports','define',
  'importScripts','postMessage','eval','Image','Audio','AudioContext','webkitAudioContext',
  'OffscreenCanvas','Path2D','DOMParser','XMLHttpRequest','fetch','atob','btoa','structuredClone',
  'queueMicrotask','wx','GameGlobal','getApp','Page','Component','App','Behavior','globalThis']);

const KEYWORDS = new Set(['if','for','while','switch','catch','function','return','typeof','new',
  'delete','void','in','of','do','else','try','finally','throw','case','default','with','yield','await']);

// 已逐条人工核实过的误报（正则字面量 / CSS 字符串 / 提示文案 / 带 typeof 守卫的全局），
// 每条都注明出处，避免以后有人以为这里在"掩盖问题"。
const KNOWN_FALSE_POSITIVE = new Set([
  'hz1_',                  // game.js:258  正则 /^hz1_([A-Za-z0-9_-]{12,24})$/ 的字面量内容
  'kzf_',                  // game.js:267  正则 /^kzf_([A-Za-z0-9_-]{1,20})$/ 的字面量内容
  'user',                  // game.js:667  正则 /user (?:deny|reject)/ 的字面量内容
  'rgba',                  // 多处         CSS 颜色字符串 'rgba(...)'
  'L',                     // core:1575    正则 /^L(\d+)$/ 的字面量内容
  '__resetPotatoLedger',   // core:4446    console.warn 里的提示文案，不是调用
  'Blob'                   // core:6250    new Blob(...)，前面有 typeof Blob === 'undefined' 守卫
]);

function collectDeclared(src) {
  const d = new Set();
  let m;
  if ((m = src.match(/\bfunction\s+([A-Za-z_$][\w$]*)/g))) {
    m.forEach(function (s) { d.add(s.replace(/^function\s+/, '')); });
  }
  const reVar = /\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)/g;
  while ((m = reVar.exec(src))) d.add(m[1]);
  const reAssign = /(?:^|[;{}\n,]|\breturn\b)\s*([A-Za-z_$][\w$]*)\s*=(?!=|>)/g;
  while ((m = reAssign.exec(src))) d.add(m[1]);
  const reParams = /function\s*[A-Za-z_$\w]*\s*\(([^)]*)\)|\(([^)]*)\)\s*=>|([A-Za-z_$][\w$]*)\s*=>/g;
  while ((m = reParams.exec(src))) {
    String(m[1] || m[2] || m[3] || '').split(',').forEach(function (p) {
      const nm = p.trim().replace(/^\.\.\./, '').split(/[=:]/)[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(nm)) d.add(nm);
    });
  }
  const reCatch = /catch\s*\(([^)]*)\)/g;
  while ((m = reCatch.exec(src))) {
    String(m[1]).split(',').forEach(function (p) {
      const nm = p.trim().split(/[=:]/)[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(nm)) d.add(nm);
    });
  }
  return d;
}

function collectCalls(src) {
  const calls = new Map();
  const lines = src.split('\n');
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const t = line.trim();
    if (!t || t.indexOf('//') === 0 || t.indexOf('*') === 0 || t.indexOf('/*') === 0) continue;
    // 去掉行尾注释再找调用，避免 `// foo()` 被判为调用
    const cut = line.indexOf('//');
    const body = cut >= 0 ? line.slice(0, cut) : line;
    const re = /(^|[^A-Za-z0-9_$.])([A-Za-z_$][\w$]*)\s*\(/g;
    let m;
    while ((m = re.exec(body))) {
      const nm = m[2];
      if (KEYWORDS.has(nm) || BUILTIN.has(nm) || KNOWN_FALSE_POSITIVE.has(nm)) continue;
      if (!calls.has(nm)) calls.set(nm, li + 1);
    }
  }
  return calls;
}

let bad = 0;
for (const rel of FILES) {
  const full = path.join(process.cwd(), rel);
  if (!fs.existsSync(full)) { console.log('跳过(不存在): ' + rel); continue; }
  const src = fs.readFileSync(full, 'utf8');
  const declared = collectDeclared(src);
  const calls = collectCalls(src);
  const missing = [];
  for (const [nm, ln] of calls) if (!declared.has(nm)) missing.push([nm, ln]);
  if (missing.length) {
    console.log('\n⚠ ' + rel + ' 可疑 ' + missing.length + ' 处:');
    missing.sort(function (a, b) { return a[1] - b[1]; }).forEach(function (x) {
      console.log('   行 ' + x[1] + ' → ' + x[0] + '()');
    });
    bad += missing.length;
  } else {
    console.log('✓ ' + rel + '（' + calls.size + ' 个调用全部有声明）');
  }
}
console.log('');
if (bad === 0) { console.log('=== UNDEF FN CHECK PASS ==='); process.exit(0); }
console.log('=== UNDEF FN CHECK: ' + bad + ' 处需人工确认 ===');
process.exit(1);

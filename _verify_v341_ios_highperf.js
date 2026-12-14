// [v341] iOS 高性能模式接入验收：云测运行性能 iOS CPU 过高（iPhone11 96.2% / 16PM 57.1%）的官方对症方案。
// 前提：①game.json 声明 iOSHighPerformance；②严格模式合规（高性能模式强制严格，隐式全局会报错）；
// ③iOS 内存限额更严（3G+ 机型安全线 1.2~1.3G）→ 高性能模式下 dpr 强制 1.0 留余量；
// ④未开通 MP 后台开关时配置不生效、行为不变（普通模式完全兼容）。
const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } }

const gj = fs.readFileSync('game.json', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const render = fs.readFileSync('runtime/render_runtime.js', 'utf8');

ok('B1 game.json 声明 iOSHighPerformance:true', /"iOSHighPerformance"\s*:\s*true/.test(gj));

// 严格模式合规扫描：行首赋值给「全文件无 var/let/const 声明且非函数参数」的标识符 = 隐式全局（严格模式下抛错）
function scanImplicitGlobals(src) {
  const declared = new Set(['var','let','const','function','if','for','while','return','switch','case','else','try','catch','new','typeof','this','window','document','true','false','null','undefined','arguments','require','module','exports']);
  let m;
  const declRe = /\b(?:function\s*[\w$]*\s*\(([^)]*)\)|var\s+([^;\n]+)|let\s+([^;\n]+)|const\s+([^;\n]+))/g;
  while ((m = declRe.exec(src))) {
    const raw = m[1] || m[2] || m[3] || m[4] || '';
    raw.split(/[,=]/).forEach(p => { const n = p.trim().match(/^[\w$]+/); if (n) declared.add(n[0]); });
  }
  const multiRe = /\b(?:var|let|const)\s+([\w$]+(?:\s*,\s*[\w$]+)+)\s*[=;]/g;
  while ((m = multiRe.exec(src))) { m[1].split(',').forEach(p => { const n = p.trim().match(/^[\w$]+/); if (n) declared.add(n[0]); }); }
  const bad = [];
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i].match(/^(?!\s*(?:\/\/|\/\*|\*))(?:\s*)([A-Za-z_$][\w$]*)\s*(?:=[^=]|\+=|-=|\*=|\/=|\+\+|--)/);
    if (a && !declared.has(a[1])) bad.push((i + 1) + ': ' + lines[i].trim().slice(0, 80));
  }
  return bad;
}
ok('B2 game.js 无隐式全局（严格模式合规）', scanImplicitGlobals(game).length === 0);
ok('B3 core_runtime.js 无隐式全局', scanImplicitGlobals(core).length === 0);
ok('B4 render_runtime.js 无隐式全局', scanImplicitGlobals(render).length === 0);

// 高性能模式下的内存护栏：dpr 强制 1.0（启动画布 + 运行时画布两处）
ok('B5 启动画布高性能模式 dpr→1.0', /isIOSHighPerformanceMode\) bootDprCap = 1\.0/.test(game));
ok('B6 运行时画布高性能模式 dpr→1.0', /isIOSHighPerformanceMode\) dprCap = 1\.0/.test(core));

// 未进入高性能模式的平台（Android / 低版本微信 / 开关未开通）：GameGlobal.isIOSHighPerformanceMode
// 为 undefined，try/catch 读取不抛错，dprCap 走原分级 —— 兼容性护栏。
ok('B7 dpr 覆写用 try/catch 包裹（普通模式零影响）', (core.match(/try \{ if \(typeof GameGlobal !== 'undefined' && GameGlobal\.isIOSHighPerformanceMode\) dprCap = 1\.0; \} catch \(eHpDpr\) \{\}/g) || []).length === 1);

ok('B8 角标 v341（正则放宽，≥v341）', /ctx\.fillText\('v34[1-9]', 8, h - 8\)/.test(game));

console.log('\n==== v341 结果: ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);

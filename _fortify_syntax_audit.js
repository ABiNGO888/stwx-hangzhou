// 游戏深度保护插件 · 加固前语法体检（AST 级，对应官方文档 10018 语法限制）
// 用法: node _fortify_syntax_audit.js
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const FILES = [
  'game.js',
  'runtime/core_runtime.js',
  'runtime/render_runtime.js',
  'runtime/portal_effect.js',
  'runtime/portal_effect_config.js',
  'runtime/portal_shader_source.js',
  'openDataContext/index.js',
];

// 递归遍历 AST
function walk(node, visit, parent, key) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(n => walk(n, visit, parent, key)); return; }
  if (typeof node.type === 'string') visit(node, parent, key);
  for (const k of Object.keys(node)) {
    if (k === 'parent') continue;
    const v = node[k];
    if (v && typeof v === 'object') walk(v, visit, node, k);
  }
}

let totalIssues = 0;

for (const rel of FILES) {
  const full = path.join(__dirname, rel);
  if (!fs.existsSync(full)) { console.log(`[跳过] ${rel} 不存在`); continue; }
  const src = fs.readFileSync(full, 'utf8');
  let ast;
  try {
    ast = acorn.parse(src, { ecmaVersion: 2020, sourceType: 'script', allowHashBang: true, locations: true });
  } catch (e) {
    console.log(`[解析失败] ${rel}: ${e.message}`);
    totalIssues++;
    continue;
  }
  const issues = [];
  const loc = n => `行${n.loc ? n.loc.start.line : '?'}`;

  // 1) eval / with
  walk(ast, (n) => {
    if (n.type === 'Identifier' && n.name === 'eval') issues.push(`${loc(n)} eval() 使用 → 加固失败`);
    if (n.type === 'WithStatement') issues.push(`${loc(n)} with 语句 → 加固失败`);
  });

  // 2) Function.prototype.toString / .name / class.name 反射（官方明确禁用）
  walk(ast, (n) => {
    if (n.type === 'MemberExpression' && !n.computed) {
      const p = n.property && n.property.name;
      if (p === 'toString' || p === 'name') {
        // 只看调用 toString() 或读取 .name；输出为"需人工确认"级别
        const objSrc = src.slice(Math.max(0, n.start - 40), n.end);
        issues.push(`${loc(n)} 反射读取 .${p} → 需确认不是函数/类再获取名字 (${objSrc.replace(/\s+/g,' ').slice(-50)})`);
      }
    }
    if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression') {
      const c = n.callee;
      if (c.object && c.object.type === 'MemberExpression' && c.object.property && c.object.property.name === 'getOwnPropertyDescriptor') {
        issues.push(`${loc(n)} getOwnPropertyDescriptor → 需确认不是取函数 name`);
      }
    }
  });

  // 3) 对 const 变量重新赋值 (assign_to_const)
  const constNames = new Set();
  walk(ast, (n) => {
    if (n.type === 'VariableDeclaration' && n.kind === 'const') {
      n.declarations.forEach(d => { if (d.id && d.id.type === 'Identifier') constNames.add(d.id.name); });
    }
  });
  walk(ast, (n, parent, key) => {
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'Identifier' && constNames.has(n.left.name)) {
      // 排除内层作用域同名遮蔽的粗略检查：仅报告
      issues.push(`${loc(n)} 对 const ${n.left.name} 赋值 → assign_to_const 加固失败`);
    }
    if ((n.type === 'UpdateExpression') && n.argument && n.argument.type === 'Identifier' && constNames.has(n.argument.name)) {
      issues.push(`${loc(n)} 对 const ${n.argument.name} 自增/减 → 加固失败`);
    }
  });

  // 4) TDZ 粗检：同一函数体内 let/const 声明前被引用（同一标识符，声明在点之后）
  //    只做函数/程序体顶层近似，避免误报；报告为"需人工确认"
  function tdzScan(body, scopeLabel) {
    if (!Array.isArray(body)) return;
    const declPos = new Map(); // name -> 首次声明的 start
    for (const stmt of body) {
      if (stmt.type === 'VariableDeclaration' && (stmt.kind === 'let' || stmt.kind === 'const')) {
        for (const d of stmt.declarations) if (d.id && d.id.type === 'Identifier' && !declPos.has(d.id.name)) declPos.set(d.id.name, stmt.start);
      }
    }
    for (const stmt of body) {
      walk(stmt, (n) => {
        if (n.type === 'Identifier' && declPos.has(n.name) && n.start < declPos.get(n.name)) {
          // 排除属性名、声明 id 自身
          if (n.parent_ignore) return;
          issues.push(`${loc(n)} [TDZ?] ${scopeLabel} 中 ${n.name} 在声明前被引用 → 需人工确认`);
        }
      });
    }
  }
  tdzScan(ast.body, '全局');
  walk(ast, (n) => {
    if (/Function/.test(n.type) && n.body && n.body.type === 'BlockStatement') tdzScan(n.body.body, '函数');
  });

  const uniq = [...new Set(issues)];
  const hard = uniq.filter(x => /加固失败|assign_to_const|eval\(\)|with 语句|解析失败/.test(x));
  const soft = uniq.filter(x => !hard.includes(x));
  const kb = (fs.statSync(full).size / 1024).toFixed(1);
  console.log(`\n===== ${rel} (${kb} KB) =====`);
  console.log(`硬性问题(必失败): ${hard.length}  软提示(需确认): ${soft.length}`);
  hard.forEach(x => console.log('  [X] ' + x));
  soft.slice(0, 30).forEach(x => console.log('  [?] ' + x));
  if (soft.length > 30) console.log(`  ... 另有 ${soft.length - 30} 条软提示`);
  totalIssues += hard.length;
}

console.log(`\n========== 硬性问题合计: ${totalIssues} ==========`);
console.log(totalIssues === 0 ? '结论: 无官方 10018 硬性阻断语法，具备加固条件。' : '结论: 存在硬性阻断项，须先修复再加固。');

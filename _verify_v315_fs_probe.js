/* [v315] 编辑器文件系统「探测式抛错」清理 + 同步 API 语义修正
 *
 * 现场（2026-12-14 12:30 截图，scene=editor → scene=playing）：
 *   [caught] cb:wx:getFileSystemManager.readdirSync #1..#5  readdirSync:fail no such file or directory http://usr/Maps/
 *   [caught] cb:wx:getFileSystemManager.rmdirSync   #1..#3  rmdirSync:fail   no such file or directory http://usr/Maps/
 *   [caught] cb:wx:getFileSystemManager.mkdirSync   #2..#3  mkdirSync:fail   file already exists        http://usr/TOOLS/
 *   [reporter] error: Maximum call stack size exceeded  → shouldIgnoreError → Array.some → errorReport
 *
 * 判据：readdirSync 5 次 = EDITOR_LEGACY_MAP_DIRECTORIES 里 5 个非 TOOLS 名字；rmdirSync 3 次 = 其中
 *   叫 maps/Maps/MAPS 的三个；mkdirSync #2#3 = TOOLS 已存在仍被无条件创建。全部来自 editorEnsureCanonicalMapDirectory
 *   的一次性迁移，不是每帧循环。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? '  → ' + extra : '')); }
}

console.log('== A. 源码断言 ==');
ok('A1 editorEnsureDirectory 先探存在再 mkdir', /if \(editorFsPathExists\(fs, pathValue\)\) return;\s*\n\s*try \{ fs\.mkdirSync\(pathValue, true\); \}/.test(core));
ok('A2 legacy 目录 readdirSync 前判存在', /if \(editorFsPathExists\(fs, legacyDir\)\) \{\s*\n\s*try \{ names = fs\.readdirSync\(legacyDir\); \}/.test(core));
ok('A3 rmdir 前判存在', /if \(!editorFsPathExists\(fs, legacyDir\)\) return;/.test(core));
ok('A4 列表页 readdirSync 前判存在', /if \(!editorFsPathExists\(listingFs, resolved\)\) return files;/.test(core));
ok('A5 原生目录同样判存在', /names = editorFsPathExists\(editorNativeFs, resolved\) \? editorNativeFs\.readdirSync\(resolved\) : \[\];/.test(core));
ok('A6 同步方法异常必须 rethrow', /if \(\/Sync\$\/\.test\(String\(key\)\)\) throw eObjCall;/.test(core));
ok('A7 accessSync / statSync 为静默探测', /var WX_QUIET_OBJ_METHODS = \{ accessSync: 1, statSync: 1 \};/.test(core) && /if \(!WX_QUIET_OBJ_METHODS\[key\]\) reportCaughtError/.test(core));
ok('A8 不吞异步回调（success/fail/complete 仍上报）', /reportCaughtError\('cb:wx:' \+ tag, e\)/.test(core));

console.log('\n== B. 假文件系统实跑 editor 目录逻辑 ==');
const start = core.indexOf('var editorNativeToolsChecked = false;');
const end = core.indexOf('function ensureEditorFileDialogState()');
ok('B0 切片定位成功', start > 0 && end > start, 'start=' + start + ' end=' + end);
const slice = core.slice(start, end);

function makeFs(initDirs, initFiles) {
  const dirs = (initDirs || []).slice();
  const files = Object.assign({}, initFiles || {});
  const calls = [];
  const exists = (p) => dirs.indexOf(p) >= 0 || Object.prototype.hasOwnProperty.call(files, p);
  const childNames = (p) => {
    const prefix = p.replace(/\/$/, '') + '/';
    const out = [];
    dirs.concat(Object.keys(files)).forEach((full) => {
      if (full.indexOf(prefix) !== 0) return;
      const rest = full.slice(prefix.length);
      if (!rest || rest.indexOf('/') >= 0) return;
      if (out.indexOf(rest) < 0) out.push(rest);
    });
    return out;
  };
  return {
    calls,
    dirs,
    files,
    accessSync(p) { calls.push(['access', p, exists(p)]); if (!exists(p)) throw new Error('accessSync:fail no such file or directory ' + p); },
    mkdirSync(p) { calls.push(['mkdir', p, exists(p)]); if (dirs.indexOf(p) >= 0) throw new Error('mkdirSync:fail file already exists ' + p); dirs.push(p); },
    readdirSync(p) { calls.push(['readdir', p, exists(p)]); if (dirs.indexOf(p) < 0) throw new Error('readdirSync:fail no such file or directory ' + p); return childNames(p); },
    rmdirSync(p) { calls.push(['rmdir', p, exists(p)]); if (dirs.indexOf(p) < 0) throw new Error('rmdirSync:fail no such file or directory ' + p); dirs.splice(dirs.indexOf(p), 1); },
    renameSync(a, b) { calls.push(['rename', a, exists(a)]); if (!exists(a)) throw new Error('renameSync:fail no such file ' + a); if (files[a] !== undefined) { files[b] = files[a]; delete files[a]; } },
    readFileSync(p) { calls.push(['readFile', p, exists(p)]); if (files[p] === undefined) throw new Error('readFileSync:fail no such file or directory ' + p); return files[p]; },
    writeFileSync(p, t) { calls.push(['writeFile', p, true]); files[p] = t; },
    unlinkSync(p) { calls.push(['unlink', p, exists(p)]); if (files[p] === undefined) throw new Error('unlinkSync:fail no such file'); delete files[p]; },
    statSync(p) { calls.push(['stat', p, exists(p)]); if (!exists(p)) throw new Error('statSync:fail no such file'); return { isDirectory: () => dirs.indexOf(p) >= 0 }; }
  };
}

function buildStub(fakeFs) {
  return {
    wx: { env: { USER_DATA_PATH: 'http://usr' }, getFileSystemManager: () => fakeFs },
    require: () => null,
    console: console,
    Math: Math, Number: Number, String: String, Object: Object, Array: Array, Date: Date, isNaN: isNaN
  };
}

function loadEditorFs(fakeFs) {
  const stub = buildStub(fakeFs);
  const factory = new Function('S', 'with(S){' + slice + '\nreturn {ensure:editorEnsureCanonicalMapDirectory, ensureDir:editorEnsureDirectory, list:editorListJsonFilesFromDirectory};}');
  return factory(stub);
}

// 断言：任何「对不存在的路径做 readdir/rmdir」或「对已存在的路径做 mkdir」都算违规
function violations(calls) {
  return calls.filter((c) => {
    const [op, , wasExisting] = c;
    if (op === 'readdir' || op === 'rmdir') return wasExisting === false;
    if (op === 'mkdir') return wasExisting === true;
    return false;
  });
}

// B1 冷启动：usr 存在，TOOLS / legacy 全不存在
{
  const fake = makeFs(['http://usr'], {});
  const api = loadEditorFs(fake);
  const dir = api.ensure();
  ok('B1 冷启动返回 http://usr/TOOLS', dir === 'http://usr/TOOLS', dir);
  ok('B2 冷启动零违规调用（无「不存在还 readdir/rmdir」、无「已存在还 mkdir」）',
    violations(fake.calls).length === 0, JSON.stringify(violations(fake.calls)));
  const mkdirCalls = fake.calls.filter((c) => c[0] === 'mkdir');
  ok('B3 TOOLS 只创建一次', mkdirCalls.length === 1 && mkdirCalls[0][1] === 'http://usr/TOOLS', JSON.stringify(mkdirCalls));
  ok('B4 legacy 目录一次 readdirSync 都不发', fake.calls.filter((c) => c[0] === 'readdir').length === 0);
}

// B5 二次调用（TOOLS 已存在）：不允许再 mkdir
{
  const fake = makeFs(['http://usr', 'http://usr/TOOLS'], {});
  const api = loadEditorFs(fake);
  api.ensure();
  api.ensureDir('http://usr/TOOLS');
  ok('B5 已存在目录不再 mkdirSync', fake.calls.filter((c) => c[0] === 'mkdir').length === 0, JSON.stringify(fake.calls));
  ok('B6 已存在目录零违规', violations(fake.calls).length === 0);
}

// B7 真的有 legacy maps 内容：迁移到 TOOLS，并清掉空目录
{
  const fake = makeFs(['http://usr', 'http://usr/maps'], { 'http://usr/maps/stage_a.json': '{"stages":[]}' });
  const api = loadEditorFs(fake);
  api.ensure();
  ok('B7 legacy 文件已迁入 TOOLS', fake.files['http://usr/TOOLS/stage_a.json'] === '{"stages":[]}', JSON.stringify(Object.keys(fake.files)));
  ok('B8 迁移后源文件已移除', fake.files['http://usr/maps/stage_a.json'] === undefined);
  ok('B9 空 legacy 目录被删除', fake.dirs.indexOf('http://usr/maps') < 0, JSON.stringify(fake.dirs));
  ok('B10 迁移过程零违规', violations(fake.calls).length === 0, JSON.stringify(violations(fake.calls)));
}

// B11 列表页：目录不存在时返回空数组而不是抛错
{
  const fake = makeFs(['http://usr'], {});
  const api = loadEditorFs(fake);
  let listOk = false, listVal = null;
  try { listVal = api.list(); listOk = Array.isArray(listVal); } catch (e) { listOk = false; listVal = String(e && e.message); }
  ok('B12 TOOLS 缺失时列表返回空数组且不抛', listOk && listVal.length === 0, JSON.stringify(listVal));
}

// B13 列表页：有文件时按名列出
{
  const fake = makeFs(['http://usr', 'http://usr/TOOLS'], { 'http://usr/TOOLS/m1.json': '{"stages":[]}', 'http://usr/TOOLS/readme.txt': 'x' });
  const api = loadEditorFs(fake);
  const list = api.list();
  ok('B13 只列出 json', list.length === 1 && list[0].name === 'm1.json', JSON.stringify(list.map((f) => f.name)));
  ok('B14 列表零违规', violations(fake.calls).length === 0);
}

console.log('\n== C. 回归：改动没有碰玩法路径 ==');
ok('C1 关号位置推导仍在（v311）', /var FORMAL_STAGE_COUNT = Math\.max\(1, STAGES\.length - MAIN_STAGE_START\)/.test(core) && /function formalStageNumber\(index\)/.test(core));
ok('C2 stageBgAssetFor 仍在（v312）', /stageBgAssetFor/.test(core) || fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8').indexOf('stageBgAssetFor') > 0);
ok('C3 playerPinnedByWalls 仍在（v313）', /function playerPinnedByWalls\(\)/.test(core));
ok('C4 visitedCities 仍在（v314）', /visitedCities/.test(core));
ok('C5 safeCloudCall 仍在（v310）', /function safeCloudCall\(opts\)/.test(core));

console.log('\n==== ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail === 0 ? 0 : 1);

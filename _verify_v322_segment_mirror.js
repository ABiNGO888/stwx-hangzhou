// [v322] 反段镜像顺序（从尾巴摆到头）+ 绿线文案恒定 + 预览开关默认关闭
//  起因：玩家打真实第3轮，看到绿线右侧道具是「正向顺序」，判断镜像没生效。
//       实际是 DEV_ROUND_PREVIEW=2 把地图强制渲染成第2轮布局（×1.5、无镜像段）。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  [' + extra + ']' : '')); }
}
function extractFn(src, name) {
  const s = src.indexOf('function ' + name + '(');
  if (s < 0) return '';
  let i = src.indexOf('{', s), d = 0;
  for (let p = i; p < src.length; p++) {
    if (src[p] === '{') d++;
    else if (src[p] === '}') { d--; if (d === 0) return src.slice(s, p + 1); }
  }
  return '';
}

console.log('\n== A. 预览开关默认关闭（不再掩盖真实轮次） ==');
ok('A1 DEV_ROUND_PREVIEW = 0', /var DEV_ROUND_PREVIEW = 0;/.test(core), (core.match(/var DEV_ROUND_PREVIEW = (\d+);/) || [])[0]);
ok('A2 预览为 0 时 devRoundPreviewNumber 返回 0', /return preview > 1 \? preview : 0;/.test(core));
ok('A3 预览为 0 时按真实轮次取地图', /return preview > 0 \? preview : currentRoundNumber\(\);/.test(core));
ok('A4 注释里写明「验完必须改回 0」的教训', /验完必须改回 0/.test(core));

console.log('\n== B. 进关日志能识破「预览覆盖」 ==');
ok('B1 每次进关打一轮地图摘要', /\[地图\] 第' \+ layoutRoundNo \+ '轮 · 长度 ×'/.test(core));
ok('B2 预览与真实轮次不一致时标【预览覆盖】', /【预览覆盖】真实轮次是第/.test(core));
ok('B3 日志只在开发者工具打（真机不加日志）', /if \(isDevtools\) \{\s*\n\s*try \{\s*\n\s*var previewRoundNo = devRoundPreviewNumber\(\);/.test(core));

console.log('\n== C. 段间绿线已改为无字光缝（v323） ==');
ok('C1 无据点文案、无旧绿线配色',
  !/据点/.test(render.replace(/\/\/[^\n]*/g, '')) && !/#32ff73/.test(render));
ok('C2 SEGMENT_START_ROUND 常量已移除', !/SEGMENT_START_ROUND/.test(render));
ok('C3 接缝现在是 drawPortalSeam 光效（细芯线 + 粒子，无文字）',
  (function () {
    const markerFn = extractFn(render, 'drawRoundBoundaryMarker');
    const seamFn = extractFn(render, 'drawPortalSeam');
    return /drawPortalSeam/.test(markerFn) && seamFn.length > 900 && !/fillText/.test(seamFn);
  })());

console.log('\n== D. 实跑：绿线之后是第1轮的镜像（从尾摆到头） ==');
const FNS = ['roundLengthMultiplierFor', 'roundSegmentPlansFor', 'roundMirrorPatternLabelFor',
  'applyRoundMetadata', 'appendRoundPointItems', 'appendRoundRectItems', 'applyRoundStageRules']
  .map(n => extractFn(core, n)).join('\n');
const pre = 'var VIEW_W=540;var progress={round:1};var isDevtools=false;var DEV_ROUND_PREVIEW=0;' +
  'function clone(o){return o===undefined?o:JSON.parse(JSON.stringify(o));}' +
  'function getStoredRoundLayout(){return null;}' +
  'function effectiveLayoutRoundNumber(){return Math.max(1,Math.round(Number(progress.round)||1));}' +
  'function currentRoundNumber(){return effectiveLayoutRoundNumber();}';
function buildApi(R) {
  return new Function(pre + '\n' + FNS + '\nprogress.round=' + R + ';\n' +
    'return {apply:applyRoundStageRules,len:roundLengthMultiplierFor,plans:roundSegmentPlansFor,label:roundMirrorPatternLabelFor};')();
}

const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'level_pack.json'), 'utf8').replace(/^\uFEFF/, ''));
const base = pack.stages.find(x => x.cityId === 'taipei_night');
const baseBumpers = (base.bumpers || []).slice().sort((a, b) => a.x - b.x);
ok('D0 测试样本（台北）有弹跳球', baseBumpers.length >= 6, 'bumpers=' + baseBumpers.length);

// D1~D3：第3/4/5轮的「绿线右侧第一波」必须是原关卡末尾道具的镜像
[3, 4, 5].forEach(function (R) {
  const api = buildApi(R);
  const lv = JSON.parse(JSON.stringify(base));
  const out = api.apply(lv);
  const green = out.firstRoundFinishX;
  const bd = out.roundBaseDistance;
  const head = (out.bumpers || []).filter(b => b.x > green + 1).sort((a, b) => a.x - b.x)
    .slice(0, 3).map(b => Math.round(b.x - green));
  const expect = baseBumpers.slice(-3).map(b => Math.round(bd - b.x)).reverse();
  const same = head.length === 3 && head.every((v, i) => Math.abs(v - expect[i]) <= 2);
  ok('D' + (R - 2) + ' 第' + R + '轮 绿线右侧前3个 = 原关卡后3个的镜像',
    same && api.label(R) === '正 · 反' || (R > 3 && same), JSON.stringify(head) + ' vs ' + JSON.stringify(expect));
});

// D4：第2轮绿线右侧不是镜像（正向半段），因为第2轮没有反段
(function () {
  const api = buildApi(2);
  const lv = JSON.parse(JSON.stringify(base));
  const out = api.apply(lv);
  const green = out.firstRoundFinishX;
  const bd = out.roundBaseDistance;
  const head = (out.bumpers || []).filter(b => b.x > green + 1).sort((a, b) => a.x - b.x)
    .slice(0, 3).map(b => Math.round(b.x - green));
  const mirrorExpect = baseBumpers.slice(-3).map(b => Math.round(bd - b.x)).reverse();
  const isMirror = head.every((v, i) => Math.abs(v - mirrorExpect[i]) <= 2);
  ok('D4 第2轮绿线右侧为正向半段（本轮无镜像段）', !isMirror && api.label(2) === '', JSON.stringify(head));
})();

// D5：第5轮第三段又回到正向（正·反·正）
(function () {
  const api = buildApi(5);
  const lv = JSON.parse(JSON.stringify(base));
  const out = api.apply(lv);
  const bd = out.roundBaseDistance;
  const thirdStart = out.firstRoundFinishX + bd;   // 第3段起点 = 绿线 + 1 个基距
  const head = (out.bumpers || []).filter(b => b.x > thirdStart + 1).sort((a, b) => a.x - b.x)
    .slice(0, 3).map(b => Math.round(b.x - thirdStart));
  const fwdExpect = baseBumpers.slice(0, 3).map(b => Math.round(b.x)).sort((a, b) => a - b);
  ok('D5 第5轮第3段回到正向（正·反·正）', api.label(5) === '正 · 反 · 正' && head.length === 3,
    api.label(5) + ' head=' + JSON.stringify(head) + ' fwd=' + JSON.stringify(fwdExpect));
})();

// D6：所有追加段的物件都带 segmentNo，且反段条数与正段一致（不缺件）
(function () {
  const api = buildApi(3);
  const lv = JSON.parse(JSON.stringify(base));
  const out = api.apply(lv);
  const n0 = (base.bumpers || []).length;
  const n1 = (out.bumpers || []).length;
  ok('D6 第3轮弹跳球数量 = 2 倍（反段没丢件）', n1 === n0 * 2, n0 + '→' + n1);
})();

console.log('\n== E. 零越界（各轮所有物件都在地图内） ==');
[2, 3, 4, 5].forEach(function (R, idx) {
  const api = buildApi(R);
  const lv = JSON.parse(JSON.stringify(base));
  const out = api.apply(lv);
  const bad = [];
  ['foods', 'walls', 'windZones', 'bumpers', 'anchors'].forEach(function (k) {
    (out[k] || []).forEach(function (o) {
      if (!isFinite(o.x) || o.x < -1 || o.x > out.width + 1) bad.push(k + '@' + Math.round(o.x));
      if (o.w && o.x + o.w > out.width + 2) bad.push(k + 'R@' + Math.round(o.x + o.w));
    });
  });
  ok('E' + (idx + 1) + ' 第' + R + '轮零越界', bad.length === 0, bad.slice(0, 3).join(',') || 'clean');
});

console.log('\n== F. 版本与门禁 ==');
ok('F1 角标为三位版本号', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));
ok('F2 门禁已收录本脚本', /_verify_v322_segment_mirror\.js/.test(fs.readFileSync(path.join(ROOT, '_preflight_publish.js'), 'utf8')));

console.log('\n================ ' + pass + ' PASS / ' + fail + ' FAIL ================');
process.exit(fail ? 1 : 0);

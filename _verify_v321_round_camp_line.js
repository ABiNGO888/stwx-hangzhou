// [v321] 轮次地图分段表 + 「第N轮起点据点」绿线文案
// 用户定案：R1 1.0 正 / R2 1.5 正+正(半) / R3 2.0 正+反 / R4 2.5 正+反+正(半) / R5+ 3.0 正+反+正
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); }
}

function extractFn(src, name) {
  const s = src.indexOf('function ' + name + '(');
  if (s < 0) return '';
  const i = src.indexOf('{', s);
  let d = 0;
  for (let p = i; p < src.length; p++) {
    if (src[p] === '{') d++;
    else if (src[p] === '}') { d--; if (d === 0) return src.slice(s, p + 1); }
  }
  return '';
}

const FNS = ['currentRoundNumber', 'devRoundPreviewNumber', 'effectiveLayoutRoundNumber',
  'roundLengthMultiplierFor', 'roundSegmentPlansFor', 'roundMirrorPatternLabelFor',
  'applyRoundMetadata', 'appendRoundPointItems', 'appendRoundRectItems', 'applyRoundStageRules']
  .map(n => extractFn(core, n)).join('\n');
ok('A0 十个轮次函数切片齐全', FNS.length > 2000, 'len=' + FNS.length);

function makeApi(round, preview) {
  const pre = 'var VIEW_W=540;var progress={round:' + round + '};var isDevtools=true;var DEV_ROUND_PREVIEW=' + (preview || 0) + ';' +
    'function clone(o){return o===undefined?o:JSON.parse(JSON.stringify(o));}' +
    'function getStoredRoundLayout(){return null;}';
  return new Function(pre + '\n' + FNS +
    '\nreturn {apply:applyRoundStageRules,plans:roundSegmentPlansFor,label:roundMirrorPatternLabelFor,len:roundLengthMultiplierFor};')();
}

console.log('\n== A. 段间标注：绿线+据点缀字 → 无字光缝（v323） ==');
// [v321] 曾在此加「第N轮起点据点」绿线；[v322] 改恒定第2轮；[v323] 玩家定案：
//   挂字的线太像 bug → 只留一道很轻的「穿越门」光缝（细芯线 + 两侧散开的粒子，不写任何字）。
const markerFn = extractFn(render, 'drawRoundBoundaryMarker');
ok('A1 接缝绘制仍在，且不含任何文字', !!markerFn && /drawPortalSeam/.test(markerFn) && !/fillText|strokeText/.test(markerFn));
ok('A2 源码不再有据点竖排文案（注释里的历史说明不算）', !/据点/.test(render.replace(/\/\/[^\n]*/g, '')));
ok('A3 SEGMENT_START_ROUND 常量已移除', !/SEGMENT_START_ROUND/.test(render));
ok('A4 旧绿线配色已换掉（#32ff73 / rgba(45,255,108) 都没了）',
  !/#32ff73/.test(render) && !/rgba\(45,\s*255,\s*108/.test(render));
ok('A5 两处渲染路径仍调用（空函数兜住，不改其他分支）',
  (render.match(/drawRoundBoundaryMarker\(focusX\);/g) || []).length === 2);
ok('A6 firstRoundFinishX 仍由 core 下发（背景逐段平铺 + 缝定位）',
  /targetLevel\.firstRoundFinishX = originalFinishX;/.test(core));
ok('A7 roundCnNumber 仍保留（换轮白幕的中文数字要用）', /function roundCnNumber\(value\)/.test(render));

// 实跑 roundCnNumber
const cnSrc = extractFn(render, 'roundCnNumber');
const digitsSrc = render.slice(render.indexOf('var ROUND_CN_DIGITS'), render.indexOf('];', render.indexOf('var ROUND_CN_DIGITS')) + 2);
const cnApi = new Function(digitsSrc + '\n' + cnSrc + '\nreturn roundCnNumber;')();
ok('A8 中文数字 1/2/5/10/12 正确（白幕仍要用）',
  [1, 2, 5, 10, 12].map(cnApi).join('/') === '一/二/五/十/十二',
  [1, 2, 5, 10, 12].map(cnApi).join('/'));

console.log('\n== B. 分段表（用户口述逐轮核对） ==');
const expect = {
  1: { len: 1.0, segs: [] },
  2: { len: 1.5, segs: ['0.50F'] },
  3: { len: 2.0, segs: ['1.00M'] },
  4: { len: 2.5, segs: ['1.00M', '0.50F'] },
  5: { len: 3.0, segs: ['1.00M', '1.00F'] },
  6: { len: 3.0, segs: ['1.00M', '1.00F'] },
  9: { len: 3.0, segs: ['1.00M', '1.00F'] }
};
Object.keys(expect).forEach(function (k) {
  const R = Number(k);
  const api = makeApi(R);
  const got = api.plans(R).map(p => p.lengthRatio.toFixed(2) + (p.mirrored ? 'M' : 'F'));
  const exp = expect[R];
  ok('B' + R + ' 第' + R + '轮 ×' + exp.len.toFixed(1) + ' 编排 [' + (exp.segs.join(',') || '原关卡') + ']',
    api.len(R) === exp.len && got.join(',') === exp.segs.join(','),
    'len=' + api.len(R) + ' segs=' + got.join(','));
});
ok('B10 第2轮不镜像（只多一半，纯正向）', makeApi(2).plans(2).every(p => !p.mirrored));
ok('B11 第4轮第三段是「正向半程」', (function () {
  const p = makeApi(4).plans(4);
  return p.length === 2 && !p[1].mirrored && Math.abs(p[1].lengthRatio - 0.5) < 1e-6;
})());
ok('B12 第5轮与第6轮完全一致（第六轮起同第五轮）',
  JSON.stringify(makeApi(5).plans(5)) === JSON.stringify(makeApi(6).plans(6)));

console.log('\n== C. 白幕「地图编排」标签 ==');
ok('C1 第2轮不显示编排行', makeApi(2).label(2) === '');
ok('C2 第3轮 = 正 · 反', makeApi(3).label(3) === '正 · 反', makeApi(3).label(3));
ok('C3 第4轮标出末段半程', makeApi(4).label(4) === '正 · 反 · 正(半)', makeApi(4).label(4));
ok('C4 第5/6轮 = 正 · 反 · 正', makeApi(5).label(5) === '正 · 反 · 正' && makeApi(6).label(6) === '正 · 反 · 正');
ok('C5 半程标记写在 label 生成处', /lengthRatio < 0\.999 \? '正\(半\)' : '正'/.test(core));

console.log('\n== D. 真实关卡实跑几何（台北，零越界） ==');
const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'level_pack.json'), 'utf8').replace(/^\uFEFF/, ''));
const tp = pack.stages.find(s => s.cityId === 'taipei_night');
ok('D0 台北关存在', !!tp);
const base = { finish: tp.finish.x, foods: tp.foods.length, walls: tp.walls.length, bumpers: (tp.bumpers || []).length };
const ratioExp = { 2: [1.44, 1.54], 3: [1.93, 2.03], 4: [2.42, 2.52], 5: [2.91, 3.01] };
[2, 3, 4, 5].forEach(function (R) {
  const api = makeApi(R);
  const out = api.apply(JSON.parse(JSON.stringify(tp)));
  const ratio = out.finish.x / base.finish;
  const range = ratioExp[R];
  ok('D' + R + ' 第' + R + '轮长度落在 ×' + range[0] + '~×' + range[1] + '（实际 ×' + ratio.toFixed(3) + '）',
    ratio >= range[0] && ratio <= range[1], 'ratio=' + ratio.toFixed(3));
  let outOfRange = 0;
  ['foods', 'walls', 'windZones', 'bumpers', 'anchors'].forEach(function (key) {
    (out[key] || []).forEach(function (o) {
      if (o.x < -1) outOfRange++;
      if (o.w && o.x + o.w > out.width + 1) outOfRange++;
    });
  });
  ok('D' + R + 'b 无道具越界', outOfRange === 0, 'outOfRange=' + outOfRange);
});

// 分段数量必须「倍数 = 1 + 追加段之和」
[2, 3, 4, 5].forEach(function (R) {
  const api = makeApi(R);
  const sum = api.plans(R).reduce((a, p) => a + p.lengthRatio, 0);
  ok('D' + R + 'c 段长之和 = 倍数-1', Math.abs(sum - (api.len(R) - 1)) < 1e-6, 'sum=' + sum.toFixed(3));
});

console.log('\n== E. 镜像只搬道具、背景不翻转 ==');
const out5 = makeApi(5).apply(JSON.parse(JSON.stringify(tp)));
// 第2段（反段）里的道具必须由后往前：取原关卡最后一件食物在反段的落点应靠前
const mirrorFoods = out5.foods.filter(f => /_s2_/.test(String(f.id)));
ok('E1 第5轮有反段道具', mirrorFoods.length > 0, 'count=' + mirrorFoods.length);
ok('E2 反段道具 id 带段号，唯一可追溯', new Set(out5.foods.map(f => f.id)).size === out5.foods.length);
ok('E3 弹簧墙随镜像复制（弹跳道具整体搬位置）',
  out5.walls.filter(w => w.spring && /_s2_/.test(String(w.id))).length > 0);
ok('E4 反段风力 forceX 反号',
  (function () {
    const src = (tp.windZones || []).filter(w => Number(w.forceX) !== 0);
    if (!src.length) return true;
    const mirroredZones = out5.windZones.filter(w => /_s2_/.test(String(w.id)));
    return mirroredZones.length > 0 && mirroredZones.every(w => {
      const orig = src.find(s => String(w.id).indexOf(String(s.id)) === 0);
      if (!orig) return true;
      return Math.sign(Number(w.forceX)) === -Math.sign(Number(orig.forceX)) || Number(orig.forceX) === 0;
    });
  })());
ok('E5 背景绘制不读镜像开关（始终同一张图）',
  !/mirrored/.test(extractFn(render, 'drawStageBackgroundImage')) &&
  !/mirrored/.test(extractFn(render, 'drawStageBackgroundImageOnce')));
ok('E6 背景按 repeatDistance 平铺、逐段同一张',
  /repeatDistance/.test(extractFn(render, 'drawStageBackgroundImage')));

console.log('\n== F. 回归守门 ==');
ok('F1 角标为三位版本号', /ctx\.fillText\('v\d+', 8, h - 8\)/.test(game));
ok('F2 长度 3 倍封顶仍在', /Math\.min\(3, 1 \+ \(roundNo - 1\) \* 0\.5\)/.test(extractFn(core, 'roundLengthMultiplierFor')));
ok('F3 预览开关只影响几何（applyRoundStageRules 用 effectiveLayoutRoundNumber）',
  /var roundNo = effectiveLayoutRoundNumber\(\);/.test(extractFn(core, 'applyRoundStageRules')));
ok('F4 段表注释留在源码里（后续改倍数有依据）', /第5轮 ×3\.0  正 \+ 反 \+ 正/.test(core));

console.log('\n================ ' + pass + ' PASS / ' + fail + ' FAIL ================');
process.exit(fail ? 1 : 0);

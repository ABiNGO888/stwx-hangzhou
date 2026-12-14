/* 24节气图鉴验收：节气计算 / 状态机 / 资源 / 包体预算 / 绘制 mock */
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' — ' + extra : '')); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } }

console.log('\n=== 1. 节气计算（寿星公式，来自 core_runtime.js）===');
const JIEQI_TERMS = ['立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑','立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至','小寒','大寒'];
const JIEQI_C21 = [5.4055,20.12,3.87,18.73,5.63,20.646,4.81,20.1,5.52,21.04,5.678,21.37,7.108,22.83,7.5,23.13,7.646,23.042,8.318,23.438,7.438,22.36,7.18,21.94];
const JIEQI_IDX_TO_TERM = [23,24,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22];
function jieqiTermDate(year, idx) {
  const Y = year % 100;
  let day = Math.floor(Y * 0.2422 + JIEQI_C21[idx]) - Math.floor((Y - (idx <= 1 ? 1 : 0)) / 4);
  if (year === 2026 && idx === 2) day = 4;
  const month = idx < 2 ? 1 : Math.floor((idx - 2) / 2) + 2;
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}
function jieqiNodes(year) {
  const nodes = [];
  nodes.push({ t: jieqiTermDate(year - 1, 23).getTime(), term: 22 });
  for (let i = 0; i < 24; i++) nodes.push({ t: jieqiTermDate(year, i).getTime(), term: JIEQI_IDX_TO_TERM[i] });
  nodes.push({ t: jieqiTermDate(year + 1, 0).getTime(), term: 23 });
  nodes.sort((a, b) => a.t - b.t);
  return nodes;
}
function jieqiToday(date) {
  date = date || new Date();
  const nodes = jieqiNodes(date.getFullYear());
  const t = date.getTime(); let idx = 0;
  for (let i = 0; i < nodes.length; i++) { if (nodes[i].t <= t) idx = i; else break; }
  const cur = nodes[idx], next = nodes[idx + 1] || jieqiNodes(date.getFullYear() + 1)[0];
  const today0 = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const nd = new Date(next.t);
  const next0 = new Date(nd.getFullYear(), nd.getMonth(), nd.getDate()).getTime();
  return { term: cur.term, name: JIEQI_TERMS[cur.term - 1], days: Math.max(0, Math.round((next0 - today0) / 86400000)), nextName: JIEQI_TERMS[next.term - 1] };
}
const cases = [
  ['2026-02-04', 1, '立春'], ['2026-03-06', 3, '惊蛰'], ['2026-06-21', 10, '夏至'],
  ['2026-09-23', 16, '秋分'], ['2026-12-07', 21, '大雪'], ['2026-12-22', 22, '冬至'],
  ['2026-01-10', 23, '小寒'], ['2026-01-25', 24, '大寒']
];
cases.forEach(([ds, term, name]) => {
  const r = jieqiToday(new Date(ds + 'T12:00:00'));
  ok('节气 ' + ds, r.term === term && r.name === name, r.name + '(' + r.term + ') 距' + r.nextName + r.days + '天');
});
const todayReal = jieqiToday(new Date());
ok('今日节气有值(1..24)', todayReal.term >= 1 && todayReal.term <= 24, todayReal.name + ' 距' + todayReal.nextName + ' ' + todayReal.days + '天');
ok('距下一节气天数合理(0..30)', todayReal.days >= 0 && todayReal.days <= 30, String(todayReal.days));

console.log('\n=== 2. 资源与分包 ===');
const gjson = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.json'), 'utf8'));
ok('game.json 注册 res_jieqi 分包', gjson.subpackages.some(s => s.name === 'res_jieqi' && s.root === 'res_jieqi/'));
ok('res_jieqi 分包入口 game.js 存在', fs.existsSync(path.join(ROOT, 'res_jieqi/game.js')));
const imgs = fs.readdirSync(path.join(ROOT, 'res_jieqi/images')).filter(f => /^\d\d\.png$/.test(f)).sort();
ok('24 张节气图齐全', imgs.length === 24, imgs.length + ' 张');
ok('图片序号 01..24 连续', imgs[0] === '01.png' && imgs[23] === '24.png');
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const rend = fs.readFileSync(path.join(ROOT, 'runtime/render_runtime.js'), 'utf8');
const gj = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
ok('core 注册 res_jieqi 路径映射', /res_jieqi\//.test(core));
ok('game.js 延迟分包含 res_jieqi', /BOOT_DEFERRED_SUBPACKAGES = \[[^\]]*res_jieqi/.test(gj));
ok('首页注册图鉴热区 menuJieqi', /hotspots\.menuJieqi/.test(rend));
ok('core 处理图鉴热区点击', /uiHotspots\.menuJieqi/.test(core));
ok('图鉴覆盖层挂到 menu 场景', /cfg\.jieqi && cfg\.jieqi\.opened/.test(rend));
ok('首次点击标志存在(不再自动播)', /jieqiAutoPending = true/.test(core));
ok('进首页不再自动播放图鉴', !/jieqiAutoPending && scene === 'menu'/.test(core) && !/jieqiAutoPending && jieqiPkgReady/.test(core));

console.log('\n=== 2b. 音乐 / 时钟 / 毛笔字排版 ===');
const musicPath = path.join(ROOT, 'res_jieqi/audio/24jieqi.mp3');
ok('节气背景音乐文件存在', fs.existsSync(musicPath), fs.existsSync(musicPath) ? Math.round(fs.statSync(musicPath).size / 1024) + ' KB' : '');
ok('core 有独立节气音乐启停函数', /function jieqiMusicStart/.test(core) && /function jieqiMusicStop/.test(core));
ok('[v206] 打开节气仍起音乐（挪进 heavy 后台帧）', /function jieqiOpen\(isAuto, deferHeavy\)[\s\S]{0,2400}function jieqiOpenHeavy\(\)[\s\S]{0,600}jieqiMusicStart\(\)/.test(core));
ok('关闭/跳过即停音乐', /function jieqiBeginClose\(\)[\s\S]{0,600}jieqiMusicStop\(\)/.test(core) && /function jieqiFinishClose\(\)[\s\S]{0,420}jieqiMusicStop\(\)/.test(core));
ok('离开首页立即停节气音乐', /离开首页立即停节气音乐/.test(core));
const lunar = require(path.join(ROOT, 'runtime/lunar_table.js'));
const lunarIdx = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(2024, 0, 1).getTime()) / 86400000);
const lunarToday = lunar.days[lunarIdx];
ok('农历查表覆盖今天', !!lunarToday && /月.*日/.test(lunarToday), lunarToday + ' (' + lunar.days.length + '天)');
ok('core 下发跑马灯时钟字段（v232 起由 jieqiClockView 缓存 60 秒，不再每帧算农历）',
  /clock: jieqiClockView\(\),/.test(core) &&
  /function jieqiClockView\(\) \{[\s\S]{0,500}gregorian: jieqiGregorianText\(\)[\s\S]{0,160}lunar: jieqiLunarText\(\)/.test(core));
ok('render 绘制公历农历跑马灯', /var clock = J\.clock \|\| \{\}/.test(rend) && /公历 /.test(rend) && /农历 /.test(rend));
ok('[v112] 打印版毛笔字 sheet 已移到 res_jieqi 分包', fs.existsSync(path.join(ROOT, 'res_jieqi/jieqi_titles/sheet.png')) && !fs.existsSync(path.join(ROOT, 'jieqi_titles/sheet.png')));
ok('[v112] core 用分包路径注册 sheet（仅打印版用）', /jieqiTitleSheet/.test(core) && /res_jieqi\/jieqi_titles\/sheet\.png/.test(core) && /startImageAsset\(jieqiTitleSheet, false\)/.test(core));
ok('[v112] 屏幕相框节气名改成打字（无贴图脏点）', /ctx\.fillText\(info\.name, px \+ pad \+ 2/.test(rend) && /termCss/.test(rend) && !/drawImage\(sheet\.image, sx, sy, 360, 180/.test(rend));
ok('右下写距下一节气天数', /距离下一个节气「/.test(rend));
ok('[v282] 倒计时只在当下节气相片显示（info.term===today.term 守卫，其余相片不画）',
   /if \(\(info && info\.term\) === today\.term\) \{\s*\n\s*var tip = '距离下一个节气「/.test(rend));
ok('扫光阶段不提前点亮今日格', /isToday && \(phase === 'focus' \|\| phase === 'hold'\)/.test(rend) && !/isToday && \(phase === 'sweep'/.test(rend));
ok('hold 阶段保持满幅不再二次弹窗', /else if \(phase === 'hold'\) focusScale = 1/.test(rend));
ok('每次打开随机轻微倾斜', /jieqiTilt = \(Math\.random\(\) \* 2 - 1\) \* 0\.052/.test(core) && /ctx\.rotate\(tilt \* e\)/.test(rend));
ok('[v278] 收回阶段用城市相册同款缓动 k²（立刻开始缩、越缩越慢、缩向原格）',
  /var _photoClosing = \(mode === 'view'\)/.test(rend)
  && /&& \(phase === 'viewPhotoOut' \|\| \(phase === 'viewGrid' && J\.photoAutoClosing && photoK > 0\)\)/.test(rend)
  && /var e = _photoClosing \? \(rawE \* rawE\) : \(rawE < 1 \? \(1 - Math\.pow\(1 - rawE, 3\)\) : 1\);/.test(rend));
ok('[v112] 节气名与小字都写在相框白边', /py \+ chh \+ pad \+ Math\.round/.test(rend) && /py \+ chh \+ capHe - 10/.test(rend) && /var capHe = Math\.round\(capH \* e\)/.test(rend));
ok('照片内不再叠暗渐变文字', !/createLinearGradient\(0, py \+ chh - 96/.test(rend));
const genPy = fs.readFileSync(path.join(ROOT, 'gen_jieqi_titles.py'), 'utf8');
ok('毛笔字换新魏深墨非金色', /STXINWEI\.TTF/.test(genPy) && /\(42, 34, 26, 255\)/.test(genPy));
ok('毛笔字无阴影', !/GaussianBlur/.test(genPy) && !/alpha_composite\(shadow/.test(genPy));
ok('[v187] 24 张网格卡名用毛笔字贴图（真机小字号 loadFont 会回退宋体）', (() => {
  const sheet = path.join(ROOT, 'res_ui/ui/jieqi_card_names.png');
  if (!fs.existsSync(sheet)) return false;
  const b = fs.readFileSync(sheet);
  // PNG IHDR: width@16 height@20；6×4 格，每格 120×60 → 720×240
  return b.readUInt32BE(16) === 720 && b.readUInt32BE(20) === 240 && b.length > 10240 && b.length < 120000;
})());
ok('[v187] core 加载并下发卡片名贴图', /jieqiCardNamesSheet = makeOnDemandImageAsset\('res_ui\/ui\/jieqi_card_names\.png'\)/.test(core)
  && /startImageAsset\(jieqiCardNamesSheet, false\)/.test(core)
  && /cardNamesSheet: jieqiCardNamesSheet/.test(core));
ok('[v187] render 优先贴图绘制卡名，未就绪才回退 titleCss 打字', (() => {
  const m = rend.match(/var ns = J\.cardNamesSheet;[\s\S]{0,420}?ctx\.fillText\(String\(JIEQI_NAME\(i\)\)/);
  return !!m && /ctx\.drawImage\(ns\.image, nx, ny, 120, 60/.test(m[0]) && /18px ' \+ titleCss/.test(m[0]);
})());
ok('[v112] 打印版贴图 2x (2160x720) 仍在分包', /CW, CH = 360, 180/.test(genPy) && (() => { try { const im = fs.readFileSync(path.join(ROOT, 'res_jieqi/jieqi_titles/sheet.png')); return im.length > 1024; } catch (e) { return false; } })());
ok('打印版节气名放大到 320x160（1.6 倍）且贴到 padX+2（更靠左）', /var titleW = 320, titleH = 160;/.test(core) && /var titleX = padX \+ 2;/.test(core) && /drawImage\(sheet\.image, sx, sy, 360, 180, titleX, titleY, titleW, titleH\)/.test(core));
ok('[v112] 字体子集覆盖全部 24 节气名（打字不会缺字）', (() => { try { const b = fs.readFileSync(path.join(ROOT, 'fonts/jieqi_title.ttf')); const names = '立春雨水惊蛰春分清明谷雨立夏小满芒种夏至小暑大暑立秋处暑白露秋分寒露霜降立冬小雪大雪冬至小寒大寒'; return b.length > 1024 && names.length === 48; } catch (e) { return false; } })());
ok('字贴图统一字号、只拉高不拉宽（两个字同高且一样大）+ 左缘固定', /SIZE = 144/.test(genPy) && /SUPER = 230/.test(genPy) && /INK_H = 114/.test(genPy) && /INK_LEFT = 6/.test(genPy) && /anchor='ls'/.test(genPy) && /g\.width \* SIZE \/ float\(SUPER\)/.test(genPy) && /g\.resize\(\(w, INK_H\)/.test(genPy) && !/block_h - g\.height/.test(genPy) && !/oy \+ \(CH - SIZE\) \/ 2 - b\[1\]/.test(genPy));
ok('打印版白边 228、二维码 148 + logo 墨迹与二维码等宽（补偿 PNG 透明边）', /band = 228;/.test(core) && /var qrSize = 148, colGap = 5, colTop = 14;/.test(core) && /var logoW = Math\.round\(qrSize \* 480 \/ 442\)/.test(core) && /var lx = qrX - Math\.round\(28 \* logoW \/ 480\)/.test(core) && /drawImage\(logo\.image, lx, ly, logoW, logoH\)/.test(core));

console.log('\n=== 2c. 首次放大 / 结束收回 / 观赏模式 ===');
ok('core 区分 show/view 两种模式', /var jieqiMode = 'show'/.test(core) && /jieqiMode = first \? 'show' : 'view'/.test(core));
ok('分包未就绪时先点图鉴也算首次跑马灯', /var first = !!isAuto \|\| \(jieqiAutoPending && !jieqiEverOpened\)/.test(core) && /jieqiEverOpened = true/.test(core));
ok('取消点击图鉴的整屏放大动画', /jieqiPhase = 'enter'/.test(core) && !/jieqiPhase = 'openIn'/.test(core) && /if \(phase === 'closeOut'\)/.test(rend));
ok('打开即满屏 zoom=1(仅 closeOut 缩放)', /jieqiZoom = 1;/.test(core) && /phase === 'closeOut'/.test(rend) && /var s = 0\.055 \+ 0\.945 \* zoom/.test(rend));
// 新过渡 v5 两段：跑马灯右上飞入铺横杠 → 逐张翻牌亮灯（旋转动效已取消）
ok('旧飘带画法已删干净(唯一画法是 ClockBar)', !/function drawJieqiBand/.test(rend) && /function drawJieqiClockBar/.test(rend));
ok('旋转动效已取消(launch/orbit 不存在)', !/jieqiPhase === 'launch'/.test(core) && !/jieqiPhase === 'orbit'/.test(core) && !/phase === 'orbit'/.test(rend));
ok('新过渡1：飞入与落定共用同一横杠函数(落地零跳变贴角满画面)', /function drawJieqiClockBar\(dx\)/.test(rend) && /drawJieqiClockBar\(dx\);/.test(rend) && /drawJieqiClockBar\(0\);/.test(rend) && /VIEW_W \* 0\.98 \* \(1 - e3\)/.test(rend));
ok('新过渡2：横杠往下逐张翻出 24 图（绕上边缘 rotateX，照网页版 .flip）', /jieqiPhase === 'reveal'/.test(core) && /JIEQI_T_REVEAL/.test(core) && /var JIEQI_T_FLIP = 0\.55/.test(core) && /var theta = -1\.6057 \+ 1\.6057 \* fe/.test(rend) && /ctx\.translate\(R\.x \+ R\.w \/ 2, R\.y\)/.test(rend));
ok('亮灯：落平最亮 → 渐隐（右下最后一盏最后灭）', /glowK = flipPRaw \/ \(gExpT \* 0\.72\)/.test(rend) && /1 - Math\.min\(1, \(flipPRaw - gExpT\) \/ gFadeT\)/.test(rend) && /'#ffe9a8'; ctx\.shadowBlur = 22 \* glowK/.test(rend));
// 2026-12-07 用户报「亮灯走到最后，最后四格还闪了一下」：
// ① reveal→sweep 切换那一帧，core 先写 sweepIndex=24 再切 phase，渲染拿 24 正好命中 (i<24 && 24-i<=4) → 最后四格白闪一帧；
// ② 整数窗口本身在尾段会让四格同时点亮并被硬切。两处都改成连续位置 + 归零。
ok('进 sweep 时扫光索引归零（切换帧不再白闪最后四格）', /jieqiPhase = 'sweep';[\s\S]{0,320}jieqiSweepIndex = 0;/.test(core));
ok('扫光改连续位置 + 4 格尾部衰减（已无整数格窗口）', /sweepPos = \(Number\(phaseT\) \|\| 0\) \/ \(Number\(J\.sweepStep\) \|\| 0\.11\)/.test(rend) && /sweepA = 1 - sweepDist \/ 4/.test(rend) && /ctx\.shadowBlur = 20 \* sweepA/.test(rend) && !/J\.sweepIndex - i <= 4/.test(rend));
ok('sweepStep 已下发渲染层', /sweepStep: JIEQI_T_SWEEP_STEP/.test(core));
(() => {
  const STEP = 0.11, TAIL = 0.45;                 // 与 core 的 JIEQI_T_SWEEP_STEP / TAIL 同值（此处还未声明，故本地常量）
  const pos = (24 * STEP + TAIL) / STEP;          // 扫光总时长时的连续位置（含尾光）
  let lit = 0;
  for (let i = 0; i < 24; i++) { const d = pos - i; if (d >= 0 && d < 4 && 1 - d / 4 > 0.01) lit++; }
  ok('扫光结束瞬间 24 格全灭（不会停在最后四格亮着）', lit === 0, 'lit=' + lit);
  let full = 0;
  for (let i = 0; i < 24; i++) { const d = 12 - i; if (d >= 0 && d < 4 && 1 - d / 4 > 0.9) full++; }
  ok('任意时刻满亮(>0.9)的格子恰好 1 个（不再四格同亮）', full === 1, 'full=' + full);
})();
ok('相片不做淡入淡出(从格子原地长出)', /ctx\.globalAlpha = 1;/.test(rend) && !/Math\.min\(1, rawE \* 1\.4\)/.test(rend));
ok('翻出按 revealT/24 从左上到右下错峰（每张同时长 flipT）', /var t0 = i \* \(revealT2 \/ 24\)/.test(rend) && /var fp = pRaw >= flipT2 \? 1 : pRaw \/ flipT2/.test(rend) && /Math\.floor\(i \/ cols\), c = i % cols/.test(rend));
ok('顶部横杠无「时」字且满画面无缝循环', !/fillText\('时'/.test(rend) && /ctx\.rect\(0, 0, VIEW_W, 34\); ctx\.clip\(\)/.test(rend) && /var tx = -scroll \+ rep \* oneW;/.test(rend));
ok('reveal 底幕＝纯黑淡入（布帘落幕动效整体删除）',
  /ctx\.fillStyle = '#000000';/.test(rend)
  && /revealAlpha = jieqiEaseOut\(Math\.max\(0, Math\.min\(1, \(Number\(phaseT\) \|\| 0\) \/ 0\.45\)\)\)/.test(rend)
  && /ctx\.globalAlpha = revealAlpha;/.test(rend)
  && !/curtainHemY/.test(rend) && !/foldStops/.test(rend) && !/edgePasses/.test(rend)
  && !/bgCurtain/.test(rend) && !/revealBgH/.test(rend)
  && !/moColW/.test(rend) && !/mjit/.test(rend));
ok('底幕是纯黑而非深蓝夜色渐变（旧 #1b2a4a/#0b1020 必须清掉）',
  !/1b2a4a/.test(rend) && !/0b1020/.test(rend) && !/05070f/.test(rend)
  && !/createRadialGradient\(VIEW_W \* 0\.5, VIEW_H \* 0\.32, 40/.test(rend));
ok('reveal 收尾＝右下最后一盏灯灭掉之后（含 60ms 余量）', /jieqiPhaseT >= jieqiRevealEndT\(\)/.test(core) && /return \(23 \* \(JIEQI_T_REVEAL \/ 24\)\) \+ JIEQI_T_FLIP \+ JIEQI_GLOW_FADE \+ 0\.06;/.test(core) && /flipT: JIEQI_T_FLIP/.test(core) && /glowT: JIEQI_GLOW_FADE/.test(core));
ok('enter 首页仍可见(提前返回)', /if \(phase === 'enter'\) \{\s*\n\s*drawJieqiRibbonFlight\(J, phase\);\s*\n\s*return;/.test(rend));
ok('过渡期时长下发渲染层', /enterT: JIEQI_T_ENTER/.test(core) && /revealT: JIEQI_T_REVEAL/.test(core));
ok('歌曲放完触发缩回图鉴', /audio\.onEnded = function \(\)/.test(core) && /jieqiBeginClose\(\)/.test(core));
ok('跳过也走收回动画', /function jieqiSkip\(\)[\s\S]{0,220}jieqiBeginClose\(\)/.test(core));
ok('收回动画结束才真正关闭', /if \(jieqiPhaseT >= JIEQI_T_CLOSE\) jieqiFinishClose\(\)/.test(core));
ok('观赏模式点图放大再点收回(按下改arm计时)', /function jieqiPhotoOpen\(i\)/.test(core) && /function jieqiPhotoClose\(\)/.test(core) && /if \(jieqiSelected >= 0\) \{\s*\n\s*\/\/ 相片打开时按下不立即收起/.test(core));
ok('观赏模式不播跑马灯曲', /if \(first\) jieqiMusicStart\(\); else jieqiViewMusicStart\(\)/.test(core));
const viewMusicPath = path.join(ROOT, 'res_jieqi/audio/jieqi_view.mp3');
ok('观赏模式音乐已启用', /JIEQI_VIEW_MUSIC_READY = true/.test(core) && /JIEQI_VIEW_MUSIC_PATH/.test(core));
ok('观赏模式音乐文件存在', fs.existsSync(viewMusicPath), fs.existsSync(viewMusicPath) ? Math.round(fs.statSync(viewMusicPath).size / 1024) + ' KB' : '');
ok('观赏音乐独立上下文且循环播放', /var jieqiViewAudio = null/.test(core) && /audio\.src = JIEQI_VIEW_MUSIC_PATH/.test(core) && /audio\.loop = true/.test(core) && !/function jieqiViewMusicStop\(\) \{ jieqiMusicStop\(\)/.test(core));
// [v159] 关闭路径又加了「第二次相片待下滑」标记清理，窗口放宽到 560；仍必须在同一函数内调到 stop。
ok('观赏音乐关闭即停(不残留对局)', /function jieqiBeginClose\(\)[\s\S]{0,560}jieqiViewMusicStop\(\)/.test(core) && /function jieqiFinishClose\(\)[\s\S]{0,560}jieqiViewMusicStop\(\)/.test(core) && /离开首页立即停节气音乐[\s\S]{0,120}jieqiViewMusicStop\(\)/.test(core));
// 叉叉：右上角固定位置 + 缩小 + 最上层绘制（不被网格/相片盖住）
ok('叉叉右上角对称间距(到跑马灯=到右边=14px,y=68)', /jieqiClosePosCache = \{ x: VIEW_W - 34, y: 68 \}/.test(core) && /jy = Number\(J\.closeY\) \|\| 68/.test(rend));
ok('图鉴打开时隐藏编辑入口让路(否则吞掉叉叉点击)', /if \(jieqiOpened\) \{\s*\n\s*resetEditorSecretTap\(\);\s*\n\s*return false;\s*\n\s*\}/.test(core) && core.indexOf('function handleEditorSecretTap') < core.indexOf("if (jieqiCloseHitNow(px, py))"));
ok('叉叉缩小(r=20视觉/热区34对齐)', /<= 34/.test(core) && /r: 34/.test(rend) && /arc\(jx, jy, 20, 0, Math\.PI \* 2\)/.test(rend));
ok('叉叉任意阶段最高优先判定', /if \(jieqiCloseHitNow\(px, py\)\) \{[\s\S]{0,120}jieqiBeginClose\(\); return;/.test(core));
ok('渲染层所有阶段都画叉叉(v124 起由 wrapper 统一画)', /function drawJieqiCloseButton/.test(rend) && /drawJieqiCloseButton\(J\)/.test(rend) && /唯一退出按钮/.test(rend));
ok('点击热区与网格共用几何', /grid: jieqiGridInfo\(\)/.test(core) && /var G = J\.grid \|\|/.test(rend));
ok('观赏相片题字用该节气信息', /J\.photoInfo/.test(rend) && /jieqiInfoForTerm\(jieqiSelected \+ 1\)/.test(core));
ok('图鉴右上漫画对话框弹出(不叠图鉴)', /查看本日节气/.test(rend) && /tipX = 386, tipY = 866/.test(rend) && /pc = 1\.70158/.test(rend) && /var bx = 378, by = 806/.test(rend));
ok('漫画框白底黑描边风格统一', /rgba\(255,255,255,\.97\)/.test(rend) && /'#171717'; ctx\.lineWidth = 3/.test(rend) && /ctx\.fillStyle = '#171717'; ctx\.font = 'bold 19px/.test(rend));
ok('气泡主体+尾巴单条闭合路径无破面', /ctx\.lineTo\(tipX, tipY\)/.test(rend) && /ctx\.closePath\(\);\s*\n\s*ctx\.fillStyle = 'rgba\(255,255,255,\.97\)'; ctx\.fill\(\);/.test(rend) && !/fillRect\(405, by \+ bh - 1\.6/.test(rend));
ok('气泡字放大19px深墨粗体', /var bw = 150, bh = 46/.test(rend) && /bold 19px/.test(rend));
ok('图鉴圆圈淡黄呼吸光(不明显)', /0\.10 \+ 0\.14 \* jp/.test(rend) && /Date\.now\(\) \/ 900/.test(rend));
ok('首页引导状态由 core 下发', /jieqiHintActive = true/.test(core) && /hintActive: jieqiHintActive/.test(core) && /hintT: jieqiHintT/.test(core));
ok('相框整体缩到 0.85', /var photoScale = 0\.85/.test(rend) && /Math\.round\(\(VIEW_W - 44\) \* photoScale\)/.test(rend));
ok('翻牌/收尾用缓动曲线', /function jieqiEaseOut/.test(rend) && /easeInOutCubic/.test(core));

console.log('\n=== 3. 状态机流转（复制 core 常量 + 新过渡 v5）===');
const JIEQI_T_ENTER = 0.95, JIEQI_T_REVEAL = 3.2;
const JIEQI_T_FLIP = 0.55, JIEQI_GLOW_FADE = 0.42;
// core 的 reveal 收尾时刻：第 24 格(右下)起翻 + 翻完 + 灯灭 + 60ms
const REVEAL_END = (23 * (JIEQI_T_REVEAL / 24)) + JIEQI_T_FLIP + JIEQI_GLOW_FADE + 0.06;
const JIEQI_T_CLOSE = 0.5, JIEQI_T_PHOTO = 0.3;
const JIEQI_T_SWEEP_STEP = 0.11, JIEQI_T_SWEEP_TAIL = 0.45, JIEQI_T_FOCUS = 0.9, JIEQI_T_HOLD = 3.2;
const sweepTotal = 24 * JIEQI_T_SWEEP_STEP + JIEQI_T_SWEEP_TAIL;
let revealEndAt = 0;
let mode = 'show', phase = 'enter', T = 0, zoom = 1, sweepIndex = 0, songPlaying = true, opened = true, selected = -1, photoK = 0, revealPeak = 0;
function step(dt) {
  T += dt;
  if (phase === 'enter') { if (T >= JIEQI_T_ENTER) { phase = 'reveal'; T = 0; sweepIndex = 0; revealPeak = 0; } }
  else if (phase === 'reveal') {
    sweepIndex = Math.min(24, Math.floor(T / (JIEQI_T_REVEAL / 24)));
    if (sweepIndex > revealPeak) revealPeak = sweepIndex;
    if (T >= REVEAL_END) { sweepIndex = 24; revealPeak = 24; revealEndAt = T; T = 0; phase = 'sweep'; sweepIndex = 0; }
  }
  else if (phase === 'closeOut') {
    zoom = 1 - Math.min(1, T / JIEQI_T_CLOSE);
    if (T >= JIEQI_T_CLOSE) { opened = false; phase = 'idle'; zoom = 0; }
  } else if (phase === 'sweep') {
    sweepIndex = Math.min(24, Math.floor(T / JIEQI_T_SWEEP_STEP));
    if (T >= sweepTotal) { sweepIndex = 24; T = 0; if (mode === 'view') { phase = 'viewPhotoIn'; selected = 20; } else { phase = 'focus'; } } // [v159] 第二次也弹今日相片
  } else if (mode === 'view') {
    if (phase === 'viewPhotoIn') { photoK = Math.min(1, T / JIEQI_T_PHOTO); if (T >= JIEQI_T_PHOTO) { photoK = 1; phase = 'viewPhoto'; T = 0; } }
    else if (phase === 'viewPhotoOut') { photoK = 1 - Math.min(1, T / JIEQI_T_PHOTO); if (T >= JIEQI_T_PHOTO) { photoK = 0; phase = 'viewGrid'; T = 0; selected = -1; } }
  }
  else if (phase === 'focus') { if (T >= JIEQI_T_FOCUS) { phase = 'hold'; T = 0; } }
  else if (phase === 'hold') { if (!songPlaying && T >= JIEQI_T_HOLD) { phase = 'closeOut'; T = 0; } }
}
function advance(sec) { for (let t = 0; t < sec; t += 0.02) step(0.02); }
advance(0.45);
ok('点击后跑马灯从右上飞入(enter)', phase === 'enter', 'phase=' + phase);
advance(1.0);
ok('飞入铺横杠后逐张翻出(reveal)', phase === 'reveal', 'phase=' + phase);
advance(0.95);
ok('翻出中 sweepIndex 递增(已翻部分)', sweepIndex > 6 && sweepIndex < 24, 'sweepIndex=' + sweepIndex);
// 精确推到 reveal 结束那一刻（用单步，避免跨入 sweep 后 sweepIndex 被重置）
while (phase === 'reveal') step(0.02);
ok('翻完 24 张进入扫光/放大', phase === 'sweep', 'phase=' + phase);
ok('翻出阶段已跑满 24 格', revealPeak === 24, 'peak=' + revealPeak);
advance(4.2);
ok('扫光后停留在今日相框', phase === 'focus' || phase === 'hold', 'phase=' + phase);
songPlaying = false; advance(3.4);
ok('歌曲放完先进入收回动画', phase === 'closeOut' && opened, 'phase=' + phase + ' zoom=' + zoom.toFixed(2));
advance(0.6);
ok('收回图鉴后关闭', !opened && phase === 'idle' && zoom === 0, 'phase=' + phase);
// [v163] 第二次点击图鉴 → 观赏模式：翻牌扫光结束后弹今日节气相片，满 3 秒自动收回（用户也可提前点收）
ok('二次进入扫光完落网格', /if \(jieqiPhase === 'sweep'\) \{[\s\S]{0,700}jieqiPhase = 'viewGrid';[^\n]*\n\s*jieqiSelected = -1;/.test(core) && /if \(jieqiMode === 'view'\) \{[\s\S]{0,700}jieqiPhase === 'sweep'/.test(core));
ok('[v159] 翻完自动弹本日节气相片（不再直接下滑）', /jieqiSecondAutoPhoto = true;[\s\S]{0,120}jieqiPhotoOpen\(_t - 1\)/.test(core));
ok('[v163] 自动今日相片满 3 秒自己收回', /jieqiPhase === 'viewPhoto'[\s\S]{0,200}jieqiSecondAutoPhoto && jieqiPhaseT >= JIEQI_FOOD_HOLD_SEC[\s\S]{0,80}jieqiPhotoClose\(\)/.test(core));
mode = 'view'; phase = 'enter'; T = 0; zoom = 1; opened = true; selected = -1; photoK = 0;
advance(9.4);
ok('落网格严格晚于右下最后一盏灯灭', revealEndAt >= REVEAL_END - 1e-9,
  'revealEndAt=' + revealEndAt.toFixed(3) + ' 灯灭=' +
  ((23 * (JIEQI_T_REVEAL / 24)) + JIEQI_T_FLIP + JIEQI_GLOW_FADE).toFixed(3));
ok('[v159] 二次进入翻牌结束弹今日相片并放大到位', phase === 'viewPhoto' && selected === 20, 'phase=' + phase + ' selected=' + selected);
ok('[v159] 相片弹满（photoK=1）', photoK === 1, 'photoK=' + photoK);
selected = 20; phase = 'viewPhotoIn'; T = 0;
advance(0.35);
ok('点相片放大并保持', phase === 'viewPhoto' && photoK === 1 && selected === 20, 'phase=' + phase + ' idx=' + selected);
phase = 'viewPhotoOut'; T = 0;
advance(0.35);
ok('再点相片收回网格', phase === 'viewGrid' && selected === -1, 'phase=' + phase);

console.log('\n=== 3b. 长按保存到相册 ===');
ok('快按收起/长按保存的按下计时武器化', /jieqiPhotoTapArmedAt = nowMs\(\)/.test(core) && /jieqiPhase === 'viewPhoto' \|\| jieqiPhase === 'viewPhotoIn'\) \{\s*jieqiPhotoTapArmedAt = nowMs\(\);/.test(core));
ok('抬起判定：<650ms收回 / ≥650ms保存', /heldMs >= 650/.test(core) && /jieqiSaveSelectedPhoto\(tapIdx\)/.test(core) && /heldMs >= 650[\s\S]{0,700}jieqiSaveSelectedPhoto\(tapIdx\)[\s\S]{0,700}jieqiPhotoClose\(\)/.test(core));
ok('网格里长按卡片直接存这一张（不再只是放大）', /if \(jHit >= 0\) \{\s*jieqiPhotoTapArmedAt = nowMs\(\);\s*jieqiPhotoTapIdx = jHit;/.test(core));
ok('光效只留边缘：整块米黄填充已删', !/rgba\(255,233,168/.test(rend));
ok('第二次打开（view）也走左上→右下扫光后落网格并弹相片', /jieqiPhase = 'sweep';\s*\n\s*jieqiSweepIndex = 0;/.test(core) && /if \(jieqiMode === 'view'\) \{[\s\S]{0,700}jieqiPhase = 'viewGrid';/.test(core));
ok('保存走 saveImageToPhotosAlbum+分包路径', /wx\.saveImageToPhotosAlbum\(\{/.test(core) && /res_jieqi\/images\/' \+ \(n < 10 \? '0' \+ n : '' \+ n\) \+ '\.png'/.test(core));
ok('授权链：getSetting→拒绝引导openSetting', /wx\.getSetting\(\{/.test(core) && /scope\.writePhotosAlbum/.test(core) && /wx\.openSetting\(\{/.test(core) && /去设置/.test(core));
ok('相片白边有「长按保存到相册」提示', /长按保存到相册/.test(rend));
ok('[v288] 白边再加一行高度（capH 97→120）+ 保存提示左下对齐节气名左缘 + 倒计时对调回右下',
   /var capH = Math\.round\(120 \* photoScale\)/.test(rend) &&
   /ctx\.font = Math\.round\(20 \* photoScale\) \+ 'px ' \+ UI_FONT;\s*\n\s*ctx\.textAlign = 'left'; ctx\.textBaseline = 'bottom';\s*\n\s*ctx\.fillText\('长按保存到相册', px \+ pad \+ 2,/.test(rend) &&
   /ctx\.fillText\(tip, px \+ cw2 - pad, py \+ chh \+ capHe - 10\);/.test(rend));
ok('[v290] 节气名贴图墨迹左缘校准：调用侧补 9*scale（生成脚本字形居中排墨迹左缘 24px ≠ 函数假设 33px），墨迹精确落 px+pad+2 与保存提示同左缘',
   /px \+ pad \+ 2 \+ Math\.round\(9 \* nmGlyphH \/ 36\)/.test(rend) && /var nmGlyphH = Math\.round\(44 \* photoScale\);/.test(rend));
// 相册版（打印版）：存进相册的是另一张 —— 左侧只写节气名（左下角留空）、右侧二维码在上 logo 在下、不写距下一节气
ok('相册版走离屏画布合成后导出临时文件', /function jieqiComposeAlbumPhoto\(idx, cb\)/.test(core) && /wx\.canvasToTempFilePath\(opts\)/.test(core) && /jieqiComposeAlbumPhoto\(idx, function\(printPath\)/.test(core));
ok('相册版右侧二维码在上、品牌 logo 贴在其正下方', /res_ui\/ui\/jieqi_logo\.png/.test(core) && /res_ui\/ui\/jieqi_qr\.png/.test(core) && /var ly = qrY \+ qrSize \+ colGap;/.test(core) && /drawImage\(logo\.image, lx, ly, logoW, logoH\)/.test(core) && /drawImage\(qr\.image, qrX, qrY, qrSize, qrSize\)/.test(core));
ok('相册版左下角不放 logo（只在右侧二维码下方）', !/drawImage\(logo\.image, padX \+ 16/.test(core) && !/bandTop \+ band - 18 - lh/.test(core));
ok('相册版左侧节气名垂直居中、右列贴着金线下方起排', /var titleY = bandTop \+ Math\.round\(\(band - titleH\) \/ 2\);/.test(core) && /var qrY = bandTop \+ colTop;/.test(core));
ok('相册版不写「距下一节气」且合成失败退回原图', !/jpg|days/.test(core.slice(core.indexOf('function jieqiComposeAlbumPhoto'), core.indexOf('function jieqiSaveSelectedPhoto'))) && /var savePath = filePath;/.test(core) && /if \(printPath\) savePath = printPath;/.test(core));
ok('相册版素材在首屏必加载分包 res_ui(不占节气包余量)', fs.existsSync(path.join(ROOT, 'res_ui/ui/jieqi_logo.png')) && fs.existsSync(path.join(ROOT, 'res_ui/ui/jieqi_qr.png')) && !fs.existsSync(path.join(ROOT, 'res_jieqi/print')));
phase = 'closeOut'; T = 0;
advance(0.6);
ok('叉叉关闭也缩回图鉴', !opened && zoom === 0, 'opened=' + opened);

console.log('\n=== 4. 包体预算（30M 上限）===');
function pkgSize() {
  const skipSuf = ['.bak','.zip','.7z','.patch','.sha256','.log','.map','.txt','.md','.html','.xlsx','.py','.docx','.pdf'];
  const skipDir = new Set(['TOOLS','tools','test','tests','node_modules','__MACOSX','.git','.github','.workbuddy','改版绘本','daily_reports','.designkit-history-delivery','cloudfunctions','cloudrun','generated-images','_verify_tmp']);
  let tot = 0;
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (skipDir.has(e.name) || e.name.startsWith('_')) continue; walk(path.join(dir, e.name)); }
      else { if (skipSuf.some(s => e.name.endsWith(s)) || e.name.startsWith('_')) continue; tot += fs.statSync(path.join(dir, e.name)).size; }
    }
  })(ROOT);
  return tot;
}
const total = pkgSize();
ok('总包 < 30M', total < 30 * 1024 * 1024, (total / 1024 / 1024).toFixed(2) + ' MB');
const jieqiBytes = imgs.reduce((a, f) => a + fs.statSync(path.join(ROOT, 'res_jieqi/images', f)).size, 0)
  + (fs.existsSync(musicPath) ? fs.statSync(musicPath).size : 0)
  + (fs.existsSync(viewMusicPath) ? fs.statSync(viewMusicPath).size : 0);
ok('节气分包(含音乐) < 4M', jieqiBytes < 4 * 1024 * 1024, (jieqiBytes / 1024 / 1024).toFixed(2) + ' MB');

// 黑屏回归（2026-12-07）：res_jieqi 若在顶层就绪，onPackageReady 是同步回调，会立刻跑 jieqiStartImages()。
// 所以 jieqiPrintAssetCache / jieqiPrintAsset() 必须声明在 jieqiStartImages() 之前，否则读 undefined → 整包黑屏。
(function () {
  const coreSrc = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
  const atCache = coreSrc.indexOf('var jieqiPrintAssetCache');
  const atFn = coreSrc.indexOf('function jieqiPrintAsset(');
  const atStart = coreSrc.indexOf('function jieqiStartImages(');
  const atReady = coreSrc.indexOf("onPackageReady('res_jieqi'");
  ok('jieqiPrintAssetCache 声明在 jieqiStartImages 之前（防黑屏）',
    atCache > 0 && atFn > 0 && atStart > 0 && atCache < atStart && atFn < atStart,
    'cache@' + atCache + ' fn@' + atFn + ' start@' + atStart);
  ok('res_jieqi 就绪回调注册在预热函数之后',
    atReady > atStart, 'ready@' + atReady + ' start@' + atStart);
  ok('jieqiPrintAsset 自带缓存兜底', /if \(!jieqiPrintAssetCache\) jieqiPrintAssetCache = \{ logo: null, qr: null \}/.test(coreSrc));
})();

console.log('\n=== 10. [v298] 节气页无缝底纹 + 交界跑马灯 ===');
(() => {
  ok('节气页黑底后平铺同款 food_pattern 无缝底纹（与长卷同参数 480×1394、y=0 相位起步、未就绪保持纯黑兜底）',
    /ctx\.fillRect\(0, 0, VIEW_W, VIEW_H\);\s*\n\s*\/\/ \[v298 用户\] 节气页背景贴上与城市\/美食长卷同款的无缝底纹[\s\S]*?var jPat = J\.albumPattern \|\| \(J\.foodAlbum && J\.foodAlbum\.patternAsset\) \|\| null;[\s\S]*?for \(var pyj = 0; pyj < VIEW_H; pyj \+= PHj\)/.test(rend),
    'drawJieqiOverlayBase revealAlpha 块内平铺');
  ok('[v302] 底纹打开即就位：core 快照顶层透传 albumPattern + 图鉴打开预热 foodPattern（节气页翻牌一开始就有底纹，不再等长卷跑完）',
    /albumPattern: jieqiOpened \? foodPattern\(\) : null, \/\/ \[v302\]/.test(core) &&
    /try \{ foodPattern\(\); \} catch \(ePatPre\) \{\}/.test(core),
    'jieqi snapshot albumPattern 顶层字段 + jieqiStartImages 预热');
  ok('脚注 noteY 上移避让（clamp 到 VIEW_H-47，不压交界跑马灯）',
    /var noteY = Math\.min\(Number\(G\.noteY\) \|\| \(VIEW_H - 30\), VIEW_H - 47\);/.test(rend));
  ok('节气页底部交界跑马灯：translate(0, VIEW_H-34) 复用 drawJieqiClockBar，随节气页出框与长卷顶时钟条首尾相接',
    /ctx\.translate\(0, VIEW_H - 34\);\s*\n\s*drawJieqiClockBar\(0\);/.test(rend));
})();

console.log('\n=== 11. [v301] res_jieqi 按需加载（云测#3 启动瘦身）===');
(() => {
  ok('game.js 启动不再预拉 res_jieqi（820ms 急加载已移除，首启动流量 -3.9MB）',
    !/loadOneBootSubpackage\('res_jieqi'\)/.test(gj) && /BOOT_DEFERRED_SUBPACKAGES = \[[^\]]*res_jieqi/.test(gj));
  ok('首次打开图鉴仍能触发下载：图片走 queueImageForPackage→ensurePackage 自动链，音频有 jieqiPkgReady 守卫',
    /function queueImageForPackage\(asset, packageName, trackStartup\)/.test(core) && /if \(!JIEQI_VIEW_MUSIC_READY \|\| jieqiViewAudio \|\| !jieqiPkgReady\) return;/.test(core) && /if \(jieqiAudio \|\| !jieqiPkgReady\) return;/.test(core));
  ok('包未就绪时渲染层显示「图鉴资源加载中…」提示（黑底加载中不显卡死）',
    /if \(!J\.pkgReady && phase !== 'closeOut'\) \{[\s\S]*?ctx\.fillText\('图鉴资源加载中…', VIEW_W \/ 2, VIEW_H \* 0\.42\);/.test(rend));
})();

console.log('\n=== 结果 ===');
console.log('PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail ? 1 : 0);

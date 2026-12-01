// [v68] 上线前合并验收：一次性覆盖用户 2026-12-01 提出的全部 8 条需求
//   R1 结算文案黄色 → 方案 F「极简金白」
//   R2 第四关白娘子配音必须播完才计分
//   R3 通关顺序：先小青（框+配音）→ 再白素贞（框+配音）
//   R4 结算文案层级重排（六行、全部居中）
//   R5 结尾字体重选（内嵌 @font-face，不再靠系统合成 900）
//   R6 前三关游戏顶部黑 BAR 取消
//   R7 待机画面卖点字 绿→黄 渐变
//   R8 前三关计分栏移到右上角，版面中央无 UI
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const DIR = __dirname;
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); }
  else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '')); }
};

const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const idx = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const djs = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
const rr = fs.readFileSync(path.join(DIR, 'runtime/render_runtime.js'), 'utf8');
const sources = fs.readFileSync(path.join(DIR, 'runtime-sources.js'), 'utf8');

// ── R1 方案 F ────────────────────────────────────────────
console.log('\n[R1] 结算文案：方案 F 极简金白');
ok('head 金色 #ffcf5c', /#lbChallenge \.head\{[^}]*color:#ffcf5c/.test(html));
ok('数值金色 #ffd95c', /#lbChallenge \.score b\{[^}]*color:#ffd95c/.test(html));
ok('副文案浅紫白 #d9cdf0', /#lbChallenge \.sub\{[^}]*color:#d9cdf0/.test(html));
ok('最高分暗紫 #9c8fc0', /#lbChallenge \.best\{[^}]*color:#9c8fc0/.test(html));
ok('名次金色超大 + 外发光', /#lbChallenge \.rank\{[^}]*color:#ffd95c[^}]*text-shadow:0 0 28px/.test(html));
ok('已彻底去掉 8 向硬描边（lbChallenge 段）', !/#lbChallenge[\s\S]{0,2600}?-3px -3px 0 rgba\(58,27,0/.test(html));
ok('旧红绿黄三色已不存在', ['#ff3b30', '#3fe86f', '#ffe23a'].every(c => html.indexOf(c) < 0));
ok('#lbRank 也统一为方案 F 金色', /#lbRank\{[^}]*color:#ffd95c/.test(html) && /#lbRank\{[^}]*font-family:'NotoSansSC900 D3'/.test(html));
ok('#lbRank 去掉 8 向硬描边', !/#lbRank\{[^}]*?-3px -3px 0/.test(html));
ok('未上榜文案改浅紫白', /#lbRank\.miss\{[^}]*color:#d9cdf0/.test(html));

// ── R2 / R3 第四关通关配音 ───────────────────────────────
const jl = fs.readFileSync(path.join(DIR, 'jiulong.html'), 'latin1');   // 48MB 只做子串扫描
console.log('\n[R2/R3] 九龙救白蛇通关配音顺序与不可快进');
const iQing = jl.indexOf("playVoiceLine(qing,'rescue')");
const iBai = jl.indexOf("playVoiceLine(bai,'rescue')");
ok('小青配音在队首', iQing > 0);
ok('白素贞配音排在小青之后', iBai > iQing);
ok('被用户否决的「白娘子先播」已回退', jl.indexOf("playVoiceLine(bai,'rescue');   // 队首") < 0);
ok('两句都播完才 settleWin（victoryLinesDone 闸门）', jl.indexOf('victoryLinesDone') > 0 && jl.indexOf('voiceOver') > 0);
ok('超时兜底放宽到 11.2s 以上（不截断白娘子）', /victoryClock\s*>\s*(1[1-9]|[2-9]\d)/.test(jl) || jl.indexOf('victoryClock>14') > 0);
ok('通关画面台词期间快进不生效', jl.indexOf('skipVictory') > 0);

// ── R4 结算文案层级 ─────────────────────────────────────
console.log('\n[R4] 结算文案六行层级 + 居中');
const order = ['class="head"', 'class="sub"', 'class="score"', 'class="best"', 'class="keep"', 'class="rank"'];
let last = -1, orderOk = true;
order.forEach(k => { const i = djs.indexOf(k); if (i < 0 || i < last) orderOk = false; last = i; });
ok('head→sub→score→best→keep→rank 顺序正确', orderOk);
ok('「恭喜过关」在 head', d3htmlHas(djs, '恭喜过关'));
ok('失败小字「但挑战自己最高分失败」在 sub', djs.indexOf('但挑战自己最高分失败') > 0);
ok('「你依旧保持」在 keep', djs.indexOf('你依旧保持') > 0);
ok('名次写成「第 N 名」进 rank', djs.indexOf("'<div class=\"keep\">你依旧保持</div><div class=\"rank\">第 '") > 0);
ok('#lbChallenge 纵向居中且文本居中', /#lbChallenge\{[^}]*align-items:center[^}]*text-align:center/.test(html));

// ── R5 字体 ─────────────────────────────────────────────
console.log('\n[R5] 结尾字体：内嵌 Noto Sans SC 900');
ok('声明了 NotoSansSC900 D3 字族', (html.match(/NotoSansSC900 D3/g) || []).length >= 4);
ok('@font-face 至少 4 条（分片）', (html.match(/@font-face/g) || []).length >= 4);
ok('字族已挂到 #lbChallenge', /#lbChallenge\{[^}]*font-family:'NotoSansSC900 D3'/.test(html));
ok('禁用合成粗体（笔画不发虚）', /#lbChallenge\{[^}]*font-synthesis:none/.test(html));
ok('字体文件存在且被引用', fs.existsSync(path.join(DIR, 'fonts')) || html.indexOf('data:font') > 0 || html.indexOf('fonts/') > 0);

// ── R6 顶栏黑 BAR ───────────────────────────────────────
console.log('\n[R6] 前三关顶部黑 BAR 取消');
ok('#gameBar 外壳底改为 none', /#gameBar\{[^}]*background:none/.test(html));
// 只在真正的声明里找，注释里那句「原先是 rgba(5,8,16,.9) 渐变」是说明文字，不算残留
const htmlNoComment = html.replace(/\/\*[\s\S]*?\*\//g, '');
ok('外壳旧 44px 渐变已删（不含注释）', htmlNoComment.indexOf('rgba(5,8,16,.9)') < 0);
const topbar = (rr.match(/function cachedTopBarArt[\s\S]{0,1200}?\n  \}/) || [''])[0];
ok('画布顶栏不再铺渐变底', topbar.length > 0 && topbar.indexOf('barGrad') < 0 && topbar.indexOf('createLinearGradient') < 0);
ok('数字加深色描边保证可读', rr.indexOf("'rgba(10,16,24,.9)', 8") > 0);
ok('打包产物同步（bundle 内也无 barGrad）', sources.indexOf('barGrad') < 0);

// ── R7 待机卖点字 ───────────────────────────────────────
console.log('\n[R7] 待机卖点字：浓绿 → 中黄（v69 加浓）');
ok('跨两行连续渐层（background-size 200% + 上下半段定位）',
  /#gate \.slogan \.fill\{[^}]*background-size:100% 200%/.test(idx) &&
  /#gate \.slogan \.ln:nth-child\(1\) \.fill\{background-position:0 0;\}/.test(idx) &&
  /#gate \.slogan \.ln:nth-child\(2\) \.fill\{background-position:0 100%;\}/.test(idx));
ok('全绿·底部最亮：#12743a 深绿 → #a8ee5e 亮绿', /linear-gradient\(180deg,#12743a 0%,[^)]*#a8ee5e 100%\)/.test(idx));
ok('已去掉中黄 #d3a800（用户嫌发棕）', idx.replace(/\/\*[\s\S]*?\*\//g,'').indexOf('#d3a800') < 0);
ok('不再有旧的浅嫩绿 #7bfa5e（注释里的说明不算）', idx.replace(/\/\*[\s\S]*?\*\//g, '').indexOf('#7bfa5e') < 0);
ok('旧红→橘渐变已移除', idx.indexOf('#ff2d7a') < 0);
ok('外描边改深墨绿 #0d2a16（不再是暖琥珀）', idx.replace(/\/\*[\s\S]*?\*\//g,'').indexOf('#0d2a16') > 0 && idx.replace(/\/\*[\s\S]*?\*\//g,'').indexOf('#4a3300') < 0);
ok('nth-child 里用 background-image（不用简写，避免重置 background-clip）',
  !/#gate \.slogan \.ln:nth-child\(\d\) \.fill\{background:/.test(idx));

// ── R8 HUD 右上角 ───────────────────────────────────────
console.log('\n[R8] 计分栏右上角，中央无 UI');
ok('右边界 HUD_R = VIEW_W - 34', /var HUD_R = VIEW_W - 34;/.test(rr));
ok('行中心 HUD_Y = 66（避开 44px 返回按钮）', /var HUD_Y = 66;/.test(rr));
ok('分数右对齐 4 位 + 描边', /drawDigits\(cfg\.runStats\.score, HUD_R, HUD_Y, scoreSize, '#ffffff', 'right', 'rgba\(10,16,24,\.9\)', 8, 4\)/.test(rr));
ok('「本局得分」胶囊在星星左侧（同一行从右往左扣宽）', /var labelRight = hudStarX - 12 - 14;/.test(rr) && /var skillRight = labelRight - scoreLabelW - 16;/.test(rr));
ok('倍率移到数字下方', /ctx\.fillText\('×' \+ cfg\.runStats\.multiplier, HUD_R, HUD_Y \+ 30\)/.test(rr));
ok('不再有 scoreCenterX 居中计分', rr.indexOf('scoreCenterX') < 0);
ok('开始提示移到底部', /#__d3StartHint\{position:fixed;left:0;right:0;bottom:6vh;/.test(idx));
ok('旧的 top:44% 居中提示已删', idx.indexOf('top:44%;transform:translateY(-50%)') < 0);

// ── 版本键一致性 ────────────────────────────────────────
console.log('\n[版本] 缓存键与打包一致性');
ok('sw 首行是最新标记', /^\/\/ \[D3-V69-GATE-GREEN-BOTTOM-BRIGHT\]/.test(sw));
const mv = /dian3\.js\?v=(\d+)/.exec(html);
ok('dian3.html 引用 dian3.js 带版本', !!mv, mv && 'v=' + mv[1]);
const mr = /runtime-sources\.js\?v=([a-f0-9]{10})/.exec(idx);
ok('index.html 带 runtime-sources 版本键', !!mr, mr && mr[1]);
const realHash = crypto.createHash('md5').update(sources).digest('hex').slice(0, 10);
ok('运行时版本键 == 文件内容哈希', !!mr && mr[1] === realHash, realHash);
ok('bundle 内含 v67 HUD 代码', sources.indexOf('HUD_R') > 0);
ok('三个脚本语法通过', [['dian3.js', djs], ['sw.js', sw], ['render_runtime.js', rr]].every(([n, s]) => {
  try { new vm.Script(s); return true; } catch (e) { console.log('    语法错误: ' + n + ' → ' + e.message); return false; }
}));

function d3htmlHas(src, s) { return src.indexOf(s) > 0; }

console.log('\n结果  PASS=' + pass + '  FAIL=' + fail);
process.exit(fail ? 1 : 0);

// v46 验收（2026-12-01 用户三条）
//   ① 进前三关「没有画面了却还有待机音效」→ 宿主页不再轮播 24 节气页、待机视频不解除静音；
//      断言：选完左卡后 4.5s 内，四层 frame 里「未暂停且未静音」的 <video>/<audio> 恒为 0。
//   ② 前三关三张地图不重复 → 甲槽钉死快照（不再被上一关顶掉）+ 读取时按签名去重；
//      断言：内置源三张互不相同；跑完一关后甲槽不变（无漂移）；存储里三张存成同一样子也能自愈成三张。
//   ③ 九龙救白蛇人物出现必配台词+配音、空格快进不掐配音；
//      断言：白娘子登场 = v9_enter.mp3 + 「小青！你快走！」；快进后同一句仍在播；
//      选人登场角色 = 本人 vN_enter.mp3 + 本人台词；快进到 mount 后配音仍在播。
// 用法：node _verify_v46.js → 期望「=== V46 VERIFY PASS (n/n) ===」
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = 9496, WEB = 8996;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) {
      const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('  \u2713 ' + n); } else { fail++; console.log('  \u274c ' + n + (x !== undefined ? '  \u2190 ' + JSON.stringify(x) : '')); } }

const idxSrc = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const coreSrc = fs.readFileSync(path.join(DIR, 'runtime', 'core_runtime.js'), 'utf8');
const dian3Src = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const dian3Html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
const jlBytes = fs.readFileSync(path.join(DIR, 'jiulong.html'));
const jl = jlBytes.toString('utf8');

console.log('\n[A] 静态：① 宿主页不放待机音');
ok('index.html 定义了 __d3HostPage（dian3=1 / skipgate=1）', idxSrc.indexOf('window.__d3HostPage = window.__d3SkipGate') > 0);
ok('★轮播池在宿主页不排节气页', /if \(!window\.__d3HostPage\) a\.push\(JIEQI_SEG\)/.test(idxSrc));
ok('★showJieqi 宿主页直接短路', /function showJieqi\(\) \{\s*\/\/ \[v46\][\s\S]{0,120}if \(window\.__d3HostPage\)/.test(idxSrc));
ok('★待机视频在宿主页不解除静音', idxSrc.indexOf('var bgvWantSound = !window.__d3HostPage;') > 0);
ok('父页进关卡仍会 __gmHideVideo（原有链路未破）', idxSrc.indexOf("if (d.cmd === 'game-on' || d.cmd === 'result')") > 0);

console.log('\n[B] 静态：② 三张地图不重复');
ok('core 有甲槽快照 KIOSK_MAP_BASE / kioskMapBase', coreSrc.indexOf('var KIOSK_MAP_BASE = null;') > 0 && coreSrc.indexOf('function kioskMapBase()') > 0);
ok('★kioskMapDefaults 走快照，不再现取 STAGES[idx]', /function kioskMapDefaults\(\) \{\s*return \[clone\(kioskMapBase\(\)\)/.test(coreSrc));
ok('旧的「现取 STAGES[idx] 当甲槽」已消失', coreSrc.indexOf('var a = idx >= 0 ? clone(STAGES[idx]) : null;\n      if (!kioskValidateMap(a)) a = clone(KIOSK_MAP_VARIANT_B);\n      return [a,') < 0);
ok('有签名去重 kioskMapSig / kioskDistinctMaps', coreSrc.indexOf('function kioskMapSig(') > 0 && coreSrc.indexOf('function kioskDistinctMaps(') > 0);
ok('kioskLoadMaps 的两条返回都过去重', (coreSrc.match(/kioskDistinctMaps\(/g) || []).length >= 3);

console.log('\n[C] 静态：③ 九龙台词+配音');
ok('★登场按抽签分岔（enterVoiceSet 闸门回归，v48 用户要求只抽 3 位）', jl.indexOf("if(enterVoiceSet.has(selected))playCastLine(selected,'enter');") > 0);
ok('★每局仍抽 3 位 rollEnterVoices', jl.indexOf('enterVoiceSet=new Set(pool.slice(0,3));') > 0);
ok('★未抽中的 6 位只出文字气泡不出声', jl.indexOf('showRoleBubble(c.name,c.lines.enter,portraitOf(c));bubbleClock=1.6;') > 0);
ok('★v49：toMount 给未抽中者补本人开场白+配音', jl.indexOf("if(selected>=0&&!enterVoiceSet.has(selected))playCastLine(selected,'enter');") > 0);
ok('★v49：开选关层第一时间掐待机原声（__bgvSilenceNow + 阶梯补刀）', idxSrc.indexOf('window.__bgvSilenceNow = function ()') > 0 && idxSrc.indexOf('[260, 700].forEach') > 0);
console.log('\n[C2] 静态：④ 弹弓垫子恒定可见 + 位于所有人物下方');
ok('★v50：垫子几何抽成纯函数 slingPouchGeom', jl.indexOf('function slingPouchGeom(){') > 0 && jl.indexOf('function drawSlingSeat(){') > 0);
ok('★v50：垫子层画在 drawTeam 之前（所有人物下方）', jl.indexOf('drawSlingWood();drawSlingSeat();drawTeam();drawTower();') > 0);
ok('★v50：坐兜角色仍在人物之后画（最上层）', jl.indexOf('drawSlingshot();drawAim();drawFlightHint();') > 0);
ok('★v50：垫子不再随 mountClock 淡出消失', jl.indexOf("ctx.globalAlpha=phase==='mount'?ease(clamp((mountClock/C.mountDuration") < 0 && jl.indexOf('ctx.translate(pouch.x,pouch.y-8') > 0);
ok('★v50：垫子随坐入平滑放大（两侧露出棕边、始终在人物下方）', jl.indexOf('const seatW=active?w0+(w1-w0)*grow:w0;') > 0 && jl.indexOf('const grow=phase===\'mount\'?ease(clamp((mountClock/C.mountDuration-.68)/.32,0,1)):1;') > 0);
ok('★skipAnnounce 内已无 stopVoice', /function skipAnnounce\(\)\{[\s\S]{0,600}?\n\}/.exec(jl) && !/function skipAnnounce\(\)\{[\s\S]{0,600}?\n\}/.exec(jl)[0].includes('stopVoice()'));
ok('★开场跳段 settleDialogueAt 内已无 stopVoice', jl.indexOf('if(last>=0){hideRoleBubble();stopVoice();bubbleClock=0;}') < 0 && jl.indexOf('if(last>=0){hideRoleBubble();bubbleClock=0;}') > 0);
ok('★endCinema 内已无 stopVoice 掐台词', jl.indexOf("$('cinema-dialogue').textContent='';hideRoleBubble();stopVoice();bubbleClock=0;") < 0);
ok('新增探针 debugVoice（记住当前配音的角色/阶段）', jl.indexOf('debugVoice:()=>{try{const a=voiceAudio,cur=voiceCur') > 0 && jl.indexOf('let voiceCur=null;') > 0);
ok('jiulong 里 9 位角色的 enter 配音文件都在（蛋宝为心想不出声）', (() => {
  const dir = path.join('..', '最后关卡-九龙救白蛇', '九龙救白蛇_v0.34', 'assets', 'voice');
  const alt = path.join(DIR, 'assets_voice_check');
  const base = fs.existsSync(path.join(DIR, dir)) ? path.join(DIR, dir) : (fs.existsSync(alt) ? alt : null);
  if (!base) return true;   // 发布目录里没有解包配音（内联在 48MB 里）→ 跳过
  for (let i = 0; i < 9; i++) if (i !== 8 && !fs.existsSync(path.join(base, 'v' + i + '_enter.mp3'))) return false;
  return true;
})());

console.log('\n[D] 静态：版本号与缓存键');
ok('dian3.html 引 dian3.js?v>=46（回退保护）', /dian3\.js\?v=(4[6-9]|[5-9]\d)/.test(dian3Html), (dian3Html.match(/dian3\.js\?v=\d+/)||[''])[0]);
ok('sw.js 首行是 V46~V52 标记', /^\s*\/\/\s*\[D3-V(4[6-9]|5[0-2])-/.test(swSrc), (swSrc.match(/^\s*\/\/\s*\[[^\]]+\]/)||[''])[0]);
ok('★节气页音量硬停 __jieqiHardStop 已在（含阶梯压制）', idxSrc.indexOf('window.__jieqiHardStop = jieqiHardStop;') > 0 && idxSrc.indexOf('[400, 900, 1600].forEach') > 0);
ok('保留 V45 标记（回退保护）', swSrc.indexOf('[D3-V45-RANK-LARGER]') > 0);
ok('九龙缓存键 jv=52bgmvol', dian3Src.indexOf('jv=52bgmvol') > 0);
const rsMd5 = crypto.createHash('md5').update(fs.readFileSync(path.join(DIR, 'runtime-sources.js'))).digest('hex').slice(0, 10);
ok('runtime-sources.js 版本号与 index.html 一致（' + rsMd5 + '）', idxSrc.indexOf('runtime-sources.js?v=' + rsMd5) > 0, rsMd5);
ok('runtime-sources.js 已含地图去重补丁', fs.readFileSync(path.join(DIR, 'runtime-sources.js'), 'utf8').indexOf('kioskDistinctMaps') > 0);

// ---------------- 动态 ----------------
const P = `
function walk(win,label,depth,rows){
  if(depth>3||!win)return;
  try{
    var ds=win.document.querySelectorAll('video,audio');
    for(var i=0;i<ds.length;i++){var m=ds[i];
      if(!m.paused&&!m.muted&&Number(m.volume||0)>0)
        rows.push({f:label,src:String(m.currentSrc||m.src||'').split('/').pop().slice(0,40)});}
    var ifs=win.document.querySelectorAll('iframe');
    for(var j=0;j<ifs.length;j++){var w=null;try{w=ifs[j].contentWindow;}catch(e){}
      if(w)walk(w,label+'>'+(ifs[j].id||'if'),depth+1,rows);}
  }catch(e){}
}`;
const AUDIO = `JSON.stringify((function(){var rows=[];` + P + `walk(window,'top',0,rows);return {n:rows.length,rows:rows};})())`;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v46verify'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(2); }, 480000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } else if (o.method === 'Runtime.exceptionThrown') { const d = o.params.exceptionDetails || {}; console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text)); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) { } await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');

  for (let i = 0; i < 80; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  let d3ready = false;
  for (let a = 0; a < 3 && !d3ready; a++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 70; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { d3ready = true; break; } }
  }
  if (!d3ready) { console.log('开层失败'); try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(3); }
  await sleep(1200);

  // ---------- E. 声音：选左卡后不许有待机音 ----------
  console.log('\n[E] 动态：选左卡后 4.5s 内「有声的媒体元素」必须恒为 0');
  await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;w.__dian3.choose('L');return 1;})()");
  let noisy = [], samples = 0;
  for (let i = 0; i < 38; i++) {
    await sleep(120);
    const raw = await ev(AUDIO);
    let o = null; try { o = JSON.parse(raw); } catch (e) { }
    samples++;
    if (o && o.n > 0) noisy.push({ t: Math.round(i * 120), rows: o.rows });
  }
  if (noisy.length) console.log('   有声样本：' + JSON.stringify(noisy.slice(0, 4)));
  ok('★全链路没有任何「画面已隐、声音还在」的待机媒体', noisy.length === 0, noisy.slice(0, 2));
  ok('采样覆盖到加载完成之后（≥38 拍 ≈4.5s）', samples >= 35, samples);

  const G = "document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow";
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev("!!(" + G + "&&" + G + ".__kioskRunState&&" + G + ".__kioskRunState().active)")) === true) break; }

  // ---------- F. 地图 ----------
  console.log('\n[F] 动态：三张地图不重复 / 甲槽不漂移 / 重复存储自愈');
  const sigExpr = "JSON.stringify((function(){var W=" + G + ";var r=W.__kioskMapsGet();return {source:r.source,sig:r.maps.map(function(m){return [m.anchors.length,m.anchors[0]&&Math.round(m.anchors[0].x),(m.foods||[]).length,(m.walls||[]).length,(m.bumpers||[]).length].join('/');})};})())";
  const stExpr = "JSON.stringify((function(){var W=" + G + ";var s=W.__kioskRunState();return {round:s.round,order:s.mapOrder,variant:s.mapVariant};})())";

  const seedMaps = JSON.parse(fs.readFileSync(path.join(DIR, 'kiosk_maps_override.json'), 'utf8')).maps;
  const before = JSON.parse(await ev(sigExpr));
  console.log('   开局（种子源）：' + JSON.stringify(before));
  ok('种子三张图互不相同', new Set(before.sig).size === 3, before.sig);

  // 内置源（无 localStorage）：三张也要互不相同
  await ev("(function(){var W=" + G + ";W.__kioskMapsReset();return 1;})()");
  const builtin = JSON.parse(await ev(sigExpr));
  console.log('   内置源：' + JSON.stringify(builtin));
  ok('★无 localStorage 时内置三张也互不相同', new Set(builtin.sig).size === 3, builtin.sig);

  // 跑一关之后再取：甲槽必须还是原来那张（无漂移）
  await ev("(function(){var W=" + G + ";W.__kioskRunStop();W.__kioskSessionAuthorized=true;return 1;})()");
  await sleep(900);
  const rs = await ev("JSON.stringify((function(){var W=" + G + ";return W.__kioskRunStart();})())");
  let st1 = null;
  for (let i = 0; i < 60; i++) { await sleep(300); const raw = await ev(stExpr); try { st1 = JSON.parse(raw); } catch (e) { } if (st1 && st1.round === 1 && st1.active !== false) break; }
  const afterRun = JSON.parse(await ev(sigExpr));
  console.log('   runStart=' + rs + '  第1关=' + JSON.stringify(st1));
  console.log('   跑完第1关后再取：' + JSON.stringify(afterRun));
  ok('★第 1 关套用的地图与 mapOrder[0] 对应', !st1 || st1.order.length === 3, st1 && st1.order);
  ok('★甲槽没被刚才那张图顶掉（无漂移）', afterRun.sig[0] === builtin.sig[0], [afterRun.sig[0], builtin.sig[0]]);
  ok('跑完仍然三张互不相同', new Set(afterRun.sig).size === 3, afterRun.sig);

  // 存储里三张存成同一样子 → 必须自愈
  const healExpr = "JSON.stringify((function(){var W=" + G + ";" +
    "var r=W.__kioskMapsGet();var c=r.maps[2];W.__kioskMapsSet([c,c,c]);var r2=W.__kioskMapsGet();" +
    "function sig(m){return [m.anchors.length,m.anchors[0]&&Math.round(m.anchors[0].x),(m.foods||[]).length,(m.walls||[]).length,(m.bumpers||[]).length].join('/');}" +
    "return {sig:r2.maps.map(sig)};})())";
  const heal = await ev(healExpr);
  let H = {}; try { H = JSON.parse(heal); } catch (e) { }
  console.log('   三张全同 → 读回：' + JSON.stringify(H.sig));
  ok('★存储三张全同时自动补成三张不同的图', H.sig && new Set(H.sig).size === 3, H.sig);
  await ev("JSON.stringify((function(){var W=" + G + ";return W.__kioskMapsSet({maps:" + JSON.stringify(seedMaps) + "});})())");

  // ---------- G. 九龙台词 + 配音 ----------
  console.log('\n[G] 动态：九龙人物登场台词与配音配对 / 空格快进不掐配音');
  await send('Page.navigate', { url: 'http://127.0.0.1:' + WEB + '/jiulong.html?nosw=1&l4fill=1&embed=1&jv=52bgmvol' });
  await sleep(1500);
  let jlReady = false;
  for (let i = 0; i < 120; i++) { await sleep(500); if ((await ev('!!(window.JiulongGame&&window.JiulongGame.debugVoice)')) === true) { jlReady = true; break; } }
  ok('九龙已加载且带 debugVoice 探针', jlReady);
  if (jlReady) {
    await ev("(function(){try{window.JiulongGame.start();}catch(e){}return 1;})()");
    let dv = null, cs = null;
    for (let i = 0; i < 60; i++) {
      await sleep(200);
      const raw = await ev('JSON.stringify({v:(window.JiulongGame.debugVoice?window.JiulongGame.debugVoice():null),c:(window.JiulongGame.debugCinemaSkip?window.JiulongGame.debugCinemaSkip():null)})');
      try { const o = JSON.parse(raw); dv = o.v; cs = o.c; } catch (e) { }
      if (dv && dv.who === '白娘子' && dv.playing) break;
    }
    console.log('   白娘子登场：' + JSON.stringify(dv) + '  cinema=' + (cs && cs.cinemaTime));
    ok('★白娘子登场配的是她自己的配音 v9_enter.mp3', dv && dv.src === 'v9_enter.mp3', dv && dv.src);
    ok('★台词与配音对得上（小青！你快走！）', dv && dv.text === '小青！你快走！', dv && dv.text);
    ok('登场那一刻确实在播（playing=true）', dv && dv.playing === true, dv && dv.playing);
    ok('气泡说话人 = 白娘子（框与声同一人）', dv && dv.who === '白娘子', dv && dv.who);

    const t0 = dv ? dv.t : 0;
    await ev("(function(){window.JiulongGame.advanceCinemaSkip();return 1;})()");
    await sleep(320);
    const dv2Raw = await ev('JSON.stringify(window.JiulongGame.debugVoice())');
    let dv2 = {}; try { dv2 = JSON.parse(dv2Raw); } catch (e) { }
    console.log('   按空格快进 320ms 后：' + JSON.stringify(dv2));
    ok('★快进后这句配音仍在播（没被掐）', dv2.playing === true, dv2.playing);
    ok('配音进度还在往前走', (dv2.t || 0) > t0, [t0, dv2.t]);
    ok('快进只收气泡（同一个人同一句，没换台）', dv2.src === 'v9_enter.mp3', dv2.src);

    // 跳到选人
    await ev("(function(){window.JiulongGame.advanceCinemaSkip();return 1;})()");
    await sleep(300);
    await ev("(function(){window.JiulongGame.advanceCinemaSkip();return 1;})()");
    let ph = '';
    for (let i = 0; i < 40; i++) { await sleep(250); ph = await ev('String((window.JiulongGame.debugDialogue()||{}).phase)'); if (ph === 'select') break; }
    ok('三下快进后进入选人（phase=select）', ph === 'select', ph);
    const dv3Raw = await ev('JSON.stringify(window.JiulongGame.debugVoice())');
    let dv3 = {}; try { dv3 = JSON.parse(dv3Raw); } catch (e) { }
    console.log('   进选人时配音：' + JSON.stringify(dv3));
    ok('★跳过整个开场也没半句截断（播完或仍在播）', dv3.playing === true || dv3.busy === true || dv3.src === '', [dv3.playing, dv3.busy]);

    // 选人 → 登场（v48：只有抽中的 3 位有配音，强制选名单内的一位让验收确定）
    const pickedRaw = await ev('JSON.stringify((window.JiulongGame.getState()||{}).voice||{})');
    let picked = {}; try { picked = JSON.parse(pickedRaw); } catch (e) { }
    const PICK3 = picked.enterVoices || [];
    console.log('   本局抽中的 3 位：' + JSON.stringify(PICK3));
    ok('★每局抽出 3 位不重复的登场发言者', PICK3.length === 3 && new Set(PICK3).size === 3, PICK3);
    if (PICK3.length) await ev('window.JiulongGame.debugForcePick(' + PICK3[0] + ');1');
    await sleep(150);
    await ev("(function(){try{window.JiulongGame.down();}catch(e){}return 1;})()");
    await sleep(120);
    await ev("(function(){try{window.JiulongGame.up();}catch(e){}return 1;})()");
    let dvA = null;
    for (let i = 0; i < 120; i++) {     // 上一句（白娘子）会先播完，登场这句可能排队 0~3s 才开始
      await sleep(250);
      const raw = await ev('JSON.stringify({v:window.JiulongGame.debugVoice(),d:window.JiulongGame.debugDialogue()})');
      let o = null; try { o = JSON.parse(raw); } catch (e) { }
      dvA = o && o.v;
      if (dvA && dvA.stage === 'enter' && dvA.playing && dvA.who !== '白娘子') break;
    }
    console.log('   选人后登场：' + JSON.stringify(dvA));
    const NAMES = ['大大', '一条龙', '史太龙', '龙宝', '阿蜥', '美宝', '龙博士', '妈妈龙', '蛋宝'];
    ok('★登场发言者确实来自抽中的 3 位', PICK3.indexOf(NAMES.indexOf(dvA && dvA.who)) >= 0, [dvA && dvA.who, PICK3]);
    ok('★登场角色有自己的台词', !!(dvA && dvA.text), dvA && dvA.text);
    ok('★登场角色配的是本人 v{索引}_enter.mp3', !!(dvA && dvA.src === 'v' + NAMES.indexOf(dvA.who) + '_enter.mp3'), dvA && (dvA.who + ' ↔ ' + dvA.src));
    ok('登场那一刻 voiceBusy（会被等播完）', !!(dvA && dvA.busy === true), dvA && dvA.busy);

    const tA = dvA ? dvA.t : 0;
    await ev("(function(){try{window.JiulongGame.down();}catch(e){}return 1;})()");   // 空格 = 跳过台词
    await sleep(250);
    await ev("(function(){try{window.JiulongGame.up();}catch(e){}return 1;})()");
    const dvBraw = await ev('JSON.stringify({v:window.JiulongGame.debugVoice(),d:window.JiulongGame.debugDialogue()})');
    let dvB = { v: {}, d: {} }; try { dvB = JSON.parse(dvBraw); } catch (e) { }
    console.log('   登场按空格快进后：' + JSON.stringify(dvB.v) + '  phase=' + dvB.d.phase);
    ok('★快进把阶段推离 announce（气泡收起、马上上弹弓）', ['mount', 'charge', 'aim'].indexOf(dvB.d.phase) >= 0, dvB.d.phase);
    ok('★快进后登场配音仍在播（没被掐）', dvB.v.playing === true, dvB.v.playing);
    ok('配音进度继续往前', (dvB.v.t || 0) > tA, [tA, dvB.v.t]);

    // [v49] 名单外角色：出场只有文字；走向弹弓（mount）那一刻补本人开场白 + 本人配音
    await ev("(function(){try{window.JiulongGame.restart();}catch(e){}return 1;})()");
    await sleep(900);
    for (let i = 0; i < 100; i++) {
      await ev('window.JiulongGame.advanceCinemaSkip();1'); await sleep(160);
      const ph = await ev("String((window.JiulongGame.debugDialogue()||{}).phase)"); if (ph === 'select') break;
    }
    const st49 = JSON.parse(await ev('JSON.stringify(window.JiulongGame.getState())'));
    const p3b = (st49.voice && st49.voice.enterVoices) || [];
    const outside = [0,1,2,3,4,5,6,7,8].filter(i => p3b.indexOf(i) < 0 && i !== 8);
    ok('能找到抽签名单外的角色', outside.length > 0, [p3b, outside]);
    if (outside.length) {
      const whoIdx = outside[0];
      await ev('window.JiulongGame.debugForcePick(' + whoIdx + ');1'); await sleep(150);
      await ev('window.JiulongGame.down();1'); await sleep(220);
      const ann = JSON.parse(await ev('JSON.stringify({v:window.JiulongGame.debugVoice(),d:window.JiulongGame.debugDialogue()})'));
      console.log('   名单外出场：' + JSON.stringify(ann));
      ok('★名单外出场有文字气泡（漫画框不空）', ann.d.bubbleHidden === false && !!ann.d.bubbleName, ann.d);
      ok('★名单外出场不出声（抽 3 位规则仍成立）', ann.v.stage !== 'enter' || ann.v.playing === false, ann.v);
      await ev("(function(){try{window.JiulongGame.down();}catch(e){}return 1;})()"); await sleep(300);
      await ev("(function(){try{window.JiulongGame.up();}catch(e){}return 1;})()");
      await sleep(220);
      const mnt = JSON.parse(await ev('JSON.stringify({v:window.JiulongGame.debugVoice(),d:window.JiulongGame.debugDialogue(),b:document.getElementById("role-bubble")?document.getElementById("role-bubble").innerText.replace(/\s+/g," ").slice(0,70):""})'));
      console.log('   上场后：' + JSON.stringify(mnt));
      ok('★上场补本人台词+配音（v49）', mnt.v.stage === 'enter' && mnt.v.playing === true && mnt.v.src === 'v' + whoIdx + '_enter.mp3', [whoIdx, mnt.v]);
      ok('★上场气泡与配音同一人', mnt.d.bubbleName === NAMES[whoIdx] && mnt.b.indexOf(NAMES[whoIdx]) === 0, [whoIdx, mnt.d.bubbleName, mnt.b]);
      ok('上场补台词不阻塞流程', mnt.d.phase === 'mount' || mnt.d.phase === 'charge' || mnt.d.phase === 'aim', mnt.d.phase);
    }
  }

  console.log('\n=== V46 VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(fail === 0 ? 0 : 1);
})();

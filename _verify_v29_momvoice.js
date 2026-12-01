// v29 验收：第四关「妈妈龙大招配音只留『这一下如何？』，去掉『站稳喽——！』」
//   真实引擎路径（直接加载 jiulong.html 单文件）：
//   intro → start → cinema → skipIntro → select → debugForcePick(7) → mount → charge → aim → flight → 大招
//   断言点：妈妈龙大招播的是 v7_hit.mp3（shoutKey=7_hit、时长≈1.85s），
//           对照组（大大 0）仍走 v0_skill.mp3，其它角色不受影响。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9429;
const WEB = 8929;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const JV = '43skill';   // [v43] 缓存键已升到 43skill
const URL = 'http://127.0.0.1:' + WEB + '/jiulong.html?dian3=1&nosw=1&embed=1&l4fill=1&jv=' + JV;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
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
      fs.createReadStream(f, { start: st, end: en }).pipe(r);
      return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function shot(send, name) {
  return send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    .then(r2 => { fs.writeFileSync(path.join(DIR, name), Buffer.from(r2.result.data, 'base64')); console.log('  [shot] ' + name); })
    .catch(() => {});
}
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v29mom_c'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 260000);
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');

  let ready = false;
  for (let i = 0; i < 70; i++) { await sleep(500); if ((await ev('typeof window.JiulongGame')) === 'object') { ready = true; break; } }
  ok(ready, '第四关引擎就绪（48MB 单文件已解析）');
  if (!ready) { ch.kill(); process.exit(1); }
  await sleep(2000);

  const D = `JSON.stringify(window.JiulongGame.debugDialogue())`;
  const S = `JSON.stringify(window.JiulongGame.getState())`;
  const TXT = `(function(){var b=document.getElementById('role-bubble');return b?(b.hidden?'':b.textContent.replace(/\\s+/g,' ').trim()):'(none)';})()`;

  // ---------- ① 静态：只改了妈妈龙一条 ----------
  const src = fs.readFileSync(path.join(DIR, 'jiulong.html'), 'utf8');
  ok(/const SKILL_SHOUT=\[[^\]]*'这一下如何？',''\]/.test(src), "SKILL_SHOUT 末位文案改成「这一下如何？」（妈妈龙索引 7）");
  ok(src.indexOf("SKILL_SHOUT_STAGE={7:'hit',5:'hit'}") > 0, "SKILL_SHOUT_STAGE 里 7:'hit' 仍在（v43 顺带加了美宝 5:'hit'）");
  const shoutRow = /const SKILL_SHOUT=\[([^\]]*)\]/.exec(src);
  ok(!!shoutRow && (shoutRow[1].match(/,/g) || []).length === 8, 'SKILL_SHOUT 仍是 9 项，其它 8 位角色文案未动', shoutRow ? shoutRow[1].slice(0, 40) + '…' : '-');
  ok(shoutRow && /嘿——哟！/.test(shoutRow[1]) && /星陨——落！/.test(shoutRow[1]) && /呀呼——！/.test(shoutRow[1]), '对照组文案（大大/龙博士/美宝）原样保留');
  const ghost = src.split('站稳喽').length - 1;
  const ghostCode = src.split('\n').filter(l => l.indexOf('站稳喽') >= 0 && !/^\s*\/\//.test(l)).length;
  ok(ghostCode === 0, '「站稳喽」只剩注释留档，代码里再无残留', '总命中 ' + ghost + ' 行，非注释 ' + ghostCode + ' 行');
  ok(src.indexOf("shoutKey=index+'_'+st;") > 0, 'shoutOf() 按 stage 取音并记 shoutKey 探针');
  ok(src.indexOf('shoutKey,shoutDur:') > 0, 'debugDialogue 暴露 shoutKey / shoutDur');

  // 内嵌音频：v7_hit 必须真的在 ASSET_DATA 里（单文件不带 assets 目录）
  const hitLen = await ev(`(function(){try{var v=window.ASSET_DATA&&window.ASSET_DATA['assets/voice/v7_hit.mp3'];return v?String(v).length:0;}catch(e){return -1;}})()`);
  ok(typeof hitLen === 'number' && hitLen > 5000, 'v7_hit.mp3 已内嵌到 ASSET_DATA（无需外链）', 'base64 ' + hitLen + 'B');
  const skillLen = await ev(`(function(){try{var v=window.ASSET_DATA&&window.ASSET_DATA['assets/voice/v7_skill.mp3'];return v?String(v).length:0;}catch(e){return -1;}})()`);
  ok(typeof skillLen === 'number' && skillLen > 5000, 'v7_skill.mp3 也在包内（对照组可播）', 'base64 ' + skillLen + 'B');

  // ---------- ② 跑一局：强制选妈妈龙（7） ----------
  async function runRound(target, shotTag) {
    const log = { target, slots: [], picked: false, shout: null, bubble: '', phase: '' };
    await ev('window.JiulongGame.start();1');
    await sleep(1000);
    await ev('window.JiulongGame.skipIntro();1');
    // 等 select
    let phase = '';
    for (let i = 0; i < 80; i++) {
      await sleep(200);
      const st = JSON.parse(await ev(S));
      phase = st.phase;
      if (phase === 'select') break;
    }
    log.phaseAtPick = phase;
    // 轮盘还在转就先停一下（v28 经验：down 两次加速停）
    if (phase !== 'select') {
      await ev('window.JiulongGame.down();1'); await sleep(400);
      await ev('window.JiulongGame.down();1'); await sleep(400);
      for (let i = 0; i < 60; i++) { await sleep(200); const st = JSON.parse(await ev(S)); phase = st.phase; if (phase === 'select') break; }
    }
    const forced = await ev('window.JiulongGame.debugForcePick(' + target + ')');
    log.picked = forced === true || forced === 'true';
    await sleep(300);
    // 确认选择 → 上弹弓
    await ev('window.JiulongGame.down();1');
    // 等 charge（中间会过 announce / mount）
    let sawAnnounce = false;
    for (let i = 0; i < 90; i++) {
      await sleep(200);
      const st = JSON.parse(await ev(S));
      phase = st.phase;
      if (phase === 'announce') sawAnnounce = true;
      if (phase === 'charge') break;
    }
    log.sawAnnounce = sawAnnounce;
    log.phaseAtCharge = phase;
    // 出战角色名要等确认选人之后才读得到（select 阶段 selected 仍是 -1）
    // getState().selected 是角色 id（0..8），getState().roles 按同一顺序给名字
    const stC = JSON.parse(await ev(S));
    log.selectedName = (stC.heroPose && stC.heroPose[0] && stC.heroPose[0].hero)
      || (stC.roles && stC.selected >= 0 && stC.roles[stC.selected] && stC.roles[stC.selected].name)
      || stC.selected;
    log.selectedIndex = stC.selectedIndex;
    if (phase !== 'charge') return log;
    // 蓄力 → 松手 → aim → 开火
    await ev('window.JiulongGame.down();1');
    await sleep(1100);
    await ev('window.JiulongGame.up();1');
    await sleep(500);
    let st3 = JSON.parse(await ev(S));
    log.phaseAtAim = st3.phase;
    if (st3.phase !== 'aim') return log;
    await ev('window.JiulongGame.down();1');
    await sleep(300);
    // 飞行中按一下 = 放大招
    await ev('window.JiulongGame.down();1');
    await sleep(260);
    const d = JSON.parse(await ev(D));
    log.shout = { key: d.shoutKey, dur: d.shoutDur, playing: d.shoutPlaying, phase: d.phase };
    log.bubble = await ev(TXT);
    await shot(send, shotTag);
    return log;
  }

  const mom = await runRound(7, 'v29_1_mom_skill.png');
  console.log('  [妈妈龙一局] ' + JSON.stringify({ picked: mom.picked, who: mom.selectedName, idx: mom.selectedIndex, announce: mom.sawAnnounce, charge: mom.phaseAtCharge, aim: mom.phaseAtAim, shout: mom.shout, bubble: mom.bubble }).slice(0, 400));
  ok(mom.picked, '强制选人成功（debugForcePick）');
  ok(mom.selectedName === '妈妈龙', '本局出战角色 = 妈妈龙', String(mom.selectedName));
  ok(!!mom.shout, '走到大招（飞行中按下）', mom.shout ? JSON.stringify(mom.shout) : '-');
  if (mom.shout) {
    ok(mom.shout.key === '7_hit', '妈妈龙大招播的是 v7_hit.mp3（不再是 v7_skill）', 'shoutKey=' + mom.shout.key);
    ok(Math.abs((mom.shout.dur || 0) - 1.85) < 0.12, '音频时长 ≈1.85s = 「这一下如何？」那条', 'dur=' + mom.shout.dur);
    ok(mom.shout.playing === true, '大招那一刻喊叫真的在响', 'playing=' + mom.shout.playing);
    ok(/重力冲刺/.test(mom.bubble || ''), '大招气泡仍是技能名「妈妈龙 · 重力冲刺」（文字未动）', String(mom.bubble).slice(0, 30));
  }

  // ---------- ③ 对照组：重开一局选大大（0），喊叫仍走 v0_skill ----------
  await ev('window.JiulongGame.restart();1');
  await sleep(1500);
  const big = await runRound(0, 'v29_2_big_skill.png');
  console.log('  [对照组一局] ' + JSON.stringify({ picked: big.picked, who: big.selectedName, shout: big.shout }).slice(0, 300));
  ok(big.selectedName === '大大', '对照组出战角色 = 大大', String(big.selectedName));
  if (big.shout) {
    ok(big.shout.key === '0_skill', '其它角色喊叫仍走各自的 v{i}_skill.mp3（未被误改）', 'shoutKey=' + big.shout.key);
    ok(Math.abs((big.shout.dur || 0) - 1.76) < 0.12, '大大喊叫时长 ≈1.76s（原音不变）', 'dur=' + big.shout.dur);
  }

  // ---------- ④ 外链条：dian3 外壳破缓存 ----------
  const dz = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  ok(dz.indexOf('jv=' + JV) > 0, 'dian3.js 九龙 URL 缓存破除参数 = jv=' + JV);
  ok(dz.indexOf('28nodlg') < 0, '旧 jv=28nodlg 已不存在');
  const dh = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  ok(/dian3\.js\?v=(29|3[0-9]|[4-9][0-9])/.test(dh), 'dian3.html 引用 dian3.js?v>=29');
  const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
  ok(sw.indexOf('[D3-V29-MOM-SKILL-VOICE') > 0, 'sw.js 版本注释已加（触发一次更新，CACHE 不变）');
  ok(/CACHE\s*=\s*'stwx-hz-main'/.test(sw), "CACHE 仍固定 stwx-hz-main（不清缓存）");

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V29 MOM SKILL VOICE VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

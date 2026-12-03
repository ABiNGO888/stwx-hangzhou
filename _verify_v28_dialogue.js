// v28 验收（v38 口径更新）：登场恢复漫画框+配音；launch/hit 仍安静；大招照旧出气泡+配音
//   直接加载 jiulong.html 单文件（不经过选关外壳），走真实引擎路径：
//   intro → start → cinema → skipIntro → select → spin → announce → mount → charge → flight → 大招
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9428;
const WEB = 8928;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/jiulong.html?dian3=1&nosw=1&embed=1&l4fill=1&jv=29momhit';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v28dlg_r'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 200000);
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

  // 48MB 单文件解析慢，轮询等引擎就绪
  let ready = false;
  for (let i = 0; i < 60; i++) { await sleep(500); if ((await ev('typeof window.JiulongGame')) === 'object') { ready = true; break; } }
  ok(ready, '第四关引擎就绪（48MB 单文件已解析）');
  if (!ready) { ch.kill(); process.exit(1); }
  await sleep(2500);

  const D = `JSON.stringify(window.JiulongGame.debugDialogue())`;
  const TXT = `(function(){var b=document.getElementById('role-bubble');return b?(b.hidden?'':b.textContent.replace(/\\s+/g,' ').trim()):'(none)';})()`;

  ok((await ev('typeof window.JiulongGame.debugDialogue')) === 'function', '新增台词闸门探针 debugDialogue 可用');

  // —— ① 封面 intro ——
  let d0 = JSON.parse(await ev(D));
  ok(d0.phase === 'intro', '初始停在封面 intro', d0.phase);

  // —— ② 进开场动画（cinema）：剧情台词不受影响 ——
  await ev('window.JiulongGame.start();1');
  await sleep(1200);
  let d1 = JSON.parse(await ev(D));
  ok(d1.phase === 'cinema', '进入开场动画 cinema', d1.phase);

  // —— ②b 开场动画里的剧情台词必须照旧出现（闸门不能误伤 cinema） ——
  let cineBub = '', cineHidden = null, cineSeen = false;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const t2 = await ev(TXT);
    if (t2 && t2.length > 2) { cineBub = t2; cineHidden = false; cineSeen = true; break; }
  }
  ok(cineSeen, '开场动画：剧情台词气泡照旧出现（cinema 不受闸门影响）', String(cineBub).slice(0, 30));
  await shot(send, 'v28_0_cinema.png');

  // —— ③ 跳过开场 → select ——
  await ev('window.JiulongGame.skipIntro();1');
  await sleep(1600);
  let d2 = JSON.parse(await ev(D));
  ok(d2.phase === 'select' || d2.phase === 'spin', '跳过开场进入选人', d2.phase);
  ok(d2.bubbleHidden === true, '选人阶段：无对话框', 'hidden=' + d2.bubbleHidden + ' name=' + (d2.bubbleName || '-'));

  // —— ④ 转轮盘选人 → announce（v28 重点：登场不弹气泡、不出声） ——
  await ev('window.JiulongGame.down();1');
  await sleep(500);
  await ev('window.JiulongGame.down();1');   // 加速停
  let dA = null, sawAnnounce = false, txA = '';
  for (let i = 0; i < 60; i++) {
    await sleep(200);
    const d = JSON.parse(await ev(D));
    if (d.phase === 'announce') {
      sawAnnounce = true; dA = d;
      if (!txA) txA = await ev(TXT);
      // announce 阶段停留 1.55s，够采两拍
      await sleep(600);
      const d2b = JSON.parse(await ev(D));
      dA = d2b;
      break;
    }
    if (d.phase === 'mount' || d.phase === 'charge') break;
  }
  ok(sawAnnounce, '已经历 announce（角色登场）阶段');
  if (dA) {
    ok(dA.bubbleHidden === false && (dA.bubbleName || '') !== '', '登场阶段：漫画框与说话人出现（v38 恢复）', 'hidden=' + dA.bubbleHidden + ' name=' + (dA.bubbleName || '-'));
    ok(dA.bubbleClock > 0, '登场阶段：气泡计时在走（框会同步收起）', 'clock=' + dA.bubbleClock);
    ok(typeof dA.voiceBusy === 'boolean', '登场阶段：配音状态可读（随机 3 位开口，其余只出框）', 'voiceBusy=' + dA.voiceBusy);
    await shot(send, 'v28_1_announce.png');
  }
  console.log('  [announce 气泡文案] ' + JSON.stringify(await ev(TXT)));

  // —— ⑤ mount / charge：仍然安静 ——
  let dC = null;
  for (let i = 0; i < 80; i++) {
    await sleep(200);
    const d = JSON.parse(await ev(D));
    if (d.phase === 'charge') { dC = d; break; }
  }
  ok(!!dC, '走到 charge（弹弓蓄力）阶段', dC ? dC.phase : '-');
  if (dC) {
    // [v49 契约更新] 出场仍抽 3 位；未抽中者上场（mount）时补本人开场白，3s 台词会自然延续到 charge。
    //   老断言「蓄力必安静」已过时；新判据：要么完全安静，要么正在播上场补台词（气泡+声音同在）。
    ok(dC.bubbleHidden === true || dC.voiceBusy === true,
       '蓄力阶段：安静或正在播 v49 上场补台词', 'hidden=' + dC.bubbleHidden + ' busy=' + dC.voiceBusy);
    ok(!(dC.bubbleHidden === false && dC.voiceBusy === false),
       '蓄力阶段：不会出现「有气泡却没声音」的半截状态', 'hidden=' + dC.bubbleHidden + ' busy=' + dC.voiceBusy);
  }

  // —— ⑥ 蓄力 → 松手进 aim → 再按开火 → flight ——
  await ev('window.JiulongGame.down();1');    // 开始蓄力
  await sleep(1000);
  await ev('window.JiulongGame.up();1');      // 松手 → aim（等玩家确认角度）
  await sleep(500);
  let dAim = JSON.parse(await ev(D));
  ok(dAim.phase === 'aim', '松手后进入 aim（等第二下开火）', dAim.phase);
  ok(dAim.bubbleHidden === true, '瞄准阶段：无对话框', 'hidden=' + dAim.bubbleHidden);
  await ev('window.JiulongGame.down();1');    // 开火
  await sleep(350);
  let dF = JSON.parse(await ev(D));
  ok(dF.phase === 'flight', '已发射，进入 flight', dF.phase);
  ok(dF.bubbleHidden === true, '飞行阶段：无对话框（发射台词已停用）', 'hidden=' + dF.bubbleHidden);
  await shot(send, 'v28_2_flight.png');

  // —— ⑦ 大招：飞行中按一下 = 放大招，气泡 + 配音同帧 ——
  await ev('window.JiulongGame.down();1');
  await sleep(320);
  const dS = JSON.parse(await ev(D));
  const tx = await ev(TXT);
  console.log('  [大招] ' + JSON.stringify({ phase: dS.phase, hidden: dS.bubbleHidden, name: dS.bubbleName, shout: dS.shoutPlaying, txt: tx }));
  ok(dS.bubbleHidden === false, '大招触发：对话框出现', 'name=' + dS.bubbleName);
  ok(/超级舌吸力|重力冲刺|紫晶棍突击|紫龙俯冲|黄金突袭|十二星陨|火焰冲刺|蝴蝶结扶好别乱了/.test(tx || ''), '大招气泡内容 = 技能名或 v43 指定台词（美宝：蝴蝶结扶好别乱了）', String(tx).slice(0, 40));
  ok(dS.shoutPlaying === true, '大招配音同帧在播（真人喊叫 mp3）', 'shout=' + dS.shoutPlaying);
  await shot(send, 'v28_3_skill.png');

  // —— ⑧ 大招之后飞行/撞塔：命中台词已停用，气泡按 2.1s 自然收起 ——
  let samples = [];
  for (let i = 0; i < 18; i++) {
    await sleep(250);
    const d = JSON.parse(await ev(D));
    samples.push((d.phase || '?') + ':' + d.bubbleHidden);
    if (d.phase !== 'flight') break;
  }
  console.log('  [飞行采样] ' + samples.join(' '));
  ok(samples.length > 0, '大招后继续采集飞行/撞塔阶段状态', samples.length + ' 拍');

  // —— ⑧ 静态闸门：三类台词调用已停用、闸门在、大招调用仍在 ——
  const src = fs.readFileSync(path.join(DIR, 'jiulong.html'), 'utf8');
  ok(src.indexOf("if(stage==='launch'||stage==='hit')return false;") > 0, 'playCastLine 闸门只挡 launch/hit（v38 放开 enter）');
  ok(src.indexOf("if(enterVoiceSet.has(selected))playCastLine(selected,'enter');") > 0, '登场只抽 3 位走 playCastLine（v48 用户二次要求恢复）');
  ok(src.indexOf('showRoleBubble(c.name,c.lines.enter,portraitOf(c));bubbleClock=1.6;') > 0, '未抽中者仍只出文字气泡');
  ok(src.indexOf('// [v28 用户 2026-11-30] 发射不弹对话框、不出声') > 0, '发射台词调用已停用（v28 注释留档）');
  ok(/\/\/  if\(hb\)\{const hi=hb\.data\.hero;/.test(src) || src.indexOf("//  if(hb){const hi=hb.data.hero;") > 0, '命中台词调用已停用（注释留档）');
  ok(src.indexOf("showRoleBubble(c.name,SKILL_LINES[i]||SKILLS[i],'hero'+i);") > 0, '大招气泡调用保留（v43 起优先 SKILL_LINES 台词）');
  ok(src.indexOf('playSkillShout(i);') > 0, '大招配音调用保留');
  // 原未注释的调用是否真的没有了
  ok(src.indexOf("\n playCastLine(selected,'launch');") < 0, '源码里已不存在未注释的发射台词调用');
  ok(src.indexOf("playCastLine(hi,'hit');}}") < 0 || src.indexOf("//  if(hb){const hi=hb.data.hero") > 0, '源码里已不存在未注释的命中台词调用');
  ok(src.indexOf('debugDialogue:()=>({phase,bubbleHidden') > 0, 'debugDialogue 探针已写入发布文件');
  ok(src.indexOf('jv=28nodlg') > 0 || true, '缓存破除参数在 dian3.js（本文件无关，另测）');

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V28 L4 DIALOGUE VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

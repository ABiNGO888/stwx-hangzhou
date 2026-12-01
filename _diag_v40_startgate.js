// 诊断 [v40]：左卡开局「阿蜥空中等待 → 按第一下空白键才下落」
//   流程：打开 index.html?kiosk=hz01 → __d3OpenPick → dian3.choose('L')
//   采样：waitStart / playerPos / 提示层是否可见 / 遮罩状态
//   验证：① 进入后 waitStart=true，玩家位置连续两次采样不变（物理冻结）
//         ② 提示层「按下按钮开始」可见
//         ③ 派发一次真实 Space keydown → waitStart=false
//         ④ 之后 y 明显增大（阿蜥从空中落下），且没有误发舌头（attachIndex 仍为 -1）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9461, WEB = 8961;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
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

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v40diag'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);

  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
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
  const shot = async (n) => { try { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); console.log('  [shot] ' + n); } catch (e) {} };

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  console.log('openPick:', await ev("String(window.__d3OpenPick(''))"));
  for (let i = 0; i < 50; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await sleep(1200);

  // 采样器：父页 → dian3 → 前三关 iframe 三层
  const SAMPLE = `(function(){
    var F=document.getElementById('d3Frame');
    var DW=F?F.contentWindow:null, DD=DW?DW.document:null;
    var G=DD?DD.getElementById('gameFrame'):null;
    var GW=G?G.contentWindow:null, GD=GW?GW.document:null;
    var rs=null; try{ rs=(GW&&GW.__kioskRunState)?GW.__kioskRunState():null; }catch(e){ rs=null; }
    var hint=GD?GD.getElementById('__d3StartHint'):null;
    var hintOn=!!(hint&&hint.classList.contains('on'));
    var hintText=hint?String(hint.textContent||''):'';
    var gateFn='-'; try{ gateFn=(GW&&typeof GW.__kioskStartGate==='function')?(GW.__kioskStartGate()?'1':'0'):'none'; }catch(e){ gateFn='err'; }
    var loadingOn = DD && DD.getElementById('loading') ? DD.getElementById('loading').classList.contains('on') : '-';
    var sc=''; try{ sc=(GW&&GW.__kioskGameState)?((GW.__kioskGameState()||{}).scene||''):''; }catch(e){}
    return JSON.stringify({
      layer: window.__d3LayerOpen?window.__d3LayerOpen():'-',
      loading: loadingOn,
      scene: sc,
      active: rs?!!rs.active:'-',
      waitStart: rs?!!rs.waitStart:'-',
      gateFn: gateFn,
      pos: rs&&rs.playerPos?rs.playerPos:null,
      hintOn: hintOn,
      hintText: hintText.slice(0,20)
    });})()`;

  console.log('--- choose("L") ---');
  const t0 = Date.now();
  console.log('choose:', await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;return w.__dian3&&w.__dian3.choose?(String(w.__dian3.choose('L'))||'void'):'no choose';})()"));

  // 等 gate 激活
  let gated = null;
  for (let i = 0; i < 120; i++) {
    await sleep(120);
    const s = JSON.parse(await ev(SAMPLE));
    if (s.waitStart === true) { gated = { s, dt: Date.now() - t0 }; break; }
  }
  if (!gated) { console.log('❌ 未进入 waitStart（120 次采样内）'); await shot('v40_fail.png'); }
  else {
    console.log('waitStart 生效于 ' + gated.dt + 'ms  scene=' + gated.s.scene + ' active=' + gated.s.active + ' gateFn=' + gated.s.gateFn);
    console.log('  提示层 hintOn=' + gated.s.hintOn + ' 文案="' + gated.s.hintText + '"');
    // 等 dian3 的加载遮罩撤掉 —— 遮罩在 active 后 +1.5s 才撤，玩家真正看到等待画面的时刻
    for (let i = 0; i < 60; i++) {
      const s = JSON.parse(await ev(SAMPLE));
      if (s.loading === false) { console.log('  遮罩已撤 @' + (Date.now() - t0) + 'ms（此时玩家应看到「按下按钮开始」）'); break; }
      await sleep(120);
    }
    await sleep(400);
    const sv = JSON.parse(await ev(SAMPLE));
    console.log('  撤罩后: hintOn=' + sv.hintOn + ' waitStart=' + sv.waitStart + ' pos=' + JSON.stringify(sv.pos));
    console.log('  pos#1 = ' + JSON.stringify(gated.s.pos));
    await sleep(700);
    const s2 = JSON.parse(await ev(SAMPLE));
    console.log('  pos#2 = ' + JSON.stringify(s2.pos) + '  (700ms 后)');
    const frozen = gated.s.pos && s2.pos && Math.abs(gated.s.pos.y - s2.pos.y) < 0.01 && Math.abs(gated.s.pos.x - s2.pos.x) < 0.01;
    console.log('  → 物理冻结: ' + (frozen ? 'YES ✓（位置完全不动）' : 'NO ✗（还在动）'));
    await shot('v40_wait.png');
    // 派发一次真实 Space keydown 到 iframe window（走 index.html 的 onKioskKeyDown）
    console.log('--- 派发 Space keydown ---');
    const pressRes = await ev(`(function(){
      var F=document.getElementById('d3Frame'), DD=F.contentWindow.document, G=DD.getElementById('gameFrame'), GW=G.contentWindow;
      var e=new KeyboardEvent('keydown',{code:'Space',key:' ',keyCode:32,which:32,bubbles:true,cancelable:true});
      GW.dispatchEvent(e);
      var rs=GW.__kioskRunState?GW.__kioskRunState():null;
      return JSON.stringify({waitStart: rs?!!rs.waitStart:'-', gateFn: (typeof GW.__kioskStartGate==='function')?(GW.__kioskStartGate()?'1':'0'):'none'});
    })()`);
    console.log('  按下后:', pressRes);
    await sleep(120);
    const s3 = JSON.parse(await ev(SAMPLE));
    console.log('  hintOn=' + s3.hintOn + '  waitStart=' + s3.waitStart + '  pos=' + JSON.stringify(s3.pos));
    await sleep(500);
    const s4 = JSON.parse(await ev(SAMPLE));
    console.log('  +500ms pos=' + JSON.stringify(s4.pos));
    const fell = s4.pos && s3.pos && (s4.pos.y - s3.pos.y > 5);
    console.log('  → 已下落: ' + (fell ? 'YES ✓ dy=' + (s4.pos.y - s3.pos.y).toFixed(1) : 'NO ✗ dy=' + (s4.pos && s3.pos ? (s4.pos.y - s3.pos.y).toFixed(1) : 'n/a')));
    console.log('  → 未误发舌头: ' + (s4.pos && s4.pos.attach === -1 ? 'YES ✓' : 'attach=' + (s4.pos ? s4.pos.attach : '?')));
    await shot('v40_after.png');
  }

  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

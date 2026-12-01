// v21 验收：左上角关卡名
//  ① 前三关：外壳 #gameLabel 显示「第一关 原版阿蜥」，并随 core round 1→2→3 切换
//  ② 九龙：外壳 #gameLabel 隐藏（display:none），#gameBar 带 .l4，不与「龍 + 九龙救白蛇」重叠
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9455, WEB = 8955;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL0 = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.JPG': 'image/jpeg', '.PNG': 'image/png' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = +rg[1], en = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 }); fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let PASS = 0, FAIL = 0;
function ok(cond, name, extra) { if (cond) { PASS++; console.log('  ✓ ' + name + (extra ? '  → ' + extra : '')); } else { FAIL++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); } }

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v21label'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL0], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + ((r.result.exceptionDetails.exception || {}).description || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break; } } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(9000);

  const openPick = async () => {
    await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v21label';try{window.__kioskAfterQrClosed(0);}catch(e){}return 1;})()`);
    await sleep(3200);
  };
  const pickCard = async side => {
    await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('card${side}').click();return 1;})()`);
    await sleep(2800);
  };
  const shell = '(function(){var F=document.getElementById("d3Frame").contentWindow,D=F.document;var gb=D.getElementById("gameBar"),gl=D.getElementById("gameLabel");return JSON.stringify({label:gl?gl.textContent:"",disp:gl?F.getComputedStyle(gl).display:"",barCls:gb?gb.className:"",barBg:gb?F.getComputedStyle(gb).backgroundImage.slice(0,30):""});})()';
  const readShell = async () => JSON.parse(await ev(shell));

  /* ========== 一、前三关 ========== */
  console.log('\n===== 一、前三关：左上角关卡名 =====');
  await openPick();
  await pickCard('L');
  await sleep(2500);
  let s = await readShell();
  ok(s.label === '第一关 原版阿蜥', '进场即显示「第一关 原版阿蜥」', JSON.stringify(s.label));
  ok(s.barCls.indexOf('l4') < 0, '前三关不加 .l4（bar 正常）', s.barCls || '(空)');
  ok(s.disp !== 'none', '前三关 label 可见', 'display=' + s.disp);

  // 真实 core 状态：round 应为 1
  const realRound = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;try{var rs=w.__kioskRunState&&w.__kioskRunState();return rs?JSON.stringify({round:rs.round,skin:rs.skinId,active:rs.active}):'NO __kioskRunState';}catch(e){return 'ERR:'+e.message;}})()`);
  ok(/round":1/.test(realRound || ''), 'core 真实 round=1', realRound);

  // 模拟打完第一关（round→2），验证外壳能跟上
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;w.__kioskRunState=function(){return {active:true,index:1,round:2,total:3};};return 1;})()`);
  await sleep(900);
  s = await readShell();
  ok(s.label === '第二关 白娘子阿蜥', 'round=2 → 「第二关 白娘子阿蜥」', s.label);
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;w.__kioskRunState=function(){return {active:true,index:2,round:3,total:3};};return 1;})()`);
  await sleep(900);
  s = await readShell();
  ok(s.label === '第三关 小青阿蜥', 'round=3 → 「第三关 小青阿蜥」', s.label);
  ok(s.label.indexOf('前三关') < 0, '不再出现「前三关」字样');

  /* ========== 二、九龙 ========== */
  console.log('\n===== 二、九龙救白蛇：左上角小字去除 =====');
  await send('Page.navigate', { url: URL0 });
  await sleep(11000);
  await openPick();
  await pickCard('R');
  await sleep(2000);
  s = await readShell();
  ok(s.barCls.indexOf('l4') >= 0, '九龙阶段 #gameBar 带 .l4', s.barCls || '(空)');
  ok(s.disp === 'none', '九龙阶段 #gameLabel 隐藏（小字已去除）', 'display=' + s.disp);
  ok(s.label === '', '九龙阶段 label 文案为空', JSON.stringify(s.label));
  ok(s.barBg === 'none', '#gameBar 渐变底已去掉（不压游戏品牌条）', s.barBg || '(空)');

  // 九龙 topbar 品牌条本体仍完整（龍 + 九龙救白蛇 + 英文小字）
  const brand = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=null;try{w=F.document.getElementById('preloadFrame').contentWindow;}catch(e){return 'ERR';}var b=w&&w.document.querySelector('.brand');if(!b)return 'NO BRAND';var t=b.getBoundingClientRect();return JSON.stringify({mark:b.querySelector('.brand-mark').textContent.trim(),strong:b.querySelector('strong').textContent.trim(),w:Math.round(t.width),h:Math.round(t.height)});})()`);
  ok(/龍/.test(brand || '') && /九龙救白蛇/.test(brand || ''), '九龙自带品牌条完好（龍 + 九龙救白蛇）', brand);

  // 再进一局左卡，确认 label 能恢复（l4 之后回前三关）
  await send('Page.navigate', { url: URL0 });
  await sleep(11000);
  await openPick();
  await pickCard('L');
  await sleep(2500);
  s = await readShell();
  ok(s.label === '第一关 原版阿蜥' && s.disp !== 'none', '重开一局仍回到「第一关 原版阿蜥」', s.label + ' / display=' + s.disp);

  console.log('\n=== ' + PASS + ' 通过 / ' + FAIL + ' 失败 ===');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(FAIL ? 1 : 0);
})();

// [_verify v71 LIVE] 线上版：开局待发「黄色单圈虚线」验收（直连 sharecode 链接）
//   ① waitStart 时圈出现且 .on，位置 = playerPos*fitScale+off （与 core setTransform 同源）
//   ② 圈直径 = 2 * 46 * fitScale，虚线 dasharray 两笔都设好
//   ③ 按一次 Space 放行后：waitStart=false、圈立刻收（.on 移除、opacity→0）
//   ④ 没有回归：放行后 attach 仍为 -1（第一下按键只开局、不误发舌头）
//   ⑤ 截图（等待态 / 放行后）供人眼复核
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const WebSocket = require('ws');
const PORT = 18716, WEB = 18717;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const OUT = path.join(os.tmpdir(), 'v71live');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR&dian3=1&nosw=1&kiosk=hz01&skipgate=1&sid=v71live&cb=' + Date.now();
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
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
// 线上版不起本地服务
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

(async () => {
  const prof = path.join(os.tmpdir(), 'cdp_v71live');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} SRV.close(); process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf('workbuddy.host') >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) { await sleep(300); }
  }
  if (!ws) { console.log('NO PAGE'); SRV.close(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable'); await send('Page.enable');
  const shot = async (n, clip) => { const p = { format: 'png' }; if (clip) p.clip = clip; const r = await send('Page.captureScreenshot', p); const fp = path.join(OUT, n); fs.writeFileSync(fp, Buffer.from(r.result.data, 'base64')); console.log('  [shot] ' + fp); };

  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await ev("String(window.__d3OpenPick('v71verify'))"); await sleep(1600);
  await ev("String((function(){var w=document.getElementById('d3Frame').contentWindow;return w.__dian3.choose('L');})())");

  // 探针（gameFrame = 前三关 index.html）
  const P = `(function(){
    var F=document.getElementById('d3Frame'), DD=F.contentWindow.document;
    var G=DD.getElementById('gameFrame'), GW=G.contentWindow, GD=GW.document;
    var rs=null; try{ rs=GW.__kioskRunState?GW.__kioskRunState():null; }catch(e){}
    var gs=null; try{ gs=GW.__kioskGameState?GW.__kioskGameState():null; }catch(e){}
    var LD=DD.getElementById('loading');
    var el=GD.getElementById('__d3GateRing'), box=el?el.querySelector('.box'):null;
    var cir=el?el.querySelectorAll('circle'):null;
    var cs=el?GW.getComputedStyle(el):null;
    var cv=GD.querySelector('canvas'), rc=cv?cv.getBoundingClientRect():null;
    function absRect(e){ try{
      var r=e.getBoundingClientRect(), w=e.ownerDocument.defaultView;
      while(w && w!==window){ var fe=null; try{fe=w.frameElement;}catch(x){break;} if(!fe)break;
        var fr=fe.getBoundingClientRect();
        r={x:r.x+fr.x,y:r.y+fr.y,width:r.width,height:r.height}; w=fe.ownerDocument.defaultView; }
      return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};
    }catch(x){ return null; } }
    return JSON.stringify({
      loadingOn: LD?LD.classList.contains('on'):'-',
      waitStart: rs?!!rs.waitStart:'-',
      pos: rs&&rs.playerPos?rs.playerPos:null,
      fit: gs?{s:gs.fitScale,ox:gs.offX,oy:gs.offY}:null,
      abs: box?absRect(box):null,
      ring: el?{
        on: el.classList.contains('on'),
        left: el.style.left, top: el.style.top,
        opacity: cs.opacity,
        w: box?Math.round(box.getBoundingClientRect().width):null,
        h: box?Math.round(box.getBoundingClientRect().height):null,
        dashes: cir?Array.prototype.map.call(cir,function(c){return c.getAttribute('stroke-dasharray');}):null,
        colors: cir?Array.prototype.map.call(cir,function(c){return GW.getComputedStyle(c).stroke;}):null,
        widths: cir?Array.prototype.map.call(cir,function(c){return GW.getComputedStyle(c).strokeWidth;}):null,
        circles: cir?cir.length:0,
        kf: (function(){ var out=''; try{ var ss=GD.styleSheets||[]; for(var i=0;i<ss.length;i++){ var rs=null; try{rs=ss[i].cssRules;}catch(e1){rs=null;} if(!rs) continue; for(var j=0;j<rs.length;j++){ var r=rs[j]; if(r && r.type===7 && /d3RingSpin/.test(String(r.name||''))) out=String(r.cssText||'').replace(/\s+/g,' '); } } }catch(e2){} return out; })(),
        pulse: el.querySelector('svg')?GW.getComputedStyle(el.querySelector('svg')).animationName:null,
        spin: el.querySelector('.spin')?GW.getComputedStyle(el.querySelector('.spin')).animationName:null
      }:'MISSING',
      canvas: rc?{w:Math.round(rc.width),h:Math.round(rc.height)}:null,
      win: {w:GW.innerWidth,h:GW.innerHeight}
    });})()`;

  let s = null;
  for (let i = 0; i < 160; i++) { await sleep(150); s = JSON.parse(await ev(P) || '{}'); if (s.waitStart === true) break; }
  // 等加载面板撤掉 + 圈上屏（这才是玩家真正看到画面的时刻）
  const tWait = Date.now();
  let shownAt = -1;
  for (let i = 0; i < 80; i++) {
    s = JSON.parse(await ev(P) || '{}');
    if (s.loadingOn === false && s.ring && s.ring.on === true) { shownAt = Date.now() - tWait; break; }
    await sleep(100);
  }
  await sleep(700);   // 等淡入结束
  s = JSON.parse(await ev(P) || '{}');
  console.log('\n--- 等待态（加载面板已撤） ---');
  console.log('loadingOn=' + s.loadingOn + '  圈上屏耗时=' + shownAt + 'ms');
  console.log(JSON.stringify(s.ring));
  console.log('abs=' + JSON.stringify(s.abs));
  ok(s.loadingOn === false, 'dian3 加载面板已撤');
  ok(shownAt >= 0, '圈在首帧出来后上屏（+' + shownAt + 'ms）');
  ok(s.waitStart === true, 'waitStart=true（门禁已 arm）');
  ok(s.ring !== 'MISSING' && s.ring.on === true, '提示圈存在且 .on');
  ok(Number(s.ring.opacity) > 0.9, '圈已淡入（opacity=' + s.ring.opacity + '）');
  const expX = Math.round(s.pos.x * s.fit.s + s.fit.ox);
  const expY = Math.round(s.pos.y * s.fit.s + s.fit.oy);
  ok(Math.abs(parseFloat(s.ring.left) - expX) <= 1 && Math.abs(parseFloat(s.ring.top) - expY) <= 1,
    '圈心 = playerPos 反解屏坐标 (' + expX + ',' + expY + ')，实际 (' + s.ring.left + ',' + s.ring.top + ')');
  const expD = Math.round(2 * 46 * s.fit.s);
  ok(Math.abs(s.ring.w - expD) <= 2, '圈直径 ' + s.ring.w + 'px = 2×46×fitScale（期望 ' + expD + '）');
  ok(s.ring.circles === 1, '只有一个圈（circle 数=' + s.ring.circles + '）');
  ok(s.ring.dashes && s.ring.dashes.length === 1 && /^\d+\.\d{2} \d+\.\d{2}$/.test(s.ring.dashes[0]), '虚线 dasharray=' + (s.ring.dashes && s.ring.dashes[0]));
  ok(parseFloat(s.ring.widths && s.ring.widths[0]) >= 5.5, '笔画已加粗（stroke-width=' + (s.ring.widths && s.ring.widths[0]) + '）');
  ok(/rotate\(360deg\)/.test(s.ring.kf || ''), '旋转方向为顺时针（keyframes: ' + String(s.ring.kf || 'none').slice(0, 90) + '）');
  ok(s.ring.pulse === 'd3RingPulse', '放大缩小动画在跑（' + s.ring.pulse + '）');
  ok(s.ring.spin === 'd3RingSpin', '虚线绕圈缓慢流动（' + s.ring.spin + '）');
  // 圈心落在角色身上 + 圈半径比角色大 → 圈在体外
  ok(s.ring.w / 2 > 29.9 * s.fit.s * 1.3, '半径 ' + (s.ring.w / 2) + 'px > 角色半径 ' + (29.9 * s.fit.s).toFixed(1) + 'px × 1.3（在体外）');
  await shot('v71_live_wait.png');
  await shot('v71_live_zoom.png', { x: Math.max(0, expX - 150), y: Math.max(0, expY - 150), width: 300, height: 300, scale: 2.4 });

  console.log('\n--- 按一下 Space 放行 ---');
  await ev(`(function(){
    var F=document.getElementById('d3Frame'), DD=F.contentWindow.document, G=DD.getElementById('gameFrame'), GW=G.contentWindow;
    GW.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',keyCode:32,which:32,bubbles:true,cancelable:true}));
    return 'sent';
  })()`);
  await sleep(450);
  let s2 = JSON.parse(await ev(P) || '{}');
  ok(s2.waitStart === false, 'waitStart=false（已放行）');
  ok(s2.ring.on === false, '圈已收（.on 移除）');
  ok(Number(s2.ring.opacity) < 0.06, '圈已淡出（opacity=' + s2.ring.opacity + '）');
  await sleep(600);
  let s3 = JSON.parse(await ev(P) || '{}');
  ok(s3.pos && s3.pos.y - s2.pos.y > 5, '角色已下落 dy=' + (s3.pos && s2.pos ? (s3.pos.y - s2.pos.y).toFixed(1) : 'n/a'));
  ok(s3.pos && s3.pos.attach === -1, '未误发舌头（attach=' + (s3.pos ? s3.pos.attach : '?') + '）');
  await shot('v71_live_started.png');

  console.log('\n=== ' + pass + '/' + (pass + fail) + ' ===');
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

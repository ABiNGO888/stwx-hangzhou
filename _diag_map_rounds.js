// 诊断：前三关三轮实际套用的地图（签名 + 变体），并检查跨局是否重复。
// 用法：node _diag_map_rounds.js
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9471, WEB = 8971;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&sid=diagmaprounds';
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
const STATE = `JSON.stringify((function(){try{
  var s=window.__kioskRunState?window.__kioskRunState():null;
  var g=window.__kioskGameState?window.__kioskGameState():null;
  var m=window.__kioskMapsGet?window.__kioskMapsGet():null;
  return {run:s?{active:s.active,round:s.round,variant:s.mapVariant,sig:s.mapSig,mapOrder:s.mapOrder}:null,
    scene:g?g.scene:'',
    maps:m?m.maps.map(function(x,i){return {i:i,sig:[x.width,x.anchors.length,Math.round(x.anchors[0]?x.anchors[0].x:0),x.foods.length,(x.walls||[]).length,(x.bumpers||[]).length].join('|')};}):null};
}catch(e){return {err:String(e&&e.message||e)}}})())`;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_maprounds'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {} await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); clearTimeout(timer); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  console.log('engine ready:', await ev('typeof window.__kioskRunStart'));
  // 诊断用：屏蔽变身引导/视频，过场只靠 __kioskVideoFinished 手动推进，避免 10s 动画拖住轮次
  await ev("window.__showKioskGuide=null;window.__kioskOnTransformVideo=function(){};1");
  console.log('MAP POOL:', await ev(STATE));

  const sigOf = o => {
    if (!o || !o.run || !o.run.sig) return '-';
    const s = o.run.sig;
    return [s.anchors, (s.a0 || []).join(':'), s.foods, s.walls, s.bumpers].join('|');
  };

  for (let roundSet = 1; roundSet <= 3; roundSet++) {
    console.log('\n===== 第 ' + roundSet + ' 局 =====');
    const st0 = await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
    console.log('  start:', st0);
    await sleep(900);
    for (let r = 1; r <= 3; r++) {
      const raw = await ev(STATE);
      let o = null; try { o = JSON.parse(raw); } catch (e) {}
      console.log('  轮' + r + '  variant=' + (o && o.run ? o.run.variant : '?') +
        '  sig=' + sigOf(o) + '  order=' + (o && o.run ? JSON.stringify(o.run.mapOrder) : '?') +
        '  scene=' + (o ? o.scene : '?'));
      if (r === 3) break;
      // 先真实地进记分板，再两下推进：第一下出结果，第二下换人
      const enter = await ev("JSON.stringify(window.__kioskDebugEnterTally?window.__kioskDebugEnterTally(1000):'no_hook')");
      await sleep(200);
      const t1 = await ev("JSON.stringify(window.__kioskTallyAdvance?window.__kioskTallyAdvance():'no_hook')");
      await sleep(150);
      const t2 = await ev("JSON.stringify(window.__kioskTallyAdvance?window.__kioskTallyAdvance():'no_hook')");
      if (r === 1) console.log('    tally:', enter, t1, t2, 'after:', await ev("JSON.stringify(window.__kioskRunState?window.__kioskRunState():null)"));
      // 过场视频已在本诊断里被屏蔽 → 手动回调让 core 开下一轮（换地图就在这里发生）
      const vf = await ev("JSON.stringify(window.__kioskVideoFinished?window.__kioskVideoFinished():'no_hook')");
      if (r === 1) console.log('    videoFinished:', vf);
      // 等下一轮真正 loadStage 完成（scene 回 playing 且轮次匹配）
      for (let k = 0; k < 60; k++) {
        await sleep(250);
        const s = await ev(`JSON.stringify({r:(window.__kioskRunState?window.__kioskRunState():{}).round,scene:(window.__kioskGameState?window.__kioskGameState():{}).scene,v:(window.__kioskRunState?window.__kioskRunState():{}).mapVariant})`);
        let x = null; try { x = JSON.parse(s); } catch (e) {}
        if (x && x.r === r + 1 && x.scene === 'playing') break;
      }
      await sleep(400);
    }
    await ev("window.__kioskRunStop&&window.__kioskRunStop()");
    await sleep(800);
  }

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { ch && ch.kill(); } catch (x) {} try { SRV.close(); } catch (x) {} process.exit(1); });

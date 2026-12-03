// 诊断 [v46b]：前三关「三关地图是否真的三张不重复」
//   直接打开前三关引擎页（kiosk=dian3 + kioskdebug=1），不经过 dian3 外壳：
//     ① 取开局前 __kioskMapsGet() 三张图签名 + source；
//     ② __kioskRunStart() → 读第1关 mapVariant/mapSig；
//     ③ __kioskDebugClear() 推进两轮 → 读第2/3关；
//     ④ 停一轮再来一遍（同一页面连续 3 局），看是否出现「甲槽被上一局顶掉」的漂移。
//   再额外造一个「存储里三张图全是丙」的场景，复现用户看到的「三次都是地图丙」。
// 用法：node _diag_v46b.js
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9457, WEB = 8957;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=dian3&nosw=1&dian3=1&kioskdebug=1';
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

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v46bdiag'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(2); }, 300000);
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
    } catch (e) { } await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');

  for (let i = 0; i < 90; i++) { await sleep(400); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  console.log('runStart hook:', await ev('typeof window.__kioskRunStart'), ' debugClear:', await ev('typeof window.__kioskDebugClear'));
  await sleep(1200);

  const sigOf = `JSON.stringify((function(){
    var r=(window.__kioskMapsGet?window.__kioskMapsGet():null);
    if(!r) return {err:'no hook'};
    return {source:r.source, sig:r.maps.map(function(m){
      return [m.anchors.length, m.anchors[0]&&Math.round(m.anchors[0].x), m.foods.length,
              (m.walls||[]).length, (m.bumpers||[]).length, (m.windZones||[]).length].join('/');})};
  })())`;
  const stOf = `JSON.stringify((function(){var s=window.__kioskRunState?window.__kioskRunState():null;
    return s?{active:s.active,round:s.round,variant:s.mapVariant,order:s.mapOrder,sig:s.mapSig,videoPending:s.videoPending}:null;})())`;

  async function runOnce(tag) {
    const before = JSON.parse(await ev(sigOf));
    console.log('\n[' + tag + '] 存储三张图: source=' + before.source + '  ' + JSON.stringify(before.sig));
    const st = await ev("(function(){try{window.__kioskSessionAuthorized=true;}catch(e){}return JSON.stringify(window.__kioskRunStart());})()");
    console.log('   RunStart: ' + st);
    const rounds = [];
    for (let r = 1; r <= 3; r++) {
      // 等这一关「真的装载完」：round 对齐 + 不在变身视频里
      let s = null;
      for (let i = 0; i < 80; i++) {
        await sleep(250);
        const raw = await ev(stOf); try { s = JSON.parse(raw); } catch (e) { }
        if (s && s.round === r && !s.videoPending && s.active) break;
      }
      await sleep(600);
      rounds.push(s ? { round: s.round, variant: s.variant, order: s.order, a0: s.sig && s.sig.a0, anim: s.sig && s.sig.anchors } : null);
      console.log('   第' + r + '关: ' + JSON.stringify(rounds[r - 1]));
      if (r < 3) {
        await ev("String(window.__kioskDebugClear(1200))");
        const prevA0 = s && s.sig && s.sig.a0 ? s.sig.a0.join(',') : '';
        for (let i = 0; i < 90; i++) {
          await sleep(300);
          const raw = await ev(stOf); let s2 = null; try { s2 = JSON.parse(raw); } catch (e) { }
          if (s2 && s2.round === r + 1 && !s2.videoPending && s2.active) {
            const a0 = s2.sig && s2.sig.a0 ? s2.sig.a0.join(',') : '';
            if (a0 && a0 !== prevA0) break;      // 地图确实换了才继续
          }
        }
      }
    }
    const after = JSON.parse(await ev(sigOf));
    console.log('   三关后存储: ' + JSON.stringify(after.sig));
    return rounds;
  }

  const seed = JSON.parse(fs.readFileSync(path.join(DIR, 'kiosk_maps_override.json'), 'utf8'));
  await ev('JSON.stringify(window.__kioskMapsSet(' + JSON.stringify(seed.maps) + '))');
  await sleep(400);

  const A = await runOnce('第1局');
  await ev("String(window.__kioskRunStop())"); await sleep(1200);
  const B = await runOnce('第2局');
  await ev("String(window.__kioskRunStop())"); await sleep(1200);
  const C = await runOnce('第3局');
  await ev("String(window.__kioskRunStop())"); await sleep(800);

  const vs = x => x.filter(Boolean).map(r => r.variant);
  console.log('\n=== 三局九关地图序列 ===');
  console.log('  1: ' + vs(A).join(' '));
  console.log('  2: ' + vs(B).join(' '));
  console.log('  3: ' + vs(C).join(' '));
  ok('每一局三关互不重复', [A, B, C].every(x => { const v = vs(x); return v.length === 3 && new Set(v).size === 3; }), [vs(A), vs(B), vs(C)]);
  const all = [...vs(A), ...vs(B), ...vs(C)];
  ok('九关里 甲乙丙 都出现过', ['甲', '乙', '丙'].every(k => all.indexOf(k) >= 0), all);

  // —— 病灶复现：把存储改成三张全同（用户现场可能是这样）——
  console.log('\n=== 病灶复现：存储里三张图全设成丙 ===');
  const setDup = await ev(`JSON.stringify((function(){
    var r=window.__kioskMapsGet(); if(!r) return 'no hook';
    var c=r.maps[2];
    return window.__kioskMapsSet([c,c,c]);
  })())`);
  console.log('  set dup: ' + setDup);
  await sleep(600);
  const D = await runOnce('重复局');
  console.log('  重复局序列: ' + vs(D).join(' '));
  ok('（复现用）三关全是同一张图时确实是「全是丙」', vs(D).every(v => v === vs(D)[0]), vs(D));

  console.log('\n=== DIAG DONE (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(0);
})();

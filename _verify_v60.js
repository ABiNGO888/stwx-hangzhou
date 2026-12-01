// v60 验收：现场机器存在编辑器覆盖层时，前三关必须真的三张不同（并逐位置错位）。
// 同时做静态断言，防止以后把 loadLevel 的强制关卡分支改掉。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9488, WEB = 8988;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
let pass = 0, fail = 0;
const ok = (m) => { console.log('  PASS  ' + m); pass++; };
const no = (m, extra) => { console.log('  FAIL  ' + m + (extra ? '  ' + extra : '')); fail++; };

// ---------- 静态 ----------
console.log('[静态]');
const core = fs.readFileSync(path.join(DIR, 'runtime', 'core_runtime.js'), 'utf8');
ok(core.indexOf('kioskForcedLevel') > 0 ? '存在 kioskForcedLevel' : (no('缺少 kioskForcedLevel'), 'x'));
core.indexOf("kioskRun.active === true && kioskForcedLevel") > 0 ? ok('loadLevel 有强制关卡分支') : no('loadLevel 缺强制关卡分支');
core.indexOf('kioskForcedLevel = { idx: idx, level: clone(copy) }') > 0 ? ok('kioskApplyMap 登记强制关卡') : no('kioskApplyMap 未登记强制关卡');
const idxHtml = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const rv = (idxHtml.match(/runtime-sources\.js\?v=([a-f0-9]+)/) || [])[1] || '';
rv.length === 10 ? ok('运行时版本号 ' + rv) : no('运行时版本号异常');
const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8').split('\n')[0];
/D3-V\d+-/.test(sw) ? ok('SW 有版本标记') : no('SW 标记缺失');

// ---------- 浏览器 ----------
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

const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1&kioskdebug=1&sid=v60';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SNAP = `(function(){var s=window.__kioskRunState?window.__kioskRunState():{};return JSON.stringify({round:s.round,variant:s.mapVariant,sig:s.mapSig,order:s.mapOrder});})()`;

(async () => {
  const prof = path.join(DIR, 'cdp_v60');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1707,960',
    '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 420000);
  let ws, send, ev;
  for (let i = 0; i < 150; i++) {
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
  for (let i = 0; i < 120; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  await ev("window.__showKioskGuide=null;window.__kioskOnTransformVideo=function(){};1");

  console.log('\n[现场：编辑器覆盖层=全丙]');
  const inj = await ev(`(function(){
    var g=window.__kioskMapsGet?window.__kioskMapsGet():null; if(!g||!g.maps)return 'no-pool';
    var c=JSON.parse(JSON.stringify(g.maps[2]));
    var ov={}; for(var i=0;i<14;i++)ov[String(i)]=JSON.parse(JSON.stringify(c));
    wx.setStorageSync('super_tongue_axi_v68_level_overrides', ov);
    return 'ok';
  })()`);
  inj === 'ok' ? ok('覆盖层注入成功（14 关全部=丙）') : no('覆盖层注入失败', inj);

  const runs = [];
  for (let run = 1; run <= 2; run++) {
    const st = await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
    await sleep(1200);
    const seq = [];
    for (let r = 1; r <= 3; r++) {
      let o = null; try { o = JSON.parse(await ev(SNAP)); } catch (e) {}
      const sg = o && o.sig;
      seq.push({ a: sg && sg.a0 ? sg.a0.join(',') : '-', f: sg ? sg.foods : 0, w: sg ? sg.walls : 0, v: o && o.variant });
      if (r === 3) break;
      await ev("window.__kioskDebugEnterTally&&window.__kioskDebugEnterTally(1000)");
      await sleep(200);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await sleep(150);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await ev("window.__kioskVideoFinished&&window.__kioskVideoFinished()");
      for (let k = 0; k < 80; k++) { await sleep(250); if ((await ev("(window.__kioskRunState?window.__kioskRunState().round:0)")) === r + 1) break; }
      await sleep(500);
    }
    console.log('  局' + run + ': ' + seq.map(x => x.a + '(' + x.v + ')').join(' → '));
    const uniq = new Set(seq.map(x => x.a + '|' + x.w)).size;
    uniq === 3 ? ok('局' + run + ' 三关三张不同') : no('局' + run + ' 出现同图', 'uniq=' + uniq);
    runs.push(seq);
    if (run === 1) { await ev("window.__kioskRunStop&&window.__kioskRunStop()"); await sleep(900); }
  }
  let diff = 0;
  for (let i = 0; i < 3; i++) if (runs[0][i].a !== runs[1][i].a) diff++;
  diff === 3 ? ok('连续两局逐位置完全错位 3/3') : no('连续两局逐位置错位', diff + '/3');

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  console.log('\n========== ' + pass + ' PASS / ' + fail + ' FAIL ==========');
  process.exit(fail ? 3 : 0);
})().catch(e => { console.error('FATAL', e); try { ch && ch.kill(); } catch (x) {} try { SRV.close(); } catch (x) {} process.exit(1); });

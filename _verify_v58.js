// v58 验收：
//  A. 三张地图种子「确实不一样」（首锚点/食物/墙布局）
//  B. 同一局三关：甲乙丙各一次（实际渲染的 runtimeLevel 指纹）
//  C. 连续 N 局：同一个位置（第1/2/3关）绝不重复同一张地图 —— v58 错位核心
//  D. 顾客只玩第一关就离开：下一局首图仍不重复
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9475, WEB = 8975;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1&kioskdebug=1&sid=verifyv58';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✅ ' + name + (extra ? '  ' + extra : '')); } else { fail++; console.log('  ❌ ' + name + (extra ? '  ' + extra : '')); } };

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
const SNAP = `(function(){
  var s=window.__kioskRunState?window.__kioskRunState():{};
  var g=window.__kioskGameState?window.__kioskGameState():{};
  return JSON.stringify({round:s.round,active:s.active,variant:s.mapVariant,sig:s.mapSig,order:s.mapOrder,used:s.mapUsed,scene:g.scene});
})()`;

// 静态断言（不依赖浏览器）
(function staticChecks() {
  console.log('\n[A] 三张地图种子是否真不一样');
  const seed = JSON.parse(fs.readFileSync(path.join(DIR, 'kiosk_maps_override.json'), 'utf8'));
  const sigs = seed.maps.map(m => [m.width, m.anchors.length, Math.round(m.anchors[0].x), Math.round(m.anchors[0].y), m.foods.length, (m.walls || []).length].join('|'));
  ok('种子三张布局签名互不相同', new Set(sigs).size === 3, sigs.join(' / '));
  const src = fs.readFileSync(path.join(DIR, 'runtime', 'core_runtime.js'), 'utf8');
  ok('v58 错位约束已写入', /c\[0\] === last\[0\] \|\| c\[1\] === last\[1\] \|\| c\[2\] === last\[2\]/.test(src));
  ok('首图避开实际玩过那张', /lastUsed >= 0 && c\[0\] === lastUsed/.test(src));
  ok('SW 版本标记 v58', /D3-V58-MAP-DERANGE/.test(fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8')));
  ok('运行时版本已更新', /runtime-sources\.js\?v=82d4039586/.test(fs.readFileSync(path.join(DIR, 'index.html'), 'utf8')));
})();

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v58'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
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
  // 清掉历史存储，从干净状态开始
  await ev("wx.removeStorageSync('super_tongue_axi_hz_kiosk_map_last_order_v1');1");
  await ev("window.__kioskRunStop&&window.__kioskRunStop()");
  await sleep(700);

  console.log('\n[B/C] 连续 5 局、每局三关的实际地图指纹');
  const runs = [];
  for (let set = 1; set <= 5; set++) {
    await ev("window.__kioskRunStop&&window.__kioskRunStop()");
    await sleep(400);
    await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
    await sleep(900);
    const seq = [];
    for (let r = 1; r <= 3; r++) {
      const raw = await ev(SNAP); let o = null; try { o = JSON.parse(raw); } catch (e) {}
      const sg = o && o.sig;
      const a0 = sg && sg.a0 ? sg.a0.join(',') : '-';
      seq.push(a0);
      if (r === 3) break;
      await ev("window.__kioskDebugEnterTally&&window.__kioskDebugEnterTally(1000)");
      await sleep(200);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await sleep(150);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await ev("window.__kioskVideoFinished&&window.__kioskVideoFinished()");
      for (let k = 0; k < 80; k++) {
        await sleep(250);
        const s = await ev("JSON.stringify({r:(window.__kioskRunState?window.__kioskRunState():{}).round,scene:(window.__kioskGameState?window.__kioskGameState():{}).scene})");
        let x = null; try { x = JSON.parse(s); } catch (e) {}
        if (x && x.r === r + 1 && x.scene === 'playing') break;
      }
      await sleep(400);
    }
    runs.push(seq);
    console.log('  第' + set + '局: ' + seq.join(' → '));
  }
  ok('每局三关三张不同', runs.every(r => new Set(r).size === 3));
  let pos = 0;
  for (let i = 1; i < runs.length; i++) for (let j = 0; j < 3; j++) if (runs[i][j] !== runs[i - 1][j]) pos++;
  ok('相邻局同位置不重复（错位）', pos === (runs.length - 1) * 3, pos + '/' + ((runs.length - 1) * 3));
  let first = 0;
  for (let i = 1; i < runs.length; i++) if (runs[i][0] !== runs[i - 1][0]) first++;
  ok('相邻局首图不同', first === runs.length - 1, first + '/' + (runs.length - 1));

  console.log('\n[D] 只玩第一关就离开，下一局首图仍不重复');
  await ev("window.__kioskRunStop&&window.__kioskRunStop()");
  await sleep(500);
  const short = [];
  for (let set = 1; set <= 4; set++) {
    await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
    await sleep(800);
    const raw = await ev(SNAP); let o = null; try { o = JSON.parse(raw); } catch (e) {}
    short.push(o && o.sig && o.sig.a0 ? o.sig.a0.join(',') : '-');
    await ev("window.__kioskRunStop&&window.__kioskRunStop()");   // 只玩第一关就走
    await sleep(500);
  }
  console.log('  连续四次首关: ' + short.join(' → '));
  let sf = 0; for (let i = 1; i < short.length; i++) if (short[i] !== short[i - 1]) sf++;
  ok('首关离开也不连着同图', sf === short.length - 1, sf + '/' + (short.length - 1));

  console.log('\n========== ' + pass + ' PASS / ' + fail + ' FAIL ==========');
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); try { ch && ch.kill(); } catch (x) {} try { SRV.close(); } catch (x) {} process.exit(1); });

// v59 验收：在最坏现场数据下，三关必须三张不同。
//  A. 静态：内置甲乙丙三张签名互异；强校验已写入
//  B. 三张全丙 → 三关仍三张不同
//  C. localStorage 写入失败（禁写）→ 连续多局仍逐位置错位
//  D. 正常池子 → 每局三张不同 + 错位
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9483, WEB = 8983;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1&kioskdebug=1&sid=verifyv59';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = MIME[path.extname(f)] || 'application/octet-stream';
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x ? '  ' + x : '')); } };
const SNAP = `(function(){var s=window.__kioskRunState?window.__kioskRunState():{};var g=window.__kioskGameState?window.__kioskGameState():{};return JSON.stringify({round:s.round,variant:s.mapVariant,sig:s.mapSig,order:s.mapOrder,used:s.mapUsed,scene:g.scene});})()`;
const a0 = x => (x && x.sig && x.sig.a0) ? x.sig.a0.join(',') : '-';

// A. 静态
(function () {
  console.log('\n[A] 内置三张签名互异 + 强校验');
  const src = fs.readFileSync(path.join(DIR, 'runtime', 'core_runtime.js'), 'utf8');
  ok('内置甲已硬编码', /KIOSK_MAP_VARIANT_A = \{"version"/.test(src));
  ok('甲槽防污染（撞车换内置甲）', /sA === kioskMapSig\(KIOSK_MAP_VARIANT_B\) \|\| sA === kioskMapSig\(KIOSK_MAP_VARIANT_C\)/.test(src));
  ok('去重最终强校验（仍重复→整盘内置）', /if \(dup\) out = kioskMapDefaults\(\)/.test(src));
  ok('跨局记忆内存优先', /kioskMapMem\.order/.test(src));
})();

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v59'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} process.exit(2); }, 420000);
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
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
  await send('Runtime.enable');
  for (let i = 0; i < 140; i++) { await sleep(400); if ((await ev('typeof window.__kioskMapsGet')) === 'function') break; }
  await ev("window.__showKioskGuide=null;window.__kioskOnTransformVideo=function(){};1");

  const reload = async () => { await send('Page.reload', { ignoreCache: true }); await sleep(4200); for (let i = 0; i < 140; i++) { await sleep(400); if ((await ev('typeof window.__kioskMapsGet')) === 'function') break; } await ev("window.__showKioskGuide=null;window.__kioskOnTransformVideo=function(){};1"); };
  const poolSigs = async () => { const r = await ev("JSON.stringify((window.__kioskMapsGet?window.__kioskMapsGet():{maps:[]}).maps||[])"); try { return JSON.parse(r).map(m => [m.width, m.anchors.length, Math.round(m.anchors[0].x), Math.round(m.anchors[0].y), m.foods.length, (m.walls || []).length].join('|')); } catch (e) { return []; } };
  const play = async () => {
    await ev("window.__kioskRunStop&&window.__kioskRunStop()"); await sleep(400);
    await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})"); await sleep(900);
    const seq = [];
    for (let r = 1; r <= 3; r++) {
      let o = null; try { o = JSON.parse(await ev(SNAP)); } catch (e) {}
      seq.push(a0(o));
      if (r === 3) break;
      await ev("window.__kioskDebugEnterTally&&window.__kioskDebugEnterTally(1000)"); await sleep(180);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()"); await sleep(150);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await ev("window.__kioskVideoFinished&&window.__kioskVideoFinished()");
      for (let k = 0; k < 70; k++) { await sleep(220); const y = JSON.parse(await ev(SNAP)); if (y.round === r + 1 && y.scene === 'playing') break; }
      await sleep(350);
    }
    await ev("window.__kioskRunStop&&window.__kioskRunStop()"); await sleep(400);
    return seq;
  };

  // B. 三张全丙
  console.log('\n[B] 现场最坏：三张地图全存成「丙」');
  const maps = JSON.parse(await ev("JSON.stringify((window.__kioskMapsGet?window.__kioskMapsGet():{maps:[]}).maps||[])"));
  if (maps.length === 3) {
    const c3 = JSON.stringify(maps[2]);
    await ev("(function(){var m=" + c3 + ";wx.setStorageSync('super_tongue_axi_hz_kiosk_maps_v1',JSON.stringify({maps:[JSON.parse(JSON.stringify(m)),JSON.parse(JSON.stringify(m)),JSON.parse(JSON.stringify(m))],savedAt:9999999999999}));return 1})()");
    await reload();
    const ps = await poolSigs();
    ok('池子被强校验成三张不同', new Set(ps).size === 3, ps.join(' / '));
    const seq = await play();
    console.log('  三关: ' + seq.join(' → '));
    ok('三张全丙时三关仍三张不同', new Set(seq).size === 3, '不同数=' + new Set(seq).size);
  } else { ok('取到地图池', false); }

  // C. 禁写 localStorage
  console.log('\n[C] 现场最坏：localStorage 写入失败');
  await ev("(function(){try{var o=wx.setStorageSync;wx.setStorageSync=function(){throw new Error('quota')};window.__restoreSet=o;return 'blocked'}catch(e){return String(e)}})()");
  const runs = [];
  for (let i = 0; i < 4; i++) { runs.push(await play()); console.log('  局' + (i + 1) + ': ' + runs[i].join(' → ')); }
  ok('禁写 storage 时每局三张不同', runs.every(r => new Set(r).size === 3));
  let pos = 0; for (let i = 1; i < runs.length; i++) for (let j = 0; j < 3; j++) if (runs[i][j] !== runs[i - 1][j]) pos++;
  ok('禁写 storage 时仍逐位置错位', pos === (runs.length - 1) * 3, pos + '/' + ((runs.length - 1) * 3));
  await ev("(function(){try{if(window.__restoreSet)wx.setStorageSync=window.__restoreSet;return 1}catch(e){return 0}})()");

  // D. 恢复三张不同
  console.log('\n[D] 正常池子');
  await ev("wx.removeStorageSync('super_tongue_axi_hz_kiosk_maps_v1');wx.removeStorageSync('super_tongue_axi_hz_kiosk_map_last_order_v1');1");
  await reload();
  const ps2 = await poolSigs();
  ok('默认池子三张不同', new Set(ps2).size === 3, ps2.join(' / '));
  const runs2 = [];
  for (let i = 0; i < 3; i++) { runs2.push(await play()); console.log('  局' + (i + 1) + ': ' + runs2[i].join(' → ')); }
  ok('正常池子每局三张不同', runs2.every(r => new Set(r).size === 3));
  let pos2 = 0; for (let i = 1; i < runs2.length; i++) for (let j = 0; j < 3; j++) if (runs2[i][j] !== runs2[i - 1][j]) pos2++;
  ok('正常池子逐位置错位', pos2 === (runs2.length - 1) * 3, pos2 + '/' + ((runs2.length - 1) * 3));

  console.log('\n========== ' + pass + ' PASS / ' + fail + ' FAIL ==========');
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

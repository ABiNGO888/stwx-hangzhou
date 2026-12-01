// 复现「现场三关都是地图丙」：模拟本机已存在编辑器覆盖层（super_tongue_axi_v68_level_overrides）
// 然后走真实 dian3 路径跑三关，逐关读 runtimeLevel 实际指纹。
// 用法：node _diag_override.js [nooverride]
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const NO_OVR = process.argv[2] === 'nooverride';
const PORT = 9487, WEB = 8987;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1&kioskdebug=1&sid=diagovr';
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
const SNAP = `(function(){
  var s=window.__kioskRunState?window.__kioskRunState():{};
  return JSON.stringify({round:s.round,active:s.active,variant:s.mapVariant,sig:s.mapSig,order:s.mapOrder,used:s.mapUsed});
})()`;

(async () => {
  const prof = path.join(DIR, 'cdp_ovr');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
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

  console.log('模式:', NO_OVR ? '不注入覆盖层（干净机器）' : '注入编辑器覆盖层=全丙（模拟现场）');
  if (!NO_OVR) {
    const inj = await ev(`(function(){
      var g=window.__kioskMapsGet?window.__kioskMapsGet():null; if(!g||!g.maps)return 'no-pool';
      var c=JSON.parse(JSON.stringify(g.maps[2]));
      var ov={}; for(var i=0;i<14;i++)ov[String(i)]=JSON.parse(JSON.stringify(c));
      wx.setStorageSync('super_tongue_axi_v68_level_overrides', ov);
      return 'seeded ' + Object.keys(ov).length;
    })()`);
    console.log('  覆盖层注入:', inj);
    console.log('  覆盖层校验:', await ev("JSON.stringify(Object.keys(wx.getStorageSync('super_tongue_axi_v68_level_overrides')||{}))"));
  }

  const st0 = await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
  console.log('  开局:', st0);
  await sleep(1200);
  const sigs = [];
  for (let r = 1; r <= 3; r++) {
    let raw = await ev(SNAP); let o = null; try { o = JSON.parse(raw); } catch (e) {}
    const sg = o && o.sig;
    console.log('  轮' + r + '  round=' + (o && o.round) + '  变体=' + (o && o.variant) +
      '  首锚点=' + (sg && sg.a0 ? sg.a0.join(',') : '-') +
      '  食物=' + (sg && sg.foods) + ' 墙=' + (sg && sg.walls) +
      '  order=' + (o && o.order ? JSON.stringify(o.order) : '-'));
    if (sg && sg.a0) sigs.push(sg.a0.join(',') + '|' + sg.foods + '|' + sg.walls);
    if (r === 3) break;
    await ev("window.__kioskDebugEnterTally&&window.__kioskDebugEnterTally(1000)");
    await sleep(200);
    await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
    await sleep(150);
    await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
    await ev("window.__kioskVideoFinished&&window.__kioskVideoFinished()");
    for (let k = 0; k < 80; k++) {
      await sleep(250);
      const s = await ev("JSON.stringify({r:(window.__kioskRunState?window.__kioskRunState():{}).round})");
      let x = null; try { x = JSON.parse(s); } catch (e) {}
      if (x && x.r === r + 1) break;
    }
    await sleep(500);
  }
  const uniq = new Set(sigs).size;
  console.log('\n结论: 三关指纹=' + JSON.stringify(sigs) + '  不同张数=' + uniq + '/3  → ' + (uniq === 3 ? 'PASS 三张不同' : 'FAIL 出现同图'));

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(uniq === 3 ? 0 : 3);
})().catch(e => { console.error('FATAL', e); try { ch && ch.kill(); } catch (x) {} try { SRV.close(); } catch (x) {} process.exit(1); });

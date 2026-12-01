// [v56] 前三关地图验收：局内三张不重复 + 跨局不重演/不以刚玩过的图开场 + 地图池被写坏时的硬兜底。
// 用法：node _verify_v56_maps.js
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = 9472, WEB = 8972;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&sid=verifymapv56';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); } else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); } };

// ————— 静态：源码 / 打包 / 版本标记 —————
console.log('\n[静态]');
const diskCore = fs.readFileSync(path.join(DIR, 'runtime/core_runtime.js'), 'utf8');
ok('core_runtime 跨局记忆键', /KIOSK_MAP_LAST_ORDER_KEY\s*=/.test(diskCore));
ok('core_runtime kioskRunMapOrder', /function kioskRunMapOrder\(\)/.test(diskCore));
ok('core_runtime 开局用 kioskRunMapOrder', /kioskRun\.mapOrder\s*=\s*kioskRunMapOrder\(\)/.test(diskCore));
ok('core_runtime 本局 mapUsed 记账', /kioskRun\.mapUsed\.indexOf\(sigWant\)/.test(diskCore));
ok('core_runtime 暴露 mapUsed', /mapUsed:\s*\(kioskRun\.mapUsed \|\| \[\]\)\.slice\(\)/.test(diskCore));
ok('core_runtime 语法', (() => { try { new vm.Script(diskCore); return true; } catch (e) { return false; } })());
const wrapSrc = fs.readFileSync(path.join(DIR, 'runtime-sources.js'), 'utf8');
const sb = { window: {} }; vm.createContext(sb);
vm.runInContext(wrapSrc.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, ''), sb);
ok('打包内 core_runtime 与磁盘一致', sb.window.__SX_SRC['runtime/core_runtime.js'] === diskCore);
const bundleMd5 = crypto.createHash('md5').update(fs.readFileSync(path.join(DIR, 'runtime-sources.js'))).digest('hex');
const idxHtml = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
ok('index.html 引用新 runtime 版本', idxHtml.includes('runtime-sources.js?v=' + bundleMd5.slice(0, 10)), bundleMd5.slice(0, 10));
ok('sw.js V56 标记', fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8').includes('[D3-V56-MAP-NO-REPEAT]'));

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
  console.log('\n[浏览器]');
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v56maps'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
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
  await send('Log.enable');
  const errs = [];
  ws.on('message', m => {
    const o = JSON.parse(m);
    if (o.method === 'Runtime.exceptionThrown') errs.push(String(((o.params || {}).exceptionDetails || {}).text || 'exception'));
  });
  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  await ev("window.__showKioskGuide=null;window.__kioskOnTransformVideo=function(){};1");
  await sleep(300);

  const readState = async () => {
    const raw = await ev("JSON.stringify((function(){var s=window.__kioskRunState?window.__kioskRunState():{};var g=window.__kioskGameState?window.__kioskGameState():{};return {v:s.mapVariant,order:s.mapOrder,used:s.mapUsed,sig:s.mapSig,scene:g.scene,round:s.round,active:s.active};})())");
    try { return JSON.parse(raw); } catch (e) { return {}; }
  };
  const playRun = async () => {
    const seq = [];
    for (let r = 1; r <= 3; r++) {
      const s = await readState(); seq.push(s.v);
      if (r === 3) break;
      await ev("window.__kioskDebugEnterTally&&window.__kioskDebugEnterTally(1000)");
      await sleep(120);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await sleep(120);
      await ev("window.__kioskTallyAdvance&&window.__kioskTallyAdvance()");
      await ev("window.__kioskVideoFinished&&window.__kioskVideoFinished()");
      for (let k = 0; k < 60; k++) {
        await sleep(220);
        const x = await readState();
        if (x.round === r + 1 && x.scene === 'playing') break;
      }
      await sleep(300);
    }
    return seq;
  };
  const stop = async () => { await ev("window.__kioskRunStop&&window.__kioskRunStop()"); await sleep(700); };
  await stop();   // 停掉 skipgate 自动开的第一局，下面全部手动开局

  const runs = [];
  for (let i = 0; i < 6; i++) {
    const st = await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
    await sleep(700);
    const seq = await playRun();
    const last = await readState();
    runs.push({ seq, order: last.order, used: last.used });
    console.log('  局' + (i + 1) + '  ' + seq.join('→') + '  order=' + JSON.stringify(last.order) + '  used=' + (last.used || []).length);
    await stop();
  }
  ok('6 局每局都是甲乙丙各一次', runs.every(r => r.seq.length === 3 && new Set(r.seq).size === 3 && r.seq.every(v => ['甲', '乙', '丙'].includes(v))));
  ok('6 局 mapUsed 都记满三张', runs.every(r => (r.used || []).length === 3));
  let diffOrder = 0, firstNotLast = 0;
  for (let i = 1; i < runs.length; i++) {
    if (runs[i].order.join(',') !== runs[i - 1].order.join(',')) diffOrder++;
    if (runs[i].seq[0] !== runs[i - 1].seq[2]) firstNotLast++;
  }
  ok('相邻两局顺序从不完全相同', diffOrder === runs.length - 1, diffOrder + '/' + (runs.length - 1));
  ok('新局首图从不等于上一局末图', firstNotLast === runs.length - 1, firstNotLast + '/' + (runs.length - 1));

  // 极端兜底：把三张地图都写成同一张，仍须三关拿到三张不同的图
  const poison = await ev(`JSON.stringify((function(){
    try{
      var r=window.__kioskMapsGet?window.__kioskMapsGet():null;
      if(!r)return {ok:false,why:'no_hook'};
      var one=JSON.parse(JSON.stringify(r.maps[2]));
      window.__kioskMapsSet([one,JSON.parse(JSON.stringify(one)),JSON.parse(JSON.stringify(one))]);
      var after=window.__kioskMapsGet();
      return {ok:true, sigs:after.maps.map(function(m){return [m.width,m.anchors.length,Math.round(m.anchors[0].x),m.foods.length,(m.walls||[]).length,(m.bumpers||[]).length].join('|');})};
    }catch(e){return {ok:false,why:String(e&&e.message||e)};}
  })())`);
  console.log('  地图池污染后：' + poison);
  const st2 = await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})");
  await sleep(700);
  const poisonSeq = await playRun();
  console.log('  污染后一轮：' + poisonSeq.join('→'));
  ok('地图池三槽同图时仍能三关三张不同', new Set(poisonSeq).size === 3, JSON.stringify(poisonSeq));
  await stop();
  await ev("window.__kioskMapsReset&&window.__kioskMapsReset()");

  ok('无 JS 异常', errs.length === 0, errs.slice(0, 3).join(' | '));

  console.log('\n结果  PASS=' + pass + '  FAIL=' + fail);
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

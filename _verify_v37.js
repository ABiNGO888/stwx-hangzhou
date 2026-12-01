// v37 验收：500强榜不再出现「与杭州现场共用同一份云端榜单」等内部信息
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9462, WEB = 8962;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL_ = 'http://127.0.0.1:' + WEB + '/dian3.html?resdemo=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m, e) => { if (c) { pass++; console.log('  PASS ' + m + (e ? '  [' + e + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (e ? '  [' + e + ']' : '')); } };

(async () => {
  /* ---------- 静态断言 ---------- */
  const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  const js = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
  ok(/dian3\.js\?v=(3[7-9]|[4-9]\d)/.test(html), 'dian3.html 引用 dian3.js?v>=37');
  ok(/\[D3-V3[7-9]-/.test(sw), 'SW 版本标记 >= V37');
  ok(html.indexOf('<div class="lbNote" id="lbNote">数据实时更新</div>') > 0, 'HTML 初始榜单说明改为中性文案');
  ok(js.indexOf("noteEl.textContent = '数据实时更新'") > 0, 'JS 加载后回填改为中性文案');
  ok(html.indexOf('共用同一份') < 0 && html.indexOf('共用一份') < 0 && html.indexOf('跨门店') < 0, 'dian3.html 无任何共用榜单文案');
  ok(js.indexOf('共用同一份云端榜单') < 0, 'dian3.js 无「共用同一份云端榜单」文案');
  ok(html.indexOf('数据实时更新') > 0, '保留一行中性提示（维持榜单版面行高）');

  /* ---------- 浏览器运行 ---------- */
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v37'),
    '--window-size=1920,1080', URL_], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 180000);
  let ws, send, ev;
  for (let i = 0; i < 150; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || '').slice(0, 160); return r.result && r.result.result ? r.result.result.value : null; };
        break; }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { fs.writeFileSync(path.join(DIR, n), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } catch (e) {} };

  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev('typeof window.__dian3')) === 'object' && (await ev('typeof window.__dian3.resultDemo')) === 'function') break; }
  const initial = await ev("(function(){var n=document.getElementById('lbNote');return n?n.textContent:'NO_NOTE';})()");
  ok(initial === '数据实时更新', '初始榜单说明为中性文案', initial);
  ok(!/共用|跨门店/.test(initial), '初始文案无内部信息', initial);

  // 直接构造结算页（resultDemo 会把两关都记已完成并进结算）
  console.log('  resultDemo:', await ev("String(window.__dian3.resultDemo(5234, 3200, 'v37sid'))"));
  await sleep(900);
  let note = await ev("(function(){var n=document.getElementById('lbNote');return n?n.textContent:'NO_NOTE';})()");
  ok(!/共用|跨门店|同一份/.test(note), '结算加载后榜单说明无内部信息', note);
  ok(note === '数据实时更新' || note === '云端榜单暂时无法连接，稍后重试', '结算说明为中性/容错文案', note);
  await sleep(2500);
  note = await ev("(function(){var n=document.getElementById('lbNote');return n?n.textContent:'NO_NOTE';})()");
  ok(!/共用|跨门店|同一份/.test(note), '榜单稳定后仍无内部信息', note);
  await shot('v37_result_note.png');

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n===== ' + pass + ' pass / ' + fail + ' fail =====');
  if (fail) process.exit(1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

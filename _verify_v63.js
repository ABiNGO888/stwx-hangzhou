// [v63] 验收：①结算挑战文案纯黄；②第四关通关白娘子「白素贞感谢恩公的大恩大德。」先播，快进掐不断，播完才 settleWin 算分
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const WebSocket = require('ws');
const PORT = 9496, WEB = 8996;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '')); } };

const diskHtml = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const diskJs = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const diskSw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
const jl = fs.readFileSync(path.join(DIR, 'jiulong.html'), 'utf8');
const jlMain = (jl.match(/<script[^>]*>([\s\S]*?)<\/script>/g) || []).sort((a, b) => b.length - a.length)[0] || '';

console.log('\n[静态]');
ok('dian3.html 引用 v63', diskHtml.includes('dian3.js?v=63'));
ok('sw V63 标记', diskSw.includes('[D3-V63-YELLOW-CHALLENGE-BAI-VOICE]'));
ok('jiulong 缓存键 jv=56baiwin', diskJs.includes('jv=56baiwin'));
ok('PRE_PRE_URL 无 tallydemo 残留', !diskJs.includes('kiosk=dian3&tallydemo=1'));
ok('挑战块 head 纯黄', /#lbChallenge \.head\{[^}]*color:#ffe93b/.test(diskHtml));
ok('挑战块 rk 纯黄', /#lbChallenge \.rk\{[^}]*color:#ffdc00/.test(diskHtml));
ok('head 不再走渐变裁剪', !/#lbChallenge \.head\{[^}]*background-clip:text/.test(diskHtml));
ok('cur 为黄色', /#lbChallenge \.cur\{[^}]*color:#ffe93b/.test(diskHtml));
ok('白娘子台词仍在', jlMain.includes('白素贞感谢恩公的大恩大德'));
ok('底序：白娘子先于小青', jlMain.indexOf("playVoiceLine(bai,'rescue')") > 0 && jlMain.indexOf("playVoiceLine(bai,'rescue')") < jlMain.indexOf("playVoiceLine(qing,'rescue')"));
ok('快进第一段不再 stopVoice', !/if\(!victoryLinesDone\)\{\s*stopVoice\(\);/.test(jlMain));
ok('硬兜底 14s', jlMain.includes('victoryClock>14.0'));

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

async function openPage(url, label, port, web) {
  const prof = path.join(DIR, 'cdp_v63_' + label);
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + port, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', url], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: '/json' }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(web)) >= 0);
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
  return { ch, ws, send, ev };
}

(async () => {
  // ---------- A. 第四关通关配音 ----------
  console.log('\n[第四关通关配音]');
  const A = await openPage('http://127.0.0.1:' + WEB + '/jiulong.html?embed=1&nosw=1&carry=0', 'bai', 9496, WEB);
  if (!A.ws) { console.log('NO PAGE (bai)'); }
  else {
    await A.send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
    await A.send('Runtime.enable');
    for (let i = 0; i < 200; i++) { await sleep(300); if ((await A.ev('typeof window.JiulongGame')) === 'object') break; }
    const st = await A.ev("String((function(){try{window.JiulongGame.start();return 'ok';}catch(e){return 'EXC:'+e.message;}})())");
    await sleep(900);
    await A.ev("String((function(){try{window.JiulongGame.skipIntro();return 'ok';}catch(e){return 'EXC:'+e.message;}})())");
    await sleep(1400);
    const fin = await A.ev("String((function(){try{window.JiulongGame.finish(true);return 'ok';}catch(e){return 'EXC:'+e.message;}})())");
    ok('可进入通关胜利演出', st === 'ok' && fin === 'ok', st + '/' + fin);

    const V = () => A.ev("JSON.stringify(window.JiulongGame.debugVoice())");
    const P = () => A.ev("(function(){try{return String(window.JiulongGame.debugIdle().phase);}catch(e){return 'EXC';}})()");

    await sleep(1100);
    const v1 = JSON.parse(await V());
    ok('1.1s 时第一句就是白娘子', v1.who === '白娘子', v1.who + ' / ' + v1.src);
    ok('台词＝白素贞感谢恩公的大恩大德', String(v1.text).indexOf('白素贞感谢恩公') === 0, v1.text);
    ok('白娘子配音确实在播', v1.playing === true || v1.busy === true, 'busy=' + v1.busy + ' playing=' + v1.playing + ' dur=' + v1.dur);

    // 配音进行中按空格快进：不得掐断
    await A.send('Input.dispatchKeyEvent', { type: 'keyDown', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, key: ' ', code: 'Space' });
    await A.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, key: ' ', code: 'Space' });
    await sleep(500);
    const v2 = JSON.parse(await V());
    const p2 = await P();
    ok('空格快进后配音仍在播（没被 stopVoice 掐掉）', v2.busy === true && (v2.playing === true), 'busy=' + v2.busy + ' playing=' + v2.playing + ' who=' + v2.who);
    ok('快进后仍停在 victory 阶段（没提前算分）', p2 === 'victory', p2);

    await sleep(3200);                 // 白娘子那句约 3.7s，接着应是小青
    const v3 = JSON.parse(await V());
    ok('白娘子播完后接力小青', v3.who === '小青' || v3.who === '', v3.who + ' / ' + v3.src);

    let p4 = 'victory';
    for (let i = 0; i < 24; i++) { await sleep(300); p4 = await P(); if (p4 === 'won') break; }   // 两句 7.25s + 起播 0.65s + 2s 停留
    ok('两句播完才结算（进入 won）', p4 === 'won', p4);
    const v4 = JSON.parse(await V());
    ok('结算时配音已停止', v4.busy === false, 'busy=' + v4.busy);
    try { A.ws.close(); } catch (e) {} try { A.ch.kill(); } catch (e) {}
  }

  console.log('\n结果  PASS=' + pass + '  FAIL=' + fail);
  try { SRV.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

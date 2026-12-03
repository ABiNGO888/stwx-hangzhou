// [v64] 验收：第四关通关顺序 = ①小青漫画框+配音 → ②白素贞漫画框+配音 → 两个都播完才结束本关并计分
// 同时回归：结算挑战文案仍是纯黄、快进仍掐不断台词
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9497, WEB = 8997;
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
ok('dian3.html 带版本键', /dian3\.js\?v=\d+/.test(diskHtml));
ok('sw V64 标记', diskSw.includes('[D3-V64-QING-THEN-BAI]'));
ok('jiulong 缓存键 jv=57qingthenbai', diskJs.includes('jv=57qingthenbai'));
ok('PRE_PRE_URL 无 tallydemo 残留', !diskJs.includes('kiosk=dian3&tallydemo=1'));
ok('挑战块 head 为红色（v65 起）', /#lbChallenge \.head\{[^}]*color:#ff3b30/.test(diskHtml));
ok('head 不走渐变裁剪（回归）', !/#lbChallenge \.head\{[^}]*background-clip:text/.test(diskHtml));
const iQ = jlMain.indexOf("playVoiceLine(qing,'rescue')");
const iB = jlMain.indexOf("playVoiceLine(bai,'rescue')");
ok('底序：小青先于白娘子', iQ > 0 && iB > 0 && iQ < iB, 'qing@' + iQ + ' bai@' + iB);
ok('快进第一段不再 stopVoice', !/if\(!victoryLinesDone\)\{\s*stopVoice\(\);/.test(jlMain));
ok('台词播完前 skipVictory 直��返回', /if\(!victoryLinesDone\)\{[\s\S]{0,600}?return;\s*\}/.test(jlMain.slice(jlMain.indexOf('function skipVictory'), jlMain.indexOf('function skipVictory') + 1400)));
ok('硬兜底 14s', jlMain.includes('victoryClock>14.0'));
ok('漫画框顺序钳制仍在（白娘子不早于小青）', jlMain.includes('const bStart=Math.max(bCue,qCue+3.4)'));
ok('白娘子台词仍在', jlMain.includes('白素贞感谢恩公的大恩大德'));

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
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function openPage(url, label, port, web) {
  const prof = path.join(DIR, 'cdp_v64_' + label);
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

const shot = async (pg, name) => {
  const r = await pg.send('Page.captureScreenshot', { format: 'png' });
  if (r && r.result && r.result.data) {
    const f = path.join(require('os').tmpdir(), name + '.png');
    fs.writeFileSync(f, Buffer.from(r.result.data, 'base64'));
    return f;
  }
  return null;
};

(async () => {
  console.log('\n[第四关通关配音 + 漫画框顺序]');
  const A = await openPage('http://127.0.0.1:' + WEB + '/jiulong.html?embed=1&nosw=1&carry=0', 'order', PORT, WEB);
  if (!A.ws) { console.log('NO PAGE'); fail++; }
  else {
    await A.send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
    await A.send('Runtime.enable'); await A.send('Page.enable');
    for (let i = 0; i < 200; i++) { await sleep(300); if ((await A.ev('typeof window.JiulongGame')) === 'object') break; }
    const st = await A.ev("String((function(){try{window.JiulongGame.start();return 'ok';}catch(e){return 'EXC:'+e.message;}})())");
    await sleep(900);
    await A.ev("String((function(){try{window.JiulongGame.skipIntro();return 'ok';}catch(e){return 'EXC:'+e.message;}})())");
    await sleep(1400);
    const fin = await A.ev("String((function(){try{window.JiulongGame.finish(true);return 'ok';}catch(e){return 'EXC:'+e.message;}})())");
    ok('可进入通关胜利演出', st === 'ok' && fin === 'ok', st + '/' + fin);

    const V = async () => JSON.parse(await A.ev("JSON.stringify(window.JiulongGame.debugVoice())"));
    const D = async () => JSON.parse(await A.ev("JSON.stringify(window.JiulongGame.debugVictory())"));
    const P = () => A.ev("(function(){try{return String(window.JiulongGame.debugIdle().phase);}catch(e){return 'EXC';}})()");

    // ---- 第一段：小青 ----
    await sleep(1100);
    const v1 = await V(); const d1 = await D();
    ok('1.1s 首句为小青', v1.who === '小青', v1.who + ' / ' + v1.src);
    ok('小青台词＝姐姐…', String(v1.text).indexOf('姐姐') === 0, v1.text);
    ok('小青配音确实在播', v1.playing === true || v1.busy === true, 'busy=' + v1.busy + ' playing=' + v1.playing + ' dur=' + v1.dur);
    ok('此刻白娘子尚未开口（baiCue=0）', d1.baiCue === 0, 'qingCue=' + d1.qingCue + ' baiCue=' + d1.baiCue);
    const f1 = await shot(A, 'v64_qing');

    // 台词没播完，快进必须无效
    await A.send('Input.dispatchKeyEvent', { type: 'keyDown', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, key: ' ', code: 'Space' });
    await A.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, key: ' ', code: 'Space' });
    await sleep(500);
    const v2 = await V(); const p2 = await P();
    ok('空格快进后配音仍在播（没被掐掉）', v2.busy === true && v2.playing === true, 'busy=' + v2.busy + ' playing=' + v2.playing + ' who=' + v2.who);
    ok('快进后仍停在 victory（没提前算分）', p2 === 'victory', p2);

    // ---- 第二段：白素贞接力 ----
    let v3 = null;
    for (let i = 0; i < 14; i++) { await sleep(300); v3 = await V(); if (v3.who === '白娘子') break; }
    const d3 = await D();
    ok('小青播完后接力白娘子', v3 && v3.who === '白娘子', v3 && (v3.who + ' / ' + v3.src));
    ok('白娘子台词＝白素贞感谢恩公…', v3 && String(v3.text).indexOf('白素贞感谢恩公') === 0, v3 && v3.text);
    ok('白娘子 cue 晚于小青 cue', d3.baiCue > d3.qingCue && d3.baiCue > 0, 'qingCue=' + d3.qingCue + ' baiCue=' + d3.baiCue);
    const f2 = await shot(A, 'v64_both');

    // 白娘子播完后 2s 停留内不得提前结算；两句都结束才 won
    let p4 = 'victory', d4 = null;
    for (let i = 0; i < 30; i++) { await sleep(300); p4 = await P(); if (p4 === 'won') { d4 = await D(); break; } }
    ok('两句都播完才结算（进入 won）', p4 === 'won', p4);
    const v4 = await V();
    ok('结算时配音已停止', v4.busy === false, 'busy=' + v4.busy);
    const sc = await A.ev("(function(){try{var e=document.getElementById('score-total');return e?String(e.textContent):'NA';}catch(e){return 'EXC';}})()");
    ok('结算板总分已出（开始计分）', /^\d+$/.test(String(sc)) && Number(sc) > 0, 'score-total=' + sc);

    try { A.ws.close(); } catch (e) {} try { A.ch.kill(); } catch (e) {}
    console.log('  截图: ' + f1 + ' | ' + f2);
  }

  console.log('\n结果  PASS=' + pass + '  FAIL=' + fail);
  try { SRV.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

// 诊断 v49：九龙轮盘选人后，出场那一刻漫画框文字 / 配音到底有没有、配得对不对。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9511, WEB = 9011;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const s = +rg[1], e = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${s}-${e}/${size}`, 'Content-Length': e - s + 1 }); fs.createReadStream(f, { start: s, end: e }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size }); fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const prof = path.join(DIR, 'cdp_diag49');
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await gj('/json/version'); break; } catch (e) { await sleep(200); } }
  const tabs = await gj('/json/list');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.on('open', r));
  let id = 0; const waiters = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; waiters.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Page.enable'); await send('Runtime.enable');

  const U = 'http://127.0.0.1:' + WEB + '/jiulong.html?nosw=1&embed=1&l4fill=1&jv=48pick3';
  await send('Page.navigate', { url: U });
  for (let i = 0; i < 600; i++) { await sleep(300); if (await ev('!!(window.JiulongGame&&window.JiulongGame.debugVoice)') === true) break; }
  console.log('engine ready');

  const probe = `JSON.stringify((function(){
    var d=window.JiulongGame.debugDialogue();
    var b=document.getElementById('role-bubble');
    var v=window.JiulongGame.debugVoice();
    return {phase:d.phase,bubbleHidden:d.bubbleHidden,bubbleName:d.bubbleName,bubbleClock:d.bubbleClock,
      dom:b?(b.hidden?'<hidden>':b.innerText.replace(/\\s+/g,' ').slice(0,80)):'<no bubble>',
      voice:{who:v.who,stage:v.stage,src:v.src,text:v.text,playing:v.playing,busy:v.busy,pending:v.pending}};
  })())`;
  const stExpr = 'JSON.stringify(window.JiulongGame.getState())';

  async function pickOne(label, forceIdx) {
    await ev('(function(){try{window.JiulongGame.restart();}catch(e){}return 1;})()');
    await sleep(800);
    for (let i = 0; i < 100; i++) {
      await ev('(function(){try{window.JiulongGame.advanceCinemaSkip();}catch(e){}return 1;})()');
      await sleep(180);
      const ph = await ev("String((window.JiulongGame.debugDialogue()||{}).phase)");
      if (ph === 'select') break;
    }
    const stRaw = await ev(stExpr); let st = {}; try { st = JSON.parse(stRaw); } catch (e) { }
    const p3 = (st.voice && st.voice.enterVoices) || [];
    console.log('\n=== ' + label + ' ===');
    console.log('  phase=' + st.phase + '  PICK3=' + JSON.stringify(p3));
    const pickIdx = forceIdx !== undefined ? forceIdx : (p3.length ? p3[0] : undefined);
    if (pickIdx !== undefined) await ev('window.JiulongGame.debugForcePick(' + pickIdx + ');1');
    await sleep(150);
    await ev('window.JiulongGame.down();1');
    for (const ms of [60, 250, 900, 1800]) {
      await sleep(ms === 60 ? 60 : ms - (ms === 250 ? 60 : ms === 900 ? 250 : 900));
      const raw = await ev(probe); let o = {}; try { o = JSON.parse(raw); } catch (e) { }
      console.log('  +' + ms + 'ms ' + JSON.stringify(o));
    }
    return p3;
  }

  const p3a = await pickOne('第1局：选抽签名单内的人', undefined);
  if (p3a.length) {
    const outside = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => p3a.indexOf(i) < 0);
    await pickOne('第2局：故意选名单外的人', outside[0]);
  }

  console.log('\nDONE');
  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(0);
})().catch(e => { console.error('EXC', e); process.exit(1); });

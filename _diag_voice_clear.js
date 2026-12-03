// [_diag v63] 过关配音 voice_clear（白娘子「过关啦」）到底有没有播？
//   做法：真实进入第一关 → 调 tallydemo 的 __tallyDemo()（走真实 finishRun 链路）
//   → 逐帧采样 voice_clear 对应的 HTMLAudioElement 状态。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9493, WEB = 8993;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&tallydemo=1&sid=v63voice';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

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

const HOOK = `(function(){
  if (window.__vcHooked) return; window.__vcHooked = 1;
  window.__vcAuds = [];
  var OA = window.Audio;
  var W = function(src){ var a = new OA(src); try { window.__vcAuds.push(a); } catch(e){} return a; };
  W.prototype = OA.prototype;
  try { window.Audio = W; } catch(e){}
  var proto = window.HTMLMediaElement && window.HTMLMediaElement.prototype;
  if (proto) { var op = proto.play;
    proto.play = function(){ this.__plays = (this.__plays||0)+1; this.__lastPlayMs = Date.now(); return op.apply(this, arguments); };
  }
})();`;

(async () => {
  const prof = path.join(DIR, 'cdp_v63voice');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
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
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });

  for (let i = 0; i < 120; i++) { await sleep(300); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("window.__d3OpenPick('v63voice')");
  await sleep(2500);
  const dw = (expr) => ev('(function(){var W=document.getElementById("d3Frame").contentWindow; return (' + expr + ');})()');
  console.log('progress A:', await dw("JSON.stringify((function(){try{var p=W.__dian3.progress();return {pickShown:p.pickShown,resultShown:p.resultShown,active:(W.__dian3.state()||{}).active,total:p.total,any:p.any,all:p.all};}catch(e){return 'EXC:'+e.message;}})())"));
  console.log('frames A:', await ev("JSON.stringify((function(){var d=document.getElementById('d3Frame');if(!d||!d.contentDocument)return 'no';var o=[];d.contentDocument.querySelectorAll('iframe').forEach(function(f,i){var w=null;try{w=f.contentWindow;}catch(e){}o.push({i:i,src:String(f.src||'').slice(0,50),kioskStart:!!(w&&w.__kioskRunStart)});});return o;})())"));
  console.log('choose ->', await dw("(function(){try{return String(W.__dian3&&W.__dian3.choose('L'));}catch(e){return 'EXC:'+e.message;}})()"));
  await sleep(2000);
  console.log('progress B:', await dw("JSON.stringify((function(){try{var p=W.__dian3.progress();return {pickShown:p.pickShown,resultShown:p.resultShown};}catch(e){return 'EXC:'+e.message;}})())"));
  console.log('frames B:', await ev("JSON.stringify((function(){var d=document.getElementById('d3Frame');if(!d||!d.contentDocument)return 'no';var o=[];d.contentDocument.querySelectorAll('iframe').forEach(function(f,i){var w=null;try{w=f.contentWindow;}catch(e){}o.push({i:i,src:String(f.src||'').slice(0,50),kioskStart:!!(w&&w.__kioskRunStart)});});return o;})())"));

  // 找承载前三关游戏的 iframe
  const findGame = `(function(){
    var d=document.getElementById('d3Frame'); if(!d||!d.contentDocument) return 'no-d3Frame';
    var fs=d.contentDocument.querySelectorAll('iframe'), hit=-1;
    for(var i=0;i<fs.length;i++){ try{ var w=fs[i].contentWindow; if(w&&typeof w.__kioskRunStart==='function'){hit=i;break;} }catch(e){} }
    if(hit<0) return 'no-game-frame';
    var w=fs[hit].contentWindow;
    return JSON.stringify({idx:hit, src:String(fs[hit].src||'').slice(0,70), scene:(w.__kioskGameState?w.__kioskGameState().scene:'?')});
  })()`;
  let gs = null;
  for (let i = 0; i < 80; i++) { await sleep(500); const s = await ev(findGame); if (s && String(s).indexOf('idx') >= 0) { gs = JSON.parse(s); break; } }
  console.log('gameFrame:', JSON.stringify(gs));
  if (!gs) { clearTimeout(timer); try { ch.kill(); } catch (e) {} SRV.close(); process.exit(1); }

  const gw = (expr) => ev(`(function(){ var d=document.getElementById('d3Frame'); var w=d.contentDocument.querySelectorAll('iframe')[${gs.idx}].contentWindow; return (${expr}); })()`);

  // 等进入 playing（kiosk 有自动开局与开始门）
  for (let i = 0; i < 60; i++) {
    const sc = await gw("(w.__kioskGameState?w.__kioskGameState().scene:'?')");
    if (i % 4 === 0) console.log('  scene:', sc);
    if (sc === 'playing') break;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, key: ' ', code: 'Space' });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, key: ' ', code: 'Space' });
    await sleep(700);
  }
  const sceneBefore = await gw("(w.__kioskGameState?w.__kioskGameState().scene:'?')");
  console.log('scene before tally:', sceneBefore);
  console.log('audioDebug before:', await gw("JSON.stringify(w.__kioskAudioDebug?w.__kioskAudioDebug():{})"));

  const probe = `(function(){
    var d=document.getElementById('d3Frame'); var w=d.contentDocument.querySelectorAll('iframe')[${gs.idx}].contentWindow;
    var auds=w.__vcAuds||[]; var vc=[];
    for(var i=0;i<auds.length;i++){ var a=auds[i]; if(/voice_clear/.test(a.src||'')) vc.push({paused:a.paused,muted:a.muted,vol:+a.volume.toFixed(2),t:+(a.currentTime||0).toFixed(2),dur:+(a.duration||0).toFixed(2),rs:a.readyState,plays:a.__plays||0,err:a.error&&a.error.code}); }
    var all=[];
    for(var j=0;j<auds.length;j++){ var b=auds[j]; all.push({s:String(b.src||'').split('/').pop(),paused:b.paused,muted:b.muted,t:+(b.currentTime||0).toFixed(2),plays:b.__plays||0}); }
    return JSON.stringify({total:auds.length, voice_clear:vc, all:all});
  })()`;

  console.log('\n--- 触发真实 finishRun（__tallyDemo） ---');
  const r = await gw("(typeof w.__tallyDemo==='function')?(String(w.__tallyDemo())):'no-tallyDemo'");
  console.log('tallyDemo ->', r);
  for (const t of [80, 200, 400, 700, 1100, 1600, 2200, 3000]) {
    await sleep(t === 80 ? 80 : 0);
    if (t > 80) await sleep(0);
    const s = await ev(probe);
    console.log('t+' + t + 'ms  ' + s);
    if (t !== 3000) await sleep(t === 80 ? 120 : 200);
  }
  console.log('\naudioDebug after:', await gw("JSON.stringify(w.__kioskAudioDebug?w.__kioskAudioDebug():{})"));
  console.log('scene after:', await gw("(w.__kioskGameState?w.__kioskGameState().scene:'?')"));

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

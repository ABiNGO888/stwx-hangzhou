// 诊断 [v46c]：九龙 embed 页里「登场台词配音到底有没有播」
//   直接打开 jiulong.html?embed=1，调 JiulongGame.start()，每 200ms 打一遍
//   {phase, cinemaTime, cineWaitVoice, dialogue, voice}，并顺手测一条音频能不能 play()。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9458, WEB = 8958;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/jiulong.html?nosw=1&l4fill=1&embed=1&jv=47dialogue';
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
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v46cdiag'),
    '--window-size=1600,900', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(2); }, 200000);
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
    } catch (e) { } await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Runtime.enable');
  for (let i = 0; i < 120; i++) { await sleep(500); if ((await ev('!!(window.JiulongGame&&window.JiulongGame.debugVoice)')) === true) break; }
  console.log('loaded. phase=' + await ev('String(window.JiulongGame.debugIdle().phase)'));

  console.log('\n[1] 音频通道自测：ASSET_DATA 里有没有 v9_enter，能不能 play()');
  console.log('   ' + await ev(`JSON.stringify((function(){
    var ks=Object.keys(window.ASSET_DATA||{}).filter(function(k){return /v9_enter/.test(k);});
    var out={keys:ks.slice(0,3), total:Object.keys(window.ASSET_DATA||{}).length};
    try{
      var a=new Audio(window.ASSET_DATA[ks[0]]);
      a.muted=false;a.volume=.9;
      var p=a.play();
      if(p&&p.catch)p.catch(function(e){out.err=String(e&&e.name||e);});
      out.paused=a.paused; out.readyState=a.readyState;
    }catch(e){out.throw=String(e&&e.message||e);}
    return out;
  })())`));
  await sleep(1200);
  console.log('   1.2s 后：' + await ev(`JSON.stringify((function(){
    var a=document.querySelectorAll('audio,video'); var r=[];
    for(var i=0;i<a.length;i++)r.push(a[i].tagName+':'+(a[i].paused?'pause':'play')+':'+Math.round((a[i].currentTime||0)*10)/10);
    return {media:r};
  })())`));

  console.log('\n[2] 开场时间轴（每 200ms）');
  await ev("(function(){try{window.JiulongGame.start();}catch(e){return 'EXC:'+e;}return 1;})()");
  for (let i = 0; i < 110; i++) {
    await sleep(200);
    const raw = await ev('JSON.stringify({c:window.JiulongGame.debugCinemaSkip(),d:window.JiulongGame.debugDialogue(),v:window.JiulongGame.debugVoice()})');
    let o = null; try { o = JSON.parse(raw); } catch (e) { }
    if (!o) continue;
    const c = o.c || {}, d = o.d || {}, v = o.v || {};
    if (i % 3 === 0 || v.playing || d.bubbleHidden === false)
      console.log('   ' + String(i * 200).padStart(5) + 'ms phase=' + c.phase + ' t=' + c.cinemaTime + ' wait=' + c.cineWaitVoice +
        ' dl=' + c.cinemaDialogue + ' bubble=' + (d.bubbleHidden ? '-' : d.bubbleName) +
        ' voice=' + (v.playing ? (v.who + '/' + v.src + ' ' + v.t + 's') : (v.busy ? 'busy' : '-')));
    if (c.phase === 'select') break;
  }
  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(0);
})();

// 诊断 [v46]：定位三件事的真凶
//  ① 进前三关时「已无画面却仍有待机音效」→ 递归遍历三层 frame 的所有 <video>/<audio>，
//     每 80ms 采样「未暂停且未静音」的元素，看清残响到底来自哪一层、哪个文件。
//  ② 前三关三张地图不换（用户实测三次都是地图丙）→ 取开局时 __kioskMapsGet() 三张图的签名，
//     再 __kioskRunStop() 后重取，验证「甲槽被上一关地图顶掉（漂移）」是否成立。
//  ③ 九龙台词/配音：顺带打印 preloadFrame 的 JiulongGame 现有探针，便于后续加 voice 探针。
// 用法：node _diag_v46.js
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9456, WEB = 8956;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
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

const PROBE = `JSON.stringify((function(){
  var rows=[];
  function walk(win,label,depth){
    if(depth>3||!win)return;
    try{
      var ds=win.document.querySelectorAll('video,audio');
      for(var i=0;i<ds.length;i++){
        var m=ds[i];
        if(!m.paused && !m.muted && Number(m.volume||0)>0){
          rows.push({f:label, tag:m.tagName, src:String(m.currentSrc||m.src||'').split('/').pop().slice(0,42), t:Math.round(Number(m.currentTime||0)*10)/10, vol:m.volume});
        }
      }
      var ifs=win.document.querySelectorAll('iframe');
      for(var j=0;j<ifs.length;j++){
        var w=null; try{w=ifs[j].contentWindow;}catch(e){}
        if(w) walk(w, label+'>'+(ifs[j].id||'iframe'+j), depth+1);
      }
    }catch(e){}
  }
  walk(window,'top',0);
  var lb=null; try{var e=document.getElementById('lbWrap'); lb=e?!!e.hidden:null;}catch(e){}
  var d3=document.getElementById('d3Frame');
  var st=null,gs=null;
  try{ var W=d3&&d3.contentWindow, G=W&&W.document.getElementById('gameFrame');
       if(G&&G.contentWindow&&G.contentWindow.__kioskRunState) st=G.contentWindow.__kioskRunState(); }catch(e){}
  return {t:Math.round(performance.now()), playing:rows, lbHidden:lb,
    d3: (function(){try{var W=d3.contentWindow,D=W.document,ld=D.getElementById('loading');
      return {loading:!!(ld&&ld.classList.contains('on')), pick:D.getElementById('pick').style.display,
        game:!!D.getElementById('game').classList.contains('on')};}catch(e){return null;}})(),
    run: st?{active:st.active, round:st.round, variant:st.mapVariant, mapOrder:st.mapOrder, sig:st.mapSig}:null };
})())`;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v46diag'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(2); }, 300000);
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');

  for (let i = 0; i < 80; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  let ready = false;
  for (let a = 0; a < 3 && !ready; a++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 70; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { ready = true; break; } }
  }
  console.log('pick ready:', ready);
  await sleep(1500);

  console.log('\n[A] 选关页静止时「有声的元素」');
  console.log('   ' + await ev(PROBE));

  console.log('\n[B] 点左卡（前三关）后 4.2s 内每 120ms 采样');
  await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;w.__dian3.choose('L');return 1;})()");
  for (let i = 0; i < 35; i++) {
    await sleep(120);
    const raw = await ev(PROBE);
    let o = null; try { o = JSON.parse(raw); } catch (e) { }
    if (!o) continue;
    const names = (o.playing || []).map(x => x.f + '|' + x.src).join(' , ');
    console.log('   ' + String(o.t).padStart(6) + 'ms  声:' + (names || '-') + '  loading:' + (o.d3 && o.d3.loading) +
      '  lbHidden:' + o.lbHidden + '  run:' + (o.run ? (o.run.round + '/' + o.run.variant) : '-'));
  }

  console.log('\n[C] 地图：三张图的签名（开局后，第一次 apply 之后）');
  const mapsRaw = await ev(`JSON.stringify((function(){
    try{
      var G=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame');
      var W=G.contentWindow;
      var r=W.__kioskMapsGet?W.__kioskMapsGet():null;
      if(!r)return {err:'no hook'};
      return {source:r.source, sig:r.maps.map(function(m){
        return [m.width, m.anchors.length, m.anchors[0]&&Math.round(m.anchors[0].x),
                m.foods.length, (m.walls||[]).length, (m.bumpers||[]).length, m.kioskVariant||''].join('_');})};
    }catch(e){return {err:String(e&&e.message||e)};}
  })())`);
  console.log('   ' + mapsRaw);

  console.log('\n[D] 停一轮再取一次：验证甲槽是否被上一关地图顶掉（漂移）');
  const after = await ev(`JSON.stringify((function(){
    try{
      var G=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame');
      var W=G.contentWindow;
      var st=W.__kioskRunState?W.__kioskRunState():null;
      var used=st?{variant:st.mapVariant,order:st.mapOrder,sig:st.mapSig}:null;
      try{W.__kioskRunStop();}catch(e){}
      var r=W.__kioskMapsGet?W.__kioskMapsGet():null;
      return {used:used, sig:r?r.maps.map(function(m){
        return [m.width, m.anchors.length, m.anchors[0]&&Math.round(m.anchors[0].x),
                m.foods.length, (m.walls||[]).length, (m.bumpers||[]).length, m.kioskVariant||''].join('_');}):null};
    }catch(e){return {err:String(e&&e.message||e)};}
  })())`);
  console.log('   ' + after);

  console.log('\n[E] 九龙探针清单（供后续加 voice 探针）');
  const jl = await ev(`JSON.stringify((function(){
    try{
      var W=document.getElementById('preloadFrame').contentWindow;
      if(!W||!W.JiulongGame) return {err:'not loaded'};
      return {keys:Object.keys(W.JiulongGame)};
    }catch(e){return {err:String(e&&e.message||e)};}
  })())`);
  console.log('   ' + jl);

  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(0);
})();

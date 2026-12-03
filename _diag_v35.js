// 诊断 v35 两条现场反馈：
//   ① 选卡翻滚期「身后关卡图片消失变全黑」——采样 rollCover/pick/卡片图/.pv 视频的 display+opacity
//   ② 九龙穿越影片期间按空格——焦点在哪、影片是否跳段、九龙 phase 是否提前离开 intro
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9442, WEB = 8942;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01';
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
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v35diag'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || '').slice(0, 120); return r.result && r.result.result ? r.result.result.value : null; };
        break; }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };
  const key = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 }); await sleep(120); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 }); };

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  console.log('openPick:', await ev("String(window.__d3OpenPick('v35sid'))"));
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await sleep(1000);

  // ===== ① 翻滚期采样：选右卡（R），立即高频采样 =====
  console.log('\n===== ① 翻滚期（选右卡后 0~1000ms）=====');
  const SNAP = `(function(){
    var D3=document.getElementById('d3Frame').contentWindow, D3D=D3.document;
    function el(id){return D3D.getElementById(id);}
    function disp(e){return e?getComputedStyle(e).display:'-';}
    function opa(e){return e?getComputedStyle(e).opacity:'-';}
    var rc=el('rollCover'), pick=el('pick'), load=el('loading'), game=el('game');
    var cardR=el('cardR'), fR=cardR?cardR.querySelector('.frame'):null;
    var home=fR?fR.querySelector('img.home'):null, pv=fR?fR.querySelector('video.pv'):null;
    var bg=D3D.getElementById('bg');
    return JSON.stringify({
      t:Date.now()%100000,
      rollCover:disp(rc)+'/'+opa(rc),
      rollBg: rc?getComputedStyle(rc).backgroundImage.slice(0,40):'-',
      pick:disp(pick), pickLeaving: pick?pick.classList.contains('leaving'):'-',
      cardRHome:home?(disp(home)+'/'+opa(home)):'-',
      cardRPv:pv?(disp(pv)+'/'+opa(pv)+(pv.classList.contains('on')?'/on':'')):'-',
      cardRFilter:cardR?getComputedStyle(cardR).filter:'-',
      loading:load?load.classList.contains('on'):'-',
      gameOn:game?game.classList.contains('on'):'-'
    });
  })`;
  await ev(`document.getElementById('d3Frame').contentWindow.document.getElementById('cardR').click()`);
  const t0 = Date.now();
  for (let i = 0; i < 12; i++) {
    const s = await ev(SNAP);
    console.log('  +' + (Date.now() - t0) + 'ms ' + JSON.stringify(s));
    if (i === 3) await shot('v35_roll_400ms.png');
    await sleep(90);
  }
  await shot('v35_roll_end.png');

  // ===== ② 九龙穿越期 =====
  console.log('\n===== ② 九龙穿越影片 + 空格 =====');
  // 等穿越起播
  let w = null;
  for (let i = 0; i < 60; i++) {
    w = JSON.parse(await ev(`JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.warpState())`) || '{}');
    if (w.active) break;
    await sleep(200);
  }
  console.log('  穿越起播: ' + JSON.stringify(w));
  const FOCUS = `(function(){
    var D3=document.getElementById('d3Frame').contentWindow, D3D=D3.document;
    var ae=D3D.activeElement;
    var top=document.activeElement;
    var pf=D3D.getElementById('preloadFrame');
    var phase='-'; try{ var pw=pf&&pf.contentWindow; phase=pw&&pw.JiulongGame&&pw.JiulongGame.getState?pw.JiulongGame.getState().phase:'-'; }catch(e){phase='err';}
    return JSON.stringify({ top:top?top.tagName+'#'+top.id:'-', d3:ae?ae.tagName+'#'+ae.id:'-',
      pfHasFocus: !!(pf&&pf.contentDocument&&pf.contentDocument.hasFocus()), phase:phase });
  })`;
  console.log('  起播焦点: ' + JSON.stringify(await ev(FOCUS)));
  await sleep(1800);
  const before = JSON.parse(await ev(`JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.warpState())`) || '{}');
  console.log('  按空格前: ' + JSON.stringify(before) + ' 焦点=' + JSON.stringify(await ev(FOCUS)));
  await key();
  await sleep(400);
  const after = JSON.parse(await ev(`JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.warpState())`) || '{}');
  console.log('  按空格后: ' + JSON.stringify(after) + ' 焦点=' + JSON.stringify(await ev(FOCUS)));
  console.log('  → 影片是否被跳段: ' + (after.active && after.t >= before.t - 0.2 ? '否(正常)' : '是(异常!)'));

  // 等播完
  let maxT = 0;
  for (let i = 0; i < 100; i++) {
    const s = JSON.parse(await ev(`JSON.stringify(document.getElementById('d3Frame').contentWindow.__dian3.warpState())`) || '{}');
    if (s.t > maxT) maxT = s.t;
    if (!s.active) break;
    await sleep(200);
  }
  console.log('  影片结束 maxT=' + maxT + 's');
  await sleep(1000);
  const ph1 = await ev(`(function(){var D3=document.getElementById('d3Frame').contentWindow,pf=D3.document.getElementById('preloadFrame');try{return pf.contentWindow.JiulongGame.getState().phase;}catch(e){return 'err';}})()`);
  console.log('  播完后 phase=' + ph1 + ' 焦点=' + JSON.stringify(await ev(FOCUS)));
  await sleep(2500);
  const ph2 = await ev(`(function(){var D3=document.getElementById('d3Frame').contentWindow,pf=D3.document.getElementById('preloadFrame');try{return pf.contentWindow.JiulongGame.getState().phase;}catch(e){return 'err';}})()`);
  console.log('  等2.5s phase=' + ph2 + '（应为 intro，不能自动开局）');

  console.log('\nDONE');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

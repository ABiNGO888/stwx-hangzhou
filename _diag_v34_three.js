// 诊断用户三条现场反馈（本地服务＝线上同 md5）：
//   ① 选卡后「卡住」 ② 过关后无法选下一关 ③ 进关前短暂 1s 待机视频
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9440, WEB = 8940;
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v34diag'),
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

  for (let i = 0; i < 40; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  console.log('openPick:', await ev("String(window.__d3OpenPick('v34sid'))"));
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await sleep(1200);

  // 采样：父页待机视频 / 层 / iframe 内 loading / game / iframe 内 runState / 场景
  const S = `(function(){
    var D3=document.getElementById('d3Frame').contentWindow, D3D=D3.document;
    var GF=D3D.getElementById('gameFrame'), GW=GF?GF.contentWindow:null, GD=GW?GW.document:null;
    function disp(el){return el?getComputedStyle(el).display:'-';}
    var gv=GD?GD.getElementById('bgVideos'):null;
    var rs=null; try{ rs=GW&&GW.__kioskRunState?GW.__kioskRunState():null; }catch(e){}
    var ld=D3D.getElementById('loading');
    return JSON.stringify({
      t:Date.now()%100000, bvHidden:document.getElementById('bgVideos')?document.getElementById('bgVideos').hidden:'-',
      pick:disp(D3D.getElementById('pick')), loading: ld?ld.classList.contains('on'):'-',
      gameOn: D3D.getElementById('game')?D3D.getElementById('game').classList.contains('on'):'-',
      runActive: rs?(!!rs.active):null,
      scene: (function(){try{return GW&&GW.__kioskGameState?(GW.__kioskGameState().scene||'-'):'-';}catch(e){return 'err';}})(),
      bgVid: gv?disp(gv):'-',
      vidPaused: (GD&&GD.querySelector('#bgVideos video'))?GD.querySelector('#bgVideos video').paused:'-',
      gate: (GD&&GD.getElementById('gateWrap'))?disp(GD.getElementById('gateWrap')):'-',
      ldImg: (D3D.getElementById('ldShot')||{}).src ? String(D3D.getElementById('ldShot').src).split('/').slice(-2).join('/') : ''
    });})()`;

  const pickL = async () => await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;return W.__dian3Press?String(W.__dian3Press()):'x';})()`);
  const forceSide = async side => await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;return W.__dian3&&W.__dian3.setAngle?String(W.__dian3.setAngle(${side === 'L' ? -30 : 30})):'no';})()`);
  const st = async () => JSON.parse(await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;var p=W.__dian3?W.__dian3.progress():{};return JSON.stringify({shown:p.pickShown,result:p.resultShown,side:p.swingAngle,doneL:p.cardL&&p.cardL.done,doneR:p.cardR&&p.cardR.done,hint:p.hint,title:p.title});})()`));

  console.log('\n===== 场景1：选左卡后 0~4s 采样（查 1s 待机视频 + 卡住）=====');
  const t0 = Date.now();
  const rows = [];
  await pickL();
  for (let i = 0; i < 40; i++) { rows.push(JSON.parse(await ev(S))); await sleep(100); }
  console.log('  dt | bvHidden | pick | loading | game | runActive | scene | ldImg');
  rows.forEach((r, i) => { if (i % 3 === 0 || r.loading !== rows[Math.max(0, i - 1)].loading) console.log('  ' + String(i * 100).padStart(4) + ' | ' + String(r.bvHidden).padEnd(8) + ' | ' + String(r.pick).padEnd(5) + ' | ' + String(r.loading).padEnd(7) + ' | ' + String(r.gameOn).padEnd(5) + ' | ' + String(r.runActive).padEnd(9) + ' | ' + String(r.scene).padEnd(14) + ' | ' + r.ldImg); });
  const badFlash = rows.filter(r => r.loading === false && r.runActive !== true);
  console.log('  遮罩已撤但游戏未开局拍数 =', badFlash.length);
  await shot('v34_1_ingame.png');

  console.log('\n===== 场景2：过关后回选关页 → 按空格能否进右卡 =====');
  // 真实引擎快速过关
  console.log('  quickClear:', await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;if(!w.__dian3QuickClear)return 'no hook';try{w.__dian3QuickClear();return 'called';}catch(e){return 'ERR:'+e.message;}})()`));
  await sleep(3500);
  let s = await st();
  console.log('  过关后状态:', JSON.stringify(s));
  await shot('v34_2_pick_done.png');
  // 强制摇摆指向已过的左卡，模拟用户「按空格进另一关」
  console.log('  强制 swing=L:', await forceSide('L'));
  const sw1 = await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;return JSON.stringify(W.__dian3.swingState());})()`);
  console.log('  swingState:', sw1);
  const p1 = await pickL(); await sleep(1600);
  console.log('  按空格1次(' + p1 + ')后:', JSON.stringify(await st()));
  const p2 = await pickL(); await sleep(1600);
  console.log('  按空格2次(' + p2 + ')后:', JSON.stringify(await st()));

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\nDONE');
})().catch(e => { console.error('FATAL', e); process.exit(1); });

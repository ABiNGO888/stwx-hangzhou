// 诊断用户三条现场反馈（本地服务＝线上同 md5）：
//   ① 选卡后「卡住」 ② 过关后无法选下一关 ③ 进关前短暂 1s 待机视频
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9444, WEB = 8944;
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
let pass=0,fail=0;
const ok=(c,m,e)=>{if(c){pass++;console.log('  PASS '+m+(e?'  ['+e+']':''));}else{fail++;console.log('  FAIL '+m+(e?'  ['+e+']':''));}};
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v34fix'),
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
      roll: (function(){var r=D3D.getElementById('rollCover');return r?disp(r):'-';})(),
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


  /* ---------- 静态断言 ---------- */
  const html = fs.readFileSync(path.join(DIR,'dian3.html'),'utf8');
  const js = fs.readFileSync(path.join(DIR,'dian3.js'),'utf8');
  ok(/dian3\.js\?v=(3[4-9]|[4-9]\d)/.test(html), 'dian3.html 引用 dian3.js?v>=34');
  ok(html.indexOf('#rollCover{')>0 && html.indexOf('#rollCover.on{display:block}')>0, '翻滚遮罩 DOM/CSS 已就位');
  ok(js.indexOf("var rc = $('rollCover'); if (rc) rc.classList.add('on')")>0, 'choose() 选卡瞬间铺翻滚遮罩');
  ok(js.indexOf("var rc0 = $('rollCover'); if (rc0) rc0.classList.remove('on')")>0, 'startLevel() 正式遮罩接管');
  ok(js.indexOf("sessAny() && !sessAll() && sess.done[key]")>0, '只剩一关时自动改选另一张（空格/点击/触摸统一）');

  /* ---------- 场景1：选卡时间线（无缝衔接） ---------- */
  console.log('\n--- 场景1：选左卡后 0~4s 时间线 ---');
  const rows=[];
  await pickL();
  for (let i=0;i<40;i++){ rows.push(JSON.parse(await ev(S))); await sleep(100); }
  console.log('  dt | pick | roll | loading | game | runActive | scene');
  rows.forEach((r,i)=>{if(i%3===0||r.loading!==rows[Math.max(0,i-1)].loading)console.log('  '+String(i*100).padStart(4)+' | '+String(r.pick).padEnd(5)+' | '+String(r.roll).padEnd(5)+' | '+String(r.loading).padEnd(7)+' | '+String(r.gameOn).padEnd(5)+' | '+String(r.runActive).padEnd(9)+' | '+r.scene);});
  const t0=rows[0];
  ok(t0.roll==='block', '选卡瞬间翻滚遮罩已铺（0ms 无底层露出）', 'roll='+t0.roll);
  const early=rows.slice(0,9);
  ok(early.every(r=>r.roll==='block'||r.loading===true), '翻滚期 0~900ms 始终有遮罩（不再露 1 秒待机）', early.map(r=>r.roll).join(','));
  const unmask=rows.find(r=>r.loading===false&&r.gameOn===true);
  ok(!!unmask&&unmask.runActive===true&&unmask.scene==='playing', '撤罩那一刻已是游戏第一帧（playing）', unmask?('active='+unmask.runActive+' scene='+unmask.scene):'-');
  const noCover=rows.filter(r=>r.roll==='none'&&r.loading===false&&r.runActive!==true);
  ok(noCover.length===0, '任何「无遮罩且游戏未开局」的拍都不存在', 'bad='+noCover.length);
  await shot('v34_1_ingame.png');

  /* ---------- 场景2：过关后按空格直进另一关 ---------- */
  console.log('\n--- 场景2：过关后按空格进右卡 ---');
  console.log('  quickClear:', await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;if(!w.__dian3QuickClear)return 'no hook';try{w.__dian3QuickClear();return 'called';}catch(e){return 'ERR:'+e.message;}})()`));
  await sleep(3500);
  let s=await st();
  ok(s.doneL===true&&s.doneR===false, '前三关已过、右卡未过', 'L='+s.doneL+' R='+s.doneR);
  ok(s.shown===true&&s.result===false, '过关后停在选关页（不是结算页）', 'pick='+s.shown+' result='+s.result);
  await shot('v34_2_pick_done.png');
  console.log('  强制 swing=L:', await forceSide('L'));
  const sw1=JSON.parse(await ev("(function(){var W=document.getElementById('d3Frame').contentWindow;return JSON.stringify(W.__dian3.swingState());})()"));
  ok(sw1.side==='L', '阿蜥已强行摆向灰掉的左卡（复现现场）', 'side='+sw1.side);
  await pickL(); await sleep(1800);
  s=await st();
  const runState=JSON.parse(await ev("(function(){var W=document.getElementById('d3Frame').contentWindow;return JSON.stringify(W.__dian3.state());})()"));
  ok(runState.order&&runState.order.join(',')==='l4', '按空格1次即进九龙（不再被灰卡吞键）', 'order='+(runState.order||[]).join(','));
  ok(runState.active===true, '本关已开局（不再卡住）', 'active='+runState.active);
  await shot('v34_3_after_press.png');

  ch.kill(); try{SRV.close();}catch(e){}
  console.log('\n===== '+pass+' pass / '+fail+' fail =====');
  if(fail)process.exit(1);
})().catch(e=>{console.error('FATAL',e);process.exit(1);});

// v46 线上核对（不打本地服务器，直连线上 sharecode 链接）
//   ① 前三次进左卡 4.5s 内不应有任何「未静音且在播」的待机媒体（节气音乐泄漏）
//   ② 前三关三张地图签名互不相同（不是永远同一张）
//   ③ 九龙 48MB 单文件已带 v48 补丁：debugVoice 能报出「白娘子 / v9_enter.mp3 / 小青！你快走！」
// 用法：node _verify_v46_live.js
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9497;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const BASE = 'https://hangzhou-dian3-20261128.app.workbuddy.host';
const SC = '?sharecode=5O7TQQ6JTR';

const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('  \u2713 ' + n); } else { fail++; console.log('  \u274c ' + n + (x !== undefined ? '  \u2190 ' + JSON.stringify(x) : '')); } }

const P = `
function walk(win,label,depth,rows){
  if(depth>3||!win)return;
  try{
    var ds=win.document.querySelectorAll('video,audio');
    for(var i=0;i<ds.length;i++){var m=ds[i];
      if(!m.paused&&!m.muted&&Number(m.volume||0)>0)
        rows.push({f:label,src:String(m.currentSrc||m.src||'').split('/').pop().slice(0,40)});}
    var ifs=win.document.querySelectorAll('iframe');
    for(var j=0;j<ifs.length;j++){var w=null;try{w=ifs[j].contentWindow;}catch(e){}
      if(w)walk(w,label+'>'+(ifs[j].id||'if'),depth+1,rows);}
  }catch(e){}
}`;
const AUDIO = `JSON.stringify((function(){var rows=[];` + P + `walk(window,'top',0,rows);return {n:rows.length,rows:rows};})())`;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v46live'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', BASE + '/index.html' + SC], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) { } process.exit(2); }, 420000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf('workbuddy.host') >= 0);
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

  for (let i = 0; i < 90; i++) { await sleep(500); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  let ready = false;
  for (let a = 0; a < 3 && !ready; a++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { ready = true; break; } }
  }
  ok('线上选关层能开（dian3 已接管）', ready);
  if (!ready) { console.log('ABORT'); try { ch.kill(); } catch (e) { } process.exit(3); }
  await sleep(1500);

  console.log('\n[A] 线上：选左卡后 4.5s 内不许有待机音');
  await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;w.__dian3.choose('L');return 1;})()");
  const noisy = [];
  for (let i = 0; i < 38; i++) {
    await sleep(120);
    const raw = await ev(AUDIO);
    let o = null; try { o = JSON.parse(raw); } catch (e) { }
    if (o && o.n > 0) noisy.push({ t: i * 120, rows: o.rows });
  }
  if (noisy.length) console.log('   有声样本：' + JSON.stringify(noisy.slice(0, 3)));
  ok('★线上无「画面已隐、声音还在」的待机媒体', noisy.length === 0, noisy.slice(0, 2));

  console.log('\n[B] 线上：三张地图签名');
  const G = "document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow";
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev("!!(" + G + "&&" + G + ".__kioskRunState&&" + G + ".__kioskRunState().active)")) === true) break; }
  const sigRaw = await ev("JSON.stringify((function(){var W=" + G + ";var r=W.__kioskMapsGet();" +
    "function sig(m){return [m.anchors.length,m.anchors[0]&&Math.round(m.anchors[0].x),(m.foods||[]).length,(m.walls||[]).length,(m.bumpers||[]).length].join('/');}" +
    "return {source:r.source,sig:r.maps.map(sig)};})())");
  let S = {}; try { S = JSON.parse(sigRaw); } catch (e) { }
  console.log('   ' + sigRaw);
  ok('★线上三张地图互不相同', S.sig && new Set(S.sig).length !== 0 && new Set(S.sig).size === 3, S.sig);

  console.log('\n[C] 线上：九龙台词 + 配音（48MB 单文件已更新）');
  await send('Page.navigate', { url: BASE + '/jiulong.html?dian3=1&nosw=1&embed=1&l4fill=1&jv=52bgmvol' + '&sharecode=5O7TQQ6JTR' });
  await sleep(2000);
  let jlReady = false;
  for (let i = 0; i < 140; i++) { await sleep(500); if ((await ev('!!(window.JiulongGame&&window.JiulongGame.debugVoice)')) === true) { jlReady = true; break; } }
  ok('线上九龙已带 v49 上场发言补丁（debugVoice 在）', jlReady);
  if (jlReady) {
    await ev("(function(){try{window.JiulongGame.start();}catch(e){}return 1;})()");
    let dv = null;
    for (let i = 0; i < 70; i++) {
      await sleep(200);
      const raw = await ev('JSON.stringify(window.JiulongGame.debugVoice())');
      try { dv = JSON.parse(raw); } catch (e) { }
      if (dv && dv.who === '白娘子' && dv.playing) break;
    }
    console.log('   ' + JSON.stringify(dv));
    ok('★白娘子登场 = v9_enter.mp3', dv && dv.src === 'v9_enter.mp3', dv && dv.src);
    ok('★台词对得上（小青！你快走！）', dv && dv.text === '小青！你快走！', dv && dv.text);
    if (dv && dv.playing) {
      const t0 = dv.t;
      await ev('(function(){window.JiulongGame.advanceCinemaSkip();return 1;})()');
      await sleep(320);
      const raw = await ev('JSON.stringify(window.JiulongGame.debugVoice())');
      let d2 = {}; try { d2 = JSON.parse(raw); } catch (e) { }
      console.log('   快进后：' + JSON.stringify(d2));
      ok('★线上快进也不掐配音（仍在播且进度前进）', d2.playing === true && (d2.t || 0) > t0, [d2.playing, t0, d2.t]);
    }
  }

  console.log('\n=== V46 LIVE ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { }
  process.exit(fail === 0 ? 0 : 1);
})();

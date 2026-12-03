// 线上诊断：过完前三关后按空格，能否进九龙救白蛇
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9452;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const SHARE = '5O7TQQ6JTR';
const URL_ = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=' + SHARE + '&nosw=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v36live'),
    '--window-size=1920,1080', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page');
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || '').slice(0, 160); return r.result && r.result.result ? r.result.result.value : null; };
        break; }
    } catch (e) {}
    await sleep(350);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL_ });
  await sleep(9000);
  console.log('title:', await ev('document.title'));
  console.log('openPick:', await ev("String(window.__d3OpenPick('diag36sid'))"));
  console.log('reload-with-share:', await ev("(function(){var f=document.getElementById('d3Frame');f.src='https://hangzhou-dian3-20261128.app.workbuddy.host/dian3.html?overlay=1&nosw=1&kiosk=hz01&sharecode=5O7TQQ6JTR&sid=diag36sid&_t='+Date.now();return 'ok';})()"));
  await sleep(9500);
  console.log('iframe:', await ev("(function(){var f=document.getElementById('d3Frame');return JSON.stringify({src:f&&f.src,card:!!(f&&f.contentWindow&&f.contentWindow.document&&f.contentWindow.document.getElementById('cardL')),title:(f&&f.contentWindow&&f.contentWindow.document)?f.contentWindow.document.title:'-'});})()"));

  const S = `(function(){
    var D3=document.getElementById('d3Frame'); if(!D3||!D3.contentWindow) return JSON.stringify({err:'no d3'});
    var W=D3.contentWindow, D=W.document;
    var GF=D.getElementById('gameFrame'), GW=GF?GF.contentWindow:null;
    var pr=W.__dian3?W.__dian3.progress():null;
    var rs=null; try{rs=W.__dian3?W.__dian3.state():null;}catch(e){}
    var wv=D.getElementById('warpVideo');
    return JSON.stringify({
      probe:pr, run:{active:rs&&rs.active,order:rs&&rs.order,idx:rs&&rs.idx},
      pick:getComputedStyle(D.getElementById('pick')).display,
      warpOn:D.getElementById('warp')?D.getElementById('warp').classList.contains('on'):null,
      warpActive:null,
      warpT:wv?+wv.currentTime.toFixed(2):null,
      rollOn:D.getElementById('rollCover')?D.getElementById('rollCover').classList.contains('on'):null,
      choosing:null,
      title:(D.getElementById('title')||{}).textContent,
      hint:(D.getElementById('hint')||{}).textContent
    });})()`;
  const st = async () => { const v = await ev(S); try { return JSON.parse(v); } catch (e) { console.log('RAW:', String(v).slice(0,300)); return { raw: v }; } };

  // 用真实路径进左卡（点卡片）
  console.log('\n-- step1: 进左卡 --');
  console.log('click:', await ev(`(function(){var D=document.getElementById('d3Frame').contentWindow.document;var c=D.getElementById('cardL');if(!c)return 'no card';c.click();return 'clicked';})()`));
  await sleep(3500);
  let s = await st();
  console.log('after click:', JSON.stringify({ run: s.run, pick: s.pick, rsActiveProbe: s.probe && s.probe.runActive }));

  // 真实过关（复用引擎快清钩子）
  console.log('\n-- step2: 前三关过关 --');
  console.log('quickClear:', await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;return W.__dian3QuickClear?'called':'no hook';})()`));
  await ev(`(function(){var W=document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame').contentWindow;try{W.__dian3QuickClear()}catch(e){}return 1;})()`);
  await sleep(4000);
  s = await st();
  console.log('after clear:', JSON.stringify({ run: s.run, pick: s.pick, title: s.title, hint: s.hint, sess: s.probe && s.probe.sess }));

  // 用【真实键盘事件】按空格（走父页 onKioskKeyDown → __d3Press → iframe）
  console.log('\n-- step3: 真实按空格 --');
  const key = async (t) => { await send('Input.dispatchKeyEvent', { type: t, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 }); };
  await key('keyDown'); await sleep(120); await key('keyUp');
  await sleep(2500);
  s = await st();
  console.log('after space:', JSON.stringify({ run: s.run, pick: s.pick, warpOn: s.warpOn, warpActive: s.warpActive, warpT: s.warpT, rollOn: s.rollOn, choosing: s.choosing, title: s.title, hint: s.hint }));
  try { fs.writeFileSync(path.join(DIR, 'v36_live_after_space.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } catch (e) {}

  // 再按一次
  await key('keyDown'); await sleep(120); await key('keyUp');
  await sleep(1800);
  s = await st();
  console.log('after space2:', JSON.stringify({ run: s.run, pick: s.pick, warpOn: s.warpOn, warpT: s.warpT, hint: s.hint }));

  ch.kill();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

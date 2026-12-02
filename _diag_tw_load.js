// 台湾站加载失败诊断：真实 Chrome 打开线上台湾版，抓 console / network 失败 + DOM 状态 + 截图
// 用法：node _diag_tw_load.js
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 18721;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'https://abingo888.github.io/stwx-hangzhou/taiwan/';
const OUT = path.join(os.tmpdir(), 'twload');
fs.mkdirSync(OUT, { recursive: true });
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(os.tmpdir(), 'cdp_twload'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT at ' + new Date().toISOString()); try { ch.kill(); } catch (e) {} process.exit(2); }, 300000);

  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        const events = [];
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); return; }
          if (!o.method) return;
          if (o.method === 'Runtime.consoleAPICalled') {
            events.push({ t: 'console.' + o.params.type, s: (o.params.args || []).map(a => a.value !== undefined ? a.value : (a.description || '')).join(' ').slice(0, 300) });
          } else if (o.method === 'Runtime.exceptionThrown') {
            const d = o.params.exceptionDetails || {};
            events.push({ t: 'EXCEPTION', s: ((d.exception || {}).description || d.text || '').slice(0, 400) });
          } else if (o.method === 'Log.entryAdded') {
            const e = o.params.entry || {};
            if (e.level === 'error' || e.level === 'warning') events.push({ t: 'log.' + e.level, s: String(e.text || '').slice(0, 300) });
          } else if (o.method === 'Network.loadingFailed') {
            events.push({ t: 'NETFAIL', s: (o.params.errorText || '') + ' id=' + o.params.requestId });
          }
          if (events.length > 600) events.shift();
        });
        ws.events = events;
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  const T0 = Date.now(); const tick = m => console.log('[' + ((Date.now()-T0)/1000).toFixed(1) + 's] ' + m);
  tick('connect ok');
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
  tick('domains enabled');
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });

  console.log('\n=== 打开台湾站 ===\n' + URL);
  await send('Page.navigate', { url: URL }); tick('navigate sent');
  let hookAt = -1;
  for (let i = 0; i < 100; i++) { await sleep(1000); if ((await ev("typeof window.__d3OpenPick")) === 'function') { hookAt = (Date.now()-T0)/1000; break; } }
  tick('__d3OpenPick ready at ' + hookAt.toFixed(1) + 's');

  const P = `(function(){
    function d(n){var e=document.getElementById(n);return e?{on:e.classList.contains('on'),disp:getComputedStyle(e).display,text:(e.innerText||'').slice(0,80)}:null;}
    var rs={};
    var HK=['__d3OpenPick','__d3ClosePick','__d3GateRing','__kioskGateResetHard','__kioskShowQr','__kioskRunState','__kioskGameState','__dian3','__d3HostPage'];
    for(var i=0;i<HK.length;i++){try{rs[HK[i]]=typeof window[HK[i]];}catch(e){}}
    var ifs=[].map.call(document.querySelectorAll('iframe'),function(f){return {id:f.id,src:String(f.src||'').slice(0,160),hasDoc:!!f.contentDocument};});
    var cv=document.querySelector('canvas');
    return JSON.stringify({
      title:document.title, url:location.href, ready:document.readyState,
      body:(document.body.innerText||'').replace(/\\s+/g,' ').slice(0,400),
      canvas:cv?{w:cv.width,h:cv.height,cssw:Math.round(cv.getBoundingClientRect().width)}:null,
      iframes:ifs, hooks:rs,
      loading:d('loading'), gate:d('gate'), d3Layer:d('d3Layer'), lb:d('leaderboard')
    });})()`;
  tick('evaluate begin');
  let s = null; try { s = JSON.parse(await ev(P) || '{}'); } catch (e) { console.log('probe err', e.message); }
  tick('evaluate done');
  console.log('\n--- 20s 后页面状态 ---');
  console.log(JSON.stringify(s, null, 2).slice(0, 5000));

  await send('Page.captureScreenshot', { format: 'png' }).then(r => { if (r.result && r.result.data) fs.writeFileSync(path.join(OUT, 'tw_initial.png'), Buffer.from(r.result.data, 'base64')); });
  console.log('\n截图: ' + path.join(OUT, 'tw_initial.png'));

  console.log('\n--- 前 30 条事件 ---');
  (ws.events || []).slice(0, 30).forEach((e, i) => console.log(String(i + 1).padStart(2) + ' [' + e.t + '] ' + e.s));
  console.log('\n事件总数: ' + (ws.events || []).length);

  // 尝试开选关 + 左卡进前三关
  console.log('\n=== 尝试进游戏 ===');
  const r1 = await ev("typeof window.__d3OpenPick === 'function' ? String(window.__d3OpenPick('')) : 'NO_HOOK'");
  console.log('__d3OpenPick -> ' + r1); tick('openPick done');
  await sleep(6000);
  let d3At = -1;
  for (let i = 0; i < 90; i++) { await sleep(1000); const v = await ev("(function(){var f=document.getElementById('d3Frame');if(!f)return false;var w=f.contentWindow;return !!w.__dian3;})()"); if (v === true) { d3At = (Date.now()-T0)/1000; break; } }
  const r2 = await ev("(function(){var f=document.getElementById('d3Frame');if(!f)return 'NO_FRAME';var d=f.contentDocument,w=f.contentWindow;var sc=[].map.call(d.querySelectorAll('script[src]'),function(x){return String(x.src).split('/').pop();});return JSON.stringify({readyAt:'" + d3At.toFixed(1) + "s',src:String(f.src).slice(0,140),href:d.location.href,title:d.title,state:d.readyState,scripts:sc,htmlLen:d.documentElement.outerHTML.length,dian3:typeof w.__dian3,body:(d.body.innerText||'').replace(/\\s+/g,' ').slice(0,120)});})()");
  console.log('d3Frame -> ' + r2); tick('frame probe done');
  const r3 = await ev("(function(){var f=document.getElementById('d3Frame');if(!f)return 'NO_FRAME';var w=f.contentWindow;try{w.__dian3.choose('L');return 'CHOSEN';}catch(e){return 'ERR '+e.message;}})()");
  console.log('choose(L) -> ' + r3); tick('choose done');
  const G = "document.getElementById('d3Frame').contentWindow.document.getElementById('gameFrame')";
  let gameAt = -1;
  for (let i = 0; i < 90; i++) { await sleep(1000); const v = await ev("(function(){var g=" + G + ";if(!g)return false;var w=g.contentWindow;try{return !!(w.__kioskRunState&&w.__kioskRunState().active);}catch(e){return false;}})()"); if (v === true) { gameAt = (Date.now()-T0)/1000; break; } }
  console.log('game active at ' + gameAt.toFixed(1) + 's'); tick('game wait done');
  const r4 = await ev("(function(){var g=" + G + ";if(!g)return 'NO_GAMEFRAME';var w=g.contentWindow;var rs=null;try{rs=w.__kioskRunState?w.__kioskRunState():null;}catch(e){return 'PROBE_ERR '+e.message;}return JSON.stringify({src:String(g.src).slice(0,180),ready:w.document.readyState,body:(w.document.body.innerText||'').replace(/\\s+/g,' ').slice(0,150),canvas:!!w.document.querySelector('canvas'),rs:rs?{active:rs.active,waitStart:rs.waitStart,phase:w.__kioskGameState?w.__kioskGameState().phase:'-'}:null});})()");
  console.log('gameFrame -> ' + r4);
  await send('Page.captureScreenshot', { format: 'png' }).then(r => { if (r.result && r.result.data) fs.writeFileSync(path.join(OUT, 'tw_game.png'), Buffer.from(r.result.data, 'base64')); });
  console.log('截图: ' + path.join(OUT, 'tw_game.png'));

  console.log('\n--- 后 30 条事件 ---');
  (ws.events || []).slice(-30).forEach((e, i) => console.log(String(i + 1).padStart(2) + ' [' + e.t + '] ' + e.s));

  try { ch.kill(); } catch (e) {}
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

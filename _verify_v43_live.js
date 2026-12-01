// 线上 v43 实测：九龙通关（win 消息被吞的最坏情况）→ 右卡必须变灰 + 绿勾「已过关」，兜底倒计时 90
const { spawn } = require('child_process');
const http = require('http'); const path = require('path'); const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9494;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR&nosw=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  \u2713 ' + n); } else { fail++; console.log('  \u274c ' + n + (x !== undefined ? '  \u2190 ' + JSON.stringify(x) : '')); } };

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v43live'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) { } process.exit(2); }, 420000);
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf('hangzhou-dian3') >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } else if (o.method === 'Runtime.exceptionThrown') { const d = o.params.exceptionDetails || {}; console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text)); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) { } await sleep(400);
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) { } };

  let ready = false;
  for (let i = 0; i < 3 && !ready; i++) {
    await ev("String(window.__d3OpenPick && window.__d3OpenPick(''))");
    for (let k = 0; k < 60; k++) {
      await sleep(400);
      if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { ready = true; break; }
    }
  }
  ok('线上选关层已打开', ready);
  if (!ready) { ch.kill(); process.exit(1); }

  const scriptVer = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;var ss=D.querySelectorAll('script[src*=dian3]');for(var i=0;i<ss.length;i++){if(/dian3\\.js/.test(ss[i].src))return ss[i].src;}return '';})()");
  ok('线上 dian3.js?v=43', /dian3\.js\?v=43/.test(String(scriptVer)), scriptVer);

  const PG = "(function(){var W=document.getElementById('d3Frame').contentWindow;var pg=W.__dian3.progress();var st=W.__dian3.state();return JSON.stringify({active:st.active,order:st.order,pick:pg.pickShown,title:pg.title,count:pg.pickCountText,sess:pg.sess,cR:pg.cardR});})()";
  const p = async () => { const raw = await ev(PG); try { return JSON.parse(raw); } catch (e) { return null; } };

  console.log('\n[1] 选右卡（九龙）');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('R');return 1;})()");
  for (let i = 0; i < 80; i++) { await sleep(400); const s = await p(); if (s && s.active) break; }
  for (let i = 0; i < 70; i++) {
    const pf = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;return D.getElementById('preloadFrame').className;})()");
    if (/show/.test(String(pf))) break; await sleep(500);
  }
  await sleep(1500);
  const verJl = await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow.document.getElementById('preloadFrame').contentWindow;return ({ok:!!w.JiulongGame,v:(w.JiulongGame&&w.JiulongGame.getState)?w.JiulongGame.getState().phase:''});}catch(e){return 'ERR:'+e.message;}})()");
  ok('九龙实例已就绪（线上 48MB 已加载）', !!(verJl && verJl.ok), verJl);

  console.log('[2] 模拟最坏情况：九龙 → 外壳的 win 消息被吞');
  const blocked = await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow;var pf=w.document.getElementById('preloadFrame').contentWindow;pf.parent.postMessage=function(){};return 'blocked';}catch(e){return 'ERR:'+e.message;}})()");
  ok('已屏蔽消息', blocked === 'blocked', blocked);
  console.log('   finish = ' + await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow.document.getElementById('preloadFrame').contentWindow;w.JiulongGame.finish(true);return 'finish';}catch(e){return 'ERR:'+e.message;}})()"));

  let back = null;
  for (let i = 0; i < 90; i++) { await sleep(400); const s = await p(); if (s && !s.active && s.pick !== 'none') { back = s; break; } }
  ok('★看门狗把玩家带回选关页', !!back, back && { active: back.active, pick: back.pick });
  if (back) {
    ok('★右卡变灰（done）', back.cR && back.cR.done === true, back.cR && back.cR.done);
    ok('★绿勾遮罩可见', back.cR && back.cR.maskDisplay === 'flex', back.cR && back.cR.maskDisplay);
    ok('★文案「已过关」', back.cR && back.cR.label === '已过关', back.cR && back.cR.label);
    ok('★首页图灰化', back.cR && /grayscale/.test(String(back.cR.homeFilter)), back.cR && back.cR.homeFilter);
    ok('标题「已过关 · 请选择另一关」', /已过关/.test(String(back.title)), back.title);
    ok('兜底倒计时 ≈90 秒', (function () { const n = Number((String(back.count || '').match(/(\d+)/) || [0, 0])[1]); return n >= 84 && n <= 90; })(), back.count);
    await shot('v43_live_pick.png');
  }

  console.log('\n=== V43 LIVE ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { }
  process.exit(fail === 0 ? 0 : 1);
})();

// v44 线上验收：结算榜底部名次只写「第 N 名」（无「云端总榜」、无「/ 500」）
//   mock 掉 dian3 的 fetch，绝不写云端真榜；跑一次 resultDemo 拿线上真 DOM 文案 + 截图。
// 用法：node _verify_v44_live.js → 期望「=== V44 LIVE PASS (n/n) ===」
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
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
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v44live'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) { } process.exit(2); }, 360000);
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

  for (let i = 0; i < 80; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  let d3ready = false;
  for (let a = 0; a < 3 && !d3ready; a++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 70; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { d3ready = true; break; } }
  }
  if (!d3ready) { console.log('开层失败（dian3 未接管）—— 非产品回归，退出 3'); try { ch.kill(); } catch (e) { } process.exit(3); }
  console.log('线上 dian3 脚本: ' + await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;return String(D.querySelector('script[src*=dian3]')?D.querySelector('script[src*=dian3]').src:'');})()"));

  const SID = 'V44LIVE';
  console.log('\n[1] mock 榜单回包（第 5 名）');
  const mk = await ev(`(function(){
    var W=document.getElementById('d3Frame').contentWindow;
    W.fetch=function(url,opt){
      var mk2=function(o){return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(o);}});};
      var b={}; try{b=JSON.parse((opt&&opt.body)||'{}');}catch(e){}
      if(b.action==='leaderboard_submit') return mk2({ok:true,rank:5});
      if(b.action==='leaderboard_top'){
        var top=[];
        for(var i=0;i<20;i++) top.push({name:'玩家'+(i+1),total:9000-i*100,pkey:'q'+i,avatarUrl:''});
        top[4]={name:'本机验收号',total:8600,pkey:'q4',lastSessionId:'${SID}',avatarUrl:''};
        return mk2({ok:true,top:top,me:{pkey:'q4',rank:5,total:8600}});
      }
      return mk2({ok:true});
    };
    return 'mocked';
  })()`);
  ok('fetch 已替换为 mock（零云端写入）', mk === 'mocked', mk);

  const R = `JSON.stringify((function(){
    var W=document.getElementById('d3Frame').contentWindow,D=W.document;
    var rs=W.__dian3.resultState?W.__dian3.resultState():{};
    var r=D.getElementById('lbRank'),l=D.getElementById('lbList'),n=D.getElementById('lbNote');
    return { rankText:r?r.textContent:'', note:n?n.textContent:'', rows:l?l.children.length:-1,
      ready:rs.ready, rankFs:r?parseFloat(getComputedStyle(r).fontSize):0 };})())`;
  const rs = async () => { const raw = await ev(R); try { return JSON.parse(raw); } catch (e) { return { rankText: '', rows: -1 }; } };

  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(4000,2600,'" + SID + "');return 1;})()");
  let st = null;
  for (let i = 0; i < 60; i++) { await sleep(300); const s = await rs(); if (s.ready) { st = s; break; } }
  await sleep(1800);
  st = await rs();
  console.log('  [线上结算态] ' + JSON.stringify(st).slice(0, 260));
  ok('★名次行 = 「第 5 名」', (st && st.rankText) === '第 5 名', st && st.rankText);
  ok('★不含「云端总榜」', !/云端总榜/.test((st && st.rankText) || ''), st && st.rankText);
  ok('★不含「500」分母', !/500/.test((st && st.rankText) || ''), st && st.rankText);
  ok('名次仍是金色大字', st && (st.rankFs || 0) > 34, st && st.rankFs + 'px');
  ok('榜照常建出（20 行 mock）', st && st.rows === 20, st && st.rows);
  ok('副提示仍是「数据实时更新」', (st && st.note) === '数据实时更新', st && st.note);
  await shot('v44_live_rank.png');

  console.log('\n=== V44 LIVE ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { } process.exit(fail === 0 ? 0 : 1);
})();

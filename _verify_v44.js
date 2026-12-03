// v44 验收（2026-11-30 用户）：「只要写第几名就好，不用写云端总榜，也不用标 /500」
//   ① 排名分支：名次行必须正好是「第 N 名」——无「云端总榜」前缀、无「/ 500」分母；
//   ② 未上榜分支：不再出现「云端总榜」与「前500强」（改「暂时没上榜 / 扫码确认后计入榜单」）；
//   ③ 加载占位：「名次计算中…」（原「云端总榜生成中…」）；
//   ④ 真实渲染：mock 榜单回包（绝不写云端），跑一次 resultDemo 拿真 DOM 文案 + 截图。
// 用法：node _verify_v44.js → 期望「=== V44 VERIFY PASS (n/n) ===」，退出码 0
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9493, WEB = 8993;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const SRV = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); res.end('404'); return; }
    const ct = M[path.extname(f).toLowerCase()] || 'application/octet-stream';
    const rg = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (rg) {
      const a = +rg[1], b = rg[2] ? +rg[2] : st.size - 1;
      res.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + a + '-' + b + '/' + st.size, 'Content-Length': b - a + 1 });
      fs.createReadStream(f, { start: a, end: b }).pipe(res); return;
    }
    res.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  });
});
SRV.listen(WEB, '127.0.0.1');

let pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('  \u2713 ' + n); } else { fail++; console.log('  \u274c ' + n + (x !== undefined ? '  \u2190 ' + JSON.stringify(x) : '')); } }

const dian3Src = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const dian3Html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');

console.log('\n[A] 静态：名次行文案');
ok('★上榜分支 = 「第 N 名」（无前缀无分母）', dian3Src.indexOf("rankEl.textContent = '第 ' + rank + ' 名';") > 0);
ok('★源码里不再拼「云端总榜 · 第 … 名 / 500」', dian3Src.indexOf("'云端总榜 · 第 '") < 0 && !/名 \/ 500'/.test(dian3Src));
ok('未上榜分支去掉「前500强」「云端总榜」', dian3Src.indexOf('您暂时没上榜') > 0 && dian3Src.indexOf('前500强') < 0);
ok('占位文案 = 「名次计算中…」', /textContent = '名次计算中…'/.test(dian3Src));
ok('dian3.html 里 #lbRank 初始占位同步', /<div id="lbRank">名次计算中…<\/div>/.test(dian3Html));
ok('dian3.html 引用 dian3.js?v>=44（v44 文案未被回退）', (function(){var m=/dian3\.js\?v=(\d+)/.exec(dian3Html);return !!m && Number(m[1])>=44;})());
ok('sw.js 保留 V44 标记（v45 起不是首行）', /\[D3-V44-RANK-ONLY\]/.test(swSrc));
ok('名次行元素 id 未变（其它逻辑仍可读 #lbRank）', dian3Src.indexOf("$('lbRank')") > 0);

// ---------- 动态 ----------
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v44verify'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(2); }, 420000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } else if (o.method === 'Runtime.exceptionThrown') { const d = o.params.exceptionDetails || {}; console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text)); } });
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
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) { } };

  for (let i = 0; i < 80; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  let d3ready = false;
  for (let a = 0; a < 3 && !d3ready; a++) {
    if (a) await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 70; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { d3ready = true; break; } }
  }
  if (!d3ready) { console.log('开层失败（dian3 未接管）'); try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(3); }

  const SID = 'V44TESTSID';
  // mock 榜单回包：绝不碰云端（空 sid 自检也不能写真榜，这里直接拦掉 fetch）
  console.log('\n[B] 动态：mock 榜单回包（第 2 名）');
  const mocked = await ev(`(function(){
    var W=document.getElementById('d3Frame').contentWindow;
    W.__mockMode='rank';
    W.__mkFetch=function(){
      var mk=function(o){return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(o);}});};
      return function(url,opt){
        var b={}; try{b=JSON.parse((opt&&opt.body)||'{}');}catch(e){}
        if(b.action==='leaderboard_submit') return mk({ok:true,rank:2});
        if(b.action==='leaderboard_top'){
          if(W.__mockMode==='none') return mk({ok:true,top:[
            {name:'玩家甲',total:5200,pkey:'a',avatarUrl:''},
            {name:'玩家乙',total:5100,pkey:'b',avatarUrl:''},
            {name:'玩家丙',total:5000,pkey:'c',avatarUrl:''}
          ],me:null});
          var top=[];
          for(var i=0;i<12;i++) top.push({name:'玩家'+(i+1),total:5200-i*100,pkey:'p'+i,avatarUrl:''});
          top[1]={name:'本机验收号',total:5100,pkey:'p1',lastSessionId:'${SID}',avatarUrl:''};
          return mk({ok:true,top:top,me:{pkey:'p1',rank:2,total:5100}});
        }
        return mk({ok:true});
      };
    };
    W.fetch=W.__mkFetch();
    return 'mocked';
  })()`);
  ok('fetch 已替换为 mock（零云端写入）', mocked === 'mocked', mocked);

  const R = `JSON.stringify((function(){
    var W=document.getElementById('d3Frame').contentWindow,D=W.document;
    var rs=W.__dian3.resultState?W.__dian3.resultState():{};
    var r=D.getElementById('lbRank'), n=D.getElementById('lbNote'), l=D.getElementById('lbList');
    return { rankText:r?r.textContent:'', rankCls:r?r.className:'', note:n?n.textContent:'',
      rows:l?l.children.length:-1, ready:rs.ready, shown:rs.shown,
      rankW:r?Math.round(r.getBoundingClientRect().width):0, rankFs:r?parseFloat(getComputedStyle(r).fontSize):0,
      boardW:(function(){var b=D.getElementById('lbBoard');return b?Math.round(b.getBoundingClientRect().width):0;})() };})())`;
  const rs = async () => { const raw = await ev(R); try { return JSON.parse(raw); } catch (e) { return { rankText: '', rows: -1 }; } };

  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(3200,2100,'" + SID + "');return 1;})()");
  let st = null;
  for (let i = 0; i < 60; i++) { await sleep(300); const s = await rs(); if (s.ready) { st = s; break; } }
  await sleep(1600);   // 等彩带 / 榜上场
  st = await rs();
  console.log('  [结算态] ' + JSON.stringify(st).slice(0, 320));
  ok('★名次行正好是「第 2 名」', (st && st.rankText) === '第 2 名', st && st.rankText);
  ok('★名次行不含「云端总榜」', !/云端总榜/.test((st && st.rankText) || ''), st && st.rankText);
  ok('★名次行不含「500」分母', !/500/.test((st && st.rankText) || ''), st && st.rankText);
  ok('名次行仍是金色大字（未丢 .miss 之外的金渐变类）', st && (st.rankFs || 0) > 34, st && st.rankFs + 'px');
  ok('名次行未超出榜单宽度', st && st.rankW <= st.boardW, st && (st.rankW + '/' + st.boardW));
  ok('榜照常建出（12 行 mock）', st && st.rows === 12, st && st.rows);
  ok('副提示仍是「数据实时更新」', (st && st.note) === '数据实时更新', st && st.note);
  await shot('v44_rank_only.png');

  // 未上榜分支：重跑一局（同一页连续两次 resultDemo 会踩到上一局收尾定时器，改为关层重开）
  console.log('\n[C] 动态：未上榜分支文案');
  await ev("(function(){try{window.__d3ClosePick();}catch(e){}return 1;})()");
  await sleep(1200);
  let d3b = false;
  for (let a = 0; a < 3 && !d3b; a++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i2 = 0; i2 < 60; i2++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { d3b = true; break; } }
  }
  ok('重开后 dian3 仍在（同一实例）', d3b);
  await ev(`(function(){
    var W=document.getElementById('d3Frame').contentWindow;
    W.__mockMode='none';
    W.fetch=function(url,opt){
      var mk=function(o){return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(o);}});};
      var b={}; try{b=JSON.parse((opt&&opt.body)||'{}');}catch(e){}
      if(b.action==='leaderboard_submit') return mk({ok:true,rank:0});
      if(b.action==='leaderboard_top') return mk({ok:true,top:[
        {name:'玩家甲',total:9200,pkey:'a',avatarUrl:''},
        {name:'玩家乙',total:8800,pkey:'b',avatarUrl:''},
        {name:'玩家丙',total:8100,pkey:'c',avatarUrl:''}
      ],me:null});
      return mk({ok:true});
    };
    return 'mocked-none';
  })()`);
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(1800,900,'" + SID + "B');return 1;})()");
  let st2 = null;
  for (let i2 = 0; i2 < 70; i2++) {
    await sleep(300);
    const s2 = await rs();
    if (/上榜|榜单|第\s*\d+\s*名/.test(s2.rankText || '')) { st2 = s2; break; }
  }
  await sleep(600);
  if (!st2) st2 = await rs();
  console.log('  [未上榜态] ' + JSON.stringify(st2).slice(0, 260));
  ok('未上榜文案不含「云端总榜」', !/云端总榜/.test((st2 && st2.rankText) || ''), st2 && st2.rankText);
  ok('未上榜文案不含「前500强」', !/前500强/.test((st2 && st2.rankText) || ''), st2 && st2.rankText);
  ok('未上榜文案是「暂时没上榜」', /没上榜/.test((st2 && st2.rankText) || ''), st2 && st2.rankText);
  ok('未上榜带 .miss 样式', st2 && /\bmiss\b/.test(st2.rankCls || ''), st2 && st2.rankCls);
  await shot('v44_rank_miss.png');

  console.log('\n=== V44 VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(fail === 0 ? 0 : 1);
})();

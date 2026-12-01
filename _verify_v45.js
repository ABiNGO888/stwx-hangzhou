// v45 验收（2026-11-30 用户）：「改好发布上线」——两条一起收尾
//   ① 名次只剩「第 N 名」后字号上调一档（大屏 22/4.6vh/56 → 26/5.8vh/68；窄屏 14/3.6vw/22 → 16/4.4vw/26；
//      矮屏 13/2.8vh/22 → 15/3.6vh/26）；
//   ② 父页待机结算记分板 #winRank 也统一成「第 N 名」（原来还有「云端总榜 · 第 N 名 / 500」）。
// 做法：先用纯 CSS 探针量三档视口字号（与结算无关，最稳），再走一次真实链路（mock 榜单，零云端写入）
//   拿「第 2 名」真 DOM + 截图。注意 resultDemo 后本页约 2~2.7s 会被收掉，所有测量必须在这之前完成。
// 用法：node _verify_v45.js → 期望「=== V45 VERIFY PASS (n/n) ===」
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9495, WEB = 8995;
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
const idxSrc = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');

console.log('\n[A] 静态：字号三档 + 待机记分板文案');
ok('大屏名次字号 clamp(26px,5.8vh,68px)', /#lbRank\{flex:0 0 auto;font-size:clamp\(26px,5\.8vh,68px\)/.test(dian3Html));
ok('窄屏/竖屏名次字号 clamp(16px,4.4vw,26px)', /#lbRank\{font-size:clamp\(16px,4\.4vw,26px\)\}/.test(dian3Html));
ok('矮屏/横屏名次字号 clamp(15px,3.6vh,26px)', /#lbRank\{font-size:clamp\(15px,3\.6vh,26px\)\}/.test(dian3Html));
ok('旧的三个字号口径已全部消失', !/clamp\(22px,4\.6vh,56px\)/.test(dian3Html) && !/clamp\(14px,3\.6vw,22px\)/.test(dian3Html) && !/clamp\(13px,2\.8vh,22px\)/.test(dian3Html));
ok('dian3 名次文案仍是「第 N 名」（未被回退）', dian3Src.indexOf("rankEl.textContent = '第 ' + rank + ' 名';") > 0);
ok('dian3.html 引用 dian3.js?v>=45（回退保护）', /dian3\.js\?v=(4[5-9]|[5-9]\d)/.test(dian3Html), (dian3Html.match(/dian3\.js\?v=\d+/)||[''])[0]);
ok('sw.js 保留 V45 标记（回退保护）', swSrc.indexOf('[D3-V45-RANK-LARGER]') > 0 && /^\s*\/\/\s*\[D3-V(4[6-9]|5[0-2])/.test(swSrc));
ok('★待机记分板 #winRank 改成「第 N 名」', idxSrc.indexOf("rankEl.textContent = '第 ' + rk + ' 名';") > 0);
ok('★index.html 不再拼「云端总榜 · 第 … 名 / 500」', idxSrc.indexOf("'云端总榜 · 第 '") < 0);
ok('★index.html「没入前500强」已改「没上榜」', idxSrc.indexOf('没入前500强') < 0 && idxSrc.indexOf('您暂时没上榜') > 0);
ok('index.html 占位改「名次计算中…」', idxSrc.indexOf("rankEl.textContent = '名次计算中…'") > 0);
ok('榜题「超级舌500强」保留（那是榜名，不是名次格式）', idxSrc.indexOf('超级舌500强') > 0 || dian3Html.indexOf('超级舌500强') > 0);

// ---------- 动态 ----------
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v45verify'),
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
  const vp = (w, h, mob) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mob });
  await vp(1920, 1080, false);
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) { } };

  for (let i = 0; i < 80; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  let d3ready = false;
  for (let a = 0; a < 3 && !d3ready; a++) {
    await ev("String(window.__d3OpenPick(''))");
    for (let i = 0; i < 70; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) { d3ready = true; break; } }
  }
  if (!d3ready) { console.log('开层失败（dian3 未接管）'); try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { } process.exit(3); }

  // —— B. 纯 CSS：三档视口字号（与结算无关，最稳）——
  console.log('\n[B] 动态：三档视口的名次字号（纯 CSS 探针）');
  const fsProbe = async () => {
    const raw = await ev(`JSON.stringify((function(){
      var F=document.getElementById('d3Frame');
      if(!F||!F.contentWindow||!F.contentWindow.document) return {ok:false,fs:0};
      var D=F.contentWindow.document, r=D.getElementById('lbRank');
      if(!r) return {ok:false,fs:0};
      return {ok:true, fs:parseFloat(window.getComputedStyle(r).fontSize), txt:r.textContent, vw:window.innerWidth, vh:window.innerHeight};
    })())`);
    try { return JSON.parse(raw); } catch (e) { return { ok: false, fs: 0 }; }
  };

  await vp(1920, 1080, false); await sleep(600);
  const f1 = await fsProbe();
  console.log('   [1920×1080] ' + JSON.stringify(f1));
  ok('★大屏字号 ≈5.8vh（62.6px，旧 49.7）', f1.ok && f1.fs > 58 && f1.fs < 68, f1.fs + 'px');

  await vp(390, 844, true); await sleep(700);
  const f2 = await fsProbe();
  console.log('   [390×844]  ' + JSON.stringify(f2));
  ok('竖屏字号 ≈4.4vw（17.2px，旧 14）', f2.ok && f2.fs >= 16 && f2.fs <= 20, f2.fs + 'px');

  await vp(844, 390, true); await sleep(700);
  const f3 = await fsProbe();
  console.log('   [844×390]  ' + JSON.stringify(f3));
  ok('矮屏横屏字号 ≥15px 下限（旧 13）', f3.ok && f3.fs >= 15 && f3.fs <= 19, f3.fs + 'px');

  // —— C. 真实链路：回大屏，mock 第 2 名（零云端写入）——
  console.log('\n[C] 动态：mock 第 2 名 → 真 DOM 与截图');
  await vp(1920, 1080, false); await sleep(800);
  for (let i = 0; i < 60; i++) { if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; await sleep(300); }

  const SID = 'V45TESTSID';
  const mk = await ev(`(function(){
    var W=document.getElementById('d3Frame').contentWindow;
    W.fetch=function(url,opt){
      var mk2=function(o){return Promise.resolve({ok:true,status:200,json:function(){return Promise.resolve(o);}});};
      var b={}; try{b=JSON.parse((opt&&opt.body)||'{}');}catch(e){}
      if(b.action==='leaderboard_submit') return mk2({ok:true,rank:2});
      if(b.action==='leaderboard_top'){
        var top=[];
        for(var i=0;i<40;i++) top.push({name:'玩家'+(i+1),total:9200-i*100,pkey:'r'+i,avatarUrl:''});
        top[1]={name:'本机验收号',total:9100,pkey:'r1',lastSessionId:'${SID}',avatarUrl:''};
        return mk2({ok:true,top:top,me:{pkey:'r1',rank:2,total:9100}});
      }
      return mk2({ok:true});
    };
    return 'mocked';
  })()`);
  ok('fetch 已替换为 mock（零云端写入）', mk === 'mocked', mk);

  const M2 = `JSON.stringify((function(){
    var F=document.getElementById('d3Frame'), W=F.contentWindow, D=W.document;
    var r=D.getElementById('lbRank'), b=D.getElementById('lbBoard');
    if(!r||!b) return {ok:false};
    var rr=r.getBoundingClientRect();
    return {ok:true, txt:r.textContent, fs:parseFloat(window.getComputedStyle(r).fontSize),
      w:Math.round(rr.width), bw:Math.round(b.getBoundingClientRect().width),
      over:!(rr.right<=window.innerWidth+1 && rr.left>=-1),
      rows:(D.getElementById('lbList')||{children:[]}).children.length,
      boardIn:!!(W.__dian3.resultState&&W.__dian3.resultState().boardIn),
      modalOut:!!(W.__dian3.resultState&&W.__dian3.resultState().modalOut) };})())`;
  const ms = async () => { const raw = await ev(M2); try { return JSON.parse(raw); } catch (e) { return { ok: false }; } };

  await ev("(function(){try{document.getElementById('d3Frame').contentWindow.__dian3.resultDemo(4200,2800,'" + SID + "');}catch(e){}return 1;})()");
  // 等「榜已上场」再取数与截图（本页 resultDemo 后约 2.7s 会被收掉，别多等）
  let A = null;
  for (let i = 0; i < 18; i++) {
    await sleep(130);
    const s = await ms();
    if (s.ok && s.boardIn && /第\s*\d+\s*名/.test(s.txt || '')) { A = s; break; }
    if (!A && s.ok && /第\s*\d+\s*名/.test(s.txt || '')) A = s;
  }
  if (!A) A = await ms();
  console.log('   [结算态] ' + JSON.stringify(A));
  ok('★名次行 = 「第 2 名」', A.ok && A.txt === '第 2 名', A.txt);
  ok('★名次行不含「云端总榜」/「500」', !/云端总榜|500/.test(A.txt || ''), A.txt);
  ok('★大屏实际字号 ≈62.6px', A.ok && A.fs > 58 && A.fs < 68, A.fs + 'px');
  ok('名次不超榜宽', A.ok && A.w <= A.bw, A.ok ? A.w + '/' + A.bw : '-');
  ok('榜照常建出（40 行 mock）', A.ok && A.rows === 40, A.ok ? A.rows : '-');
  await sleep(500); await shot('v45_big.png');   // 榜上场后再等半秒，彩带已起

  console.log('\n=== V45 VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  try { ch.kill(); } catch (e) { } try { SRV.close(); } catch (e) { }
  process.exit(fail === 0 ? 0 : 1);
})();

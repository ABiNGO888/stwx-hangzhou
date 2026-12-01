// v43 验收（2026-11-30 用户）：「测试完九龙救白蛇以后，右卡没变灰、没有绿勾『已过关』」
//   两条修法：
//   ① 九龙 win/lose 消息丢了也有收尾看门狗（盯 phase=won/lost 连续 4 拍 → 补一次 onLevelDone）；
//   ② 回选关页的兜底结算 30s→90s（30 秒太短，玩家还没选另一边就被结算回待机，
//      现场再看只剩全新选关页 → 看起来像「灰卡没生效」）。
// 用法：node _verify_v43.js → 期望「=== V43 VERIFY PASS (n/n) ===」，退出码 0
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9492, WEB = 8992;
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
const jlSrc = fs.readFileSync(path.join(DIR, 'jiulong.html'), 'utf8');

console.log('\n[A] 静态：看门狗 + 兜底时长 + 缓存键');
ok('看门狗 startL4Watch/stopL4Watch 已定义', /function startL4Watch\(\)/.test(dian3Src) && /function stopL4Watch\(\)/.test(dian3Src));
ok('看门狗盯 won/lost 并连续 4 拍才收尾', /ph !== 'won' && ph !== 'lost'/.test(dian3Src) && /l4EndHits < 4/.test(dian3Src));
ok('看门狗补发的是 onLevelDone(\'l4\', …)', /onLevelDone\('l4', sc, ph === 'won'\)/.test(dian3Src));
ok('enterL4 里启动看门狗', /function enterL4[\s\S]{0,1400}startL4Watch\(\)/.test(dian3Src));
ok('onLevelDone 里停看门狗（防双记）', /function onLevelDone[\s\S]{0,300}stopL4Watch\(\)/.test(dian3Src));
ok('backToPick / showResult / backToIdle 三处都停', (function () {
  const blocks = ['backToPick', 'showResult', 'backToIdle'].map(n => {
    const i = dian3Src.indexOf('function ' + n + '(');
    return dian3Src.slice(i, i + 1600);
  });
  return blocks.every(b => /stopL4Watch\(\)/.test(b));
})());
ok('兜底结算时长 = 90 秒', /PICK_IDLE_SEC = 90/.test(dian3Src));
ok('九龙缓存键带 jv=（48MB 单文件必须破缓存，v52 起为 jv=52bgmvol）', /jv=\d+\w+/.test(dian3Src) && !/jv=43skill/.test(dian3Src), (dian3Src.match(/jv=[0-9a-z]+/)||[''])[0]);
ok('dian3.html 引用 dian3.js?v>=43（v43 修法未被回退）', (function(){var m=/dian3\.js\?v=(\d+)/.exec(dian3Html);return !!m && Number(m[1])>=43;})());
ok('sw.js 保留 V43 标记（v44 起不是首行）', /\[D3-V43-PICKIDLE90-L4WATCH\]/.test(swSrc));
ok('【美宝】SKILL_LINES 台词已登记', jlSrc.indexOf("SKILL_LINES={5:'蝴蝶结扶好别乱了'}") > 0);
ok('【美宝】大招喊叫走 5_hit', jlSrc.indexOf("SKILL_SHOUT_STAGE={7:'hit',5:'hit'}") > 0);

// ---------- 动态 ----------
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v43verify'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 420000);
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
  for (let i = 0; i < 90; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }

  const PG = "(function(){var W=document.getElementById('d3Frame').contentWindow;var pg=W.__dian3.progress();var st=W.__dian3.state();var D=W.document;return JSON.stringify({active:st.active,order:st.order,idx:st.idx,pick:pg.pickShown,title:pg.title,hint:pg.hint,count:pg.pickCountText,sess:pg.sess,cR:pg.cardR});})()";
  const p = async () => { const raw = await ev(PG); try { return JSON.parse(raw); } catch (e) { return null; } };

  console.log('\n[B] 动态：九龙通关但 win 消息被吞 → 看门狗必须把右卡收成「已过关」');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('R');return 1;})()");
  for (let i = 0; i < 80; i++) { await sleep(400); const s = await p(); if (s && s.active) break; }
  // 等穿越影片播完、九龙真正上台
  for (let i = 0; i < 60; i++) {
    const pf = await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;return D.getElementById('preloadFrame').className;})()");
    if (/show/.test(String(pf))) break;
    await sleep(500);
  }
  await sleep(2000);
  ok('九龙已上台（preloadFrame show）', /show/.test(String(await ev("(function(){var D=document.getElementById('d3Frame').contentWindow.document;return D.getElementById('preloadFrame').className;})()"))));
  // ★ 把九龙 → 外壳的 postMessage 全部掐掉，模拟「win 消息丢了」
  const blocked = await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow;var pf=w.document.getElementById('preloadFrame').contentWindow;w.__origPost=w.postMessage;pf.parent.postMessage=function(){};return 'blocked';}catch(e){return 'ERR:'+e.message;}})()");
  ok('已屏蔽九龙发给外壳的消息（模拟丢消息）', blocked === 'blocked', blocked);
  console.log('  finish = ' + await ev("(function(){try{var w=document.getElementById('d3Frame').contentWindow.document.getElementById('preloadFrame').contentWindow;w.JiulongGame.finish(true);return 'finish';}catch(e){return 'ERR:'+e.message;}})()"));

  let back = null;
  for (let i = 0; i < 90; i++) { await sleep(400); const s = await p(); if (s && !s.active && s.pick !== 'none') { back = s; break; } }
  ok('★看门狗把玩家带回选关页（不再吊在九龙结果页）', !!back, back && { active: back.active, pick: back.pick });
  if (back) {
    ok('★右卡已 done=true（灰卡）', back.cR && back.cR.done === true, back.cR && back.cR.done);
    ok('★右卡叠了绿勾遮罩', back.cR && back.cR.maskDisplay === 'flex', back.cR && back.cR.maskDisplay);
    ok('★右卡文案 = 已过关', back.cR && back.cR.label === '已过关', back.cR && back.cR.label);
    ok('★右卡首页图已灰化', back.cR && /grayscale/.test(String(back.cR.homeFilter)), back.cR && back.cR.homeFilter);
    ok('会话里记到 l4 完成', back.sess && back.sess.done && back.sess.done.l4 === true, back.sess);
    ok('标题切成「已过关 · 请选择另一关」', /已过关/.test(String(back.title)), back.title);
    await shot('v43_pick_l4done.png');
  }

  console.log('\n[C] 动态：兜底结算倒计时从 90 起（不再 30 秒就把人送去结算）');
  const c1 = await p();
  ok('选关页出现兜底倒计时', /秒后按已得分结算上榜/.test(String(c1 && c1.count)), c1 && c1.count);
  const n1 = Number((String((c1 && c1.count) || '').match(/(\d+)/) || [0, 0])[1]);
  ok('★倒计时起始 ≈90 秒', n1 >= 84 && n1 <= 90, n1);
  await sleep(2200);
  const c2 = await p();
  const n2 = Number((String((c2 && c2.count) || '').match(/(\d+)/) || [0, 0])[1]);
  ok('倒计时在正常走（2 秒后少 2 左右）', n1 - n2 >= 1 && n1 - n2 <= 4, { n1, n2 });

  ch.kill(); try { SRV.close(); } catch (e) { }
  console.log('');
  if (fail === 0) { console.log('=== V43 VERIFY PASS (' + pass + '/' + (pass + fail) + ') ==='); process.exit(0); }
  console.log('=== V43 VERIFY FAIL (' + pass + '/' + (pass + fail) + ')，' + fail + ' 项不达标 ===');
  process.exit(1);
})();

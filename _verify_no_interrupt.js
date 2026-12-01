/* 「正在玩的用户不可中断」验收（本地 8903）：
   模拟发新版（SW_UPDATED / controllerchange）时——
   1) 选关页正在闯关 → 绝不重载，对局继续
   2) 结算页 + 500 强榜停在屏上 → 也不重载
   3) 回到选关页空闲 → 才自动重载拿到新版本
   4) 待机页「已扫码确认、正在交接进选关页」→ 不重载
   用 Page.addScriptToEvaluateOnNewDocument 统计真实导航次数（sessionStorage.__loads）。 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT_HTTP = 8903;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav' };

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('PASS ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL ' + label + (extra ? ' | ' + extra : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(d);
  });
});

async function open(port, profile, url, match) {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + port, '--user-data-dir=' + path.join(DIR, profile),
    '--window-size=1600,900', url], { stdio: 'ignore' });
  const gj = p => new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.includes(match));
      if (pg) {
        const ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        // 每次真实导航都把计数器 +1（跨 reload 保留）
        await send('Page.addScriptToEvaluateOnNewDocument', {
          source: "try{sessionStorage.setItem('__loads',String((+(sessionStorage.getItem('__loads')||0))+1));}catch(e){}"
        });
        await send('Page.reload', { ignoreCache: false });
        await sleep(1500);
        return { ch, ws, send, ev };
      }
    } catch (e) {}
    await sleep(250);
  }
  throw new Error('attach timeout ' + port);
}

(async () => {
  await new Promise(r => srv.listen(PORT_HTTP, r));

  // ================= 第一部分：选关页正在闯关 =================
  console.log('--- 选关页 dian3.html ---');
  const d3 = await open(9411, 'cdp_ni_d3', 'http://127.0.0.1:8903/dian3.html?nosw=1&sid=nitest', 'dian3.html');
  await sleep(4000);
  const loads0 = Number(await d3.ev("sessionStorage.getItem('__loads')||0"));
  ok(loads0 === 1, '初始加载计数=1', 'loads=' + loads0);

  // 开局（左卡＝前三关→九龙）
  await d3.ev("(function(){window.__dian3.setAngle(-20);window.__dian3.choose('L');return 1})()");
  await sleep(2500);
  const busy1 = await d3.ev("window.__d3SwBusy()");
  const active1 = await d3.ev("window.__dian3.state().active");
  ok(busy1 === true && active1 === true, '对局进行中 → busy=true', 'busy=' + busy1 + ' active=' + active1);

  // 模拟发新版
  await d3.ev("window.__d3SwMaybeReload('SW_UPDATED')");
  await sleep(7000);
  const loads1 = Number(await d3.ev("sessionStorage.getItem('__loads')||0"));
  const active2 = await d3.ev("window.__dian3.state().active");
  ok(loads1 === 1, '对局中收到新版本 → 不重载（对局不中断）', 'loads=' + loads1);
  ok(active2 === true, '对局状态仍在进行', 'active=' + active2);
  ok(await d3.ev("window.__dian3.state().idx") === 0, '仍在第 1 关');

  // 打完两关 → 结算页
  await d3.ev("(function(){window.__dian3.forceDone('pre',500,true);return 1})()");
  await sleep(1500);
  await d3.ev("(function(){window.__dian3.forceDone('l4',700,true);return 1})()");
  await sleep(2500);
  const resultShown = await d3.ev("(function(){var r=document.getElementById('result');return r?getComputedStyle(r).display!=='none':false})()");
  const busy2 = await d3.ev("window.__d3SwBusy()");
  ok(resultShown === true && busy2 === true, '结算页在屏上 → busy=true', 'shown=' + resultShown + ' busy=' + busy2);

  await d3.ev("window.__d3SwMaybeReload('SW_UPDATED')");
  await sleep(7000);
  const loads2 = Number(await d3.ev("sessionStorage.getItem('__loads')||0"));
  ok(loads2 === 1, '结算/500强榜停留时 → 仍不重载', 'loads=' + loads2);

  // 点「再玩一次」回到选关页 → 空闲 → 该刷了
  await d3.ev("(function(){document.getElementById('againBtn').click();return 1})()");
  await sleep(1000);
  const busy3 = await d3.ev("window.__d3SwBusy()");
  ok(busy3 === false, '回到选关页 → busy=false');
  await sleep(8000);
  const loads3 = Number(await d3.ev("sessionStorage.getItem('__loads')||0"));
  ok(loads3 === 2, '空闲后自动重载拿到新版本', 'loads=' + loads3);
  d3.ws.close(); d3.ch.kill();

  // ================= 第二部分：待机页扫码交接中 =================
  console.log('--- 待机页 index.html ---');
  const st = await open(9412, 'cdp_ni_st', 'http://127.0.0.1:8903/index.html?nosw=1', 'index.html');
  await sleep(5000);
  const sl0 = Number(await st.ev("sessionStorage.getItem('__loads')||0"));
  ok(sl0 === 1, '初始加载计数=1', 'loads=' + sl0);

  // 模拟「顾客已扫码确认、正在交接进选关页」
  await st.ev("(function(){window.__kioskSessionId='NITEST_SID';return 1})()");
  ok(await st.ev("window.__swBusy()") === true, '扫码确认交接中 → busy=true');
  await st.ev("window.__swReloadIfIdle('SW_UPDATED')");
  await sleep(7000);
  const sl1 = Number(await st.ev("sessionStorage.getItem('__loads')||0"));
  ok(sl1 === 1, '交接中收到新版本 → 不重载（不打断顾客扫码）', 'loads=' + sl1);

  // 交接完成（会话清空）→ 空闲 → 该刷了
  await st.ev("(function(){window.__kioskSessionId='';return 1})()");
  ok(await st.ev("window.__swBusy()") === false, '交接完成 → busy=false');
  await st.ev("window.__swReloadIfIdle('SW_UPDATED')");
  await sleep(6000);
  const sl2 = Number(await st.ev("sessionStorage.getItem('__loads')||0"));
  ok(sl2 === 2, '空闲后自动重载', 'loads=' + sl2);
  st.ws.close(); st.ch.kill();

  srv.close();
  console.log('\n=== ' + pass + '/' + (pass + fail) + ' ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); try { srv.close(); } catch (x) {} process.exit(2); });

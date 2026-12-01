// v8 端到端：待机 → 弹层选关 → 两关串联 → 结算总分 → 500强榜 → 返回待机
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9396;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:8901/index.html?nosw=1&kiosk=hz01';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v8e2e'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('8901') >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await new Promise(r => setTimeout(r, 10000));

  // 打开弹层
  await ev(`(function(){ window.__kioskSessionAuthorized=true; window.__kioskSessionId='e2e_sid'; window.__kioskAfterQrClosed(0); return 1; })()`);
  await new Promise(r => setTimeout(r, 5000));
  let open = await ev(`document.getElementById('d3Layer').classList.contains('on')`);
  ok(open === true, '待机页上弹出选关层');

  // 选右卡（九龙优先）→ 检查顺序 l4,pre
  await ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; F.__dian3.setAngle(30); return 1; })()`);
  await ev(`window.__d3Press()`);
  await new Promise(r => setTimeout(r, 2000));
  let st = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  // [v27] 一张卡 = 一关：选右卡只跑九龙
  ok(st.active === true && st.order.join(',') === 'l4', '阿蜥碰右卡→空格→进入九龙', st.order.join(','));

  // 第一关（九龙）结束 → 回选择画面（右卡标已过关），不再自动连打前三关
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.__dian3.forceDone('l4',900,true);return 1;})()`);
  await new Promise(r => setTimeout(r, 1800));
  st = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  const pg1 = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.progress());})()`));
  ok(st.scores.l4 === 900 && pg1.pickShown === true, '九龙 900 分已记账并回到选择画面', 'pick=' + pg1.pickShown);
  ok(pg1.cardR.done === true && pg1.cardL.done === false, '右卡已过关变灰，只能选左卡');

  // 第二关（前三关）：点左卡进关 → 结束 → 结算
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('cardL').click();return 1;})()`);
  await new Promise(r => setTimeout(r, 2600));
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.__dian3.forceDone('pre',1001,true);return 1;})()`);
  await new Promise(r => setTimeout(r, 3500));
  let res = JSON.parse(await ev(`(function(){
    var F=document.getElementById('d3Frame').contentWindow, D=F.document;
    var r=D.getElementById('result');
    return JSON.stringify({
      shown:getComputedStyle(r).display!=='none',
      total:D.getElementById('grandTotal').textContent,
      rows:D.getElementById('resultRows').innerText.replace(/\\s+/g,' ').trim(),
      lbTitle:(D.querySelector('#lbBoard #lbTitle')||{}).textContent||'',
      lbRank:D.getElementById('lbRank').textContent,
      lbRows:D.querySelectorAll('#lbList .lbr').length
    });
  })()`));
  ok(res.shown === true, '两关都结束后进入结算页');
  ok(res.total === '1901', '总分 = 900 + 1001 直接相加', res.total);
  ok(/九龙救白蛇/.test(res.rows) && /前三关/.test(res.rows), '计分板列出两关明细', res.rows);
  ok(/500强/.test(res.lbTitle), '结算页带 500 强排行榜面板', res.lbTitle);
  ok(res.lbRank.length > 0, '名次栏有结果文案', res.lbRank);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v8_result.png'), Buffer.from(shot.result.data, 'base64'));

  // 返回待机
  await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow; return F.document.getElementById('backIdleBtn') ? (F.document.getElementById('backIdleBtn').click(),1):0; })()`);
  await new Promise(r => setTimeout(r, 3000));
  const back = JSON.parse(await ev(`(function(){
    var L=document.getElementById('d3Layer'), g=document.getElementById('gate');
    return JSON.stringify({open:L.classList.contains('on'), gate:g?getComputedStyle(g).display:'no'});
  })()`));
  ok(back.open === false, '结算页「返回待机画面」关掉弹层');
  ok(back.gate !== 'none', '回到店2.0 待机画面');

  console.log('\n=== ' + pass + ' pass / ' + fail + ' fail ===');
  clearTimeout(timer); ws.close(); ch.kill();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

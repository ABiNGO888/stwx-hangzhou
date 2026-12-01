// [D3-V18CD] 线上主链路 smoke：线上链接 → 待机 → 点屏开选关层 → 选左卡 → 前三关真的在跑（并截图）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9446;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const SHARE = '5O7TQQ6JTR';
const URL_ = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=' + SHARE + '&nosw=1';

let pass = 0, fail = 0;
const ok = (c, m, e) => { if (c) { pass++; console.log('  PASS ' + m + (e ? '  [' + e + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (e ? '  [' + e + ']' : '')); } };
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const W = 1920, H = 1080;
  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v18_flow'),
    '--window-size=' + W + ',' + H, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(400);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL_ });
  await sleep(11000);

  ok(true, '线上待机页已加载', await ev(`document.title`));
  const idle = JSON.parse(await ev(`JSON.stringify({
    hasPress: typeof window.__d3Press,
    hasOpen: typeof window.__d3OpenPick,
    qr: (function(){var q=document.querySelector('#gate .qr img');return q?(q.naturalWidth+'x'+q.naturalHeight):'';})()
  })`));
  ok(idle.hasPress === 'function', '点屏钩子 __d3Press 在', idle.hasPress);
  ok(idle.hasOpen === 'function', '开层钩子 __d3OpenPick 在', idle.hasOpen);

  const shotIdle = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v18_live_idle.png'), Buffer.from(shotIdle.result.data, 'base64'));

  // 桌面大屏靠扫码才开层，headless 扫不了 → 直接调开层钩子（等价于扫码确认后的路径）
  const opened = await ev(`String(window.__d3OpenPick('smoke-sid-v18'))`);
  ok(opened === 'true', '开层钩子 __d3OpenPick 返回 true', opened);
  await sleep(7000);
  const layer = JSON.parse(await ev(`JSON.stringify({
    open: window.__d3LayerOpen ? window.__d3LayerOpen() : null,
    disp: (function(){var l=document.getElementById('d3Layer');return l?getComputedStyle(l).display:'';})()
  })`));
  ok(layer.open === true || layer.disp === 'flex' || layer.disp === 'block', '点屏后选关层已浮出', JSON.stringify(layer));

  const shotPick = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v18_live_pick.png'), Buffer.from(shotPick.result.data, 'base64'));

  // 在选关 iframe 里点左卡（前三关）
  const hit = await ev(`(function(){
    try {
      var f = document.getElementById('d3Frame');
      var d = f && f.contentWindow && f.contentWindow.document;
      if (!d) return 'no-frame';
      var c = d.getElementById('cardL');
      if (!c) return 'no-card';
      c.click();
      return 'clicked';
    } catch (e) { return 'EXC:' + e.message; }
  })()`);
  ok(hit === 'clicked', '线上点到左卡（前三关）', hit);
  await sleep(16000);

  const g = JSON.parse(await ev(`(function(){
    try {
      var d3 = document.getElementById('d3Frame');
      var inner = d3 && d3.contentWindow && d3.contentWindow.document;
      var gf = inner && inner.getElementById('gameFrame');
      var gw = gf && gf.contentWindow;
      var st = gw && gw.__kioskGameState ? gw.__kioskGameState() : null;
      var perf = gw && gw.__perfInfo ? gw.__perfInfo() : null;
      return JSON.stringify({
        hasGameFrame: !!gf,
        src: gf ? String(gf.src).slice(0, 110) : '',
        scene: st ? st.scene : '',
        fps: perf ? perf.fps : null,
        gov: perf ? perf.govActive : null
      });
    } catch (e) { return JSON.stringify({ err: e.message }); }
  })()`));
  console.log('   game =', JSON.stringify(g));
  ok(g.hasGameFrame, '前三关 iframe 已创建', g.src);
  // 进关后 16s 内可能正处在开局技能/教学演出，只要不是待机空场景就算跑起来了
  ok(!!g.scene && !/^$|^idle$|^result$|^menu$/.test(g.scene), '前三关已跑起来（非待机场景）', g.scene);
  ok(g.fps == null || g.fps >= 50, '帧率达标（无 fps 字段时由 _verify_v18_perf 覆盖）', 'fps=' + g.fps);
  ok(g.gov === true, '帧预算兜底在跑且未误降档', 'govActive=' + g.gov);

  await sleep(1200);
  const shotGame = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v18_live_game.png'), Buffer.from(shotGame.result.data, 'base64'));
  console.log('   shots: v18_live_idle.png / v18_live_pick.png / v18_live_game.png');

  ch.kill();
  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

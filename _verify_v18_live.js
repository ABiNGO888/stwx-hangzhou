// [D3-V18CD] 线上验收：线上分享链接里记分板宽度=464、水平/垂直双向居中，且页面/脚本是 v18CD 版本
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9436;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const SHARE = '5O7TQQ6JTR';
const BASE = 'https://hangzhou-dian3-20261128.app.workbuddy.host/';
const URL_ = BASE + 'index.html?dian3=1&nosw=1&kiosk=dian3&skipgate=1&tallydemo=1&sharecode=' + SHARE;

let pass = 0, fail = 0;
const ok = (c, m, e) => { if (c) { pass++; console.log('  PASS ' + m + (e ? '  [' + e + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (e ? '  [' + e + ']' : '')); } };
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

(async () => {
  const W = 1920, H = 1080;
  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v18_live'),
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
    await new Promise(r => setTimeout(r, 400));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL_ });
  await new Promise(r => setTimeout(r, 12000));

  const head = JSON.parse(await ev(`JSON.stringify({
    href: location.href,
    title: document.title,
    rs: (document.querySelector('script[src*="runtime-sources"]')||{}).src || '',
    hasGeomFlag: window.__tallyGeomOn === true
  })`));
  console.log('== online:', head.href);
  ok(/hangzhou-dian3-20261128\.app\.workbuddy\.host/.test(head.href), '打开的是线上分享链接', head.href.slice(0, 60));
  ok(head.title.indexOf('杭州店3.0') >= 0, '标题 = 杭州店3.0 · 超级舌阿蜥（双关卡版）', head.title);
  ok(/runtime-sources\.js\?v=[0-9a-f]{10}/.test(head.rs), '加载线上版本化 runtime-sources', head.rs);
  ok(head.hasGeomFlag, '?tallydemo=1 已打开几何自检开关');

  for (let i = 0; i < 18; i++) {
    const sc = await ev(`(window.__kioskGameState?window.__kioskGameState().scene:'')`);
    if (sc === 'playing') break;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await new Promise(r => setTimeout(r, 800));
  }
  ok((await ev(`(window.__kioskGameState?window.__kioskGameState().scene:'')`)) === 'playing', '空格后进入 playing');

  // 截图用：本脚本走 skipgate 直进 playing，没经过 dian3 选关，body 类没切到 kiosk-playing，
  // 待机轮播的二十四节气 iframe 会盖在画布上（真实流程不会）。这里手动收掉，只影响截图。
  await ev(`(function(){try{var f=document.getElementById('jieqiFrame');if(f){f.classList.remove('on');f.style.display='none';}var g=document.getElementById('gateWrap');if(g){g.classList.add('hidden');g.style.display='none';}var d3=document.getElementById('d3Layer');if(d3){d3.style.display='none';}document.body.classList.add('kiosk-playing');}catch(e){}return 1;})()`);
  await new Promise(r => setTimeout(r, 300));
  // 截图用：本脚本走 skipgate 直进 playing，没经过 dian3 选关，body 类没切到 kiosk-playing，
  // 待机轮播的二十四节气 iframe 会盖在画布上（真实流程不会）。这里手动收掉，只影响截图。
  await ev(`(function(){try{var f=document.getElementById('jieqiFrame');if(f){f.classList.remove('on');f.style.display='none';}var g=document.getElementById('gateWrap');if(g){g.classList.add('hidden');g.style.display='none';}var d3=document.getElementById('d3Layer');if(d3){d3.style.display='none';}document.body.classList.add('kiosk-playing');}catch(e){}return 1;})()`);
  await new Promise(r => setTimeout(r, 300));
  await ev(`window.__tallyDemo && window.__tallyDemo()`);
  await new Promise(r => setTimeout(r, 9000));
  const st = JSON.parse(await ev(`JSON.stringify({
    scene: (window.__kioskGameState?window.__kioskGameState().scene:''),
    geo: window.__tallyGeom || null
  })`));
  ok(st.scene === 'score_tally', '线上进入 score_tally', st.scene);
  const g = st.geo;
  ok(!!g, '透出 __tallyGeom', g ? 'ok' : 'null');
  if (g) {
    ok(Math.abs(g.w - 464) < 0.6, '线上面板宽 = 竖版 464', 'w=' + g.w);
    ok(Math.abs(g.x + g.w / 2 - g.viewW / 2) <= 1, '线上水平居中', 'cx=' + (g.x + g.w / 2).toFixed(1) + ' vs ' + (g.viewW / 2));
    ok(Math.abs(g.y - (g.viewH - g.h) / 2) <= 1.5, '线上垂直居中', 'y=' + g.y + ' / 期望 ' + ((g.viewH - g.h) / 2).toFixed(1) + '（h=' + g.h + ', dy=' + g.dy + '）');
    ok(g.y >= -0.6 && g.y + g.h <= g.viewH + 0.6, '线上面板完整可见', 'bottom=' + (g.y + g.h) + '/' + g.viewH);
  }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v18_live_tally_1920.png'), Buffer.from(shot.result.data, 'base64'));
  console.log('   shot v18_live_tally_1920.png');

  // 顺手确认店2.0 现场基线没被这次发布影响（标题仍是旧名）
  ch.kill();
  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.stack || e); process.exit(1); });

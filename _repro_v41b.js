// 复现 v41：真实打完前三关（连续三关，每关有起手闸门）→ 回选关层 → 按按钮能否进入九龙
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9473, WEB = 8973;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hz01&nosw=1&kioskdebug=1';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

const SRV = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  fs.readFile(f, (e, b) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': M[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(b);
  });
});
SRV.listen(WEB, '127.0.0.1');

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v41b'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { console.log('\nTIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 400000);

  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => {
          const o = JSON.parse(m);
          if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
          else if (o.method === 'Runtime.exceptionThrown') {
            const d = o.params.exceptionDetails || {};
            console.log('  [EXC] ' + ((d.exception && d.exception.description) || d.text));
          } else if (o.method === 'Runtime.consoleAPICalled' && o.params.type === 'error') {
            console.log('  [ERR] ' + o.params.args.map(a => a.value || a.description || '').join(' '));
          }
        });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); try { SRV.close(); } catch (e) {} process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  const shot = async n => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); } catch (e) {} };

  for (let i = 0; i < 60; i++) { await sleep(400); if ((await ev('typeof window.__d3OpenPick')) === 'function') break; }
  await ev("String(window.__d3OpenPick(''))");
  for (let i = 0; i < 60; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }

  const ST = `JSON.stringify((function(){
    var F=document.getElementById('d3Frame'), W=F.contentWindow, D=W.document;
    var s=W.__dian3.state(), g=W.__dian3.state?null:null;
    var st={order:s.order,idx:s.idx,active:s.active};
    try{ var gs=W.__dian3.gameState(); st.pickShown=gs.pickShown; st.doneL=gs.cardL.done; st.doneR=gs.cardR.done;
         st.hint=gs.hint; st.hintLock=gs.hintLock; st.pickCountText=gs.pickCountText; st.pickIdleLeft=gs.pickIdleLeft;}catch(e){ st.geErr=String(e.message||e); }
    // 游戏 iframe 状态
    var G=D.getElementById('gameFrame'), GW=G?G.contentWindow:null;
    try{ var rs=GW&&GW.__kioskRunState?GW.__kioskRunState():null; if(rs){ st.round=rs.round; st.active2=!!rs.active; st.waitStart=!!rs.waitStart; } }catch(e){}
    // 焦点在哪
    st.focusTop = (document.hasFocus&&document.hasFocus());
    st.actEl = (document.activeElement? (document.activeElement.tagName+'#'+(document.activeElement.id||'')) : '');
    st.innerActive = (D.activeElement? (D.activeElement.tagName+'#'+(D.activeElement.id||'')) : '');
    return st;})())`;
  const st = async () => JSON.parse(await ev(ST));
  const pressInFrame = () => ev(`(function(){var W=document.getElementById('d3Frame').contentWindow;
     W.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',keyCode:32,which:32,bubbles:true,cancelable:true}));return 1;})()`);
  const pressTop = () => ev(`(function(){window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',keyCode:32,which:32,bubbles:true,cancelable:true}));return 1;})()`);
  const pressGameFrame = () => ev(`(function(){var F=document.getElementById('d3Frame').contentWindow.document;var G=F.getElementById('gameFrame');
     if(!G||!G.contentWindow) return 'nogame'; G.contentWindow.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',keyCode:32,which:32,bubbles:true,cancelable:true}));return 'ok';})()`);

  console.log('[1] 选左卡');
  await ev("(function(){document.getElementById('d3Frame').contentWindow.__dian3.choose('L');return 1;})()");

  // 连续推进：轮询 waitStart → 往游戏 iframe 派发空格（模拟现场焦点在游戏内）
  console.log('[2] 反复「空格推进」直到回到选关层（最多 24 次）');
  let backAt = 0, lastRound = -1;
  for (let i = 0; i < 24; i++) {
    await sleep(1800);
    const s = await st();
    if (s.round !== lastRound) { console.log('   round=' + s.round + ' waitStart=' + s.waitStart + ' active=' + s.active + ' order=' + JSON.stringify(s.order)); lastRound = s.round; }
    if (!s.active && s.pickShown) { backAt = i; break; }
    // 通关本关（第一关：真实路径用 debug 直接进结算）
    if (s.waitStart) { await pressGameFrame(); await sleep(300); }
    const r = await ev("(function(){var F=document.getElementById('d3Frame').contentWindow.document;var G=F.getElementById('gameFrame');var W=G.contentWindow;if(!W.__kioskDebugClear) return 'nodebug';return String(W.__kioskDebugClear(1200));})()");
    if (r !== 'nodbg') { /* 已推进 */ }
    // 记分板/推进再按一下
    await sleep(500);
    await pressGameFrame();
  }
  const back = await st();
  console.log('   回选关后: ' + JSON.stringify(back));
  await shot('v41b_back.png');

  console.log('[3] 焦点在前三关 iframe 时按空格（现场常见）');
  await pressGameFrame(); await sleep(800);
  console.log('   ' + JSON.stringify(await st()));

  console.log('[4] 顶层按空格');
  await pressTop(); await sleep(1800);
  const a4 = await st();
  console.log('   ' + JSON.stringify(a4));
  console.log('   => 是否进入九龙: ' + (JSON.stringify(a4.order) === '["l4"]' ? 'YES' : 'NO'));

  console.log('[5] d3Frame 内按空格');
  await pressInFrame(); await sleep(1500);
  const a5 = await st();
  console.log('   ' + JSON.stringify(a5));
  console.log('   => 是否进入九龙: ' + (JSON.stringify(a5.order) === '["l4"]' ? 'YES' : 'NO'));

  await shot('v41b_after.png');
  console.log('\nDONE');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

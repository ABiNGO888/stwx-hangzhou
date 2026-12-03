// 线上诊断 v49：九龙抽中者出场时配音是否真的在播（含 base64 音频解码）。
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const PORT = 9512;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const prof = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/_deploy_hangzhou_dian3_landscape_20261129/cdp_diag49live';
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await gj('/json/version'); break; } catch (e) { await sleep(200); } }
  const tabs = await gj('/json/list');
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise(r => ws.on('open', r));
  let id = 0; const waiters = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; waiters.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Page.enable'); await send('Runtime.enable');
  const U = 'https://hangzhou-dian3-20261128.app.workbuddy.host/jiulong.html?dian3=1&nosw=1&embed=1&l4fill=1&jv=48pick3&sharecode=5O7TQQ6JTR';
  console.log('navigating...');
  await send('Page.navigate', { url: U });
  let ready = false;
  for (let i = 0; i < 900; i++) { await sleep(400); if (await ev('!!(window.JiulongGame&&window.JiulongGame.debugVoice)') === true) { ready = true; break; } }
  console.log('ready=' + ready);
  if (!ready) { console.log('ABORT'); process.exit(1); }
  await ev('(function(){try{window.JiulongGame.start();}catch(e){}return 1;})()');
  for (let i = 0; i < 100; i++) { await ev('window.JiulongGame.advanceCinemaSkip();1'); await sleep(150); const ph = await ev("String((window.JiulongGame.debugDialogue()||{}).phase)"); if (ph === 'select') break; }
  const st = JSON.parse(await ev('JSON.stringify(window.JiulongGame.getState())'));
  const p3 = (st.voice && st.voice.enterVoices) || [];
  console.log('线上 PICK3=' + JSON.stringify(p3));
  const target = p3.find(i => i !== 8);
  if (target === undefined) { console.log('only 蛋宝, abort'); process.exit(0); }
  await ev('window.JiulongGame.debugForcePick(' + target + ');1');
  await sleep(180);
  await ev('window.JiulongGame.down();1');
  for (const ms of [120, 400, 900, 1600]) {
    await sleep(ms === 120 ? 120 : 300);
    const raw = await ev('JSON.stringify({v:window.JiulongGame.debugVoice(),d:window.JiulongGame.debugDialogue(),b:document.getElementById("role-bubble")?document.getElementById("role-bubble").innerText.replace(/\\s+/g," ").slice(0,70):""})');
    console.log('  +' + ms + 'ms ' + raw);
  }
  try { ch.kill(); } catch (e) { } process.exit(0);
})().catch(e => { console.error('EXC', e); process.exit(1); });

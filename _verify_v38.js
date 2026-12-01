// v38 验收：恢复登场漫画框+配音（同帧）、背景放大平滑；大招阶段仍安静
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9441, WEB = 8941;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/jiulong.html?dian3=1&nosw=1&embed=1&l4fill=1&jv=38enter';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) {
      const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return;
    }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  // ---- 静态 ----
  const html = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
  const d3 = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
  const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
  const jl = fs.readFileSync(path.join(DIR, 'jiulong.html'), 'utf8');
  ok(/dian3\.js\?v=(38|3[9-9]|[4-9]\d)/.test(html), 'dian3.html 引用 dian3.js?v>=38');
  ok(sw.indexOf('[D3-V38-ENTER-VOICE-BG-SMOOTH]') >= 0, 'SW 标记已更新到 v38');
  ok(d3.indexOf('jv=38enter') > 0 && d3.indexOf('jv=29momhit') < 0, '九龙预加载 URL 缓存键已升到 jv=38enter');
  ok(jl.indexOf("if(stage==='launch'||stage==='hit')return false;") > 0 && jl.indexOf("if(phase!=='cinema'&&stage!=='rescue'&&stage!=='win')return false;") < 0, 'playCastLine 闸门已放开 enter（仍挡 launch/hit）');
  ok(jl.indexOf("if(enterVoiceSet.has(selected))playCastLine(selected,'enter');") > 0, '登场调用点已恢复（非注释）');
  ok(jl.indexOf('if(renderScale>1.05)ctx.imageSmoothingEnabled=true;') > 0, '背景绘制在放大时开平滑');
  ok(jl.split('ctx.drawImage(bg,0,0,1280,720);').length - 1 === 1, 'drawGround 仍只有一条背景 drawImage');

  // ---- 动态 ----
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v38v'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(DIR, n), Buffer.from(r.result.data, 'base64')); console.log('  [shot] ' + n); };
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 60; i++) { await sleep(500); if ((await ev('typeof window.JiulongGame')) === 'object') break; }
  await sleep(1800);
  ok((await ev('typeof window.JiulongGame.debugDialogue')) === 'function', '引擎就绪');
  const D = 'JSON.stringify(window.JiulongGame.debugDialogue())';
  const TXT = `(function(){var b=document.getElementById('role-bubble');return b?(b.hidden?'':b.textContent.replace(/\\s+/g,' ').trim()):'(none)';})()`;

  let sawBubble = 0, sawVoice = 0, sawAnnounce = 0, bubbleNames = [];
  for (let round = 0; round < 6; round++) {
    if (round === 0) await ev('window.JiulongGame.start();1');
    else await ev('window.JiulongGame.restart();1');
    await sleep(900);
    await ev('window.JiulongGame.skipIntro();1');
    await sleep(1400);
    await ev('window.JiulongGame.down();1'); await sleep(350);
    await ev('window.JiulongGame.down();1');
    let shotDone = false;
    for (let i = 0; i < 42; i++) {
      await sleep(90);
      const d = JSON.parse(await ev(D));
      if (d.phase === 'announce') {
        sawAnnounce++;
        if (d.bubbleHidden === false && (d.bubbleName || '')) {
          sawBubble++; if (bubbleNames.indexOf(d.bubbleName) < 0) bubbleNames.push(d.bubbleName);
          if (d.voiceBusy === true) sawVoice++;
          if (!shotDone && round === 0) { shotDone = true; await shot('v38_announce.png'); }
        }
      }
      if (d.phase === 'mount' || d.phase === 'charge') break;
    }
  }
  ok(sawAnnounce > 0, '经历角色登场 announce 阶段', sawAnnounce + ' 拍');
  ok(sawBubble > 0, '登场时漫画框出现且带说话人', sawBubble + ' 拍 / ' + bubbleNames.join('、'));
  ok(sawVoice > 0, '登场时台词配音与框同帧出现（随机 3 位中至少遇到一次）', sawVoice + ' 拍');
  console.log('  [登场气泡文案] ' + JSON.stringify(await ev(TXT)));

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V38 VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail ? 1 : 0);
})();

// [v70 诊断] 结算页（500强榜）按空格 → 是否会「继续游戏」
// 目标：抓出 press() 走的哪条分支、按完键后 layer/result/run 的实际状态
const { spawn } = require('child_process');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const WebSocket = require('ws');

const PORT = 9701, WEB = 9201;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.css': 'text/css' };

const SRV = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(DIR, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const st = fs.statSync(f);
  const type = MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
  r.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(f).pipe(r);
});
SRV.listen(WEB, '127.0.0.1');

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});

(async () => {
  const prof = path.join(DIR, 'cdp_v70diag');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const URL = 'http://127.0.0.1:' + WEB + '/index.html?kiosk=hztest&nosw=1&kioskdebug=1';
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1707,960',
    '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });

  let ws, send, ev;
  for (let i = 0; i < 160; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => {
          const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
          if (r.result && r.result.exceptionDetails) return 'EXC:' + JSON.stringify(r.result.exceptionDetails).slice(0, 200);
          return r.result && r.result.result ? r.result.result.value : null;
        };
        break;
      }
    } catch (e) { await sleep(400); }
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable'); await send('Runtime.enable');

  for (let i = 0; i < 120; i++) { await sleep(500); if ((await ev("typeof window.__d3OpenPick")) === 'function') break; }
  await sleep(2500);

  // 1) 打开选关层
  console.log('[1] openPick ->', await ev("String(window.__d3OpenPick('v70diag'))"));
  await sleep(3000);

  // 2) 在 iframe 内直接构造结算页
  const dm = await ev(`(function(){
    var f=document.getElementById('d3Frame'); if(!f) return 'no frame';
    var w=f.contentWindow;
    if(!w.__dian3||!w.__dian3.resultDemo) return 'no resultDemo';
    w.__dian3.resultDemo(1280, 3260, 'v70diag');
    return 'ok';
  })()`);
  console.log('[2] resultDemo ->', dm);
  await sleep(2500);

  const snap = async (tag) => {
    const s = await ev(`JSON.stringify((function(){
      var f=document.getElementById('d3Frame'); var w=f&&f.contentWindow;
      var d=w&&w.document;
      var out={layerOpen:(window.__d3LayerOpen?window.__d3LayerOpen():null)};
      if(d){
        var res=d.getElementById('result'), pk=d.getElementById('pick');
        out.resultDisp=res?getComputedStyle(res).display:'-';
        out.pickDisp=pk?getComputedStyle(pk).display:'-';
        out.boardOn=!!(d.getElementById('lbBoard')&&d.getElementById('lbBoard').classList.contains('on'));
        out.celeb=d.getElementById('lbConfetti')?d.getElementById('lbConfetti').childElementCount:-1;
        out.autoBack=!!(d.getElementById('autoBack')&&d.getElementById('autoBack').classList.contains('on'));
        out.autoLeft=d.getElementById('autoBackNum')?d.getElementById('autoBackNum').textContent:'-';
        if(w.__dian3&&w.__dian3.resultState){var rs=w.__dian3.resultState();out.shown=rs.shown;out.celebrating=rs.celebrating;out.celebrateLeft=rs.celebrateLeft;}
        if(w.__dian3&&w.__dian3.state){var st=w.__dian3.state();out.runActive=st.active;out.runIdx=st.idx;}
        out.frameSrc=(document.getElementById('d3Frame')||{}).src?document.getElementById('d3Frame').src.slice(-40):'-';
      }
      return out;
    })())`);
    console.log('   ' + tag + ' ' + s);
    return s;
  };
  await snap('[3] 结算页就绪');

  // 3) 真实空格：焦点放父页
  await ev("window.focus(); document.body.focus(); 1");
  const press = async (label) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, text: ' ' });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(700);
    await snap(label);
  };

  await press('[4] 按空格 #1');
  await sleep(1200);
  await press('[5] 按空格 #2');
  await sleep(1200);
  await press('[6] 按空格 #3');

  // 4) 等自动回待机，再按一次（待机后按空格是否又要扫码）
  await sleep(9000);
  await snap('[7] 9s 后');
  await press('[8] 待机后按空格');

  try { ws.close(); } catch (e) {}
  try { ch.kill(); } catch (e) {}
  SRV.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

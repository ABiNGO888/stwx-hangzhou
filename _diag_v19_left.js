// v19 诊断：左卡(前三关→九龙) 与 右卡(九龙→前三关) 两条路径的九龙启动 / 结算上报
// 用法: node _diag_v19_left.js [L|R|both]
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9437;
const WEB = 8937;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL0 = 'http://127.0.0.1:' + WEB + '/index.html?nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.JPG': 'image/jpeg', '.PNG': 'image/png' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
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
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PROBE = `(function(){
  var out={topAE:'',d3AE:'',gfShow:'',pfShow:'',l4phase:'',l4AE:'',sleeping:null,run:null,pre:null,l4frame:null};
  try{ out.topAE=(document.activeElement&&(document.activeElement.id||document.activeElement.tagName))||'null'; }catch(e){out.topAE='ERR';}
  var F=null,D=null;
  try{ F=document.getElementById('d3Frame').contentWindow; D=F.document; }catch(e){ return JSON.stringify(Object.assign(out,{fatal:'no d3Frame'})); }
  try{ out.d3AE=(D.activeElement&&(D.activeElement.id||D.activeElement.tagName))||'null'; }catch(e){}
  var gf=null,pf=null;
  try{ gf=D.getElementById('gameFrame'); pf=D.getElementById('preloadFrame'); }catch(e){}
  try{ out.gfShow=gf?gf.className:'?'; out.pfShow=pf?pf.className:'?'; }catch(e){}
  try{ out.run=F.__dian3?F.__dian3.state():null; }catch(e){out.run='ERR:'+e.message;}
  try{
    var pw=pf.contentWindow;
    out.sleeping = !!pw.__jlSleeping;
    out.l4phase = (pw.JiulongGame&&pw.JiulongGame.getState)?pw.JiulongGame.getState().phase:'NOGETSTATE';
    var pd=pw.document;
    out.l4AE=(pd.activeElement&&(pd.activeElement.id||pd.activeElement.tagName))||'null';
  }catch(e){ out.l4phase='ERR:'+e.message; }
  return JSON.stringify(out);
})()`;

(async () => {
  const mode = (process.argv[2] || 'both').toUpperCase();
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v19diag'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL0], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 420000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: false }); if (r.result && r.result.exceptionDetails) return 'EXC:' + ((r.result.exceptionDetails.exception || {}).description || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(9000);

  const openPick = async () => {
    await ev(`(function(){window.__kioskSessionAuthorized=true;window.__kioskSessionId='v19diag';try{window.__kioskAfterQrClosed(0);}catch(e){}return 1;})()`);
    await sleep(3000);
  };
  const pickCard = async side => {
    await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;F.document.getElementById('card${side}').click();return 1;})()`);
    await sleep(2600);   // 1s 翻滚动画 + 起关
  };
  const sysKey = async () => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  };
  const probe = async label => { const s = await ev(PROBE); console.log('  [' + label + '] ' + s); return JSON.parse(s); };

  async function runPath(side) {
    console.log('\n===== 路径 ' + side + ' =====');
    await openPick();
    await pickCard(side);
    await probe(side + ':选卡后');

    if (side === 'L') {
      // 前三关：走引擎真实结算链路
      console.log('  -- 强制前三关过关 --');
      const q = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('gameFrame').contentWindow;if(!w.__dian3QuickClear)return 'no hook:'+Object.keys(w).filter(k=>/dian3/i.test(k)).join(',');w.__dian3QuickClear();return 'called';})()`);
      console.log('  quickClear =', q);
      await sleep(3000);
      await probe('L:前三关结算后');
      // 等穿越影片（10.9s）+ 进入九龙
      await sleep(13000);
      await probe('L:穿越后进九龙');
    } else {
      await sleep(13000);   // 等穿越影片播完
      await probe('R:穿越后进九龙');
    }

    // 试着启动九龙
    console.log('  -- 尝试按空格启动九龙 --');
    const before = await probe('启动前');
    await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return F.__dian3Press?String(F.__dian3Press()):'no press';})()`);
    await sleep(1200);
    let a = await probe('__dian3Press 之后');
    await sysKey();
    await sleep(1500);
    let b = await probe('真实空格之后');
    // 直接在 d3Frame 内派发键盘
    await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var D=F.document;var K=F.KeyboardEvent;var i={key:' ',code:'Space',bubbles:true,cancelable:true};F.dispatchEvent(new K('keydown',i));D.dispatchEvent(new K('keydown',i));setTimeout(function(){F.dispatchEvent(new K('keyup',i));D.dispatchEvent(new K('keyup',i));},200);return 1;})()`);
    await sleep(1800);
    let c = await probe('d3 内键盘之后');

    console.log('\n  启动判定: before=' + before.l4phase + ' press=' + a.l4phase + ' syskey=' + b.l4phase + ' d3key=' + c.l4phase);

    // 结算上报测试：直接调九龙 finish（若可用）
    console.log('  -- 测试 l4 结算上报 --');
    const fin = await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;var w=F.document.getElementById('preloadFrame').contentWindow;try{ if(w.JiulongGame&&w.JiulongGame.finish){ w.JiulongGame.finish(1234,'测试通关',true); return 'finish called'; } return 'no finish'; }catch(e){return 'ERR:'+e.message;}})()`);
    console.log('  finish =', fin);
    await sleep(2500);
    await probe('finish 之后');
  }

  if (mode === 'L' || mode === 'both') await runPath('L');
  if (mode === 'R' || mode === 'both') {
    await send('Page.navigate', { url: URL0 });
    await sleep(11000);
    await runPath('R');
  }

  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(0);
})();

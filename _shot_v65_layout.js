// [_shot v65] 结算挑战文案特写：只裁 #lbChallenge 这块，确认配色/层级/居中
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9498, WEB = 8998;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&sid=v65shot';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = Number(rg[1]), en = rg[2] ? Number(rg[2]) : size - 1;
      r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 });
      fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

(async () => {
  const prof = path.join(DIR, 'cdp_v65shot');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} SRV.close(); process.exit(2); }, 240000);
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + (((r.result.exceptionDetails.exception || {}).description) || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) { await sleep(300); }
  }
  if (!ws) { console.log('NO PAGE'); SRV.close(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable'); await send('Page.enable');
  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await ev("String(window.__d3OpenPick('v65shot'))"); await sleep(1500);

  const run = async (hist, tot, rk, sid, label, file) => {
    await ev(`(function(){
      var w=document.getElementById('d3Frame').contentWindow;
      var HISTV=${hist}, TOTV=${tot}, RKV=${rk}, SIDV=${JSON.stringify(sid)};
      w.fetch=function(url,o){
        try{
          var body=JSON.parse(String((o&&o.body)||'{}'));
          if(body.action==='leaderboard_top'){
            return Promise.resolve({ok:true,json:function(){
              var rows=[]; for(var i=0;i<8;i++) rows.push({rank:i+1,name:'玩家'+(i+1),avatarUrl:'',total:9000-i*400,lastSessionId:'x'+i,profileSource:'wechat',pkey:'pk'+i});
              if(HISTV>0) rows.push({rank:9,name:'测试我',avatarUrl:'',total:HISTV,lastSessionId:SIDV,profileSource:'wechat',pkey:'pk_me'});
              rows.sort(function(a,b){return b.total-a.total;}); for(var q=0;q<rows.length;q++) rows[q].rank=q+1;
              var me=null; for(var j=0;j<rows.length;j++) if(rows[j].pkey==='pk_me') me=rows[j];
              return Promise.resolve({ok:true,top:rows,me:me});
            }});
          }
          if(body.action==='leaderboard_submit'){
            return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true,rank:RKV,total:TOTV,best:TOTV,sessionId:SIDV,inTop500:true});}});
          }
        }catch(e){}
        return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true});}});
      };
      w.__dian3.resultDemo(${tot},0,${JSON.stringify(sid)});
      return 1;
    })()`);
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      const ready = await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;var s=w.__dian3.resultState?w.__dian3.resultState():{};return !!(s.ready&&s.countDone);})()");
      if (ready === true) break;
    }
    await sleep(700);
    const rect = JSON.parse(await ev(`JSON.stringify((function(){
      var f=document.getElementById('d3Frame'), d=f.contentWindow.document;
      var c=d.getElementById('lbChallenge'); var b=c.getBoundingClientRect();
      var fb=f.getBoundingClientRect();
      return {x:Math.round(fb.left+b.left-14), y:Math.round(fb.top+b.top-14), w:Math.round(b.width+28), h:Math.round(b.height+28)};
    })())`));
    const cap = await send('Page.captureScreenshot', { format: 'png', clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: 2 } });
    if (cap && cap.result && cap.result.data) {
      const fp = path.join(require('os').tmpdir(), file);
      fs.writeFileSync(fp, Buffer.from(cap.result.data, 'base64'));
      console.log('[' + label + '] ' + JSON.stringify(rect) + ' -> ' + fp);
    }
  };

  await run(7467, 6835, 2, 'v65sfail', '失败', 'v65_shot_fail.png');
  await run(9565, 9565, 1, 'v65swin', '成功', 'v65_shot_win.png');

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

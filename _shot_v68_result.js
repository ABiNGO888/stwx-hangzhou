// [_shot v68] 结算页三种状态实拍 + 取色：失败 / 成功 / 无挑战数据（#lbRank 金色）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const WebSocket = require('ws');
const PORT = 9621, WEB = 9620;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&sid=v68shot';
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
  const prof = path.join(DIR, 'cdp_v68shot');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} SRV.close(); process.exit(2); }, 300000);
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
  await ev("String(window.__d3OpenPick('v68shot'))"); await sleep(1500);
  console.log('字体是否就绪: ' + await ev("(function(){try{return document.getElementById('d3Frame').contentWindow.document.fonts.check('900 40px \"NotoSansSC900 D3\"')}catch(e){return 'EXC'}})()"));

  const shot = async (hist, tot, rk, sid, label, file) => {
    // 直接打 resultDemo 会绕过按键流程，启动提示「按下按钮开始」还挂着会压在结算文案上 → 先撤掉
    await ev("(function(){try{window.__d3HideStartHint&&window.__d3HideStartHint();}catch(e){} try{var h=document.getElementById('__d3StartHint'); if(h){h.classList.remove('on'); h.style.opacity=0; h.style.display='none';}}catch(e){} return 1})()");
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
    await sleep(800);
    // 取色
    const colors = await ev(`JSON.stringify((function(){
      var d=document.getElementById('d3Frame').contentWindow.document;
      var out={}; ['head','sub','score','best','keep','rank'].forEach(function(k){
        var e=d.querySelector('#lbChallenge .'+k); if(!e)return;
        var cs=getComputedStyle(e);
        out[k]={txt:(e.textContent||'').slice(0,22), color:cs.color, font:cs.fontFamily.split(',')[0], size:cs.fontSize};
      });
      var R=d.getElementById('lbRank'), rc=R?getComputedStyle(R):null;
      out.lbRank={hidden:R?R.hidden:null, txt:R?R.textContent:'', color:rc?rc.color:null, font:rc?rc.fontFamily.split(',')[0]:null, size:rc?rc.fontSize:null};
      var C=d.getElementById('lbChallenge'); out.challengeHidden=C?C.hidden:null;
      return out;
    })())`);
    console.log('[' + label + '] ' + colors);
    // 截图：整块结果面板
    const rect = JSON.parse(await ev(`JSON.stringify((function(){
      var f=document.getElementById('d3Frame'), d=f.contentWindow.document;
      var t=d.getElementById('lbChallenge'); if(t&&!t.hidden&&t.getBoundingClientRect().height>10){}
      var vp=document.getElementById('lbViewport')||t;
      var b=(vp||d.body).getBoundingClientRect();
      var fb=f.getBoundingClientRect();
      return {x:Math.max(0,Math.round(fb.left+b.left-10)), y:Math.max(0,Math.round(fb.top+b.top-10)), w:Math.round(b.width+20), h:Math.round(Math.min(b.height+20,940))};
    })())`));
    for (const [tag, clip] of [['panel', rect], ['full', null]]) {
      const cap = await send('Page.captureScreenshot', clip ? { format: 'png', clip: Object.assign({ scale: 2 }, clip) } : { format: 'png' });
      if (cap && cap.error) { console.log('[' + label + '] ' + tag + ' ERR ' + JSON.stringify(cap.error)); continue; }
      const data = cap && cap.result && cap.result.data;
      if (data) {
        const fp = path.join(os.tmpdir(), tag === 'full' ? file.replace('.png', '_full.png') : file);
        fs.writeFileSync(fp, Buffer.from(data, 'base64'));
        console.log('[' + label + '] ' + tag + ' ' + JSON.stringify(clip) + ' -> ' + fp);
      } else { console.log('[' + label + '] ' + tag + ' NO DATA ' + JSON.stringify(cap).slice(0, 200)); }
    }
  };

  await shot(7467, 6835, 2, 'v68sfail', '失败', 'v68_fail.png');
  await shot(9565, 9565, 1, 'v68swin', '成功', 'v68_win.png');
  await shot(0, 3210, 5, 'v68snone', '无历史', 'v68_none.png');

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

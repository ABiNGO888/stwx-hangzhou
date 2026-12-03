// [v62] 验收：结算「与过去的自己比」文案 —— 用**云函数真实返回字段**（me 只有 rank/total/pkey，无 best）。
// 这是 v61 的翻车点：验收 mock 了 me.best，而线上永远拿不到 → 文案被隐藏。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const WebSocket = require('ws');
const PORT = 9492, WEB = 8992;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&sid=v62res';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x ? '  ' + x : '')); } };

const diskCore = fs.readFileSync(path.join(DIR, 'runtime/core_runtime.js'), 'utf8');
const diskJs = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const diskHtml = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const diskSw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');

console.log('\n[静态]');
ok('历史最高分改用 me.total 兜底', /var candBest = \[me\.prevBest, me\.best, me\.total\]/.test(diskJs));
ok('submit.best（=本次分）不会被当历史分', /if \(ci === 1 && cv === Number\(total\)\) continue/.test(diskJs));
ok('判定按 prevBest > total', /challengeFailed = hasBest && prevBest > total/.test(diskJs));
ok('成功文案「恭喜挑战自己成功」', /恭喜挑战自己成功/.test(diskJs));
ok('失败文案「恭喜过关但挑战自己最高分失败」', /恭喜过关但挑战自己最高分失败/.test(diskJs));
ok('失败行「本次总分 X 分」', /本次总分 ' \+ num\(total\) \+ ' 分/.test(diskJs));
ok('失败行「最高分 X 分」', /最高分 ' \+ num\(bestScore\) \+ ' 分/.test(diskJs));
ok('名次行「你获得了 + 第 N 名」', /keep">你获得了<\/div><div class="rank">第 ' \+ rank \+ ' 名/.test(diskJs));
ok('名次行「你依旧保持 + 第 N 名」', /keep">你依旧保持<\/div><div class="rank">第 ' \+ rank \+ ' 名/.test(diskJs));
ok('dian3.html 带版本键', /dian3\.js\?v=\d+/.test(diskHtml));
ok('sw 有版本标记', /\[D3-V\d+-/.test(diskSw));
ok('地图强制关卡仍在（回归）', /kioskForcedLevel\.idx === idx/.test(diskCore));
ok('dian3 语法', (() => { try { new vm.Script(diskJs); return true; } catch (e) { return false; } })());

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
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  console.log('\n[浏览器]');
  const prof = path.join(DIR, 'cdp_v62');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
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
    } catch (e) {} await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); clearTimeout(timer); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1707, height: 960, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.enable');
  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }
  await ev("window.__kioskRunStop&&window.__kioskRunStop()"); await sleep(400);

  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await ev("String(window.__d3OpenPick('v62sid'))"); await sleep(1500);

  // mock 完全照云函数 offline_session 的真实回包字段：
  //   top 行: {rank,name,avatarUrl,total,lastSessionId,profileSource,pkey}
  //   me    : {rank,name,avatarUrl,total,lastSessionId,pkey}   ← 没有 best
  //   submit: {ok,rank,total,best(=total),sessionId,store,inTop500}
  const dashboard = async (opt) => {
    const hist = opt.hist, tot = opt.total, rk = opt.rank, sid = opt.sid, rival = opt.rival || 0;
    await ev(`(function(){
      var w=document.getElementById('d3Frame').contentWindow;
      var HISTV=${hist}, TOTV=${tot}, RKV=${rk}, SIDV=${JSON.stringify(sid)}, RIVV=${rival};
      w.fetch=function(url,o){
        try{
          var body=JSON.parse(String((o&&o.body)||'{}'));
          if(body.action==='leaderboard_top'){
            return Promise.resolve({ok:true,json:function(){
              var rows=[];
              if(RIVV>0) rows.push({rank:1,name:'对手',avatarUrl:'',total:RIVV,lastSessionId:'rival',profileSource:'wechat',pkey:'pk_rival'});
              if(HISTV>0&&SIDV) rows.push({rank:rows.length+1,name:'测试我',avatarUrl:'',total:HISTV,lastSessionId:SIDV,profileSource:'wechat',pkey:'pk_v62'});
              rows.sort(function(a,b){return b.total-a.total;});      // 云端本来就按分数降序返回
              for(var qi=0;qi<rows.length;qi++) rows[qi].rank=qi+1;
              rows.sort(function(a,b){return b.total-a.total;});      // 云端本来就按分数降序返回
              for(var qi=0;qi<rows.length;qi++) rows[qi].rank=qi+1;
              return Promise.resolve({ok:true,count:rows.length,players:rows.length,top:rows,
              me:(HISTV>0&&SIDV)?{rank:rows.length,name:'测试我',avatarUrl:'',total:HISTV,lastSessionId:SIDV,pkey:'pk_v62'}:null});}});
          }
          if(body.action==='leaderboard_submit'){
            return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true,rank:RKV,total:TOTV,best:TOTV,name:'测试我',avatarUrl:'',sessionId:SIDV,store:'kiosk_leaderboard',inTop500:true});}});
          }
        }catch(e){}
        return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true});}});
      };
      return 1;
    })()`);
    await ev(`(function(){var w=document.getElementById('d3Frame').contentWindow;w.__dian3.resultDemo(${tot},0,${JSON.stringify(sid)});return 1;})()`);
    for (let i = 0; i < 80; i++) {
      await sleep(250);
      const ready = await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;var s=w.__dian3.resultState?w.__dian3.resultState():{};return !!(s.ready&&s.countDone);})()");
      if (ready === true) break;
    }
    await sleep(500);
    const out = await ev(`JSON.stringify((function(){
      var d=document.getElementById('d3Frame').contentWindow.document;
      var c=d.getElementById('lbChallenge'), r=d.getElementById('lbRank');
      var foot=d.querySelector('#lbBoard .lbFoot'), board=d.getElementById('lbBoard');
      var vp=d.getElementById('lbViewport');
      return {challenge:c?c.textContent.replace(/\\s+/g,' ').trim():'', hidden:c?c.hidden:null,
        rank:r?r.textContent.trim():'', rankHidden:r?!!r.hidden:null,
        rkLine:(function(){var a=c&&c.querySelector('.keep'),b=c&&c.querySelector('.rank');return ((a?a.textContent.trim():'')+(b?b.textContent.trim():''));})(),
        headColor:(function(){var x=c&&c.querySelector('.head');if(!x)return '';return getComputedStyle(x).color;})(),
        footH:foot?Math.round(foot.getBoundingClientRect().height):0,
        boardH:board?Math.round(board.getBoundingClientRect().height):0,
        vpH:vp?Math.round(vp.getBoundingClientRect().height):0,
        total:d.getElementById('grandTotal').textContent};
    })())`);
    let o = null; try { o = JSON.parse(out); } catch (e) {}
    console.log('  ' + opt.label + ': ' + out);
    if (opt.shot) {
      const cap = await send('Page.captureScreenshot', { format: 'png' });
      if (cap && cap.result && cap.result.data) {
        const fp = path.join(require('os').tmpdir(), opt.shot);
        fs.writeFileSync(fp, Buffer.from(cap.result.data, 'base64'));
        console.log('  截图: ' + fp);
      }
    }
    return o || {};
  };

  console.log('\n[真实字段] 挑战失败：榜单我的最高分 2000 / 本次 1500 / 第 2 名');
  const f1 = await dashboard({ hist: 2000, total: 1500, rank: 2, rival: 2500, sid: 'v62fail', label: '失败', shot: 'v62_fail.png' });
  ok('挑战块可见', f1.hidden === false);
  ok('首行「恭喜过关但挑战自己最高分失败」', f1.challenge.indexOf('恭喜过关但挑战自己最高分失败') === 0, f1.challenge);
  ok('「本次总分 1500 分」', f1.challenge.includes('本次总分 1500 分'));
  ok('「最高分 2000 分」', f1.challenge.includes('最高分 2000 分'));
  ok('末行「你依旧保持第 2 名」', f1.rkLine === '你依旧保持第 2 名', f1.rkLine);
  ok('名次不重复（lbRank 隐藏）', f1.rankHidden === true);
  ok('底部不溢出', f1.footH > 0 && f1.footH < f1.boardH, f1.footH + '/' + f1.boardH);
  ok('榜单视口仍有余量', f1.vpH > 120, f1.vpH);
  ok('总分算法未改（0+1500=1500）', f1.total === '1500', f1.total);

  console.log('\n[真实字段] 挑战成功：榜单我的最高分 1500（=本次，刚破纪录）/ 第 1 名');
  const w1 = await dashboard({ hist: 1500, total: 1500, rank: 1, rival: 900, sid: 'v62win', label: '成功', shot: 'v62_win.png' });
  ok('挑战块可见', w1.hidden === false);
  ok('首行「恭喜挑战自己成功」', w1.challenge.indexOf('恭喜挑战自己成功') === 0, w1.challenge);
  ok('「总分 1500 分」', w1.challenge.includes('总分 1500 分'));
  ok('末行「你获得了第 1 名」', w1.rkLine === '你获得了第 1 名', w1.rkLine);
  ok('名次不重复（lbRank 隐藏）', w1.rankHidden === true);
  ok('底部不溢出', w1.footH > 0 && w1.footH < w1.boardH, w1.footH + '/' + w1.boardH);

  console.log('\n[真实字段] 无 me（未扫码/云端无记录）：不臆断成败');
  const n1 = await dashboard({ hist: 0, total: 1500, rank: 3, rival: 2500, sid: '', label: '无me', shot: '' });
  ok('挑战块隐藏', n1.hidden === true);
  ok('回退旧文案「第 3 名」', n1.rank === '第 3 名', n1.rank);

  console.log('\n结果  PASS=' + pass + '  FAIL=' + fail);
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

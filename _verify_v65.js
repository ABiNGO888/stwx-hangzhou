// [v62] 验收：结算「与过去的自己比」文案 —— 用**云函数真实返回字段**（me 只有 rank/total/pkey，无 best）。
// 这是 v61 的翻车点：验收 mock 了 me.best，而线上永远拿不到 → 文案被隐藏。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const WebSocket = require('ws');
const PORT = 9493, WEB = 8993;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&sid=v65res';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x ? '  ' + x : '')); } };

const diskCore = fs.readFileSync(path.join(DIR, 'runtime/core_runtime.js'), 'utf8');
const diskJs = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const diskHtml = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
const diskSw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');

console.log('\n[静态]');
ok('dian3.html 引用 v65', diskHtml.includes('dian3.js?v=65'));
ok('sw V65 标记', diskSw.includes('[D3-V65-CHALLENGE-LAYOUT]'));
// 结构：失败 4 行 + 名次 2 行
ok('失败：head=恭喜过关', /'<div class="head">恭喜过关<\/div>'/.test(diskJs));
ok('失败：sub=但挑战自己最高分失败', /'<div class="sub">但挑战自己最高分失败<\/div>'/.test(diskJs));
ok('失败：score=本次总分 N 分', /'<div class="score">本次总分 ' \+ num\(total\) \+ ' 分<\/div>'/.test(diskJs));
ok('失败：best=最高分 N 分', /'<div class="best">最高分 ' \+ num\(bestScore\) \+ ' 分<\/div>'/.test(diskJs));
ok('失败：keep=你依旧保持', /'<div class="keep">你依旧保持<\/div><div class="rank">第 ' \+ rank \+ ' 名<\/div>'/.test(diskJs));
ok('失败：rank 紧跟 keep（同一行内换行）', /keep">你依旧保持<\/div><div class="rank">第 ' \+ rank \+ ' 名<\/div>'/.test(diskJs));
ok('成功：head=恭喜挑战自己成功', /'<div class="head">恭喜挑战自己成功<\/div>'/.test(diskJs));
ok('成功：keep=你获得了', /'<div class="keep">你获得了<\/div><div class="rank">第 ' \+ rank \+ ' 名<\/div>'/.test(diskJs));
ok('数字用 <b> 单独放大', /var num = function \(n\) \{ return '<b>' \+ n \+ '<\/b>'; \}/.test(diskJs));
ok('旧 .cur/.rk 已无残留规则（html）', !/#lbChallenge \.cur\{/.test(diskHtml) && !/#lbChallenge \.rk\{/.test(diskHtml));
// 配色（纯色，不用渐变裁字）
ok('head 红色 #ff3b30', /#lbChallenge \.head\{[^}]*color:#ff3b30/.test(diskHtml));
ok('sub 绿色 #3fe86f', /#lbChallenge \.sub\{[^}]*color:#3fe86f/.test(diskHtml));
ok('keep 绿色 #3fe86f', /#lbChallenge \.keep\{[^}]*color:#3fe86f/.test(diskHtml));
ok('score 黄色 #ffe23a', /#lbChallenge \.score\{[^}]*color:#ffe23a/.test(diskHtml));
ok('best 黄色 #ffd400', /#lbChallenge \.best\{[^}]*color:#ffd400/.test(diskHtml));
ok('rank 黄色 #ffe23a', /#lbChallenge \.rank\{[^}]*color:#ffe23a/.test(diskHtml));
ok('全部纯色（无 background-clip 裁字）', !/#lbChallenge[^{]*\{[^}]*background-clip:text/.test(diskHtml));
// 层级：分数数字 > 说明文字；名次最大
ok('score 数字放大 1.42em', /#lbChallenge \.score b\{[^}]*font-size:1\.42em/.test(diskHtml));
ok('best 数字放大 1.32em', /#lbChallenge \.best b\{[^}]*font-size:1\.32em/.test(diskHtml));
ok('整块居中', /#lbChallenge\{[^}]*align-items:center/.test(diskHtml) && /#lbChallenge\{[^}]*text-align:center/.test(diskHtml));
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
      var q=function(sel){return c?c.querySelector(sel):null;};
      var gcs=function(el){try{return el?getComputedStyle(el):null;}catch(e){return null;}};
      var px=function(el,v){var cs2=gcs(el);return cs2?(parseFloat(cs2[v])||0):0;};
      var tx=function(el){return el?el.textContent.replace(/\\s+/g,' ').trim():'';};
      var cr=c?c.getBoundingClientRect():{left:0,width:0};
      var mid=cr.left+cr.width/2, off=0;
      var kids=c?[].slice.call(c.children):[];
      for(var i=0;i<kids.length;i++){var kb=kids[i].getBoundingClientRect();var o=Math.abs(kb.left+kb.width/2-mid);if(o>off)off=o;}
      var hd=q('.head'),sb=q('.sub'),sc=q('.score'),bs=q('.best'),kp=q('.keep'),rk2=q('.rank');
      var col=function(el){var cs3=gcs(el);return cs3?cs3.color:'';};
      return {challenge:tx(c), hidden:c?c.hidden:null,
        head:tx(hd), sub:tx(sb), score:tx(sc), best:tx(bs), keep:tx(kp), rankLine:tx(rk2),
        headColor:col(hd), subColor:col(sb), scoreColor:col(sc), bestColor:col(bs), keepColor:col(kp), rankColor:col(rk2),
        fsScore:px(sc,'fontSize'), fsBest:px(bs,'fontSize'), fsRank:px(rk2,'fontSize'),
        fsScoreNum:px(sc?sc.querySelector('b'):null,'fontSize'),
        maxOffCenter:off,
        rank:r?r.textContent.trim():'', rankHidden:r?!!r.hidden:null,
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

  console.log('\n[真实字段] 挑战失败：榜单我的最高分 7467 / 本次 6835 / 第 2 名');
  const f1 = await dashboard({ hist: 7467, total: 6835, rank: 2, rival: 9000, sid: 'v65fail', label: '失败', shot: 'v65_fail.png' });
  ok('挑战块可见', f1.hidden === false);
  ok('①红「恭喜过关」', f1.head === '恭喜过关' && f1.headColor === 'rgb(255, 59, 48)', f1.head + ' / ' + f1.headColor);
  ok('②绿「但挑战自己最高分失败」', f1.sub === '但挑战自己最高分失败' && f1.subColor === 'rgb(63, 232, 111)', f1.sub + ' / ' + f1.subColor);
  ok('③黄「本次总分 6835 分」', /^本次总分\s*6835\s*分$/.test(f1.score) && f1.scoreColor === 'rgb(255, 226, 58)', f1.score + ' / ' + f1.scoreColor);
  ok('④黄「最高分 7467 分」', /^最高分\s*7467\s*分$/.test(f1.best) && f1.bestColor === 'rgb(255, 212, 0)', f1.best + ' / ' + f1.bestColor);
  ok('⑤绿「你依旧保持」', f1.keep === '你依旧保持' && f1.keepColor === 'rgb(63, 232, 111)', f1.keep + ' / ' + f1.keepColor);
  ok('⑥黄超大「第 2 名」', f1.rankLine === '第 2 名' && f1.rankColor === 'rgb(255, 226, 58)', f1.rankLine + ' / ' + f1.rankColor);
  ok('分数数字比说明文字大（score>best）', f1.fsScore > f1.fsBest * 1.25, f1.fsScore.toFixed(1) + ' vs ' + f1.fsBest.toFixed(1));
  ok('score 内数字再放大（b>父级）', f1.fsScoreNum > f1.fsScore * 1.25, f1.fsScoreNum.toFixed(1) + ' > ' + f1.fsScore.toFixed(1));
  ok('名次最大（rank > score 的 1.5 倍）', f1.fsRank > f1.fsScore * 1.5, f1.fsRank.toFixed(1) + ' vs ' + f1.fsScore.toFixed(1));
  ok('每行都水平居中', f1.maxOffCenter <= 2, '最大偏移 ' + f1.maxOffCenter.toFixed(1) + 'px');
  ok('名次不重复（lbRank 隐藏）', f1.rankHidden === true);
  ok('底部不溢出', f1.footH > 0 && f1.footH < f1.boardH, f1.footH + '/' + f1.boardH);
  ok('榜单视口仍有余量', f1.vpH > 120, f1.vpH);
  ok('总分算法未改（6835）', f1.total === '6835', f1.total);

  console.log('\n[真实字段] 挑战成功：榜单我的最高分 9565（=本次，刚破纪录）/ 第 1 名');
  const w1 = await dashboard({ hist: 9565, total: 9565, rank: 1, rival: 900, sid: 'v65win', label: '成功', shot: 'v65_win.png' });
  ok('挑战块可见', w1.hidden === false);
  ok('①红「恭喜挑战自己成功」', w1.head === '恭喜挑战自己成功' && w1.headColor === 'rgb(255, 59, 48)', w1.head + ' / ' + w1.headColor);
  ok('成功分支没有绿色说明行', w1.sub === '', 'sub=' + JSON.stringify(w1.sub));
  ok('③黄大字「总分 9565 分」', /^总分\s*9565\s*分$/.test(w1.score) && w1.scoreColor === 'rgb(255, 226, 58)', w1.score);
  ok('⑤绿「你获得了」', w1.keep === '你获得了' && w1.keepColor === 'rgb(63, 232, 111)', w1.keep);
  ok('⑥黄超大「第 1 名」', w1.rankLine === '第 1 名', w1.rankLine);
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

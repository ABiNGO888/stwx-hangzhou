// [v57] 验收：①地图「实际套用即记账」，只玩第一关也不会再拿到刚玩过的那张；②结算挑战自己成功/失败文案。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');
const WebSocket = require('ws');
const PORT = 9475, WEB = 8975;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'http://127.0.0.1:' + WEB + '/index.html?dian3=1&nosw=1&kiosk=hz01&skipgate=1&kioskdebug=1&sid=v57map';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x ? '  ' + x : '')); } };

const diskCore = fs.readFileSync(path.join(DIR, 'runtime/core_runtime.js'), 'utf8');
const diskJs = fs.readFileSync(path.join(DIR, 'dian3.js'), 'utf8');
const diskHtml = fs.readFileSync(path.join(DIR, 'dian3.html'), 'utf8');
console.log('\n[静态]');
ok('core 有 kioskMapRememberUsed', /function kioskMapRememberUsed\(mi\)/.test(diskCore));
ok('applyMap 调用记账', /kioskMapRememberUsed\(mi\);/.test(diskCore));
ok('开局读 lastUsed', /Number\(p\.lastUsed\)/.test(diskCore));
ok('dian3.html 有 lbChallenge', /id="lbChallenge"/.test(diskHtml));
ok('dian3.html 引用 v57', diskHtml.includes('dian3.js?v=57'));
ok('dian3.js 挑战失败文案', /挑战自己失败/.test(diskJs));
ok('dian3.js 挑战成功文案', /挑战自己成功，总分/.test(diskJs));
ok('dian3.js 末行名次', /你获得了第 ' \+ rank \+ ' 名/.test(diskJs));
ok('sw V57 标记', fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8').includes('[D3-V57-MAP-USED-RECORD-CHALLENGE]'));
ok('core 语法', (() => { try { new vm.Script(diskCore); return true; } catch (e) { return false; } })());
ok('dian3 语法', (() => { try { new vm.Script(diskJs); return true; } catch (e) { return false; } })());
const wrapSrc = fs.readFileSync(path.join(DIR, 'runtime-sources.js'), 'utf8');
const sb = { window: {} }; vm.createContext(sb);
vm.runInContext(wrapSrc.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, ''), sb);
ok('打包 core 与磁盘一致', sb.window.__SX_SRC['runtime/core_runtime.js'] === diskCore);
const bundleMd5 = crypto.createHash('md5').update(fs.readFileSync(path.join(DIR, 'runtime-sources.js'))).digest('hex');
ok('index 引用新 runtime', fs.readFileSync(path.join(DIR, 'index.html'), 'utf8').includes('runtime-sources.js?v=' + bundleMd5.slice(0, 10)), bundleMd5.slice(0, 10));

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
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v57'),
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 300000);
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
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Runtime.enable');
  for (let i = 0; i < 100; i++) { await sleep(300); if ((await ev('typeof window.__kioskRunStart')) === 'function') break; }

  // ===== A. 地图：模拟「只玩第一关就走」反复开局 =====
  console.log('\n[A] 地图：只玩第一关就退出，下一局不应再拿同一张');
  await ev("window.__showKioskGuide=null;window.__kioskOnTransformVideo=function(){};1");
  const key = 'super_tongue_axi_hz_kiosk_map_last_order_v1';
  const readUsed = async () => {
    const raw = await ev("(function(){try{return String(wx.getStorageSync('" + key + "')||'');}catch(e){return 'ERR:'+e;}})()");
    try { return JSON.parse(raw || 'null'); } catch (e) { return { _raw: raw }; }
  };
  const first = [];
  for (let i = 0; i < 7; i++) {
    await ev("window.__kioskRunStop&&window.__kioskRunStop()"); await sleep(650);
    const before = await readUsed();
    await ev("JSON.stringify(window.__kioskRunStart?window.__kioskRunStart():{ok:false})"); await sleep(700);
    const s = await ev("JSON.stringify((function(){var s=window.__kioskRunState?window.__kioskRunState():{};return {v:s.mapVariant,u:s.mapUsed,order:s.mapOrder};})())");
    let cur = null; try { cur = JSON.parse(s); } catch (e) {}
    const after = await readUsed();
    first.push({ v: cur && cur.v, before: before && before.lastUsed, after: after && after.lastUsed });
    console.log('  局' + (i + 1) + ' 首图=' + cur.v + '  上次lastUsed=' + (before && before.lastUsed) + '  本次lastUsed=' + (after && after.lastUsed));
  }
  let avoid = 0;
  for (let i = 1; i < first.length; i++) if (first[i].v !== first[i - 1].v) avoid++;
  ok('连续只玩首关时不重复上一张', avoid === first.length - 1, avoid + '/' + (first.length - 1));
  ok('实际套图即时记账（lastUsed 与首图一致）', first.every(x => {
    const idx = ['甲', '乙', '丙'].indexOf(x.v); return x.after === idx;
  }), JSON.stringify(first.map(x => x.v + ':' + x.after)));

  // ===== B. 结算文案：mock 云端 leaderboard_top =====
  console.log('\n[B] 结算：挑战失败 / 成功两种文案');
  await ev("window.__kioskRunStop&&window.__kioskRunStop()"); await sleep(500);
  // 等 d3 选关层就绪
  for (let i = 0; i < 80; i++) { await sleep(300); if ((await ev("!!(document.getElementById('d3Frame')&&document.getElementById('d3Frame').contentWindow.__dian3)")) === true) break; }
  await ev("String(window.__d3OpenPick('v57sid'))"); await sleep(1200);
  const dashboard = async (best, label) => {
    await ev(`(function(){
      var w=document.getElementById('d3Frame').contentWindow;
      var bestV=${best};
      w.fetch=function(url,opt){
        try{
          var body=JSON.parse(String((opt&&opt.body)||'{}'));
          if(body.action==='leaderboard_top') return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true,top:[{pkey:'pk_v57',name:'测试我',rank:1,total:bestV,cleared:true}],me:{pkey:'pk_v57',rank:1,best:bestV}});}});
          if(body.action==='leaderboard_submit') return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true,rank:1});}});
        }catch(e){}
        return Promise.resolve({ok:true,json:function(){return Promise.resolve({ok:true});}});
      };
      w.__sceneBest=bestV;
      return 1;
    })()`);
    await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;w.__dian3.resultDemo(1000,500,'v57sid');return 1;})()");
    for (let i = 0; i < 60; i++) {
      await sleep(200);
      const ready = await ev("(function(){var w=document.getElementById('d3Frame').contentWindow;var s=w.__dian3.resultState?w.__dian3.resultState():{};return !!(s.ready&&s.countDone);})()");
      if (ready === true) break;
    }
    await sleep(200);
    const out = await ev(`JSON.stringify((function(){
      var d=document.getElementById('d3Frame').contentWindow.document;
      var c=d.getElementById('lbChallenge'), r=d.getElementById('lbRank');
      return {challenge:c?c.textContent.replace(/\\s+/g,' ').trim():'',hidden:c?c.hidden:null,
        rank:r?r.textContent.trim():'',total:d.getElementById('grandTotal').textContent};
    })())`);
    let o = null; try { o = JSON.parse(out); } catch (e) {}
    console.log('  ' + label + ': ' + out);
    return o || {};
  };
  const failed = await dashboard(2000, '历史2000/本次1500');
  ok('挑战失败文案', /挑战自己失败/.test(failed.challenge) && /本次分数 1500/.test(failed.challenge), failed.challenge);
  ok('失败时末行名次带句点', failed.rank === '第 1 名。', failed.rank);
  const won = await dashboard(1000, '历史1000/本次1500');
  ok('挑战成功文案', /挑战自己成功，总分 1500/.test(won.challenge), won.challenge);
  ok('成功时末行「你获得了第 N 名」', won.rank === '你获得了第 1 名', won.rank);
  ok('总分计算未改（1000+500=1500）', won.total === '1500', won.total);

  console.log('\n结果  PASS=' + pass + '  FAIL=' + fail);
  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} try { SRV.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

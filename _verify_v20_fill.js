// v20 「榜尾补位」验收：真实 480 行一字不动 + 481~500 用 XI 谐音昵称 + 随机递减分补齐
//   A. 云端真实数据（现拉）→ 逐行比对 DOM 前 480 行：名字/名次/分数必须完全一致
//   B. 481~500：无「虚位以待」、无 blank 行、分数严格递减且 < 榜尾真实分、>= 500
//   C. 补位昵称必须全部是 XI 谐音（xī 字池 / XI 词 / 拉丁 XI+数字）
const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');

const PORT = 9431;
const SRV_PORT = 8908;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const API = 'https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webp': 'image/webp' };

const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    const st = fs.statSync(f);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(SRV_PORT, '127.0.0.1');

let pass = 0, fail = 0;
function ok(c, msg, extra) {
  if (c) { pass++; console.log('  PASS ' + msg + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL ' + msg + (extra ? '  [' + extra + ']' : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function fetchTop() {
  return new Promise((resolve) => {
    const body = JSON.stringify({ action: 'leaderboard_top', sessionId: '', limit: 500 });
    const req = https.request(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      // 必须收 Buffer 再整体 toString：逐块字符串拼接会把跨块的汉字 UTF-8 字节切断（实测「大蜥蜴」变乱码）
      const bufs = [];
      res.on('data', c => bufs.push(c));
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(bufs).toString('utf8')).top || []); } catch (e) { resolve([]); } });
    });
    req.on('error', () => resolve([]));
    req.write(body); req.end();
  });
}

// 与前端 dedupeLeaderboard 的 pkey 分支等价：剔除测试号 → 按分数降序 → 名次按位次（同分并列）
const TEST_NAMES = ['杭州店2.0测试'];
function dedupe(top) {
  const keep = (top || []).slice().sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
  const out = [];
  let pv = null, pr = 0;
  for (const it of keep) {
    const nm = String(it.name || '').replace(/\s+/g, '');
    if (TEST_NAMES.some(t => t === nm)) continue;
    const t = Math.max(0, Math.round(Number(it.total) || 0));
    const rk = (pv !== null && t === pv) ? pr : (out.length + 1);
    pv = t; pr = rk;
    out.push({ rank: rk, name: it.name || '微信玩家', total: t });
  }
  return out;
}

const XI_CH = '希熙曦汐溪西喜昔悉烯熹夕兮稀浠茜樨晞惜';
const XI_WORD = ['西瓜', '西柚', '喜茶', '稀饭', '溪水', '夕颜', '晨曦', '晚汐', '听溪', '望汐', '希言', '希冀', '惜夕', '西米', '茜草', '夕照', '溪谷', '稀客', '喜糖', '西窗', '夕阳', '希望', '西蓝花', '西红柿', '西米露', '小溪', '夕雾', '喜乐', '熙春', '曦光', '溪亭', '西桥'];
const XI_HEAD = ['小', '阿', '老', '大', '萌', '甜', '懒', '暖', ''];
const XI_TAIL = ['', '宝', '仔', '丫', '呀', '君', '同学', '233', '666', '77', '01', '酱', '子'];
function isXiName(nm) {
  const s = String(nm || '');
  if (!s) return false;
  if (XI_WORD.indexOf(s) >= 0) return true;
  // 拉丁 XI + 数字
  if (/^(XI|XiXi|xixi|XiaoXi|XI_|xi_|Xixi)\d{1,2}$/.test(s)) return true;
  // 去尾（宝/仔/酱…）后必须是纯 xī 音字，允许 1~2 字
  let core = s;
  for (const t of XI_TAIL) { if (t && core.length > 1 && core.endsWith(t)) { core = core.slice(0, core.length - t.length); break; } }
  if (XI_WORD.indexOf(core) >= 0) return true;
  if (core.length >= 1 && core.length <= 3) {
    // 允许首位是 小/阿/老/大/萌/甜/懒/暖
    if (XI_HEAD.indexOf(core.charAt(0)) >= 0 && core.length > 1) core = core.slice(1);
    for (const ch of core) { if (XI_CH.indexOf(ch) < 0) return false; }
    return core.length > 0;
  }
  return false;
}

(async () => {
  console.log('== A. 现拉云端真实榜 ==');
  const raw = await fetchTop();
  const real = dedupe(raw);
  console.log('   云端 ' + raw.length + ' 条 → 剔除测试号后 ' + real.length + ' 位真实玩家，榜尾 ' + (real.length ? real[real.length - 1].total : '-') + ' 分');
  ok(real.length > 0, '拿到云端真实数据', real.length + ' 位');

  const ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v20fill'),
    '--window-size=1920,1080', '--hide-scrollbars',
    'http://127.0.0.1:' + SRV_PORT + '/index.html?kiosk=v20fill&nosw=1&skipgate=1'], { stdio: 'ignore' });

  const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
  let ws, send, ev;
  for (let i = 0; i < 140; i++) {
    try {
      const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf('index.html') >= 0) || t.find(x => x.type === 'page');
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); SRV.close(); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(4000);

  console.log('== B. 打开待机 500 强插页 ==');
  const hasHook = await ev(`typeof window.__kioskShowIdleLeaderboard`);
  ok(hasHook === 'function', '待机榜钩子可用', hasHook);
  await ev(`window.__kioskShowIdleLeaderboard(function(){}); 1`);

  let rows = [];
  for (let i = 0; i < 40; i++) {
    await sleep(700);
    rows = JSON.parse(await ev(`JSON.stringify(Array.prototype.filter.call(document.querySelectorAll('#lbList .lbr'), function(d){return d.className.indexOf('pad')<0;}).map(function(d){
      var rk=d.querySelector('.rkn'), nm=d.querySelector('.nmz'), sc=d.querySelector('.scz');
      return { cls:d.className, rank:rk?rk.textContent:'', name:nm?nm.textContent:'', score:sc?sc.textContent:'', raw:d.textContent };
    }))`) || '[]');
    if (rows.length >= 500 && rows[499].name) break;
  }
  ok(rows.length === 500, '榜面共 500 行', rows.length + ' 行');

  const blanks = rows.filter(r => r.cls.indexOf('blank') >= 0 || r.raw.indexOf('虚位以待') >= 0);
  ok(blanks.length === 0, '没有「虚位以待」/空白行', blanks.length + ' 个');
  const empties = rows.filter(r => !r.name || !r.score);
  ok(empties.length === 0, '500 行全部有昵称+分数', empties.length + ' 行空');

  console.log('== C. 真实行逐行比对（前 ' + real.length + ' 行必须一字不动）==');
  let mism = [];
  for (let i = 0; i < Math.min(real.length, rows.length); i++) {
    const a = rows[i], b = real[i];
    if (String(a.name) !== String(b.name) || Number(a.score) !== b.total || Number(a.rank) !== b.rank) {
      mism.push('#' + (i + 1) + ' dom=' + JSON.stringify([a.rank, a.name, a.score]) + ' cloud=' + JSON.stringify([b.rank, b.name, b.total]));
    }
  }
  ok(mism.length === 0, '真实玩家名次/昵称/分数零改动', mism.length ? mism.slice(0, 3).join(' | ') : (real.length + ' 行全部一致'));

  console.log('== D. 补位行（第 ' + (real.length + 1) + '~500 名）==');
  const fills = rows.slice(real.length);
  const tail = real.length ? real[real.length - 1].total : 500;
  ok(fills.length === 500 - real.length, '补位行数正确', fills.length);
  const fScores = fills.map(f => Number(f.score));
  ok(fScores.every(s => s >= 500), '补位分均 >= 500', Math.min(...fScores) + '~' + Math.max(...fScores));
  ok(fScores.every(s => s < tail), '补位分全部严格低于榜尾真实分(' + tail + ')', '最高 ' + Math.max(...fScores));
  let strictlyDown = true;
  for (let i = 1; i < fScores.length; i++) { if (fScores[i] >= fScores[i - 1]) { strictlyDown = false; break; } }
  ok(strictlyDown, '补位分严格递减、零回跳', fScores.slice(0, 6).join(' > ') + ' … ' + fScores.slice(-2).join(' > '));
  const badNames = fills.filter(f => !isXiName(f.name)).map(f => f.name);
  ok(badNames.length === 0, '补位昵称全部为 XI 谐音', badNames.length ? badNames.slice(0, 5).join(',') : fills.slice(0, 8).map(f => f.name).join(' / '));
  const dupNames = fills.length - new Set(fills.map(f => f.name)).size;
  ok(dupNames === 0, '补位昵称互不重复', '重复 ' + dupNames + ' 个');
  const realNames = new Set(real.map(r => r.name));
  const clash = fills.filter(f => realNames.has(f.name)).length;
  ok(clash === 0, '补位昵称不与真实玩家重名', clash + ' 个');

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v20_fill_board_1920.png'), Buffer.from(shot.result.data, 'base64'));
  // 榜尾 20 行特写
  await ev(`(function(){var lp=document.getElementById('lbViewport'); if(lp){lp.scrollTop=lp.scrollHeight;} return 1;})()`);
  await sleep(400);
  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v20_fill_tail_1920.png'), Buffer.from(shot2.result.data, 'base64'));
  console.log('   榜单尾部 20 行：');
  fills.slice(-20).forEach((f, i) => console.log('     ' + (real.length + fills.length - 20 + i + 1) + '  ' + f.name + '  ' + f.score));

  console.log('\n' + (fail === 0 ? '=== ALL PASS ===' : '=== HAS FAIL ===') + '  pass=' + pass + ' fail=' + fail);
  try { ws.close(); } catch (e) {}
  ch.kill(); SRV.close();
  setTimeout(() => process.exit(fail === 0 ? 0 : 1), 400);
})().catch(e => { console.log('FATAL', e && e.stack || e); try { SRV.close(); } catch (x) {} process.exit(1); });

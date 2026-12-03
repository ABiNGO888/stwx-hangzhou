// v24 验收：选定关卡时阿蜥跳到「所选卡片正中央」并缩小到 1/2 淡出
//   ① 选左卡 → enter.target == #cardL 中心（±2px），不含两卡中间
//   ② 选右卡 → enter.target == #cardR 中心（±2px）
//   ③ 落地尺寸 = 起飞尺寸 1/2；飞行途中像素确实落在卡片中心区域
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9472, WEB = 8968;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.JPG': 'image/jpeg', '.PNG': 'image/png' };
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream';
    const size = fs.statSync(f).size;
    const rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (rg) { const st = +rg[1], en = rg[2] ? +rg[2] : size - 1; r.writeHead(206, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + st + '-' + en + '/' + size, 'Content-Length': en - st + 1 }); fs.createReadStream(f, { start: st, end: en }).pipe(r); return; }
    r.writeHead(200, { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(f).pipe(r);
  } catch (e) { r.writeHead(500); r.end(); }
});
SRV.listen(WEB, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m + (v !== undefined ? '  [' + v + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (v !== undefined ? '  [' + v + ']' : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v24jump'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', 'http://127.0.0.1:' + WEB + '/dian3.html?nosw=1&kiosk=dian3'], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 280000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await sleep(8000);

  const cardC = side => ev(`(function(){var r=document.getElementById('${side === 'L' ? 'cardL' : 'cardR'}').getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),w:Math.round(r.width),h:Math.round(r.height)});})()`).then(JSON.parse);

  async function runSide(side, deg, shotName) {
    console.log('== 选 ' + (side === 'L' ? '左卡（前三关）' : '右卡（九龙救白蛇）'));
    await ev(`window.__dian3.setAngle(${deg})`);
    await sleep(220);
    const c = await cardC(side);
    await ev(`window.__dian3Press()`);
    await sleep(260);      // 蓄力 90ms + 飞行初段
    let info = JSON.parse(await ev(`JSON.stringify(window.__d3Hero.info())`));
    ok(!!info.enter, '进入选定动画', JSON.stringify(info.enter));
    if (info.enter) {
      ok(info.enter.side === side, '落点侧别 = 所选卡', info.enter.side);
      ok(near(info.enter.target.x, c.x, 2) && near(info.enter.target.y, c.y, 2),
        '落点 = 卡片正中央', 'target=' + info.enter.target.x + ',' + info.enter.target.y + ' card=' + c.x + ',' + c.y);
      const vw = await ev(`window.innerWidth`);
      ok(Math.abs(info.enter.target.x - vw / 2) > 40, '落点不是画面正中（不再是两卡之间）', 'targetX=' + info.enter.target.x + ' screenMid=' + vw / 2);
      ok(near(info.enter.sizeEnd, info.enter.size0 / 2, 0.6), '落地尺寸 = 起飞 1/2', info.enter.size0 + ' → ' + info.enter.sizeEnd);
    }
    // 飞行中段截图（翻滚球体在途中）
    await sleep(180);
    const shotMid = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(DIR, shotName.replace('.png', '_mid.png')), Buffer.from(shotMid.result.data, 'base64'));
    // 落点像素校验：等到飞行末段（t≈0.9 时抛物线归零，球正好压在卡片中心）
    let px = { n: -1, t: -1 };
    for (let i = 0; i < 26; i++) {
      const s = JSON.parse(await ev(`(function(){
        var t=window.__d3Hero.info().enter; if(!t) return JSON.stringify({n:-1,t:-1});
        if(t.t < 0.85) return JSON.stringify({n:-1,t:t.t});
        var c=document.getElementById('heroLayer'), cx=c.getContext('2d'), dpr=window.devicePixelRatio||1;
        var r=110; var x=t.target.x, y=t.target.y;
        var d=cx.getImageData(Math.round((x-r)*dpr), Math.round((y-r)*dpr), Math.round(2*r*dpr), Math.round(2*r*dpr)).data;
        var n=0; for(var k=3;k<d.length;k+=4) if(d[k]>8) n++;
        return JSON.stringify({n:n, t:t.t});
      })()`));
      if (s.n >= 0) { px = s; break; }
      await sleep(45);
    }
    ok(px.n > 30, '此时像素确实画在卡片中心区（说明落点生效）', 'paintedPx=' + px.n + ' t=' + px.t);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(DIR, shotName), Buffer.from(shot.result.data, 'base64'));
    await sleep(1600);
    const scene = await ev(`(function(){var g=document.getElementById('game');return g?g.className:'';})()`);
    ok(/on/.test(scene), '动画结束正常进入关卡（流程未卡）', 'game.class=' + scene);
  }

  await runSide('L', -28, 'v24_jump_left.png');
  await send('Page.reload');
  await sleep(8500);
  await runSide('R', 28, 'v24_jump_right.png');

  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})();

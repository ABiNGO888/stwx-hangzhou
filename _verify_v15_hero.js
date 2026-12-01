// [v17 2026-11-29] 本脚本原为 v15（canvas 只画一只站立帧）验收；阿蜥整体重做后改为
// 「像素级」复核：选关层里的阿蜥是否真的画在 #heroLayer 上、是不是游戏本体精灵 + 粉色舌头。
// 其余（几何/翻滚动画/按键流程）见 _verify_v17_hero.js。
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9419;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const SRV = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    let f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
SRV.listen(8923, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v15hero'),
    '--window-size=1920,1080', '--hide-scrollbars', 'http://127.0.0.1:8923/dian3.html?nosw=1'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 130; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('8923') >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); process.exit(1); }
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 3400));
  await ev(`window.__dian3.setAngle(0)`);
  await new Promise(r => setTimeout(r, 260));

  const S = JSON.parse(await ev(`(function(){
    var cv=document.getElementById('heroLayer');
    var info=window.__d3Hero?window.__d3Hero.info():null;
    return JSON.stringify({
      hasCanvas:!!cv, w:cv?cv.width:0, h:cv?cv.height:0,
      legacy:!!(document.getElementById('pendulum')||document.getElementById('heroCanvas')||document.getElementById('anchor')),
      info:info,
      heroTsrc:document.querySelector('script[src^="dian3_hero.js"]').getAttribute('src')
    });})()`));
  console.log('  [STATE]', JSON.stringify(S));
  ok(S.hasCanvas && S.w > 1000 && S.h > 500, '全屏阿蜥绘制层就绪', S.w + 'x' + S.h);
  ok(S.legacy === false, '旧的手工阿蜥 DOM（anchor/pendulum/heroCanvas）已移除');
  ok(!!S.info && S.info.poseReady === true, '游戏本体 360° 姿态表就绪', S.info && S.info.sprite);
  ok(/dian3_hero\.js\?v=[2-9]/.test(S.heroTsrc || ''), '阿蜥脚本版本 >= v2', S.heroTsrc);

  const P = JSON.parse(await ev(`(function(){
    var cv=document.getElementById('heroLayer'), ctx=cv.getContext('2d');
    var d=ctx.getImageData(0,0,cv.width,cv.height).data;
    var opaque=0,pink=0,green=0;
    for(var i=0;i<d.length;i+=4){
      if(d[i+3]>10){ opaque++;
        if(d[i]>200&&d[i+1]>80&&d[i+1]<190&&d[i+2]>130&&d[i+2]<210) pink++;
        if(d[i]<160&&d[i+1]>140&&d[i+2]<140) green++;
      }
    }
    return JSON.stringify({opaque:opaque,pink:pink,green:green,total:d.length/4});
  })()`));
  console.log('  [PIXELS]', JSON.stringify(P));
  ok(P.opaque > 2000, '画布上确实画了阿蜥+锚点', P.opaque + ' px');
  ok(P.pink > 60, '游戏同款粉色舌头已绘制', P.pink + ' px');
  ok(P.green > 800, '绿色阿蜥身体已绘制', P.green + ' px');

  ch.kill(); try { SRV.close(); } catch (e) {}
  console.log('\n=== V15(->V17) HERO PIXEL VERIFY ' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + '/' + (pass + fail) + ') ===');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

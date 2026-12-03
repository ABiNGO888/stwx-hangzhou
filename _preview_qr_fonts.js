// 预览：待机二维码两行卖点字改到码下方 —— 多套字体排版全幅截图供用户选择
// 不改权威文件，只在 CDP 里注入 CSS 渲染临时画面
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const WebSocket = require('ws');
const PORT = 9617, WEB = 9017;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const OUT = path.join(os.tmpdir(), 'qrfont');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
const URL = 'http://127.0.0.1:' + WEB + '/index.html?screen=1&nosw=1&kiosk=hz01';
const M = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRV = http.createServer((q, r) => {
  try {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(DIR, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    const ct = M[path.extname(f)] || 'application/octet-stream', size = fs.statSync(f).size;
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
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

const ZCOOL_CSS = fs.readFileSync(path.join(DIR, 'assets/fonts/zcool-fontface.css'), 'utf8');

// 每套方案的字体 + 描边 + 字号
const SCHEMES = [
  { key: 'A_douyin',  name: '方案A 抖音美好体',  font: "'DouyinSans QR','抖音美好体',system-ui,'Microsoft YaHei',sans-serif", weight: 400, size: 38, white: 1.5, dark: 2.5, ls: '.04em' },
  { key: 'B_zcool',   name: '方案B 站酷庆科黄油体', font: "'ZcoolQingKe QR',system-ui,'Microsoft YaHei',sans-serif", weight: 400, size: 40, white: 1.5, dark: 2.5, ls: '.02em' },
  { key: 'C_yahei',   name: '方案C 微软雅黑常规',  font: "'Microsoft YaHei',system-ui,sans-serif", weight: 400, size: 36, white: 2, dark: 2.5, ls: '.08em' },
  { key: 'D_sansmed', name: '方案D 系统黑体中等',  font: "system-ui,'PingFang SC','Microsoft YaHei',sans-serif", weight: 500, size: 36, white: 2, dark: 2.5, ls: '.06em' }
];

function schemeCss(s) {
  const sh = [
    `-${s.white}px -${s.white}px 0 #fff,${s.white}px -${s.white}px 0 #fff,-${s.white}px ${s.white}px 0 #fff,${s.white}px ${s.white}px 0 #fff,`,
    `0 -${s.white}px 0 #fff,0 ${s.white}px 0 #fff,-${s.white}px 0 0 #fff,${s.white}px 0 0 #fff,`,
    `-${s.dark}px -${s.dark}px 0 #0d2a16,${s.dark}px -${s.dark}px 0 #0d2a16,-${s.dark}px ${s.dark}px 0 #0d2a16,${s.dark}px ${s.dark}px 0 #0d2a16,`,
    `0 -${s.dark}px 0 #0d2a16,0 ${s.dark}px 0 #0d2a16,-${s.dark}px 0 0 #0d2a16,${s.dark}px 0 0 #0d2a16`
  ].join('');
  return `
    #gate{gap:16px;}
    #gate .slogan{order:2 !important;font-family:${s.font} !important;font-weight:${s.weight} !important;
      font-size:${s.size}px !important;line-height:1.28 !important;letter-spacing:${s.ls} !important;
      filter:drop-shadow(0 3px 6px rgba(0,0,0,.55)) !important;margin-top:6px;}
    #gate .slogan .ln::before{text-shadow:${sh} !important;}
    #gate .slogan .fill{font-weight:${s.weight} !important;}
    #gateHint{display:none !important;}
    #bgVideos video,#bgVideos .bgv{display:none !important;}
    #bgPoster{display:block !important;width:100%;height:100%;object-fit:cover;opacity:1 !important;}
    #lbWrap,#lbConfetti,#gate .fallback{display:none !important;}
    #gateHead{white-space:nowrap;}
  `;
}

(async () => {
  const prof = path.join(os.tmpdir(), 'cdp_qrfont');
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof,
    '--window-size=1707,960', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { console.log('TIMEOUT'); try { ch.kill(); } catch (e) {} SRV.close(); process.exit(2); }, 180000);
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
  const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const fp = path.join(OUT, n); fs.writeFileSync(fp, Buffer.from(r.result.data, 'base64')); console.log('  [shot] ' + fp); };
  const addStyle = async (css, id) => {
    await ev(`(function(){var old=document.getElementById('${id}');if(old)old.remove();var s=document.createElement('style');s.id='${id}';s.textContent=${JSON.stringify(css)};document.head.appendChild(s);return 'ok';})()`);
  };

  for (let i = 0; i < 60; i++) { await sleep(250); if ((await ev('document.readyState')) === 'complete') break; }
  await sleep(1500);

  // 注入 zcool 字体定义 + 基础：显示 gate、塞二维码占位、移动 slogan 到码下方、隐藏 hint
  await addStyle(ZCOOL_CSS, 'zcoolface');
  const base = await ev(`(function(){
    var gw=document.getElementById('gateWrap'), g=document.getElementById('gate');
    if(gw)gw.classList.remove('hidden'); if(g)g.classList.remove('hidden');
    var qr=document.getElementById('gateQr');
    if(qr){qr.innerHTML='<img src="logo/qr_mini.png" alt="qr" style="width:100%;height:100%;object-fit:contain;border-radius:10px;background:#fff;">';}
    var hd=document.getElementById('gateHead'); if(hd){hd.textContent='请用微信扫一扫启动游戏';hd.classList.remove('show');}
    return 'ok';})()`);
  console.log('base:', base);

  for (const s of SCHEMES) {
    await addStyle(schemeCss(s), 'preview_scheme');
    await ev('document.fonts.ready');
    await sleep(500);
    await shot(s.key + '.png');
    console.log('  scheme ' + s.name);
  }

  // 按键态：方案A 基础上让 .ghead 弹出（在二维码上方）
  await addStyle(schemeCss(SCHEMES[0]), 'preview_scheme');
  await ev(`(function(){var hd=document.getElementById('gateHead');if(hd){hd.textContent='微信扫一扫启动游戏';hd.classList.remove('show');void hd.offsetWidth;hd.classList.add('show');}return 'ok';})()`);
  await sleep(350);
  await shot('E_keypress.png');
  console.log('  scheme E 按键弹出态');

  clearTimeout(timer);
  try { ws.close(); } catch (e) {} try { ch.kill(); } catch (e) {} SRV.close();
  process.exit(0);
})().catch(e => { console.error('FATAL', e); try { SRV.close(); } catch (x) {} process.exit(1); });

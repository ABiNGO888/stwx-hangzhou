// 线上 SW 与弹层背景快速核验（不依赖 ready 的 promise）
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9399;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const URL = 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, n, x) { if (c) { pass++; console.log('  PASS ' + n + (x ? ' [' + x + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (x ? ' [' + x + ']' : '')); } }
(async () => {
  const ud = path.join(DIR, 'cdp_v9chk_' + Date.now());
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + ud,
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', URL], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 200000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('workbuddy.host') >= 0);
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
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  await send('Page.enable', {});
  await new Promise(r => setTimeout(r, 12000));

  const base = await ev(`(function(){ return JSON.stringify({
    href: location.href, sec: window.isSecureContext, hasSW: ('serviceWorker' in navigator),
    ctrl: navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : '',
    title: document.title
  }); })()`);
  console.log('BASE', base);
  const b = JSON.parse(base || '{}');
  ok(b.hasSW === true, '线上环境支持 Service Worker', 'secure=' + b.sec);
  ok(b.title === '杭州店3.0 · 超级舌阿蜥（双关卡版）', '网页标题正确', b.title);

  // 首访时 SW 还在 install（要拉预缓存清单），等它 active → reload 让它真正接管本页
  let regActive = '';
  for (let i = 0; i < 40; i++) {
    regActive = await ev(`(async function(){
      try {
        var rs = await navigator.serviceWorker.getRegistrations();
        for (var i=0;i<rs.length;i++){ if (rs[i].active) return 'active:' + rs[i].active.scriptURL; }
        return rs.length ? 'installing' : 'none';
      } catch(e){ return 'ERR ' + e.message; }
    })()`);
    if (/active:/.test(String(regActive))) break;
    await new Promise(r => setTimeout(r, 2500));
  }
  console.log('REG', regActive);
  ok(/active:.*sw\.js/.test(String(regActive)), 'SW 已安装并 active', String(regActive).slice(0, 70));

  // reload → 由 SW 接管，再验一次弹层没被重写
  await ev(`(function(){ location.reload(); return 1; })()`);
  await new Promise(r => setTimeout(r, 14000));
  const after = await ev(`(function(){
    return JSON.stringify({
      ctrl: navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : '',
      title: document.title
    });
  })()`);
  console.log('AFTER', after);
  const a = JSON.parse(after || '{}');
  ok(/sw\.js/.test(String(a.ctrl)), '重载后 SW 已接管本页', String(a.ctrl).slice(0, 70));

  // 打开选关弹层
  await ev(`(function(){ window.__kioskSessionAuthorized = true; window.__kioskSessionId = 'sw_sid'; window.__kioskAfterQrClosed(0); return 1; })()`);
  await new Promise(r => setTimeout(r, 7000));
  const st = await ev(`(function(){
    var L=document.getElementById('d3Layer'), F=document.getElementById('d3Frame');
    var d=F?F.contentDocument:null;
    var cs=L?getComputedStyle(L,'::after'):null;
    return JSON.stringify({
      open: !!(L && L.classList.contains('on')),
      bgImg: cs ? cs.backgroundImage.slice(0,90) : '',
      bgMask: cs ? (cs.maskImage||cs.webkitMaskImage||'').slice(0,60) : '',
      layerBg: L ? getComputedStyle(L).backgroundColor : '',
      innerTitle: d ? d.title : '',
      cards: d ? d.querySelectorAll('#cards .card').length : -1
    });
  })()`);
  console.log('PICK', st);
  const s = JSON.parse(st || '{}');
  ok(s.open === true, '选关弹层已打开');
  ok(s.layerBg === 'rgb(0, 0, 0)', '弹层底色 = 纯黑', s.layerBg);
  ok(/logo\.jpg/.test(String(s.bgImg)), '弹层背景 = 主视觉 Logo 图', String(s.bgImg).slice(0, 60));
  ok(/mask-image|radial/.test(String(s.bgMask)), 'Logo 带羽化遮罩（无硬边）');
  ok(/杭州店3\.0/.test(String(s.innerTitle)), '弹层内是选关页（未被 SW 重写）', s.innerTitle);
  ok(s.cards === 2, '两张关卡卡都在', 'cards=' + s.cards);

  // 截图
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result && shot.result.data) {
    require('fs').writeFileSync(path.join(DIR, 'v9_live_pick.png'), Buffer.from(shot.result.data, 'base64'));
    console.log('  SHOT v9_live_pick.png');
  }
  console.log('=== ' + pass + ' pass / ' + fail + ' fail ===');
  clearTimeout(timer); ch.kill();
  process.exit(fail ? 1 : 0);
})();

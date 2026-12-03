// [3.0 v10] 线上验收：桌面 + 手机横屏，确认待机画面 = 视频 + 两行字 + 启动码，无「立即开始」圆按钮
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9421;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const LIVE = process.argv[2] || 'https://hangzhou-dian3-20261128.app.workbuddy.host/?sharecode=5O7TQQ6JTR';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESK_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});

const CASES = [
  { tag: 'v10_live_desktop', vw: 1600, vh: 900, ua: DESK_UA, mobile: false },
  { tag: 'v10_live_ph_landscape', vw: 844, vh: 390, ua: IPHONE_UA, mobile: true }
];

let PASS = 0, FAIL = 0;
function ck(name, ok, extra) {
  if (ok) { PASS++; console.log('  \u2713 ' + name + (extra ? '  ' + extra : '')); }
  else { FAIL++; console.log('  \u2717 ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v10live'),
    '--window-size=1700,1000', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  const timer = setTimeout(() => { try { ch.kill(); } catch (e) {} process.exit(2); }, 240000);
  try {
    let pg = null;
    for (let i = 0; i < 120; i++) {
      try { const t = await gj('/json'); pg = t.find(x => x.type === 'page'); if (pg) break; } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
    if (!pg) throw new Error('no page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    let id = 0; const pd = new Map(); const errors = [];
    ws.on('message', m => {
      const o = JSON.parse(m);
      if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); }
      if (o.method === 'Runtime.exceptionThrown') { try { errors.push(o.params.exceptionDetails.exception.description || o.params.exceptionDetails.text); } catch (e) {} }
    });
    await new Promise(r => ws.on('open', r));
    const send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
    const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
    const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, name), Buffer.from(s.result.data, 'base64')); };
    await send('Runtime.enable'); await send('Page.enable');

    for (const c of CASES) {
      console.log('\n=== ' + c.tag + ' (' + c.vw + 'x' + c.vh + ') ===');
      await send('Emulation.setDeviceMetricsOverride', { width: c.vw, height: c.vh, deviceScaleFactor: 1, mobile: c.mobile });
      await send('Emulation.setUserAgentOverride', { userAgent: c.ua });
      await send('Page.navigate', { url: LIVE });
      await new Promise(r => setTimeout(r, 10000));
      for (let k = 0; k < 12; k++) {
        const ok = await ev(`(function(){var w=document.getElementById('gateWrap');var r=w?w.getBoundingClientRect():null;
          var qr=document.getElementById('gateQr');
          return !!(w && !w.classList.contains('hidden') && r && r.width>50 && qr && qr.querySelector('img'));})()`);
        if (ok) break;
        await new Promise(r => setTimeout(r, 3000));
      }
      await new Promise(r => setTimeout(r, 800));
      await shot(c.tag + '_idle.png');

      const infoJson = await ev(`(function(){
        function box(sel){var e=document.querySelector(sel);if(!e)return null;var s=getComputedStyle(e);var r=e.getBoundingClientRect();
          return {d:s.display,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};}
        var qr=document.getElementById('gateQr');
        var img=qr?qr.querySelector('img'):null;
        var sl=document.querySelector('#gate .slogan');
        var lns=sl?sl.querySelectorAll('.ln'):[];
        return JSON.stringify({
          title: document.title,
          href: location.href,
          ph: document.documentElement.classList.contains('ph'),
          big: !!window.__kioskBigScreen,
          phStart: !!document.getElementById('phStart'),
          gateWrap: box('#gateWrap'),
          qr: box('#gateQr'),
          qrImg: img ? (img.src||'').slice(0, 34) : 'none',
          qrImgW: img ? img.naturalWidth : 0,
          sloganLines: lns.length,
          slogan: box('#gate .slogan'),
          qrVisible: !!(window.__kioskQrVisible && window.__kioskQrVisible())
        }, null, 1);})()`);
      const info = JSON.parse(infoJson);
      console.log('  title:', info.title);
      console.log('  gate:', JSON.stringify({ ph: info.ph, big: info.big, qrVisible: info.qrVisible, qrImgW: info.qrImgW }));

      ck('网页标题正确', /杭州店3\.0/.test(info.title), info.title);
      ck('没有「立即开始」圆按钮', !info.phStart);
      ck('待机门禁层可见', !!info.gateWrap && info.gateWrap.w > 100, info.gateWrap && info.gateWrap.w + 'x' + info.gateWrap.h);
      ck('二维码容器可见', !!info.qr && info.qr.w > 50 && info.qr.h > 50, info.qr && info.qr.w + 'x' + info.qr.h);
      ck('二维码为真实码图', info.qrImg !== 'none' && info.qrImgW > 100, info.qrImgW + 'px');
      ck('两行卖点字', info.sloganLines === 2);
      ck('两行字在二维码上方', !!info.slogan && !!info.qr && (info.slogan.y + info.slogan.h) <= (info.qr.y + 4));

      if (c.mobile) {
        ck('手机端二维码已出（门店长期码）', info.qrImg !== 'none' && info.qrImgW > 100);
        await ev(`(function(){var el=document.elementFromPoint(Math.round(innerWidth*0.5), Math.round(innerHeight*0.12));
          if(el) el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:Math.round(innerWidth*0.5),clientY:Math.round(innerHeight*0.12)}));})()`);
        await new Promise(r => setTimeout(r, 4000));
        const layerOn = await ev(`!!(window.__d3LayerOpen && window.__d3LayerOpen())`);
        ck('手机点屏幕浮出双卡选关层', !!layerOn);
        if (layerOn) await shot(c.tag + '_pick.png');
        await ev(`(function(){try{window.__d3ClosePick();}catch(e){}})()`);
        await new Promise(r => setTimeout(r, 2500));
        const back = await ev(`(function(){var w=document.getElementById('gateWrap');return !!(w && !w.classList.contains('hidden'));})()`);
        ck('关层后回待机画面', !!back);
      }
    }

    // SW 接管检查
    const sw = await ev(`(async function(){
      try{
        var rs = await navigator.serviceWorker.getRegistrations();
        return JSON.stringify({n: rs.length, ctrl: !!navigator.serviceWorker.controller});
      }catch(e){ return 'err:'+e.message; }
    })()`);
    console.log('\nSW: ' + sw);

    console.log('JS 异常：' + (errors.length ? errors.slice(0, 3).join(' | ') : '无'));
  } catch (e) {
    FAIL++; console.log('ERR ' + e.message);
  }
  clearTimeout(timer);
  try { ch.kill(); } catch (e) {}
  console.log('\n=== ' + (FAIL === 0 ? 'PASS' : 'FAIL') + ' ===  ' + PASS + ' pass / ' + FAIL + ' fail');
  process.exit(FAIL === 0 ? 0 : 1);
})();

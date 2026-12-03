// [3.0 v10] 待机画面验收：手机竖屏 / 手机横屏 / 桌面 三档，
// 检查 ① 没有「立即开始」圆按钮 ② 二维码真实可见 ③ 两行卖点字在码上方 ④ 点屏幕能开选关层
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9411;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const BASE = process.argv[2] || 'http://127.0.0.1:8901/';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESK_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});

const CASES = [
  { tag: 'v10_ph_portrait', vw: 390, vh: 844, ua: IPHONE_UA, mobile: true },
  { tag: 'v10_ph_landscape', vw: 844, vh: 390, ua: IPHONE_UA, mobile: true },
  { tag: 'v10_desktop', vw: 1600, vh: 900, ua: DESK_UA, mobile: false }
];

let PASS = 0, FAIL = 0;
function ck(name, ok, extra) {
  if (ok) { PASS++; console.log('  \u2713 ' + name + (extra ? '  ' + extra : '')); }
  else { FAIL++; console.log('  \u2717 ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  let idx = 0;
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v10'),
    '--window-size=1700,1000', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  const timer = setTimeout(() => { try { ch.kill(); } catch (e) {} process.exit(2); }, 240000);
  try {
    let ws = null, pg = null;
    for (let i = 0; i < 120; i++) {
      try { const t = await gj('/json'); pg = t.find(x => x.type === 'page'); if (pg) break; } catch (e) {}
      await new Promise(r => setTimeout(r, 250));
    }
    if (!pg) throw new Error('no page');
    ws = new WebSocket(pg.webSocketDebuggerUrl);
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
      idx++;
      console.log('\n=== ' + c.tag + ' (' + c.vw + 'x' + c.vh + ') ===');
      await send('Emulation.setDeviceMetricsOverride', { width: c.vw, height: c.vh, deviceScaleFactor: 1, mobile: c.mobile });
      await send('Emulation.setUserAgentOverride', { userAgent: c.ua });
      await send('Page.navigate', { url: BASE + 'index.html?kiosk=hz01&nosw=1&_t=' + Date.now() });
      await new Promise(r => setTimeout(r, 9000));
      // 待机视频是轮播（含满屏舞蹈段，舞蹈段会临时收码）→ 轮询等"待机 + 有码"的稳定状态
      for (let k = 0; k < 10; k++) {
        const ok = await ev(`(function(){var w=document.getElementById('gateWrap');var r=w?w.getBoundingClientRect():null;
          return !!(w && !w.classList.contains('hidden') && r && r.width>50 && window.__kioskQrVisible && window.__kioskQrVisible());})()`);
        if (ok) break;
        await new Promise(r => setTimeout(r, 3000));
      }
      await new Promise(r => setTimeout(r, 600));
      await shot(c.tag + '_idle.png');

      const infoJson = await ev(`(function(){
        function box(sel){var e=document.querySelector(sel);if(!e)return null;var s=getComputedStyle(e);var r=e.getBoundingClientRect();
          return {d:s.display,v:s.visibility,pe:s.pointerEvents,x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};}
        var qr=document.getElementById('gateQr');
        var img=qr?qr.querySelector('img,canvas'):null;
        var sl=document.querySelector('#gate .slogan');
        var lns=sl?sl.querySelectorAll('.ln'):[];
        return JSON.stringify({
          ph: document.documentElement.classList.contains('ph'),
          big: !!window.__kioskBigScreen,
          phStart: box('#phStart'),
          gateWrap: box('#gateWrap'),
          qr: box('#gateQr'),
          qrChild: img? (img.tagName+(img.src?(' '+img.src.slice(0,42)):'')) : 'none',
          qrText: qr? (qr.textContent||'').trim().slice(0,20) : '',
          sloganLines: lns.length,
          sloganText: sl? (sl.textContent||'').trim() : '',
          slogan: box('#gate .slogan'),
          headText: (document.getElementById('gateHead')||{}).textContent,
          hintText: (document.getElementById('gateHint')||{}).textContent,
          qrVisible: !!(window.__kioskQrVisible && window.__kioskQrVisible())
        }, null, 1);})()`);
      const info = JSON.parse(infoJson);

      console.log('  gate:', JSON.stringify({ ph: info.ph, big: info.big, qrVisible: info.qrVisible, qrChild: info.qrChild }));
      console.log('  slogan:', JSON.stringify({ n: info.sloganLines, t: info.sloganText }));

      ck('没有「立即开始」圆按钮', !info.phStart);
      ck('门禁层可见（待机画面）', !!info.gateWrap && info.gateWrap.d !== 'none' && info.gateWrap.h > 0, info.gateWrap && info.gateWrap.w + 'x' + info.gateWrap.h);
      ck('二维码容器可见', !!info.qr && info.qr.d !== 'none' && info.qr.w > 0 && info.qr.h > 0, info.qr && info.qr.w + 'x' + info.qr.h);
      ck('二维码是真实码图（非「加载中」文字）', info.qrChild !== 'none' && !/加载中/.test(info.qrText), info.qrChild);
      ck('两行卖点字存在', info.sloganLines === 2, info.sloganText);
      ck('两行字在二维码上方', !!info.slogan && !!info.qr && (info.slogan.y + info.slogan.h) <= (info.qr.y + 4), 'slogan.y+h=' + (info.slogan.y + info.slogan.h) + ' qr.y=' + info.qr.y);

      // 点屏幕空白 → 手机/预览端应浮出双卡选关层（大屏走强制扫码门禁，按空格只重摆码，属预期）
      if (!c.mobile) { console.log('  - 大屏：走扫码门禁，点击只重摆码（跳过选关断言）'); continue; }
      await ev(`(function(){var el=document.elementFromPoint(Math.round(innerWidth*0.5), Math.round(innerHeight*0.14));
        if(!el) return 'no-el'; el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:Math.round(innerWidth*0.5),clientY:Math.round(innerHeight*0.14)})); return el.tagName+'#'+el.id+'.'+el.className;})()`);
      await new Promise(r => setTimeout(r, 3500));
      const layerOn = await ev(`!!(window.__d3LayerOpen && window.__d3LayerOpen())`);
      ck('点屏幕能浮出双卡选关层', !!layerOn);
      if (layerOn) await shot(c.tag + '_pick.png');
      // 关回待机
      await ev(`(function(){try{window.__d3ClosePick();}catch(e){}})()`);
      await new Promise(r => setTimeout(r, 2500));
      const backIdle = await ev(`(function(){var w=document.getElementById('gateWrap');return !!(w && !w.classList.contains('hidden') && !(window.__d3LayerOpen&&window.__d3LayerOpen()));})()`);
      ck('关层后回到待机画面', !!backIdle);
    }

    console.log('\nJS 异常：' + (errors.length ? errors.slice(0, 3).join(' | ') : '无'));
    ck('无 JS 异常', errors.length === 0);
  } catch (e) {
    FAIL++; console.log('ERR ' + e.message);
  }
  clearTimeout(timer);
  try { ch.kill(); } catch (e) {}
  console.log('\n=== ' + (FAIL === 0 ? 'PASS' : 'FAIL') + ' ===  ' + PASS + ' pass / ' + FAIL + ' fail');
  process.exit(FAIL === 0 ? 0 : 1);
})();

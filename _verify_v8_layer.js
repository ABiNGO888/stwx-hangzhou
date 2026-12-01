// v8 验收：待机画面 → 空格浮出两卡 → 阿蜥碰到卡 → 空格进入关卡
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const PORT = 9393;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const BASE = 'http://127.0.0.1:8901/index.html?nosw=1&kiosk=hz01';
const gj = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(c, name, extra) { if (c) { pass++; console.log('  PASS ' + name + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); } }

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v8'),
    '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', BASE], { stdio: 'ignore' });
  const timer = setTimeout(() => { ch.kill(); process.exit(2); }, 180000);
  let ws = null, send = null, ev = null;
  for (let i = 0; i < 120; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('8901') >= 0);
      if (pg) {
        ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) return 'EXC ' + JSON.stringify(r.result.exceptionDetails.text); return r.result && r.result.result ? r.result.result.value : null; };
        break;
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }

  await new Promise(r => setTimeout(r, 9000));
  await ev(`(function(){ try { if (window.__kioskShowQr) window.__kioskShowQr(); } catch(e){} return 1; })()`);
  await new Promise(r => setTimeout(r, 3500));

  // 1) 初始必须是店2.0 待机画面（无弹层）
  let s = JSON.parse(await ev(`(function(){
    var L=document.getElementById('d3Layer');
    return JSON.stringify({layerOpen:L?L.classList.contains('on'):null, href:location.pathname,
      gate:(function(){var g=document.getElementById('gate');return g?getComputedStyle(g).display:'no';})(),
      qr:(function(){var q=document.querySelector('#gateQr img');return !!q;})()});
  })()`));
  ok(s.layerOpen === false, '打开即待机画面（选关层未弹出）', JSON.stringify(s));
  ok(s.gate !== 'none' && s.qr, '待机二维码在屏上');

  // 2) 模拟「扫码已确认」→ 触发选关层（等同现场扫码确认后的行为）
  await ev(`(function(){ window.__kioskSessionAuthorized = true; window.__kioskSessionId = 'd3_test_sid'; window.__kioskAfterQrClosed(0); return 1; })()`);
  await new Promise(r => setTimeout(r, 4500));
  s = JSON.parse(await ev(`(function(){
    var L=document.getElementById('d3Layer'), F=document.getElementById('d3Frame');
    return JSON.stringify({open:L.classList.contains('on'), src:F?F.src:'', z:getComputedStyle(L).zIndex});
  })()`));
  ok(s.open === true, '选关层浮在待机画面上（未跳页）', s.src.slice(0, 80));
  ok(/overlay=1/.test(s.src) && /sid=d3_test_sid/.test(s.src), '弹层带 overlay=1 + sid 透传');

  // 3) 弹层内部：两卡 + 游戏本体阿蜥（真锚点钟摆），摆到极限能否「碰到」卡片
  //    [v17] 阿蜥改由 #heroLayer 一张全屏 canvas 画，几何从 __d3Hero.info() 取
  //    （overlapL/overlapR = 阿蜥包围盒与左右卡矩形各自的重叠像素）
  const geo = JSON.parse(await ev(`(function(){
    var F=document.getElementById('d3Frame').contentWindow, D=F.document;
    var cL=D.getElementById('cardL'), cR=D.getElementById('cardR');
    function r(e){var b=e.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),right:Math.round(b.right),bottom:Math.round(b.bottom)};}
    var amp=F.__d3Hero.amplitude();
    F.__dian3.setAngle(-amp); var hL=F.__d3Hero.info();
    F.__dian3.setAngle(amp);  var hR=F.__d3Hero.info();
    F.__dian3.setAngle(0);
    return JSON.stringify({heroLeft:hL, heroRight:hR, amp:amp, cardL:r(cL), cardR:r(cR), vw:innerWidth, vh:innerHeight});
  })()`));

  ok(geo.heroLeft.overlapL > 20 && geo.heroLeft.overlapL > geo.heroLeft.overlapR * 3, '阿蜥摆到左边时主要压左卡（左 ' + geo.heroLeft.overlapL + 'px / 右 ' + geo.heroLeft.overlapR + 'px）');
  ok(geo.heroRight.overlapR > 20 && geo.heroRight.overlapR > geo.heroRight.overlapL * 3, '阿蜥摆到右边时主要压右卡（右 ' + geo.heroRight.overlapR + 'px / 左 ' + geo.heroRight.overlapL + 'px）');
  ok(geo.heroLeft.overlapL > 20, '阿蜥与卡片纵向重叠足够（' + geo.heroLeft.overlapL + 'px）');
  ok(geo.amp >= 20 && geo.amp <= 36, '摆幅按几何自动适配（' + geo.amp + '°）');
  ok(geo.cardL.w > 300 && geo.cardR.w > 300, '两张卡尺寸足够大', 'w=' + geo.cardL.w + '/' + geo.cardR.w);
  ok(Math.abs(geo.cardL.w - geo.cardR.w) < 6, '左右卡等宽');
  ok(geo.cardL.right < geo.cardR.x, '左右卡不重叠', 'gap=' + (geo.cardR.x - geo.cardL.right) + 'px');

  // 4) 截图（待机 + 弹层）
  await new Promise(r => setTimeout(r, 800));
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v8_pick_overlay.png'), Buffer.from(shot.result.data, 'base64'));

  // 5) 空格 → 进入第一关（左侧=前三关）
  await ev(`(function(){ var F=document.getElementById('d3Frame').contentWindow; F.__dian3.setAngle(-30); return 1; })()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await new Promise(r => setTimeout(r, 3000));
  let st = JSON.parse(await ev(`(function(){var F=document.getElementById('d3Frame').contentWindow;return JSON.stringify(F.__dian3.state());})()`));
  ok(st.active === true && st.order[0] === 'pre', '空格后进入左卡对应的前三关', 'order=' + st.order.join(','));

  // 6) 关卡内：弹层仍开着（不跳页），游戏 iframe 已加载
  let g = JSON.parse(await ev(`(function(){
    var F=document.getElementById('d3Frame').contentWindow, D=F.document;
    var gf=D.getElementById('gameFrame');
    return JSON.stringify({layerOpen:document.getElementById('d3Layer').classList.contains('on'),
      gameOn:D.getElementById('game').classList.contains('on'), src:(gf.src||'').slice(0,90)});
  })()`));
  ok(g.layerOpen === true && g.gameOn === true, '关卡全屏在弹层内运行（页面未跳转）');
  ok(/skipgate=1/.test(g.src) && /sid=d3_test_sid/.test(g.src), '前三关 iframe 带 skipgate+sid 免二次扫码', g.src.slice(0, 70));

  await new Promise(r => setTimeout(r, 2500));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v8_in_game.png'), Buffer.from(shot.result.data, 'base64'));

  // 7) 直接返回待机（模拟结算页点「返回待机画面」）
  await ev(`(function(){ window.postMessage({source:'dian3-host',cmd:'close'},'*'); return 1; })()`);
  await new Promise(r => setTimeout(r, 2500));
  s = JSON.parse(await ev(`(function(){
    var L=document.getElementById('d3Layer'), F=document.getElementById('d3Frame');
    var g=document.getElementById('gate');
    return JSON.stringify({open:L.classList.contains('on'), src:F.src, gate:g?getComputedStyle(g).display:'no'});
  })()`));
  ok(s.open === false, '「返回待机」后弹层关闭');
  ok(s.gate !== 'none', '回到店2.0 待机画面（二维码重新出现）');

  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v8_back_idle.png'), Buffer.from(shot.result.data, 'base64'));

  console.log('\n=== ' + pass + ' pass / ' + fail + ' fail ===');
  clearTimeout(timer); ws.close(); ch.kill();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

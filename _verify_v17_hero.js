// v17 选关页阿蜥（游戏本体素材 + 真锚点摆动 + 选定翻滚跳入中央淡出）验收
// 覆盖：素材就绪 / 几何（锚点在卡片上方、阿蜥压到两侧卡）/ 摆幅自动适配 /
//       空格 → 1s 翻滚动画期间锁定 → 动画结束才切关卡 / 结算返回选关恢复摆动
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9411;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIR = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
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
SRV.listen(8907, '127.0.0.1');
const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej); });

let pass = 0, fail = 0;
function ok(c, msg, extra) {
  if (c) { pass++; console.log('  ✔ ' + msg + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  ✘ ' + msg + (extra ? '  [' + extra + ']' : '')); }
}

(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v17v'),
    '--window-size=1920,1080', '--hide-scrollbars', 'http://127.0.0.1:8907/dian3.html?nosw=1'], { stdio: 'ignore' });
  let ws, send, ev;
  for (let i = 0; i < 130; i++) {
    try {
      const t = await gj('/json');
      const pg = t.find(x => x.type === 'page' && x.url.indexOf('8907') >= 0);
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
  await new Promise(r => setTimeout(r, 3200));

  console.log('== 1. 素材与挂载');
  const info = JSON.parse(await ev(`JSON.stringify(window.__d3Hero?window.__d3Hero.info():null)`));
  ok(!!info, '阿蜥渲染器已挂载（__d3Hero）');
  ok(info && info.poseReady === true, '游戏本体 360° 姿态表已解码', info && info.sprite);
  ok(info && info.curlReady === true, '游戏本体团身翻滚表已解码', info && info.curl);
  ok(info && /axi_tongue_24_288_grid/.test(info.sprite), '用的是游戏里那只阿蜥（axi_tongue_24_288_grid.png）');
  const legacy = JSON.parse(await ev(`JSON.stringify({
    pendulum: !!document.getElementById('pendulum'),
    anchorDom: !!document.getElementById('anchor'),
    heroCanvas: !!document.getElementById('heroCanvas'),
    layer: !!document.getElementById('heroLayer'),
    heroCanvasW: (document.getElementById('heroLayer')||{}).width||0
  })`));
  ok(legacy.pendulum === false && legacy.anchorDom === false && legacy.heroCanvas === false, 'CSS 拼的旧阿蜥（rope/pendulum/heroCanvas）已彻底移除');
  ok(legacy.layer === true && legacy.heroCanvasW > 1000, '新绘制层 #heroLayer 全屏就绪', 'w=' + legacy.heroCanvasW);

  console.log('== 2. 真实锚点几何');
  const geo = JSON.parse(await ev(`(function(){
    var h=window.__d3Hero.info(), z=document.getElementById('anchorZone').getBoundingClientRect();
    var cL=document.getElementById('cardL').getBoundingClientRect(), cR=document.getElementById('cardR').getBoundingClientRect();
    return JSON.stringify({h:h, zone:{t:Math.round(z.top),b:Math.round(z.bottom)}, cardL:{t:Math.round(cL.top),r:Math.round(cL.right),w:Math.round(cL.width)}, cardR:{t:Math.round(cR.top),l:Math.round(cR.left),w:Math.round(cR.width)}});
  })()`));
  const H = geo.h;
  ok(H.anchor.y > geo.zone.t && H.anchor.y < geo.zone.b, '锚点落在悬挂区里（真实支点）', 'ay=' + H.anchor.y);
  ok(H.anchor.y < geo.cardL.t, '锚点在卡片上方（吊在卡片之上）', 'ay=' + H.anchor.y + ' < cardTop=' + geo.cardL.t);
  ok(H.rope > H.size * 0.5, '绳长足够（阿蜥不是贴在锚点上）', 'rope=' + H.rope + ' size=' + H.size);
  ok(H.size > 150, '阿蜥尺寸够大（可见高度约半张卡宽）', 'size=' + H.size);
  ok(H.amp >= 20 && H.amp <= 36, '摆幅按几何自动适配', 'amp=' + H.amp + '°');

  console.log('== 3. 摆到两侧都能压到卡片');
  const amp = H.amp;
  await ev(`window.__dian3.setAngle(${-amp})`);
  await new Promise(r => setTimeout(r, 260));
  const L = JSON.parse(await ev(`JSON.stringify(window.__d3Hero.info())`));
  await ev(`window.__dian3.setAngle(${amp})`);
  await new Promise(r => setTimeout(r, 260));
  const R = JSON.parse(await ev(`JSON.stringify(window.__d3Hero.info())`));
  ok(L.body.x < H.anchor.x - 20, '左极限时阿蜥确实摆到了锚点左侧', 'x=' + L.body.x + ' anchor=' + H.anchor.x);
  ok(R.body.x > H.anchor.x + 20, '右极限时阿蜥确实摆到了锚点右侧', 'x=' + R.body.x);
  ok(L.overlapL > 0 && L.overlapR === 0, '左极限只压左卡（右卡不碰）', 'L=' + L.overlapL + ' R=' + L.overlapR);
  ok(R.overlapR > 0 && R.overlapL === 0, '右极限只压右卡（左卡不碰）', 'L=' + R.overlapL + ' R=' + R.overlapR);
  ok(Math.abs(R.body.y - L.body.y) < 3, '两端高度一致（对称钟摆）', 'dy=' + Math.abs(R.body.y - L.body.y));

  console.log('== 4. 空格 → 翻滚动画 → 切关卡');
  await ev(`window.__dian3.setAngle(${-amp})`);
  const t0 = Date.now();
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await new Promise(r => setTimeout(r, 320));
  const midState = JSON.parse(await ev(`JSON.stringify({
    mode: window.__d3Hero.info().mode,
    pickVisible: getComputedStyle(document.getElementById('pick')).display !== 'none',
    leaving: document.getElementById('pick').classList.contains('leaving'),
    gameOn: document.getElementById('game').classList.contains('on'),
    active: window.__dian3.state().active
  })`));
  ok(midState.mode === 'enter', '按下空格后进入翻滚动画（mode=enter）', JSON.stringify(midState));
  ok(midState.pickVisible === true && midState.gameOn === false, '动画期间仍停在选关页（还没切关卡）');
  ok(midState.leaving === true, '选关卡片同步压暗（leaving）');
  // 动画中途再按空格：不应重复触发、也不应跳过动画
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await new Promise(r => setTimeout(r, 200));
  const stillEnter = await ev(`window.__d3Hero.info().mode`);
  ok(stillEnter === 'enter', '动画期间再按空格不会打断/重入', 'mode=' + stillEnter);

  // 等动画结束 + 关卡加载
  let switched = false, switchMs = 0;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 100));
    const on = await ev(`document.getElementById('game').classList.contains('on')`);
    if (on) { switched = true; switchMs = Date.now() - t0; break; }
  }
  ok(switched, '翻滚动画结束后切到关卡', 't=' + switchMs + 'ms');
  ok(switchMs >= 900 && switchMs <= 2600, '切关时刻落在 1 秒动画之后（不是立刻切）', switchMs + 'ms');
  const inGame = JSON.parse(await ev(`JSON.stringify({
    order: window.__dian3.state().order,
    src: (document.getElementById('gameFrame').src||'').slice(0,80),
    heroMode: window.__d3Hero.info().mode
  })`));
  ok(inGame.order[0] === 'pre', '左极限选中的是左卡（前三关先玩）', inGame.order.join(','));
  ok(/skipgate=1/.test(inGame.src), '前三关 iframe 正常带 skipgate=1', inGame.src.slice(0, 60));
  ok(inGame.heroMode === 'idle', '进关卡后阿蜥绘制停止（idle，不空转）', inGame.heroMode);

  console.log('== 5. 一关结束 → 回选择画面 → 另一关完成 → 结算 → 再玩一次回到选关');
  // [v27] 一张卡 = 一关：forceDone 一次就回选关，不再连推两关；第二关用 markDone + finishNow 补齐
  await ev(`(function(){ window.__dian3.forceDone('pre', 123, true); return 1; })()`);
  await new Promise(r => setTimeout(r, 900));
  const back1 = JSON.parse((await ev(`JSON.stringify((function(){try{var p=window.__dian3.progress();return {pick:p.pickShown, done:!!(p.cardL&&p.cardL.done), result:p.resultShown, swing:p.swingRunning, sess:p.sess, title:p.title};}catch(e){return {err:String((e&&e.message)||e)};}})())`)) || '{}');
  ok(back1.pick === true && back1.done === true && back1.result === false && back1.swing === true,
    'v27：过关后回到选择画面、左卡标已过关、阿蜥继续摆', JSON.stringify(back1));
  await ev(`(function(){ try{ window.__dian3.markDone('l4', 456, true); window.__dian3.finishNow(); }catch(e){} return 1; })()`);
  await new Promise(r => setTimeout(r, 900));
  const res = JSON.parse(await ev(`JSON.stringify({
    resultShown: getComputedStyle(document.getElementById('result')).display !== 'none',
    total: document.getElementById('grandTotal').textContent
  })`));
  ok(res.resultShown === true && res.total === '579', '两关分数直接相加进结算', 'total=' + res.total);
  await ev(`document.getElementById('againBtn').click()`);
  await new Promise(r => setTimeout(r, 600));
  const back = JSON.parse(await ev(`JSON.stringify({
    pickVisible: getComputedStyle(document.getElementById('pick')).display !== 'none',
    leaving: document.getElementById('pick').classList.contains('leaving'),
    heroMode: window.__d3Hero.info().mode,
    heroAngle: window.__d3Hero.info().angle
  })`));
  ok(back.pickVisible === true && back.leaving === false, '回选关页：卡片恢复亮度', JSON.stringify(back));
  ok(back.heroMode === 'swing', '回选关页：阿蜥重新挂上锚点摆动', back.heroMode);
  await ev(`window.__dian3.setAngle(0)`);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(DIR, 'v17_verify_final.png'), Buffer.from(shot.result.data, 'base64'));

  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  ch.kill();
  try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.log('FATAL', e); process.exit(1); });

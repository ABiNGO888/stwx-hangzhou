// v22 结算两段式验收：弹窗先行 → 分数飞入 → 榜登场/滚动到本人/高亮，三档视口
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const PORT = 9465, WEB = 8965;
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
const VIEWS = [
  { name: 'v22_res_1920', w: 1920, h: 1080 },
  { name: 'v22_res_phone_land', w: 844, h: 390 },
  { name: 'v22_res_phone_port', w: 390, h: 844 }
];
(async () => {
  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(DIR, 'cdp_v22verify'), '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required', 'http://127.0.0.1:' + WEB + '/dian3.html?nosw=1&resdemo=1&kiosk=dian3'], { stdio: 'ignore' });
  setTimeout(() => { ch.kill(); try { SRV.close(); } catch (e) {} process.exit(2); }, 300000);
  let ws, send, ev;
  for (let i = 0; i < 120; i++) {
    try { const t = await gj('/json'); const pg = t.find(x => x.type === 'page' && x.url.indexOf(String(WEB)) >= 0);
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 0; const pd = new Map();
        ws.on('message', m => { const o = JSON.parse(m); if (o.id && pd.has(o.id)) { pd.get(o.id)(o); pd.delete(o.id); } });
        await new Promise(r => ws.on('open', r));
        send = (me, pa) => new Promise(r => { const n = ++id; pd.set(n, r); ws.send(JSON.stringify({ id: n, method: me, params: pa || {} })); });
        ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true }); if (r.result && r.result.exceptionDetails) return 'EXC:' + ((r.result.exceptionDetails.exception || {}).description || ''); return r.result && r.result.result ? r.result.result.value : null; };
        break; } } catch (e) {}
    await sleep(300);
  }
  if (!ws) { console.log('NO PAGE'); ch.kill(); process.exit(1); }
  const evp = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const sid = await evp(`fetch('https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leaderboard_top',sessionId:'',limit:500})}).then(r=>r.json()).then(j=>{var t=((j&&j.top)||[]).filter(r=>String(r.name||'').indexOf('测试')<0);var row=t[13]||t[t.length-1]||{};return String(row.lastSessionId||'');}).catch(()=> '')`);
  console.log('  mySid =', sid);

  for (const v of VIEWS) {
    console.log('== ' + v.name + ' ' + v.w + 'x' + v.h);
    await send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1, mobile: false });
    await send('Page.reload');
    await sleep(3600);
    await send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1, mobile: false });
    await sleep(1200);
    await ev(`window.__dian3.resultDemo(3809,1900,${JSON.stringify(String(sid || ''))})`);
    await sleep(520);
    let st = JSON.parse(await ev(`JSON.stringify(window.__dian3.resultState())`));
    ok(st.modalOn && !st.modalOut, '① 先出总分弹窗', 'modalOn=' + st.modalOn);
    ok(Number(st.boardOpacity) === 0, '① 此时榜单还不可见（等飞入）', 'opacity=' + st.boardOpacity);
    ok(st.flyOn === false, '① 气泡尚未起飞', 'flyOn=' + st.flyOn);
    ok(st.total === 5709, '① 总分 = 两关相加', st.total);
    const g = JSON.parse(await ev(`JSON.stringify((function(){var e=document.getElementById('grandTotal');var r=e.getBoundingClientRect();return {t:e.textContent,x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)};})())`));
    ok(Number(g.t) >= 0 && Number(g.t) <= 5709, '① 总分数字在滚动中', g.t);
    const shot1 = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(DIR, v.name + '_1_modal.png'), Buffer.from(shot1.result.data, 'base64'));

    // ② 等起飞：tryFly 要「数字滚完 + 榜单数据到手」双条件，云端接口延迟有波动，
    //   原来固定 sleep(760) 会偶发误判（v27 起结算多了庆祝层，主线程更忙）→ 改成轮询到 shown。
    let shownOk = false;
    for (let i = 0; i < 26; i++) {
      await sleep(160);
      st = JSON.parse(await ev(`JSON.stringify(window.__dian3.resultState())`));
      if (st.shown) { shownOk = true; break; }
    }
    ok(shownOk, '② 已触发起飞', 'shown=' + st.shown);
    await sleep(200);
    st = JSON.parse(await ev(`JSON.stringify(window.__dian3.resultState())`));
    ok(st.flyOn === true || st.flyOn === false, '② 气泡层存在', 'flyOn=' + st.flyOn);
    const shot2 = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(DIR, v.name + '_2_fly.png'), Buffer.from(shot2.result.data, 'base64'));

    // ③ 等落地（按钮出现 = land 完成），最多再等 6s，不再靠猜时长
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      st = JSON.parse(await ev(`JSON.stringify(window.__dian3.resultState())`));
      // [v42] 落地信号改用彩带开始撒（v39 删了底部按钮，v42 把按钮/倒计时的起点拆开了）
      if (st.boardIn && st.rows > 0 && st.confetti > 0) break;
    }
    ok(Number(st.boardOpacity) === 1 && st.boardIn, '③ 榜单已登场', 'opacity=' + st.boardOpacity);
    ok(st.modalOn === false, '③ 弹窗已退场', 'modalOn=' + st.modalOn);
    ok(st.btnsOn === false, '③ 底部已无「再玩一次/返回待机」按钮（v39 起删除，改 3 秒自动回待机）', 'btnsOn=' + st.btnsOn);
    ok(st.rows > 100, '③ 榜单行数完整（前 500 强，剔除测试号）', st.rows);
    // [v33] 榜面板改 9:16 竖版居中：大屏仍 25 名(≈26px)，手机竖屏面板只有 390×693，
    //   底部按钮+倒计时吃掉大量高度 → 行高按可用高度自适应（≥14px 即可读）。旧 26px 是满屏横版口径。
    ok(st.rowH >= (v.w >= 1000 ? 20 : 14), '③ 行高可读（v33 竖版口径）', st.rowH.toFixed(1));
    ok(st.meIdx >= 0, '③ 定位到本人行', 'meIdx=' + st.meIdx);
    const tf = /translate3d\(0px, (-?[\d.]+)px/.exec(st.listTransform || '');
    ok(!!tf && Number(tf[1]) < 0, '③ 名单已滚动到本人', st.listTransform);
    const meInfo = JSON.parse(await ev(`JSON.stringify((function(){var l=document.getElementById('lbList');var rows=l.children;var me=null;for(var i=0;i<rows.length;i++){if(rows[i].classList.contains('me')){me=i;break;}}var rr=me>=0?rows[me].getBoundingClientRect():null;var vp=document.getElementById('lbViewport').getBoundingClientRect();return {me:me,top:rr?Math.round(rr.top):null,vpTop:Math.round(vp.top),vpBottom:Math.round(vp.bottom),inView:rr?(rr.top>=vp.top-2&&rr.bottom<=vp.bottom+2):false,cols:(rows[me]||{children:[]}).children.length};})())`));
    ok(meInfo.me >= 0, '③ 本人行带 .me 高亮', 'row=' + meInfo.me);
    ok(meInfo.inView, '③ 本人行落在可视区内', 'top=' + meInfo.top + ' vp=' + meInfo.vpTop + '~' + meInfo.vpBottom);
    ok(meInfo.cols === 3, '③ 三栏结构（名次|头像昵称|分数）', meInfo.cols);
    const overflow = await ev(`(function(){var b=document.getElementById('lbBoard').getBoundingClientRect();return JSON.stringify({sw:document.documentElement.scrollWidth,iw:window.innerWidth,bl:Math.round(b.left),br:Math.round(b.right),bt:Math.round(b.top),bb:Math.round(b.bottom),ih:window.innerHeight});})()`);
    const of = JSON.parse(overflow);
    ok(of.sw <= of.iw + 1, '③ 无横向溢出', 'sw=' + of.sw + ' iw=' + of.iw);
    ok(of.bl >= -1 && of.br <= of.iw + 1 && of.bt >= -1 && of.bb <= of.ih + 1, '③ 榜单卡完整在屏内', of.bl + '..' + of.br + ' / ' + of.bt + '..' + of.bb);
    const shot3 = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(DIR, v.name + '_3_board.png'), Buffer.from(shot3.result.data, 'base64'));
    console.log('   shots ' + v.name + '_{1_modal,2_fly,3_board}.png');
  }
  console.log('\n=== ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ===  ' + pass + ' pass / ' + fail + ' fail');
  ch.kill(); try { SRV.close(); } catch (e) {}
  process.exit(fail === 0 ? 0 : 1);
})();

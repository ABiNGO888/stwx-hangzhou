// 本地只读验收：加载真实 index.html，检查快乐体卖点字渲染，不写线上任何东西
'use strict';
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');
const PORT = 9345;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = 'http://127.0.0.1:8899/index.html?kiosk=a1check';
// 全局超时保护：任何 CDP hang 都在 45 秒后强制退出，避免卡死
const HARD_TIMEOUT = setTimeout(() => { console.log('VERIFY TIMEOUT (hard)'); try { process.exit(2); } catch (e) {} }, 45000);

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function getJSON(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej);
  });
}

(async () => {
  const udd = 'C:\\Users\\Administrator.DESKTOP-VBCVPMR\\AppData\\Local\\Temp\\kuaile-cdp-' + Date.now();
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + udd,
    '--window-size=1280,720', 'about:blank'
  ], { stdio: 'ignore' });

  let targets;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJSON('http://127.0.0.1:' + PORT + '/json/list'); if (targets.length) break; } catch (e) {}
    await sleep(250);
  }
  if (!targets || !targets.length) { console.log('VERIFY FAIL: chrome target 不可用'); chrome.kill(); process.exit(1); }
  const page = targets.find(t => t.type === 'page');
  const WebSocket = globalThis.WebSocket;
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method) events.push(m);
  };
  const send = (method, params) => new Promise(res => {
    const myId = ++id; pending.set(myId, res);
    ws.send(JSON.stringify({ id: myId, method, params: params || {} }));
  });
  const evalJS = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.navigate', { url: BASE });
  // 等待文档加载 + 字体网络到位
  for (let i = 0; i < 40; i++) { if (await evalJS('document.readyState') === 'complete') break; await sleep(250); }
  await sleep(1500);
  // 强制显示待机层 + 设定真实侧栏宽度（模拟大屏黑边），不写任何文件
  await evalJS(`(function(){
    var r=document.documentElement; r.style.setProperty('--sx-w','656px');
    var bg=document.getElementById('bgSides');
    if(bg){bg.hidden=false; bg.style.display='block'; bg.removeAttribute('hidden');}
    document.body.classList.remove('kiosk-playing');
    return true;
  })()`);
  await sleep(500);

  const result = await evalJS(`(function(){
    var out={};
    out.url=location.href;
    out.title=document.title;
    out.sxw=getComputedStyle(document.documentElement).getPropertyValue('--sx-w').trim();
    var bg=document.getElementById('bgSides');
    out.bgDisplay=bg?getComputedStyle(bg).display:'NO_BG';
    var slog=document.querySelector('#bgSides .sx-qr .slogan');
    out.sloganExists=!!slog;
    if(slog){
      var cs=getComputedStyle(slog);
      out.sloganFont=cs.fontFamily;
      out.sloganFontSize=cs.fontSize;
      var ln=slog.querySelector('.ln');
      out.lnText=ln?ln.getAttribute('data-text'):null;
      var fill=ln?ln.querySelector('.fill'):null;
      if(fill){var fs=getComputedStyle(fill);out.fillColor=fs.webkitTextFillColor;out.fillBg=fs.backgroundImage.slice(0,60);}
      var before=ln?getComputedStyle(ln,'::before'):null;
      out.beforeContent=before?before.content:null;
    }
    var qr=document.querySelector('#bgSides .sx-qr img');
    if(qr){out.qrSrc=qr.getAttribute('src');out.qrComplete=qr.complete;out.qrNaturalW=qr.naturalWidth;}
    // 字体是否真正加载可用
    out.fontKuaiLe=document.fonts.check('32px "KuaiLe QR"');
    out.fontDouyin=document.fonts.check('32px "DouyinSans QR"');
    out.fontsStatus=document.fonts.status;
    return out;
  })()`);

  // 收集页面级 JS 错误与 console error
  const errs = [];
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') {
      const d = e.params.exceptionDetails;
      errs.push('EXCEPTION: ' + (d.exception && d.exception.description ? d.exception.description : d.text));
    }
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') {
      const en = e.params.entry;
      // favicon.ico 404 是浏览器默认请求，与游戏资源/本次改动无关，不计入
      if (/favicon\.ico/.test(en.url || '')) return;
      errs.push('LOG_ERROR: ' + en.text + ' @ ' + (en.url || '(no url)'));
    }
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') {
      errs.push('CONSOLE_ERROR: ' + e.params.args.map(a => a.value || a.description || '').join(' '));
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result && shot.result.data) {
    fs.writeFileSync('C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_verify_tmp\\_verify_kuaile_local.png', Buffer.from(shot.result.data, 'base64'));
  }

  console.log('=== VERIFY RESULT ===');
  console.log(JSON.stringify(result, null, 2));
  console.log('=== PAGE ERRORS (' + errs.length + ') ===');
  errs.forEach(e => console.log('  ' + e.slice(0, 300)));

  // 判定
  const checks = [];
  checks.push(['待机层显示', result.bgDisplay === 'block']);
  checks.push(['卖点字 DOM 存在', result.sloganExists === true]);
  checks.push(['快乐体已加载', result.fontKuaiLe === true]);
  checks.push(['第一行文案', result.lnText === '全网爆款微信小游戏']);
  checks.push(['渐变填充生效', /rgba\(0, 0, 0, 0\)|transparent/.test(result.fillColor || '') && /linear-gradient/.test(result.fillBg || '')]);
  checks.push(['描边层存在', /爆款/.test(result.beforeContent || '')]);
  checks.push(['二维码已加载', result.qrComplete === true && result.qrNaturalW > 0]);
  checks.push(['无 JS 错误', errs.length === 0]);
  let pass = 0;
  console.log('=== CHECKS ===');
  checks.forEach(([n, ok]) => { console.log('  ' + (ok ? 'PASS' : 'FAIL') + ' ' + n); if (ok) pass++; });
  console.log('\n' + (pass === checks.length ? '=== KUAILE LOCAL VERIFY PASS (' + pass + '/' + checks.length + ') ===' : '=== KUAILE LOCAL VERIFY FAIL (' + pass + '/' + checks.length + ') ==='));

  clearTimeout(HARD_TIMEOUT);
  ws.close(); chrome.kill();
  process.exit(pass === checks.length ? 0 : 1);
})().catch(e => { console.error('VERIFY ERROR', e); process.exit(1); });

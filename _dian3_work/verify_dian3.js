/* 杭州店3.0 选择页 + 串联逻辑只读验收（CDP）。
   验证：锚点摆动→高亮、两卡10帧轮播、空格/点击选择、串联顺序、失败继续、总分相加、上报钩子。*/
const http = require('http');
const { spawn } = require('child_process');
const PORT = 9345;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:8901/dian3.html';

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=' + PORT,
    '--user-data-dir=C:\\Users\\Administrator.DESKTOP-VBCVPMR\\WorkBuddy\\2026-07-12-13-13-39\\super_tongue_wx\\_dian3_work\\cdp_profile',
    '--window-size=1920,1080', URL
  ], { stdio: 'ignore' });

  const timer = setTimeout(() => { console.error('TIMEOUT'); chrome.kill(); process.exit(2); }, 45000);
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await getJSON('/json'); if (targets.find(t => t.type === 'page')) break; } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }
  const page = targets.find(t => t.type === 'page' && t.url.includes('dian3.html'));
  if (!page) { console.error('NO PAGE'); chrome.kill(); process.exit(2); }

  const WebSocket = require('ws');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  await new Promise(r => ws.on('open', r));
  function send(method, params) {
    return new Promise(res => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params: params || {} })); });
  }
  async function evalJS(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result && r.result.result ? r.result.result.value : null;
  }
  await new Promise(r => setTimeout(r, 800));

  const checks = [];
  function ck(name, ok, detail) { checks.push([name, !!ok, detail || '']); }

  // 1. 选择页可见、两卡、标题
  ck('选择页可见', await evalJS("getComputedStyle(document.getElementById('pick')).display !== 'none'"));
  ck('两卡存在', await evalJS("!!document.getElementById('cardL') && !!document.getElementById('cardR')"));
  ck('标题正确', await evalJS("document.getElementById('title').textContent.includes('请选择你要进入的关卡')"));
  // 2. 预览画面（v4：左卡静态 Logo 封面，右卡仍 10 帧轮播）
  ck('左卡Logo封面(1张)', await evalJS("document.querySelectorAll('#frameL img').length === 1 && /logo\\.jpg/.test(document.querySelector('#frameL img').src)"));
  ck('右卡10帧', await evalJS("document.querySelectorAll('#frameR img').length === 10"));
  // 3. 摆动高亮跟随角度
  await evalJS("window.__dian3.setAngle(-20)");
  const leftActive = await evalJS("document.getElementById('cardL').classList.contains('active') && !document.getElementById('cardR').classList.contains('active')");
  ck('摆左→左卡亮红', leftActive);
  await evalJS("window.__dian3.setAngle(20)");
  const rightActive = await evalJS("document.getElementById('cardR').classList.contains('active') && !document.getElementById('cardL').classList.contains('active')");
  ck('摆右→右卡亮红', rightActive);
  // 4. 选左顺序=前三关→九龙
  await evalJS("window.__dian3.choose('L')");
  const st1 = await evalJS("JSON.stringify(window.__dian3.state())");
  ck('选左顺序 pre→l4', /"order":\["pre","l4"\]/.test(st1), st1);
  // 5. 失败也继续：pre 失败后 idx 推进到 1
  await evalJS("window.__dian3.forceDone('pre',0,false)");
  const st2 = await evalJS("JSON.stringify(window.__dian3.state())");
  ck('pre失败仍推进下一关', /"idx":1/.test(st2), st2);
  // 6. l4 完成后结算
  await evalJS("window.__dian3.forceDone('l4',1200,true)");
  const total = await evalJS("document.getElementById('grandTotal').textContent");
  ck('总分相加 0+1200=1200', total === '1200', 'total=' + total);
  ck('结算页可见', await evalJS("getComputedStyle(document.getElementById('result')).display !== 'none'"));
  // 7. 再玩一次回到选择页
  await evalJS("document.getElementById('againBtn').click()");
  ck('再玩一次回选择页', await evalJS("getComputedStyle(document.getElementById('pick')).display !== 'none'"));
  // 8. 选右顺序=九龙→前三关 + 失败继续 + 总分
  await evalJS("window.__dian3.choose('R')");
  const st3 = await evalJS("JSON.stringify(window.__dian3.state())");
  ck('选右顺序 l4→pre', /"order":\["l4","pre"\]/.test(st3), st3);
  await evalJS("window.__dian3.forceDone('l4',800,false)");
  await evalJS("window.__dian3.forceDone('pre',300,true)");
  const total2 = await evalJS("document.getElementById('grandTotal').textContent");
  ck('总分相加 800+300=1100', total2 === '1100', 'total=' + total2);
  // 9. 上报钩子脚本已加载
  ck('上报脚本存在', await evalJS("!!document.querySelector('script[src*=\"dian3.js\"]')"));

  const pass = checks.filter(c => c[1]).length;
  console.log('=== 杭州店3.0 验收 ===');
  checks.forEach(c => console.log((c[1] ? 'PASS ' : 'FAIL ') + c[0] + (c[2] ? ' | ' + c[2] : '')));
  console.log('=== ' + pass + '/' + checks.length + ' ===');

  clearTimeout(timer);
  ws.close(); chrome.kill();
  process.exit(pass === checks.length ? 0 : 1);
})().catch(e => { console.error('ERR', e); process.exit(2); });

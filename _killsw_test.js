// 自杀开关模拟测试：旧SW劫持 → 注册新sw.js → 验证清场
const fs = require('fs');
const PORT = process.argv[2] || '9457';
const BASE = 'http://127.0.0.1:8801';

let ws = null, msgId = 1, sessionId = null;
const pending = new Map();
function send(method, params = {}, sess = sessionId) {
  const id = msgId++;
  const p = { id, method, params };
  if (sess) p.sessionId = sess;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve });
    ws.send(JSON.stringify(p));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('to:' + method)); } }, 30000);
  });
}
function ev(expr, t = 15000) {
  const wrapped = `(async()=>{ var __r = await (${expr}); return JSON.stringify(__r); })()`;
  return new Promise((resolve) => {
    const to = setTimeout(() => resolve({ ok: false, err: 'timeout' }), t);
    send('Runtime.evaluate', { expression: wrapped, returnByValue: true, awaitPromise: true })
      .then(r => {
        clearTimeout(to);
        if (r && r.result && r.result.result) {
          const v = r.result.result.value;
          if (typeof v === 'string') { try { resolve({ ok: true, value: JSON.parse(v) }); return; } catch (e) { resolve({ ok: false, err: 'parse:' + v.slice(0, 100) }); return; } }
          resolve({ ok: false, err: 'nonstring:' + JSON.stringify(r.result).slice(0, 200) });
        } else resolve({ ok: false, err: 'nores' });
      })
      .catch(e => { clearTimeout(to); resolve({ ok: false, err: e.message }); });
  });
}

(async () => {
  const ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  ws.addEventListener('message', e => {
    const d = typeof e.data === 'string' ? e.data : String(e.data);
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); p.resolve(m); }
  });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cr = await send('Target.createTarget', { url: 'about:blank' });
  const at = await send('Target.attachToTarget', { targetId: cr.result.targetId, flatten: true });
  sessionId = at.result.sessionId;
  await send('Page.enable'); await send('Runtime.enable');

  // 1. 打开页面，注册旧劫持 SW
  await send('Page.navigate', { url: BASE + '/index.html' });
  await new Promise(r => setTimeout(r, 4000));
  const reg1 = await ev(`(async()=>{
     await navigator.serviceWorker.register('sw_old_test.js');
     return 'registered';
  })()`);
  console.log('STEP1 register old hijacker:', JSON.stringify(reg1));
  // 等它激活并接管
  for (let i = 0; i < 20; i++) {
    const st = await ev(`(async()=>{var r=(await navigator.serviceWorker.getRegistrations())[0];return r&&r.active?{url:r.active.scriptURL,state:r.active.state}:null})()`);
    if (st.ok && st.value && st.value.state === 'activated') { console.log('hijacker activated:', JSON.stringify(st.value)); break; }
    await new Promise(r => setTimeout(r, 500));
  }
  // 重新加载，让劫持者控制页面
  await send('Page.navigate', { url: BASE + '/index.html' });
  await new Promise(r => setTimeout(r, 3000));
  const ctl = await ev(`(function(){return {ctl: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null, caches: null};})()`);
  console.log('STEP2 controlled by:', JSON.stringify(ctl));

  // 2. 劫持状态下，注册新 sw.js（自杀开关）
  const reg2 = await ev(`(async()=>{ await navigator.serviceWorker.register('sw.js'); return 'registered new'; })()`);
  console.log('STEP3 register killswitch:', JSON.stringify(reg2));
  await new Promise(r => setTimeout(r, 4000));

  // 3. 验证清场结果
  for (let i = 0; i < 10; i++) {
    const chk = await ev(`(async()=>{
      var regs = await navigator.serviceWorker.getRegistrations();
      var keys = await caches.keys();
      return { regCount: regs.length, regUrls: regs.map(r=>(r.active||r.installing||r.waiting||{}).scriptURL),
               ctl: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null,
               caches: keys, url: location.href };
    })()`);
    if (chk.ok) {
      const v = chk.value;
      // 页面可能被自杀开关强制 navigate 重载，等 controller 变化
      if (v.regCount <= 1 && (!v.caches || v.caches.every(k => k === 'stwx-hz-main' || k === 'stwx-hz-20261112-netnav-v36'))) {
        console.log('CHECK', JSON.stringify(v));
        if (v.regUrls.length && v.regUrls.some(u => /sw\.js$/.test(u))) break;
      } else { console.log('CHECK', JSON.stringify(v)); if (i >= 8) break; }
    } else console.log('CHECK err', chk.err);
    await new Promise(r => setTimeout(r, 1500));
  }

  // 4. 最终状态：再导航一次，确认走的是新 SW 且页面是 v39d（含 runtime-sources）
  await send('Page.navigate', { url: BASE + '/index.html' });
  await new Promise(r => setTimeout(r, 5000));
  const fin = await ev(`(async()=>{
    var regs = await navigator.serviceWorker.getRegistrations();
    var keys = await caches.keys();
    return { regUrls: regs.map(r=>(r.active||r.installing||r.waiting||{}).scriptURL),
             ctl: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null,
             caches: keys,
             hasRuntimeSources: !!document.querySelector('script[src*="runtime-sources"]'),
             videos: Array.prototype.map.call(document.querySelectorAll('#bgVideos video'), v=>({src:(v.currentSrc||'').split('/').pop().split('?')[0], rs:v.readyState}))
           };
  })()`);
  console.log('FINAL', JSON.stringify(fin, null, 1));
  try { await send('Browser.close'); } catch (e) {}
  process.exit(0);
})().catch(e => { console.log('FATAL', e && e.message); process.exit(1); });

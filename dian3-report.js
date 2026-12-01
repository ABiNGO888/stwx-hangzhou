/* 杭州店3.0 · 游戏→外壳分数上报钩子
   仅当 URL 带 ?dian3=1 时激活；原样保留游戏所有玩法，只在结算回调处追加 postMessage。
   - 前三关(index.html)：接管 __kioskOnRunComplete / __kioskOnRunFailed，上报 summary.total，
     并阻止 l4-bridge 自动进九龙（3.0 由外壳决定下一关顺序）。
   - 九龙(jiulong.html)：监听原生 jiulong:win/lose 的 postMessage，转成外壳可识别的上报。 */
(function () {
  'use strict';
  var isD3 = /[?&]dian3=1/.test(location.search);
  if (!isD3 || window.parent === window) return;

  function report(game, score, cleared) {
    try {
      // [v2 2026-11-28] 带出扫码确认后的 sessionId，供外壳把两关总分提交到共用 500 强云端榜。
      var sid = '';
      try { sid = String(window.__kioskSessionId || ''); } catch (eSid) {}
      // [v5] 顶层扫码会话经 dian3.html URL 透传；iframe（尤其九龙）没有 __kioskSessionId 全局变量
      if (!sid) {
        try {
          var sm = location.search.match(/[?&]sid=([^&]+)/);
          if (sm) sid = decodeURIComponent(sm[1]);
        } catch (eSid2) {}
      }
      window.parent.postMessage({ source: 'dian3-game', game: game, score: score, cleared: !!cleared, sessionId: sid }, '*');
    } catch (e) {}
  }

  // 判断当前是前三关还是九龙：有 core 的 __kioskOnRunComplete 即前三关
  var isPre = (typeof window.__kioskOnRunComplete === 'function');

  if (isPre) {
    // l4-bridge.js 已把 __kioskOnRunComplete 包装成 enter()；这里再包一层，改写为上报。
    var prevComplete = window.__kioskOnRunComplete;
    window.__kioskOnRunComplete = function (summary) {
      var s = summary || {};
      report('pre', s.total || 0, !s.failed);
      // 3.0 模式不调用 prevComplete（避免 l4-bridge 自动进九龙）；只保留必要的收尾
      try { window.__kioskCompleteHoldMs = 18000; } catch (e) {}
    };
    var prevFailed = window.__kioskOnRunFailed;
    window.__kioskOnRunFailed = function (summary) {
      var s = summary || {};
      report('pre', s.total || 0, false);
      // 失败也继续：不阻塞，交给外壳推进下一关
    };
    // 提供快速过关接口给自动验收（复用引擎真实链路）
    window.__dian3QuickClear = function () {
      if (typeof window.__kioskQuickClearTest === 'function') window.__kioskQuickClearTest();
    };
    /* [v19 2026-11-29] 键盘桥（兜底）。
       前三关 iframe 里绑着 kiosk 的捕获阶段 keydown，一旦焦点滞留在这里，实体空格会被
       本页面 preventDefault 吞掉，外壳和顶层都收不到。这里把空格额外转一份给外壳，
       外壳只在「当前这关是九龙」时才接受（否则玩前三关会长按挂舌被双触发）。 */
    window.addEventListener('keydown', function (e) {
      if (e.code !== 'Space' && e.keyCode !== 32) return;
      try { window.parent.postMessage({ source: 'dian3-game-key', key: 'Space' }, '*'); } catch (eK) {}
    }, true);
  } else {
    /* 九龙：结算上报【不在这里做】。
       [v19 2026-11-29] 原实现监听本 window 的 message 事件取 {source:'jiulong-baishe'}，
       但 jiulong.html 的 notify() 是 window.parent.postMessage —— iframe 收不到自己发给父页的
       消息，所以 report('l4') 从来没执行过（现场表现：九龙玩完自己重开、总分只有前三关）。
       现改由外壳 dian3.js 直接监听 iframe 的 jiulong-baishe 消息并推进关卡。 */
  }
})();

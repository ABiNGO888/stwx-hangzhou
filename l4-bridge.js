/* 第四关「九龙救白蛇」接入桥（完整版 · 2026-11-24 独立部署）
 * 流程：三侠闯关（地图甲/乙/丙）完成 → __kioskOnRunComplete(summary)
 *       → 【过场影片 media/l4_transition.mp4 全屏播放 10s】
 *       → 播完才弹出第四关 iframe（carry = 三关总分 summary.total）
 *       → 九龙关 jiulong:win 回传 → 最终合计 = carry + 本关分 → 交回原 showWin 展示总分榜
 */
(function () {
  'use strict';
  var LOG = '[L4-BRIDGE]';
  function log() { try { console.log.apply(console, [LOG].concat([].slice.call(arguments))); } catch (e) {} }

  var origOnComplete = window.__kioskOnRunComplete;   // 原 showWin
  var pending = null;        // 三关 summary
  var finished = false;      // 防重复结算

  // —— [2026-11-24 待机修复] ——
  // 痛点：玩完第四关后偶尔不回待机。两个根因：
  //   ①第四关浮层是全屏元素，finish() 只 display:none 没退出全屏 → 全屏黑屏/残留盖住底层待机画面；
  //   ②jump=l3/full=1/qr=1 测试模式的自动定时器在结算后仍存活，页面一.reload/reset 就再次
  //     __kioskQuickClearTest() → enter() → 又进第四关并重新全屏，彻底卡死。
  // 对策：结算时主动 exitFullscreen + 清理所有自动定时器 + 置会话闸门；新开局由 __kioskRunStart 复位闸门。
  var autoTimers = [];       // 免扫码/扫码自动定时器句柄，结算时统一清掉
  function trackTimer(id) { try { autoTimers.push(id); } catch (e) {} return id; }
  function clearAutoTimers() {
    for (var i = 0; i < autoTimers.length; i++) {
      try { clearInterval(autoTimers[i]); clearTimeout(autoTimers[i]); } catch (e) {}
    }
    autoTimers.length = 0;
  }
  var sessionFinished = false;   // 本轮是否已结算完成；true 时任何残留 enter 都不再进第四关
  function exitFullscreenNow() {
    try {
      var d = document;
      var fs = d.fullscreenElement || d.webkitFullscreenElement || d.msFullscreenElement;
      if (!fs) return;
      // [2026-11-24 全屏修复] 玩家首按建立的「整页全屏」(documentElement/body) 必须在结算回待机时保留，
      //   否则待机会从无边框全屏退化成带边框小窗口。只退出第四关浮层(ov)自己请求的那种全屏
      //   （免扫码测试路径下 documentElement 未全屏、ov 单独全屏，那种才需要退，避免黑屏盖住待机）。
      if (fs === d.documentElement || fs === d.body) { log('keep page-level fullscreen (owner=' + (fs.tagName) + ')'); return; }
      var ex = d.exitFullscreen || d.webkitExitFullscreen || d.msExitFullscreen;
      if (ex) { var p = ex.call(d); if (p && typeof p.catch === 'function') p.catch(function () {}); }
      log('exitFullscreen requested (owner=' + ((fs && fs.id) || (fs && fs.tagName)) + ')');
    } catch (e) { log('exitFullscreen err', e); }
  }

  // —— 第四关浮层 ——
  var ov = document.createElement('div');
  ov.id = 'l4Overlay';
  ov.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:999999;background:#000;display:none;flex-direction:column;';
  ov.innerHTML =
    // v0.89 — 「首页满屏」:顶栏改成半透明浮层(不占布局高度),iframe 绝对定位铺满整个浮层,
    // 第四关封面/游戏画面真正满屏;顶栏仅一条细带浮在上方,视频层 z-index 更高可完整盖住。
    '<div id="l4Bar" style="position:absolute;left:0;top:0;right:0;z-index:2;min-height:40px;background:linear-gradient(90deg,rgba(22,36,60,.88),rgba(36,70,110,.72));color:#e8f1ff;' +
    'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:5px 16px;font:600 14px/1.4 system-ui,sans-serif;text-shadow:0 1px 3px #000a;">' +
    '<span>第四关 · 九龙救白蛇　|　杭州限定版关卡累计 <b id="l4Carry" style="color:#ffd85f;">0</b> 分</span>' +
    '<span style="display:flex;gap:8px;">' +
    '<button id="l4Replay" type="button" style="padding:4px 11px;border:none;border-radius:7px;background:#3a5f8f;color:#fff;font:600 12px system-ui;cursor:pointer;">重玩本关</button>' +
    '<button id="l4Skip" type="button" style="padding:4px 11px;border:none;border-radius:7px;background:#e8a33d;color:#1a1200;font:700 12px system-ui;cursor:pointer;">跳过 → 看合计</button>' +
    '</span></div>' +
    '<iframe id="l4Frame" tabindex="0" src="about:blank" style="position:absolute;left:0;top:0;width:100%;height:100%;border:0;background:#000;opacity:0;transition:opacity .55s ease;"></iframe>' +
    // —— 过场影片层：三关过关后先播，播完才露出第四关 iframe ——
    '<div id="l4VideoLayer" style="display:none;position:absolute;left:0;top:0;right:0;bottom:0;z-index:5;background:#000;align-items:center;justify-content:center;">' +
    '<video id="l4Video" src="media/l4_transition.mp4" playsinline preload="auto" style="width:100%;height:100%;object-fit:cover;background:#000;"></video>' +
    '<button id="l4VideoSkip" type="button" style="position:absolute;right:18px;bottom:18px;padding:8px 16px;border:none;border-radius:8px;' +
    'background:#e8a33d;color:#1a1200;font:700 14px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 12px rgba(0,0,0,.6);">跳过影片 ▶</button>' +
    '</div>';
  document.body.appendChild(ov);
  // v1.13 — 用户「取消按钮全部都用空白键来进行下一步」：隐藏桥接层全部鼠标按钮，
  // v1.16 — 用户「这也都不要了」(顶栏重玩/跳过按钮)：整条顶栏 l4Bar 连同所有按钮一起移除,
  //        右下角预览按钮 l4PreviewBtn 也直接 remove(),不保留 DOM —— 比 display:none 更彻底,
  //        即使有旧逻辑再摸它也不会重现。流程推进全部空格键驱动。
  (function hideBridgeButtons(){
    // 顶栏整条移除(含"第四关·九龙救白蛇 | 前三关累计X分"文字 + 重玩/跳过按钮)
    var bar=document.getElementById('l4Bar');
    if(bar){ bar.style.setProperty('display','none','important'); bar.remove(); }
    // 其余鼠标按钮直接从 DOM 删除
    ['l4Replay','l4Skip','l4VideoSkip','l4PreviewBtn'].forEach(function(id){
      var b=document.getElementById(id);
      if(b){ try{b.remove();}catch(e){ b.style.setProperty('display','none','important'); b.tabIndex=-1; } }
    });
  })();
  var carryEl = document.getElementById('l4Carry');
  var frame = document.getElementById('l4Frame');
  var vLayer = document.getElementById('l4VideoLayer');
  var video = document.getElementById('l4Video');

  // —— v0.86 [预览] 进入第四关：自动聚焦窗口 + 淡入 + 自动全屏 ——
  // 用户痛点：iframe 载入后焦点还留在父页面，空格键要先用鼠标点一下页面才响应；且要求打开即全屏+淡入。
  function focusL4() {
    try {
      frame.focus({ preventScroll: true });                 // 先让 iframe 元素本身拿到焦点
      var w = frame.contentWindow;
      if (w) { try { w.focus(); } catch (e) {} }            // 再让 iframe 内的 window 聚焦（game.js 的 keydown 绑在这里）
      var d = w && w.document;
      if (d) {
        var cv = d.getElementById('game-canvas');
        if (cv) { try { if (cv.tabIndex < 0) cv.tabIndex = 0; cv.focus({ preventScroll: true }); } catch (e) {} }
        try { d.body.focus && d.body.focus({ preventScroll: true }); } catch (e) {}
      }
      log('L4 focused');
    } catch (e) { log('focusL4 err', e); }
  }
  // v0.88 — [空格直接启动] 用户:进入第四关按空格没反应,要「进去就自动点击窗口」。
  // 根因:iframe 加载后键盘焦点还留在父页面/视频跳过按钮上,游戏 window 收不到 keydown。
  // 解法:等 iframe 内游戏脚本就绪(JiulongGame 出现)后,主动把焦点交给 iframe 与 canvas,
  // 并派发一次【无害的自动点击】(落在画布左上角空白,远离选人区/开始按钮)激活 browsing context,
  // 之后玩家直接按空格即可被游戏 window 的 keydown 接收 → intro 阶段 startGame 启动。
  function armSpaceStart() {
    var tries = 0;
    var timer = setInterval(function () {
      var w = null, d = null, ready = false;
      try { w = frame.contentWindow; d = w && w.document; ready = !!(w && w.JiulongGame && w.JiulongGame.getState); } catch (e) {}
      if (ready) {
        clearInterval(timer);
        // v0.89 — 先把父页面所有按钮失焦(尤其 #l4VideoSkip:点过「跳过影片」后焦点滞留此处,
        // 空格会被它的默认行为吃掉)。否则焦点一回到父页按钮,空格就进不了游戏。
        try {
          var pbs = document.querySelectorAll('button');
          for (var bi = 0; bi < pbs.length; bi++) { try { pbs[bi].blur(); } catch (e2) {} }
          if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        } catch (e) {}
        try { frame.focus({ preventScroll: true }); } catch (e) {}
        try { w.focus(); } catch (e) {}
        var cv = d && d.getElementById('game-canvas');
        if (cv) {
          try { if (cv.tabIndex < 0) cv.tabIndex = 0; cv.focus({ preventScroll: true }); } catch (e) {}
          try {
            var r = cv.getBoundingClientRect();
            var px = r.left + Math.min(30, r.width * 0.05), py = r.top + Math.min(30, r.height * 0.05);
            cv.dispatchEvent(new w.PointerEvent('pointerdown', { clientX: px, clientY: py, bubbles: true, pointerId: 1, isPrimary: true, button: 0 }));
            cv.dispatchEvent(new w.PointerEvent('pointerup', { clientX: px, clientY: py, bubbles: true, pointerId: 1, isPrimary: true, button: 0 }));
            cv.dispatchEvent(new w.MouseEvent('click', { clientX: px, clientY: py, bubbles: true, button: 0 }));
          } catch (e) { log('auto-click err', e); }
        }
        // 自动点击可能令焦点漂移,稍后再钉一次
        setTimeout(function () { try { w.focus(); if (cv) cv.focus({ preventScroll: true }); } catch (e) {} }, 80);
        log('L4 space-start armed (auto focus+click)');
        return;
      }
      if (++tries > 80) clearInterval(timer);   // 约 24s 兜底
    }, 300);
  }
  function fadeInL4() {
    if (!frame) return;
    try { frame.style.opacity = '0'; } catch (e) {}
    // 双 rAF 确保浏览器先合成 opacity:0 这一帧，过渡才会生效
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      try { frame.style.opacity = '1'; } catch (e) {}
    }); });
  }
  // v1.99 — iframe 在过场影片期间就预加载;封面曲必须等第四关首页真正露出才起。
  // 用显式的宿主消息告诉游戏「可以播了」,影片没播完时 iframe 内保持静默。
  var l4HomeVisible = false;
  function postHomeVisible() {
    if (!l4HomeVisible) return;
    try {
      var w = frame && frame.contentWindow;
      if (w) { w.postMessage({ source: 'jiulong-host', command: 'home-visible' }, '*'); log('L4 home-visible posted'); }
    } catch (e) { log('postHomeVisible err', e); }
  }
  function fullscreenL4() {
    try {
      var el = ov;
      if (document.fullscreenElement) return;              // 已全屏就不再请求
      var req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (!req) { log('fullscreen API unavailable'); return; }
      var p = req.call(el);
      if (p && typeof p.catch === 'function') p.catch(function (e) { log('fullscreen denied', e && e.name); });
      else log('fullscreen requested');
    } catch (e) { log('fullscreenL4 err', e); }
  }
  // iframe 每次加载（首次进入 / 重玩）都重新淡入、聚焦、请求全屏。
  // 聚焦多做几次延时：standalone 里有图片/音频回调，过早 focus 可能被随后的 DOM 变更抢走。
  try {
    frame.addEventListener('load', function () {
      var src = frame.src || '';
      if (src.indexOf('jiulong') < 0) return;              // about:blank 不处理
      fadeInL4();
      fullscreenL4();
      focusL4();
      setTimeout(focusL4, 120);
      setTimeout(focusL4, 450);
      setTimeout(focusL4, 900);
      armSpaceStart();   // v0.88 — 等游戏就绪后自动点击窗口,让空格键直接启动
      postHomeVisible(); // v1.99 — 若首页已露出(影片先结束/重玩),新 iframe 就绪后立刻补发
      // v0.87 — iframe 导航后 contentWindow 是【新的】window；旧的全屏手势监听绑在 about:blank
      // 的旧 window 上已失效。必须在新 window 上重绑，首次点击/按键才能补请求全屏。
      try {
        var cw = frame.contentWindow;
        ['pointerdown', 'keydown', 'touchstart'].forEach(function (evt) {
          cw.addEventListener(evt, fullscreenOnFirstGesture, { capture: true, passive: true });
        });
      } catch (e) {}
      log('L4 iframe loaded, focus/fade/fullscreen armed');
    });
  } catch (e) { log('frame load bind err', e); }

  // 浏览器要求 requestFullscreen 必须发生在用户手势里：load 回调那种自动请求常被拒。
  // 兜底：第四关已显示、尚未全屏时，用户第一次点击/按键（真机必然发生）立即补请求全屏，一次即可。
  var fsArmed = false;
  function fullscreenOnFirstGesture() {
    if (fsArmed) return;
    try {
      if (ov.style.display !== 'flex') return;              // 第四关还没显示
      if (document.fullscreenElement) { fsArmed = true; return; }
      var req = (ov.requestFullscreen || ov.webkitRequestFullscreen || ov.msRequestFullscreen);
      if (!req) return;
      var p = req.call(ov);
      fsArmed = true;
      if (p && typeof p.catch === 'function') p.catch(function () { fsArmed = false; }); // 失败允许下次手势重试
      else log('fullscreen via first gesture');
    } catch (e) {}
  }
  try {
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (evt) {
      document.addEventListener(evt, fullscreenOnFirstGesture, { capture: true, passive: true });
      try { frame.contentWindow.addEventListener(evt, fullscreenOnFirstGesture, { capture: true, passive: true }); } catch (e) {}
    });
  } catch (e) {}

  // —— v0.87 [空格兜底] 焦点还在父页面时按空格也要能启动/操作第四关 ——
  // iframe 是独立 browsing context：焦点在 iframe 内时父 document 收不到按键（游戏自己处理）；
  // 焦点在父页面时才走这里，把空格成对转发进 iframe。这样两种焦点状态都能响应，不会重复触发。
  function l4SpaceVisible() {
    if (!ov || ov.style.display !== 'flex') return false;
    if (vLayer && vLayer.style.display === 'flex') return false;   // 过场影片播放中不接管
    var src = frame ? (frame.src || '') : '';
    return src.indexOf('jiulong') >= 0;
  }
  // [2026-11-27 用户要求] 第三关过关后的过场影片【不可跳过】：
  //   影片期间空格/点击一律只吞不推进，必须看到片尾才露出第四关首页。
  //   旧 v1.x 允许空格/点击跳过影片（transSkipAwaitRelease + 350ms 静默窗），已整体移除。
  //   仅保留「加载失败 error / 30s 超时」兜底，防坏片把流程卡死在黑屏。
  var spaceHeldDuringTrans = false;   // 影片期间空格是否处于按下状态（用于片尾防长按连带启动）
  var transNeedRelease = false;       // 片尾时仍按着空格 → 必须先松手才允许操作第四关
  function relaySpace(e) {
    if (e.code !== 'Space') return;
    var inTrans = !!(vLayer && vLayer.style.display === 'flex');
    if (e.type === 'keydown') spaceHeldDuringTrans = true;
    else if (e.type === 'keyup') spaceHeldDuringTrans = false;

    // ① 过场影片播放中：空格一律吞掉，绝不跳片（用户 11-27：过关视频不可跳过）。
    if (inTrans) {
      e.preventDefault();
      try { e.stopPropagation(); } catch (e0) {}
      if (e.type === 'keydown' && !e.repeat) log('Space swallowed: transition film is unskippable');
      return;
    }
    // ② 影片刚播完但空格还按着（长按越过片尾）：等松手，避免同一次长按把首页也一起跳过。
    if (transNeedRelease) {
      e.preventDefault();
      try { e.stopPropagation(); } catch (e0) {}
      if (e.type === 'keyup') transNeedRelease = false;
      return;
    }
    if (!l4SpaceVisible()) return;
    // v0.89 — 不再因焦点在按钮上就放行：用户点过「跳过影片」后焦点常滞留在按钮,
    // 空格会被按钮默认行为吃掉,游戏收不到 → 表现为「按空格没反应」。
    // 第四关可见且影片不在播时,空格一律接管、成对转发进游戏。
    // 顶栏「重玩/跳过看合计」用鼠标点即可,不靠空格,故这里安全地抢下空格。
    var ae = document.activeElement;
    if (ae && ae.tagName === 'BUTTON') { try { ae.blur(); } catch (e2) {} }
    e.preventDefault();
    try {
      var w = frame.contentWindow;
      if (!w) return;
      // v0.91 — 根治「焦点不在 iframe 时空格进不了游戏」：
      // 启动类阶段(intro/cinema/won)直接 postMessage 命令让游戏走 handleSpace（不依赖键盘焦点/合成事件）；
      // 这类阶段只需 keydown 触发一次，keyup 忽略。
      // 游戏中阶段(select/charge/aim...)仍用成对合成键盘事件，保证蓄力/发射手感不变。
      var phase = '';
      try { phase = (w.JiulongGame && w.JiulongGame.getState && w.JiulongGame.getState().phase) || ''; } catch (e0) {}
      var bootPhase = (phase === 'intro' || phase === 'cinema' || phase === 'won' || phase === 'lost');
      if (bootPhase) {
        if (e.type === 'keydown' && !e.repeat) {
          try { w.postMessage({ source: 'jiulong-host', command: 'space' }, '*'); } catch (e1) {}
        }
      } else {
        var Init = w.KeyboardEvent;
        var ke = new Init(e.type, { code: 'Space', key: ' ', bubbles: true, cancelable: true, repeat: !!e.repeat });
        w.dispatchEvent(ke);
      }
    } catch (err) {}
    focusL4();
  }
  try {
    document.addEventListener('keydown', relaySpace, { capture: true });
    document.addEventListener('keyup', relaySpace, { capture: true });
  } catch (e) {}

  // —— [预览静音] 第四关iframe盖屏时，掐掉父页面(网页版)待机视频/前三关BGM/动态音效 ——
  // 只静音父页面 window 下的媒体，不影响第四关 iframe 内部的九龙关音效。
  var muteTimer = 0, muteObserver = null, muted = false;
  // v0.93 — 待机抑制:网页版自带一条 1.2s 的场景巡检,只要 scene==='menu' 且不在闯关中
  // 就会调 __gmShowVideo() —— 它会把待机视频【连声音一起】重新 play()。第四关是独立 iframe,
  // 宿主这边永远是 menu,于是游戏中待机画面/背景音会反复被拉回来。
  // 只靠「每 120ms 压一次静音」是压不住的(压下去 1.2s 后又起来)。
  // 这里从入口掐断:第四关在场期间 __gmShowVideo 直接变成「收待机」。
  var origShowVideo = null, idleGuardTimer = 0;
  // v0.95 — 「第四关里漏半秒待机声」根因:待机视频的起播不是我们调的(网页版 1.2s 场景巡检
  // __gmShowVideo、榜单收起 __gmResumeVideo、首次手势 soloPlay 解除静音),等 200ms 轮询把
  // 它压静音时,那半秒的声音已经放出去了。改成【入口即拦】:
  //   ① play 事件捕获(一次性装好):第四关在场期间,任何父页面媒体一想开播 → 立刻 pause+mute;
  //   ② __gmShowVideo / __gmResumeVideo 永久包一层:第四关在场 → 改道收待机;不在场 → 原样放行。
  // 待机视频本身的规则(index.html)一行未改,只是「第四关在场」这一个瞬间不让它起播。
  var l4OnScreen = false, audioGuardArmed = false, origResumeVideo = null;
  function armParentAudioGuard() {
    if (audioGuardArmed) return;
    audioGuardArmed = true;
    try {
      document.addEventListener('play', function (ev) {
        if (!l4OnScreen) return;
        var m = ev.target;
        if (!m || m === video) return;
        if (m.id === 'l4Video' || (m.closest && m.closest('#l4VideoLayer'))) return;
        try { m.pause(); m.muted = true; m.volume = 0; } catch (e) {}
      }, true);
    } catch (e) {}
    try {
      if (!origShowVideo) origShowVideo = window.__gmShowVideo || null;
      if (origShowVideo && !origShowVideo.__l4wrapped) {
        var w1 = function () {
          if (l4OnScreen) { try { if (window.__gmHideVideo) window.__gmHideVideo(); } catch (e) {} return; }
          return origShowVideo.apply(window, arguments);
        };
        w1.__l4wrapped = true;
        window.__gmShowVideo = w1;
      }
    } catch (e) {}
    try {
      if (!origResumeVideo) origResumeVideo = window.__gmResumeVideo || null;
      if (origResumeVideo && !origResumeVideo.__l4wrapped) {
        var w2 = function () { if (l4OnScreen) return; return origResumeVideo.apply(window, arguments); };
        w2.__l4wrapped = true;
        window.__gmResumeVideo = w2;
      }
    } catch (e) {}
    log('parent audio guard armed');
  }
  function suppressIdle() {
    l4OnScreen = true;
    armParentAudioGuard();
    try {
      if (typeof window.__gmHideVideo === 'function') window.__gmHideVideo();
    } catch (e) {}
    try {
      clearInterval(idleGuardTimer);
      idleGuardTimer = setInterval(function () {
        // 任何路径把待机翻出来(90s 无人值守保护/场景复位/榜单收起回调)→ 立刻再收一次
        try {
          if (typeof window.__gmVideoVisible === 'function' && window.__gmVideoVisible()) {
            if (typeof window.__gmHideVideo === 'function') window.__gmHideVideo();
          }
        } catch (e) {}
        // 24节气页被重建(它的 iframe 自己会定时重播音乐)→ 再销毁一次
        try {
          var jf = document.getElementById('jieqiFrame');
          if (jf && jf.src && jf.src.indexOf('jieqi') >= 0) killJieqiFrame();
        } catch (e) {}
        silenceParentMedia();
      }, 600);
    } catch (e) {}
  }
  function releaseIdle() {
    l4OnScreen = false;
    try { clearInterval(idleGuardTimer); idleGuardTimer = 0; } catch (e) {}
  }
  function silenceParentMedia() {
    if (!muted) return;
    try {
      var media = document.querySelectorAll('video,audio');
      for (var i = 0; i < media.length; i++) {
        var m = media[i];
        // 过场影片本身要出声，不能被"静音父页面"逻辑掐掉
        if (m.id === 'l4Video' || (m.closest && m.closest('#l4VideoLayer'))) continue;
        try { m.pause(); } catch (e) {}
        try { m.muted = true; } catch (e) {}
        try { m.volume = 0; } catch (e) {}
        // v0.92 — 看门狗会按 v.muted 判断再 unmute;打一个持久标记,即便被改也由 __gmHideVideo 的 visible=false 兜住
      }
    } catch (e) {}
  }
  // v0.92 — 24节气音乐在独立 iframe 里,其子页看门狗会把暂停的音乐重新播起;
  // 唯一彻底的办法:把 iframe src 换成 about:blank,销毁子页上下文。
  function killJieqiFrame() {
    try {
      var jf = document.getElementById('jieqiFrame');
      if (!jf) return;
      try { if (jf.contentWindow) jf.contentWindow.postMessage({ type: 'jieqi_stop' }, '*'); } catch (e) {}
      try { jf.src = 'about:blank'; } catch (e) {}
    } catch (e) {}
  }
  function startMute() {
    if (muted) return;
    muted = true;
    // v0.93 — 先把「待机重新起播」的唯一入口关掉,再静音。顺序很重要:入口没关时
    // 120ms 的静音循环会和 1.2s 的场景巡检抢跑,玩家就听见忽有忽无的待机声。
    suppressIdle();
    // v0.92 — 调网页版自己的「隐藏待机视频」入口:jieqiHide 停乐 + visible=false,
    // 让待机看门狗(每3s会把被静音视频解除静音)直接 return,根治「游戏里一直有待机视频声音」。只调一次。
    try { if (typeof window.__gmHideVideo === 'function') window.__gmHideVideo(); } catch (e) {}
    killJieqiFrame();
    silenceParentMedia();
    // 兜底：网页版会动态 new Audio() 与重新 play()，持续压制（含被看门狗反复 unmute 的待机视频）
    try { clearInterval(muteTimer); muteTimer = setInterval(silenceParentMedia, 200); } catch (e) {}
    try {
      muteObserver = new MutationObserver(function () { silenceParentMedia(); });
      muteObserver.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    log('parent media muted (v0.93: idle suppressed)');
  }
  function stopMute() {
    muted = false;
    try { clearInterval(muteTimer); muteTimer = 0; } catch (e) {}
    try { if (muteObserver) { muteObserver.disconnect(); muteObserver = null; } } catch (e) {}
    releaseIdle();
    log('parent media unmuted');
  }
  // v0.95 — 桥一加载就把守卫装上(不等进第四关):play 捕获与待机入口包装都只改「第四关在场」那一下,
  // 平时原样放行,所以不会影响待机视频的正常轮播。
  try { armParentAudioGuard(); } catch (e) {}

  // —— [2026-11-27 用户报告] 过场影片播放期间，按空格会让第四关在后台自己开场 ——
  // 根因：影片期间 iframe 是并行预加载的；一旦焦点落在 iframe（用户点过画面 / iframe 抢焦点），
  //   物理空格直接进 iframe 的 window，父页面 relaySpace 根本收不到 → 第四关把 intro 推进到 cinema。
  // 对策（同源，无需改第四关）：
  //   ① 在 iframe 的 window 上挂【捕获阶段】keydown/keyup 拦截器先手吞掉空格：第四关自己的监听是
  //      window 冒泡阶段（game.js `window.addEventListener('keydown', …)`），capture 一定先跑，
  //      stopImmediatePropagation 后它收不到。
  //   ② iframe 设 pointer-events:none，点击不再能把焦点送进去。
  //   ③ 每 400ms 巡视：焦点若跑到 iframe 就 blur 回父窗口；iframe 重载换了 contentWindow 时顺带补挂。
  //   影片一结束（finishTransition）全部解除，第四关恢复收键盘。
  var lockTimer = 0, lockWin = null, lockDoc = null, lockFn = null;
  function isSpaceKey(e) {
    return !!(e && (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar' || e.keyCode === 32));
  }
  // ⚠️ 必须按【文档】判重，不能按 contentWindow 判重：iframe 的 WindowProxy 跨导航是同一个对象，
  //    用 cw===lockWin 判重会导致「只挂在 about:blank 上」，真正导航到 jiulong.html 后拦截器就没了
  //    （2026-11-27 首版踩坑：锁设了但空格照样进第四关）。
  function hookLock() {
    var cw = null, doc = null;
    try { cw = frame && frame.contentWindow; } catch (e) { return; }
    try { doc = cw && cw.document; } catch (e) { return; }
    if (!cw || !doc) return;
    if (doc === lockDoc) return;
    try {
      lockFn = function (e) {
        if (!isSpaceKey(e)) return;
        try { e.preventDefault(); } catch (x1) {}
        try { e.stopImmediatePropagation(); } catch (x2) {}
      };
      cw.addEventListener('keydown', lockFn, true);
      cw.addEventListener('keyup', lockFn, true);
      lockWin = cw; lockDoc = doc;
      log('L4 input locked (' + String(doc.URL || '').split('/').pop().slice(0, 32) + ')');
    } catch (e) { log('L4 lock hook err', e); }
  }
  function lockFrameInput() {
    if (!frame) return;
    try { frame.style.pointerEvents = 'none'; } catch (e) {}
    try { frame.setAttribute('aria-hidden', 'true'); } catch (e) {}
    try { if (document.activeElement === frame) frame.blur(); } catch (e) {}
    hookLock();
    // iframe 导航完成后立刻补挂（不等下一次巡视）
    try { frame.addEventListener('load', hookLock); } catch (eLd) {}
    clearInterval(lockTimer);
    lockTimer = setInterval(function () {
      try {
        if (document.activeElement === frame) {
          try { frame.blur(); } catch (e1) {}
          try { window.focus(); } catch (e2) {}
        }
      } catch (e) {}
      hookLock();
    }, 250);
  }
  function unlockFrameInput() {
    clearInterval(lockTimer); lockTimer = 0;
    if (frame) {
      try { frame.style.pointerEvents = ''; } catch (e) {}
      try { frame.removeAttribute('aria-hidden'); } catch (e) {}
      try { frame.removeEventListener('load', hookLock); } catch (eLd2) {}
    }
    if (lockWin && lockFn) {
      try { lockWin.removeEventListener('keydown', lockFn, true); } catch (e) {}
      try { lockWin.removeEventListener('keyup', lockFn, true); } catch (e) {}
    }
    lockWin = null; lockDoc = null; lockFn = null;
  }

  // —— 过场影片：三关过关 → 全屏播影片 → 播完才进第四关 ——
  var transCallback = null, transTimer = 0, transDone = true;
  var playTries = 0, playRetryTimer = 0;
  function beginTransition(cb) {
    transCallback = cb || null;
    transDone = false;
    playTries = 0;
    transNeedRelease = false;      // 新一轮影片开始，清掉上一轮残留的长按锁
    spaceHeldDuringTrans = false;
    clearTimeout(playRetryTimer);
    if (!video || !vLayer) { finishTransition(); return; }
    vLayer.style.display = 'flex';
    try { video.currentTime = 0; } catch (e) {}
    try { video.muted = false; video.volume = 1; } catch (e) {}
    // 重新拉一次源：上一轮若以 error 收场，元素会停在失败状态，不 load() 会一直放不出来
    try { video.load(); } catch (eL) {}
    lockFrameInput();   // 影片期间封死第四关的键盘入口（防空格在后台把第四关开起来）
    startPlay();
    clearTimeout(transTimer);
    // [2026-11-27 不可跳过] 超时兜底放宽到 45s：片长 10.94s，只有坏片/断流才会走到这里。
    transTimer = setTimeout(function () { log('transition timeout → force advance'); finishTransition(); }, 45000);
    log('transition video begin');
  }
  // 播放重试：① 被浏览器拦有声自动播放 → 静音重试；② 资源还没就绪 → 短延时重试（最多 6 次≈4.2s）。
  // 只有全部重试都失败才放弃推进，避免「加载慢」被误判成「播放失败」而跳片。
  function startPlay() {
    var p = null;
    try { p = video.play(); } catch (e) { p = null; }
    if (!p || typeof p.catch !== 'function') { log('transition playing'); return; }
    p.catch(function (err) {
      log('play rejected try=' + playTries + ' ' + (err && err.name));
      if (playTries === 0) { playTries++; try { video.muted = true; } catch (e1) {} return startPlay(); }
      if (playTries < 6) {
        playTries++;
        clearTimeout(playRetryTimer);
        playRetryTimer = setTimeout(startPlay, 700);
        return;
      }
      log('transition play gave up → advance');
      finishTransition();
    });
  }
  function finishTransition() {
    if (transDone) return;
    transDone = true;
    clearTimeout(transTimer);
    clearTimeout(playRetryTimer);
    try { unlockFrameInput(); } catch (eU) {}   // 影片结束 → 第四关恢复收键盘
    try { video.pause(); } catch (e) {}
    if (vLayer) vLayer.style.display = 'none';
    var cb = transCallback; transCallback = null;
    if (typeof cb === 'function') cb();
  }
  function cancelTransition() { transCallback = null; finishTransition(); }
  try {
    // [2026-11-27] 片尾自然结束才推进。若此刻空格还按着（长按越过片尾），
    //   置 transNeedRelease，要求先松手，防止同一次长按直接跳过第四关封面。
    video.addEventListener('ended', function () {
      transNeedRelease = !!spaceHeldDuringTrans;
      if (transNeedRelease) log('film ended while Space held → require keyup before L4');
      finishTransition();
    });
    // 兜底：影片加载/解码失败不能把流程永久卡在黑屏（正常路径不会触发）
    video.addEventListener('error', function () { log('transition video error → fallback advance'); finishTransition(); });
    // [2026-11-27] 影片不可跳过：点击画面不再推进流程，只借用户手势补一次全屏请求。
    // v1.16 已移除「跳过影片」按钮，这里再兜底删一次，杜绝任何鼠标跳过入口。
    var _vskip = document.getElementById('l4VideoSkip');
    if (_vskip) { try { _vskip.remove(); } catch (eV) { _vskip.style.display = 'none'; } }
    if (vLayer) vLayer.addEventListener('click', function () { try { fullscreenL4(); } catch (eFs) {} });
  } catch (e) { log('transition bind err', e); }

  function enter(summary) {
    // [待机修复] 本轮已结算完成 → 绝不再进第四关。
    // 免扫码测试模式的自动定时器/页面 reload 会在回待机后再次触发 __kioskQuickClearTest → enter，
    // 旧逻辑无条件重进第四关并全屏 → 用户看到「玩完没回待机，卡在第四关」。这里把这类残留调用
    // 直接交回原结算（只展示一次记分板/榜单），不再走过场+第四关；正常新一局由 __kioskRunStart 复位闸门。
    if (sessionFinished) {
      log('enter ignored: session already finished (prevent re-entry)');
      try { if (typeof origOnComplete === 'function') origOnComplete(summary || {}); } catch (e) {}
      return;
    }
    pending = summary || {};
    finished = false;
    // [待机修复·治本] 抹掉 URL 里的免扫码测试参数（jump/full/qr）。
    // 根因：这些模式靠 bootTimer 自动快进；页面一旦 reload（core 回首页/渲染进程回收）URL 仍带 jump=l3，
    // 新上下文的桥接脚本会再次自动快进 → 重进第四关并全屏 → 用户看到"玩完没回待机"。
    // 首次真正进入第四关时把参数从地址栏移除（保留 kiosk/sharecode），reload 回去就是干净待机页。
    try {
      var u = new URL(location.href);
      var removed = false;
      ['jump', 'full', 'qr'].forEach(function (k) { if (u.searchParams.has(k)) { u.searchParams.delete(k); removed = true; } });
      if (removed) { history.replaceState(history.state, '', u.pathname + u.search + u.hash); log('test params stripped from URL'); }
    } catch (eStrip) {}
    // [2026-11-24] 前三关没走完（中途失败）→ 不进第四关，直接按失败结算（「游戏结束 · 止步第N位」），
    //   与原现场「失败也结算 → 前150 → 18s 回首页」口径一致；只有三关全清才继续第四关。
    if (pending.failed) {
      log('three-stage failed → skip L4', 'reached=' + pending.reachedIndex);
      try { window.__kioskCompleteHoldMs = 18000; } catch (eF) {}
      if (typeof origOnComplete === 'function') origOnComplete(pending);
      return;
    }
    var carry = Math.max(0, Math.round(Number(pending.total) || 0));
    if (carryEl) carryEl.textContent = String(carry);
    log('enter L4 carry=' + carry, 'rows=' + ((pending.results || []).length));
    // 阻止 core 在结算 18s 后自动回首页，避免打断过场影片/第四关
    try { window.__kioskCompleteHoldMs = 3600000; } catch (e) {}
    startMute();   // 预览时静音父页面待机/前三关音效（过场影片除外）
    ov.style.display = 'flex';   // 先显示容器，影片层才能盖住待机画面；iframe 此时仍是 about:blank
    // v1.88 — 用户 11-26：播完过场影片要【直接显示第四关首页】,不要黑屏等按键。
    //   根因:旧逻辑等影片播完才设 iframe.src,47MB 单文件加载期间只剩黑底 → 用户以为"要按键才打开"。
    //   改为【影片播放期间并行预加载 iframe】(保持 opacity:0 被视频层盖住),加载/fade 在 load 回调里完成;
    //   影片一结束就直接露出已就绪的首页封面,不再有加载黑屏。
    if (frame) frame.src = 'jiulong.html?embed=1&l4fill=1&carry=' + carry + '&_t=' + Date.now();
    l4HomeVisible = false;   // v1.99 — 新一局重新等影片结束才放封面曲
    beginTransition(function () {
      // 影片结束:iframe 已在加载/已就绪,直接钉住不透明,确保首页立刻可见。
      if (frame) { try { frame.style.opacity = '1'; } catch (e) {} }
      l4HomeVisible = true;
      postHomeVisible();
      log('L4 home revealed right after transition (iframe preloaded)');
    });
  }

  function finish(levelScore, title, cleared) {
    if (finished) return;
    finished = true;
    // [待机修复] 结算即封门：清掉免扫码/扫码自动定时器、退出第四关全屏、置本轮完成标记。
    clearAutoTimers();
    exitFullscreenNow();
    sessionFinished = true;
    var s = pending || {};
    var carry = Math.max(0, Math.round(Number(s.total) || 0));
    var lv = Math.max(0, Math.round(Number(levelScore) || 0));
    var finalTotal = carry + lv;
    // cleared 未传时按「有分即通过」兜底；只有明确 false 才算失败
    var isCleared = (cleared === undefined) ? lv > 0 : !!cleared;
    var rows = (s.results || []).slice();
    rows.push({
      id: '_l4_jiulong', name: '第四关·九龙救白蛇', title: title || '',
      score: lv, cleared: isCleared
    });
    var merged = {};
    for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) merged[k] = s[k];
    // [2026-11-24] 第四关未通关 → 交回父页面走失败弹窗（游戏结束 · 止步第4位）；通关才是「恭喜完成破关」。
    merged.failed = !isCleared;
    if (!isCleared) { merged.reachedIndex = 3; merged.reachedName = '第四关·九龙救白蛇'; }
    merged.total = finalTotal;
    merged.results = rows;
    merged.subtitle = '超级舌阿蜥 · 四关合计';
    log('L4 finish level=' + lv + ' carry=' + carry + ' final=' + finalTotal + ' cleared=' + isCleared);
    cancelTransition();   // 若影片仍在播，直接收掉，不再露出第四关
    ov.style.display = 'none';
    l4HomeVisible = false;   // v1.99 — 收关后下一轮重新等首页露出
    if (frame) frame.src = 'about:blank';
    // v1.91 — 用户 11-26:整个结束过程都要能空格快进。iframe 收起后焦点若还留在
    //   about:blank,父页面 showWin 的 keydown 收不到空格 → 计分板/500强榜快进失效。
    try { if (frame && frame.blur) frame.blur(); } catch (eFb) {}
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (eAb) {}
    try { window.focus(); } catch (eWf) {}
    stopMute();   // 第四关结束，恢复父页面音效（回到总分榜/待机）
    try { window.__kioskCompleteHoldMs = 18000; } catch (e2) {}
    if (typeof origOnComplete === 'function') origOnComplete(merged);
  }

  function replay() {
    cancelTransition();   // 重玩不再重播过场影片，直接回第四关
    finished = false;
    startMute();          // v0.93 — 上一轮 finish() 已经解除了静音,重玩必须重新掐住待机
    try { fsArmed = false; } catch (e) {}   // 重玩后允许在首次手势再请求一次全屏
    var carry = pending ? Math.max(0, Math.round(Number(pending.total) || 0)) : 0;
    l4HomeVisible = true;    // v1.99 — 重玩不播过场影片,新 iframe 就绪即视为首页露出
    if (frame) frame.src = 'jiulong.html?embed=1&l4fill=1&carry=' + carry + '&_t=' + Date.now();
    ov.style.display = 'flex';
  }

  // v1.17 — 这两个按钮已在 v1.16 被 remove()。此前直接 addEventListener 抛
  //   TypeError: Cannot read properties of null → 整个 IIFE 在此中断，导致后面的
  //   message 监听 / window.__L4 / jump·qr 自动开局全部没绑定（表现：进不去、按空格没反应）。
  //   判空保护后脚本可完整执行到底。流程全部走空格，按钮监听仅作兼容兜底。
  var _l4SkipBtn = document.getElementById('l4Skip');
  var _l4ReplayBtn = document.getElementById('l4Replay');
  if (_l4SkipBtn) _l4SkipBtn.addEventListener('click', function () { finish(0, '跳过'); });
  if (_l4ReplayBtn) _l4ReplayBtn.addEventListener('click', replay);

  // 接收九龙关 postMessage：{source:'jiulong-baishe', type:'jiulong:win', shots, remain, levelScore, carry, score}
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== 'jiulong-baishe') return;
    if (d.type === 'jiulong:win') {
      // score 已是 carry+本关 的最终合计，这里只取本关分，避免重复加 carry
      finish(d.levelScore != null ? d.levelScore : d.score, '剩余' + (d.remain || 0) + '人', true);
    } else if (d.type === 'jiulong:lose' || d.type === 'jiulong:fail') {
      // [2026-11-24] 第四关未救出白娘子 → 按失败结算，弹「游戏结束 · 止步第四关」，
      //   不再错报成「恭喜完成破关」（三关分仍计入合计，行内标注未通关）。
      finish(0, '未通关', false);
    }
  });

  // 包装结算回调：真实三关通关也会先走第四关
  window.__kioskOnRunComplete = function (summary) { enter(summary); };

  // 预览按钮：免扫码直接演示（用引擎快速过关，随机三关分走真实链路）
  var btn = document.createElement('button');
  btn.id = 'l4PreviewBtn';
  btn.type = 'button';
  btn.textContent = '预览第四关 ▶';
  btn.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:999998;padding:9px 15px;border:none;' +
    'border-radius:8px;background:#e8a33d;color:#1a1200;font:700 15px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 12px rgba(0,0,0,.55);';
  btn.addEventListener('click', function () {
    try {
      if (typeof window.__kioskQuickClearTest === 'function') { window.__kioskQuickClearTest(); return; }
    } catch (e) { log('quickClear err', e); }
    enter({ failed: false, total: 4000, results: [
      { name: '阿蜥·地图甲', score: 1200, cleared: true },
      { name: '白娘子·地图乙', score: 1500, cleared: true },
      { name: '小青·地图丙', score: 1300, cleared: true }
    ] });
  });
  document.body.appendChild(btn);
  // v1.13 — 「预览第四关 ▶」入口按钮同样取消：jump=l3 直接进第四关，空格推进；入口不需要鼠标点击。
  // v1.16 — 直接从 DOM 删除(不再只是 display:none)，彻底杜绝任何鼠标按钮残留。
  try { btn.remove(); } catch (eb) { try{ btn.style.setProperty('display','none','important'); btn.tabIndex=-1; }catch(e2){} }

  // 供 CDP 自动预览驱动
  window.__L4 = {
    enter: enter,
    finish: finish,
    replay: replay,
    // [待机修复] 复位「本轮已结算」闸门：新一局开局 / 开发者跳关测试时调用，
    // 让第四关可以再次进入。正常扫码开局由下方 __kioskRunStart hook 自动调用。
    resetSession: function () {
      sessionFinished = false;
      finished = false;
      clearAutoTimers();
      // [2026-11-24 全屏修复] 这里不再 exitFullscreen：
      //   跳关/新一局开局时要「保持全屏(无边框)」，退出全屏正是"开始游戏窗口变小"的回归根因。
      //   真正需要退全屏的只有 finish() 结算回待机那一处。
      log('session gate reset');
    },
    // 仅供验收脚本/开发者控制台使用；现场玩家侧已无任何跳过入口（2026-11-27 需求：影片不可跳过）
    skipVideo: finishTransition,
    videoState: function () {
      return {
        playing: !!vLayer && vLayer.style.display === 'flex',
        paused: video ? video.paused : null,
        muted: video ? video.muted : null,
        t: video ? Math.round(video.currentTime * 100) / 100 : 0,
        dur: video && isFinite(video.duration) ? Math.round(video.duration * 100) / 100 : 0
      };
    },
    state: function () {
      var vplaying = !!vLayer && vLayer.style.display === 'flex';
      return {
        carry: pending ? pending.total : 0, finished: finished,
        visible: ov.style.display === 'flex',
        videoPlaying: vplaying,
        l4Shown: ov.style.display === 'flex' && !vplaying
      };
    }
  };
  // —— [待机修复] 新一局开局自动复位闸门 ——
  // __kioskRunStart 由 game.js/core 稍后定义（本脚本在其后加载，但定义可能再延后），用轮询等到它出现后包一层：
  // 每次真正的新一局开局（玩家扫码授权后调用）先把 sessionFinished 复位为 false，
  // 保证第二位及以后的顾客仍能看到过场影片 + 第四关，而不是被上一轮的闸门挡住。
  (function hookRunStart() {
    var tries = 0, hooked = false;
    var timer = setInterval(function () {
      try {
        var rs = window.__kioskRunStart;
        if (typeof rs === 'function' && !rs.__l4IdleWrapped) {
          var wrapped = function () {
            sessionFinished = false;
            finished = false;
            clearAutoTimers();
            // [2026-11-24 全屏修复] 不再 exitFullscreen：开局必须保持大屏已建立的整页全屏(无边框)。
            //   exitFullscreen 只保留在 finish() 结算回待机时调用，避免"开始游戏窗口变小"。
            log('new run started → session gate reset');
            return rs.apply(this, arguments);
          };
          wrapped.__l4IdleWrapped = true;
          window.__kioskRunStart = wrapped;
          hooked = true;
          clearInterval(timer);
          log('__kioskRunStart hooked');
        }
      } catch (e) {}
      if (!hooked && ++tries > 200) clearInterval(timer);   // 约 60s 兜底
    }, 300);
  })();

  log('ready (orig callback wrapped)');

  // —— v1.14 [扫码直达 ?qr=1] 用户要求「进去后弹真实二维码来启动游戏」——
  // 复用网页原生门禁(__kioskShowQr/createSession，连真实微信云，测试码 a1check 不碰现场 hz01)：
  //   打开即出真实可扫二维码 → 手机微信扫码+点「启动现场游戏」→ 云端 confirmed
  //   → 大屏轮询到 verified → 按空格收码授权 → 直接快进三关 → 过场影片 → 第四关。
  // 全程空格推进、零鼠标按钮（桥接层按钮已在上方隐藏）。
  try {
    var isQr = /[?&]qr=1(?:&|$)/.test(location.search || '');
    if (isQr) {
      log('QR direct mode armed');
      // 原生门禁在大屏加载完成会自动出码(__kioskShowQr)。这里确保它一定出，并持续补码防被待机循环收走。
      var qrBootTimer = setInterval(function () {
        try {
          if (window.__kioskSessionAuthorized === true) { clearInterval(qrBootTimer); return; }
          if (window.__kioskQrVisible && !window.__kioskQrVisible() && window.__kioskShowQr) window.__kioskShowQr();
        } catch (eq) {}
      }, 800);
      setTimeout(function () { clearInterval(qrBootTimer); }, 180000);   // 3 分钟兜底
      // 用户要「扫码后进第四关」：扫码确认+空格收码授权后，原生 __kioskAfterQrClosed 会开真实三关。
      // 这里在【授权刚完成】时抢先一步：拦截 afterQrClosed，改为快进三关 → __kioskOnRunComplete → 过场 → 第四关。
      // 用标志位只触发一次，避免与原生开局重复。
      var qrJumpDone = false;
      var qrAuthTimer = setInterval(function () {
        try {
          if (window.__kioskSessionAuthorized !== true || qrJumpDone) return;
          // 等快进函数就绪（core 加载完才有）
          if (typeof window.__kioskQuickClearTest !== 'function') return;
          qrJumpDone = true;
          clearInterval(qrAuthTimer);
          clearInterval(qrBootTimer);
          // 关键：把原生「收码后开真实三关」的回调变成空操作，避免与快进撞车。
          // 此刻 core 已就绪（授权意味着游戏已跑起来），覆盖安全。
          try { window.__kioskAfterQrClosed = function () { return true; }; } catch (eO) {}
          try { window.__kioskCompleteHoldMs = 3600000; } catch (eH) {}
          setTimeout(function () {
            try { window.__kioskQuickClearTest(); }
            catch (eqc) { log('qr quickClear err', eqc); }
          }, 80);
          log('QR authorized → jump to L4');
        } catch (eq2) {}
      }, 200);
      setTimeout(function () { clearInterval(qrAuthTimer); }, 180000);
    }
  } catch (eqr) { log('qr mode err', eqr); }

  // —— [完整体验 ?full=1] 免扫码：授权 + 收起二维码 + 走真实 __kioskRunStart 从第一关开打 ——
  // —— [一键跳关 ?jump=l3] 免扫码：快进三关到第三关结束 → 真实结算链路 → 过场影片 → 第四关 ——
  // 两种模式都免授权/收码；full=1 从第一关真打，jump=l3 直接跳过前三关的游玩。
  // 三关结算后都由包装的 __kioskOnRunComplete 自然衔接：过场影片 → 第四关。
  try {
    var isFull = /[?&]full=1(?:&|$)/.test(location.search || '');
    var isJump = /[?&]jump=l3(?:&|$)/.test(location.search || '');
    if (isFull || isJump) {
      if (btn) btn.style.display = 'none';      // 快捷模式隐藏「预览第四关」按钮（已自动衔接）
      window.__kioskSessionAuthorized = true;   // 直接授权（仅本地预览副本）
      try { window.__guideSeenRun = true; } catch (e) {}   // 跳过说明图
      // 压制二维码浮层（初始化脚本会出码）：持续隐藏直到本轮开局成立
      var hideGate = function () {
        try {
          var gw = document.getElementById('gateWrap'), g = document.getElementById('gate');
          if (gw) gw.classList.add('hidden');
          if (g) g.classList.add('hidden');
        } catch (e) {}
      };
      hideGate();
      var bootTries = 0;
      var bootTimer = setInterval(function () {
        hideGate();

        if (isJump) {
          // 一键跳关：直接调用引擎「快速过关」——随机三关分数走与真实通关完全相同的结算链路。
          // 引擎脚本就绪后 __kioskQuickClearTest 才会出现，故轮询等待。
          if (typeof window.__kioskQuickClearTest !== 'function') {
            if (++bootTries > 200) clearInterval(bootTimer);   // 约 60s 兜底
            return;
          }
          // 已触发过（enter 已把 carry 记下）就不再重复调用
          if (window.__L4 && window.__L4.state && window.__L4.state().carry > 0) {
            clearInterval(bootTimer);
            log('jump L3-end already triggered');
            return;
          }
          // 拉长结算停留，避免 18s 后自动回首页打断过场/第四关
          try { window.__kioskCompleteHoldMs = 3600000; } catch (e) {}
          try { window.__kioskQuickClearTest(); } catch (e) { log('jump quickClear err', e); }
          log('jump → L3 end triggered via __kioskQuickClearTest');
          if (++bootTries > 4) clearInterval(bootTimer);   // 最多补 4 次，防 order 未就绪的空跑
          return;
        }

        // —— 原 full=1：从第一关真实开局 ——
        var rs = null;
        try { rs = window.__kioskRunState ? window.__kioskRunState() : null; } catch (e) {}
        if (rs && rs.active) { clearInterval(bootTimer); log('full run started (real 3 stages)'); return; }
        if (typeof window.__kioskRunStart !== 'function') return;   // 引擎未就绪
        var r = null;
        try { r = window.__kioskRunStart(); } catch (e) { r = { ok: false, reason: String(e) }; }
        if (r && r.ok) { clearInterval(bootTimer); log('full run started via __kioskRunStart'); }
        else if (r && /^bad_scene/.test(r.reason || '')) { /* 等引擎回 menu 再试 */ }
        bootTries++;
        if (bootTries > 120) clearInterval(bootTimer);   // 约 36s 兜底
      }, 300);
    }
  } catch (e) { log('boot err', e); }
})();

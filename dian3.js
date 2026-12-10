/* ================= 杭州店3.0 · 横屏选择页 + 双关卡串联控制器 =================
   规则（用户 2026-11-28 定稿）：
   - 扫码后横屏选择页：阿蜥吸在锚点左右摆动，摆到左→左卡亮红，摆到右→右卡亮红
   - 空格/点击亮卡选择。选左=前三关→九龙；选右=九龙→前三关
   - 任一关玩完（含失败）都继续下一关；两关结束结算总分=各关分直接相加
   只读游戏逻辑，不改动 core_runtime.js / jiulong.html 的玩法，仅通过 URL 参数 + postMessage 上报分数。 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var pick = $('pick'), game = $('game'), gameFrame = $('gameFrame'), gameLabel = $('gameLabel');
  var gameBar = $('gameBar');
  var preloadFrame = $('preloadFrame');
  var loading = $('loading'), result = $('result');
  var cardL = $('cardL'), cardR = $('cardR');

  // ---------- [v8] overlay 模式：本页被 index.html 用 iframe 盖在待机画面上 ----------
  //   ?overlay=1 → 整页透明，只留「两卡 + 钟摆阿蜥」浮在真实待机画面上；
  //   选完 / 玩完由 postMessage 通知父页（关闭弹层、回待机）。
  var OVERLAY = /[?&]overlay=1(?:[&#]|$)/.test(location.search) && window.parent !== window;
  if (OVERLAY) { try { document.body.classList.add('ov'); document.documentElement.classList.add('ov'); } catch (eOv) {} }

  // [v9] 竖屏手机没有空格键：底部提示改成「点那张卡」，别写「按空格」
  (function () {
    try {
      // 窄屏（竖屏手机）或矮屏（手机横屏 844x390）都算触屏手机：没有空格键
      var isPhoneView = (window.innerHeight || 0) <= 560 ||
        (window.matchMedia && window.matchMedia('(max-aspect-ratio: 1/1)').matches);
      if (!isPhoneView) return;
      var h = $('hint');
      if (h) h.innerHTML = '点阿蜥碰到的那张卡　马上开始';
      var sub = $('subtitle');
      if (sub) sub.innerHTML = '阿蜥摆到左边玩「杭州限定版关卡」，摆到右边玩「九龙救白蛇」';
    } catch (e) {}
  })();
  function tellHost(msg) {
    try { if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*'); } catch (e) {}
  }

  // ---------- 九龙后台预加载（v3）----------
  // jiulong.html 是 46MB standalone（图片音频全内联），点卡后才创建 iframe 要现解析整包，
  // 现场实测「关卡加载中」会卡十几秒。改为：进选择页即后台加载并常驻，选右卡直接切台前。
  // 九龙自带 WAIT_HOME_MUSIC（embed=1 时封面曲静默），后台加载不会出声；
  // 切到台前时 postMessage home-visible 才起封面曲，与现场宿主桥行为一致。
  // [v18 2026-11-29] 末尾加 &jv= 缓存破除：jiulong.html 本轮加了「后台休眠」补丁，
  //   而它本身没有 ?v= 版本号（48MB 不方便走内容哈希）→ 必须换 URL 才会重新取一次，
  //   否则浏览器 HTTP 缓存 + SW 会把旧字节一直喂回来，补丁永远不生效。
  //   同一 origin 下 SW 仍按 file 名归类（target 不变），行为与之前一致。
  var PRE_URL = 'jiulong.html?dian3=1&nosw=1&embed=1&l4fill=1&carry=0&preload=1&jv=80axireplay';
  var PRE_PRE_URL = 'index.html?dian3=1&nosw=1&kiosk=dian3';
  // [v5] 顶层待机页扫码确认后跳来时带 sid；选关后透传给游戏 iframe（skipgate 免二次扫码）
  var D3_QUERY = location.search || '';
  var sidM = D3_QUERY.match(/[?&]sid=([^&]+)/);
  var D3_SID = sidM ? decodeURIComponent(sidM[1]) : '';
  try { if (!D3_SID) D3_SID = sessionStorage.getItem('__d3Sid') || ''; } catch (e) {}
  function withSid(url) {
    return url + (D3_SID ? '&sid=' + encodeURIComponent(D3_SID) : '');
  }
  var preState = 'idle';        // idle → loading → ready
  var preReadyAt = 0;
  var preFail = 0;

  function layoutIframe(el, key) {
    if (key === 'pre') {
      // [HZ-LANDSCAPE] 前三关 core 已改为 16:9 取景窗（VIEW_W=1707,VIEW_H=960），
      //   本体自身就是横屏、正立、比例正常，iframe 直接全屏铺满（与九龙 l4 一致）。
      //   不再旋转、不再 scaleX 拉伸。竖屏手机也全屏，core 按 fit=contain 等比居中显示。
      el.style.width = '100%'; el.style.height = '100%';
      el.style.left = '0'; el.style.top = '0';
      el.style.transformOrigin = ''; el.style.transform = 'none';
    } else {
      el.style.width = '100%'; el.style.height = '100%';
      el.style.left = '0'; el.style.top = '0';
      el.style.transformOrigin = '';
      el.style.transform = 'none';
    }
  }
  // key: 'pre' | 'l4' | null(都不显示)
  function showIframe(key) {
    gameFrame.classList.toggle('show', key === 'pre');
    if (preloadFrame) preloadFrame.classList.toggle('show', key === 'l4');
  }
  function startPreload() {
    if (!preloadFrame || preState !== 'idle') return;
    preState = 'loading';
    try { preloadFrame.src = PRE_URL; } catch (e) { preState = 'idle'; }
  }
  function wakeL4Music() {
    try {
      var w = preloadFrame && preloadFrame.contentWindow;
      if (w) w.postMessage({ source: 'jiulong-host', command: 'home-visible' }, '*');
    } catch (e) {}
  }
  // [v18 2026-11-29 性能] 后台实例休眠/唤醒。
  //   九龙是 3D 级全屏重绘（自测量：它在后台空转时，主线程 TaskDuration 从 767ms/4s 涨到 1209ms/4s，
  //   +58%），前三关在台前玩的时候它还在后台 60fps 重绘 → 现场表现就是「游戏过程很卡」。
  //   现在只要它不在台前就 dom-sleep：主循环 early-return，不 update 不 render。
  //   旧包（未打补丁）收不到这条消息也不报错，行为退回原样，不会卡流程。
  function sleepL4(on) {
    try {
      var w = preloadFrame && preloadFrame.contentWindow;
      if (w) w.postMessage({ source: 'jiulong-host', command: on ? 'dom-sleep' : 'dom-wake' }, '*');
    } catch (e) {}
  }
  // 前三关 iframe 停画（九龙在台前时它没必要重绘）。core 侧走 __kioskDrawSuppressed 既有开关。
  function suppressPreGame(on) {
    try {
      var w = gameFrame && gameFrame.contentWindow;
      if (w) w.__kioskDrawSuppressed = !!on;
    } catch (e) {}
  }
  // 首次交互后 700ms 启动后台预加载，避免抢占选择页 Logo/轮播的首帧
  (function armPreload() {
    var go = function () { setTimeout(startPreload, 700); };
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go);
  })();
  if (preloadFrame) {
    // 必须先按真实 16:9 布局再加载：jiulong.html 首次装填渲染倍率在页面初始化时量取，
    // 若那时还是 iframe 默认 300x150，切到台前后画面会缩放错位。
    layoutIframe(preloadFrame, 'l4');
    preloadFrame.addEventListener('load', function () {
      preState = 'ready'; preReadyAt = Date.now();
      // [v18] 后台实例加载完就休眠（它此刻不在台前）；已在台上则保持唤醒。
      if (!(run.active && run.order[run.idx] === 'l4')) sleepL4(true);
      // 若用户已经进了九龙且遮罩还开着，就绪即收起
      if (run.active && run.order[run.idx] === 'l4') {
        setTimeout(function () {
          loading.classList.remove('on');
          focusGameFrame();
          armL4SpaceStart();
        }, 120);
      }
    });
    preloadFrame.addEventListener('error', function () { preFail++; preState = 'idle'; });
  }

  // ---------- 锚点钟摆动画 ----------
  // [v17 2026-11-29 用户「真实的锚点后左右晃」] 阿蜥整体改由 canvas 绘制（dian3_hero.js）：
  //   舌头 + 阿蜥 作为刚性装配体绕树桩锚点圆心旋转，帧用游戏本体 24 帧姿态表。
  //   这里只负责产生「摆角」并决定压在哪一侧（卡片高亮 / 8fps 连续帧 / 撞击波），
  //   渲染全部交给 hero。周期不再写死 2.4s，改按单摆 T=2π√(L/g) 跟绳长走。
  /* ---------- [v27 2026-11-30 用户] 一张卡 = 一关，会话内进度跨多次进出选关保留 ----------
     用户口径：「不论先过左卡还是右卡，过关计分完成后都要回到选择画面。刚才过关的关卡图片换成
     首页图（不要动态图）并变灰，灰色首页上面叠一个绿色勾、写『已过关』，阿蜥一样左右摇摆，
     只是灰色的关卡已经不能再选，只能选另外一边进入游戏。」
     于是这一版把「一次扫码连打两关」拆成【一关一回合】：
       ① 选左卡 = 只打前三关；选右卡 = 只打九龙救白蛇（右卡仍完整播有声穿越再进首页）；
       ② 本关打完（含三条命用完未通关）→ 回选择画面，该卡退成静态首页图 + 灰化 + 绿勾「已过关」；
       ③ 两关都打完才弹「两关总分」→ 飞入 500 强榜（写榜仍然只有一次，不会一局入两次榜）。
     注意：sess 必须定义在 tickSwing() 首次同步执行之前（它在 8fps/首帧就会读 sess.done）。 */
  var sess = {
    scores: { pre: null, l4: null },
    cleared: { pre: false, l4: false },
    done: { pre: false, l4: false }
  };
  function sideKey(side) { return side === 'L' ? 'pre' : 'l4'; }
  function sessAny() { return sess.done.pre || sess.done.l4; }
  function sessAll() { return sess.done.pre && sess.done.l4; }
  function sessTotal() { return (sess.scores.pre || 0) + (sess.scores.l4 || 0); }
  function resetSess() {
    sess.scores = { pre: null, l4: null };
    sess.cleared = { pre: false, l4: false };
    sess.done = { pre: false, l4: false };
  }

  // ---------- [v51 2026-12-01 用户] 选关 / 进关音效 ----------
  //   素材统一放 res_core/audio/（与胜利音效同目录）：
  //     pendulum_tick/tock.wav = 钟摆滴答（合成，左右两端各一声）
  //     选择音效.mp3 = 选卡反馈 + 进前三关；JUMP.mp3 = 阿蜥翻滚跳入关卡
  //     进入音效.mp3 = 选关页选中九龙救白蛇右卡的瞬间（v53 从游戏开局改到这里）
  //   每个文件复用一个 Audio 元素，重播先 pause+归零，避免连按堆音；自动播放被拦走静音起播兜底。
  var _d3SfxEls = {}, _d3SfxLog = [];
  function playD3Sfx(file, vol, rate) {
    try {
      var a = _d3SfxEls[file];
      if (!a) { a = new Audio('res_core/audio/' + file); a.preload = 'auto'; _d3SfxEls[file] = a; }
      try { a.pause(); a.currentTime = 0; } catch (e0) {}
      try { a.volume = (vol == null ? 0.7 : vol); a.playbackRate = (rate == null ? 1 : rate); a.muted = false; } catch (eV) {}
      var p = a.play();
      if (p && p.catch) p.catch(function () {
        try {
          a.muted = true;
          var p2 = a.play();
          if (p2 && p2.then) p2.then(function () { setTimeout(function () { try { a.muted = false; } catch (e) {} }, 80); }).catch(function () {});
        } catch (e) {}
      });
      _d3SfxLog.push({ f: file, t: Date.now(), vol: a.volume });
      if (_d3SfxLog.length > 60) _d3SfxLog.shift();
      return a;
    } catch (e) { return null; }
  }
  // 摆到左端响低音「答」，右端响高音「滴」；音高微差让左右耳感不同
  function pendulumTick(toLeft) {
    playD3Sfx(toLeft ? 'pendulum_tock.wav' : 'pendulum_tick.wav', 0.42, toLeft ? 0.94 : 1.05);
  }
  var _pickSfxAt = 0;

  var GRAVITY_PX = 1500;
  var swing = { angle: 0, max: 30, period: 2400, t0: 0, running: true, side: 'L', hitAt: 0 };
  function heroSync() {
    var h = window.__d3Hero;
    if (!h || !h.layout) return;
    try {
      var lay = h.layout();
      if (lay && lay.amp) swing.max = lay.amp;
      if (lay && lay.L) {
        var T = 2 * Math.PI * Math.sqrt(Math.max(40, lay.L) / GRAVITY_PX) * 1000;
        swing.period = Math.max(1600, Math.min(4200, T));
      }
    } catch (e) {}
  }
  heroSync();
  window.addEventListener('resize', heroSync, { passive: true });
  window.addEventListener('orientationchange', function () { setTimeout(heroSync, 150); });
  window.addEventListener('load', function () { setTimeout(heroSync, 60); });
  setTimeout(heroSync, 500);   // hero 的 canvas 挂载后（DOMContentLoaded）再校一次几何

  function bumpCard(c) {
    if (!c) return;
    c.classList.remove('hit');
    void c.offsetWidth;
    c.classList.add('hit');
    setTimeout(function () { c.classList.remove('hit'); }, 300);
  }
  function tickSwing() {
    if (swing.running) {
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      if (!swing.t0) swing.t0 = now;
      var ph = ((now - swing.t0) % swing.period) / swing.period;
      swing.angle = Math.sin(ph * Math.PI * 2) * swing.max;
      // 正角 = 摆向右侧（阿蜥 body 在锚点右下方），负角 = 摆向左侧
      if (window.__d3Hero) window.__d3Hero.setAngle(swing.angle);
      var a = swing.angle, edge = swing.max * 0.34;
      if (a < -edge) swing.side = 'L';
      else if (a > edge) swing.side = 'R';
      // [v27] 已过关的卡不再亮红边/上浮：阿蜥照样摆过去，但那张卡在视觉上已经是「灰掉的历史」
      cardL.classList.toggle('active', swing.side === 'L' && !sess.done.pre);
      cardR.classList.toggle('active', swing.side === 'R' && !sess.done.l4);
      if (typeof syncPlayingCards === 'function') syncPlayingCards();
      if (Math.abs(a) > swing.max * 0.88 && now - swing.hitAt > 1100) {
        swing.hitAt = now;
        bumpCard(a < 0 ? cardL : cardR);
        pendulumTick(a < 0);               // [v51] 摆到两端各一声钟摆滴答（左=答 / 右=滴）
      }
    }
    requestAnimationFrame(tickSwing);
  }
  tickSwing();

  // ---------- [v14] 两卡 16:9 首页封面 + 碰到的卡 8fps 游戏画面连续帧 ----------
  // 每张卡：.home=静止首页封面（没碰到时显示）；.seq=注入的真实游戏画面帧，
  // 只有 .card.playing（=阿蜥摆到该侧）时才亮，且以 8fps 循环切换。另一张卡始终显示首页。
  function setupCardFrames(frameId, prefix, count, ext) {
    var box = $(frameId), imgs = [], cur = 0;
    for (var i = 1; i <= count; i++) {
      var im = new Image();
      im.src = prefix + '/f' + (i < 10 ? '0' + i : i) + ext;
      im.className = 'seq';
      box.appendChild(im);
      imgs.push(im);
    }
    if (imgs[0]) imgs[0].classList.add('on');
    return { imgs: imgs, cur: 0 };
  }
  // [v32 2026-11-30 用户] 左卡原来的 12 张静态游戏帧也退役：改成实机视频循环
  //   （首页停 2s → 白娘子片段 7s → 再首页 2s，见下面 cardVidL 那一段）。不再注入那 12 张 jpg。
  // [v30] 右卡 10 张静态帧同样已在 v30 退役。两卡现在都是视频卡，静态帧函数保留仅为兼容旧脚本，无调用点。
  function syncPlayingCards() {
    // [v30/v32] 两张卡都常驻「首页图 → 视频」循环，永远不进 .playing ——
    //   否则 .home 被藏起来后，视频那 2 秒「首页态」会露出黑底。
    cardL.classList.remove('playing');
    cardR.classList.remove('playing');
  }

  /* [v30 2026-11-30 用户] 右卡预览：首页静止 2 秒 → 播 3 秒实机视频 → 再回首页 2 秒，无限循环。
     三个必须守住的约束：
     ① 视频必须静音：kiosk 没有任何用户手势，带声 video 的 play() 会被 Chrome 直接 reject
        （NotAllowedError），卡面会永远停在首页。muted 是自动播放的硬前提。
     ② 视频层只在 .on 时可见：首页态露出下方 .home 静态图（开头正好是同一帧），循环里不闪黑。
     ③ 选关层关闭时必须停：父页 #d3Layer 是 display:none，iframe 内部收不到任何通知，
        所以用 1s 一次的轻量轮询看 #cardR 还有没有实际尺寸，没有就 pause，别白烧解码器。 */
  var cardVid = $('cardVid');
  var CARD_HOME_MS = 2000;
  var cardVTimer = 0, cardVRunning = false;
  function cardVidHome() {
    if (!cardVid) return;
    cardVid.classList.remove('on');
    try { cardVid.pause(); cardVid.currentTime = 0; } catch (eV1) {}
    clearTimeout(cardVTimer); cardVTimer = 0;
    if (cardVRunning) cardVTimer = setTimeout(cardVidPlay, CARD_HOME_MS);
  }
  function cardVidPlay() {
    if (!cardVid || !cardVRunning || sess.done.l4) return;
    cardVid.classList.add('on');
    try { cardVid.currentTime = 0; } catch (eV2) {}
    var p = cardVid.play();
    if (p && p.catch) p.catch(cardVidHome);   // 自动播放被拒/解码失败 → 退回首页，绝不白屏
  }
  function cardVidStart() {
    if (!cardVid || cardVRunning) return;      // 幂等：已在循环里就不打断当前进度
    cardVRunning = true;
    cardVidHome();
  }
  function cardVidStop() {
    cardVRunning = false;
    clearTimeout(cardVTimer); cardVTimer = 0;
    if (!cardVid) return;
    cardVid.classList.remove('on');
    try { cardVid.pause(); } catch (eV3) {}
  }
  if (cardVid) {
    cardVid.addEventListener('ended', cardVidHome);
    // 文件缺失 / 编码不支持：当成「没有这块」处理，静态首页照旧，选关流程不受影响
    cardVid.addEventListener('error', function () { cardVidStop(); });
  }
  function refreshCardVideo() {
    if (!cardVid) return;
    var c = $('cardR');
    if (!c || sess.done.l4 || document.visibilityState === 'hidden') { cardVidStop(); return; }
    var r = c.getBoundingClientRect();
    if (r.width > 40 && r.height > 20 && r.bottom > -20 && r.top < (window.innerHeight || 9999) + 20) cardVidStart();
    else cardVidStop();
  }
  setInterval(refreshCardVideo, 1000);
  document.addEventListener('visibilitychange', refreshCardVideo);
  refreshCardVideo();

  /* [v32 2026-11-30 用户] 左卡预览同样改成「首页静止 2 秒 → 播 7 秒白娘子片段 → 再首页 2 秒」无限循环。
     约束与右卡完全相同：muted 才能无手势自动播；视频层只在 .on 时可见（首页态露下方的 .home）；
     选关层关闭 / 已过关时停播。两套状态机各自独立，互不干扰。 */
  var cardVidL = $('cardVidL');
  var cardVLTimer = 0, cardVLRunning = false;
  function cardVidLHome() {
    if (!cardVidL) return;
    cardVidL.classList.remove('on');
    try { cardVidL.pause(); cardVidL.currentTime = 0; } catch (eL1) {}
    clearTimeout(cardVLTimer); cardVLTimer = 0;
    if (cardVLRunning) cardVLTimer = setTimeout(cardVidLPlay, CARD_HOME_MS);
  }
  function cardVidLPlay() {
    if (!cardVidL || !cardVLRunning || sess.done.pre) return;
    cardVidL.classList.add('on');
    try { cardVidL.currentTime = 0; } catch (eL2) {}
    var p = cardVidL.play();
    if (p && p.catch) p.catch(cardVidLHome);
  }
  function cardVidLStart() {
    if (!cardVidL || cardVLRunning) return;
    cardVLRunning = true;
    cardVidLHome();
  }
  function cardVidLStop() {
    cardVLRunning = false;
    clearTimeout(cardVLTimer); cardVLTimer = 0;
    if (!cardVidL) return;
    cardVidL.classList.remove('on');
    try { cardVidL.pause(); } catch (eL3) {}
  }
  if (cardVidL) {
    cardVidL.addEventListener('ended', cardVidLHome);
    cardVidL.addEventListener('error', function () { cardVidLStop(); });
  }
  function refreshLeftCardVideo() {
    if (!cardVidL) return;
    var c = $('cardL');
    if (!c || sess.done.pre || document.visibilityState === 'hidden') { cardVidLStop(); return; }
    var r = c.getBoundingClientRect();
    if (r.width > 40 && r.height > 20 && r.bottom > -20 && r.top < (window.innerHeight || 9999) + 20) cardVidLStart();
    else cardVidLStop();
  }
  setInterval(refreshLeftCardVideo, 1000);
  document.addEventListener('visibilitychange', refreshLeftCardVideo);
  refreshLeftCardVideo();

  /* [v27] 选关页的进度外观：卡面回静态首页图 → 灰化 → 叠绿勾「已过关」，并同步标题/副标题/提示。
     纯 DOM class 切换，不做任何 canvas 绘制；阿蜥摇摆由 hero 层独立跑，完全不受影响。 */
  var HINT_BASE = '阿蜥碰到哪张卡，按 <b>空格</b> 就进哪一关';
  function syncCardDone() {
    [[cardL, 'pre'], [cardR, 'l4']].forEach(function (pair) {
      var c = pair[0], k = pair[1];
      if (!c) return;
      var dn = !!sess.done[k], ok = !!sess.cleared[k];
      c.classList.toggle('done', dn);
      // [v36] 只剩一关未过时，把那张可选卡常亮红框（与阿蜥摆向无关），
      // 现场一眼看出「空格会进这一关」，不再出现对着灰卡按空格没反应的歧义。
      c.classList.toggle('solo', sessAny() && !sessAll() && !dn);
      c.classList.toggle('doneFail', dn && !ok);
      c.setAttribute('aria-disabled', dn ? 'true' : 'false');
      var b = c.querySelector('.doneMask b');
      if (b) b.textContent = (dn && !ok) ? '未通关' : '已过关';
      if (!dn) c.classList.remove('locked');
    });
    var t = $('title'), s = $('subtitle'), h = $('hint');
    if (t) t.textContent = sessAll() ? '两关都已完成' : (sessAny() ? '已过关 · 请选择另一关' : '请选择你要进入的关卡');
    if (s) s.textContent = sessAll()
      ? '两关分数已合并上榜 · 可点「再玩一次」重新开始'
      : (sessAny() ? '灰色的关卡已经过关，只能进入另一张卡' : '阿蜥摆到左边玩「杭州限定版关卡」，摆到右边玩「九龙救白蛇」');
    if (h) {
      h.classList.remove('lock');
      h.innerHTML = sessAll() ? '本局两关都已完成'
        : (sessAny() ? '灰色关卡不可再选，按 <b>空格</b> 进入另一关' : HINT_BASE);
    }
    syncPlayingCards();
    // [v30/v32] 已过关的卡固定静态灰首页，不播视频；否则按可见性恢复循环
    if (sess.done.l4) cardVidStop(); else refreshCardVideo();
    if (sess.done.pre) cardVidLStop(); else refreshLeftCardVideo();
  }

  // 按到已过关的卡：卡片抖一下 + 提示变红，明确「这关不能选了」
  var hintLockTimer = 0;
  function flashLocked(key) {
    var c = key === 'pre' ? cardL : cardR;
    if (c) { c.classList.remove('locked'); void c.offsetWidth; c.classList.add('locked'); }
    var h = $('hint');
    if (h) {
      h.classList.add('lock');
      h.innerHTML = '「' + (run.labels[key] || '这一关') + '」已过关，请选择另一关';
      clearTimeout(hintLockTimer);
      hintLockTimer = setTimeout(function () {
        var h2 = $('hint');
        if (h2) { h2.classList.remove('lock'); syncCardDone(); }
      }, 2200);
    }
  }

  /* [v27] 只打完一关就停在选关页时的兜底倒计时：
     大屏现场玩家可能打完一关就走，不能让他吊在这一页、也不能让成绩丢掉。
     没选另一边 → 用已得分数走一次正常结算（总分弹窗 → 500 强榜 → 回待机）。
     [v43 2026-11-30 用户] 「打完九龙回来应该看到灰卡」：原来是 30 秒，玩家刚打完一关
     还没来得及选另一边（或正在看灰卡）就被按已得分结算 → 紧接着回待机，现场再看就是
     一张全新的选关页（两卡都彩色），很容易被当成「灰卡没生效」。放宽到 90 秒。 */
  var PICK_IDLE_SEC = 90, pickIdleLeft = 0, pickIdleTimer = 0;
  function cancelPickIdle() {
    clearInterval(pickIdleTimer); pickIdleTimer = 0; pickIdleLeft = 0;
    var p = $('pickCount'); if (p) p.innerHTML = '';
  }
  function armPickIdle() {
    cancelPickIdle();
    if (!sessAny() || sessAll()) return;
    pickIdleLeft = PICK_IDLE_SEC;
    var tick = function () {
      var pc = $('pickCount');
      if (pickIdleLeft <= 0) {
        cancelPickIdle();
        if (!run.active && pick && pick.style.display !== 'none') showResult();
        return;
      }
      if (pc) pc.innerHTML = '<b>' + pickIdleLeft + '</b> 秒后按已得分结算上榜，返回待机';
      pickIdleLeft--;
    };
    tick();
    pickIdleTimer = setInterval(tick, 1000);
  }

  // ---------- 串联状态机 ----------
  var run = {
    order: [],        // ['pre','l4'] 或 ['l4','pre']
    idx: 0,
    scores: { pre: null, l4: null },
    cleared: { pre: false, l4: false },
    labels: { pre: '杭州限定版关卡', l4: '九龙救白蛇' },
    sessionId: D3_SID,// [v5] 顶层待机页扫码确认的会话；iframe 上报可覆盖，用于共用 500 强云端榜提交
    active: false
  };

  // ---------- 左上角关卡名（v21 2026-11-29 用户定稿）----------
  //   ① 前三关阶段：不再写「第 1 / 2 关 · 前三关」，改成本轮实际角色关卡名
  //      （三侠固定顺序 阿蜥 → 白娘子 → 小青，走 core 的 __kioskRunState().round 实时更新）。
  //   ② 九龙阶段：整条左上小字去掉 —— 九龙自带「龍 + 九龙救白蛇」品牌条，小字压在上面会重叠。
  var PRE_SUB_LABELS = { 1: '第一关 原版阿蜥', 2: '第二关 白娘子阿蜥', 3: '第三关 小青阿蜥' };
  var preLabelTimer = 0;
  function preSubLabel() {
    var round = 1;
    try {
      var w = gameFrame && gameFrame.contentWindow;
      var rs = (w && typeof w.__kioskRunState === 'function') ? w.__kioskRunState() : null;
      if (rs && rs.round) round = Math.max(1, Math.min(3, Number(rs.round) || 1));
    } catch (e) {}
    return PRE_SUB_LABELS[round] || '杭州限定版关卡';
  }
  // 关卡名落位：前三关 HUD 的头像(36,37,r27) + 昵称(x75) 是画在 canvas 里的，
  //   按 core 的 fitScale/offX/offY 反解成页面坐标 → 贴在「昵称正下方」，永不压头像。
  function placeStageLabel() {
    if (!gameLabel) return;
    var gs = null;
    try {
      var w = gameFrame && gameFrame.contentWindow;
      gs = (w && typeof w.__kioskGameState === 'function') ? w.__kioskGameState() : null;
    } catch (e) {}
    var f = gs ? Number(gs.fitScale) : 0;
    if (!(f > 0.2)) { gameLabel.style.left = '96px'; gameLabel.style.top = '52px'; return; }
    var ox = Number(gs.offX) || 0, oy = Number(gs.offY) || 0;
    gameLabel.style.left = Math.round(ox + 75 * f) + 'px';   // 与昵称左缘对齐（头像右侧 12px）
    gameLabel.style.top = Math.round(oy + 47 * f) + 'px';    // 昵称下缘（昵称中心 y=37、字号 16）
  }
  function stageLabelOn(key) {
    clearInterval(preLabelTimer); preLabelTimer = 0;
    if (!gameBar || !gameLabel) return;
    if (key === 'pre') {
      gameBar.classList.remove('l4');
      gameLabel.style.display = '';
      gameLabel.textContent = preSubLabel();
      placeStageLabel();
      // 三关打完一关换下一角色时，core 的 kioskRun.index 才 +1 → 轮询跟上，视觉上无缝
      preLabelTimer = setInterval(function () {
        if (!run.active || run.order[run.idx] !== 'pre') return;
        var t = preSubLabel();
        if (gameLabel.textContent !== t) gameLabel.textContent = t;
        placeStageLabel();
      }, 400);
    } else {
      gameBar.classList.add('l4');
      gameLabel.textContent = '';
    }
  }
  function stageLabelOff() {
    clearInterval(preLabelTimer); preLabelTimer = 0;
    if (gameBar) gameBar.classList.remove('l4');
  }

  // ---------- 共用云端 500 强排行榜（与杭州现场/完整版同一份 kiosk_leaderboard 数据）----------
  var LB_API = 'https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session';
  function lbPost(payload) {
    return Promise.race([
      fetch(LB_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); }),
      new Promise(function (res) { setTimeout(function () { res(null); }, 5000); })
    ]).catch(function () { return null; });
  }
  function lbEscape(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // [LB-TEST-FILTER 2026-11-28] 云端榜里还留着联调期的「杭州店2.0测试 / 12345」等测试行（占前三名）。
  //   云端没有按条删除接口（append-only），只能在展示层剔除，并按「有效行」重排名次（剔除后不跳号）。
  //   与待机榜 index.html 的 LB_TEST_NAMES 保持同一份名单，两处显示口径一致。
  var LB_TEST_NAMES = ['杭州店2.0测试'];
  function isLbTestRow(it) {
    if (!it) return false;
    var nm = String(it.name || '').replace(/\s+/g, '');
    for (var i = 0; i < LB_TEST_NAMES.length; i++) {
      if (nm === LB_TEST_NAMES[i].replace(/\s+/g, '')) return true;
    }
    return false;
  }
  // 服务端 top（原始名次）→ 有效行 + 连续名次。同分并列沿用服务端口径（相同 total 同名次）。
  function normalizeTop(top) {
    var kept = [], pv = null, pr = 0;
    for (var i = 0; i < (top || []).length; i++) {
      var it = top[i] || {};
      if (isLbTestRow(it)) continue;
      var t = Math.max(0, Math.round(Number(it.total) || 0));
      var rk = (pv !== null && t === pv) ? pr : (kept.length + 1);
      pv = t; pr = rk;
      kept.push({ rank: rk, name: it.name || '微信玩家', total: t,
                  lastSessionId: it.lastSessionId || '', pkey: it.pkey || '', avatarUrl: it.avatarUrl || '' });
    }
    return kept;
  }
  // ---------- [v22] 结算两段式：总分弹窗 → 分数飞入 500 强榜 ----------
  //   · 榜样式照搬杭州店2.0（像素奖杯/小红花图标 + 微信头像 + 三栏 grid + 隔行底纹 + 本人行金色高亮）
  //   · 原来的「整页竖排：标题/总分/明细/榜/按钮」拆成：弹窗只讲总分与两关明细，榜单独登场
  var PH_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23493a66'/%3E%3Ccircle cx='20' cy='15' r='7' fill='%23a996cc'/%3E%3Cpath d='M6 36c1.5-8 7-11 14-11s12.5 3 14 11z' fill='%23a996cc'/%3E%3C/svg%3E";
  function avatarSrc(u) { u = String(u || ''); return /^https?:\/\/|^data:image\//.test(u) ? u : PH_AVATAR; }
  function __px(fill) { return fill ? (' fill="' + fill + '"') : ''; }
  function __r(x, y, w, h, fill) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + __px(fill) + '/>'; }
  var __HL = 'rgba(255,255,255,.55)', __SH = 'rgba(0,0,0,.32)';
  // 奖杯（32×32 像素网格，左高光右阴影；金/银/铜由 CSS currentColor 决定）
  var CUP_SVG = '<svg viewBox="0 0 32 32" shape-rendering="crispEdges" aria-hidden="true">' +
    __r(6, 9, 1, 7) + __r(6, 9, 4, 2) + __r(6, 14, 4, 2) +
    __r(25, 9, 1, 7) + __r(22, 9, 4, 2) + __r(22, 14, 4, 2) +
    __r(9, 4, 14, 2) + __r(9, 4, 14, 1, __HL) +
    __r(10, 6, 12, 6) + __r(11, 12, 10, 4) + __r(12, 16, 8, 3) +
    __r(10, 6, 1, 6, __HL) + __r(11, 12, 1, 4, __HL) + __r(12, 16, 1, 3, __HL) +
    __r(20, 6, 2, 6, __SH) + __r(19, 12, 2, 4, __SH) + __r(18, 16, 2, 3, __SH) +
    __r(13, 19, 6, 1) +
    __r(14, 20, 4, 5) + __r(17, 20, 1, 5, __SH) +
    __r(11, 25, 10, 2) + __r(11, 25, 10, 1, __HL) + __r(8, 27, 16, 2) + __r(8, 28, 16, 1, __SH) +
    '</svg>';
  // 小红花（4~10 名）：红瓣 + 暗红描边 + 黄心橙芯 + 绿茎两叶
  var FLOWER_SVG = '<svg viewBox="0 0 32 32" shape-rendering="crispEdges" aria-hidden="true">' +
    __r(15, 20, 2, 10, '#5fae5a') + __r(8, 25, 5, 3, '#5fae5a') + __r(19, 25, 5, 3, '#5fae5a') +
    __r(8, 25, 5, 1, 'rgba(255,255,255,.28)') + __r(19, 25, 5, 1, 'rgba(255,255,255,.28)') +
    __r(13, 5, 6, 5) + __r(13, 22, 6, 5) + __r(5, 13, 5, 6) + __r(22, 13, 5, 6) +
    __r(13, 5, 6, 1, '#c62828') + __r(13, 26, 6, 1, '#c62828') +
    __r(5, 13, 1, 6, '#c62828') + __r(26, 13, 1, 6, '#c62828') +
    __r(10, 10, 12, 12, '#ffd54a') + __r(13, 13, 6, 6, '#ffb300') +
    '</svg>';

  // ---------- [v26 2026-11-30 用户] 上榜庆祝：彩带 + 胜利音效（照搬杭州店2.0 结算榜） ----------
  //   店2.0 结算态的做法：先清空再 spawnConfetti(80)，其间每 900ms 补 8 个持续飘落；
  //   「名次公布那一刻」播 res_core/audio/胜利音效.mp3。这里同口径落地，素材同目录同文件名。
  //   粒子是 DOM + CSS animation（#lbConfetti i + confFall），合成层轻、无需 canvas。
  var CONF_COLORS = ['#ffd85f', '#ff6688', '#85f3c0', '#8bd8ff', '#ffa94d', '#c78bff', '#ffffff'];
  // [v42] 原来 CONF_CAP=90 / 首撒 80，且 left 用 vw —— 而 v33 把 #lbConfetti 收窄成
  //   min(100vw,100vh*9/16) 的竖版列（1080p 下约 607px）。vw 坐标撒出去约 2/3 的粒子
  //   落在容器外被 overflow:hidden 裁掉，现场看只有零星几片。改为百分比定位 + 加量加大。
  var CONF_CAP = 130, confRainTimer = 0, winSfxEl = null;
  function confettiBurst(n) {
    var box = $('lbConfetti'); if (!box) return;
    var over = box.childElementCount + n - CONF_CAP;
    for (var c = 0; c < over; c++) { if (box.firstChild) box.removeChild(box.firstChild); }
    for (var i = 0; i < n; i++) {
      var s = document.createElement('i');
      var w = 8 + Math.random() * 9;
      s.style.left = (2 + Math.random() * 95).toFixed(2) + '%';   // 百分比 = 相对容器宽，绝不越界
      s.style.width = w.toFixed(1) + 'px';
      s.style.height = (w * (1.15 + Math.random() * 0.85)).toFixed(1) + 'px';
      s.style.background = CONF_COLORS[i % CONF_COLORS.length];
      s.style.opacity = (0.72 + Math.random() * 0.28).toFixed(2);
      s.style.animationDuration = (2.8 + Math.random() * 2.2).toFixed(2) + 's';
      s.style.animationDelay = (Math.random() * 1.2).toFixed(2) + 's';
      // 每片各走一条斜线，避免整屏纸屑像下雨一样齐刷刷直落
      s.style.setProperty('--dx', ((Math.random() * 2 - 1) * 9).toFixed(1) + 'vw');
      if (i % 3 === 0) s.style.borderRadius = '50%';
      box.appendChild(s);
    }
  }
  function startConfettiRain() {
    if (confRainTimer) { clearInterval(confRainTimer); confRainTimer = 0; }
    var box = $('lbConfetti');
    if (!box) return;
    box.innerHTML = '';          // 新一轮从零起，不叠上一局残留
    box.classList.add('on');
    confettiBurst(110);
    confRainTimer = setInterval(function () {
      var b = $('lbConfetti');
      if (b && b.classList.contains('on')) confettiBurst(14);   // 定格期间持续飘（店2.0 同款节奏，量略加）
    }, 700);
  }
  function stopConfettiRain() {
    if (confRainTimer) { clearInterval(confRainTimer); confRainTimer = 0; }
    var box = $('lbConfetti');
    if (box) { box.innerHTML = ''; box.classList.remove('on'); box.classList.remove('fade'); }
  }
  function playWinSfx() {
    try {
      stopWinSfx();
      var a = new Audio('res_core/audio/胜利音效.mp3');
      a.volume = 0.8;
      winSfxEl = a;
      var p = a.play();
      if (p && p.catch) p.catch(function () {
        // 自动播放被拦 → 静音起播后再解静音（与店2.0 playLbSfx 同一套兜底）
        try {
          a.muted = true;
          var p2 = a.play();
          if (p2 && p2.then) p2.then(function () {
            setTimeout(function () { try { a.muted = false; } catch (e) {} }, 80);
          }).catch(function () {});
        } catch (e) {}
      });
    } catch (e) {}
  }
  function stopWinSfx() {
    if (winSfxEl) { try { winSfxEl.pause(); } catch (e) {} winSfxEl = null; }
  }

  // 结算视图状态机：countDone（数字滚完）/ ready（榜单数据到手）/ shown（飞入已触发）
  var resCtx = { countDone: false, ready: false, shown: false, timer: 0, data: null, total: 0 };

  // [v23 2026-11-29 用户] 「500 强排行榜完成后就完成游戏，自动回到待机画面，等待下一位玩家扫码启动」
  //   时序：榜单淡入 + 飞入气泡落地（land）→ 起倒计时 → 到 0 走 backToIdle()
  //   （overlay 模式通知父页关弹层并重新出码；独立打开则跳回 index.html）
  // [v39 2026-11-30 用户] 结算页下方两个按钮（再玩一次 / 返回待机画面）已删除，
  //   榜单展示完成 → 3 秒自动回待机，玩家不需要任何操作。
  var AUTO_BACK_SEC = 3;
  var autoBackTimer = 0, autoBackLeft = 0;
  function cancelAutoBack() {
    if (autoBackTimer) { clearInterval(autoBackTimer); autoBackTimer = 0; }
    autoBackLeft = 0;
    var box = $('autoBack'), num = $('autoBackNum');
    if (box) box.classList.remove('on');
    if (num) num.textContent = String(AUTO_BACK_SEC);
  }
  function armAutoBack() {
    cancelAutoBack();
    var box = $('autoBack'), num = $('autoBackNum');
    autoBackLeft = AUTO_BACK_SEC;
    if (num) num.textContent = String(autoBackLeft);
    if (box) box.classList.add('on');
    autoBackTimer = setInterval(function () {
      autoBackLeft--;
      var n = $('autoBackNum');
      if (n) n.textContent = String(Math.max(0, autoBackLeft));
      if (autoBackLeft <= 0) {
        cancelAutoBack();
        backToIdle();
      }
    }, 1000);
  }

  // [v42 2026-11-30 用户] 「总分出来名次后请放彩带特效，特效完成后才能进入待机，现在直接总分完就待机了，太快了」
  //   v39 起是 land() 里 startConfettiRain() + armAutoBack(3s) 同时开跑 → 彩带只飘 3 秒就被 backToIdle 掐断，
  //   现场观感＝「刚出分就回待机」。改成三段式，彩带收干净才允许回待机：
  //     ① 主庆祝 CELEBRATE_MS：榜定格 + 彩带满速持续飘落 + 胜利音效，此段【不显示】自动返回倒计时
  //     ② 收尾 CONFETTI_FADE_MS：停撒新粒子，整层 #lbConfetti 淡出（粒子不会硬切消失）
  //     ③ 淡出结束 → 才 armAutoBack()（3 秒倒计时）→ 到 0 回待机
  var CELEBRATE_MS = 6000, CONFETTI_FADE_MS = 700;
  var celebTimer = 0, celebFadeTimer = 0, celebUntil = 0, celebrating = false;
  function cancelCelebration() {
    if (celebTimer) { clearTimeout(celebTimer); celebTimer = 0; }
    if (celebFadeTimer) { clearTimeout(celebFadeTimer); celebFadeTimer = 0; }
    celebrating = false; celebUntil = 0;
    var box = $('lbConfetti'); if (box) box.classList.remove('fade');
  }
  function startCelebration(ranked) {
    cancelCelebration();
    startConfettiRain();
    if (ranked) playWinSfx();                        // 上榜才鸣乐，未上榜只撒彩带（v26 口径不变）
    celebrating = true;
    celebUntil = Date.now() + CELEBRATE_MS;
    celebTimer = setTimeout(function () {
      celebTimer = 0;
      if (confRainTimer) { clearInterval(confRainTimer); confRainTimer = 0; }   // ① 结束：停止补撒
      var box = $('lbConfetti'); if (box) box.classList.add('fade');            // ② 整层淡出
      celebFadeTimer = setTimeout(function () {
        celebFadeTimer = 0;
        stopConfettiRain();                          // 清空粒子（含 fade class）
        celebrating = false; celebUntil = 0;
        armAutoBack();                               // ③ 特效彻底完成 → 才起「N 秒后自动返回」
      }, CONFETTI_FADE_MS);
    }, CELEBRATE_MS);
  }

  function resetResultView() {
    clearTimeout(resCtx.timer);
    cancelAutoBack();                                  // [v23] 新一轮结算从零起算
    cancelCelebration();                               // [v42] 上一局的彩带庆祝定时器一并收掉
    stopConfettiRain(); stopWinSfx();                  // [v26] 清掉上一局的彩带与胜利音效
    resCtx = { countDone: false, ready: false, shown: false, timer: 0, data: null, total: 0 };
    var board = $('lbBoard'), modal = $('totalModal'), btns = $('resultBtns'), fly = $('flyScore');
    if (board) { board.classList.remove('in'); board.classList.add('on'); }   // 先上屏占位但透明（0 高度量不出来）
    if (modal) { modal.classList.remove('out'); modal.classList.add('on'); }
    if (btns) btns.classList.remove('on');
    if (fly) { fly.classList.remove('on'); fly.textContent = ''; fly.style.transform = ''; }
    var listEl = $('lbList');
    if (listEl) { listEl.style.transition = 'none'; listEl.style.transform = 'translate3d(0,0,0)'; listEl.innerHTML = ''; }
    var rk = $('lbRank'); if (rk) { rk.textContent = '名次计算中…'; rk.className = ''; rk.hidden = false; }   // [v61] 名次并入挑战块时会被隐藏，新一局必须恢复
    var ch = $('lbChallenge'); if (ch) { ch.hidden = true; ch.innerHTML = ''; }            // [v57] 挑战自己文案每局重置
    var g = $('grandTotal'); if (g) g.textContent = '0';
    var h = $('tmHint'); if (h) h.textContent = '分数即将飞入 500 强排行榜…';
  }

  // 建榜：三栏 grid 行（名次+图标 | 头像+昵称 | 分数），行高随视口自适应
  // [v26 2026-11-30 用户] 计算口径改成与杭州店2.0 一致：字号 = 行高 / 1.52、头像 = 字号 × 1.1，
  //   字号进 --lb-fs 后标题（×2.3）也跟着变大 → 会反过来压缩视口高，所以这里迭代 3 次求不动点。
  /* [v33] 构建结算页左右黑底 LOGO 墙（店2.0 #bgSides 同款：中央联名标 + 上下双向跑马灯）。
     素材复用本目录 logo/ 下现成的白/彩双色标；每行两组「A × B」重复两遍 → translateX(-50%) 无缝循环。
     只在初始化时构造一次，之后纯 CSS 动画，不占 JS 帧预算。 */
  function buildLbSides() {
    var root = $('lbSides');
    if (!root || root.dataset.built) return;
    var imgs = ['logo/LOGO_axi_white.png', 'logo/LOGO_open_white.png'];
    function mk(tag, cls, src) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (src) { e.src = src; e.alt = ''; }
      return e;
    }
    Array.prototype.forEach.call(root.querySelectorAll('.sx'), function (sx, si) {
      var isR = sx.classList.contains('sx-r');
      // 中央联名标：左=阿蜥×宇宙，右=宇宙×阿蜥（互为镜像）
      var mark = sx.querySelector('.sx-mark');
      if (mark) {
        var stack = isR ? imgs.slice().reverse() : imgs;
        stack.forEach(function (src, i) {
          if (i) { var x = mk('b', 'mk-x'); x.textContent = '×'; mark.appendChild(x); }
          mark.appendChild(mk('img', '', src));
        });
      }
      // 上下跑马灯：上行 A×B，下行 B×A，各重复两遍供 -50% 无缝衔接
      [['.mq-a .mq-track', 1], ['.mq-b .mq-track', -1]].forEach(function (pair) {
        var t = sx.querySelector(pair[0]); if (!t) return;
        var seq = pair[1] > 0 ? imgs : imgs.slice().reverse();
        for (var dup = 0; dup < 2; dup++) {
          var half = mk('div', 'mq-half');
          for (var u = 0; u < 2; u++) {
            var unit = mk('div', 'mq-unit');
            seq.forEach(function (src, i) {
              if (i) { var xm = mk('b', 'mq-x'); xm.textContent = '×'; unit.appendChild(xm); }
              unit.appendChild(mk('img', '', src));
            });
            half.appendChild(unit);
          }
          t.appendChild(half);
        }
      });
    });
    root.dataset.built = '1';
  }
  buildLbSides();

  function syncBoardMetrics() {
    var board = $('lbBoard'), vp = $('lbViewport'), listEl = $('lbList');
    if (!vp || !listEl) return null;
    var root = board || listEl;
    var rowH = 44, fs = 29, vpH = 0, rowsVisible = 16;
    var vpW = vp.clientWidth || (window.innerWidth || 1920);
    // [v26] 一屏行数的「每行预算」按画幅取向分档：
    //   横屏（现场 1920×1080）= 48px/行 → 一屏 13~14 名、字号约 30px；
    //   竖屏手机（390×844 这类）= 28px/行 → 一屏 23 名左右、字号约 18px（与店2.0 竖屏口径一致）。
    //   若竖屏也用 48px/行，只放得下 10 行、字号 31px，而 390px 宽度塞不下「名次+头像+昵称+分数」，
    //   中栏会被挤成 0 宽（头像昵称整列消失）。
    var portrait = vpW < vpH;
    // [v33] 面板已锁成店2.0 的 9:16 竖版居中框 → 一屏最多 25 名（店2.0 syncRowHeight 同口径）。
    //   小屏（手机竖屏 390×844）下面板只有 390×693、底部按钮+倒计时重，vp 高可能只剩 200px，
    //   若仍硬塞 25 名会把行高压到 8px 完全读不了 → 按可用高度自适应收缩，但行高不低于 24px。
    var unit = 0;
    for (var pass = 0; pass < 4; pass++) {
      vpH = vp.clientHeight;
      if (!vpH || vpH < 80) vpH = Math.max(220, Math.round((window.innerHeight || 900) * 0.6));
      rowsVisible = Math.max(6, Math.min(25, Math.round(vpH / 26)));
      rowH = vpH / rowsVisible;
      fs = rowH / 1.52;
      // 宽度兜底：极窄屏上不让字号大到把三栏挤爆（1920 宽时这条永不触发）
      var fsCap = vpW / 19;
      if (fs > fsCap) { fs = fsCap; rowH = fs * 1.52; rowsVisible = Math.max(6, Math.round(vpH / rowH)); }
      root.style.setProperty('--lb-row-h', rowH.toFixed(2) + 'px');
      root.style.setProperty('--lb-fs', fs.toFixed(2) + 'px');
      root.style.setProperty('--lb-av', (fs * 1.1).toFixed(2) + 'px');
    }
    return { rowH: rowH, vpH: vpH, rowsVisible: rowsVisible, fs: fs };
  }

  function renderBoard(rows500, rank, meKey, sid) {
    var listEl = $('lbList');
    if (!listEl) return null;
    var m = syncBoardMetrics();
    if (!m) return null;
    var frag = document.createDocumentFragment();
    var meIdx = -1;
    for (var i = 0; i < rows500.length; i++) {
      var r = rows500[i];
      var isMe = (meKey && r.pkey === meKey) || (sid && r.lastSessionId === sid);
      if (isMe && meIdx < 0) meIdx = i;
      var d = document.createElement('div');
      d.className = 'lbr' + (r.rank <= 3 ? ' top3' : '') + (i % 2 ? ' alt' : '') + (isMe ? ' me' : '');
      var rk = document.createElement('span'); rk.className = 'rk';
      if (r.rank <= 10) {
        var cup = r.rank <= 3;
        var ico = document.createElement('i');
        ico.className = cup ? ('ico cup c' + r.rank) : 'ico flower';
        ico.innerHTML = cup ? CUP_SVG : FLOWER_SVG;
        rk.appendChild(ico);
      }
      var rkp = document.createElement('i'); rkp.className = 'rkp'; rkp.textContent = '第';
      var rkn = document.createElement('b'); rkn.className = 'rkn'; rkn.textContent = String(r.rank);
      var rks = document.createElement('i'); rks.className = 'rks'; rks.textContent = '名';
      rk.appendChild(rkp); rk.appendChild(rkn); rk.appendChild(rks);
      var mid = document.createElement('span'); mid.className = 'mid';
      var img = document.createElement('img');
      img.className = 'avz'; img.alt = '';
      try { img.loading = 'lazy'; img.decoding = 'async'; } catch (eLz) {}
      img.src = avatarSrc(r.avatarUrl);
      img.onerror = function () { this.onerror = null; this.src = PH_AVATAR; };
      var nm = document.createElement('span'); nm.className = 'nmz'; nm.textContent = r.name || '微信玩家';
      mid.appendChild(img); mid.appendChild(nm);
      var sc = document.createElement('span'); sc.className = 'scz'; sc.textContent = String(r.total);
      d.appendChild(rk); d.appendChild(mid); d.appendChild(sc);
      frag.appendChild(d);
    }
    listEl.innerHTML = '';
    if (!rows500.length) {
      var empty = document.createElement('div');
      empty.className = 'lbr';
      empty.style.gridTemplateColumns = '1fr';
      empty.style.textAlign = 'center';
      empty.style.color = '#9fb4d6';
      empty.textContent = '云端榜单暂不可用，请稍后重试';
      listEl.appendChild(empty);
    } else {
      listEl.appendChild(frag);
    }
    listEl.style.transition = 'none';
    listEl.style.transform = 'translate3d(0,0,0)';
    // [v26] 名单与底部文案都已定型 → 再量一次：此刻 #lbViewport 的真实高度才是终值，
    //   行高按它等分后一屏恰好整数行，首末行都不会被裁掉半行。
    var m2 = syncBoardMetrics();
    if (m2) m = m2;
    return {
      meIdx: meIdx, rowH: m.rowH, vpH: m.vpH, rowsVisible: m.rowsVisible, fs: m.fs,
      maxScroll: Math.max(0, rows500.length * m.rowH - m.vpH)
    };
  }

  // 提交两关总分 → 取前 500 名 → 建榜 + 名次（失败则只读展示，不影响结算）
  function loadSharedLeaderboard(total) {
    var rankEl = $('lbRank'), noteEl = $('lbNote');
    if (!rankEl) return;
    rankEl.textContent = '名次计算中…';
    rankEl.className = '';
    if (noteEl) noteEl.textContent = '数据实时更新';   // [v37] 去掉「与杭州现场共用榜单」内部信息，对外只留中性提示
    var sid = run.sessionId || '';
    function done(sub, tp) {
      var top = (tp && tp.top) || [];
      var me = (tp && tp.me) || null;
      var rows500 = normalizeTop(top);
      var meKey = me ? String(me.pkey || '') : '';
      // 名次以大屏上真正显示的这份榜为准：先按 pkey 找我那一行，其次按本局 sessionId，
      // 都找不到再看服务端 me.rank / 提交回包 rank（此时测试行已剔除，口径有偏移，仅作兜底）。
      var rank = null;
      for (var fi = 0; fi < rows500.length; fi++) {
        if (meKey && rows500[fi].pkey === meKey) { rank = rows500[fi].rank; break; }
        if (sid && rows500[fi].lastSessionId === sid) { rank = rows500[fi].rank; break; }
      }
      if (rank === null && me && me.rank >= 1 && me.rank <= 500) rank = me.rank;
      if (rank === null && sub && sub.rank >= 1 && sub.rank <= 500) rank = sub.rank;
      // [v61 用户 2026-12-01] 结算要说清「和过去的自己比」：
      //   破纪录 → 恭喜挑战自己成功 / 总分 X 分 / 你获得了第 N 名
      //   没破   → 恭喜过关但挑战自己最高分失败 / 本次总分 X 分 / 最高分 X 分 / 你依旧保持第 N 名
      //   名次作为最后一行并入本块（金色大字），此时隐藏原来的 #lbRank，避免重复。
      // [v62 用户 2026-12-01] 修 bug：云函数 leaderboard_top 的 me 只有 {rank,total,pkey,...}，
      //   **没有 best**；submit 回包的 best 又只是本次分。v61 误用 me.best → hasBest 恒 false
      //   → 整块挑战文案被隐藏，现场只剩「第 N 名」。
      //   正确取法：榜单按「每人最高分」聚合，提交后 me.total 就是含本次的历史最高分。
      //   优先级 prevBest（若云端将来提供）> best（但必须 ≠ 本次，才可能是真历史分）> me.total。
      var prevBest = null;
      if (me) {
        var candBest = [me.prevBest, me.best, me.total];
        for (var ci = 0; ci < candBest.length; ci++) {
          var cv = Number(candBest[ci]);
          if (isFinite(cv) && candBest[ci] !== null && candBest[ci] !== undefined && candBest[ci] !== '') {
            if (ci === 1 && cv === Number(total)) continue;   // submit.best 式的假历史分，跳过
            prevBest = Math.max(0, Math.round(cv));
            break;
          }
        }
      }
      var hasBest = prevBest !== null && prevBest > 0;
      var bestScore = hasBest ? prevBest : total;
      var challengeFailed = hasBest && prevBest > total;
      var chEl = $('lbChallenge');
      var inlineRank = false;
      if (chEl) {
        if (hasBest) {
          // [v65 用户 2026-12-01] 排版重做：数字单独放大（<b>），说明文字用绿色，标题用红色，全部居中。
          //   失败：红「恭喜过关」/ 绿小字「但挑战自己最高分失败」/ 黄大字「本次总分 N 分」/
          //        黄小字「最高分 N 分」/ 绿小字「你依旧保持」/ 黄超大「第 N 名」
          //   成功：红「恭喜挑战自己成功」/ 黄大字「总分 N 分」/ 绿小字「你获得了」/ 黄超大「第 N 名」
          var num = function (n) { return '<b>' + n + '</b>'; };
          var chHtml;
          if (challengeFailed) {
            chHtml = '<div class="head">恭喜过关</div>'
              + '<div class="sub">但挑战自己最高分失败</div>'
              + '<div class="score">本次总分 ' + num(total) + ' 分</div>'
              + '<div class="best">最高分 ' + num(bestScore) + ' 分</div>';
            if (rank) chHtml += '<div class="keep">你依旧保持</div><div class="rank">第 ' + rank + ' 名</div>';
          } else {
            chHtml = '<div class="head">恭喜挑战自己成功</div>'
              + '<div class="score">总分 ' + num(total) + ' 分</div>';
            if (rank) chHtml += '<div class="keep">你获得了</div><div class="rank">第 ' + rank + ' 名</div>';
          }
          if (rank) inlineRank = true;
          chEl.innerHTML = chHtml;
          chEl.hidden = false;
        } else { chEl.innerHTML = ''; chEl.hidden = true; }
      }
      // [v26] 先定名次文案再建榜：底部这段文字的最终高度会改变 #lbViewport 的高，
      //   顺序反过来的话量出来的行高偏大 → 一屏末尾露出半行被裁。
      rankEl.hidden = inlineRank;
      if (inlineRank) {
        rankEl.textContent = '';                 // [v61] 名次已在挑战结果块最后一行
      } else if (rank) {
        // [v44] 不带「云端总榜」/「/500」；无挑战数据时沿用旧文案
        rankEl.textContent = '第 ' + rank + ' 名';
      } else {
        rankEl.textContent = (sid ? '很抱歉　您暂时没上榜' : '扫码确认后计入榜单');
        rankEl.classList.add('miss');
      }
      var layout = renderBoard(rows500, rank, meKey, sid);
      resCtx.data = { layout: layout, rank: rank, rows: rows500.length };
      resCtx.ready = true;
      tryFly();
    }
    var submitChain = sid
      ? lbPost({ action: 'leaderboard_submit', sessionId: sid, total: total, source: 'kiosk_total' })
      : Promise.resolve(null);
    submitChain.then(function (sub) {
      return lbPost({ action: 'leaderboard_top', sessionId: sid, limit: 500 }).then(function (tp) {
        done(sub, tp || { ok: true, top: [], me: null });
      });
    }).catch(function () {
      done(null, { ok: true, top: [], me: null });
      if (noteEl) noteEl.textContent = '云端榜单暂时无法连接，稍后重试';
    });
  }

  // 数字从 0 滚到总分
  function startCountUp(total) {
    var el = $('grandTotal');
    if (!el) { resCtx.countDone = true; tryFly(); return; }
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var dur = 820;
    function step(now) {
      var p = Math.min(1, Math.max(0, (now - t0) / dur));
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(total * e));
      if (p < 1) requestAnimationFrame(step);
      else { el.textContent = String(total); resCtx.countDone = true; tryFly(); }
    }
    requestAnimationFrame(step);
  }

  function tryFly() {
    if (resCtx.shown || !resCtx.ready || !resCtx.countDone) return;
    // 已退出结算页（点了再玩一次/返回待机）→ 不要再放动画
    if (result && result.style.display === 'none') return;
    resCtx.shown = true;
    clearTimeout(resCtx.timer);
    flyToBoard(resCtx.total);
  }

  // 弹窗上的总分 → 飞进榜单本人那一行 → 榜淡入、名单滚到本人、本人行金色闪光
  function flyToBoard(total) {
    var modal = $('totalModal'), board = $('lbBoard'), btns = $('resultBtns'), fly = $('flyScore');
    var scoreEl = $('grandTotal');
    var fromCx = (window.innerWidth || 1920) / 2, fromCy = (window.innerHeight || 1080) / 2;
    if (scoreEl) { var fr = scoreEl.getBoundingClientRect(); fromCx = fr.left + fr.width / 2; fromCy = fr.top + fr.height / 2; }
    var vp = $('lbViewport');
    var vpR = vp ? vp.getBoundingClientRect() : { left: 0, top: 0, width: 600, height: 700 };
    var d = resCtx.data || {};
    var layout = d.layout || null;
    var scrollY = 0, landY = vpR.top + vpR.height * 0.5;
    if (layout && layout.meIdx >= 0) {
      scrollY = layout.meIdx * layout.rowH - vpR.height * 0.42;
      // 视口高 = 行数 × 行高（整行整数倍），把位移吸附到整行 → 首末行永远是完整的，不会半行被切
      scrollY = Math.round(scrollY / layout.rowH) * layout.rowH;
      scrollY = Math.max(0, Math.min(layout.maxScroll, scrollY));
      landY = vpR.top + (layout.meIdx * layout.rowH - scrollY) + layout.rowH / 2;
    }
    var landX = vpR.left + vpR.width * 0.86;

    // ① 榜淡入 + 名单滚到本人（弹窗还没退场，先在后面铺好）
    requestAnimationFrame(function () {
      if (board) board.classList.add('in');
      var listEl = $('lbList');
      if (listEl && scrollY > 0) {
        listEl.style.transition = 'transform 1.05s cubic-bezier(.22,.75,.25,1)';
        listEl.style.transform = 'translate3d(0,' + (-scrollY) + 'px,0)';
      }
    });
    // ② 弹窗退场（气泡已经从它的分数上起飞）
    setTimeout(function () { if (modal) modal.classList.add('out'); }, 130);

    var landedOnce = false;
    function land() {
      if (landedOnce) return;
      landedOnce = true;
      if (fly) { fly.classList.remove('on'); fly.style.transform = ''; }
      if (modal) { modal.classList.remove('on'); modal.classList.remove('out'); }
      if (btns) btns.classList.add('on');
      if (layout && layout.meIdx >= 0) {
        var listEl = $('lbList');
        var row = listEl && listEl.children[layout.meIdx];
        if (row) { row.classList.add('hit'); setTimeout(function () { row.classList.remove('hit'); }, 2000); }
      }
      // [v26 用户] 上榜庆祝：彩带持续飘落 + 胜利音效（上榜才鸣乐，未上榜只撒彩带）
      // [v42 用户] 庆祝改成三段式，彩带特效彻底收完才 armAutoBack → 回待机（不再「出分就待机」）
      startCelebration(!!d.rank);
    }

    // ③ 分数气泡飞入
    if (fly) {
      fly.textContent = String(total);
      fly.style.left = fromCx + 'px';
      fly.style.top = fromCy + 'px';
      fly.classList.add('on');
      var dx = landX - fromCx, dy = landY - fromCy;
      var anim = null;
      try {
        anim = fly.animate([
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + (dx * 0.55).toFixed(1) + 'px), calc(-50% + ' + (dy * 0.16).toFixed(1) + 'px)) scale(.9)', opacity: 1, offset: 0.5 },
          { transform: 'translate(calc(-50% + ' + dx.toFixed(1) + 'px), calc(-50% + ' + dy.toFixed(1) + 'px)) scale(.3)', opacity: 0.85 }
        ], { duration: 880, easing: 'cubic-bezier(.32,.02,.34,1)', fill: 'forwards' });
      } catch (eAn) {}
      if (anim && anim.finished && anim.finished.then) anim.finished.then(land).catch(land);
      else setTimeout(land, 900);
    } else {
      setTimeout(land, 900);
    }
  }


  function currentSide() { return swing.side || (swing.angle < 0 ? 'L' : 'R'); }

  // [v17 用户] 选定瞬间：阿蜥翻滚跳入关卡中央并淡出（1000ms），动画结束才切关卡。
  //   choosing 锁保证这 1 秒内再按空格/再点屏都不会重复触发；hero 缺失时直接切关不卡流程。
  var choosing = false;
  // [v19 2026-11-29] 九龙本轮是否已结算过（去重：jiulong 的 settleWin 可能重复调用，
  //   且 700ms 缓冲期内玩家再按空格会触发九龙自己 startGame 重开——那一下必须吞掉）。
  var l4Settled = false, l4SettleTimer = 0;
  function choose(side) {
    if (choosing) return;
    if (!pick || pick.style.display === 'none') return;
    if (run.active) return;                     // 已经在关卡里，别被残留的点击重进
    var key = sideKey(side);
    /* [v34 2026-11-30 用户] 「无法选择下一关卡 / 卡住」根因修复：
       v27 起已过关的卡灰掉不可选，但阿蜥仍照常左右摆；玩家照提示按空格时，
       若阿蜥恰好摆向那张灰卡，press → choose → flashLocked 直接吞键，连按几次都进不去，
       现场看起来就是「卡住 / 无法选下一关」。实测连按 2 次全部被吞（_diag_v34_three.js）。
       改法：只剩一张卡没过时，任何选卡入口（空格/点击/触摸）都自动改选那张，
       阿蜥照旧摇摆、灰卡照旧不可选，但玩家「按空格进另一关」的预期一定兑现。
       两关都未过 / 都已过时保持原逻辑（各选各的 / 只给反馈）。 */
    if (sessAny() && !sessAll() && sess.done[key]) {
      side = sess.done.pre ? 'R' : 'L';
      key = sideKey(side);
    }
    choosing = true;
    // [v53] 选卡瞬间：选择反馈音 + 阿蜥翻滚跳入关卡的 JUMP（翻滚动画约 1 秒）
    //   进入音效.mp3 按用户 2026-12-01 要求改在【选关页选中九龙右卡】这一刻播，
    //   不再等穿越影片结束真正进游戏才响。
    _pickSfxAt = Date.now();
    playD3Sfx('选择音效.mp3', 0.72);
    playD3Sfx('JUMP.mp3', 0.82);
    if (key === 'l4') playD3Sfx('进入音效.mp3', 0.78);
    // [v34] 选卡瞬间铺翻滚遮罩：盖住选关页/两卡视频，只留 heroLayer 上的阿蜥翻滚可见，
    //   彻底消除「进游戏前先闪 1 秒底层画面」。startLevel 铺正式 loading 时接管。
    var rc = $('rollCover'); if (rc) rc.classList.add('on');
    l4Settled = false;
    warpPendingStart = false;
    clearTimeout(l4SettleTimer); l4SettleTimer = 0;
    cancelPickIdle();                           // [v27] 玩家已经动手选另一边了，撤掉兜底倒计时
    // [v27] 一张卡 = 一关：本回合只跑所选的那一关
    run.order = [key];
    run.idx = 0;
    // 引用同一个 sess 对象：本关写入即累计，跨两次进出选关都不会丢分
    run.scores = sess.scores;
    run.cleared = sess.cleared;
    run.sessionId = D3_SID;   // [v5] 顶层扫码会话保留，结算入榜用
    run.active = true;
    swing.running = false;
    clearInterval(armL4SpaceStart._t);   // [v13] 新一局清掉上一局的焦点/arm 轮询
    stageLabelOff();                     // [v21] 清掉上一轮的关卡名轮询，等 startLevel 重设
    tellHost({ source: 'dian3-host', cmd: 'game-on', side: side });   // 父页可暂停待机视频/音乐
    try { pick.classList.add('leaving'); } catch (eLv) {}
    heroSync();                                                       // 以最新布局跑翻滚动画
    var go = function () { choosing = false; startLevel(); };
    var h = window.__d3Hero;
    if (h && h.enter) { try { h.enter(side, go); return; } catch (eEn) {} }
    go();
  }

  // ---------- [v13 2026-11-29] 九龙前置穿越动画（不可快进，店2.0 同款） ----------
  // 选右卡/轮到九龙时先全屏播 l4_transition.mp4（10.9s），播到片尾才把
  // 已后台预加载的九龙 iframe 切到台前。动画期间键盘/点击只吞不推进。
  var warp = $('warp'), warpVideo = $('warpVideo');
  var warpActive = false, warpDone = null;
  /* [v74 2026-12-03 现场 bug] 穿越影片 10.9s 期间的按键原来只「补开声音」就丢掉：
     顾客按了按钮以为在等开局，影片放完却停在九龙封面一动不动 → 现场就是「按按钮进不去」。
     现在记一笔，影片结束、封面就绪后自动替他按下这一下（影片仍然不可快进）。 */
  var warpPendingStart = false;
  function finishWarp() {
    if (!warpActive) return;
    warpActive = false;
    warpUnmuteArmed = false;
    disarmWarpKeyShield();          // [v35] 影片结束：撤键盘盾，此后空格才交给九龙首页
    clearTimeout(playWarp._t);
    clearTimeout(playWarp._rt);
    try { if (warpVideo) { warpVideo.pause(); warpVideo.currentTime = 0; } } catch (e) {}
    if (warp) warp.classList.remove('on');
    var cb = warpDone; warpDone = null;
    if (cb) cb();
    deliverWarpPendingStart();
  }
  // 影片期间被按过的那一下：等九龙封面真正切到台前再送 space（不可快进，但按键不丢）
  function deliverWarpPendingStart() {
    if (!warpPendingStart) return;
    warpPendingStart = false;
    var tries = 0;
    var t = setInterval(function () {
      if (!run.active || run.order[run.idx] !== 'l4') { clearInterval(t); return; }
      var w = null, shown = false;
      try { w = preloadFrame && preloadFrame.contentWindow; shown = !!(preloadFrame && preloadFrame.classList.contains('show')); } catch (e) {}
      var ph = '';
      try { ph = (w && w.JiulongGame && w.JiulongGame.getState) ? String(w.JiulongGame.getState().phase || '') : ''; } catch (e2) {}
      if (shown && ph === 'intro') {
        try { w.postMessage({ source: 'jiulong-host', command: 'space' }, '*'); } catch (e3) {}
        clearInterval(t); return;
      }
      if (++tries > 60) clearInterval(t);   // ≈15s 兜底
    }, 250);
  }
  // 放弃动画（返回选关/结算时用），不触发 enterL4
  function abortWarp() {
    warpActive = false;
    warpPendingStart = false;
    warpUnmuteArmed = false;
    disarmWarpKeyShield();          // [v35] 放弃动画也要撤盾
    warpDone = null;
    clearTimeout(playWarp._t);
    clearTimeout(playWarp._rt);
    if (warpVideo) { try { warpVideo.pause(); warpVideo.currentTime = 0; } catch (e) {} warpVideo.onended = null; warpVideo.onerror = null; }
    if (warp) warp.classList.remove('on');
  }
  // [v13 用户] 与店2.0 第4关一致：过场影片【不可快进】。
  //   ① 空格/触屏在影片期间只吞不推进；② 只有片尾自然结束 / 坏片(error) / 45s 兜底才进九龙。
  // [v25 2026-11-30 用户] 「右边关卡进入后没有播放穿越视频的声音」：
  //   影片 l4_transition.mp4 本身自带 AAC 音轨，之前被写死静音（<video muted> + 失败重试里直接
  //   muted=true）→ 现场完全无声。现在：
  //   ① 起播前显式 muted=false / volume=1，走【带声音】播放；
  //   ② 只有被浏览器自动播放策略拒绝（NotAllowedError）才降级静音起播，并挂一次性手势监听，
  //      玩家下一次按键/触屏立刻补开声音（九龙封面曲同款做法），不再永久静音；
  //   ③ 其它错误（decode/网络）走 retry，绝不因为一次失败就把 muted 钉死。
  //   注意：不要调 load()（本地静态服务不支持 Range 时会被判 err=4）。
  var warpUnmuteArmed = false;
  // [v25] 需要时立刻补开声音（影片仍在播才有意义）
  function warpUnmuteNow() {
    if (!warpActive || !warpVideo || !warpVideo.muted) return;
    try { warpVideo.muted = false; warpVideo.volume = 1; } catch (e) {}
    try {
      if (warpVideo.paused) {
        var p2 = warpVideo.play();
        if (p2 && p2.catch) p2.catch(function () {});
      }
    } catch (e2) {}
  }
  function armWarpUnmute() {
    if (warpUnmuteArmed) return;
    warpUnmuteArmed = true;
    var un = function () {
      warpUnmuteArmed = false;
      warpUnmuteNow();
    };
    ['keydown', 'pointerdown', 'touchstart'].forEach(function (t) {
      try { window.addEventListener(t, un, { once: true, passive: true }); } catch (e) {}
    });
  }
  /* [v35 2026-11-30 用户] 穿越影片【必须看完、期间空格无效】的焦点兜底。
     v25 只在外壳 press() 里吞键，但现场父页弹层路径下焦点可能滞留在九龙 iframe：
     实体空格直接被 iframe 内 window 的 keydown → handleSpace() → phase===intro startGame()，
     外壳根本收不到，于是影片一播完就已经是 cinema（诊断实测）。
     修复两处：
       ① 起播时把焦点从 iframe 拉回外壳并持续盯防（防止 iframe 借焦点偷吃按键）；
       ② 在九龙 iframe 的【捕获阶段】装一次性 keydown 盾，warpActive 期间一律 stopImmediatePropagation，
          即使焦点真落进 iframe 也到不了 handleSpace；影片结束/放弃时撤盾并把焦点交回游戏。
     盾只吞「开始类」按键，不碰 P/M 等无关键，播完立刻失效让玩家能正常在首页按空格开局。 */
  var warpShieldOn = false;
  function armWarpKeyShield() {
    disarmWarpKeyShield();
    warpShieldOn = true;
    // 焦点拉回外壳（连续几次，覆盖 iframe load/tellHost 后的焦点回抢）
    var refocus = function () {
      if (!warpActive) return;
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      try { if (!document.body.hasAttribute('tabindex')) document.body.setAttribute('tabindex', '-1'); document.body.focus({ preventScroll: true }); } catch (e2) {}
      try { window.focus(); } catch (e3) {}
    };
    refocus();
    clearInterval(armWarpKeyShield._t);
    armWarpKeyShield._t = setInterval(refocus, 150);
    // 给九龙 iframe 装捕获阶段盾（等 iframe 就绪后装；它此刻在后台已预加载）
    var tries = 0;
    clearInterval(armWarpKeyShield._s);
    armWarpKeyShield._s = setInterval(function () {
      var w = null;
      try { w = preloadFrame && preloadFrame.contentWindow; } catch (e) {}
      if (!w || !w.document) { if (++tries > 80) clearInterval(armWarpKeyShield._s); return; }
      clearInterval(armWarpKeyShield._s);
      try {
        var shield = function (e) {
          if (!warpShieldOn || !warpActive) return;
          if (e && (e.code === 'Space' || e.keyCode === 32 || e.code === 'Enter' || e.keyCode === 13)) {
            if (e.preventDefault) e.preventDefault();
            if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          }
        };
        w.__d3WarpShield = shield;
        w.addEventListener('keydown', shield, true);
        // 暂停九龙：即便有漏网的合成事件，handleSpace 首行 if(paused) 也只会解暂停不开局
        //   （dom-sleep 只是停绘制，不吞按键，必须走 pause 这一层）
        try { w.postMessage({ source: 'jiulong-host', command: 'pause' }, '*'); } catch (eP) {}
      } catch (eS) {}
    }, 100);
    // 给九龙发 dom-sleep：影片期它在后台无需绘制，省帧
    try { if (preloadFrame && preloadFrame.contentWindow) preloadFrame.contentWindow.postMessage({ source: 'jiulong-host', command: 'dom-sleep' }, '*'); } catch (eD) {}
  }
  function disarmWarpKeyShield() {
    clearInterval(armWarpKeyShield._t);
    clearInterval(armWarpKeyShield._s);
    if (!warpShieldOn) return;
    warpShieldOn = false;
    try {
      var w = preloadFrame && preloadFrame.contentWindow;
      if (w && w.__d3WarpShield) {
        w.removeEventListener('keydown', w.__d3WarpShield, true);
        try { delete w.__d3WarpShield; } catch (eD) {}
      }
      if (w) w.postMessage({ source: 'jiulong-host', command: 'resume' }, '*');  // 解暂停，回到首页可按键
      if (w) w.postMessage({ source: 'jiulong-host', command: 'dom-wake' }, '*');
    } catch (e) {}
  }
  function playWarp(done) {
    warpDone = done;
    if (!warp || !warpVideo || !warpVideo.canPlayType || !warpVideo.canPlayType('video/mp4')) {
      finishWarp(); return;   // 不支持 mp4：直接进游戏
    }
    warpActive = true;
    warpUnmuteArmed = false;
    armWarpKeyShield();             // [v35] 起播即钉焦点+装捕获盾，全程吞掉开始类按键
    warp.classList.add('on');
    try { warpVideo.currentTime = 0; } catch (e) {}
    // [v25] 先按「有声」起播；被自动播放策略拦下才临时静音（见下面的 catch 分支）
    try { warpVideo.muted = false; warpVideo.volume = 1; } catch (eM) {}
    var tries = 0;
    function startPlay() {
      var p = null;
      try { p = warpVideo.play(); } catch (e) {}
      if (!p || typeof p.catch !== 'function') return;
      p.catch(function (err) {
        if (!warpActive) return;
        var nm = (err && err.name) || '';
        // 只对「自动播放被拒」降级静音；其余错误重试，不能一失败就永久静音
        if (nm === 'NotAllowedError' && !warpVideo.muted) {
          try { warpVideo.muted = true; } catch (e1) {}
          armWarpUnmute();
          startPlay();
          return;
        }
        if (tries < 6) {
          tries++;
          clearTimeout(playWarp._rt);
          playWarp._rt = setTimeout(startPlay, 700);
          return;
        }
        finishWarp();   // 坏片兜底，防卡在黑屏
      });
    }
    warpVideo.onended = finishWarp;
    warpVideo.onerror = finishWarp;
    clearTimeout(playWarp._t);
    clearTimeout(playWarp._rt);
    playWarp._t = setTimeout(finishWarp, 45000);
    startPlay();
  }
  // 真正把九龙 iframe 切到台前（穿越动画结束后调用）
  function enterL4() {
    if (!run.active || run.order[run.idx] !== 'l4') return;
    if (preloadFrame) {
      layoutIframe(preloadFrame, 'l4');
      showIframe('l4');
      if (preState === 'idle') startPreload();
      sleepL4(false);           // [v18] 九龙上台前唤醒（睡醒后第一帧才重绘）
      startL4Watch();           // [v43] 盯 phase：万一 win/lose 消息丢了也能收尾（否则右卡不回灰）
      suppressPreGame(true);    // [v18] 前三关实例退到后台，停画省帧
      if (preState === 'ready') {
        wakeL4Music();
        setTimeout(function () {
          loading.classList.remove('on');
          focusGameFrame();
          armL4SpaceStart();   // [v13] 店2.0 同款：等 JiulongGame 就绪后钉焦点+自动点击，空格直接开局
          // [v19] 焦点兜底：前三关实例已被卸载，这里再把焦点明确拉回外壳自身，
          //   保证实体空格先落到 dian3（→ forwardKeyToGame → postMessage space），而不是被某个隐藏 iframe 吃掉。
          try { window.focus(); } catch (eF0) {}
          try { if (document.body) { if (!document.body.hasAttribute('tabindex')) document.body.setAttribute('tabindex', '-1'); document.body.focus({ preventScroll: true }); } } catch (eF1) {}
        }, 120);
      } else {
        // [v19] 尚未就绪：至少先把焦点从（已卸载的）前三关 iframe 拿回来
        try { window.focus(); } catch (eF2) {}
      }
      // 未 ready 时保持遮罩，等 preloadFrame 的 load 事件收起
    } else {
      // 老页面兜底（无预加载节点）
      layoutIframe(gameFrame, 'l4');
      showIframe('pre');
      gameFrame.src = PRE_URL + '&_t=' + Date.now();
    }
  }

  /* [v31] 加载遮罩的封面/文案：按所选关卡取现成素材，别让玩家对着黑屏等 */
  function setLoadingCard(key) {
    var shot = $('ldShot'), tx = $('ldText'), sub = $('ldSub');
    var map = {
      pre: { img: 'dian3_assets/left/logo.jpg', t: '正在进入 · 超级舌阿蜥 杭州限定版关卡', s: '阿蜥正在荡上树绳，请稍候' },
      l4: { img: 'dian3_assets/right/f01.png', t: '正在进入 · 九龙救白蛇', s: '正在准备穿越镜头' }
    };
    var m = map[key] || map.pre;
    if (shot) { shot.src = m.img; }
    if (tx) tx.textContent = m.t;
    if (sub) sub.textContent = m.s;
  }

  /* [v31 2026-11-30 用户] 「选完关卡还会切回待机画面再进去」的根因与修复：
     前三关 iframe 是完整的 index.html —— 它会先渲染自己的待机画面（待机视频/海报/卖点字），
     再等 skipgate 轮询把游戏开起来（实测选卡后 0.9~2.0s 才 active）。
     原来这里固定 500ms 就撤掉「关卡加载中」遮罩，遮罩一撤就露出了 iframe 里那张待机画面，
     现场看起来就是「先回待机、再进关卡」。现在遮罩一直盖到这一关真的开局：
       ① iframe 内 __kioskRunState().active === true（120ms 轮询）；或
       ② 它自己 postMessage {source:'dian3-game-ready'}（index.html 的 skipgate 分支会发）；
       ③ 最长 8s 兜底（引擎异常也不至于永远黑屏）。
     玩家选完卡只看到「封面 + 关卡名 + 进度条」，撤罩那一刻直接就是游戏第一帧。 */
  /* [v39 2026-11-30 用户] 「进左卡先闪 1 秒待机画面」的第二个真因（v31 只修了一半）：
     v31 把遮罩撤除条件改成「__kioskRunState().active 连续 2 拍」，但实测（_diag_v39_left.js）：
       t=1070ms  遮罩铺上 / #game 上台 / 前三关 iframe 开始加载
       t=1922ms  active 首次为真 → 遮罩在此时撤掉
       t=1922~3300ms  画布上还是前三关自己的「青蛙市集」启动插画（不是游戏画面）
       t≈3500ms 之后才是真正的第一关画面
     → active 只代表「逻辑上已开局」，引擎把启动插画换成游戏首帧还要约 1.2~1.5 秒。
     所以撤罩不能只等 active，要再给一段「稳定观察期」：active 连续 2 拍达成后，
     继续盖住 PRE_GAME_SETTLE_MS，期间 active 一旦掉线就重新计时。
     这样玩家从头到尾只看到「正在进入 · 关卡名 + 进度条」，撤罩那一刻就是游戏第一帧。 */
  var PRE_GAME_SETTLE_MS = 1500;
  var preReadyHook = null;
  function waitPreGameReady() {
    var t0 = Date.now(), done = false, iv = 0;
    function activeNow() {
      try {
        var w = gameFrame && gameFrame.contentWindow;
        var rs = (w && w.__kioskRunState) ? w.__kioskRunState() : null;
        return !!(rs && rs.active);
      } catch (e) { return false; }
    }
    function fin() {
      if (done) return;
      done = true; preReadyHook = null; clearInterval(iv);
      if (!run.active || run.order[run.idx] !== 'pre') return;
      loading.classList.remove('on');
      focusGameFrame();          // [v11] 焦点转给游戏，实体空格键直接落到游戏
    }
    // 只认「真的开局」：game-ready 消息比 __kioskRunState().active 早 0.2~0.6s
    //   （那段还是开局的过渡帧 / 待机层收起中），拿它直接撤罩照样会闪，所以它只用来催一次检查。
    //   v39 再叠加 PRE_GAME_SETTLE_MS：引擎把启动插画换成游戏首帧还需要 1.2~1.5s。
    var hits = 0, settleFrom = 0;
    preReadyHook = function () { if (activeNow()) hits = Math.max(hits, 1); };
    iv = setInterval(function () {
      if (done) { clearInterval(iv); return; }
      if (!run.active) { done = true; preReadyHook = null; clearInterval(iv); return; }
      if (activeNow()) {
        hits++;
        if (hits >= 2) {
          if (!settleFrom) settleFrom = Date.now();
          if (Date.now() - settleFrom >= PRE_GAME_SETTLE_MS) { fin(); return; }
        }
      } else { hits = 0; settleFrom = 0; }   // active 掉线 → 稳定期作废，重新计时
      if (Date.now() - t0 > 9000) fin();     // 兜底：引擎异常也别永远黑着（原 6000 → 9000）
    }, 100);
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (d && d.source === 'dian3-game-ready' && preReadyHook) {
      try { preReadyHook(); } catch (e) {}
    }
  });

  function startLevel() {
    if (run.idx >= run.order.length) { finishSide(); return; }
    var key = run.order[run.idx];
    setLoadingCard(key);          // [v31] 遮罩先铺上所选关卡的封面与关卡名
    loading.classList.add('on');
    var rc0 = $('rollCover'); if (rc0) rc0.classList.remove('on');  // [v34] 正式遮罩接管，翻滚遮罩退场
    pick.style.display = 'none';
    result.style.display = 'none';
    game.classList.add('on');
    stageLabelOn(key);

    if (key === 'pre') {
      // [v51] 进入前三关：选卡时已响过一次「选择音效」，若隔得太久（另一路返回再进）再补一次
      if (Date.now() - _pickSfxAt > 1400) playD3Sfx('选择音效.mp3', 0.72);
      layoutIframe(gameFrame, 'pre');
      showIframe('pre');
      sleepL4(true);            // [v18] 后台九龙休眠，别跟台前的前三关抢帧
      suppressPreGame(false);   // [v18] 台前实例必须恢复绘制（上一轮可能被九龙压过）
      // nosw=1：3.0 独立版跳过 SW 注册，避免旧导航缓存把 dian3.html 重写成 index.html
      // [v5] skipgate=1 + sid：顶层已扫码确认，前三关 iframe 不再出码、加载后自动开局
      var preUrl = withSid(PRE_PRE_URL + '&skipgate=1');
      if (gameFrame.dataset.url !== preUrl) {
        gameFrame.dataset.url = preUrl;
        gameFrame.src = preUrl + '&_t=' + Date.now();
      }
      // [v31] 不再固定 500ms 就撤遮罩：撤早了会露出前三关 iframe 自己的待机画面
      waitPreGameReady();
    } else {
      // [v13] 九龙：先播不可快进的穿越动画，片尾再把后台已加载的实例切到台前（不重设 src=保住已解析的 46MB）
      loading.classList.remove('on');   // 动画层自己盖住，先收掉「关卡加载中」
      showIframe(null);
      // [v19 2026-11-29 用户] 「从左卡过完前三关再进第四关，首页按空白键无效」的根因修复。
      //   前三关 iframe 里装的是完整 index.html，同样绑了 kiosk 的【捕获阶段】keydown
      //   （window + document 双绑，内部一律 e.preventDefault() 并标记 __kioskConsumed 吞掉）。
      //   焦点一旦滞留在那个 iframe 内，实体空格就被它吃掉：顶层 index.html 收不到 → 不会
      //   经 __d3Press 转发；dian3 也收不到 → 九龙永远等不到 space。
      //   右卡路径不经过前三关（gameFrame 一直是 about:blank），所以「从右边进一直能玩」——
      //   这就是左右不一致的真正原因。这里在起穿越动画前就把前三关实例卸掉，釜底抽薪：
      //   焦点自然回到 dian3/顶层，同时穿越那 10.9s 少一份内核开销。
      //   注意 dataset.url 必须一起清空，否则下一轮回到前三关时「URL 没变→跳过加载」会白屏。
      try {
        suppressPreGame(false);
        gameFrame.src = 'about:blank';
        gameFrame.dataset.url = '';
      } catch (eKill) {}
      playWarp(enterL4);
    }
  }

  function onLevelDone(key, score, cleared) {
    if (!run.active) return;
    stopL4Watch();                      // [v43] 已经有人上报了，看门狗收摊
    // [v27] 本关成绩写进会话进度（session 级，跨多次进出选关累计）
    sess.scores[key] = Math.max(0, Math.round(Number(score) || 0));
    sess.cleared[key] = !!cleared;
    sess.done[key] = true;              // 打完即记「已结束」，含三条命用完未通关（也灰掉，防现场反复刷同一关刷分）
    run.scores = sess.scores;
    run.cleared = sess.cleared;
    run.idx++;
    if (run.idx < run.order.length) { startLevel(); return; }
    finishSide();
  }

  /* [v27 用户] 本回合结束：
     还有另一关没打 → 回【选择画面】（刚过的那张卡变灰 + 绿勾「已过关」，只能选另一边）；
     两关都打完 → 弹「两关总分」→ 飞入 500 强榜（写榜一次）→ 15s 自动回待机。 */
  function finishSide() {
    if (sessAll()) { showResult(); return; }
    backToPick(true);
  }

  function showResult() {
    abortWarp();   // [v11] 若动画还在播，先收掉，避免回调进九龙
    stageLabelOff();                                  // [v21] 结算页不留关卡名轮询
    clearTimeout(l4SettleTimer); l4SettleTimer = 0;   // [v19] 收掉九龙结算的切关缓冲
    stopL4Watch();                                    // [v43] 进结算就不再看九龙
    cancelPickIdle();                                 // [v27] 兜底倒计时到点就不要再计时
    l4Settled = true;                                 // [v19] 结算页期间吞掉按键，别再喂给九龙
    run.active = false;
    game.classList.remove('on');
    showIframe(null);
    sleepL4(true);            // [v18] 结算页期间九龙后台休眠
    suppressPreGame(false);
    gameFrame.src = 'about:blank';
    gameFrame.dataset.url = '';
    loading.classList.remove('on');
    reclaimFocus();           // [v41] 九龙/前三关 iframe 的焦点收回，结算页按键才走得通
    var rcR = $('rollCover'); if (rcR) rcR.classList.remove('on');   // [v34] 保险：结算页撤翻滚遮罩
    // [v27] 现在结算也可能是「从选关页超时兜底」进来的：把选关页和摇摆的阿蜥一起收掉，
    //   否则阿蜥会一直压在结算榜上摆。正常从关卡进来时这两步是无害的幂等操作。
    pick.style.display = 'none';
    swing.running = false;
    if (window.__d3Hero && window.__d3Hero.reset) { try { window.__d3Hero.reset(); } catch (eH2) {} }
    result.style.display = 'flex';
    tellHost({ source: 'dian3-host', cmd: 'result' });
    // [v27] 分数从会话进度取（可能是打完两关，也可能只打完一关就超时结算）
    var pre = sess.scores.pre || 0, l4 = sess.scores.l4 || 0;
    var total = pre + l4;
    var rows = '';
    ['pre', 'l4'].forEach(function (key) {
      if (!sess.done[key]) return;
      rows += '<div class="row"><span>' + run.labels[key] + (sess.cleared[key] ? '' : '（未通关）') +
        '</span><b>' + (sess.scores[key] || 0) + ' 分</b></div>';
    });
    $('resultRows').innerHTML = rows;
    // [v22] ① 总分弹窗（数字滚动）② 分数飞入 500 强榜 ③ 榜淡入 + 滚到本人 + 高亮
    resetResultView();
    resCtx.total = total;
    startCountUp(total);
    try { loadSharedLeaderboard(total); } catch (eLb) {}
    // 兜底：榜单 4.6s 还没回来也要放行飞入，别把玩家卡在弹窗上
    clearTimeout(resCtx.timer);
    resCtx.timer = setTimeout(function () {
      if (!resCtx.ready) {
        resCtx.data = { layout: null, rank: null, rows: 0 };
        resCtx.ready = true;
        var h = $('tmHint'); if (h) h.textContent = '榜单暂时无法连接，稍后可重试';
      }
      tryFly();
    }, 4600);
  }

  /* [v27] 回选择画面。
     keepProgress = true：一关打完自动回选关（保留已过关记录，卡灰化 + 绿勾），
       或游戏内「返回选择」中途退出（同样不能把另一关的进度清掉）；
     keepProgress = false：结算页「再玩一次」→ 清空会话进度，两张卡都可重新选。 */
  function backToPick(keepProgress) {
    var keep = (keepProgress === true);   // click 事件也会传进 truthy 的 Event 对象，只认严格 true
    var l4Touched = run.order.indexOf('l4') >= 0 || !!sess.done.l4;   // 本局动过九龙实例 → 回选关要重载成干净首页
    /* [v55 2026-12-01 用户] 灰卡兜底：九龙通关后有一段约 11s 的 victory 演出（白青配音），
       notify('win') 要到 settleWin() 才发。玩家看到「救援成功」画面就按「返回选择」→
       backToPick 把 run.active 清掉，随后迟到的 win 消息被监听的 if(!run.active) 丢弃、
       看门狗又只认 won/lost 不认 victory → 右卡不变灰、还能重复选。
       这里在离开前补看一眼九龙 phase：只要处于终局(victory/won/lost)且本关还没记过分，
       就直接补写 sess.done/cleared，保证右卡照常变灰 + 绿勾「已过关」。中途退出(非终局)不记。 */
    if (keep && run.active && !sess.done.l4 && run.order[run.idx] === 'l4') {
      var ph55 = '';
      try {
        var w55 = preloadFrame && preloadFrame.contentWindow;
        ph55 = (w55 && w55.JiulongGame && w55.JiulongGame.getState) ? String(w55.JiulongGame.getState().phase || '') : '';
      } catch (e55) {}
      if (ph55 === 'victory' || ph55 === 'won' || ph55 === 'lost') {
        var win55 = (ph55 === 'victory' || ph55 === 'won');
        var sc55 = 0;
        try {
          var el55 = preloadFrame.contentWindow.document.getElementById('score-total');
          sc55 = Math.max(0, Math.round(Number(String((el55 && el55.textContent) || '').replace(/[^\d]/g, '')) || 0));
        } catch (e56) {}
        sess.scores.l4 = Math.max(sess.scores.l4 || 0, sc55);
        sess.cleared.l4 = win55;
        sess.done.l4 = true;
        run.scores = sess.scores;
        run.cleared = sess.cleared;
        l4Settled = true;   // 防止随后迟到的 notify 再记一次
      }
    }
    if (!keep) resetSess();
    abortWarp();   // [v11] 若动画还在播，先收掉
    cancelAutoBack();                                 // [v23] 手动再来一局 → 停掉自动回待机
    cancelCelebration();                              // [v42] 停掉彩带庆祝定时器（否则它会晚一步又起倒计时）
    stopL4Watch();                                    // [v43] 离开九龙就停掉收尾看门狗
    stopConfettiRain(); stopWinSfx();                 // [v26] 收掉彩带/音效，绝不溢出到选关页
    stageLabelOff();                                  // [v21] 回选关页清掉关卡名轮询
    clearTimeout(l4SettleTimer); l4SettleTimer = 0;   // [v19] 收掉九龙结算的切关缓冲
    l4Settled = false;
    run.active = false;
    choosing = false;                                  // [v17] 解锁选关
    try { pick.classList.remove('leaving'); } catch (eLv) {}
    if (window.__d3Hero && window.__d3Hero.reset) { try { window.__d3Hero.reset(); } catch (eH) {} }
    game.classList.remove('on');
    showIframe(null);
    loading.classList.remove('on');
    var rcB = $('rollCover'); if (rcB) rcB.classList.remove('on');   // [v34] 保险：回选关页撤翻滚遮罩
    sleepL4(true);            // [v18] 回选关页：九龙继续睡，等选中再唤醒
    suppressPreGame(false);
    gameFrame.src = 'about:blank';
    gameFrame.dataset.url = '';
    result.style.display = 'none';
    reclaimFocus();                   // [v41] 焦点从游戏 iframe 收回，否则结算页/选关页按键全收不到
    // [v22] 结算视图复位（停掉飞入定时器、藏起弹窗与榜、清掉气泡），下次结算从零开始
    clearTimeout(resCtx.timer);
    resCtx.shown = true;              // 锁住：残留的 tryFly 不再动
    (function () {
      var m = $('totalModal'), b = $('lbBoard'), f = $('flyScore'), bt = $('resultBtns');
      if (m) { m.classList.remove('on'); m.classList.remove('out'); }
      if (b) b.classList.remove('in');
      if (f) { f.classList.remove('on'); f.style.transform = ''; }
      if (bt) bt.classList.remove('on');
    })();
    pick.style.display = 'flex';
    syncCardDone();                                    // [v27] 灰卡 + 绿勾「已过关」+ 标题/提示换文案
    heroSync();                                        // [v17] 布局可能变了，重算绳长/摆幅
    swing.t0 = 0;                 // 重新起摆（正弦相位归零）
    swing.running = true;         // [v27] 阿蜥照样左右摇摆（灰卡只是不能再选）
    tellHost({ source: 'dian3-host', cmd: 'pick' });
    // [v27] 只打完一关：起 30 秒兜底倒计时（超时按已得分结算上榜，现场不会吊在选关页）
    if (keep && sessAny() && !sessAll()) armPickIdle(); else cancelPickIdle();
    // 下一轮预热：动过九龙就重载成干净首页（否则再选右卡会直接落进上次的对局）；
    //   没动过就只补一次预加载，别白扔已解析好的 46MB。
    if (preloadFrame) {
      if (l4Touched) {
        preState = 'loading';
        try { preloadFrame.src = PRE_URL; } catch (e) { preState = 'idle'; }
      } else if (preState === 'idle') {
        startPreload();
      }
    }
  }

  // 返回待机画面：overlay 模式交给父页关掉弹层；独立打开时跳回 index.html
  function backToIdle() {
    var rcI = $('rollCover'); if (rcI) rcI.classList.remove('on');   // [v34] 保险：回待机撤翻滚遮罩
    reclaimFocus();                                    // [v41] 回待机前把焦点还给本层/父页，别留在游戏 iframe
    cancelAutoBack();                                  // [v23] 幂等：自动倒计时与手动按钮都走这里
    cancelCelebration();                               // [v42] 彩带庆祝定时器也要收，别在待机页又撒一层
    stopL4Watch();                                     // [v43] 回待机停掉九龙收尾看门狗
    cancelPickIdle();                                  // [v27] 选关页的兜底倒计时一起收
    stopConfettiRain(); stopWinSfx();                  // [v26] 回待机前收掉彩带与音效
    if (OVERLAY) { tellHost({ source: 'dian3-host', cmd: 'close' }); return; }
    location.href = 'index.html';
  }

  // [v11 2026-11-29] 进游戏后按键转发给游戏 iframe —— 修复「选卡进了游戏画面但玩不了」。
  //   根因：选卡后焦点滞留 d3Frame（选关层），skipgate 虽已让游戏自动开局，
  //   但实体空格键事件只到 d3Frame，press() 见 pick 隐藏就 return，游戏永远收不到。
  //   这里在「非选关态」把按键合成后派发给当前关卡 iframe，并把焦点也转过去（双保险）。
  /* [v74 2026-12-03] 关卡还在加载时顾客按下的那一下不能丢 —— 记下来，引擎就绪后自动补放行。
     只认「引擎对象还没出现」的加载窗口，对局中按键照旧走原来的挂舌逻辑，不会误触发。 */
  var startQueueTimer = 0, l4QueueTimer = 0;
  function queueStartWhenReady(f) {
    clearInterval(startQueueTimer);
    var t0 = Date.now();
    startQueueTimer = setInterval(function () {
      if (!run.active) { clearInterval(startQueueTimer); startQueueTimer = 0; return; }
      if (Date.now() - t0 > 9000) { clearInterval(startQueueTimer); startQueueTimer = 0; return; }
      try {
        var w = f && f.contentWindow;
        if (w && w.__kioskStartGate && w.__kioskStartGate()) {
          if (w.__kioskStartGo) w.__kioskStartGo();
          clearInterval(startQueueTimer); startQueueTimer = 0;
        }
      } catch (e) {}
    }, 200);
  }
  function queueL4Space(w) {
    clearInterval(l4QueueTimer);
    var t0 = Date.now();
    l4QueueTimer = setInterval(function () {
      if (!run.active) { clearInterval(l4QueueTimer); l4QueueTimer = 0; return; }
      if (Date.now() - t0 > 12000) { clearInterval(l4QueueTimer); l4QueueTimer = 0; return; }
      try {
        var gw = (w && w.document) ? w : (preloadFrame && preloadFrame.contentWindow);
        if (!gw || !(gw.JiulongGame && gw.JiulongGame.getState)) return;
        var ph = String((gw.JiulongGame.getState() || {}).phase || '');
        if (ph === 'intro') {
          try { gw.postMessage({ source: 'jiulong-host', command: 'space' }, '*'); } catch (e2) {}
          clearInterval(l4QueueTimer); l4QueueTimer = 0;
        }
      } catch (e) {}
    }, 250);
  }
  function forwardKeyToGame() {
    if (!run.active) return false;
    var isL4 = run.order[run.idx] === 'l4';
    var f = isL4 ? preloadFrame : gameFrame;
    if (!f) return false;
    try {
      var w = f.contentWindow;
      if (!w || !w.document) return false;
      try { if (w.focus) w.focus(); } catch (eF) {}
      /* [v74 2026-12-03 现场 bug] 「按了按钮进不去」还有一条隐藏路径：
         开始门（waitStart）的放行原来只靠「合成 keydown 能被 iframe 内 index.html 的捕获监听收到」。
         只要那一拍 iframe 还没挂上监听器 / 焦点不在它身上，这一下就被吞掉，阿蜥永远悬在空中。
         这里直接读引擎状态：门还锁着就直接调 __kioskStartGo() 放行，不依赖事件路由。 */
      try {
        if (w.__kioskStartGate && w.__kioskStartGate()) {
          if (w.__kioskStartGo) w.__kioskStartGo();
          return true;
        }
      } catch (eGate0) {}
      // 关卡引擎还没就绪（正在加载 index.html / 46MB 九龙）→ 记一笔，就绪后自动补放行
      try {
        if (!isL4 && typeof w.__kioskStartGate !== 'function') { queueStartWhenReady(f); return true; }
        if (isL4 && !(w.JiulongGame && w.JiulongGame.getState)) { queueL4Space(w); return true; }
      } catch (eQ) {}
      var K = w.KeyboardEvent || window.KeyboardEvent;
      if (!K) return false;
      // [v13] 店2.0 l4-bridge 同款：启动类阶段(intro/cinema/won/lost)用宿主消息走 handleSpace，
      //   不依赖键盘焦点/合成事件 —— 这正是「右卡只出现第四关、按空格没反应」的根因修复。
      if (isL4) {
        var phase = '';
        try { phase = (w.JiulongGame && w.JiulongGame.getState && w.JiulongGame.getState().phase) || ''; } catch (eP) {}
        if (phase === 'intro' || phase === 'cinema' || phase === 'tutorial' || phase === 'won' || phase === 'lost') {   // [v75] tutorial=阿蜥示范动画，实体键走宿主消息才能跳过
          try { w.postMessage({ source: 'jiulong-host', command: 'space' }, '*'); } catch (eM) {}
          return true;
        }
      }
      var init = { key: ' ', code: 'Space', bubbles: true, cancelable: true };
      // 大屏实体键 = 一次「按住 260ms 再松开」，游戏 onKioskKeyDown/Up 依此判定长按挂舌
      w.dispatchEvent(new K('keydown', init));
      try { w.document.dispatchEvent(new K('keydown', init)); } catch (eD) {}
      setTimeout(function () {
        w.dispatchEvent(new K('keyup', init));
        try { w.document.dispatchEvent(new K('keyup', init)); } catch (eD2) {}
      }, 260);
      return true;
    } catch (e) { return false; }
  }
  // [v13] 店2.0 l4-bridge armSpaceStart：等 JiulongGame 就绪后把焦点钉在 iframe/canvas。
  // [v25 2026-11-30 用户] 「穿越播完应该停在第四关首页，按了按钮才正式进游戏」——
  //   旧版这里会往画布左上角合成一次 pointerdown/up/click（店2.0 用来激活 browsing context），
  //   而九龙 canvas 在 phase==='intro'（首页封面）时的 pointerdown 就是 startGame()：
  //   于是封面被这一下直接点掉，现场看到的就是「影片一结束就自动开局、首页一闪而过」。
  //   现在只钉焦点、绝不合成点击；开局一律由真实空格/按钮触发
  //   （dian3 keydown → press() → forwardKeyToGame → postMessage {command:'space'} → handleSpace）。
  function armL4SpaceStart() {
    clearInterval(armL4SpaceStart._t);
    var tries = 0;
    var timer = setInterval(function () {
      var w = null, d = null, ready = false;
      try { w = preloadFrame && preloadFrame.contentWindow; d = w && w.document; ready = !!(w && w.JiulongGame && w.JiulongGame.getState); } catch (e) {}
      if (!ready) { if (++tries > 80) clearInterval(timer); return; }
      clearInterval(timer);
      try {
        // 外壳自身的按钮/选关层不能留着焦点，否则实体空格会被它们截走
        var ae = document.activeElement;
        if (ae && ae.blur) ae.blur();
        var bs = document.querySelectorAll('button');
        for (var i = 0; i < bs.length; i++) { try { bs[i].blur(); } catch (e2) {} }
      } catch (e3) {}
      try { if (preloadFrame.focus) preloadFrame.focus({ preventScroll: true }); } catch (e4) {}
      try { if (w.focus) w.focus(); } catch (e5) {}
      var cv = d && d.getElementById('game-canvas');
      if (cv) { try { if (cv.tabIndex < 0) cv.tabIndex = 0; cv.focus({ preventScroll: true }); } catch (e6) {} }
      // 焦点可能在切台前/后被抢回，稍后再钉一次（仍然只 focus，不点）
      setTimeout(function () { try { w.focus(); if (cv) cv.focus({ preventScroll: true }); } catch (e8) {} }, 80);
    }, 300);
    armL4SpaceStart._t = timer;
  }
  /* [v41 2026-11-30 用户] 「过关后按按钮无法选择关卡 / 完全没反应」根因修复。
     现象：左卡过关回到「已过关·请选择另一关」后，按空格/实体按钮一点反应都没有，
       只能干等到 30 秒兜底倒计时自动结算回待机。
     根因：backToPick() 只把 gameFrame.src 设成 about:blank，焦点仍挂在那只 iframe 上。
       键盘事件按焦点路由进空白文档，而【跨文档不冒泡】—— 顶层 index.html 的 onKioskKeyDown
       和 dian3 自己在 d3Frame 上绑的 keydown 全都收不到，press() 根本没被调用。
       实测（真实浏览器按键，非合成事件）：焦点在 gameFrame 时连按 3 次 order 一动不动；
       gameFrame.blur() 后按一次立刻进九龙。
     为什么之前所有自检都是绿的：验收脚本用 dispatchEvent 合成事件或直调 __dian3Press()，
       绕过了真实焦点路由；真玩家玩一局必然点/按到游戏 iframe 上，焦点就留在里面。
     修法：凡是从「关卡/游戏 iframe」回外层（选关页 / 结算页 / 待机），先把焦点收回本文档。 */
  function reclaimFocus() {
    try { if (gameFrame && gameFrame.blur) gameFrame.blur(); } catch (e1) {}
    try { if (preloadFrame && preloadFrame.blur) preloadFrame.blur(); } catch (e2) {}
    try {
      var b = document.body;
      if (b) {
        if (!b.hasAttribute('tabindex')) { b.setAttribute('tabindex', '-1'); b.style.outline = 'none'; }
        b.focus({ preventScroll: true });
      }
    } catch (e3) {}
    try { window.focus(); } catch (e4) {}
  }
  // 切到台前后把焦点交给游戏 iframe（含 canvas），实体键直接落到游戏，不必再经转发
  function focusGameFrame() {
    try {
      var f = (run.active && run.order[run.idx] === 'l4') ? preloadFrame : gameFrame;
      if (f && f.contentWindow && f.contentWindow.focus) f.contentWindow.focus();
      var d = f && f.contentWindow && f.contentWindow.document;
      var cv = d && d.getElementById('game-canvas');
      if (cv) { try { if (cv.tabIndex < 0) cv.tabIndex = 0; cv.focus({ preventScroll: true }); } catch (e) {} }
    } catch (e) {}
  }

  // [v8] 父页（index.html）空格键转发进来 —— 弹层是在 iframe 里，父页收不到焦点时才靠这个
  function press() {
    // [v19] 九龙已结算、正在 700ms 缓冲切关：这一下必须吞掉，否则空格会喂给九龙
    //   的 handleSpace → phase==='won' 分支 startGame()，现场看到的就是「又重开一局」。
    if (l4Settled) return true;
    // [v19] 双通道去重：顶层 index.html 的转发与前三关 iframe 内部的键盘桥可能同帧到达
    var tPress = Date.now();
    if (tPress - (press._last || 0) < 150) return true;
    press._last = tPress;
    // [v13 用户] 穿越动画与店2.0 第4关一致：【不可快进】——按键只吞不推进，必须播到片尾
    // [v25] 顺带补开影片声音：若起播时被自动播放策略拦成静音，玩家这一下按键就恢复有声
    if (warpActive) { warpUnmuteNow(); warpPendingStart = true; return true; }
    if (!pick || pick.style.display === 'none') {
      // [v11] 游戏进行中：把按键送进游戏 iframe（原样 return false 会导致「玩不了」）
      return forwardKeyToGame();
    }
    /* [v36 2026-11-30 用户] 「过完前三关后按空格进不了九龙」的最后一道兜底：
       只剩一张卡没过时，空格/轻触完全不看阿蜥当前摆向，直接锁定那张卡。
       choose() 内 v34 已有同款改选，这里再挡一层，避免任何入口绕过。 */
    var side = currentSide();
    if (sessAny() && !sessAll()) side = sess.done.pre ? 'R' : 'L';
    choose(side);
    return true;
  }
  window.__dian3Press = press;
  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (d.source === 'd3-parent' && d.cmd === 'press') press();
  });

  // ---------- 事件 ----------
  syncCardDone();   // [v27] 初始化选关页外观（两卡都可选时的默认文案）
  cardL.addEventListener('click', function () { choose('L'); });
  cardR.addEventListener('click', function () { choose('R'); });
  // [v27] exitBtn = 游戏内「返回选择」：中途退出也要保住另一关的已过关进度，所以传 true
  var _ex = $('exitBtn'); if (_ex) _ex.addEventListener('click', function () { backToPick(true); });
  // [v39 2026-11-30 用户] 结算页「再玩一次 / 返回待机画面」两个按钮已删除，
  //   原来的 againBtn / backIdleBtn 绑定一并移除（榜单落地后 armAutoBack 3 秒自动回待机）。
  //   结算页右上角的 #backTop「✕ 返回待机」保留，供现场工作人员随时手动退出。
  var _bt = $('backTop'); if (_bt) _bt.addEventListener('click', backToIdle);

  window.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter' && e.keyCode !== 32 && e.keyCode !== 13) return;
    if (e.repeat) return;
    e.preventDefault();
    press();
  });

  // 触屏：点按卡已由 click 覆盖；空格等效——整屏轻触（非卡/非退出按钮）按当前高亮选择
  document.addEventListener('touchend', function (e) {
    // [v13 用户] 穿越动画期间：轻触也只吞不推进（不可快进）
    if (warpActive) {
      warpUnmuteNow();            // [v25] 同时补开影片声音
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (pick.style.display === 'none') return;
    if (e.target && e.target.closest && (e.target.closest('.card') || e.target.closest('#backTop'))) return;
    if (e.cancelable) e.preventDefault();
    // [v36] 同 press()：只剩一关时轻触也强制进那关，与阿蜥摆向无关
    var sideT = currentSide();
    if (sessAny() && !sessAll()) sideT = sess.done.pre ? 'R' : 'L';
    choose(sideT);
  }, { passive: false });

  // ---------- 接收游戏页分数上报 ----------
  // 前三关：{source:'dian3-game', game:'pre', score, cleared}
  // 九龙：  {source:'dian3-game', game:'l4', score, cleared}
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== 'dian3-game') return;
    loading.classList.remove('on');
    // 留存扫码确认会话（来自前三关 iframe），结算时用于提交共用云端榜
    if (d.sessionId && !run.sessionId) run.sessionId = String(d.sessionId);
    if (d.game === 'pre' || d.game === 'l4') {
      onLevelDone(d.game, d.score, d.cleared);
    }
  });

  /* ---------- [v19 2026-11-29] 九龙（第四关）结算上报：由外壳直接接收 ----------
     两个现场问题都出在这一段：
     ① 从右卡（九龙先）玩完一局，九龙自己又开一局，永远轮不到前三关；
     ② 总分进不了 500 强（只有 pre 的分）。
     根因：jiulong.html 的 notify() 用的是 window.parent.postMessage（第 1870 行），
     而 dian3-report.js 注入在九龙 iframe【内部】，它监听的是自己 window 的 message 事件
     —— iframe 永远收不到自己 post 给父窗口的消息，所以 report('l4') 从来没被调用过。
     前三关那半是好的（走 __kioskOnRunComplete 钩子，不依赖 message），所以只有九龙漏了。
     修法：外壳直接监听 iframe 发上来的 jiulong-baishe 消息（同源，ev.source 可校验），
     收到 win/lose 就当作本关结束推进下一关。700ms 缓冲让九龙的计分板先亮一下再切，
     同时这段时间的按键由 press() 里的 l4Settled 吞掉，避免触发九龙的「won 按空格重开」。 */
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== 'jiulong-baishe') return;
    // 只认后台预加载的那个九龙实例（前三关不会发这种消息，双保险）
    try { if (preloadFrame && ev.source && ev.source !== preloadFrame.contentWindow) return; } catch (eSrc) {}
    if (!run.active) return;
    if (run.order[run.idx] !== 'l4') return;      // 不在九龙这关就忽略（结算页残留消息）
    var t = String(d.type || '');
    if (t !== 'jiulong:win' && t !== 'jiulong:lose' && t !== 'jiulong:fail') return;
    if (l4Settled) return;
    l4Settled = true;
    loading.classList.remove('on');
    var win = (t === 'jiulong:win');
    // win 的 payload: {levelScore, score, pillarScore...}；lose 的 payload 不带分数（宿主记 0）
    var raw = d.levelScore != null ? d.levelScore : (d.score != null ? d.score : 0);
    var sc = Math.max(0, Math.round(Number(raw) || 0));
    clearTimeout(l4SettleTimer);
    l4SettleTimer = setTimeout(function () {
      l4SettleTimer = 0;
      if (!run.active || run.order[run.idx] !== 'l4') return;
      onLevelDone('l4', sc, win);
    }, 700);
  });

  /* ---------- [v43 2026-11-30 用户] 九龙收尾兜底：「打完九龙回来右卡没变灰」 ----------
     正常路径是九龙自己在 settleWin/finish 里 notify('win'|'lose') → 700ms 缓冲 → onLevelDone。
     万一这条消息丢了（iframe 重载/跨文档时序/被别的监听拦掉），玩家就会停在九龙结果页，
     或者回到选关页时右卡还是彩色不可点 —— 现场看到的就是「灰卡没生效」。
     这里直接盯九龙的 phase：连续 4 拍（≈2.4s）稳定在 won/lost 且本关还没有任何人上报过，
     就补一次 onLevelDone。正常有消息时 l4Settled 已被置 true，这里会立刻收摊，绝不双记。 */
  var l4WatchTimer = 0, l4EndHits = 0;
  function stopL4Watch() {
    if (l4WatchTimer) { clearInterval(l4WatchTimer); l4WatchTimer = 0; }
    l4EndHits = 0;
  }
  function startL4Watch() {
    stopL4Watch();
    l4WatchTimer = setInterval(function () {
      if (!run.active || run.order[run.idx] !== 'l4' || l4Settled) { stopL4Watch(); return; }
      var ph = '';
      try {
        var w = preloadFrame && preloadFrame.contentWindow;
        ph = (w && w.JiulongGame && w.JiulongGame.getState) ? String(w.JiulongGame.getState().phase || '') : '';
      } catch (ePh) { ph = ''; }
      if (ph !== 'won' && ph !== 'lost') { l4EndHits = 0; return; }
      if (++l4EndHits < 4) return;                 // victory → settleWin 之间还会变，等稳定
      stopL4Watch();
      var sc = 0;
      try {
        var el = preloadFrame.contentWindow.document.getElementById('score-total');
        sc = Math.max(0, Math.round(Number(String((el && el.textContent) || '').replace(/[^\d]/g, '')) || 0));
      } catch (eSc) {}
      l4Settled = true;                            // 与消息路径共用同一把锁
      clearTimeout(l4SettleTimer); l4SettleTimer = 0;
      onLevelDone('l4', sc, ph === 'won');
    }, 600);
  }


  /* ---------- [v19] 前三关 iframe 的键盘桥（兜底） ----------
     若某些内核在 iframe 卸载瞬间仍把键盘留给旧上下文，前三关实例会把空格转给外壳。
     只在「当前这关是九龙」时接受，避免玩前三关时长按挂舌被双触发（原生 + 合成）。 */
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== 'dian3-game-key') return;
    if (!run.active || !pick || pick.style.display !== 'none') return;
    if (run.order[run.idx] !== 'l4') return;
    press();
  });

  // iframe 就绪后收起 loading，并把焦点交给游戏（[v11] 防止实体键滞留选关层）
  // [v31 2026-11-30 用户] 这里原来是「iframe load 后 400ms 收遮罩」——iframe 的 load 只是 HTML 解析完，
  //   引擎还没开局（前三关实测 load 之后还要 0.4~1.2s 才 __kioskRunState().active），
  //   那时画面上正是 iframe 自己的待机画面 → 就是现场看到的「选完关卡先回待机、再进关卡」。
  //   现在撤罩统一由 startLevel 的 waitPreGameReady 负责（只认 active），这里退化成 7s 兜底。
  gameFrame.addEventListener('load', function () {
    setTimeout(function () {
      // [v19] 只有「当前这关确实是前三关」时才兜底：
      //   进九龙前我们会把前三关实例 src 置 about:blank，那一下也会触发 load。
      if (!run.active || run.order[run.idx] !== 'pre') return;
      if (loading.classList.contains('on')) { loading.classList.remove('on'); focusGameFrame(); }
    }, 7000);
  });

  // ---------- [MULTI-KIOSK 2026-11-28] 版本更新：只在空闲时重载，绝不打断对局 ----------
  //   多地同时开同一个网页：发新版时，正在闯关的那一处必须照常玩到底。
  //   忙（任一关进行中 / 结算页还停在屏上）→ 挂起，每 4s 复查；回到选关页空闲了才真正刷新。
  (function watchSwUpdate() {
    if (!('serviceWorker' in navigator)) return;
    function busy() {
      if (run.active) return true;                                  // 关卡进行中
      try {
        if (result && getComputedStyle(result).display !== 'none') return true;   // 结算页/500 强榜还在屏上
      } catch (e) {}
      return false;
    }
    function reloadNow(why) {
      var last = 0;
      try { last = Number(sessionStorage.getItem('__swReloadAt') || 0) || 0; } catch (e) {}
      if (last && Date.now() - last < 90000) return;                // 90s 冷却，双触发只刷一次
      try { sessionStorage.setItem('__swReloadAt', String(Date.now())); } catch (e) {}
      try { console.log('[dian3] 安全重载：' + why); } catch (e) {}
      location.reload();
    }
    var timer = 0;
    function maybeReload(why) {
      if (!busy()) { reloadNow(why); return; }
      if (timer) return;
      timer = setInterval(function () {
        if (busy()) return;                                          // 还在玩：继续等
        clearInterval(timer); timer = 0;
        reloadNow(why + '/idle');
      }, 4000);
    }
    if (navigator.serviceWorker.addEventListener) {
      navigator.serviceWorker.addEventListener('message', function (e) {
        var d = e.data || {};
        if (d.type === 'SW_UPDATED') maybeReload('SW_UPDATED');
      });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        maybeReload('controllerchange');
      });
    }
    window.__d3SwBusy = busy;
    window.__d3SwMaybeReload = maybeReload;
  })();

  // 调试钩子
  window.__dian3 = {
    choose: choose,
    // ---------- [v27] 选关进度（一关一回合）自检钩子 ----------
    progress: function () {
      function cardInfo(id) {
        var c = $(id); if (!c) return null;
        var home = c.querySelector('.frame img.home');
        var seqOn = c.querySelector('.frame img.seq.on');
        var mask = c.querySelector('.doneMask');
        var chk = c.querySelector('.doneMask .chk');
        var b = c.querySelector('.doneMask b');
        var cs = chk ? getComputedStyle(chk) : null;
        var hs = home ? getComputedStyle(home) : null;
        return {
          done: c.classList.contains('done'),
          fail: c.classList.contains('doneFail'),
          active: c.classList.contains('active'),
          playing: c.classList.contains('playing'),
          maskDisplay: mask ? getComputedStyle(mask).display : '',
          homeOpacity: hs ? hs.opacity : '',
          homeFilter: hs ? hs.filter : '',
          seqDisplay: seqOn ? getComputedStyle(seqOn).display : '',
          seqOpacity: seqOn ? getComputedStyle(seqOn).opacity : '',
          chkBg: cs ? cs.backgroundImage : '',
          chkColor: cs ? cs.color : '',
          chkSize: chk ? chk.getBoundingClientRect().width : 0,
          label: b ? b.textContent : ''
        };
      }
      return {
        sess: JSON.parse(JSON.stringify(sess)),
        total: sessTotal(), any: sessAny(), all: sessAll(),
        pickShown: !!(pick && pick.style.display !== 'none'),
        resultShown: !!(result && result.style.display !== 'none'),
        swingRunning: swing.running,
        swingAngle: +swing.angle.toFixed(2),
        cardL: cardInfo('cardL'), cardR: cardInfo('cardR'),
        title: (function () { var t = $('title'); return t ? t.textContent : ''; })(),
        hint: (function () { var h = $('hint'); return h ? h.textContent : ''; })(),
        hintLock: !!(function () { var h = $('hint'); return h && h.classList.contains('lock'); })(),
        pickCountText: (function () { var p = $('pickCount'); return p ? p.textContent : ''; })(),
        pickIdleLeft: pickIdleLeft
      };
    },
    markDone: function (key, score, cleared) {
      sess.scores[key] = Math.max(0, Math.round(Number(score) || 0));
      sess.cleared[key] = !!cleared;
      sess.done[key] = true;
      syncCardDone();
      return sessTotal();
    },
    resetProgress: function () { resetSess(); syncCardDone(); return 1; },
    finishNow: function () { finishSide(); return 1; },
    pickIdleFast: function (sec) { PICK_IDLE_SEC = Math.max(1, Number(sec) || 1); armPickIdle(); return pickIdleLeft; },
    syncCardDone: syncCardDone,
    state: function () { return JSON.parse(JSON.stringify(run)); },
    forceDone: function (g, s, c) { onLevelDone(g, s, c); },
    // [v22] 结算页自检：?resdemo=1 才挂（直接构造一局分数进结算，不用真打两关）
    resultDemo: function (pre, l4, sid) {
      // [v27] 结算自检走会话进度：两关都记为已完成
      resetSess();
      sess.scores = { pre: Math.max(0, Math.round(Number(pre) || 0)), l4: Math.max(0, Math.round(Number(l4) || 0)) };
      sess.cleared = { pre: true, l4: true };
      sess.done = { pre: true, l4: true };
      run.order = ['pre', 'l4'];
      run.idx = 2;
      run.scores = sess.scores;
      run.cleared = sess.cleared;
      run.sessionId = sid || run.sessionId || D3_SID;
      if (window.__d3Hero && window.__d3Hero.reset) { try { window.__d3Hero.reset(); } catch (eH) {} }
      pick.style.display = 'none';
      showResult();
      return sess.scores;
    },
    resultState: function () {
      var b = $('lbBoard'), m = $('totalModal'), f = $('flyScore'), bt = $('resultBtns');
      var listEl = $('lbList');
      return {
        shown: resCtx.shown, ready: resCtx.ready, countDone: resCtx.countDone,
        boardOn: !!(b && b.classList.contains('on')), boardIn: !!(b && b.classList.contains('in')),
        boardOpacity: b ? getComputedStyle(b).opacity : null,
        modalOn: !!(m && m.classList.contains('on')), modalOut: !!(m && m.classList.contains('out')),
        flyOn: !!(f && f.classList.contains('on')), btnsOn: !!(bt && bt.classList.contains('on')),
        rows: listEl ? listEl.children.length : 0,
        listTransform: listEl ? listEl.style.transform : '',
        meIdx: (resCtx.data && resCtx.data.layout) ? resCtx.data.layout.meIdx : -1,
        rowH: (resCtx.data && resCtx.data.layout) ? resCtx.data.layout.rowH : 0,
        total: resCtx.total,
        // [v23] 自动回待机倒计时状态
        autoBackOn: !!(function () { var a = $('autoBack'); return a && a.classList.contains('on'); })(),
        autoBackLeft: autoBackLeft, autoBackSec: AUTO_BACK_SEC,
        // [v42] 彩带庆祝阶段（含淡出段；true 期间绝不回待机）
        celebrating: celebrating,
        celebrateLeft: celebUntil > 0 ? Math.max(0, Math.ceil((celebUntil - Date.now()) / 1000)) : 0,
        celebrateMs: CELEBRATE_MS, confettiFadeMs: CONFETTI_FADE_MS,
        confettiFade: !!(function () { var c = $('lbConfetti'); return c && c.classList.contains('fade'); })(),
        // [v26] 榜单样式与庆祝：彩带粒子数 / 胜利音效是否在播 / 行字号与头像尺寸
        confetti: (function () { var c = $('lbConfetti'); return c ? c.childElementCount : -1; })(),
        confettiOn: !!(function () { var c = $('lbConfetti'); return c && c.classList.contains('on'); })(),
        winSfxPlaying: !!(winSfxEl && !winSfxEl.paused && !winSfxEl.ended),
        fs: (resCtx.data && resCtx.data.layout) ? resCtx.data.layout.fs : 0,
        rankText: (function () { var r = $('lbRank'); return r ? r.textContent : ''; })()
      };
    },
    preloadState: function () { return { state: preState, readyAt: preReadyAt, fail: preFail, src: preloadFrame ? preloadFrame.src : '' }; },
    // [v51] 选关/进关音效自检：日志 + 当前在播的元素（验收据此核对每一拍有没有响）
    sfxState: function () {
      return {
        log: _d3SfxLog.slice(),
        playing: Object.keys(_d3SfxEls).filter(function (f) { var a = _d3SfxEls[f]; return a && !a.paused && !a.ended; }),
        pendPeriod: swing.period, swingRunning: swing.running
      };
    },
    // [v25] 穿越影片自检：是否在播 / 是否静音 / 进度 / 音频解码字节（>0 说明声音真的在出声）
    warpState: function () {
      var v = warpVideo;
      if (!v) return { active: false, muted: true, t: 0, dur: 0, readyState: 0, err: 0, audioBytes: 0, ended: true };
      return {
        active: warpActive, muted: !!v.muted, volume: v.volume,
        t: +(v.currentTime || 0).toFixed(2), dur: +(v.duration || 0).toFixed(2),
        readyState: v.readyState, err: (v.error && v.error.code) || 0,
        paused: !!v.paused, ended: !!v.ended,
        audioBytes: v.webkitAudioDecodedByteCount || 0,
        unmuteArmed: warpUnmuteArmed
      };
    },
    // [v25] 九龙当前阶段（首页=intro），用来证明「影片播完停在首页、没有自动开局」
    l4Phase: function () {
      try {
        var w = preloadFrame && preloadFrame.contentWindow;
        if (!w || !w.JiulongGame || !w.JiulongGame.getState) return '';
        return w.JiulongGame.getState().phase || '';
      } catch (e) { return ''; }
    },
    // [v23] 自检用：可以改倒计时秒数再起一轮（正常流程由 land() 自动触发）
    autoBackArm: function (sec) {
      if (typeof sec === 'number' && sec > 0) AUTO_BACK_SEC = Math.max(1, Math.round(sec));
      armAutoBack();
      return AUTO_BACK_SEC;
    },
    // [v26] 自检用：单独触发庆祝（彩带 + 胜利音效），验证素材能播、粒子能撒
    celebrate: function () { startConfettiRain(); playWinSfx(); return { confetti: (function () { var c = $('lbConfetti'); return c ? c.childElementCount : -1; })(), winSfx: !!(winSfxEl && !winSfxEl.paused) }; },
    winSfxDemo: playWinSfx,
    stopCelebrate: function () { cancelCelebration(); stopConfettiRain(); stopWinSfx(); return 1; },
    // [v42] 自检用：缩短庆祝时长（正常 6000ms；测试跑 1500ms 走完整条「庆祝→淡出→倒计时→待机」链）
    setCelebrateMs: function (ms) { if (typeof ms === 'number' && ms > 0) CELEBRATE_MS = Math.max(1, Math.round(ms)); return CELEBRATE_MS; },
    celebrateStart: function (ranked) { startCelebration(ranked !== false); return { celebrating: celebrating, celebrateMs: CELEBRATE_MS, autoBackOn: !!(function () { var a = $('autoBack'); return a && a.classList.contains('on'); })() }; },
    startPreload: startPreload,
    // [v30] 右卡预览视频自检：看得见与否、当前在第几拍、是否在循环、卡面尺寸
    cardVideo: function () {
      var c = $('cardR'), r = c ? c.getBoundingClientRect() : null;
      return {
        exists: !!cardVid, running: cardVRunning,
        on: cardVid ? cardVid.classList.contains('on') : false,
        paused: cardVid ? cardVid.paused : null,
        t: cardVid ? +cardVid.currentTime.toFixed(2) : null,
        dur: (cardVid && isFinite(cardVid.duration)) ? +cardVid.duration.toFixed(2) : 0,
        muted: cardVid ? !!cardVid.muted : null,
        homeMs: CARD_HOME_MS,
        src: cardVid ? (cardVid.getAttribute('src') || '') : '',
        cardW: r ? Math.round(r.width) : 0, cardH: r ? Math.round(r.height) : 0,
        done: !!sess.done.l4
      };
    },
    // [v30] 自检用：手动重排一次循环（0=回首页并把 2s 计时重来）
    cardVideoRestart: function () { cardVidStop(); refreshCardVideo(); return 1; },
    // [v32] 左卡预览视频自检（白娘子片段），字段与右卡 cardVideo 完全对称
    cardVideoLeft: function () {
      var c = $('cardL'), r = c ? c.getBoundingClientRect() : null;
      return {
        exists: !!cardVidL, running: cardVLRunning,
        on: cardVidL ? cardVidL.classList.contains('on') : false,
        paused: cardVidL ? cardVidL.paused : null,
        t: cardVidL ? +cardVidL.currentTime.toFixed(2) : null,
        dur: (cardVidL && isFinite(cardVidL.duration)) ? +cardVidL.duration.toFixed(2) : 0,
        muted: cardVidL ? !!cardVidL.muted : null,
        homeMs: CARD_HOME_MS,
        src: cardVidL ? (cardVidL.getAttribute('src') || '') : '',
        cardW: r ? Math.round(r.width) : 0, cardH: r ? Math.round(r.height) : 0,
        done: !!sess.done.pre
      };
    },
    cardVideoLeftRestart: function () { cardVidLStop(); refreshLeftCardVideo(); return 1; },
    setAngle: function (a) {
      swing.running = false; swing.angle = a;
      if (window.__d3Hero) window.__d3Hero.setAngle(a);
      var side = a < 0 ? 'L' : 'R';
      swing.side = side;              // 调试钩子也要同步侧别，否则卡片连续帧不跟着切
      cardL.classList.toggle('active', side === 'L');
      cardR.classList.toggle('active', side === 'R');
      if (typeof syncPlayingCards === 'function') syncPlayingCards();
    },
    hero: function () { return window.__d3Hero ? window.__d3Hero.info() : null; },
    swingState: function () { return { angle: swing.angle, max: swing.max, period: swing.period, side: swing.side, running: swing.running }; }
  };
})();

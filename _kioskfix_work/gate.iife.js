var GameGlobal={};
var __hzKioskGate = (function () {
  'use strict';
  var ENV = 'cloud1-d6gu6meu3ce6fd439';
  var sid = '', state = 'off', message = '', requestInFlight = false, cover = null;
  var winW = 540, winH = 960;
  // 杭州限定版封面图（res_boot/hz_cover.jpg，主包资源，启动即可用）；加载失败回退到纯绘制封面
  var coverImg = null, coverImgState = '';
  function loadCoverImg() {
    if (coverImgState) return;
    coverImgState = 'loading';
    try {
      if (typeof wx === 'undefined' || !wx.createImage) { coverImgState = 'failed'; return; }
      var img = wx.createImage();
      img.onload = function () { coverImg = img; coverImgState = 'ready'; };
      img.onerror = function () { coverImgState = 'failed'; };
      img.src = 'res_boot/hz_cover.jpg';
    } catch (e) { coverImgState = 'failed'; }
  }
  // 只匹配我们自己签发的现场二维码标记 hz1_<12-24位>；普通 query/scene 一律不算现场入口。
  function extract(options) {
    var q = options && options.query;
    if (!q || !q.scene) return '';
    var scene = '';
    try { scene = decodeURIComponent(String(q.scene)); } catch (e) { scene = String(q.scene); }
    var m = /^hz1_([A-Za-z0-9_-]{12,24})$/.exec(scene);
    return m ? m[1] : '';
  }
  // [v26] 固定备用码：scene = kzf_<kiosk>（池空降级用，一张码长期复用）；返回门店号
  function extractFixed(options) {
    var q = options && options.query;
    if (!q || !q.scene) return '';
    var scene = '';
    try { scene = decodeURIComponent(String(q.scene)); } catch (e) { scene = String(q.scene); }
    var m = /^kzf_([A-Za-z0-9_-]{1,20})$/.exec(scene);
    return m ? m[1] : '';
  }
  function cloudReady() {
    if (typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) return false;
    try { if (wx.cloud.init) wx.cloud.init({ env: ENV, traceUser: true }); } catch (e) {}
    return true;
  }
  // 静默补充大屏专属码池（云函数侧低于目标数量才真正生成；与旧版 offlineVerifyBootstrap 行为一致）
  function topupPool() {
    try {
      if (!cloudReady()) return;
      wx.cloud.callFunction({ name: 'offline_session', data: { action: 'topup_qr' }, success: function () {}, fail: function () {} });
    } catch (e) {}
  }
  // [v26] 静默生成/刷新固定备用码（幂等：云端已存在则不重复生成）
  function topupFixed(kiosk) {
    try {
      if (!cloudReady()) return;
      wx.cloud.callFunction({ name: 'offline_session', data: { action: 'topup_fixed', kiosk: kiosk || 'hz01' }, success: function () {}, fail: function () {} });
    } catch (e) {}
  }
  // 用真实会话号做一次云端校验（普通专属码与固定码解析后共用同一段逻辑）
  function validateSid(s) {
    if (!cloudReady()) { state = 'error'; message = '网络连接失败，请重新扫码'; return; }
    topupPool();
    // [v97 看门狗] 云调用若长时间无回调（客户端网络挂起 / 云函数冷启动卡死），旧版 state
    // 永远停在 checking，重新扫同一码又被 begin() 重入锁吞掉 → 只能退出微信重进才恢复。
    // 超时后落 error 态并解锁，顾客重扫一次即可重来，不必杀微信进程。
    var wd = setTimeout(function () {
      if (s !== sid || state !== 'checking') return;
      state = 'error'; message = '验证超时，请重新扫码（无需退出微信）';
    }, 12000);
    wx.cloud.callFunction({
      name: 'offline_session',
      data: { action: 'validate_kiosk', sessionId: s },
      success: function (r) {
        clearTimeout(wd);
        var d = r && r.result;
        if (d && d.sessionId && d.sessionId !== s) return;   // 串码防护：回包会话不一致直接丢弃
        if (s !== sid) return; // Discard late validation for a previous QR session.
        if (d && d.ok === true && d.valid === true && (d.status === 'pending' || d.status === 'confirmed')) {
          state = 'ready';
          kioskCanvasBtnMode = '';
          kioskUserInfoErrMsg = '';
          if (isRealProfile(readStoredProfileLocal())) {
            message = d.status === 'confirmed' ? '本码已确认过，点击 PLAY 即可进入' : '点击 PLAY 确认启动';
          } else {
            message = AUTH_HINT;
            kioskCanvasBtnMode = 'guest';
          }
        } else { state = 'error'; message = '现场二维码已失效，请重新扫码' + (d && d.error ? '（' + d.error + '）' : ''); }
      },
      fail: function () { clearTimeout(wd); if (s !== sid) return; state = 'error'; message = '现场连接失败，请重新扫码'; }
    });
  }
  function begin(options) {
    var incoming = extract(options);
    var fixedKiosk = extractFixed(options);
    if (!incoming && !fixedKiosk) { topupPool(); topupFixed(); return; }
    loadCoverImg();   // 现场入口才加载封面图，普通玩家零开销
    // [v26] 固定备用码：scene=kzf_<kiosk>，先向云端解析出「网页刚建的最新待确认会话」，再走正常校验
    if (fixedKiosk && !incoming) {
      if (sid === '__kzf__' + fixedKiosk && (state === 'checking' || state === 'ready' || state === 'sending' || state === 'done')) return;
      resetKioskAuthorization();
      sid = '__kzf__' + fixedKiosk;
      state = 'checking'; message = '正在验证现场二维码…'; requestInFlight = false;
      if (!cloudReady()) { state = 'error'; message = '网络连接失败，请重新扫码'; return; }
      topupPool(); topupFixed(fixedKiosk);
      var resolvingFixed = sid;
      // [v97 看门狗] 固定码解析同样是云调用；卡住时旧版停在 checking、重扫被重入锁吞掉。
      var wdFixed = setTimeout(function () {
        if (sid !== resolvingFixed || state !== 'checking') return;
        state = 'error'; message = '验证超时，请重新扫码（无需退出微信）';
      }, 12000);
      wx.cloud.callFunction({
        name: 'offline_session',
        data: { action: 'kiosk_resolve', kiosk: fixedKiosk },
        success: function (r) {
          clearTimeout(wdFixed);
          if (sid !== resolvingFixed) return;
          var d = r && r.result;
          if (d && d.ok === true && d.resolved === true && d.sessionId) {
            sid = d.sessionId;                       // 解析到真实会话号，后续确认照旧
            validateSid(sid);
          } else {
            state = 'error';
            message = '现场二维码暂不可用，请在大屏重新生成' + (d && d.error ? '（' + d.error + '）' : '');
          }
        },
        fail: function () { clearTimeout(wdFixed); if (sid !== resolvingFixed) return; state = 'error'; message = '现场连接失败，请重新扫码'; }
      });
      return;
    }
    // 正常现场专属码（hz1_<sid>）
    if (sid === incoming && (state === 'checking' || state === 'ready' || state === 'sending' || state === 'done')) return;
    resetKioskAuthorization();
    sid = incoming;
    state = 'checking'; message = '正在验证现场二维码…'; requestInFlight = false;
    validateSid(incoming);
  }
  // v89: no privacy preflight. The native UserInfoButton directly owns the gesture
  // and any platform-provided privacy/identity dialog. Never auto-enter as a guest
  // when an API is absent or fails.
  function confirm() {
    if (state !== 'ready' || requestInFlight) return;
    if (hasSubmissionProfile()) {
      doConfirmWithProfile(submissionProfile);
      return;
    }
    var stored = readStoredProfileLocal();
    if (isRealProfile(stored)) {
      doConfirmWithProfile({ nick: stored.nick, avatarUrl: stored.avatarUrl, source: 'wechat' });
      return;
    }
    kioskCanvasBtnMode = 'guest';
    if (typeof wx === 'undefined' || typeof wx.createUserInfoButton !== 'function') {
      setUserInfoError('A01', 'no_api', '当前微信环境不支持资料授权，点灰色按钮可使用随机昵称');
      return;
    }
    if (!ensureAuthBtn()) {
      setUserInfoError('A01', authBtnError || 'create_null', '授权按钮创建失败，请重试或主动选择随机昵称');
      return;
    }
    message = AUTH_HINT; // The native overlay, not canvas, must receive the next tap.
  }
  function doConfirmWithProfile(profile) {
    if (state !== 'ready' || requestInFlight) return;
    var source = profile && profile.source;
    var nick = String((profile && profile.nick) || '').trim().slice(0, 20);
    var avatarUrl = String((profile && profile.avatarUrl) || '').trim().slice(0, 1024);
    if (source !== 'guest' && source !== 'wechat') {
      authCode('A10', '非法资料来源，拒绝提交'); return;
    }
    if (source === 'wechat' && !isUsableWechatUserInfo({ nickName: nick, avatarUrl: avatarUrl })) {
      authCode('A02b', '资料不完整，不能标记为微信身份'); return;
    }
    if (source === 'guest') avatarUrl = '';
    // A failed network request must retry *the same identity*, never generate a new
    // guest name or silently change profileSource. Server confirm_start is idempotent.
    if (!submissionProfile || submissionSid !== sid) {
      submissionSid = sid;
      submissionProfile = { nick: nick, avatarUrl: avatarUrl, source: source };
    } else {
      nick = submissionProfile.nick;
      avatarUrl = submissionProfile.avatarUrl;
      source = submissionProfile.source;
    }
    if (!cloudReady()) { message = '网络连接失败，点击 PLAY 重试'; return; }
    requestInFlight = true; state = 'sending'; message = '正在授权现场大屏…';
    var submittingSid = sid;
    // [v97 看门狗] confirm_start 若永不回调，旧版 requestInFlight 永久 true、state 停在 sending，
    // 之后点 PLAY 全被 `if (requestInFlight) return` 吞掉 → 只能退出微信重进。
    // 超时强制解锁回 ready 态，玩家点一次 PLAY 即可重试（云端 confirm_start 幂等）。
    var wdSend = setTimeout(function () {
      if (submittingSid !== sid || state !== 'sending') return;
      requestInFlight = false; state = 'ready'; message = '启动超时，请点击 PLAY 重试';
    }, 12000);
    try { wx.cloud.callFunction({
      name: 'offline_session',
      data: { action: 'confirm_start', sessionId: submittingSid, nick: nick, avatarUrl: avatarUrl, profileSource: source },
      success: function (r) {
        clearTimeout(wdSend);
        if (submittingSid !== sid) return;
        requestInFlight = false;
        var d = r && r.result;
        if (d && d.ok === true && d.verified === true && d.status === 'confirmed' && d.sessionId === sid) {
          state = 'done';
          destroyAuthBtn();
          // [2026-11-16] 现场扫码成功 → 落「曾扫码」标记 + 待弹奖励，交给进游戏后的 core 展示带立绘卡片。
          //   ★ 只按云端真实发放结果弹窗：
          //     · d.venueGrant 为 null（非杭州站点，如上海 sh01）→ 不弹、也不记「曾扫码」，避免谎称已获得；
          //     · granted=false（本来就拥有白娘子）→ 不弹白娘子，否则老玩家每次扫码开局都被「你已获得」骚扰；
          //     · 小青仅当本地已有蛛侠+蝠侠、且尚未拥有小青时计入（本次扫码会真正解锁它）。
          //   key 与 runtime/core_runtime.js 约定一致；只写本地 storage，不写云端、不碰网页版。
          try {
            var _vg = d.venueGrant;
            if (_vg && typeof _vg === 'object') {
              wx.setStorageSync('super_tongue_axi_venue_scan_done', { at: Date.now(), sid: sid });
              var _rewardSkins = [];
              if (_vg.granted === true) _rewardSkins.push('bainiangzi');
              try {
                var _sk = wx.getStorageSync('super_tongue_axi_v5860_skins');
                var _own = (_sk && _sk.owned) || {};
                if (_own.spider && _own.bat && !_own.xiaoqing) _rewardSkins.push('xiaoqing');
              } catch (eRewardSkin) {}
              if (_rewardSkins.length) {
                wx.setStorageSync('super_tongue_axi_venue_reward', { at: Date.now(), skins: _rewardSkins });
              }
            }
          } catch (eVenueMark) {}
        } else { state = 'ready'; message = '启动失败，点击 PLAY 重试'; }
      },
      fail: function () {
        clearTimeout(wdSend);
        if (submittingSid !== sid) return;
        requestInFlight = false; state = 'ready'; message = '网络异常，点击 PLAY 重试';
      }
    }); } catch (eSend) {
      clearTimeout(wdSend);
      if (submittingSid === sid) {
        requestInFlight = false; state = 'ready';
        message = '提交异常，点击 PLAY 重试';
      }
    }
  }
  function active() { return state !== 'off' && state !== 'done'; }
  function refreshWin() {
    try {
      var info = wx.getSystemInfoSync();
      if (info && info.windowWidth) { winW = Number(info.windowWidth) || winW; winH = Number(info.windowHeight) || winH; }
    } catch (e) {}
  }
  // 全部按【逻辑屏幕坐标】绘制/判定（调用点负责把 ctx 变换摆到逻辑坐标）。
  // 封面：杭州限定版 COVER 图铺满（图 940×1672 ≈ 屏 540×960 比例一致，直接拉伸）；
  // PLAY 按钮热区按图中 PLAY 位置换算（约 x 26%-74% / y 73.5%-82.5%，热区略放大便于点按）。
  // ————— v90：封面(hz_cover.jpg, 760×1352)内 PLAY 按钮位置 —————
  //   实测：含像素白框整体 x 184..575 / y 986..1109 → 归一化 cx/cy/w/h 如下。
  //   render() 用 contain 铺封面，这里用同一套换算，热区随屏幕尺寸自动对齐封面 PLAY。
  var COVER_PLAY = { cx: 0.4993, cy: 0.7748, w: 0.5158, h: 0.0930 };
  function coverLayout(w, h) {
    var iw = Number((coverImg && coverImg.width)) || 760;
    var ih = Number((coverImg && coverImg.height)) || 1352;
    var k = Math.min(w / iw, h / ih);
    var dw = iw * k, dh = ih * k;
    return { k: k, dw: dw, dh: dh, ox: (w - dw) / 2, oy: (h - dh) / 2 };
  }
  // [v90] PLAY 热区 = 封面自带的 PLAY 美术按钮（原生授权按钮直接叠在它上面，不再自绘大按钮）。
  function playZone(w, h) {
    var L = coverLayout(w, h);
    var bw = COVER_PLAY.w * L.dw, bh = COVER_PLAY.h * L.dh;
    return {
      x: Math.round(L.ox + COVER_PLAY.cx * L.dw - bw / 2),
      y: Math.round(L.oy + COVER_PLAY.cy * L.dh - bh / 2),
      w: Math.round(bw), h: Math.round(bh)
    };
  }

  // ————— v89: WeChat native UserInfoButton; platform default privacy dialog —————
  // Do NOT register wx.onNeedPrivacyAuthorization or call requirePrivacyAuthorize,
  // wx.getSetting(scope.userInfo), wx.getUserInfo or wx.openSetting in this path.
  // Registering onNeed changes the platform to custom-dialog mode and obliges
  // a resolve for EVERY pending request; v88 repeatedly hit errno=104.
  var PROFILE_KEY_LOCAL = 'super_tongue_axi_v58_player_profile';
  var AUTH_HINT = '点击金色「微信授权」按钮获取头像昵称，或选「随机昵称」开始';
  var AUTH_BTN_TEXT = '微信授权 · 开始游戏';
  // [v89-btn] canvas 绘制用的主/副标题；原生按钮改为透明热区，仅承载点击
  var AUTH_BTN_TITLE = '微信授权';
  var AUTH_BTN_SUB = '授权后大屏仅展示您的头像与昵称';
  // 原生 UserInfoButton 兜底开关：个别微信客户端对纯透明按钮点击不稳，
  // 设 true 则原生用实色金底可见（视觉由原生+canvas 共用，降级但稳）。默认透明好看。
  var AUTH_BTN_NATIVE_OPAQUE = false;
  var authBtn = null, authGeomKey = '', authBtnError = '', authBtnTries = 0, authDiag = '';
  var authBtnEpoch = 0;
  var kioskCanvasBtnMode = '';  // '' | 'guest': guest is always an explicit canvas action
  var kioskUserInfoErrMsg = ''; // full errno + errMsg for onsite screenshot
  var kioskSettingBtnZone = null;
  var submissionProfile = null, submissionSid = '';

  // A0x codes retained: A01 create/no API; A02 missing; A02b anonymous/incomplete;
  // A03u privacy failure from native button; A08 explicit guest choice/denial;
  // A10 unexpected; A13 unresolved old privacy request (errno=104).
  function authCode(code, text) {
    authDiag = code + ':' + text;
    message = '授权未完成(' + code + ') ' + text;
  }
  function normalizeAuthDiag(res) {
    var raw = '';
    try {
      if (res && res.errno != null) raw += 'errno=' + res.errno + ' ';
      if (res && res.errMsg) raw += String(res.errMsg);
      if (!raw && res && res.userInfo) raw = 'userinfo_incomplete';
    } catch (e) {}
    return raw || 'empty_res';
  }
  function rawErrorText(res) {
    var errno = res && res.errno != null ? String(res.errno) : 'unknown';
    var errMsg = res && (res.errMsg || res.message) ? String(res.errMsg || res.message) : 'empty_result';
    return 'errno=' + errno + '\nerrMsg=' + errMsg;
  }
  function setUserInfoError(code, error, hint) {
    kioskUserInfoErrMsg = rawErrorText(error && typeof error === 'object' ? error : { errMsg: String(error || 'unknown') });
    kioskCanvasBtnMode = 'guest';
    authCode(code, hint);
    try { console.warn('[KIOSK_AUTH_V89_' + code + '] ' + kioskUserInfoErrMsg); } catch (eLog) {}
  }
  // [v92] 顶栏头像/昵称：把授权到的小游戏玩家资料写到全局键，供
  //   render_runtime.drawCharacterBadge 读取。网页版读 window.__kioskPlayerProfile，
  //   小游戏端全局是 GameGlobal —— 两种运行时都要能读到。
  function kioskGlobal() {
    try {
      if (typeof GameGlobal !== 'undefined') return GameGlobal;
      if (typeof window !== 'undefined') return window;
      if (typeof globalThis !== 'undefined') return globalThis;
    } catch (eG) {}
    return null;
  }
  function setGlobalPlayerProfile(nick, avatarUrl) {
    var g = kioskGlobal();
    if (!g) return;
    if (nick || avatarUrl) g.__kioskPlayerProfile = { nickname: String(nick || ''), avatarUrl: String(avatarUrl || '') };
    else g.__kioskPlayerProfile = null;
  }
  function resetKioskAuthorization() {
    destroyAuthBtn();
    kioskCanvasBtnMode = '';
    kioskUserInfoErrMsg = '';
    kioskSettingBtnZone = null;
    authDiag = ''; authBtnError = ''; authBtnTries = 0;
    submissionProfile = null; submissionSid = '';
    requestInFlight = false;
    // [v92] 现场每次新扫码都清掉「上一位玩家」缓存的微信资料。否则第 2 位顾客扫码时
    //   needAuth() 会因本地残留的真实 profile 判定「已授权」→ 跳过隐私弹窗，
    //   直接沿用上一个人的头像昵称（现场张冠李戴）。这里强制每个新会话重新授权。
    try { if (wx.removeStorageSync) wx.removeStorageSync(PROFILE_KEY_LOCAL); } catch (eV92) {}
    setGlobalPlayerProfile('', '');   // [v92] 顶栏也清掉上一位玩家的头像昵称
  }
  function hasSubmissionProfile() {
    return !!(submissionProfile && submissionSid === sid);
  }
  // Do not silently upgrade v88's __auth flag: it was writable by several paths.
  // Only a valid v89 native onTap can seed a trusted local WeChat profile.
  function readStoredProfileLocal() {
    try {
      var pf = wx.getStorageSync ? wx.getStorageSync(PROFILE_KEY_LOCAL) : null;
      pf = pf && typeof pf === 'object' ? pf : {};
      return { nick: String(pf.nickName || '').trim().slice(0, 20),
        avatarUrl: String(pf.avatarUrl || '').trim().slice(0, 1024),
        auth: pf.__auth === true && pf.__guest !== true && pf.__kioskVerifiedVersion === 89,
        guest: pf.__guest === true };
    } catch (e) { return { nick: '', avatarUrl: '', auth: false, guest: false }; }
  }
  function isUsableWechatUserInfo(u) {
    var nick = String((u && u.nickName) || '').trim();
    var avatar = String((u && u.avatarUrl) || '').trim();
    return !!(nick && nick !== '微信用户' && nick !== '微信玩家' && nick !== '现场玩家' &&
      /^https?:\/\//i.test(avatar) && avatar.length <= 1024);
  }
  function isRealProfile(p) {
    return !!(p && p.auth === true && !p.guest &&
      isUsableWechatUserInfo({ nickName: p.nick, avatarUrl: p.avatarUrl }));
  }
  function saveProfileLocal(nick, avatarUrl, isGuest) {
    try {
      if (!wx.setStorageSync) return;
      wx.setStorageSync(PROFILE_KEY_LOCAL, {
        nickName: String(nick || '').trim().slice(0, 20),
        avatarUrl: isGuest ? '' : String(avatarUrl || '').trim().slice(0, 1024),
        __guest: isGuest === true,
        __auth: isGuest !== true,
        __kioskVerifiedVersion: isGuest === true ? 0 : 89
      });
    } catch (e) {}
  }
  function destroyAuthBtn() {
    authBtnEpoch++; // Invalidate any late onTap callback from a destroyed native button.
    try { if (authBtn && authBtn.destroy) authBtn.destroy(); } catch (e) {}
    authBtn = null; authGeomKey = '';
  }
  function needAuth() {
    return state === 'ready' && !hasSubmissionProfile() && !isRealProfile(readStoredProfileLocal());
  }
  // [v91] 恢复「独立」授权按钮区域（不再跟随封面 PLAY 换算）。
  //   v90/v90b 把 authZone 绑死在封面 PLAY 的 contain 换算坐标上，实际点击常常落不进
  //   原生 UserInfoButton，于是走了 canvas tap 的兜底分支 confirm() —— 直接开局，
  //   整条隐私授权被跳过（拿不到头像/昵称，连 v89 时的错误浮层都不出现）。
  //   这里回到 v89 已验证能触发原生 onTap 的固定比例区域，不依赖封面图与换算。
  function authZone(w, h) {
    var aw = Math.round(w * 0.62), ah = Math.round(h * 0.126);
    return { x: Math.round((w - aw) / 2), y: Math.round(h * 0.684), w: aw, h: ah };
  }
  function guestZone(w, h) {
    // [v90] 灰色兜底「随机昵称」改为封面下方的细长半透明胶囊（原来 0.58×0.066 实色大块，压住封面美术）。
    var gw = Math.round(w * 0.52), gh = Math.round(h * 0.044);
    return { x: Math.round((w - gw) / 2), y: Math.round(h * 0.872), w: gw, h: gh };
  }
  function fitFont(ctx, text, maxW, startPx, minPx, bold) {
    var px = startPx, weight = bold ? 'bold ' : '';
    ctx.font = weight + px + 'px sans-serif';
    try {
      while (px > minPx && ctx.measureText(text).width > maxW) {
        px--;
        ctx.font = weight + px + 'px sans-serif';
      }
    } catch (eF) {}
    return px;
  }
  function ensureAuthBtn() {
    if (typeof wx === 'undefined' || typeof wx.createUserInfoButton !== 'function') {
      authBtnError = 'no_api'; return null;
    }
    var z = authZone(winW, winH);
    var geomKey = z.x + ',' + z.y + ',' + z.w + ',' + z.h;
    if (authBtn && authGeomKey === geomKey) return authBtn;
    destroyAuthBtn();
    var createdForSid = sid;
    var myEpoch = authBtnEpoch;
    try {
      // [v89-btn] 原生按钮改为「透明点击热区」：只承载微信隐私授权点击
      // （平台强制要求点的是真实原生控件），视觉全由 canvas 的像素金属按钮绘制。
      // 个别客户端对纯透明按钮点击不稳时，把 AUTH_BTN_NATIVE_OPAQUE 设 true 切回实色兜底。
      // [v90] 热区尺寸已改为封面 PLAY 的大小（比原自绘大按钮小），实色兜底的字号随之自适应。
      var nativeStyle = {
        left: z.x, top: z.y, width: z.w, height: z.h,
        textAlign: 'center',
        fontSize: AUTH_BTN_NATIVE_OPAQUE ? Math.max(13, Math.round(z.h * 0.40)) : 1,
        borderRadius: Math.round(z.h * 0.12)
      };
      var nativeText = ' ';
      if (AUTH_BTN_NATIVE_OPAQUE) {
        nativeStyle.backgroundColor = '#ffcf52';
        nativeStyle.borderColor = '#5b3d0e';
        nativeStyle.borderWidth = 3;
        nativeStyle.color = '#4a2c05';
        nativeText = AUTH_BTN_TITLE;
      } else {
        nativeStyle.backgroundColor = 'rgba(255,255,255,0.01)';
        nativeStyle.borderColor = 'rgba(0,0,0,0)';
        nativeStyle.borderWidth = 0;
        nativeStyle.color = 'rgba(0,0,0,0)';
      }
      authBtn = wx.createUserInfoButton({
        type: 'text', text: nativeText, withCredentials: false, lang: 'zh_CN',
        style: nativeStyle
      });
    } catch (eCreate) {
      authBtn = null;
      authBtnError = 'create_fail:' + String((eCreate && (eCreate.errMsg || eCreate.message)) || eCreate);
      return null;
    }
    if (!authBtn || typeof authBtn.onTap !== 'function') {
      authBtnError = 'create_null_or_no_onTap'; destroyAuthBtn(); return null;
    }
    authGeomKey = geomKey; authBtnError = '';
    try { if (authBtn.show) authBtn.show(); } catch (eShow) {}
    authBtn.onTap(function (res) {
      if (createdForSid !== sid || myEpoch !== authBtnEpoch || state !== 'ready' || requestInFlight || hasSubmissionProfile()) return;
      // Consume ONLY onTap's original result. Never chain new privacy/setting APIs.
      var u = res && res.userInfo;
      if (isUsableWechatUserInfo(u)) {
        handleAuthGranted({ nick: String(u.nickName).trim(), avatarUrl: String(u.avatarUrl).trim(), source: 'wechat' });
        return;
      }
      var raw = normalizeAuthDiag(res);
      // Only precise, user-originated refusal is interpreted as consent to guest.
      // Generic privacy failure/cancel/empty response is NOT a refusal.
      if (/getuserinfo:fail auth deny|user (?:deny|reject)|authorization denied by user/i.test(raw)) {
        authCode('A08', '玩家明确拒绝资料授权，改用随机昵称');
        startAsGuest('已按玩家拒绝授权的选择使用随机昵称');
        return;
      }
      var code = /104|click action before resolve is needed/i.test(raw) ? 'A13' :
        /privacy|permission is not authorized/i.test(raw) ? 'A03u' : 'A02';
      if (code === 'A13') {
        // [v97] 旧文案要求「彻底关闭小游戏」= 现场顾客被迫退出微信，正是本次卡住投诉的来源。
        //   平台残留的隐私请求代码层无法清理，但随机昵称入口始终可用 —— 直接引导走它，无需退出微信。
        setUserInfoError(code, res, '授权未完成，点下方「随机昵称开始」即可正常游玩，无需退出微信');
      } else if (code === 'A03u') {
        setUserInfoError(code, res, '平台隐私授权未完成，可重试或选随机昵称');
      } else {
        setUserInfoError(!u || !u.nickName ? 'A02' : 'A02b', res,
          '平台未返回真实头像昵称，可重试或选随机昵称');
      }
    });
    return authBtn;
  }
  function handleAuthGranted(p) {
    if (!p || !isUsableWechatUserInfo({ nickName: p.nick, avatarUrl: p.avatarUrl })) {
      setUserInfoError('A02b', { errMsg: 'invalid_wechat_profile' }, '资料不完整，请重试');
      return;
    }
    saveProfileLocal(p.nick, p.avatarUrl, false);
    setGlobalPlayerProfile(p.nick, p.avatarUrl);   // [v92] 游戏内顶栏显示玩家微信头像/昵称
    kioskUserInfoErrMsg = '';
    kioskCanvasBtnMode = '';
    destroyAuthBtn();
    doConfirmWithProfile({ nick: p.nick, avatarUrl: p.avatarUrl, source: 'wechat' });
  }
  function randomXieName() {
    var pool = ['阿蜥侠', '小蜥侠', '蜥勇士', '蜥斗士', '蜥骑士', '蜥大王', '蜥狂魔', '蜥飞侠', '蜥萌新', '蜥游侠'];
    return pool[Math.floor(Math.random() * pool.length)] + (Math.floor(Math.random() * 90) + 10);
  }
  // Called ONLY by a deliberate canvas guest tap or a precise onTap user refusal.
  function startAsGuest(reasonMsg) {
    if (state !== 'ready' || requestInFlight || hasSubmissionProfile()) return;
    var nick = randomXieName();
    saveProfileLocal(nick, '', true);
    setGlobalPlayerProfile('', '');   // [v92] 游客无微信资料，清掉全局（顶栏保持阿蜥）
    kioskCanvasBtnMode = '';
    kioskUserInfoErrMsg = '';
    destroyAuthBtn();
    message = reasonMsg || '已选择随机昵称，正在确认…';
    doConfirmWithProfile({ nick: nick, avatarUrl: '', source: 'guest' });
  }
  function ensureAuthBtnLifecycle() {
    try {
      if (state === 'ready' && needAuth()) {
        kioskCanvasBtnMode = 'guest';
        if (typeof wx === 'undefined' || typeof wx.createUserInfoButton !== 'function') {
          if (!kioskUserInfoErrMsg) setUserInfoError('A01', { errMsg: 'wx.createUserInfoButton unavailable' }, '此环境无资料按钮，可选随机昵称');
        } else if (!ensureAuthBtn()) {
          if (!kioskUserInfoErrMsg) setUserInfoError('A01', { errMsg: authBtnError }, '创建资料按钮失败，可重试或选随机昵称');
        }
      } else if (authBtn) {
        destroyAuthBtn();
      }
    } catch (e) {
      if (!kioskUserInfoErrMsg) setUserInfoError('A10', e, '资料按钮异常，可重试或选随机昵称');
    }
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  // [v89-btn] 切角（倒角）矩形路径：四角 45° 斜切，像素金属按钮用
  function bevelRectPath(ctx, x, y, w, h, c) {
    c = Math.min(c, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }
  // [v91] 恢复像素金属倒角金色授权按钮（v89-btn 定稿视觉）。
  //   v90b 曾把它降级成纯文字兜底；但授权热区已不在封面 PLAY 上，若没有可见按钮，
  //   玩家根本不知道点哪里 —— 授权入口必须看得见、点得到。
  function drawAuthButton(ctx, w, h) {
    var z = authZone(w, h);
    var minSide = Math.min(z.w, z.h);
    var bz = Math.max(6, Math.round(minSide * 0.15));          // 倒角（切角）尺寸
    var ring = Math.max(3, Math.round(minSide * 0.045));        // 金属内环厚度
    var fin = ring + Math.max(2, Math.round(ring * 0.6));       // 面内缩
    var gx0 = z.x + fin, gy0 = z.y + fin, gxw = z.w - fin * 2, gyh = z.h - fin * 2;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // 1) 硬边投影（像素风：无模糊）
    ctx.fillStyle = 'rgba(18,10,0,0.38)';
    bevelRectPath(ctx, z.x + 5, z.y + 7, z.w, z.h, bz); ctx.fill();
    // 2) 金属外框（深铜金）
    ctx.fillStyle = '#5b3d0e';
    bevelRectPath(ctx, z.x, z.y, z.w, z.h, bz); ctx.fill();
    // 3) 亮金内环
    ctx.fillStyle = '#d8b24a';
    bevelRectPath(ctx, z.x + ring, z.y + ring, z.w - ring * 2, z.h - ring * 2, Math.max(2, bz - ring)); ctx.fill();
    // 4) 金色面（内嵌，轻微渐变）
    var grad = null;
    try { grad = ctx.createLinearGradient(0, gy0, 0, gy0 + gyh); } catch (eG) {}
    if (grad) { grad.addColorStop(0, '#fff0b8'); grad.addColorStop(0.45, '#ffcf52'); grad.addColorStop(1, '#e89a22'); ctx.fillStyle = grad; }
    else ctx.fillStyle = '#ffcf52';
    bevelRectPath(ctx, gx0, gy0, gxw, gyh, Math.max(2, bz - fin)); ctx.fill();
    // 5) 像素金属倒角高光（上+左亮条）
    ctx.fillStyle = 'rgba(255,246,210,0.92)';
    ctx.fillRect(gx0 + gxw * 0.06, gy0, gxw * 0.88, Math.max(2, Math.round(gyh * 0.10)));
    ctx.fillRect(gx0, gy0 + gyh * 0.06, Math.max(2, Math.round(gxw * 0.06)), gyh * 0.88);
    // 5b) 像素金属倒角阴影（下+右暗条）
    ctx.fillStyle = 'rgba(120,72,10,0.85)';
    ctx.fillRect(gx0 + gxw * 0.06, gy0 + gyh - Math.max(2, Math.round(gyh * 0.12)), gxw * 0.88, Math.max(2, Math.round(gyh * 0.12)));
    ctx.fillRect(gx0 + gxw - Math.max(2, Math.round(gxw * 0.07)), gy0 + gyh * 0.06, Math.max(2, Math.round(gxw * 0.07)), gyh * 0.88);
    // 6) 主标题（[v92] 字号调小一些，自动缩号不出框）
    var titleStart = Math.min(gyh * 0.36, gxw / (AUTH_BTN_TITLE.length * 1.05));
    var titleFs = fitFont(ctx, AUTH_BTN_TITLE, gxw * 0.82, Math.round(titleStart), 12, true);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillText(AUTH_BTN_TITLE, z.x + z.w / 2 + 2, gy0 + gyh * 0.38 + 2);
    ctx.fillStyle = '#3d2404';
    ctx.fillText(AUTH_BTN_TITLE, z.x + z.w / 2, gy0 + gyh * 0.38);
    // 7) 副标题（[v92] 白字 + 新文案，带轻阴影保证金字底上可读）
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(70,40,0,0.60)'; ctx.shadowBlur = 3;
    fitFont(ctx, AUTH_BTN_SUB, gxw * 0.94, Math.round(gyh * 0.165), 9, false);
    ctx.fillText(AUTH_BTN_SUB, z.x + z.w / 2, gy0 + gyh * 0.71);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    ctx.restore();
  }
  // [v90b] 呼吸光晕已移除：封面自带的 PLAY 即按钮本体，不在封面上叠加任何光晕/按钮
  //   （仅 authZone 上的原生透明热区承载点击）；保留 playZone() 供热区换算使用。
  function render(ctx, canvas) {
    ensureAuthBtnLifecycle();   // [v27] 授权按钮随状态创建/销毁（off/done 一律销毁，避免残留盖住游戏）
    if (!active() || !ctx) return;
    refreshWin();
    var w = winW, h = winH, sz = Math.min(w, h);
    var pz = playZone(w, h);
    var needNow = needAuth();
    // [v47] 需要授权时用金色按钮热区（覆盖 PLAY 位置）；否则用 PLAY 热区
    cover = needNow ? authZone(w, h) : pz;
    ctx.save();
    ctx.fillStyle = '#091a30'; ctx.fillRect(0, 0, w, h);
    var imgReady = coverImgState === 'ready' && coverImg;
    if (imgReady) {
      // 2026-10-11 晚：改为 contain 完整显示（保持比例、不拉伸、不裁切），上下留深色衬边
      try {
        var iw = Number(coverImg.width) || 940, ih = Number(coverImg.height) || 1672;
        var k = Math.min(w / iw, h / ih);
        var dw = iw * k, dh = ih * k;
        ctx.drawImage(coverImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } catch (e) { imgReady = false; }
    }
    if (!imgReady) {
      // 兜底：图未就绪/加载失败时的纯绘制封面（样式与杭州版呼应）
      ctx.fillStyle = '#7ec8e8'; ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd85f'; ctx.font = 'bold ' + Math.round(sz * 0.096) + 'px sans-serif';
      ctx.fillText('超级舌阿蜥', w / 2, h * 0.24);
      ctx.fillStyle = '#0d3b57'; ctx.font = 'bold ' + Math.round(sz * 0.05) + 'px sans-serif';
      ctx.fillText('杭州限定版', w / 2, h * 0.315);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // Status banner: wrap text to three lines, independent of native UI.
    {
      var msgY = needNow ? h * 0.565 : h * 0.615, msgFs = Math.round(sz * 0.036);
      ctx.font = 'bold ' + msgFs + 'px sans-serif';
      var msgLines = [message];
      try {
        var maxMsgW = w * 0.90;
        if (ctx.measureText(message).width > maxMsgW) {
          msgLines = [];
          var mcur = '';
          for (var mi = 0; mi < message.length; mi++) {
            var mtest = mcur + message.charAt(mi);
            if (mcur && ctx.measureText(mtest).width > maxMsgW) { msgLines.push(mcur); mcur = message.charAt(mi); }
            else mcur = mtest;
          }
          if (mcur) msgLines.push(mcur);
          if (msgLines.length > 3) msgLines = msgLines.slice(0, 3);
        }
      } catch (eWrap) {}
      var msgLh = Math.round(msgFs * 1.32);
      var msgBandH = msgLines.length * msgLh + Math.round(msgFs * 0.9);
      ctx.fillStyle = 'rgba(6,22,40,0.74)';
      ctx.fillRect(w * 0.03, msgY - msgBandH / 2, w * 0.94, msgBandH);
      ctx.fillStyle = '#ffe9a3';
      for (var li = 0; li < msgLines.length; li++) {
        ctx.fillText(msgLines[li], w / 2, msgY + (li - (msgLines.length - 1) / 2) * msgLh);
      }
    }
    if (state === 'ready' && imgReady) {
      // [v20 2026-10-11] 用户要求去掉黄色高亮框：热区 pz 仍生效，只是不再绘制描边/填充
    }
    // [v91] 需要授权时**始终**绘制可见授权按钮：v90b 只在封面未就绪时兜底绘制，导致封面就绪后
    //   画面上没有任何授权入口提示，玩家点 PLAY 落进 canvas 兜底直接开局、跳过隐私授权。
    //   授权入口必须看得见、点得到（按钮本体=原生透明热区，视觉由本函数绘制）。
    if (state === 'ready' && needNow) {
      drawAuthButton(ctx, w, h);
    }
    if (state === 'checking' || state === 'error') {
      ctx.fillStyle = 'rgba(4,14,28,0.55)'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = state === 'error' ? '#ffb3a3' : '#eaf4ff';
      ctx.font = 'bold ' + Math.round(sz * 0.044) + 'px sans-serif';
      ctx.fillText(message, w / 2, h * 0.47);
      if (state === 'error') {
        ctx.fillStyle = '#c9d8e6'; ctx.font = Math.round(sz * 0.03) + 'px sans-serif';
        ctx.fillText('请重新扫描大屏上的现场二维码', w / 2, h * 0.53);
      }
    }
    if (imgReady && (state === 'ready' || state === 'sending')) {
      // [v49] 引导文字加大 + 黑色描影保证封面上可读
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 6;
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.font = Math.round(sz * 0.031) + 'px sans-serif';
      var hint1 = state === 'sending' ? '正在授权现场大屏…'
        : (needNow ? '点击金色按钮授权 · 用微信头像昵称上现场大屏' : '点击 PLAY 开始游戏');
      var hint2 = state === 'sending' ? ''
        : (needNow ? '' : '手机启动后，请在大屏按空格开始');
      ctx.fillText(hint1, w / 2, needNow ? h * 0.963 : h * 0.900);
      if (hint2) ctx.fillText(hint2, w / 2, h * 0.940);
      ctx.restore();
    }
    // Persistent grey guest choice, always reachable even when a native API fails.
    // It is CANVAS-owned, outside the native UserInfoButton rectangle.
    if (state === 'ready' && needNow) {
      var gz = guestZone(w, h);
      kioskSettingBtnZone = gz;
      ctx.save();
      // [v90] 细长半透明胶囊：不抢封面视觉，仅作「无资料也能玩」的兜底入口。
      ctx.fillStyle = 'rgba(8,20,36,0.62)';
      roundRectPath(ctx, gz.x, gz.y, gz.w, gz.h, Math.round(gz.h * 0.5)); ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(216,226,239,0.55)'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      fitFont(ctx, '不用微信资料 · 随机昵称开始', gz.w * 0.90, Math.round(gz.h * 0.46), 12, true);
      ctx.fillText('不用微信资料 · 随机昵称开始', w / 2, gz.y + gz.h * 0.52);
      ctx.restore();
    } else {
      kioskSettingBtnZone = null;
    }
    // Opaque, photo-readable diagnostics: unabridged errno/errMsg, wrapped per line.
    if (state === 'ready' && kioskUserInfoErrMsg && needNow) {
      var rawLines = String(kioskUserInfoErrMsg).split('\n');
      var dispLines = [];
      for (var ri = 0; ri < rawLines.length; ri++) {
        var rl = rawLines[ri];
        if (!rl) { dispLines.push(' '); continue; }
        while (rl.length > 27) { dispLines.push(rl.slice(0, 27)); rl = rl.slice(27); }
        dispLines.push(rl);
      }
      var errFs = Math.max(10, Math.round(sz * 0.023));
      var lineH = Math.round(errFs * 1.32);
      var panelH = Math.min(h * 0.265, lineH * (dispLines.length + 1) + 24);
      var panelY = Math.round(h * 0.300);
      ctx.save();
      ctx.fillStyle = 'rgba(8,16,28,0.96)';
      roundRectPath(ctx, w * 0.045, panelY, w * 0.91, panelH, 12); ctx.fill();
      ctx.strokeStyle = '#ff9090'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffb0b0'; ctx.font = 'bold ' + errFs + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText('[资料授权错误 / ' + (authDiag.split(':')[0] || 'A02') + ']', w / 2, panelY + 6);
      ctx.fillStyle = '#ffffff'; ctx.font = errFs + 'px sans-serif';
      var maxLines = Math.max(1, Math.floor((panelH - lineH - 10) / lineH));
      for (var di = 0; di < dispLines.length && di < maxLines; di++) {
        ctx.fillText(dispLines[di], w / 2, panelY + 6 + lineH * (di + 1));
      }
      ctx.restore();
    }
    // [v68] 版本角标（左下角小字）：一眼确认手机跑的是哪个包（体验版/正式版排查）
    try {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.40)';
      ctx.font = '10px sans-serif';
      ctx.fillText('v97', 8, h - 8);
    } catch (eV68) {} finally { try { ctx.restore(); } catch (eV68b) {} }
    ctx.restore();
  }
  function tap(e, canvas) {
    if (!active()) return false;
    if (state !== 'ready') return true;
    var t = e && e.touches && e.touches[0];
    if (!t) return true;
    var x = Number(t.clientX !== undefined ? t.clientX : t.pageX);
    var y = Number(t.clientY !== undefined ? t.clientY : t.pageY);
    if (needAuth()) {
      var gz = guestZone(winW, winH);
      if (x >= gz.x && x <= gz.x + gz.w && y >= gz.y && y <= gz.y + gz.h) {
        authCode('A08', '玩家主动选择随机昵称开始');
        startAsGuest('已用随机昵称开始');
        return true;
      }
      // This normally belongs to the native UI. Canvas is just a fallback when
      // createUserInfoButton did not materialize on this device.
      var az = authZone(winW, winH);
      if (x >= az.x && x <= az.x + az.w && y >= az.y && y <= az.y + az.h) confirm();
      return true;
    }
    var pz = playZone(winW, winH);
    if (x >= pz.x && x <= pz.x + pz.w && y >= pz.y && y <= pz.y + pz.h) confirm();
    return true;
  }
  try { refreshWin(); } catch (e) {}
  try { topupPool(); } catch (e) {}
  try { topupFixed(); } catch (e) {}   // [v26] 冷启动顺带生成固定备用码（普通玩家也触发，池空时大屏才有码可降级展示）
  try { begin(typeof wx !== 'undefined' && wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : null); } catch (e) {}
  // onShow：后台运行的小游戏被现场码再次拉起时，能重新进入专属封面（新会话号才触发）。
  try { if (typeof wx !== 'undefined' && wx.onShow) wx.onShow(function (o) { begin(o); }); } catch (e) {}
  return { active: active, beginForTest: begin, render: render, tap: tap, confirm: confirm,
           debugState: function () { return state; }, debugSession: function () { return sid; },
           debugAuth: function () { return { needAuth: needAuth(), hasBtn: !!authBtn, err: authBtnError, diag: authDiag, tries: authBtnTries, geom: authGeomKey, win: winW + 'x' + winH }; } };
})();

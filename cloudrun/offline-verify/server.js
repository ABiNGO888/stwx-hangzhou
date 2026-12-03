// 微信云托管服务 offline-verify —— 「超级舌阿蜥」线下网页版扫码核验
// ================================================================
// 职责：给浏览器网页提供 HTTPS 端点（ChatGPT 方案中的 YOUR_DOMAIN），
//       并把小游戏端 wx.cloud.callContainer 的核验上报转交给云函数 offline_session。
//
// 网页端协议（与 02_正式扫码锁定版/game.js 严格对齐）：
//   POST /api/offline/session            body {stage:'L4', game:'super-tongue'}
//                                        → {"ok":true,"sessionId":"...","expiresIn":600}
//   GET  /api/offline/session/{id}       → {"verified":bool,"entitlement":"hangzhou"|null}
// 小游戏端协议：
//   POST /internal/report                body {sessionId, added:true}
//        （经 wx.cloud.callContainer 调用，微信自动注入 x-wx-openid 请求头，防伪造）
//
// 数据落地：复用已部署的云函数 offline_session（数据在云开发集合 offline_sessions）。
// 本服务通过微信开放接口 tcb/invokecloudfunction 调用云函数，
// access_token 用环境变量里的 AppSecret 获取并缓存（AppSecret 只存在云托管环境变量，绝不进前端）。
//
// 环境变量（在云托管服务「配置」里填）：
//   WX_APPID        小游戏 AppID（wx34f8e2c7f47f1b25）
//   WX_APP_SECRET   小程序后台「开发管理→开发设置」里的 AppSecret
//   TCB_ENV         云开发环境 ID（cloud1-d6gu6meu3ce6fd439）

const http = require('http');
const https = require('https');

const PORT = Number(process.env.PORT || 80);
const APPID = process.env.WX_APPID || '';
const SECRET = process.env.WX_APP_SECRET || '';
const TCB_ENV = process.env.TCB_ENV || '';
const INTERNAL_SECRET = '8a0a2afddd10f3b25cab22d176db22ca'; // 与云函数 offline_session 约定一致
const ALLOWED_STAGES = ['L4'];
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

// ---------- access_token 缓存 ----------
let tokenCache = { token: '', expireAt: 0 };

function fetchJson(url, options, body) {
  return new Promise((resolve, reject) => {
    var req = https.request(url, Object.assign({
      headers: Object.assign({ 'User-Agent': 'offline-verify/1.0' }, (options && options.headers) || {})
    }, options), (res) => {
      var chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        var text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) return reject(new Error('EMPTY_RESPONSE[status=' + res.statusCode + ']'));
        try { resolve(JSON.parse(text)); }
        catch (e) { reject(new Error('BAD_JSON[status=' + res.statusCode + ']: ' + text.slice(0, 300))); }
      });
    });
    req.on('error', (e) => reject(new Error('REQ_ERROR: ' + String(e.message || e))));
    req.setTimeout(8000, () => { req.destroy(new Error('TIMEOUT')); });
    if (body) req.write(body);
    req.end();
  });
}

async function getAccessToken() {
  var now = Date.now();
  if (tokenCache.token && now < tokenCache.expireAt) return tokenCache.token;
  if (!APPID || !SECRET) throw new Error('ENV_MISSING: WX_APPID/WX_APP_SECRET');
  var obj = await fetchJson(
    'https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=' +
      encodeURIComponent(APPID) + '&secret=' + encodeURIComponent(SECRET),
    { method: 'GET' }
  );
  if (!obj.access_token) throw new Error('TOKEN_FAIL: ' + JSON.stringify(obj));
  tokenCache = { token: obj.access_token, expireAt: now + (obj.expires_in > 300 ? obj.expires_in - 300 : 1800) * 1000 };
  return tokenCache.token;
}

// 通过开放接口调用云函数 offline_session
async function callCloudFunction(payload) {
  var token = await getAccessToken();
  var body = JSON.stringify(payload);
  var obj = await fetchJson(
    'https://api.weixin.qq.com/tcb/invokecloudfunction?access_token=' + encodeURIComponent(token) +
      '&env=' + encodeURIComponent(TCB_ENV) + '&name=offline_session',
    { method: 'POST', headers: { 'Content-Type': 'application/json' } },
    body
  );
  if (obj.errcode !== 0) throw new Error('INVOKE_FAIL: ' + JSON.stringify(obj));
  try { return JSON.parse(obj.resp); } catch (e) { return { ok: false, error: 'RESP_PARSE' }; }
}

// ---------- 路由 ----------

function send(res, status, obj) {
  var body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS_HEADERS));
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    var chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { resolve({}); }
    });
  });
}

async function route(req, res, url) {
  var method = req.method;

  if (method === 'OPTIONS') { res.writeHead(204, CORS_HEADERS); return res.end(); }

  // 网页创建会话
  if (method === 'POST' && url.pathname === '/api/offline/session') {
    var body = await readBody(req);
    if (ALLOWED_STAGES.indexOf(body.stage) < 0) return send(res, 400, { ok: false, error: 'INVALID_STAGE' });
    try {
      var created = await callCloudFunction({ action: 'create', stage: body.stage, game: body.game || 'super-tongue' });
      return send(res, created.ok ? 200 : 500, created);
    } catch (e) { return send(res, 500, { ok: false, error: 'SERVER_ERROR', message: String(e.message || e) }); }
  }

  // 网页轮询会话 /api/offline/session/{id}
  if (method === 'GET' && /^\/api\/offline\/session\/[^\/]+$/.test(url.pathname)) {
    var id = decodeURIComponent(url.pathname.split('/').pop());
    try {
      var state = await callCloudFunction({ action: 'query', sessionId: id });
      return send(res, state.error === 'NOT_FOUND' ? 404 : 200, state);
    } catch (e) { return send(res, 500, { verified: false, error: 'SERVER_ERROR', message: String(e.message || e) }); }
  }

  // 小游戏端上报（callContainer 自动带 x-wx-openid）
  if (method === 'POST' && url.pathname === '/internal/report') {
    var openid = req.headers['x-wx-openid'] || '';
    var rep = await readBody(req);
    if (!openid) return send(res, 401, { ok: false, error: 'NO_OPENID' });
    if (rep.added !== true) return send(res, 400, { ok: false, error: 'NOT_ADDED' });
    try {
      var done = await callCloudFunction({
        action: 'report',
        sessionId: rep.sessionId,
        added: true,
        openid: openid,
        internalSecret: INTERNAL_SECRET
      });
      return send(res, done.ok ? 200 : 400, done);
    } catch (e) { return send(res, 500, { ok: false, error: 'SERVER_ERROR', message: String(e.message || e) }); }
  }

  if (url.pathname === '/' || url.pathname === '/healthz') return send(res, 200, { ok: true, service: 'offline-verify' });
  send(res, 404, { error: 'NOT_FOUND' });
}

const server = http.createServer((req, res) => {
  var url = new URL(req.url, 'http://localhost');
  route(req, res, url).catch((e) => send(res, 500, { error: 'SERVER_ERROR', message: String(e.message || e) }));
});

server.listen(PORT, () => console.log('offline-verify listening on ' + PORT));

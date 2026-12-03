// 每日巡检项：500 强榜单分数口径 + 线上文件一致性 + 现场恢复状态（只读）
// 由自动化 5c9a710e-de0f-4a7a-8aab-1ad8eab56162 的【第 5 步】调用。
// 运行：node _daily_lb_check.js    输出：中文清单 + JSON；全过退出码 0，任一失败退出码 1。
// 红线：绝不写库、绝不改文件、绝不重部署、绝不 bump CACHE。只做检查与报告。
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const BASE = path.resolve(__dirname, '..', 'hangzhou_web_deploy_20261101');
const UNIT_TEST = path.resolve(__dirname, '_lb_restore_unit_test.js');
const ORIGIN = 'https://stwx-hangzhou.app.workbuddy.host';
const LIVE = ORIGIN + '/?sharecode=UTLU3GBTEL&kiosk=hz01';
const TX_API = 'https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session';
const TMP = path.join(os.tmpdir(), 'sx_daily_lb_check');
const JAR = path.join(TMP, 'cookies.txt');
const LIVE_HTML = path.join(TMP, 'live_index.html');
const LIVE_SW = path.join(TMP, 'live_sw.js');

const checks = [];
function ck(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: String(detail === undefined ? '' : detail) });
  console.log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail !== undefined ? '  ' + detail : ''));
  return !!ok;
}
function curl(args, timeout) {
  return execFileSync('curl', ['-sS'].concat(args), {
    encoding: 'buffer', maxBuffer: 30 * 1024 * 1024,
    timeout: timeout || 30000, windowsHide: true
  });
}
function md5(buf) { return crypto.createHash('md5').update(buf).digest('hex'); }
function bjNow() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' +08';
}

try {
  fs.mkdirSync(TMP, { recursive: true });

  // 1) 带码页面可达 + 线上/基线 index.html 逐字节一致（防缓存漂移、防旧版回滚）
  const code = curl(['-c', JAR, '-o', LIVE_HTML, '-w', '%{http_code}', LIVE]).toString().trim();
  const liveHtml = fs.readFileSync(LIVE_HTML);
  const baseHtml = fs.readFileSync(path.join(BASE, 'index.html'));
  ck('带码页面 HTTP 200', code === '200', 'HTTP=' + code + ' size=' + liveHtml.length);
  ck('线上 index.html = 权威基线（md5）', md5(liveHtml) === md5(baseHtml),
     '线上 ' + md5(liveHtml).slice(0, 12) + ' / 基线 ' + md5(baseHtml).slice(0, 12));
  const htxt = liveHtml.toString('utf8');
  ck('线上为现行「恢复真实分数」版本',
     htxt.indexOf('LB_RESTORE_SCORE_20261113') >= 0 && htxt.indexOf('t >= 1000 ? t - 1000') < 0,
     'LB_RESTORE=' + (htxt.match(/LB_RESTORE_SCORE_20261113/g) || []).length +
     ' 旧-1000残留=' + (htxt.match(/t >= 1000 \? t - 1000/g) || []).length);

  // 2) sw.js 必须带 cookie 取（裸取会被平台 403 包装页拦）；CACHE 恒固定、禁止 bump
  const swCode = curl(['-b', JAR, '-o', LIVE_SW, '-w', '%{http_code}', ORIGIN + '/sw.js']).toString().trim();
  const liveSw = fs.readFileSync(LIVE_SW);
  const baseSw = fs.readFileSync(path.join(BASE, 'sw.js'));
  ck('sw.js（带 cookie）HTTP 200', swCode === '200', 'HTTP=' + swCode);
  ck('线上 sw.js = 权威基线（md5）', md5(liveSw) === md5(baseSw),
     '线上 ' + md5(liveSw).slice(0, 12) + ' / 基线 ' + md5(baseSw).slice(0, 12));
  const cm = liveSw.toString('utf8').match(/var CACHE = '([^']+)'/);
  ck('CACHE 固定 stwx-hz-main（未 bump）', !!cm && cm[1] === 'stwx-hz-main', 'CACHE=' + (cm ? cm[1] : '未找到'));

  // 3) 腾讯云榜单只读接口可达
  const txRaw = curl(['-sS', '-X', 'POST', '-H', 'Content-Type: application/json',
                      '-d', JSON.stringify({ action: 'leaderboard_top', sessionId: '', limit: 500 }),
                      TX_API], 30000).toString('utf8');
  let tx = {}; try { tx = JSON.parse(txRaw); } catch (e) {}
  ck('腾讯云榜单接口可达', tx.ok === true && (tx.top || []).length > 0,
     'ok=' + tx.ok + ' 总榜=' + tx.players + ' 返回=' + (tx.top || []).length);

  // 4) A2 托管云服务数据面仍在（401 = 匿名不可读的既定 RLS，属正常）
  const cloudCode = curl(['-b', JAR, '-o', path.join(TMP, 'cloud_probe'), '-w', '%{http_code}',
                          ORIGIN + '/.cloud/database/rest/v1/kiosk_events?select=id&limit=1']).toString().trim();
  ck('A2 云服务数据面在（401 为既定 RLS）', cloudCode === '401' || cloudCode === '200', 'HTTP=' + cloudCode);

  // 5) 榜单口径 11 项断言：用「线上下载的真实 HTML」跑页面里的真实函数
  let unitOut = '', unitOk = false;
  try {
    unitOut = execFileSync(process.execPath, [UNIT_TEST, LIVE_HTML], {
      encoding: 'utf8', timeout: 60000, windowsHide: true,
      env: Object.assign({}, process.env, { NO_PROXY: '127.0.0.1,localhost' })
    });
    unitOk = /RESTORE VERIFY PASS \(11\/11\)/.test(unitOut);
  } catch (e) { unitOut = String((e.stdout || '') + (e.stderr || e.message)); }
  ck('榜单口径 11 项断言（真实分 / 虚拟号≥500 / 零断崖 / 名次不变）', unitOk,
     unitOut.split('\n').filter(function (l) { return /PASS|FAIL|虚拟账号显示分|整列|真实行显示分/.test(l); })
       .slice(-6).join(' ; ').slice(0, 300));
} catch (ex) {
  ck('巡检脚本自身执行', false, String(ex && ex.message ? ex.message : ex));
}

const failed = checks.filter(function (c) { return !c.ok; });
const result = {
  ok: failed.length === 0,
  checkedAt: bjNow(),
  url: LIVE,
  total: checks.length,
  passed: checks.length - failed.length,
  failed: failed.map(function (c) { return { name: c.name, detail: c.detail }; }),
  checks: checks,
  note: '只读巡检：不写库、不改文件、不重部署、不 bump CACHE。异常时先复测一次排除平台抖动，代码级差异须报告用户授权后再按 A1 流程发布。'
};
console.log('\n=== DAILY LB CHECK ' + (result.ok ? 'PASS' : 'FAIL') +
            ' (' + result.passed + '/' + result.total + ') ===');
console.log('__DAILY_LB_JSON__' + JSON.stringify(result));
process.exit(result.ok ? 0 : 1);

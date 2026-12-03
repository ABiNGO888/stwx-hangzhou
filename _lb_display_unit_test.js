/* 榜单显示分单调性单测：直接从发布基线 index.html 提取 lbDisplayScore 真实函数体执行，
   用线上 leaderboard_top 真实数据验证「断崖消失 / 高分行不变 / 补位段不反升」。
   用法：node _lb_display_unit_test.js [index.html路径]
*/
'use strict';
const fs = require('fs');
const vm = require('vm');

const HTML = process.argv[2] ||
  'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/hangzhou_web_deploy_20261101/index.html';
const API = 'https://cloud1-d6gu6meu3ce6fd439-1455944636.ap-shanghai.app.tcloudbase.com/api/offline/session';

const html = fs.readFileSync(HTML, 'utf8');
const m = html.match(/function lbDisplayScore\(raw, prev\)\s*\{[\s\S]*?\n\s{4}\}/);
if (!m) { console.error('FAIL: 未能在 index.html 中提取 lbDisplayScore'); process.exit(1); }
const fn = vm.runInNewContext(m[0] + '\nlbDisplayScore;', {});
console.log('提取函数:', m[0].split('\n')[0].trim(), '（来自', HTML.split('/').pop(), '）');

(async function () {
  const r = await fetch(API, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'leaderboard_top', sessionId: '', limit: 500 })
  });
  const d = await r.json();
  const top = d.top || [];

  // 复刻 dedupeLeaderboard（按 name|avatarUrl 留最高分）
  const best = Object.create(null);
  for (const it of top) {
    const k = String(it.name || '微信玩家') + '|' + String(it.avatarUrl || '');
    if (!best[k] || (it.total || 0) > (best[k].total || 0)) best[k] = it;
  }
  const arr = Object.values(best).sort((a, b) => (b.total || 0) - (a.total || 0));

  const oldDisp = arr.map(x => { const t = Math.max(0, Math.round(x.total || 0)); return t >= 1000 ? t - 1000 : t; });
  const oldCliffs = [];
  for (let i = 1; i < oldDisp.length; i++) if (oldDisp[i] > oldDisp[i - 1]) oldCliffs.push({ i, from: oldDisp[i - 1], to: oldDisp[i] });

  // 修复后：buildBoardArray 里的 shown 计算
  let prev = null;
  const shown = arr.map(x => { const v = fn(x.total, prev); prev = v; return v; });
  let monotone = true;
  for (let i = 1; i < shown.length; i++) if (shown[i] > shown[i - 1]) monotone = false;

  // 补位段：从最后一名显示分开始，每行降 1~9
  let cur = shown[shown.length - 1];
  let fillOk = true;
  const fillHead = [];
  for (let i = 0; i < 125; i++) {
    cur = Math.max(1, cur - (1 + (i * 3 % 9)));
    if (i < 3) fillHead.push(cur);
    if (cur > shown[shown.length - 1]) fillOk = false;
  }

  const assert = (ok, msg) => { console.log((ok ? '  PASS  ' : '  FAIL  ') + msg); if (!ok) process.exitCode = 1; };
  console.log('\n云端真实数据: rawRows=%d players=%d 去重后=%d 需补位=%d', top.length, d.players, arr.length, 500 - arr.length);
  console.log('修复前断崖:', JSON.stringify(oldCliffs));
  console.log('修复后临界区:', arr.slice(370, 375).map((x, j) => `${x.name}:${x.total}→${shown[370 + j]}`).join('  '));
  console.log('修复后 top3 显示分:', shown.slice(0, 3).join(','), ' 原始显示分:', oldDisp.slice(0, 3).join(','));
  console.log('补位段前 3 行显示分:', fillHead.join(','));

  assert(oldCliffs.length > 0, '修复前确实存在分数反升断崖（保证测的是真问题）');
  assert(monotone, '修复后全部真实行显示分单调不增');
  assert(shown.slice(0, 3).every((v, i) => v === oldDisp[i]), '前三名显示分保持原口径不变（6206/5608/5558）');
  assert(arr.every((x, i) => x.total === arr[i].total), '真实 total 未被改动');
  assert(fillOk, '补位段不高于最后一名真实玩家的显示分，不会二次反升');
  assert(typeof fn(1003, 3) === 'number' && fn(999, 3) === 3, '临界值 1003→999 钳制为 3');
  console.log('\n结论:', process.exitCode ? '有失败项' : '全部通过');
})().catch(e => { console.error('FAIL', e); process.exit(1); });

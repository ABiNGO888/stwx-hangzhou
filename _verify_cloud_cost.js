#!/usr/bin/env node
// [2026-12-08] 云调用省流量改造静态自检
// 覆盖三处：小游戏端静默补池节流 / 网页端扫码轮询防空刷 / 云端续期上限+found标志
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PARENT = path.resolve(ROOT, '..');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const cloud = fs.readFileSync(path.join(ROOT, 'cloudfunctions/offline_session/index.js'), 'utf8');
const web = fs.readFileSync(path.join(PARENT, '_deploy_hangzhou_dian3_landscape_20261129/index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name); }
}
function count(s, k) { return s.split(k).length - 1; }

console.log('\n=== 1. 小游戏端：静默补池节流 ===');
ok('静默间隔常量 6h', game.includes('TOPUP_SILENT_GAP_MS = 6 * 60 * 60 * 1000'));
ok('节流闸门函数', game.includes('function silentTopupAllowed()'));
ok('闸门先写存储再发（防并发）', game.includes('wx.setStorageSync(TOPUP_LAST_KEY, now)'));
ok('读存储失败放行（不误现场）', game.includes('return true;') && game.includes('宁可多调一次不误现场'));
ok('topupPool 支持 silent 参数', game.includes('function topupPool(silent)') && game.includes('if (silent && !silentTopupAllowed()) return;'));
ok('topupFixed 支持 silent 参数', game.includes('function topupFixed(kiosk, silent)') && game.includes('if (silent && !silentTopupAllowed()) return;'));
ok('validateSid 补池非静默（现场优先）', /function validateSid\(s\)[\s\S]{0,200}?topupPool\(\)/.test(game));
ok('固定码扫码补池非静默', game.includes('topupPool(); topupFixed(fixedKiosk);'));
ok('冷启动两处改静默', count(game, 'try { topupPool(true); }') === 1 && count(game, 'topupFixed(undefined, true); }') === 1);
ok('begin 非现场分支改静默', game.includes('topupPool(true); topupFixed(undefined, true); return;'));

console.log('\n=== 2. 网页端：扫码轮询防空刷 ===');
ok('门禁轮询退避变量', web.includes('pollStartedAt = Date.now(), pollTick = 0, missStreak = 0, lastRecreateAt = 0'));
ok('门禁轮询 2 分钟后退避', web.includes('Date.now() - pollStartedAt > 2 * 60 * 1000 && (pollTick % 4) !== 0'));
ok('门禁已验证即停（不空刷）', web.includes('if (!sessionId || !qrShown || verified) return;'));
ok('门禁 found:false 换码', web.includes("d.found === false || d.error === 'NOT_FOUND'") && web.includes('missStreak = 0; lastRecreateAt = Date.now(); createSession();'));
ok('门禁连败计数清零', web.includes('missStreak = 0;   // 正常 pending：清零连败计数'));
ok('mgCard 轮询 interval 泄漏修复', web.includes('var cardAgeTimer = 0, cardMiss = 0;') && web.includes('clearInterval(cardAgeTimer)'));
ok('mgCard found:false 换码', web.includes('if (++cardMiss >= 2) { cardMiss = 0; fetchCode(); }'));
ok('mgCard 验证后清两个定时器', web.includes('clearInterval(pollTimer); clearInterval(cardAgeTimer);'));

console.log('\n=== 3. 云端：续期上限 + found 标志 ===');
ok('续期次数上限常量', cloud.includes('MAX_SESSION_RENEWALS = 2'));
ok('NOT_FOUND 补 found:false', cloud.includes("ok: true, found: false, verified: false, status: 'pending'"));
ok('续期受上限约束', cloud.includes('renewals < MAX_SESSION_RENEWALS'));
ok('续期写回 renewals 计数', cloud.includes('renewals: renewals + 1'));
ok('读取已有 renewals', cloud.includes('var renewals = Number(doc.renewals) || 0;'));

console.log('\n=== 4. 未破坏正常链路 ===');
ok('云端 handleCreate 仍建会话', cloud.includes('async function handleCreate(event)'));
ok('云端 confirm_start 仍在', cloud.includes("event.action === 'confirm_start'"));
ok('云端 kiosk_resolve 仍在', cloud.includes("event.action === 'kiosk_resolve'"));
ok('网页 confirmed 判定未改', web.includes('d.verified === true && d.ok === true && d.status === \'confirmed\''));
ok('小游戏云端初始化未动', game.includes("name: 'offline_session'"));

console.log('\n========== ' + pass + '/' + (pass + fail) + ' 通过 ==========');
process.exit(fail ? 1 : 0);

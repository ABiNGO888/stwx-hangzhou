// _preflight_publish.js — 上传/发布前的强制关卡（gate）。
// 铁律（2026-12-09 真机事故后立）：广告是最重要的收入来源，任何版本上传前必须跑通本脚本。
//   跑法：node _preflight_publish.js
//   退出码 0 = 允许发布；非 0 = 禁止发布（广告专项失败直接拦，其他脚本失败也拦）。
// 广告事故复盘：v111 看门犬引入 pendingRewardedCallback 未声明，严格模式下读它抛
//   ReferenceError → 点广告不弹、分享/放弃复活整条事件链全断。此 gate 用运行时复现把它焊死。
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const ROOT = __dirname;

let blocked = [];

function runScript(name) {
  try {
    const out = cp.execFileSync(process.execPath, [path.join(ROOT, name)], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000
    });
    const last = (out.trim().split(/\r?\n/).filter(Boolean).pop() || '').trim();
    console.log('  PASS ' + name + '  ' + last);
    return true;
  } catch (e) {
    const out = ((e.stdout || '') + '\n' + (e.stderr || '')).trim();
    const fails = out.split(/\r?\n/).filter(l => /FAIL/.test(l));
    console.log('  FAIL ' + name + (fails.length ? '\n' + fails.map(l => '        ' + l.trim()).join('\n') : '\n' + out.slice(-400)));
    return false;
  }
}

console.log('========== 发布前强制关卡 ==========');
console.log('广告为第一硬门槛，失败即禁止发布。\n');

// —— 关卡 1：广告（硬门槛，不可跳过）——
console.log('【1/3 广告 · 硬门槛】');
if (!runScript('_verify_ad.js')) blocked.push('广告专项 _verify_ad.js（收入命脉，必须先修）');

// —— 关卡 2：广告关键文件指纹（防止只改测试不改代码、或误删 ID）——
console.log('\n【2/3 广告代码指纹 · 硬门槛】');
const core = fs.readFileSync(path.join(ROOT, 'runtime/core_runtime.js'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const essential = [
  ['pendingRewardedCallback 已声明', /var pendingRewardedCallback = null;/, core],
  ['showRewardedAd 调用真实 ad.show()', /var shown = ad\.show\(\)/, core],
  ['onClose 完成回调链存在', /phase: 'onClose'[\s\S]{0,200}completeRewardedAd\(/, core],
  ['默认激励视频真实 ID', /rewardedVideoAdUnitId: 'adunit-90262c023ee480a2'\s*,\s*\/\//, game],
  ['devGrantRewardedAd=false', /devGrantRewardedAd: false/, game]
];
essential.forEach(([name, re, src]) => {
  const ok = re.test(src);
  console.log('  ' + (ok ? 'PASS ' : 'FAIL ') + name);
  if (!ok) blocked.push('广告代码指纹：' + name);
});

// —— 关卡 3：其他回归（全绿才放行）——
console.log('\n【3/3 其余回归】');
const others = ['_verify_jieqi.js', '_verify_jieqi_exit.js', '_verify_jieqi_unlock.js',
  '_verify_food_album.js', '_verify_city_album.js', '_verify_tap_midtransition.js', '_verify_jieqi_tour.js', '_verify_jieqi_tap.js', '_verify_jieqi_reopen.js', '_verify_game_recommend.js', '_verify_save_home_twostep.js', '_verify_pause_resume.js', '_verify_cloud_cost.js', '_verify_gz_food.js', '_verify_unlock_gate_wheel.js', '_verify_unlock_v207.js', '_verify_unlock_v209.js', '_verify_jieqi_ad_potato.js', '_verify_potato_spawn.js', '_verify_ad_autogrant.js', '_verify_p0_persist.js', '_verify_fps_budget.js', '_verify_leaderboard_self.js', '_verify_stage_unlock.js', '_verify_round_cycle.js', '_verify_v306_wx_surface.js', '_verify_v307_no_opendata.js', '_verify_v309_cloud_callback.js', '_verify_v310_cloud_call.js', '_verify_v311_stage_numbering.js', '_verify_v312_stage_bg.js', '_verify_v313_wall_stuck.js', '_verify_v314_city_visited.js', '_verify_v315_fs_probe.js', '_verify_v316_dev_score_boost.js', '_verify_v317_round_white_text.js', '_verify_v318_round_mirror.js', '_verify_v319_console_reguard.js', '_verify_v320_gc_idleguard.js', '_verify_v321_round_camp_line.js', '_verify_v322_segment_mirror.js', '_verify_v323_no_camp_line.js', '_verify_v324_no_snake_cloud.js', '_verify_v325_tally_continue.js', '_verify_v326_economy_ad.js', '_verify_v334_mp3_sounds_and_fix.js', '_verify_v341_ios_highperf.js', '_verify_v342_asset_compress.js', '_verify_v345_boot_fail_hint.js'];
others.forEach(n => { if (!runScript(n)) blocked.push(n); });

console.log('\n========== 结论 ==========');
if (blocked.length) {
  console.log('⛔ 禁止发布，先修以下 ' + blocked.length + ' 项：');
  blocked.forEach(b => console.log('   - ' + b));
  process.exit(1);
}
console.log('✅ 全部通过，允许上传发布。');

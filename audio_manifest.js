// audio_manifest.js - 音效清单（微信小游戏分包版，音频全在 res_core/audio）
module.exports = {
  masterVolume: 0.62,
  sfx: {
    collision_wall:   'res_core/audio/collision_wall.wav',
    collision_bumper: 'res_core/audio/collision_bumper.wav',
    score_food:       'res_core/audio/score_food.wav',
    tongue_extend:    'res_core/audio/tongue_extend.wav',
    tongue_attach:    'res_core/audio/tongue_attach.wav',
    tongue_detach:    'res_core/audio/tongue_detach.wav',
    spin_loop:        'res_core/audio/spin_loop.wav',
    death_8bit:       'res_core/audio/death_8bit.wav',
    soul_ascend_8bit: 'res_core/audio/soul_ascend_8bit.wav',
    finish_applause:  'res_core/audio/finish_applause.wav',
    finish_confetti:  'res_core/audio/finish_confetti.wav',
    voice_wuhoo:      'res_core/audio/voice_wuhoo.wav',
    voice_clear:      'res_core/audio/voice_clear.wav',
    fart_boost:       'res_core/audio/fart_boost.wav',
    portal_travel:    'res_core/audio/portal_travel.mp3',
    reward_potato:    'res_core/audio/reward_potato.mp3',   // [v334] 用户 2026-12-14 提供：获得番薯奖励音效
    skin_unlock:      'res_core/audio/skin_unlock.mp3'      // [v334] 用户 2026-12-14 提供：解锁皮肤音效
  }
};

# -*- coding: utf-8 -*-
# v52：九龙首页封面曲 .42→.50、游戏关卡曲 .32→.40（各 +0.08，约 +2dB）
import io

OLD = """// v0.90 — 用户:第4关游戏(关卡内)背景音乐大一点点。关卡曲 .22→.32;封面曲 .42 不变。
const BGM_VOL={cover:.42,game:.32};"""
NEW = """// v0.90 — 用户:第4关游戏(关卡内)背景音乐大一点点。关卡曲 .22→.32;封面曲 .42 不变。
// v1.84 — 用户 2026-12-01:首页封面曲与游戏关卡曲都再大一点点。cover .42→.50、game .32→.40。
const BGM_VOL={cover:.50,game:.40};"""

for p in ['../最后关卡-九龙救白蛇/九龙救白蛇_v0.34/game.js', 'jiulong.html']:
    b = io.open(p, 'rb').read()
    n = b.count(OLD.encode('utf-8'))
    assert n == 1, (p, n)
    io.open(p, 'wb').write(b.replace(OLD.encode('utf-8'), NEW.encode('utf-8')))
    print('%s: %d -> %d' % (p, len(b), len(b) + len(NEW.encode()) - len(OLD.encode())))

# -*- coding: utf-8 -*-
"""v48（2026-12-01 用户二次要求）：人物登场收回到「每局随机抽 3 位发言」。
   只回退 v47 的 chooseHero 调用点；保留：
     - 抽中者台词/名字/配音严格对应（playCastLine）
     - 空格快进只收气泡、不掐配音（skipAnnounce / settleDialogueAt / endCinema）
     - debugVoice 探针（voiceCur 版）
   两处同步改：48MB jiulong.html（CRLF，二进制读写）+ 源码 game.js（LF）。
"""
import io, os

ROOT = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(ROOT, 'jiulong.html')
SRC = os.path.join(r'C:\Users\Administrator.DESKTOP-VBCVPMR\WorkBuddy\2026-07-12-13-13-39\最后关卡-九龙救白蛇\九龙救白蛇_v0.34', 'game.js')

def part(nl):
    old = (
        " // [v47 用户 2026-12-01] 人物一出现就必须「台词 + 配音」成对，不再只抽 3 位发言。" + nl +
        " //   每位登场都走 playCastLine：气泡里的字 = CAST 本人 lines.enter，音频 = v{索引}_enter.mp3，" + nl +
        " //   两者同帧起播，名字/台词/配音三者严格对应（旧版另外 6 位只有字没有说话）。" + nl +
        " //   蛋宝 thought=true：playVoiceLine 内部直接返回 false，只留文字不出声，不会错配别人的声音。" + nl +
        " playCastLine(selected,'enter');" + nl
    )
    new = (
        " // [v48 用户 2026-12-01] 登场发言收回到「每局随机抽 3 位」（stageStart 里 rollEnterVoices）。" + nl +
        " //   抽中的 3 位走 playCastLine：气泡字 = 本人 lines.enter，音频 = v{索引}_enter.mp3，" + nl +
        " //   名字/台词/配音严格对应；被空格快进时只收气泡，配音仍播完（保留 v47）。" + nl +
        " //   其余 6 位只出文字气泡不出声，声音留到真正上场（走向弹弓那一刻）再播，一局每人只开口一次。" + nl +
        " if(enterVoiceSet.has(selected))playCastLine(selected,'enter');" + nl +
        " else{" + nl +
        "  const c=CAST[selected];" + nl +
        "  if(c&&c.lines.enter){showRoleBubble(c.name,c.lines.enter,portraitOf(c));bubbleClock=1.6;}" + nl +
        " }" + nl
    )
    return [(old, new)]

def patch(path, nl, tag):
    b = io.open(path, 'rb').read()
    old_len = len(b)
    for i, (o, n) in enumerate(part(nl)):
        ob, nb = o.encode('utf-8'), n.encode('utf-8')
        cnt = b.count(ob)
        if cnt != 1:
            print('  [!] %s 第%d处锚点命中 %d 次，未改' % (tag, i + 1, cnt))
            return False
        b = b.replace(ob, nb)
        print('  [ok] %s 第%d处已替换' % (tag, i + 1))
    io.open(path, 'wb').write(b)
    print('  %s 体积 %d → %d（差 %+d）' % (tag, old_len, len(b), len(b) - old_len))
    return True

ok1 = patch(HTML, '\r\n', 'jiulong.html')
ok2 = patch(SRC, '\n', 'game.js')
if not (ok1 and ok2):
    raise SystemExit('PATCH FAILED')
print('DONE')

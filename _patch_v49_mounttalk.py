# -*- coding: utf-8 -*-
"""v49（2026-12-01 用户）：
   ① 出场仍随机 3 位有台词+配音；其余 6 位「真正上场（走向弹弓）」时补上本人开场白+配音。
      恢复 v28 删掉的 toMount() 补台词（注释还在，代码没了）。
   ② 前三关：开选关层第一时间同步掐掉父页待机视频原声（含 iframe），250/700ms 补刀。
   同时改 48MB jiulong.html（CRLF 二进制）+ 源码 game.js（LF）+ index.html。
"""
import io, os

ROOT = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(ROOT, 'jiulong.html')
SRC = os.path.join(r'C:\Users\Administrator.DESKTOP-VBCVPMR\WorkBuddy\2026-07-12-13-13-39\最后关卡-九龙救白蛇\九龙救白蛇_v0.34', 'game.js')
IDX = os.path.join(ROOT, 'index.html')

def jl_parts(nl):
    old = (
        " // v0.27 — 没被抽中「登场发言」的角色,在这里补上他的出场台词(不阻塞流程,可自然播完)" + nl +
        " // [v28 用户 2026-11-30] 走向弹弓时也不再补登场配音：大招之前人物不出声。" + nl
    )
    new = (
        " // v0.27 — 没被抽中「登场发言」的角色,在这里补上他的出场台词(不阻塞流程,可自然播完)" + nl +
        " // [v49 用户 2026-12-01] 恢复上场补台词：出场时只抽 3 位发言，其余 6 位在走向弹弓这一刻" + nl +
        " //   补上本人 enter 台词 + v{索引}_enter.mp3（严格配对，气泡与声音同帧起）。" + nl +
        " //   抽中的 3 位在 announce 已经说过，这里不再重复；一局每人只开口一次。" + nl +
        " if(selected>=0&&!enterVoiceSet.has(selected))playCastLine(selected,'enter');" + nl
    )
    return [(old, new)]

def idx_parts():
    # ① 在 __d3OpenPick 最开头加同步静音
    a = "  window.__d3OpenPick = function (sid) {\n    var L = layer(), F = frame();"
    b = ("  // [v49] 选关层一开就同步掐掉待机视频原声（含所有 iframe），别等后续消息往返漏出 1 秒。\n"
         "  window.__bgvSilenceNow = function () {\n"
         "    var rows = [document], frames = document.querySelectorAll('iframe');\n"
         "    for (var fi = 0; fi < frames.length; fi++) { try { rows.push(frames[fi].contentDocument); } catch (e) {} }\n"
         "    rows.forEach(function (doc) {\n"
         "      if (!doc) return;\n"
         "      try { doc.querySelectorAll('#bgVideos video, #bgVideos audio, video, audio').forEach(function (m) {\n"
         "        try { m.muted = true; } catch (e) {}\n"
         "        clearTimeout(m.__bgvPauseT);\n"
         "        try { m.pause(); } catch (e) {}\n"
         "      }); } catch (e) {}\n"
         "    });\n"
         "  };\n"
         "  window.__d3OpenPick = function (sid) {\n"
         "    // [v49] 第一拍先掐声，再走原来的 __gmHideVideo（它还要收日历页/榜单，慢一点）\n"
         "    try { if (window.__bgvSilenceNow) window.__bgvSilenceNow(); } catch (eS0) {}\n"
         "    [260, 700].forEach(function (ms) {\n"
         "      setTimeout(function () { try { if (window.__bgvSilenceNow) window.__bgvSilenceNow(); } catch (eS) {} }, ms);\n"
         "    });\n"
         "    var L = layer(), F = frame();")
    # ② game-on 消息也补一次
    c = ("    if (d.cmd === 'game-on' || d.cmd === 'result') {\n"
         "      try { if (window.__gmHideVideo) window.__gmHideVideo(); } catch (e) {}\n"
         "    }")
    d = ("    if (d.cmd === 'game-on' || d.cmd === 'result') {\n"
         "      try { if (window.__bgvSilenceNow) window.__bgvSilenceNow(); } catch (e0) {}   // [v49] 先掐声\n"
         "      try { if (window.__gmHideVideo) window.__gmHideVideo(); } catch (e) {}\n"
         "    }")
    return [(a, b), (c, d)]

def patch(path, pairs, tag, binary=False):
    if binary:
        b = io.open(path, 'rb').read(); old_len = len(b)
        for i, (o, n) in enumerate(pairs):
            ob, nb = o.encode('utf-8'), n.encode('utf-8')
            cnt = b.count(ob)
            if cnt != 1:
                print('  [!] %s 第%d处命中 %d 次，未改' % (tag, i + 1, cnt)); return False
            b = b.replace(ob, nb)
        io.open(path, 'wb').write(b)
        print('  %s %d → %d (%+d)' % (tag, old_len, len(b), len(b) - old_len))
    else:
        s = io.open(path, encoding='utf-8').read(); old_len = len(s)
        for i, (o, n) in enumerate(pairs):
            cnt = s.count(o)
            if cnt != 1:
                print('  [!] %s 第%d处命中 %d 次，未改' % (tag, i + 1, cnt)); return False
            s = s.replace(o, n)
        io.open(path, 'w', encoding='utf-8', newline='').write(s)
        print('  %s %d → %d (%+d)' % (tag, old_len, len(s), len(s) - old_len))
    return True

print('== 48MB jiulong.html（CRLF 二进制）==')
ok1 = patch(HTML, jl_parts('\r\n'), 'jiulong.html', True)
print('== 源码 game.js（LF）==')
ok2 = patch(SRC, jl_parts('\n'), 'game.js', False)
print('== index.html（LF 文本）==')
ok3 = patch(IDX, idx_parts(), 'index.html', False)
if not (ok1 and ok2 and ok3):
    raise SystemExit('PATCH FAILED')
print('DONE')

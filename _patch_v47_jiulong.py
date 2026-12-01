# -*- coding: utf-8 -*-
"""v47（2026-12-01 用户）九龙救白蛇：人物出现必配台词+配音；空格快进不许掐配音。
   ① chooseHero：登场台词不再只抽 3 位发言 → 每位登场都 playCastLine（本人台词 + 本人配音同帧）
   ② skipAnnounce：快进只收气泡，不再 stopVoice（配音自己播到 ended）
   ③ advanceCinemaSkip 的 settleDialogueAt：跳段不收配音
   ④ endCinema：跳过开场也不收配音
   ⑤ 新增探针 JiulongGame.debugVoice()：{busy,playing,src,who,stage,text,t,dur}
   同时改两处：48MB 的 jiulong.html（内嵌脚本，二进制读写）+ 源码 game.js。
"""
import io, os, re, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(ROOT, 'jiulong.html')
SRC = os.path.join(r'C:\Users\Administrator.DESKTOP-VBCVPMR\WorkBuddy\2026-07-12-13-13-39\最后关卡-九龙救白蛇\九龙救白蛇_v0.34', 'game.js')

def parts(nl):
    # (old, new) 列表；nl 为 '\\r\\n' 或 '\\n'
    P = []
    P.append((
        " if(enterVoiceSet.has(selected))playCastLine(selected,'enter');" + nl +
        " else{" + nl +
        "  const c=CAST[selected];" + nl +
        "  if(c&&c.lines.enter){showRoleBubble(c.name,c.lines.enter,portraitOf(c));bubbleClock=1.6;}" + nl +
        " }" + nl,
        " // [v47 用户 2026-12-01] 人物一出现就必须「台词 + 配音」成对，不再只抽 3 位发言。" + nl +
        " //   每位登场都走 playCastLine：气泡里的字 = CAST 本人 lines.enter，音频 = v{索引}_enter.mp3，" + nl +
        " //   两者同帧起播，名字/台词/配音三者严格对应（旧版另外 6 位只有字没有说话）。" + nl +
        " //   蛋宝 thought=true：playVoiceLine 内部直接返回 false，只留文字不出声，不会错配别人的声音。" + nl +
        " playCastLine(selected,'enter');" + nl
    ))
    P.append((
        "function skipAnnounce(){" + nl +
        " if(phase!=='announce')return;" + nl +
        " stopVoice();          // 快进:只掐当前这一句,排队的也一起清掉" + nl +
        " toMount();beep(520,.06,'triangle',.03);" + nl +
        "}",
        "function skipAnnounce(){" + nl +
        " if(phase!=='announce')return;" + nl +
        " // [v47 用户 2026-12-01] 空格快进不再掐配音：用户要求「即使按空白键快进，也要把配音播完，" + nl +
        " //   可以不出台词」。这里只收掉漫画框（toMount 内 hideRoleBubble），音频自己播到 ended；" + nl +
        " //   voiceBusy 保持 true → 后续台词排队接力，绝不会出现半句被切断。" + nl +
        " toMount();beep(520,.06,'triangle',.03);" + nl +
        "}"
    ))
    P.append((
        "  if(last>=0){hideRoleBubble();stopVoice();bubbleClock=0;}",
        "  // [v47] 跳到下一段时只收台词气泡，配音继续播完（用户：快进也要把配音播完）" + nl +
        "  if(last>=0){hideRoleBubble();bubbleClock=0;}"
    ))
    P.append((
        "  $('cinema-dialogue').textContent='';hideRoleBubble();stopVoice();bubbleClock=0;",
        "  $('cinema-dialogue').textContent='';hideRoleBubble();bubbleClock=0;   // [v47] 跳过开场也不掐配音"
    ))
    P.append((
        " debugBubbleAt:(name,text)=>{",
        " // [v47 自检探针] 当前配音状态：名字/阶段/台词/音频文件四者是否对得上，快进后是否仍在播。" + nl +
        " debugVoice:()=>{try{const a=voiceAudio;const src=a?String(a.currentSrc||a.src||''):'';"
        "const m=/v(\\d+)_([a-z]+)\\.mp3/.exec(src);const ci=m?Number(m[1]):-1,stg=m?m[2]:'';"
        "return {busy:!!voiceBusy,playing:!!a&&!a.paused,src:m?m[0]:src.split('/').pop(),"
        "who:CAST[ci]?CAST[ci].name:'',stage:stg,text:(CAST[ci]&&CAST[ci].lines[stg])||'',"
        "t:a?Math.round(Number(a.currentTime||0)*100)/100:0,"
        "dur:(a&&isFinite(a.duration))?Math.round(a.duration*100)/100:0,pending:voiceQueue?voiceQueue.length:0};"
        "}catch(e){return {err:String(e&&e.message||e)};}}," + nl +
        " debugBubbleAt:(name,text)=>{"
    ))
    return P

def patch_bytes(path, nl, tag):
    b = io.open(path, 'rb').read()
    old_len = len(b)
    for i, (o, n) in enumerate(parts(nl)):
        ob, nb = o.encode('utf-8'), n.encode('utf-8')
        cnt = b.count(ob)
        if cnt != 1:
            print('  [!] %s 第%d处锚点命中 %d 次，跳过：%r' % (tag, i + 1, cnt, o[:40]))
            continue
        b = b.replace(ob, nb)
        print('  [ok] %s 第%d处已替换' % (tag, i + 1))
    io.open(path, 'wb').write(b)
    print('  %s 体积 %d → %d（差 %+d）' % (tag, old_len, len(b), len(b) - old_len))

print('== 改 48MB jiulong.html（CRLF，二进制）==')
patch_bytes(HTML, '\r\n', 'html')
print('== 改源码 game.js（LF，文本）==')
patch_bytes(SRC, '\n', 'src')

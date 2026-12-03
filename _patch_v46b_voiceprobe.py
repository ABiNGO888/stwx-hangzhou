# -*- coding: utf-8 -*-
"""v47b：把 debugVoice 探针改成「记住当前配音是哪个角色的哪个阶段」。
   原因：48MB 单文件里所有音频都是 base64 data URL，voiceAudio.src 拿不到 v9_enter.mp3 这样的文件名，
   探针原来靠正则解析 src → 永远返回空。现在 playVoiceLine 落一个 voiceCur={index,stage}，
   探针直接读它，能准确回答「谁 / 哪个阶段 / 哪句台词 / 播到第几秒」。
"""
import io, os

ROOT = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(ROOT, 'jiulong.html')
SRC = os.path.join(r'C:\Users\Administrator.DESKTOP-VBCVPMR\WorkBuddy\2026-07-12-13-13-39\最后关卡-九龙救白蛇\九龙救白蛇_v0.34', 'game.js')

OLD_PROBE = ("debugVoice:()=>{try{const a=voiceAudio;const src=a?String(a.currentSrc||a.src||''):'';"
             "const m=/v(\\d+)_([a-z]+)\\.mp3/.exec(src);const ci=m?Number(m[1]):-1,stg=m?m[2]:'';"
             "return {busy:!!voiceBusy,playing:!!a&&!a.paused,src:m?m[0]:src.split('/').pop(),"
             "who:CAST[ci]?CAST[ci].name:'',stage:stg,text:(CAST[ci]&&CAST[ci].lines[stg])||'',"
             "t:a?Math.round(Number(a.currentTime||0)*100)/100:0,"
             "dur:(a&&isFinite(a.duration))?Math.round(a.duration*100)/100:0,pending:voiceQueue?voiceQueue.length:0};"
             "}catch(e){return {err:String(e&&e.message||e)};}}")
NEW_PROBE = ("debugVoice:()=>{try{const a=voiceAudio,cur=voiceCur||null,ci=cur?cur.index:-1,stg=cur?cur.stage:'';"
             "return {busy:!!voiceBusy,playing:!!a&&!a.paused,"
             "src:cur?('v'+ci+'_'+stg+'.mp3'):'',who:CAST[ci]?CAST[ci].name:'',stage:stg,"
             "text:(CAST[ci]&&CAST[ci].lines[stg])||'',"
             "t:a?Math.round(Number(a.currentTime||0)*100)/100:0,"
             "dur:(a&&isFinite(a.duration))?Math.round(a.duration*100)/100:0,pending:voiceQueue?voiceQueue.length:0};"
             "}catch(e){return {err:String(e&&e.message||e)};}}")


def patch(path, nl, tag):
    b = io.open(path, 'rb').read()
    n0 = len(b)
    reps = []

    reps.append((
        "let voiceBusy=false;",
        "let voiceBusy=false;" + nl +
        "let voiceCur=null;       // [v47] 当前这句是「哪个角色的哪个阶段」（音频是 base64，src 反推不出文件名）"
    ))
    reps.append((
        "const a=voiceLineAudio(index,stage);voiceAudio=a;voiceBusy=true;refreshAnnounceUI();",
        "const a=voiceLineAudio(index,stage);voiceAudio=a;voiceCur={index:index,stage:stage};voiceBusy=true;refreshAnnounceUI();"
    ))
    reps.append((
        "voiceGuardAt=0;voiceAudio=null;",
        "voiceGuardAt=0;voiceAudio=null;voiceCur=null;"
    ))
    reps.append((
        " try{voiceAudio.pause();voiceAudio.currentTime=0;}catch(e){}" + nl + " voiceAudio=null;",
        " try{voiceAudio.pause();voiceAudio.currentTime=0;}catch(e){}" + nl + " voiceAudio=null;voiceCur=null;"
    ))
    reps.append((OLD_PROBE, NEW_PROBE))

    for i, (o, n) in enumerate(reps):
        ob, nb = o.encode('utf-8'), n.encode('utf-8')
        c = b.count(ob)
        if c != 1:
            print('  [!] %s 第%d处命中 %d 次 → 跳过' % (tag, i + 1, c))
            continue
        b = b.replace(ob, nb)
        print('  [ok] %s 第%d处' % (tag, i + 1))
    io.open(path, 'wb').write(b)
    print('  %s %d → %d' % (tag, n0, len(b)))


print('== jiulong.html ==')
patch(HTML, '\r\n', 'html')
print('== game.js ==')
patch(SRC, '\n', 'src')

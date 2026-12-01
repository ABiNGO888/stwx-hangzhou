# -*- coding: utf-8 -*-
# v50：弹弓垫子（皮兜+皮筋）恒定可见，且画在所有人物下方；坐兜角色仍最后画。
# 48MB jiulong.html 必须二进制读写；内嵌脚本是 LF，源码 game.js 也是 LF。
import io

NEW_HEAD = """// v1.83 — 皮兜/皮筋几何抽成纯函数:垫子必须恒定可见、画在【所有人物下方】,
// 坐兜里的人仍由 drawSlingshot() 最后画(在最上层)。两处共用同一帧同一组坐标。
function slingPouchGeom(){
 const s=C.sling;
 const sh=96,sw=sh*121/250;
 const baseY=C.land.bankTop-5;
 const tipY=baseY-sh*.90;
 const active=['mount','charge','aim'].includes(phase)&&selected>=0;
 const power=active?(phase==='charge'?(charging?chargeValue():0):phase==='aim'?lockedPower:0):0;
 const stretch=power/100*58;
 const pouch={x:s.x-4-stretch*.9,y:s.y+stretch*.34};
 const left={x:s.x-sw*.30,y:tipY+6},right={x:s.x+sw*.30,y:tipY+6};
 const c=C.heroes[selected],pr=active&&c?c.r:14;
 return {s,sw,pouch,left,right,active,power,stretch,pr};
}
// v1.83 — 垫子层:皮筋 → 皮兜。画在 drawTeam() 之前,任何人物都盖得住它。
// 用户 2026-12-01:旧版 mount 前 60% 用 globalAlpha 淡入,人走上来时垫子「突然消失」;现在恒为 1。
function drawSlingSeat(){
 const {pouch,left,right,stretch,power,pr}=slingPouchGeom();
 const band=(side,outer)=>{
  const from=side<0?left:right;
  const thin=1-.34*(power/100);
  ctx.beginPath();ctx.moveTo(from.x,from.y);
  ctx.quadraticCurveTo((from.x+pouch.x)/2-stretch*.13,pouch.y-10, pouch.x+(side<0?-7:7),pouch.y-6);
  ctx.strokeStyle=outer?'#4e2d27':'#cd9359';ctx.lineWidth=(outer?8:3.2)*thin;ctx.lineCap='round';ctx.stroke();
 };
 band(-1,true);band(1,true);band(-1,false);band(1,false);
 ctx.save();ctx.translate(pouch.x,pouch.y-8);
 ctx.fillStyle='#5b342c';ctx.strokeStyle='#281b20';ctx.lineWidth=2;
 ctx.beginPath();ctx.roundRect(-pr*.77,-pr*.43,pr*1.54,pr*.84,4);ctx.fill();ctx.stroke();
 ctx.strokeStyle='#f3c27d';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(-pr*.54,-pr*.16);ctx.lineTo(pr*.55,-pr*.16);ctx.stroke();
 ctx.restore();
}
function drawSlingshot(){
 const {s,pouch,active}=slingPouchGeom();
"""


def patch(path):
    b = io.open(path, 'rb').read()
    st = b.find(b'function drawSlingshot(){')
    en = b.find(b" if(active&&phase==='mount'){", st)
    assert st > 0 and en > st + 100, (path, st, en)
    old = b[st:en]
    assert b"ctx.globalAlpha=phase==='mount'" in old, '淡入锚点不在待替换段'
    assert b'roundRect(-pr*.77' in old, '皮兜绘制不在待替换段'
    b2 = b[:st] + NEW_HEAD.encode('utf-8') + b[en:]

    a = b' drawSlingWood();drawTeam();drawTower();'
    assert b2.count(a) == 1, (path, '主循环锚点', b2.count(a))
    b2 = b2.replace(a, b' drawSlingWood();drawSlingSeat();drawTeam();drawTower();')

    z = b' drawSlingshot();drawAim();drawFlightHint();'
    assert b2.count(z) == 1, (path, '角色层锚点', b2.count(z))
    assert b2.count(b'function drawSlingSeat(){') == 1
    assert b2.count(b"ctx.globalAlpha=phase==='mount'?ease(clamp((mountClock/C.mountDuration") == 0

    io.open(path, 'wb').write(b2)
    print('%s: %d -> %d bytes（替换段 %d -> %d）' % (path, len(b), len(b2), len(old), len(NEW_HEAD)))


for p in ['../最后关卡-九龙救白蛇/九龙救白蛇_v0.34/game.js', 'jiulong.html']:
    patch(p)

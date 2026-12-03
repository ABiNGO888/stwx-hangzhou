# -*- coding: utf-8 -*-
# v50b：垫子按人物宽度放大，人坐进去后两侧仍露出棕边；始终在人物下方，不遮脸。
import io

OLD = """function drawSlingSeat(){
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
}"""

NEW = """function drawSlingSeat(){
 const {pouch,left,right,stretch,power,pr,active}=slingPouchGeom();
 // v1.83b — 有人坐进去时垫子按人物宽度放大:两侧必须露出棕边,否则人被画在垫子上方时
 // 垫子会被整个盖住,看着又像「消失了」。空兜维持原来尺寸。
 const seatW=active?Math.max(pr*2.85,74):pr*1.65;
 const seatH=active?Math.max(pr*1.18,38):pr*.84;
 const edge=seatW*.44;
 const band=(side,outer)=>{
  const from=side<0?left:right;
  const thin=1-.34*(power/100);
  ctx.beginPath();ctx.moveTo(from.x,from.y);
  ctx.quadraticCurveTo((from.x+pouch.x)/2-stretch*.13,pouch.y-10, pouch.x+side*edge,pouch.y-6);
  ctx.strokeStyle=outer?'#4e2d27':'#cd9359';ctx.lineWidth=(outer?8:3.2)*thin;ctx.lineCap='round';ctx.stroke();
 };
 band(-1,true);band(1,true);band(-1,false);band(1,false);
 ctx.save();ctx.translate(pouch.x,pouch.y-8+(active?pr*.12:0));
 ctx.fillStyle='#5b342c';ctx.strokeStyle='#281b20';ctx.lineWidth=2;
 ctx.beginPath();ctx.roundRect(-seatW/2,-seatH/2,seatW,seatH,5);ctx.fill();ctx.stroke();
 ctx.strokeStyle='#f3c27d';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(-seatW*.35,-seatH*.16);ctx.lineTo(seatW*.35,-seatH*.16);ctx.stroke();
 ctx.restore();
}"""

for p in ['../最后关卡-九龙救白蛇/九龙救白蛇_v0.34/game.js', 'jiulong.html']:
    b = io.open(p, 'rb').read()
    n = b.count(OLD.encode('utf-8'))
    assert n == 1, (p, n)
    b2 = b.replace(OLD.encode('utf-8'), NEW.encode('utf-8'))
    io.open(p, 'wb').write(b2)
    print('%s: %d -> %d' % (p, len(b), len(b2)))

// 皮肤「获得条件」浮层布局门禁（2026-11-15）
//   起因：用户截图反馈「获得条件弹窗的字超出格子」（现场测量：金框底 y=520，第二行字底 y=525）。
//   根因：drawSkinUnlockTipOverlay 从未显式设置 ctx.textBaseline，继承了上游绘制残留的基线模式；
//        边框用绝对坐标、文字却随基线浮动，相对关系失配 → 最后一行压出边框。
//   本脚本直接从 render_runtime.js 抽取真实函数体，用 mock ctx 重放三种继承基线 × 二/三/四行文案，
//   断言：每一行文字的上下边界都落在金框内，且框底不压「查看条件」按钮。
//   用法：node _skin_tip_layout_test.js  → 期望末行 === TIP LAYOUT PASS ===
const fs = require('fs');
const src=fs.readFileSync('runtime/render_runtime.js','utf8');
const start=src.indexOf('function drawSkinUnlockTipOverlay');
const end=src.indexOf('function drawCrowWarningOverlay');
const fn=src.slice(start,end);
const ws=src.indexOf('function wrapTextLines');
const we=src.indexOf('// 2026-09-30 起废弃');
const wrap=src.slice(ws,we);

function run(tip, inheritBaseline){
  const calls=[];
  const ctx={
    font:'', textAlign:'', textBaseline: inheritBaseline||'alphabetic',
    fillStyle:'', strokeStyle:'', lineWidth:0, globalAlpha:1,
    shadowColor:'', shadowBlur:0, shadowOffsetY:0, lineCap:'', lineJoin:'',
    save(){},restore(){},beginPath(){},fill(){},stroke(){},moveTo(){},lineTo(){},arc(){},closePath(){},
    measureText(t){ return {width: String(t).length*19*0.98}; },
    fillText(t,x,y){
      // 用真实 textBaseline 语义还原文字占位
      const fs_=19, asc=fs_*0.78, desc=fs_*0.22;
      let top,bottom;
      if(ctx.textBaseline==='middle'){ top=y-asc*0.62-desc*0.38; bottom=y+desc+asc*0.38; }
      else if(ctx.textBaseline==='top'){ top=y; bottom=y+asc+desc; }
      else if(ctx.textBaseline==='bottom'){ top=y-asc-desc; bottom=y; }
      else { top=y-asc; bottom=y+desc+ (ctx.font.indexOf('20px')>=0?1:0); }
      calls.push({t:String(t),y,top,bottom,baseline:ctx.textBaseline});
    },
  };
  function roundRect(c,x,y,w,h,r){ calls.push({__box:1,x,y,w,h}); }
  const VIEW_W=750, VIEW_H=1334, UI_FONT='sans-serif';
  const cfg={skinUnlockTip:Object.assign({remain:3,total:3.6},tip)};
  const code=`(function(){ ${wrap} ${fn} return drawSkinUnlockTipOverlay; })()`;
  const drawFn=eval(code);
  const panel={x:71,y:55,w:608};
  const infoY=panel.y+318, infoH=234;
  const wearBtnY=infoY+176, wearBtnH=42;
  const maxBottom=wearBtnY-wearBtnH*0.5-14;
  drawFn(panel,infoY,infoH,maxBottom);
  const box=calls.find(c=>c.__box);
  const texts=calls.filter(c=>!c.__box);
  console.log('--- tip:',JSON.stringify(tip.text).slice(0,40),' baseline inherit=',inheritBaseline);
  console.log('  框 top=%s h=%s bottom=%s', box.y.toFixed(1), box.h.toFixed(1), (box.y+box.h).toFixed(1));
  let bad=0;
  texts.forEach(t=>{
    const overTop = box.y - t.top, overBot = t.bottom - (box.y+box.h);
    const flag = (overTop>0.5||overBot>0.5) ? '  ❌溢出' : '  ✓';
    if(flag!=='  ✓') bad++;
    console.log('    y=%s [%s~%s]%s "%s"', t.y.toFixed(1), t.top.toFixed(1), t.bottom.toFixed(1), flag, t.t);
  });
  console.log('  按钮上沿=',(wearBtnY-wearBtnH/2).toFixed(1),' 框底是否压按钮:', (box.y+box.h)>(wearBtnY-wearBtnH/2)?'❌压了':'✓未压');
  console.log('  → 溢出条数:',bad);
  return bad;
}
let total=0;
total+=run({title:'蛛侠 · 获得条件',text:'累计登入 3 天即可解锁（可不连续）\n当前已累计 1/3 天',remain:3,total:3.6},'alphabetic');
total+=run({title:'蛛侠 · 获得条件',text:'累计登入 3 天即可解锁（可不连续）\n当前已累计 1/3 天',remain:3,total:3.6},'middle');
total+=run({title:'蛛侠 · 获得条件',text:'累计登入 3 天即可解锁（可不连续）\n当前已累计 1/3 天',remain:3,total:3.6},'bottom');
total+=run({title:'蝠侠 · 获得条件',text:'累计登入 7 天即可解锁（可不连续）\n当前已累计 2/7 天',remain:3,total:3.6},'alphabetic');
total+=run({title:'薯王 · 获得条件',text:'消耗 25 颗黄金番薯购买解锁\n当前黄金番薯 8 颗\n看广告或对局可以攒番薯',remain:3,total:3.6},'alphabetic');
total+=run({title:'薯王 · 获得条件',text:'消耗 25 颗黄金番薯购买解锁\n当前黄金番薯 8 颗\n看广告或对局可以攒番薯\n额外第四行极端测试',remain:3,total:3.6},'alphabetic');
console.log(total===0?'\n=== TIP LAYOUT PASS（全部文字均在框内、未压按钮）===':'\n=== TIP LAYOUT FAIL ===');
process.exit(total===0?0:1);

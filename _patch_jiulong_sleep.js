// v18 性能补丁：给 jiulong.html 加「后台休眠」开关
//   dom-sleep：主循环直接 early-return（不 update 不 render），只剩一个空 rAF；
//   dom-wake ：恢复并重置时钟（避免睡醒后 elapsed 累计成一帧大跳）。
//   用于「前三关在台前玩的时候，后台九龙不再 60fps 全屏重绘抢 GPU/主线程」。
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, 'jiulong.html');
let src = fs.readFileSync(F, 'utf8');

const patches = [
  {
    name: 'declare domSleep',
    from: 'let lastRender=performance.now(),acc=0;',
    to: 'let lastRender=performance.now(),acc=0;let domSleep=false;/*[v18 后台休眠]*/'
  },
  {
    name: 'loop early-return',
    from: 'function loop(timestamp){\n let elapsed=Math.max(0,Math.min(.06,(timestamp-lastRender)/1000));lastRender=timestamp;',
    to: 'function loop(timestamp){\n if(domSleep){lastRender=timestamp;requestAnimationFrame(loop);return;}/*[v18 后台休眠:不更新不重绘]*/\n let elapsed=Math.max(0,Math.min(.06,(timestamp-lastRender)/1000));lastRender=timestamp;'
  },
  {
    name: 'message commands',
    from: " if(d.command==='pause')togglePause(true);",
    to: " if(d.command==='pause')togglePause(true);\n if(d.command==='dom-sleep'){domSleep=true;try{bgmPause();}catch(e){}/*[v18]*/}\n if(d.command==='dom-wake'){domSleep=false;acc=0;lastRender=performance.now();/*[v18]*/}"
  }
];

for (const p of patches) {
  const n = src.split(p.from).length - 1;
  if (n !== 1) throw new Error('锚点命中 ' + n + ' 次（应为 1）: ' + p.name);
  src = src.replace(p.from, p.to);
  console.log('ok', p.name);
}
const bak = F + '.bak_v18sleep';
if (!fs.existsSync(bak)) fs.writeFileSync(bak, fs.readFileSync(F));
fs.writeFileSync(F, src);
console.log('written', src.length);

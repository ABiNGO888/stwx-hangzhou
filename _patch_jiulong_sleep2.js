// v18 补丁 2：休眠状态外露（供验收读取），仅加两处赋值
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, 'jiulong.html');
let src = fs.readFileSync(F, 'utf8');

const patches = [
  {
    name: 'sleep flag on',
    from: "if(d.command==='dom-sleep'){domSleep=true;try{bgmPause();}catch(e){}/*[v18]*/}",
    to: "if(d.command==='dom-sleep'){domSleep=true;window.__jlSleeping=true;try{bgmPause();}catch(e){}/*[v18]*/}"
  },
  {
    name: 'sleep flag off',
    from: "if(d.command==='dom-wake'){domSleep=false;acc=0;lastRender=performance.now();/*[v18]*/}",
    to: "if(d.command==='dom-wake'){domSleep=false;window.__jlSleeping=false;acc=0;lastRender=performance.now();/*[v18]*/}"
  }
];

for (const p of patches) {
  const n = src.split(p.from).length - 1;
  if (n !== 1) throw new Error('锚点命中 ' + n + ' 次: ' + p.name);
  src = src.replace(p.from, p.to);
  console.log('ok', p.name);
}
fs.writeFileSync(F, src);
console.log('done');

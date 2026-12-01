// v29 补丁：妈妈龙大招配音「站稳喽——！」→「这一下如何？」（jiulong.html 46MB 单文件字符串补丁）
//   ① let shoutAudio 旁加 shoutKey 探针
//   ② shoutOf() 按 SKILL_SHOUT_STAGE 取 stage
//   ③ debugDialogue() 暴露 shoutKey / shoutDur
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, 'jiulong.html');
let s = fs.readFileSync(F, 'utf8');
const before = Buffer.byteLength(s);
let n = 0;
function rep(a, b, label) {
  const i = s.indexOf(a);
  if (i < 0) { console.log('  MISS ' + label); return false; }
  if (s.indexOf(a, i + 1) >= 0) { console.log('  DUP  ' + label); return false; }
  s = s.slice(0, i) + b + s.slice(i + a.length);
  n++; console.log('  OK   ' + label);
  return true;
}

rep(
`let shoutAudio=null;
// 每条只建一次 Audio(preload=auto):第一次按技能才 new 的话,mp3 要现下载,`,
`let shoutAudio=null;
// v1.99 — 自检探针:当前喊叫用的音频键「索引_stage」,验收据此确认妈妈龙走的是 hit 音。
let shoutKey='';
// 每条只建一次 Audio(preload=auto):第一次按技能才 new 的话,mp3 要现下载,`,
'shoutKey 探针声明');

rep(
`function shoutOf(index){
 let a=shoutPool[index];
 if(!a){a=new Audio(voiceSrcOf(index,SKILL_SHOUT_STAGE[index]||'skill'));a.preload='auto';a.volume=1;shoutPool[index]=a;}
 return a;
}`,
`function shoutOf(index){
 let a=shoutPool[index];
 const st=SKILL_SHOUT_STAGE[index]||'skill';
 if(!a){a=new Audio(voiceSrcOf(index,st));a.preload='auto';a.volume=1;shoutPool[index]=a;}
 shoutKey=index+'_'+st;
 return a;
}`,
'shoutOf 按 stage 取音');

rep(
` debugDialogue:()=>({phase,bubbleHidden:!!DOM.roleBubble&&!!DOM.roleBubble.hidden,bubbleName,
   bubbleClock:+bubbleClock.toFixed(2),voiceBusy,
   shoutPlaying:!!(shoutAudio&&!shoutAudio.paused&&!shoutAudio.ended)}),`,
` debugDialogue:()=>({phase,bubbleHidden:!!DOM.roleBubble&&!!DOM.roleBubble.hidden,bubbleName,
   bubbleClock:+bubbleClock.toFixed(2),voiceBusy,
   // v1.99 — shoutKey/shoutDur 让验收能分辨喊叫到底播的是哪条音(妈妈龙应为 7_hit)。
   shoutKey,shoutDur:+((shoutAudio&&isFinite(shoutAudio.duration))?shoutAudio.duration.toFixed(2):0),
   shoutPlaying:!!(shoutAudio&&!shoutAudio.paused&&!shoutAudio.ended)}),`,
'debugDialogue 探针字段');

fs.writeFileSync(F, s);
const after = Buffer.byteLength(s);
console.log('\n补丁 ' + n + '/3 处，字节 ' + before + ' → ' + after + '（+' + (after - before) + '）');
console.log('站稳喽 残留：' + (s.split('站稳喽').length - 1));
console.log('这一下如何？ 出现：' + (s.split('这一下如何？').length - 1));
console.log('SKILL_SHOUT_STAGE：' + (s.indexOf("SKILL_SHOUT_STAGE={7:'hit'}") > 0 ? 'OK' : 'MISS'));

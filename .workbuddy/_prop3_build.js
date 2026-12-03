// 提案 V3 改版：高级莫兰迪马卡龙配色 + 封面 iPhone 样机 + 现场真实现场照片墙
const fs = require('fs');
const path = require('path');
const BASE = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39';
const F = BASE + '/超级舌阿蜥_商业综合体三方联营合作提案.html';
const A = 'C:/Users/Administrator.DESKTOP-VBCVPMR/WorkBuddy/2026-07-12-13-13-39/super_tongue_wx/.workbuddy/_prop3_assets/opt';

let s = fs.readFileSync(F, 'utf8');
const img = n => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(A, n)).toString('base64');

let log = [];
function rep(name, re, fn) {
  const before = s.length;
  s = s.replace(re, fn);
  log.push((s.length !== before ? 'OK  ' : 'FAIL') + '  ' + name);
}

// ---------- 1. 全局配色：高级莫兰迪马卡龙 ----------
rep('配色变量', /:root\{[\s\S]*?\n\}/, () =>
`:root{
  --bg:#EEF3EF; --paper:#FDFCF7; --ink:#2B3A33; --sub:#6F8177;
  --green:#6FA088; --green2:#8CB49B; --green3:#BFDCC9;
  --orange:#D98A7E; --orange2:#EFD0A8; --line:#D6E2D9; --gold:#D6A96B;
  --pink:#E3A2B0; --sky:#8DB8D2;
}`);

// ---------- 2. 追加密封样式（封面 + 手机样机 + 现场照片墙）----------
const NEWCSS = `
/* ============ V3 封面：居中构图 + iPhone 样机 ============ */
.cover{background:linear-gradient(122deg,#EAF2EC 0%,#F7F4EC 54%,#E7F0E9 100%)}
.cv-deco{position:absolute;border-radius:50%;pointer-events:none}
.cv-deco1{width:360px;height:360px;right:-50px;top:-70px;background:radial-gradient(circle,#F8E2D6 0%,rgba(248,226,214,0) 70%)}
.cv-deco2{width:440px;height:440px;left:-120px;bottom:-150px;background:radial-gradient(circle,#D3E9DB 0%,rgba(211,233,219,0) 70%)}
.cover .brand{top:34px;left:0;right:0;text-align:center}
.cover .brand span{font-size:14px;color:var(--green);letter-spacing:3px;font-weight:800;background:rgba(255,255,255,.7);padding:8px 20px;border-radius:22px;border:1px solid var(--green3)}
.cv-left{position:absolute;left:0;top:0;width:56%;height:100%;padding:96px 26px 0 66px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center}
.cv-right{position:absolute;right:0;top:0;width:44%;height:100%;display:flex;align-items:center;justify-content:center;padding-top:26px}
.cover .kicker{font-size:14px;color:var(--orange);font-weight:800;letter-spacing:3px;margin-bottom:20px}
.cover h1{font-size:62px;line-height:1.1;color:var(--ink);font-weight:900;letter-spacing:3px;text-shadow:none}
.cover h1 em{color:var(--pink);text-shadow:none}
.cover .sub{margin-top:20px;font-size:19px;color:var(--sub);font-weight:600;letter-spacing:1px;line-height:1.7}
.cover .slogan{margin-top:30px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.cover .slogan span{font-size:13px;color:var(--green);background:#fff;border:1px solid var(--green3);border-radius:22px;padding:8px 16px;box-shadow:0 3px 10px rgba(60,90,70,.06)}
.cover .meta{left:0;right:0;bottom:30px;text-align:center;color:var(--sub);font-size:13px;line-height:1.9}
.cover .meta b{color:var(--green)}
/* iPhone 样机 */
.phone-mock{width:300px;transform:rotate(3deg)}
.phone-frame{position:relative;width:280px;height:500px;margin:0 auto;border-radius:46px;padding:11px;background:linear-gradient(150deg,#6b737d 0%,#20252c 18%,#0e1115 50%,#454c55 82%,#848c95 100%);box-shadow:inset 0 0 0 2px #aeb5bd,inset 0 0 0 4px #14181d,0 30px 46px rgba(38,64,50,.30),0 8px 18px rgba(0,0,0,.18)}
.phone-frame::before{content:"";position:absolute;left:-3px;top:118px;width:3px;height:34px;background:#9aa2ab;border-radius:3px 0 0 3px}
.phone-frame::after{content:"";position:absolute;right:-3px;top:96px;width:3px;height:58px;background:#9aa2ab;border-radius:0 3px 3px 0}
.phone-screen{position:relative;width:100%;height:100%;border-radius:36px;overflow:hidden;background:#0b1a12}
.phone-screen img{display:block;width:100%;height:100%;object-fit:cover;object-position:top center}
.phone-island{position:absolute;top:13px;left:50%;transform:translateX(-50%);width:84px;height:22px;border-radius:13px;background:#05080a;box-shadow:0 0 0 1px rgba(255,255,255,.06)}
.phone-bar{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);width:90px;height:4px;border-radius:3px;background:rgba(255,255,255,.65)}
.phone-glint{position:absolute;inset:0;border-radius:36px;background:linear-gradient(115deg,rgba(255,255,255,.18) 0%,rgba(255,255,255,0) 32%);pointer-events:none}
/* ============ V3 现场照片墙 ============ */
.scene-grid{display:grid;grid-template-columns:1.08fr 1fr;gap:18px;padding:2px 70px 0;height:432px}
.scene-main{position:relative;height:100%;border-radius:14px;overflow:hidden;box-shadow:0 8px 22px rgba(45,70,55,.16)}
.scene-main img{width:100%;height:100%;object-fit:cover;object-position:center}
.scene-main .sc-bar{position:absolute;left:0;right:0;bottom:0;padding:34px 16px 13px;background:linear-gradient(transparent,rgba(30,50,40,.78));color:#fff;font-size:14px;font-weight:800;text-align:center;letter-spacing:.5px}
.scene-mini{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr;gap:12px;height:100%}
.scene-mini .sc{position:relative;border-radius:12px;overflow:hidden;box-shadow:0 6px 16px rgba(45,70,55,.14)}
.scene-mini .sc img{width:100%;height:100%;object-fit:cover;object-position:center 22%}
.scene-mini .sc .sc-tag{position:absolute;left:0;right:0;bottom:0;padding:18px 6px 7px;background:linear-gradient(transparent,rgba(30,50,40,.8));color:#fff;font-size:10.5px;font-weight:700;text-align:center;white-space:nowrap}
.scene-verify{margin:16px 70px 0;padding:12px 20px;background:var(--paper);border-left:4px solid var(--green);border-radius:0 10px 10px 0;font-size:12.5px;color:var(--sub);line-height:1.7}
.scene-verify b{color:var(--green)}
`;
rep('追加V3样式', /<\/style>/, () => NEWCSS + '\n</style>');

// ---------- 3. 封面 section 重写 ----------
const COVER = `<!-- ============ 1 封面 ============ -->
<section class="slide cover">
  <div class="cv-deco cv-deco1"></div>
  <div class="cv-deco cv-deco2"></div>
  <div class="brand"><span>滨德丽文化科技</span></div>
  <div class="cv-left">
    <div class="kicker">致商业综合体 · 场景联营合作方案介绍</div>
    <h1>超级<em>舌</em>阿蜥</h1>
    <div class="sub">微信小游戏 × 线下大屏<br>扫码倒流 · 线下引流获客</div>
    <div class="slogan">
      <span>小游戏端引流</span><span>线下大屏承接</span><span>扫码倒流 · 会员沉淀</span>
    </div>
  </div>
  <div class="cv-right">
    <div class="phone-mock">
      <div class="phone-frame">
        <div class="phone-screen"><img src="${img('home_poster.jpg')}" alt="超级舌阿蜥小游戏首页"><div class="phone-glint"></div><div class="phone-island"></div><div class="phone-bar"></div></div>
      </div>
    </div>
  </div>
  <div class="meta">提案单位：<b>上海滨德丽文化科技有限公司</b><br>版本 V2.1　｜　合作周期 3 年　｜　场地方零投入 · 营收分成 · 风险共担</div>
</section>`;
rep('封面重写', /<!-- ============ 1 封面 ============ -->[\s\S]*?<\/section>/, () => COVER);

// ---------- 4. 现场页 section 重写（真实照片墙）----------
const SCENE = `<!-- ============ 7 真实现场画面 ============ -->
<section class="slide">
  <div class="pad">
    <div class="pageno">02 / 真实现场</div>
    <div class="eyebrow">02　真实现场画面</div>
    <h2 class="title">已在杭州商业场景真实落地 · 全为现场实拍</h2>
    <div class="rule" style="margin-bottom:16px"></div>
  </div>
  <div class="scene-grid">
    <div class="scene-main"><img src="${img('7fa006.jpg')}" alt="门店全景"><div class="sc-bar">杭州线下门店实景 · 大屏互动引流地标</div></div>
    <div class="scene-mini">
      <div class="sc"><img src="${img('IMG_1475.jpg')}" alt="扫码开局"><div class="sc-tag">顾客扫码授权开局</div></div>
      <div class="sc"><img src="${img('IMG_1480.jpg')}" alt="顾客体验"><div class="sc-tag">顾客现场对战</div></div>
      <div class="sc"><img src="${img('IMG_1461.jpg')}" alt="顾客体验"><div class="sc-tag">大屏实时互动</div></div>
      <div class="sc"><img src="${img('IMG_1466.jpg')}" alt="围观体验"><div class="sc-tag">多人围观 PK</div></div>
      <div class="sc"><img src="${img('IMG_1473.jpg')}" alt="合影打卡"><div class="sc-tag">限定皮肤合影打卡</div></div>
      <div class="sc"><img src="${img('85eea360f1cfb976e5ad28a3b86ff39a.jpg')}" alt="亲子体验"><div class="sc-tag">亲子家庭体验</div></div>
    </div>
  </div>
  <div class="scene-verify"><b>运营实证：</b>以上均为杭州线下门店真实现场照片（含顾客扫码、对战、围观、合影），非效果图。现场每次「扫码确认」与「对局结束」均写入云端，可按场次追溯；大屏榜单与小游戏端账号互通，成绩实时同步。</div>
  <div class="foot"><span>超级舌阿蜥 · 商业综合体三方联营合作提案</span><span><b>滨德丽文化科技</b>　V2.1</span></div>
</section>`;
rep('现场页重写', /<!-- ============ 7 真实现场画面 ============ -->[\s\S]*?<\/section>/, () => SCENE);

// ---------- 5. 版本号 V2.0 -> V2.1 ----------
s = s.split('V2.0').join('V2.1');

fs.writeFileSync(F, s, 'utf8');
console.log(log.join('\n'));
console.log('\n新文件大小:', fs.statSync(F).size, 'bytes');

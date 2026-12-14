// [v330] 美食相册点亮记录云端回填验收（用户 2026-12-14：清缓存后相册全变黑白）
//   根因：foodEaten 只有上传（save_progress）没有恢复（handleGet 不返回、客户端不合并）。
const fs = require('fs');
const core = fs.readFileSync('runtime/core_runtime.js', 'utf8');
const server = fs.readFileSync('cloudfunctions/account/index.js', 'utf8');
const game = fs.readFileSync('game.js', 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, note) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (note ? ' —— ' + note : '')); }
}

// A. 服务端：get 透出 foodEaten
ok('A1 服务端 sanitizeFoodEaten（布尔键/键名限长/512 上限）', /function sanitizeFoodEaten\(raw\) \{/i.test(server) && /i < keys\.length && i < 512/.test(server) && /k\.length <= 64 && raw\[k\]/.test(server));
ok('A2 handleGet 返回 foodEaten', /foodEaten: sanitizeFoodEaten\(doc\.gameProgress && doc\.gameProgress\.foodEaten\)/.test(server));
ok('A3 空文档分支也带 foodEaten: {}', /potatoBank: 0, totalEarned: 0, jieqiOwned: \[\], foodEaten: \{\}, ledgerVersion: 2 \};/.test(server));
ok('A4 服务端语法不含 Math.random 污染', !/Math\.random/.test(server.slice(server.indexOf('function sanitizeFoodEaten'), server.indexOf('function sanitizeFoodEaten') + 500)));

// B. 客户端：启动回填（并集、只增不减）
ok('B1 initGiftFromCloud 合并 foodEaten（只增不减）', /var feK = String\(feKeys\[feI\] \|\| ''\);\s*\r?\n\s*if \(feK && payload\.foodEaten\[feK\] && !feSet\[feK\]\) \{ feSet\[feK\] = true; feAdded\+\+; \}/.test(core));
ok('B2 回填带 devFreshMode 守卫（沙盒不灌）', /payload\.foodEaten && typeof payload\.foodEaten === 'object' && !Array\.isArray\(payload\.foodEaten\) && !devFreshMode\(\)/.test(core));
ok('B3 回填后持久化本地 FOOD_EATEN_KEY', /wx\.setStorageSync\(FOOD_EATEN_KEY, feSet\)/.test(core));
ok('B4 只在合并到新键时写盘（feAdded > 0）', /if \(feAdded > 0\) \{\s*\r?\n\s*try \{ wx\.setStorageSync\(FOOD_EATEN_KEY, feSet\)/.test(core));
ok('B5 回填位于皮肤合并之后（同一 success 分支）', core.indexOf('autoGrantComboVenueSkin()') < core.indexOf('[food-album] 云端回填美食相册点亮记录'));
ok('B6 保存侧 upload 路径未破坏（grab foodEaten 仍在）', /grab\('foodEaten', foodEatenLoad\(\)\);/.test(core));

// C. 角标
ok('C1 角标 v330', /ctx\.fillText\('v330', 8, h - 8\)/.test(game));

console.log('\n==== v330 结果: ' + pass + ' PASS / ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);

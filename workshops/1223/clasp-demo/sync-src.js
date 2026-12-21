// 把 app/ 裡的正式程式複製到 src/（clasp 推送用的資料夾）
const fs = require('fs');
fs.mkdirSync('src', { recursive: true });
for (const f of fs.readdirSync('src')) fs.rmSync('src/' + f, { recursive: true, force: true });
for (const f of fs.readdirSync('app')) fs.copyFileSync('app/' + f, 'src/' + f);
console.log('已把 app/ 複製到 src/：' + fs.readdirSync('src').join('、'));

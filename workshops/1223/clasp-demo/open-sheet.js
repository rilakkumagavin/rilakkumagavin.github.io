// 讀 .clasp.json，打開 clasp 剛建立的試算表
const fs = require('fs');
const { exec } = require('child_process');
try {
  const cfg = JSON.parse(fs.readFileSync('.clasp.json', 'utf8'));
  const id = Array.isArray(cfg.parentId) ? cfg.parentId[0] : cfg.parentId;
  const url = id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit'
                 : 'https://script.google.com/d/' + cfg.scriptId + '/edit';
  console.log('\n試算表／程式網址：' + url + '\n');
  const cmd = process.platform === 'win32' ? 'start "" "' + url + '"'
            : process.platform === 'darwin' ? 'open "' + url + '"' : 'xdg-open "' + url + '"';
  exec(cmd);
} catch (e) {
  console.log('找不到 .clasp.json，請先完成建立專案步驟。');
}

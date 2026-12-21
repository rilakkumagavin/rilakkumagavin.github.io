#!/bin/bash
cd "$(dirname "$0")"
echo "=============================================="
echo "  公開課系統：clasp 一鍵佈建（Mac）"
echo "=============================================="
if ! command -v node >/dev/null 2>&1; then
  echo "找不到 Node.js，請先安裝 LTS 版本，裝好後再雙擊一次這個檔案。"
  open https://nodejs.org/
  read -p "按 Enter 結束"
  exit 1
fi
echo "[1/5] 安裝 clasp（第一次比較久）..."
npm install --no-fund --no-audit
echo
echo "[2/5] 瀏覽器會打開 Apps Script 設定頁，請把「Google Apps Script API」切成「開啟」。"
open https://script.google.com/home/usersettings
read -p "開好了按 Enter 繼續"
echo
echo "[3/5] 登入 Google（請用學校帳號），瀏覽器按「允許」後回到這裡。"
npx clasp login
echo
if [ ! -f .clasp.json ]; then
  echo "[4/5] 建立新的試算表＋程式專案..."
  mkdir -p src
  npx clasp create-script --type sheets --title "公開課系統實作練習" --rootDir src
else
  echo "[4/5] 已經建立過專案，直接更新程式。"
fi
mkdir -p src && rm -f src/* && cp app/* src/
echo
echo "[5/5] 把 Code.gs 和 Dashboard.html 推送上去..."
npx clasp push -f
node open-sheet.js
echo
echo "完成！重新整理試算表，上方會出現「公開課教學系統」選單。"
read -p "按 Enter 結束"

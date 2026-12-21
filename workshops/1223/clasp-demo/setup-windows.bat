@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==============================================
echo   公開課系統：clasp 一鍵佈建（Windows）
echo ==============================================
where node >nul 2>nul
if errorlevel 1 (
  echo 找不到 Node.js，請先安裝 LTS 版本，裝好後再雙擊一次這個檔案。
  start https://nodejs.org/
  pause
  exit /b 1
)
echo [1/5] 安裝 clasp（第一次比較久）...
call npm install --no-fund --no-audit
echo.
echo [2/5] 瀏覽器會打開 Apps Script 設定頁，請把「Google Apps Script API」切成「開啟」。
start https://script.google.com/home/usersettings
pause
echo.
echo [3/5] 登入 Google（請用學校帳號），瀏覽器按「允許」後回到這裡。
call npx clasp login
echo.
if not exist .clasp.json (
  echo [4/5] 建立新的試算表＋程式專案...
  if not exist src mkdir src
  call npx clasp create-script --type sheets --title "公開課系統實作練習" --rootDir src
) else (
  echo [4/5] 已經建立過專案，直接更新程式。
)
if not exist src mkdir src
del /Q src\* >nul 2>nul
copy /Y app\* src\ >nul
echo.
echo [5/5] 把 Code.gs 和 Dashboard.html 推送上去...
call npx clasp push -f
call node open-sheet.js
echo.
echo 完成！重新整理試算表，上方會出現「公開課教學系統」選單。
pause

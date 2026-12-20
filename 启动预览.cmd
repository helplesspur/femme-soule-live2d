@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  set "PATH=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;%PATH%"
)
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to open this preview.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4826/ to preview.
node.exe serve.mjs
pause

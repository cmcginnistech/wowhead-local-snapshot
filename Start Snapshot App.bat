@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js first: https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\playwright-core (
  echo Installing the browser automation library...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)
set OPEN_BROWSER=1
node src\server.js
echo.
pause

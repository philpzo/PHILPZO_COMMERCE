@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1

title PHILPZO Commerce — One-Click Preview

set "REPO_ROOT=%~dp0"
if "%REPO_ROOT:~-1%"=="\" set "REPO_ROOT=%REPO_ROOT:~0,-1%"
pushd "%REPO_ROOT%" || (
  echo [ERROR] Could not enter repository directory "%REPO_ROOT%".
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH.
  echo Please install Node.js LTS ^>= 22 ^(https://nodejs.org/^) and try again.
  popd
  pause
  exit /b 1
)

where pnpm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] pnpm was not found in PATH.
  echo Enable pnpm with "corepack enable" or install it globally, then try again.
  popd
  pause
  exit /b 1
)

node "%REPO_ROOT%\scripts\dev-launcher.mjs" preview
set "LAUNCH_EXIT=%ERRORLEVEL%"

if not "%LAUNCH_EXIT%"=="0" (
  echo.
  echo [FAILED] One-click preview did not complete. Review errors above.
  popd
  pause
  exit /b %LAUNCH_EXIT%
)

if /I not "%~1"=="--no-open" (
  start "" "http://localhost:3000"
)

echo.
echo Preview is live! Customer Storefront opened at http://localhost:3000
echo   - Vendor Portal:     http://localhost:3001
echo   - Admin Console:     http://localhost:3002
echo   - Operations Portal: http://localhost:3003
echo   - API Swagger Docs:  http://localhost:4000/api/docs
echo.
echo Double-click STOP-PREVIEW.bat (or STOP.bat) when finished.
popd
exit /b 0

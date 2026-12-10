@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1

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

node "%REPO_ROOT%\scripts\dev-launcher.mjs" start
set "LAUNCH_EXIT=%ERRORLEVEL%"

if not "%LAUNCH_EXIT%"=="0" (
  echo.
  echo [FAILED] PHILPZO Commerce startup did not complete. Review errors above.
  popd
  if /I not "%~1"=="--no-prompt" pause
  exit /b %LAUNCH_EXIT%
)

if /I "%~1"=="--no-prompt" (
  popd
  exit /b 0
)

echo.
set "OPEN_CHOICE="
set /p "OPEN_CHOICE=Open Customer Storefront (http://localhost:3000) in your default browser? [Y/N]: "
if /I "%OPEN_CHOICE%"=="Y" (
  start "" "http://localhost:3000"
)

echo.
echo Background servers remain running. Double-click STOP.bat when finished.
popd
pause
exit /b 0

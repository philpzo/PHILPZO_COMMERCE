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
  popd
  pause
  exit /b 1
)

node "%REPO_ROOT%\scripts\dev-launcher.mjs" stop
set "STOP_EXIT=%ERRORLEVEL%"

if /I "%~1"=="--no-prompt" (
  popd
  exit /b %STOP_EXIT%
)

echo.
popd
pause
exit /b %STOP_EXIT%

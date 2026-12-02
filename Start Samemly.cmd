@echo off
setlocal
cd /d "%~dp0"

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Samemly needs Node.js 24 or newer. Install it from https://nodejs.org/download
  pause
  exit /b 1
)

call npx --yes pnpm@11.25.0 install --frozen-lockfile
if errorlevel 1 (
  echo Samemly could not install its dependencies. Check your internet connection and try again.
  pause
  exit /b 1
)

node scripts\start-local.mjs
if errorlevel 1 pause

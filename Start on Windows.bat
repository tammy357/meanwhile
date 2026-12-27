@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed yet. Get it from https://nodejs.org then open this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo First start: fetching the app's parts. This can take a few minutes.
  call npm ci
  if errorlevel 1 ( echo Something went wrong. Copy the text above and send it to Claude. & pause & exit /b 1 )
)
call npm start
if errorlevel 1 ( echo Something went wrong. Copy the text above and send it to Claude. & pause )

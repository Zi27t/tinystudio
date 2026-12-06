@echo off
rem Starts TinyStudio. The first run installs what it needs.
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Installing TinyStudio for the first time...
  call npm install
  call node node_modules\electron\install.js
)
start "" "node_modules\electron\dist\electron.exe" .

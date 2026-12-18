@echo off
rem Double-click to launch TickFocus on Windows. Installs dependencies on first run.
cd /d "%~dp0"
if not exist "node_modules\electron" (
  echo Installing dependencies, first run only...
  call yarn install || (pause & exit /b 1)
)
rem Download the Electron binary if needed (a safety net in case install scripts were skipped).
node node_modules\electron\install.js || (pause & exit /b 1)
rem Start the GUI app detached so this console window closes right away.
start "" "node_modules\electron\dist\electron.exe" .

@echo off
setlocal
cd /d "%~dp0"
echo Leave Universal Library running, but close the game tab while preparing portraits.
echo This renders local PNG extensions for stock and all ready mod profiles.
echo Press Ctrl+C to stop. Run this again to skip completed pictures and resume.
node tools/capture-surface-stills.mjs --all %*
if errorlevel 1 echo Check the message above. This tool requires Brave Browser, npm install, and an up-to-date Universal Library launcher.
pause

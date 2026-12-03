@echo off
setlocal
cd /d "%~dp0"
node tools\abregado-graphics-demo.cjs %*
if errorlevel 1 pause

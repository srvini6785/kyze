@echo off
cd /d "%~dp0"
node src/server.js
if errorlevel 1 pause

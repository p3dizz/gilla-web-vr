@echo off
cd /d "%~dp0"
start "GILLA browser" "http://localhost:8787"
node server.mjs
pause

@echo off
cd /d "%~dp0..\..\balancedlab\BalanceLab-local-codex\balancelab" || exit /b 1
echo Open http://127.0.0.1:5173 and set the Live robot URL to ws://192.168.4.1:81/
call npm.cmd run dev -- --strictPort
pause

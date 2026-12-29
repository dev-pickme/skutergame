@echo off
setlocal
cd /d "%~dp0"
title Skuterran
where node.exe >nul 2>&1
if errorlevel 1 (
    echo Pasang Node.js LTS, lalu buka kembali file ini.
    pause
    exit /b 1
)
if not exist "node_modules\esbuild\package.json" (
    call npm.cmd ci
    if errorlevel 1 (
        pause
        exit /b 1
    )
)
echo Buka http://127.0.0.1:5187/admin di browser. Biarkan jendela ini tetap terbuka.
echo Jika port 5187 sudah digunakan oleh game, gunakan tab game yang sudah ada.
node.exe server.mjs
if errorlevel 1 pause

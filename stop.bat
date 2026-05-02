@echo off
title Stop Dispatch Center
echo =======================================
echo     Stopping Dispatch Center 
echo =======================================
echo.
echo Searching for Dispatch Center Server running on port 8000...

for /f "tokens=5" %%a in ('netstat -aon ^| find ":8000" ^| find "LISTENING"') do (
    echo Terminating Process ID: %%a
    taskkill /f /pid %%a >nul 2>&1
    echo.
    echo Server successfully stopped!
    goto :end
)

echo No active Dispatch Center Server found! It might already be stopped!

:end
echo.
pause

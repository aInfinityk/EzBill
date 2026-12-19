@echo off
setlocal

set "FORCE_SETUP=0"
if /I "%~1"=="--setup" set "FORCE_SETUP=1"

echo =======================================
echo     Starting EzBill
echo =======================================

echo Checking Python virtual environment...
if not exist "backend\venv\Scripts\python.exe" (
    echo Creating python virtual environment...
    python -m venv backend\venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment. Ensure Python 3.11+ is on PATH.
        exit /b 1
    )
)

call backend\venv\Scripts\activate.bat

set "NEED_PIP=0"
if "%FORCE_SETUP%"=="1" (
    set "NEED_PIP=1"
) else (
    python -c "import fastapi, pymupdf, uvicorn" >nul 2>&1
    if errorlevel 1 set "NEED_PIP=1"
)

if "%NEED_PIP%"=="1" (
    echo Installing Python dependencies...
    pip install -q -r backend\requirements.txt
    if errorlevel 1 (
        echo [ERROR] Failed to install Python dependencies.
        exit /b 1
    )
)

if "%FORCE_SETUP%"=="1" (
    echo Installing frontend dependencies...
    pushd frontend
    call npm install
    if errorlevel 1 (
        popd
        exit /b 1
    )
    popd
) else if not exist "frontend\node_modules" (
    echo Installing frontend dependencies...
    pushd frontend
    call npm install
    if errorlevel 1 (
        popd
        exit /b 1
    )
    popd
)

if "%FORCE_SETUP%"=="1" (
    echo Building Frontend Interface...
    pushd frontend
    call npm run build
    if errorlevel 1 (
        popd
        exit /b 1
    )
    popd
) else if not exist "frontend\dist\index.html" (
    echo Building Frontend Interface...
    pushd frontend
    call npm run build
    if errorlevel 1 (
        popd
        exit /b 1
    )
    popd
)

echo Starting Server...
start "" http://127.0.0.1:8000
pushd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
popd

pause

@echo off
echo =======================================
echo     Starting Tally Bill Sender 
echo =======================================

echo Checking Python virtual environment...
IF NOT EXIST "backend\venv" (
    echo Creating python virtual environment...
    python -m venv backend\venv
)

call backend\venv\Scripts\activate
echo Installing Python dependencies...
pip install -q -r backend\requirements.txt

echo Checking Frontend dependencies...
IF NOT EXIST "frontend\node_modules" (
    echo Installing frontend dependencies...
    cd frontend
    call npm install
    cd ..
)

echo Building Frontend Interface...
cd frontend
call npm run build
cd ..

echo Starting Server...
start http://127.0.0.1:8000
cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000

pause

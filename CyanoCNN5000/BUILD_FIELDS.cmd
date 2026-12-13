@echo off
setlocal
cd /d "%~dp0"
set "PY=..\.venv\Scripts\python.exe"
if not exist generated mkdir generated
cd generated
if exist CyanoFields5000 (
 echo Output exists already. Move the generated folder to keep your previous files.
 pause
 exit /b 1
)
set OPENBLAS_NUM_THREADS=1
if exist "..\%PY%" (
  "..\%PY%" "..\simulate.py"
) else (
  py -3.11 "..\simulate.py"
)
if errorlevel 1 echo See README.txt for setup.
pause

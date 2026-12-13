@echo off
setlocal
cd /d "%~dp0"
set OPENBLAS_NUM_THREADS=1
set "PY=..\.venv\Scripts\python.exe"
if exist "%PY%" (
  "%PY%" pair_cnn.py
) else (
  py -3.11 pair_cnn.py
)
if errorlevel 1 echo Check that Python 3.11, NumPy and Pillow are installed. See README.txt.
pause

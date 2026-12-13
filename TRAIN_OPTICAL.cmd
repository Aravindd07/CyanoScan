@echo off
cd /d "%~dp0"
set OPENBLAS_NUM_THREADS=1
".venv\Scripts\python.exe" backend\response_benchmark.py
pause

# Sequential CyanoScan training pipeline for Windows PowerShell (run from repo root)
$ErrorActionPreference = "Stop"

python backend/scripts/generate_synthetic_data.py --num-pairs 5000 --out-dir backend/data/synthetic_dataset
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

python backend/scripts/train_detector.py --data backend/data/synthetic_dataset/data.yaml --epochs 100 --imgsz 640
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

python backend/scripts/train_classifiers.py --dataset-dir backend/data/synthetic_dataset --arch mobilenet_v3_small --epochs 40
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Trained models ready inside backend/models/:"
Get-ChildItem backend/models/

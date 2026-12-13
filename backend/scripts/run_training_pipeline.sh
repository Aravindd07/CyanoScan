#!/usr/bin/env bash
set -euo pipefail

# Sequential CyanoScan training pipeline (run from repo root)
python backend/scripts/generate_synthetic_data.py --num-pairs 5000 --out-dir backend/data/synthetic_dataset
python backend/scripts/train_detector.py --data backend/data/synthetic_dataset/data.yaml --epochs 100 --imgsz 640
python backend/scripts/train_classifiers.py --dataset-dir backend/data/synthetic_dataset --arch mobilenet_v3_small --epochs 40

echo "Trained models ready inside backend/models/:"
ls -lh backend/models/

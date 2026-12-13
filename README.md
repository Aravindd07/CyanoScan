# CyanoScan

**First place · VisionSpark Ideathon 2026 · DSATM class project**

CyanoScan compares two views of a water sample and flags particles whose appearance changes. It lets an operator inspect each match, compare two model outputs and review disagreements. The team built this software prototype to explore a possible optical screen for gas-vesicle-bearing cyanobacteria.

**Scope** — Our demo uses synthetic particles. A flag describes an optical pattern. Species, gas-vesicle collapse, toxin levels and water safety cannot be established from these scores. No physical pressure device is controlled by this software.

| Before the simulated pulse | After the simulated pulse |
| --- | --- |
| ![Simulated particle field before](CyanoCNN5000/Chamber_Bench/sim_05001_pre.jpg) | ![Simulated particle field after](CyanoCNN5000/Chamber_Bench/sim_05001_post.jpg) |

## Run the demo

1. On Windows, install Python 3.11 with the Python launcher. Extract the repository and double-click **START.cmd**. The first run creates a virtual environment and installs dependencies, including PyTorch. The compiled dashboard is included.
2. Open [the local dashboard](http://127.0.0.1:8000/). Under **Chamber Bench Upload**, choose **Image Upload**.
3. In `CyanoCNN5000/Chamber_Bench`, choose `sim_05001_pre.jpg` first and `sim_05001_post.jpg` second. Click **Analyze Image Pair**. For video mode use the two `test_*_pulse.mp4` clips at the project root.
4. Inspect the primary model name, **Paired CNN** coverage and the two scores per matched particle. Select **Show disagreements only** when available. Click a crop to inspect it at its saved size.

On macOS or Linux, use Python 3.11 from the repository root.

```sh
python3.11 -m venv .venv
. .venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m uvicorn server:app --app-dir backend --host 127.0.0.1 --port 8000
```

## What happens to a pair

- **Locate and match.** The backend fits each image onto a 512 × 384 canvas. For videos it compares a frame near the end of the first clip with an early frame in the second. YOLOv8n locates candidates. SciPy provides a fallback detector. Hungarian assignment pairs candidates by distance and box overlap. Camera movement, mismatched samples and exposure changes can produce misleading matches.
- **Primary classifier.** XGBoost receives relative changes in brightness and contrast plus changes in area and vertical position. The middle score band, 0.40–0.60, is uncertain. If XGBoost cannot load, the interface identifies the legacy CNN or heuristic fallback. The displayed vertical shift is in pixels.
- **Independent check.** The NumPy CNN reads `CyanoCNN5000/models/pair_cnn.npz`. Both crops share one window anchored on the original particle, so movement remains visible. It compares before, after and difference channels. A response score of 0.5 or above gives a response label. The table shows the selected class score. A disagreement prompts review and never changes the primary label. A missing crop, missing model or uncertain primary result does not count as agreement.
- **Storage.** FastAPI stores runs in SQLite under `backend/data` and saves uploaded files locally. Station telemetry and the 72-hour outlook are simulated. Station records and upload history are separate. The older `/bench` route shows tracking measurements. Use the main dashboard for the CNN comparison.

## Paired CNN evaluation

The included [training report](CyanoCNN5000/models/pair_cnn.json) covers one 96 × 96 target crop pair per independent simulated scene. Training used 3,500 pairs, validation used 750 and testing used 750. Each split is balanced.

| Held-out synthetic test | Result |
| --- | ---: |
| Correct | 744 / 750 |
| Accuracy | 99.2% |
| Precision | 99.73% |
| Recall | 98.67% |
| False positives / missed responses | 1 / 5 |

The benchmark uses known target crops from one generator. These figures do **not** measure end-to-end detection, matching, XGBoost, real water samples or generalization to another camera. The simulator is an engineering test. Independent image pairs and reference measurements are still needed.

To reproduce training, open `CyanoCNN5000`, run `BUILD_FIELDS.cmd`, then `TRAIN.cmd`. Generation requires about 700 MB. Training reuses an existing local crop dataset if present, otherwise it reads the generated set. Save a copy of `models/pair_cnn.*` first if you want to retain the current benchmark. Restart the server after retraining.

## Configuration

The secondary model runs locally by default. To disable it, copy `.env.example` to `.env`, set `CYANO_PAIR_CNN=0` and restart. Check [runtime status](http://127.0.0.1:8000/api/v1/system/hardware) for model availability. A scored upload returns `pair_cnn_status` and per-particle `pair_cnn_score`, `pair_cnn_label` and `model_comparison`.

Summaries default to local text. For optional Groq summaries, install `backend/requirements-groq.txt` with pip in the active environment and set `CYANO_ENABLE_GROQ=1` and a fresh `GROQ_API_KEY` in your private `.env`. The request sends only aggregate counts. The summary badge identifies Groq or local fallback. Keep the app on localhost. Never commit private configuration, uploaded recordings or backups.

## Development

The dashboard uses React, TypeScript, Tailwind and Vite. The API uses FastAPI, SQLite, NumPy, SciPy, Pillow, OpenCV, PyTorch, Ultralytics, XGBoost and ONNX Runtime. Serve the bundled dashboard through FastAPI. To rebuild after editing the React source, use `npm ci` and `npm run build` from the root.

```sh
python -m pip install -r backend/requirements-test.txt
python -m unittest discover -s backend -p "test_*.py"
```

See [model notes](backend/models/README.md) for artifact provenance. The included third-party software, weights and fonts remain subject to their respective terms.

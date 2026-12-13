# Model inventory

| Artifact | Role |
| --- | --- |
| yolov8n_cyanoscan.pt | Particle detection on synthetic fields. Local Windows paths in training metadata were anonymized in the public copy. Tensor data is unchanged. |
| xgb_signature.json | Primary response classifier. The four inputs are brightness and contrast deltas, area difference and vertical pixel displacement. |
| cnn_6ch_cyanoscan.onnx | Original paired classifier used as a fallback when available. |
| cnn_6ch_cyanoscan.pt | Original training checkpoint retained for reference. |
| ../../CyanoCNN5000/models/pair_cnn.npz | Secondary NumPy CNN used for comparison. |
| cnn_classifier.onnx, xgb_classifier.json, optical_pairs.npz | Separate experiments, outside the default prediction path. |

The JSON training metrics describe distinct experiments. The 99.2% synthetic crop result applies only to the NumPy model. The legacy scripts under backend/scripts use their own data formats and may produce differently named outputs. They do not reproduce the shipped detector or primary classifier. Only load trusted model files.

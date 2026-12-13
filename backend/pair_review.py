"""Optional second opinion for matched particles. No primary labels are overwritten."""
import logging
import os
from pathlib import Path
import sys
import numpy as np
from PIL import Image

log = logging.getLogger(__name__)
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.append(str(ROOT))
try:
    from CyanoCNN5000 import pair_cnn
except ImportError:
    pair_cnn = None

def status():
    if os.getenv("CYANO_PAIR_CNN", "1").lower() in ("0", "false", "off"):
        return "disabled"
    if pair_cnn is None or not pair_cnn.WEIGHTS.is_file():
        return "unavailable"
    return "installed"

def windows(frames, before, after):
    # Map the square field in the training generator onto the padded analysis canvas.
    # The original 96x96 crops were anchored eight pixels below the initial target.
    a, b = frames
    h, w = a.shape
    side = min(w,h) * 96 / 640
    left = round(before["x"] - side/2)
    top = round(before["y"] - side*40/96)
    box = (left, top, left+round(side), top+round(side))
    if not (left <= after["x"] < box[2] and top <= after["y"] < box[3]):
        return None
    if left < 0 or top < 0 or box[2] > w or box[3] > h:
        return None
    return tuple(np.asarray(Image.fromarray(im).crop(box).resize((96,96),Image.Resampling.BILINEAR))
                 for im in (a,b))

def compare(rows, matches, pre, post):
    state = status()
    for row in rows:
        row.update(pair_cnn_score=None, pair_cnn_label=None, model_comparison="unavailable")
    if state != "installed":
        return state
    if not rows:
        return "no_matches"
    try:
        batch, indexes = [], []
        for i, (p,q) in enumerate(matches):
            pair = windows((pre,post),p,q)
            if pair is not None:
                batch.append(pair)
                indexes.append(i)
        if not batch:
            return "no_valid_crops"
        scores = pair_cnn.predict(batch)
        if len(scores)!=len(indexes) or not np.all(np.isfinite(scores)):
            raise ValueError("Invalid paired CNN output")
        for idx, score in zip(indexes, scores):
            label = "responsive" if score >= .5 else "non_responsive"
            primary = rows[idx]["class"]
            verdict = "uncertain" if primary == "uncertain" else (
                "agree" if (primary == "cyano_gas_vesicle") == (label == "responsive") else "review")
            rows[idx].update(pair_cnn_score=round(float(score),6),pair_cnn_label=label,model_comparison=verdict)
        return "active"
    except Exception:
        log.exception("Paired CNN unavailable; preserving the original analysis")
        return "error"

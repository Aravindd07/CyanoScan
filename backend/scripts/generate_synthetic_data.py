"""Generate 5,000 synthetic pre-pulse / post-pulse frame pairs for CyanoScan.

Simulates clear optical flow-tube liquid backgrounds (noise, blur, turbidity clouds,
and light flicker) containing two particle populations:
  0: cyano_gas_vesicle — bright refractive vesicles pre-pulse; collapses post-pulse
     with sharply reduced brightness/contrast and downward sinking displacement.
  1: non_responsive    — harmless green algae and mineral silt unchanged by the pulse.

Outputs:
  - Ultralytics YOLO format (`images/{train,val,test}`, `labels/{train,val,test}`, `data.yaml`)
  - Paired 96x96 RGB crops + measured signature features (`crops/`, `crops_manifest.csv`)
    for the dual XGBoost + 6-channel CNN secondary classifiers.
"""
from __future__ import annotations

import argparse
import csv
import math
import os
import random
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
import cv2
import numpy as np

IMG_SIZE = 640
CROP_SIZE = 96
CLASS_NAMES = ["cyano_gas_vesicle", "non_responsive"]


def _make_liquid_background(rng: np.random.Generator, size: int = IMG_SIZE) -> np.ndarray:
    """Create a realistic backlit aquatic flow-tube background with turbidity & gradient."""
    # Base subtle green-teal backlit water tone (BGR)
    base_b = rng.uniform(28.0, 46.0)
    base_g = rng.uniform(44.0, 66.0)
    base_r = rng.uniform(22.0, 38.0)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    # Optical tube radial/horizontal illumination gradient
    cx = size * rng.uniform(0.42, 0.58)
    cy = size * rng.uniform(0.42, 0.58)
    dist = np.sqrt(((xx - cx) / size) ** 2 + ((yy - cy) / size) ** 2)
    vignette = np.clip(1.12 - 0.42 * dist, 0.72, 1.15)

    # Low-frequency turbidity cloud field
    small = rng.normal(0.0, 1.0, (24, 24)).astype(np.float32)
    turbidity = cv2.resize(small, (size, size), interpolation=cv2.INTER_CUBIC)
    turbidity = cv2.GaussianBlur(turbidity, (31, 31), 0) * rng.uniform(4.0, 11.0)

    bg = np.zeros((size, size, 3), dtype=np.float32)
    bg[:, :, 0] = base_b * vignette + turbidity * 0.75
    bg[:, :, 1] = base_g * vignette + turbidity * 1.05
    bg[:, :, 2] = base_r * vignette + turbidity * 0.65

    # Fine suspended micro-specks
    num_specks = int(rng.integers(35, 110))
    sx = rng.integers(0, size, num_specks)
    sy = rng.integers(0, size, num_specks)
    speck_delta = rng.uniform(8.0, 22.0, num_specks)
    for x, y, d in zip(sx, sy, speck_delta):
        cv2.circle(bg, (int(x), int(y)), int(rng.integers(1, 3)), (float(base_b + d), float(base_g + d), float(base_r + d)), -1)

    return np.clip(bg, 0, 255)


def _apply_camera_effects(
    img: np.ndarray,
    rng: np.random.Generator,
    flicker_gain: float,
    flicker_bias: float,
) -> np.ndarray:
    """Apply LED light flicker, optical defocus blur, and CMOS sensor noise."""
    out = img.astype(np.float32) * flicker_gain + flicker_bias
    blur_k = int(rng.choice([1, 3, 3, 5]))
    if blur_k > 1:
        out = cv2.GaussianBlur(out, (blur_k, blur_k), rng.uniform(0.4, 1.15))
    noise_sigma = rng.uniform(2.5, 6.5)
    out += rng.normal(0.0, noise_sigma, out.shape).astype(np.float32)
    return np.clip(out, 0, 255).astype(np.uint8)


def _draw_particle_patch(
    rng: np.random.Generator,
    py_rng: random.Random,
    pclass: int,
    morphology: str,
    scale_r: float,
    collapsed: bool,
    area_scale: float = 1.0,
) -> tuple[np.ndarray, np.ndarray]:
    """Render a particle RGBA patch + binary alpha mask in BGR space."""
    patch_sz = int(max(44, round(scale_r * 4.2)))
    if patch_sz % 2 == 1:
        patch_sz += 1
    center = patch_sz // 2
    bgr = np.zeros((patch_sz, patch_sz, 3), dtype=np.float32)
    alpha = np.zeros((patch_sz, patch_sz), dtype=np.float32)

    if pclass == 0:
        # cyano_gas_vesicle: Microcystis grape-cluster OR Dolichospermum filament
        if collapsed:
            body_col = (
                py_rng.uniform(42, 68),
                py_rng.uniform(92, 132),
                py_rng.uniform(32, 56),
            )
            vesicle_col = (
                py_rng.uniform(36, 58),
                py_rng.uniform(74, 108),
                py_rng.uniform(28, 46),
            )
            rim_boost = 0.72
        else:
            body_col = (
                py_rng.uniform(108, 152),
                py_rng.uniform(195, 242),
                py_rng.uniform(98, 142),
            )
            vesicle_col = (
                py_rng.uniform(210, 246),
                py_rng.uniform(235, 255),
                py_rng.uniform(210, 245),
            )
            rim_boost = 1.0

        r_eff = scale_r * math.sqrt(area_scale)
        if morphology == "filament":
            n_cells = py_rng.randint(6, 10)
            theta = py_rng.uniform(-0.45, 0.45)
            phase = py_rng.uniform(0, 3.14)
            for k in range(n_cells):
                t = (k - (n_cells - 1) / 2.0) * (r_eff * 0.42)
                ox = int(round(center + t * math.cos(theta)))
                oy = int(round(center + t * math.sin(theta) + math.sin(k * 0.9 + phase) * 2.5))
                cr = max(3, int(round(r_eff * py_rng.uniform(0.24, 0.34))))
                cv2.circle(bgr, (ox, oy), cr, body_col, -1, lineType=cv2.LINE_AA)
                cv2.circle(alpha, (ox, oy), cr, 1.0, -1, lineType=cv2.LINE_AA)
                vr = max(1, int(round(cr * (0.28 if collapsed else 0.56))))
                cv2.circle(bgr, (ox, oy), vr, vesicle_col, -1, lineType=cv2.LINE_AA)
        else:
            n_cells = py_rng.randint(8, 15)
            for _ in range(n_cells):
                ang = py_rng.uniform(0, 2 * math.pi)
                rad = py_rng.uniform(0.0, r_eff * 0.68)
                ox = int(round(center + math.cos(ang) * rad))
                oy = int(round(center + math.sin(ang) * rad * 0.9))
                cr = max(3, int(round(r_eff * py_rng.uniform(0.24, 0.38))))
                cv2.circle(bgr, (ox, oy), cr, body_col, -1, lineType=cv2.LINE_AA)
                cv2.circle(alpha, (ox, oy), cr, 1.0, -1, lineType=cv2.LINE_AA)
                vr = max(1, int(round(cr * (0.22 if collapsed else 0.54))))
                cv2.circle(bgr, (ox, oy), vr, vesicle_col, -1, lineType=cv2.LINE_AA)
        bgr *= rim_boost
    else:
        # non_responsive: harmless green algae (Scenedesmus/Chlorella) or mineral silt
        if morphology == "silt":
            col = (
                py_rng.uniform(96, 138),
                py_rng.uniform(102, 142),
                py_rng.uniform(104, 146),
            )
            n_pts = py_rng.randint(5, 8)
            pts = []
            for k in range(n_pts):
                ang = (k / n_pts) * 2 * math.pi + py_rng.uniform(-0.2, 0.2)
                rr = scale_r * py_rng.uniform(0.55, 0.95)
                pts.append([int(round(center + math.cos(ang) * rr)), int(round(center + math.sin(ang) * rr))])
            poly = np.array(pts, dtype=np.int32)
            cv2.fillPoly(bgr, [poly], col, lineType=cv2.LINE_AA)
            cv2.fillPoly(alpha, [poly], 1.0, lineType=cv2.LINE_AA)
        else:
            col = (
                py_rng.uniform(76, 110),
                py_rng.uniform(128, 168),
                py_rng.uniform(68, 98),
            )
            ax1 = max(4, int(round(scale_r * py_rng.uniform(0.65, 0.95))))
            ax2 = max(3, int(round(scale_r * py_rng.uniform(0.40, 0.70))))
            ang = py_rng.uniform(0, 180)
            cv2.ellipse(bgr, (center, center), (ax1, ax2), ang, 0, 360, col, -1, lineType=cv2.LINE_AA)
            cv2.ellipse(alpha, (center, center), (ax1, ax2), ang, 0, 360, 1.0, -1, lineType=cv2.LINE_AA)

    alpha = cv2.GaussianBlur(alpha, (3, 3), 0.7)
    # Add subtle per-cell texture
    tex = rng.normal(0.0, 5.0, bgr.shape).astype(np.float32)
    bgr = np.clip(bgr + tex, 0, 255)
    return bgr, alpha


def _composite_patch(canvas: np.ndarray, patch: np.ndarray, alpha: np.ndarray, cx: int, cy: int) -> tuple[int, int, int, int] | None:
    """Alpha-blend patch onto canvas and return tight pixel bbox [x, y, w, h]."""
    ph, pw = patch.shape[:2]
    x0 = cx - pw // 2
    y0 = cy - ph // 2
    x1 = x0 + pw
    y1 = y0 + ph

    cx0, cy0 = max(0, x0), max(0, y0)
    cx1, cy1 = min(IMG_SIZE, x1), min(IMG_SIZE, y1)
    if cx1 <= cx0 or cy1 <= cy0:
        return None

    px0, py0 = cx0 - x0, cy0 - y0
    px1, py1 = px0 + (cx1 - cx0), py0 + (cy1 - cy0)
    a = alpha[py0:py1, px0:px1, None]
    roi = canvas[cy0:cy1, cx0:cx1]
    canvas[cy0:cy1, cx0:cx1] = roi * (1.0 - a) + patch[py0:py1, px0:px1] * a

    ys, xs = np.nonzero(alpha[py0:py1, px0:px1] > 0.15)
    if len(xs) == 0:
        return None
    bx0 = int(cx0 + xs.min())
    by0 = int(cy0 + ys.min())
    bw = max(4, int(xs.max() - xs.min() + 1))
    bh = max(4, int(ys.max() - ys.min() + 1))
    return bx0, by0, bw, bh


def _extract_paired_crop(
    pre_img: np.ndarray,
    post_img: np.ndarray,
    pre_box: tuple[int, int, int, int],
) -> tuple[np.ndarray, np.ndarray]:
    """Extract fixed-anchor RGB ROI pair covering both pre and post sinking span."""
    bx, by, bw, bh = pre_box
    cx = bx + bw // 2
    # Anchor slightly below pre-center so downward sinking remains visible in the ROI
    cy = by + bh // 2 + 8
    half = max(32, int(max(bw, bh) * 1.15))

    x0 = max(0, min(IMG_SIZE - 2 * half, cx - half))
    y0 = max(0, min(IMG_SIZE - 2 * half, cy - half))
    x1 = min(IMG_SIZE, x0 + 2 * half)
    y1 = min(IMG_SIZE, y0 + 2 * half)

    pre_crop = cv2.resize(pre_img[y0:y1, x0:x1], (CROP_SIZE, CROP_SIZE), interpolation=cv2.INTER_AREA)
    post_crop = cv2.resize(post_img[y0:y1, x0:x1], (CROP_SIZE, CROP_SIZE), interpolation=cv2.INTER_AREA)
    return pre_crop, post_crop


def _measure_patch_stats(frame: np.ndarray, box: tuple[int, int, int, int]) -> tuple[float, float, float]:
    bx, by, bw, bh = box
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY).astype(np.float32)
    patch = gray[by : by + bh, bx : bx + bw]
    y_bg0, y_bg1 = max(0, by - 12), min(IMG_SIZE, by + bh + 12)
    x_bg0, x_bg1 = max(0, bx - 12), min(IMG_SIZE, bx + bw + 12)
    local_bg = float(np.median(gray[y_bg0:y_bg1, x_bg0:x_bg1])) + 1e-5
    brightness = float(patch.mean() / local_bg)
    contrast = float(np.abs(patch - local_bg).mean() / local_bg)
    area = float(bw * bh)
    return brightness, contrast, area


def _generate_single_pair(task: tuple[int, str, str, int]) -> list[dict]:
    pair_idx, split, out_dir_str, base_seed = task
    out_dir = Path(out_dir_str)
    seed = base_seed + pair_idx * 101
    rng = np.random.default_rng(seed)
    py_rng = random.Random(seed)

    pre_canvas = _make_liquid_background(rng, IMG_SIZE)
    post_canvas = pre_canvas.copy()

    n_particles = py_rng.randint(6, 16)
    n_cyano = py_rng.randint(2, max(2, n_particles // 2))

    # Track occupied anchors to avoid heavy overlap
    placed: list[tuple[int, int, float]] = []
    pre_labels: list[str] = []
    post_labels: list[str] = []
    records: list[dict] = []

    for pid in range(n_particles):
        pclass = 0 if pid < n_cyano else 1
        morphology = (
            py_rng.choice(["colony", "colony", "filament"])
            if pclass == 0
            else py_rng.choice(["algae", "silt"])
        )
        scale_r = py_rng.uniform(11.0, 23.0)

        cx, cy = 0, 0
        for _ in range(25):
            tx = py_rng.randint(36, IMG_SIZE - 36)
            ty = py_rng.randint(34, IMG_SIZE - 64)
            if all(math.hypot(tx - px, ty - py) > (scale_r + pr + 12) for px, py, pr in placed):
                cx, cy = tx, ty
                break
        else:
            continue
        placed.append((cx, cy, scale_r))

        # Render pre-pulse patch (identical seed/shape structure for paired fidelity)
        state_seed = seed + pid * 17
        pre_patch, pre_alpha = _draw_particle_patch(
            np.random.default_rng(state_seed),
            random.Random(state_seed),
            pclass=pclass,
            morphology=morphology,
            scale_r=scale_r,
            collapsed=False,
            area_scale=1.0,
        )
        pre_box = _composite_patch(pre_canvas, pre_patch, pre_alpha, cx, cy)
        if pre_box is None:
            continue

        if pclass == 0:
            # Pressure pulse collapses gas vesicles: drop brightness/contrast + downward sink
            area_scale = py_rng.uniform(0.86, 0.96)
            sink_dy = py_rng.randint(9, 24)
            drift_dx = py_rng.randint(-2, 2)
            post_patch, post_alpha = _draw_particle_patch(
                np.random.default_rng(state_seed),
                random.Random(state_seed),
                pclass=0,
                morphology=morphology,
                scale_r=scale_r,
                collapsed=True,
                area_scale=area_scale,
            )
            post_cx, post_cy = cx + drift_dx, min(IMG_SIZE - 24, cy + sink_dy)
        else:
            # Non-responder: unchanged intensity/contrast, tiny Brownian jitter only
            sink_dy = py_rng.randint(-1, 1)
            drift_dx = py_rng.randint(-1, 1)
            post_patch, post_alpha = pre_patch, pre_alpha
            post_cx, post_cy = cx + drift_dx, cy + sink_dy

        post_box = _composite_patch(post_canvas, post_patch, post_alpha, post_cx, post_cy)
        if post_box is None:
            continue

        for box, bucket in ((pre_box, pre_labels), (post_box, post_labels)):
            bx, by, bw, bh = box
            xc = (bx + bw / 2.0) / IMG_SIZE
            yc = (by + bh / 2.0) / IMG_SIZE
            wn = bw / IMG_SIZE
            hn = bh / IMG_SIZE
            bucket.append(f"{pclass} {xc:.6f} {yc:.6f} {wn:.6f} {hn:.6f}")

        records.append(
            {
                "pid": pid,
                "pclass": pclass,
                "pre_box": pre_box,
                "post_box": post_box,
                "sink_dy": sink_dy,
            }
        )

    # Apply independent camera noise, blur, and LED light flicker to pre and post frames
    pre_uint8 = _apply_camera_effects(
        pre_canvas,
        rng,
        flicker_gain=float(rng.uniform(0.95, 1.05)),
        flicker_bias=float(rng.uniform(-4.0, 4.0)),
    )
    post_uint8 = _apply_camera_effects(
        post_canvas,
        rng,
        flicker_gain=float(rng.uniform(0.93, 1.05)),
        flicker_bias=float(rng.uniform(-5.0, 5.0)),
    )

    stem = f"pair_{pair_idx:05d}"
    pre_img_path = out_dir / "images" / split / f"{stem}_pre.jpg"
    post_img_path = out_dir / "images" / split / f"{stem}_post.jpg"
    cv2.imwrite(str(pre_img_path), pre_uint8, [cv2.IMWRITE_JPEG_QUALITY, 94])
    cv2.imwrite(str(post_img_path), post_uint8, [cv2.IMWRITE_JPEG_QUALITY, 94])

    (out_dir / "labels" / split / f"{stem}_pre.txt").write_text("\n".join(pre_labels), encoding="utf-8")
    (out_dir / "labels" / split / f"{stem}_post.txt").write_text("\n".join(post_labels), encoding="utf-8")

    manifest_rows: list[dict] = []
    # Sample up to 6 particles per pair for secondary classifier crops to keep crop count balanced & fast
    for rec in records[:6]:
        pid = rec["pid"]
        pre_crop, post_crop = _extract_paired_crop(pre_uint8, post_uint8, rec["pre_box"])
        pre_rel = f"crops/{split}/{stem}_p{pid:02d}_pre.png"
        post_rel = f"crops/{split}/{stem}_p{pid:02d}_post.png"
        cv2.imwrite(str(out_dir / pre_rel), pre_crop)
        cv2.imwrite(str(out_dir / post_rel), post_crop)

        b0, c0, a0 = _measure_patch_stats(pre_uint8, rec["pre_box"])
        b1, c1, a1 = _measure_patch_stats(post_uint8, rec["post_box"])
        # Assume 2.0 s effective pre->post measurement window (6 fps over pulse)
        dt_sec = 2.0
        manifest_rows.append(
            {
                "split": split,
                "pair_id": stem,
                "particle_id": f"{stem}_p{pid:02d}",
                "label": rec["pclass"],
                "class_name": CLASS_NAMES[rec["pclass"]],
                "pre_crop": pre_rel,
                "post_crop": post_rel,
                "brightness_delta": round((b1 - b0) / max(b0, 1e-5), 5),
                "contrast_delta": round((c1 - c0) / max(c0, 1e-5), 5),
                "area_change": round((a1 - a0) / max(a0, 1e-5), 5),
                "vertical_velocity": round(float(rec["sink_dy"]) / dt_sec, 4),
            }
        )
    return manifest_rows


def generate_dataset(out_dir: Path, num_pairs: int = 5000, seed: int = 42, workers: int = 4) -> Path:
    for split in ("train", "val", "test"):
        (out_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (out_dir / "labels" / split).mkdir(parents=True, exist_ok=True)
        (out_dir / "crops" / split).mkdir(parents=True, exist_ok=True)

    # 70 / 15 / 15 split
    n_train = int(round(num_pairs * 0.70))
    n_val = int(round(num_pairs * 0.15))
    splits = (
        ["train"] * n_train
        + ["val"] * n_val
        + ["test"] * max(0, num_pairs - n_train - n_val)
    )
    random.Random(seed).shuffle(splits)

    tasks = [(i, splits[i], str(out_dir), seed) for i in range(num_pairs)]
    manifest: list[dict] = []

    if workers > 1 and num_pairs >= 20:
        with ProcessPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(_generate_single_pair, t) for t in tasks]
            for done, fut in enumerate(as_completed(futures), 1):
                manifest.extend(fut.result())
                if done % 250 == 0 or done == num_pairs:
                    print(f"[generate_synthetic_data] Generated {done}/{num_pairs} pairs", flush=True)
    else:
        for done, t in enumerate(tasks, 1):
            manifest.extend(_generate_single_pair(t))
            if done % 250 == 0 or done == num_pairs:
                print(f"[generate_synthetic_data] Generated {done}/{num_pairs} pairs", flush=True)

    manifest_path = out_dir / "crops_manifest.csv"
    fieldnames = [
        "split",
        "pair_id",
        "particle_id",
        "label",
        "class_name",
        "pre_crop",
        "post_crop",
        "brightness_delta",
        "contrast_delta",
        "area_change",
        "vertical_velocity",
    ]
    with manifest_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(manifest)

    data_yaml = out_dir / "data.yaml"
    data_yaml.write_text(
        "\n".join(
            [
                f"path: {out_dir.resolve().as_posix()}",
                "train: images/train",
                "val: images/val",
                "test: images/test",
                f"nc: {len(CLASS_NAMES)}",
                f"names: {CLASS_NAMES}",
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    print(
        f"[generate_synthetic_data] Done: {num_pairs} pairs ({len(manifest)} paired crops) -> {out_dir}",
        flush=True,
    )
    return data_yaml


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate synthetic CyanoScan pre/post pulse dataset")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data" / "synthetic_dataset",
        help="Destination dataset directory",
    )
    parser.add_argument("--num-pairs", type=int, default=5000, help="Number of pre/post frame pairs")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic RNG seed")
    parser.add_argument(
        "--workers",
        type=int,
        default=min(8, os.cpu_count() or 4),
        help="Worker processes for rendering",
    )
    args = parser.parse_args()
    generate_dataset(args.out_dir, num_pairs=args.num_pairs, seed=args.seed, workers=args.workers)


if __name__ == "__main__":
    main()

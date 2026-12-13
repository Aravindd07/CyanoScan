"""Optical particle tracking and CUDA-accelerated YOLOv8/PyTorch CNN vision pipeline."""
import logging
import pair_review
import os
import shutil
import subprocess
import threading
import time
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist

logger = logging.getLogger("cyanoscan.optics")

FPS = 6
MAX_SECONDS = 20

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
except ImportError:  # pragma: no cover - optional fallback if torch absent
    torch = None
    nn = None
    F = None

_BACKEND_DIR = Path(__file__).resolve().parent
MODELS_DIR = _BACKEND_DIR / "models"
_ULTRALYTICS_CFG = (_BACKEND_DIR / "data" / "ultralytics").resolve()
_ULTRALYTICS_CFG.mkdir(parents=True, exist_ok=True)

try:
    os.environ.setdefault("YOLO_CONFIG_DIR", str(_ULTRALYTICS_CFG))
    os.environ.setdefault("APPDATA", str(_ULTRALYTICS_CFG))
    from ultralytics import YOLO
except Exception:  # pragma: no cover - handle missing pkg or restricted AppData
    YOLO = None

try:
    import onnxruntime as ort
except Exception:  # pragma: no cover
    ort = None

try:
    import xgboost as xgb
except Exception:  # pragma: no cover
    xgb = None


if nn is not None:
    class PairedVesicleCNN(nn.Module):
        """Lightweight 2-channel paired pre/post pulse CNN for vesicle-collapse scoring."""

        def __init__(self) -> None:
            super().__init__()
            self.features = nn.Sequential(
                nn.Conv2d(2, 16, kernel_size=3, padding=1, bias=False),
                nn.BatchNorm2d(16),
                nn.SiLU(inplace=True),
                nn.MaxPool2d(2),
                nn.Conv2d(16, 32, kernel_size=3, padding=1, bias=False),
                nn.BatchNorm2d(32),
                nn.SiLU(inplace=True),
                nn.MaxPool2d(2),
                nn.Conv2d(32, 64, kernel_size=3, padding=1, bias=False),
                nn.BatchNorm2d(64),
                nn.SiLU(inplace=True),
            )
            self.classifier = nn.Sequential(
                nn.AdaptiveAvgPool2d(1),
                nn.Flatten(),
                nn.Linear(64, 3),
            )

        def forward(self, x: "torch.Tensor") -> "torch.Tensor":
            feats = self.features(x)
            return self.classifier(feats)
else:
    PairedVesicleCNN = None


def _query_onnx_providers() -> list[str]:
    try:
        import onnxruntime as ort  # type: ignore

        providers = list(ort.get_available_providers())
        preferred = [
            p
            for p in ("CUDAExecutionProvider", "DmlExecutionProvider", "CPUExecutionProvider")
            if p in providers
        ]
        return preferred or providers
    except Exception:
        return []


class VisionRuntime:
    """Manages CUDA device selection, YOLOv8 detector, and PyTorch paired CNN with safe CPU fallback."""

    def __init__(self) -> None:
        self.device = "cpu"
        self.cuda_available = False
        self.gpu_name: str | None = None
        self.torch_version = getattr(torch, "__version__", "not-installed")
        self.cudnn_benchmark = False
        self.yolo_model = None
        self.yolo_backend = "cuda-dog-fallback"
        self.cnn_model = None
        self.cnn_backend = "uninitialized"
        self.onnx_session = None
        self.xgb_model = None
        self.xgb_backend = "unloaded"
        self.onnx_providers = _query_onnx_providers()
        self.last_inference_ms: float | None = None
        self._init_devices()

    def _resolve_device(self) -> str:
        forced = os.environ.get("CYANO_DEVICE", "").strip().lower()
        if forced == "cpu":
            logger.info("CYANO_DEVICE=cpu requested; skipping CUDA initialization.")
            return "cpu"
        if torch is None:
            logger.warning("PyTorch unavailable. Using CPU detection.")
            return "cpu"
        if not torch.cuda.is_available():
            logger.warning("CUDA not available; falling back gracefully to CPU.")
            return "cpu"
        try:
            probe = torch.zeros((1, 1), device="cuda:0") + 1.0
            _ = float(probe.item())
            torch.backends.cudnn.benchmark = True
            torch.set_float32_matmul_precision("high")
            self.cuda_available = True
            self.cudnn_benchmark = True
            self.gpu_name = torch.cuda.get_device_name(0)
            logger.info("CUDA enabled on GPU: %s (PyTorch %s)", self.gpu_name, self.torch_version)
            return "cuda:0"
        except Exception as exc:
            logger.warning("CUDA initialization failed (%s); falling back gracefully to CPU.", exc)
            self.cuda_available = False
            self.gpu_name = None
            return "cpu"

    def _init_devices(self) -> None:
        # 3. Initialize XGBoost signature classifier from backend/models/xgb_signature.json
        xgb_env = os.environ.get("CYANO_XGB_WEIGHTS", "").strip()
        xgb_weights = Path(xgb_env) if xgb_env else (MODELS_DIR / "xgb_signature.json")
        if xgb is not None and xgb_weights.is_file():
            try:
                clf = xgb.XGBClassifier()
                clf.load_model(str(xgb_weights))
                self.xgb_model = clf
                self.xgb_backend = f"xgboost-signature ({xgb_weights.name})"
            except Exception as exc:
                logger.warning("XGBoost load failed (%s); disabling signature scoring.", exc)
                self.xgb_model = None
                self.xgb_backend = "unloaded"

        self.device = self._resolve_device()
        if torch is None or PairedVesicleCNN is None:
            self.cnn_backend = "unavailable"
            self.yolo_backend = "scipy-dog"
            return

        # 1. Initialize 6-channel ONNX CNN from backend/models/ if present, else PyTorch PairedVesicleCNN
        onnx_path_str = os.environ.get("CYANO_ONNX_WEIGHTS", "").strip()
        onnx_path = Path(onnx_path_str) if onnx_path_str else (MODELS_DIR / "cnn_6ch_cyanoscan.onnx")
        if ort is not None and onnx_path.is_file():
            providers = (
                ["CUDAExecutionProvider", "CPUExecutionProvider"]
                if self.device.startswith("cuda") and "CUDAExecutionProvider" in self.onnx_providers
                else ["CPUExecutionProvider"]
            )
            try:
                self.onnx_session = ort.InferenceSession(str(onnx_path), providers=providers)
                active_ep = self.onnx_session.get_providers()[0]
                self.cnn_backend = f"onnx-6ch-cnn ({active_ep})"
            except Exception as exc:
                logger.warning("ONNX CUDA session failed (%s); falling back to CPUExecutionProvider.", exc)
                try:
                    self.onnx_session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
                    self.cnn_backend = "onnx-6ch-cnn (CPUExecutionProvider)"
                except Exception:
                    self.onnx_session = None

        try:
            model = PairedVesicleCNN().to(self.device).eval()
            weights = os.environ.get("CYANO_CNN_WEIGHTS", "").strip()
            pt_candidate = Path(weights) if weights else (MODELS_DIR / "cnn_6ch_cyanoscan.pt")
            if weights and Path(weights).is_file():
                state = torch.load(weights, map_location=self.device, weights_only=True)
                if isinstance(state, dict) and "state_dict" not in state:
                    model.load_state_dict(state)
                if self.onnx_session is None:
                    self.cnn_backend = f"pytorch-cnn-trained ({self.device})"
            elif self.onnx_session is None:
                suffix = f" [ckpt: {pt_candidate.name}]" if pt_candidate.is_file() else ""
                self.cnn_backend = f"pytorch-cnn-feature-extractor ({self.device}){suffix}"
            self.cnn_model = model
            self._warmup_cnn()
        except Exception as exc:
            logger.warning("CNN init failed on %s (%s); retrying on CPU.", self.device, exc)
            self.device = "cpu"
            self.cuda_available = False
            self.cnn_model = PairedVesicleCNN().to("cpu").eval()
            if self.onnx_session is None:
                self.cnn_backend = "pytorch-cnn-fallback (cpu)"
            self._warmup_cnn()

        # 2. Initialize YOLOv8 detector from backend/models/yolov8n_cyanoscan.pt (or CYANO_YOLO_WEIGHTS)
        yolo_env = os.environ.get("CYANO_YOLO_WEIGHTS", "").strip()
        yolo_weights = Path(yolo_env) if yolo_env else (MODELS_DIR / "yolov8n_cyanoscan.pt")
        if YOLO is not None and yolo_weights.is_file():
            try:
                ymodel = YOLO(str(yolo_weights))
                ymodel.to(self.device)
                self.yolo_model = ymodel
                self.yolo_backend = f"ultralytics-yolov8 ({self.device})"
            except Exception as exc:
                logger.warning("YOLOv8 CUDA init failed (%s); falling back to CPU/DoG.", exc)
                try:
                    ymodel = YOLO(str(yolo_weights))
                    ymodel.to("cpu")
                    self.yolo_model = ymodel
                    self.yolo_backend = "ultralytics-yolov8 (cpu)"
                except Exception:
                    self.yolo_model = None
                    self.yolo_backend = f"torch-dog ({self.device})"
        else:
            self.yolo_backend = f"torch-dog-detector ({self.device})"

    def _warmup_cnn(self) -> None:
        if torch is None or self.cnn_model is None:
            return
        with torch.inference_mode():
            dummy = torch.zeros((2, 2, 48, 48), device=self.device, dtype=torch.float32)
            if self.device.startswith("cuda"):
                with torch.amp.autocast("cuda"):
                    _ = self.cnn_model(dummy)
                torch.cuda.synchronize()
            else:
                _ = self.cnn_model(dummy)

    def difference_map_gpu(self, frame: np.ndarray) -> np.ndarray | None:
        """Compute local background-subtracted difference map on CUDA with safe CPU fallback."""
        if torch is None or F is None or not self.device.startswith("cuda"):
            return None
        try:
            with torch.inference_mode():
                t = (
                    torch.from_numpy(frame.astype(np.float32))
                    .to(self.device, non_blocking=True)
                    .unsqueeze(0)
                    .unsqueeze(0)
                )
                # 5x5 Gaussian smoothing approximation + 55x55 local background via avg_pool2d
                k1d = torch.tensor([1.0, 4.0, 6.0, 4.0, 1.0], device=self.device) / 16.0
                kernel = (k1d[:, None] * k1d[None, :]).view(1, 1, 5, 5)
                smooth = F.conv2d(F.pad(t, (2, 2, 2, 2), mode="reflect"), kernel)
                bg = F.avg_pool2d(
                    F.pad(smooth, (27, 27, 27, 27), mode="reflect"),
                    kernel_size=55,
                    stride=1,
                )
                diff = (smooth - bg).squeeze(0).squeeze(0)
                return diff.cpu().numpy()
        except Exception as exc:
            logger.warning("CUDA difference_map failed (%s); falling back to CPU.", exc)
            return None

    def score_paired_crops(self, pairs: list[tuple[np.ndarray, np.ndarray]]) -> tuple[list[list[float]], float]:
        """Run batched paired pre/post ROI crops through ONNX 6-ch CNN or PyTorch CNN on CUDA."""
        if not pairs:
            return [], 0.0
        if self.onnx_session is not None:
            t0 = time.perf_counter()
            rgb_batches = []
            for pre_crop, post_crop in pairs:
                pre_rgb = np.asarray(Image.fromarray(pre_crop).convert("RGB").resize((96, 96)), dtype=np.float32) / 255.0
                post_rgb = np.asarray(Image.fromarray(post_crop).convert("RGB").resize((96, 96)), dtype=np.float32) / 255.0
                stacked = np.concatenate([pre_rgb, post_rgb], axis=2)  # [96, 96, 6]
                rgb_batches.append(np.transpose(stacked, (2, 0, 1)))  # [6, 96, 96]
            inp = np.stack(rgb_batches, axis=0).astype(np.float32)
            input_name = self.onnx_session.get_inputs()[0].name
            logits = self.onnx_session.run(None, {input_name: inp})[0]
            exp = np.exp(logits - np.max(logits, axis=-1, keepdims=True))
            probs = (exp / np.sum(exp, axis=-1, keepdims=True)).tolist()
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            self.last_inference_ms = elapsed_ms
            return probs, elapsed_ms

        if torch is None or self.cnn_model is None:
            return [], 0.0
        t0 = time.perf_counter()
        batch_arrays = []
        for pre_crop, post_crop in pairs:
            pre_resized = np.asarray(Image.fromarray(pre_crop).resize((48, 48)), dtype=np.float32) / 255.0
            post_resized = np.asarray(Image.fromarray(post_crop).resize((48, 48)), dtype=np.float32) / 255.0
            batch_arrays.append(np.stack([pre_resized, post_resized], axis=0))
        tensor = torch.from_numpy(np.stack(batch_arrays, axis=0))

        def _forward_on(dev: str) -> list[list[float]]:
            assert torch is not None and self.cnn_model is not None
            x = tensor.to(dev, non_blocking=True)
            with torch.inference_mode():
                if dev.startswith("cuda"):
                    with torch.amp.autocast("cuda"):
                        logits = self.cnn_model(x)
                    torch.cuda.synchronize()
                else:
                    logits = self.cnn_model(x)
                probs = torch.softmax(logits.float(), dim=-1)
                return probs.cpu().tolist()

        try:
            out = _forward_on(self.device)
        except Exception as exc:
            logger.warning("CUDA CNN batch inference failed (%s); falling back to CPU.", exc)
            self.device = "cpu"
            self.cuda_available = False
            self.cnn_model = self.cnn_model.to("cpu")
            out = _forward_on("cpu")

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        self.last_inference_ms = elapsed_ms
        return out, elapsed_ms

    def score_edge_particles(self, raw_cycle: dict) -> None:
        """Score incoming demo/edge particle signatures using trained XGBoost model when available."""
        if self.xgb_model is None:
            return
        particles = raw_cycle.get("particles") or []
        if not particles:
            return
        feats = []
        valid_indices = []
        for idx, p in enumerate(particles):
            bd = p.get("brightness_delta")
            cd = p.get("contrast_delta")
            dvz = p.get("sink_velocity_delta_mm_s")
            if bd is None or cd is None or dvz is None:
                continue
            area_change = -0.08 if bd < -0.1 else 0.0
            # Convert mm/s -> px/s estimate using um_per_pixel & 2s window when scoring edge metadata
            um_px = float(raw_cycle.get("um_per_pixel") or 2.0)
            vel_px_s = (float(dvz) * 1000.0) / max(um_px, 1e-3)
            feats.append([float(bd), float(cd), float(area_change), float(vel_px_s)])
            valid_indices.append(idx)
        if not feats:
            return
        t0 = time.perf_counter()
        probs = self.xgb_model.predict_proba(np.array(feats, dtype=np.float32))[:, 1]
        for idx, prob_pos in zip(valid_indices, probs):
            p = particles[idx]
            prob = float(prob_pos)
            if 0.40 <= prob <= 0.60:
                p["class"] = "uncertain"
                p["confidence"] = round(max(prob, 1.0 - prob), 3)
            elif prob > 0.60:
                p["class"] = "cyano_gas_vesicle"
                p["confidence"] = round(prob, 3)
            else:
                p["class"] = "non_responsive"
                p["confidence"] = round(1.0 - prob, 3)
        self.last_inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    def status(self) -> dict:
        return {
            "cudaAvailable": self.cuda_available,
            "device": self.device,
            "gpuName": self.gpu_name,
            "torchVersion": self.torch_version,
            "cudnnBenchmark": self.cudnn_benchmark,
            "yoloBackend": self.yolo_backend,
            "cnnBackend": self.cnn_backend,
            "xgbBackend": self.xgb_backend,
            "pairedCNN": pair_review.status(),
            "modelsDir": "backend/models",
            "onnxProviders": self.onnx_providers,
            "lastInferenceMs": self.last_inference_ms,
        }


_RUNTIME_LOCK = threading.Lock()
_RUNTIME: VisionRuntime | None = None


def get_runtime() -> VisionRuntime:
    global _RUNTIME
    if _RUNTIME is None:
        with _RUNTIME_LOCK:
            if _RUNTIME is None:
                _RUNTIME = VisionRuntime()
    return _RUNTIME


def ffmpeg():
    if shutil.which("ffmpeg"):
        return shutil.which("ffmpeg")
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def decode(path):
    # Local file inputs only. Limit clip duration, output size and sample rate.
    proc = subprocess.run([ffmpeg(), "-nostdin", "-loglevel", "error", "-protocol_whitelist", "file",
        "-f", {"mp4":"mov","mov":"mov","webm":"matroska","avi":"avi"}[path.suffix[1:].lower()],
        "-i", str(path), "-t", str(MAX_SECONDS), "-an", "-vf",
        f"fps={FPS},scale=512:384:force_original_aspect_ratio=decrease,pad=512:384:(ow-iw)/2:(oh-ih)/2",
        "-threads","1","-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"], capture_output=True, timeout=35)
    if proc.returncode or len(proc.stdout) < 3 * 512 * 384:
        raise ValueError("Could not read three frames. Use a local MP4, MOV, WebM or AVI video of at least one second.")
    return np.frombuffer(proc.stdout, dtype=np.uint8).reshape(-1,384,512)


def detect(frame):
    smooth = ndi.gaussian_filter(frame.astype(np.float32), 1)
    background = ndi.uniform_filter(smooth, 55)
    difference = smooth - background
    noise = np.median(np.abs(difference))
    mask = np.abs(difference) > max(10, 6 * noise)
    labels, _ = ndi.label(mask)
    objects = []
    for i, section in enumerate(ndi.find_objects(labels), 1):
        sy,sx = section
        h,w = sy.stop-sy.start,sx.stop-sx.start
        if min(h,w)<3 or max(h,w)>48 or sx.start<6 or sy.start<6 or sx.stop>506 or sy.stop>378:
            continue
        region = labels[section] == i
        area = int(region.sum())
        if area < 9 or area > 1200:
            continue
        y,x = np.nonzero(region)
        border = region & ~ndi.binary_erosion(region)
        values = smooth[section][region]
        local = max(1., float(np.median(background[section][region])))
        objects.append(dict(x=float(x.mean()+sx.start),y=float(y.mean()+sy.start),
            area=area,box=[sx.start,sy.start,w,h],brightness=float(values.mean()/local),
            contrast=float(np.abs(values-local).mean()/local),texture=float(values.std()),
            circularity=min(1.,float(4*np.pi*area/max(1,border.sum())**2)),aspect=w/h,
            intensity=float(values.mean()),clipped=float((frame[section][region]>=253).mean())>.2))
    if len(objects)>220:
        raise ValueError("Field is too crowded for the pre-model detector. Use a closer chamber view.")
    return objects


def camera_shift(a,b):
    # Estimate global translation using only stable background texture.
    aa=a.astype(float); bb=b.astype(float)
    for v in (aa,bb):
        v -= np.median(v)
        np.clip(v,-8,8,out=v)
    if aa.std()<1 or bb.std()<1:
        return (0.,0.), False
    cross=np.fft.fft2(aa)*np.conj(np.fft.fft2(bb))
    corr=np.abs(np.fft.ifft2(cross/np.maximum(1e-9,np.abs(cross))))
    y,x=np.unravel_index(np.argmax(corr),corr.shape)
    dx=-(x if x<=256 else x-512); dy=-(y if y<=192 else y-384)
    ok=bool(corr.max()>12*corr.mean() and max(abs(dx),abs(dy))<=18)
    return ((float(dx),float(dy)) if ok else (0.,0.)),ok


def associate(left,right,shift,limit):
    if not left or not right:
        return {}
    distance=cdist([(p["x"]+shift[0],p["y"]+shift[1]) for p in left],
                   [(p["x"],p["y"]) for p in right])
    ratios=np.abs(np.log(np.array([p["area"] for p in left])[:,None]/[p["area"] for p in right]))
    costs=distance+4*ratios
    costs[(distance>limit)|(ratios>1.1)]=1e5
    # Dummy matches prevent one impossible pairing from displacing good pairs.
    rows,cols=linear_sum_assignment(np.column_stack((costs,np.full((len(left),len(left)),limit+5))))
    pairs={}
    for i,j in zip(rows,cols):
        if j>=len(right) or costs[i,j]>=limit+5:
            continue
        other=np.concatenate((np.delete(costs[i],j),np.delete(costs[:,j],i)))
        if len(other) and min(other)<costs[i,j]+1.5:
            continue
        pairs[i]=j
    return pairs


def tracks(frames):
    previous=detect(frames[0])
    paths=[[(0,p)] for p in previous]
    active={i:i for i in range(len(previous))}
    # Constant-velocity Kalman state in analysis pixels per sampled frame.
    transition=np.eye(4)
    transition[0,2]=transition[1,3]=1
    state={i:np.array([p['x'],p['y'],0.,0.]) for i,p in enumerate(previous)}
    covariance={i:np.diag([2.,2.,4.,4.]) for i in state}
    for t,frame in enumerate(frames[1:],1):
        current=detect(frame)
        predicted=[p.copy() for p in previous]
        for i,track in active.items():
            state[track]=transition@state[track]
            covariance[track]=transition@covariance[track]@transition.T+np.eye(4)*.25
            predicted[i].update(x=state[track][0],y=state[track][1])
        indices=list(active)
        matches=associate([predicted[i] for i in indices],current,(0,0),10)
        following={}
        for k,j in matches.items():
            track=active[indices[k]]
            observation=np.array([current[j]['x'],current[j]['y']])
            cov=covariance[track]
            gain=np.linalg.solve(cov[:2,:2]+np.eye(2),cov[:2,:]).T
            state[track]+=gain@(observation-state[track][:2])
            covariance[track]=cov-gain@cov[:2,:]
            paths[track].append((t,current[j]))
            following[j]=track
        active,previous=following,current
    return paths


def pulse_alignment(a,b):
    shift,verified=camera_shift(a,b)
    if not verified:
        return shift,False,'unverified'
    try:
        import cv2
    except ImportError:
        return shift,True,'phase correlation'
    # Remove foreground participants from the background-flow estimate.
    # Phase correlation supplies the coarse estimate; flow is a consistency check.
    field=cv2.calcOpticalFlowFarneback(a,b,None,.5,3,21,3,5,1.2,0)
    grad=np.hypot(ndi.sobel(a.astype(float),axis=0),ndi.sobel(a.astype(float),axis=1))
    texture=(grad>np.percentile(grad,55)) & (np.abs(a.astype(float)-np.median(a))<12)
    if texture.sum()>200:
        flow=np.median(field[texture],axis=0)
        if np.linalg.norm(flow-shift)<2:
            return shift,True,'phase correlation + background optical flow'
    return shift,True,'phase correlation'


def roi(frame,p):
    x,y,w,h=p["box"]
    return frame[max(0,y-8):y+h+8,max(0,x-8):x+w+8]


def speed(path):
    return float(np.polyfit([i/FPS for i,_ in path],[p["y"] for _,p in path],1)[0])


def analyze(before,after,folder):
    runtime=get_runtime()
    left,right=tracks(before),tracks(after)
    complete=[i for i,t in enumerate(left) if len(t)==len(before)]
    shift,supported,method=pulse_alignment(before[-1],after[0])
    links=associate([left[i][-1][1] for i in complete],[t[0][1] for t in right],shift,18)
    links={complete[i]:j for i,j in links.items()}
    folder.mkdir(parents=True,exist_ok=True)
    for label,arr in [('before',before),('after',after)]:
        Image.fromarray(arr[0]).save(folder/(label+'.jpg'))
    out=[]
    crop_pairs=[]
    for i,path in enumerate(left):
        p=path[-1][1]
        pre_crop=roi(before[path[-1][0]],p)
        Image.fromarray(pre_crop).save(folder/f'{i}-before.png')
        post=right[links[i]] if i in links else []
        issues=[]
        if len(path)!=len(before) or len(post)!=len(after):
            issues.append("Incomplete or ambiguous track")
        if p["clipped"] or any(q["clipped"] for _,q in post):
            issues.append("Saturated target")
        row=dict(index=i,area_px=p["area"],circularity=p["circularity"],aspect_ratio=p["aspect"],
                 bbox=p["box"],match_quality="uncertain" if issues else "matched",
                 reason=", ".join(issues),brightness_delta=None,contrast_delta=None,
                 sink_velocity_delta_px_s=None,area_change_px=None,texture_delta=None,
                 before_speed_px_s=None,after_speed_px_s=None,after_image=False)
        if post:
            q=post[0][1]
            post_crop=roi(after[0],q)
            Image.fromarray(post_crop).save(folder/f'{i}-after.png')
            row['after_image']=True
            crop_pairs.append((pre_crop,post_crop))
        if not issues:
            def value(t,k):
                return float(np.median([v[k] for _,v in t]))
            a,b=value(path,'brightness'),value(post,'brightness')
            c,d=value(path,'contrast'),value(post,'contrast')
            row.update(brightness_delta=(b-a)/max(a,1e-6),contrast_delta=(d-c)/max(c,1e-6),
                area_change_px=value(post,'area')-value(path,'area'),
                texture_delta=value(post,'texture')-value(path,'texture'),
                before_speed_px_s=speed(path),after_speed_px_s=speed(post),
                sink_velocity_delta_px_s=speed(post)-speed(path))
        out.append(row)
    _, inference_ms = runtime.score_paired_crops(crop_pairs)
    return dict(particles=out,alignment_verified=supported,alignment_method=method,alignment_px=shift,analysis_width=512,
                analysis_height=384,analysis_fps=FPS,before_frames=len(before),after_frames=len(after),
                inference_device=runtime.device,inference_ms=inference_ms)


def _load_chamber_image(img_input) -> tuple[np.ndarray, np.ndarray]:
    """Normalize an image path, PIL Image, or ndarray to 512x384 (rgb_uint8, gray_uint8)."""
    if isinstance(img_input, (str, Path)):
        pil_img = Image.open(img_input).convert("RGB")
    elif isinstance(img_input, Image.Image):
        pil_img = img_input.convert("RGB")
    elif isinstance(img_input, np.ndarray):
        arr = img_input.astype(np.uint8)
        if arr.ndim == 2:
            pil_img = Image.fromarray(arr, mode="L").convert("RGB")
        else:
            pil_img = Image.fromarray(arr[..., :3], mode="RGB")
    else:
        raise ValueError("Unsupported image input type for process_image_pair.")

    # Preserve aspect ratio onto a 512x384 chamber canvas
    target_w, target_h = 512, 384
    src_w, src_h = pil_img.size
    scale = min(target_w / max(src_w, 1), target_h / max(src_h, 1))
    new_w = max(1, int(round(src_w * scale)))
    new_h = max(1, int(round(src_h * scale)))
    resized = pil_img.resize((new_w, new_h), Image.Resampling.BILINEAR)
    canvas = Image.new("RGB", (target_w, target_h), (24, 34, 30))
    offset_x = (target_w - new_w) // 2
    offset_y = (target_h - new_h) // 2
    canvas.paste(resized, (offset_x, offset_y))
    rgb = np.asarray(canvas, dtype=np.uint8)
    gray = np.asarray(canvas.convert("L"), dtype=np.uint8)
    return rgb, gray


def _box_features_from_gray(gray: np.ndarray, smooth: np.ndarray, background: np.ndarray, box: list[int]) -> dict:
    """Extract consistent optical signature statistics for a bounding box [x, y, w, h]."""
    x, y, w, h = box
    x1 = max(0, min(511, int(x)))
    y1 = max(0, min(383, int(y)))
    x2 = max(x1 + 1, min(512, int(x + w)))
    y2 = max(y1 + 1, min(384, int(y + h)))
    bw, bh = x2 - x1, y2 - y1
    patch_smooth = smooth[y1:y2, x1:x2]
    patch_bg = background[y1:y2, x1:x2]
    local = max(1.0, float(np.median(patch_bg)))
    area = float(bw * bh)
    perimeter = max(1.0, 2.0 * (bw + bh))
    circularity = min(1.0, float(4.0 * np.pi * area / (perimeter ** 2)))
    return {
        "x": float(x1 + bw / 2.0),
        "y": float(y1 + bh / 2.0),
        "area": int(area),
        "box": [x1, y1, bw, bh],
        "brightness": float(patch_smooth.mean() / local),
        "contrast": float(np.abs(patch_smooth - local).mean() / local),
        "texture": float(patch_smooth.std()),
        "circularity": circularity,
        "aspect": float(bw / max(1, bh)),
        "intensity": float(patch_smooth.mean()),
        "clipped": float((gray[y1:y2, x1:x2] >= 253).mean()) > 0.2,
    }


def _detect_static_particles(rgb: np.ndarray, gray: np.ndarray, runtime: VisionRuntime) -> list[dict]:
    """Run YOLOv8 detection independently on a frame, falling back to DoG if no YOLO boxes are found."""
    smooth = ndi.gaussian_filter(gray.astype(np.float32), 1.0)
    background = ndi.uniform_filter(smooth, 55)
    detections: list[dict] = []

    if runtime.yolo_model is not None:
        try:
            preds = runtime.yolo_model.predict(rgb, conf=0.20, verbose=False, device=runtime.device)
            if preds and preds[0].boxes is not None and len(preds[0].boxes) > 0:
                xyxy = preds[0].boxes.xyxy.cpu().numpy()
                confs = preds[0].boxes.conf.cpu().numpy()
                clss = preds[0].boxes.cls.cpu().numpy()
                for (x1, y1, x2, y2), det_conf, cls_id in zip(xyxy, confs, clss):
                    bw = int(round(x2 - x1))
                    bh = int(round(y2 - y1))
                    if bw < 3 or bh < 3:
                        continue
                    feat = _box_features_from_gray(gray, smooth, background, [int(round(x1)), int(round(y1)), bw, bh])
                    feat["yolo_conf"] = float(det_conf)
                    feat["yolo_cls"] = int(cls_id)
                    detections.append(feat)
        except Exception as exc:
            logger.warning("YOLOv8 static frame inference failed (%s); falling back to DoG detector.", exc)

    if not detections:
        detections = detect(gray)
    return detections


def _compute_iou_matrix(boxes_a: list[list[int]], boxes_b: list[list[int]]) -> np.ndarray:
    """Compute pairwise IoU matrix between [x, y, w, h] box lists."""
    a = np.asarray(boxes_a, dtype=np.float32)
    b = np.asarray(boxes_b, dtype=np.float32)
    ax1, ay1, aw, ah = a[:, 0:1], a[:, 1:2], a[:, 2:3], a[:, 3:4]
    bx1, by1, bw, bh = b[:, 0][None, :], b[:, 1][None, :], b[:, 2][None, :], b[:, 3][None, :]
    ax2, ay2 = ax1 + aw, ay1 + ah
    bx2, by2 = bx1 + bw, by1 + bh
    ix1, iy1 = np.maximum(ax1, bx1), np.maximum(ay1, by1)
    ix2, iy2 = np.minimum(ax2, bx2), np.minimum(ay2, by2)
    inter = np.maximum(0.0, ix2 - ix1) * np.maximum(0.0, iy2 - iy1)
    union = (aw * ah) + (bw * bh) - inter
    return inter / np.maximum(union, 1e-6)


def process_image_pair(img_before, img_after, folder: Path | None = None, max_distance: float = 75.0) -> dict:
    """Bypass video tracking and match static before/after image pairs via YOLOv8 + Hungarian assignment."""
    t0 = time.perf_counter()
    runtime = get_runtime()
    pre_rgb, pre_gray = _load_chamber_image(img_before)
    post_rgb, post_gray = _load_chamber_image(img_after)

    left = _detect_static_particles(pre_rgb, pre_gray, runtime)
    right = _detect_static_particles(post_rgb, post_gray, runtime)

    if folder is not None:
        folder.mkdir(parents=True, exist_ok=True)
        Image.fromarray(pre_rgb).save(folder / "before.jpg")
        Image.fromarray(post_rgb).save(folder / "after.jpg")

    matched_pairs: list[tuple[int, int]] = []
    if left and right:
        dist_mat = cdist([(p["x"], p["y"]) for p in left], [(q["x"], q["y"]) for q in right])
        iou_mat = _compute_iou_matrix([p["box"] for p in left], [q["box"] for q in right])
        cost_mat = dist_mat + 20.0 * (1.0 - iou_mat)
        row_ind, col_ind = linear_sum_assignment(cost_mat)
        for i, j in zip(row_ind, col_ind):
            if dist_mat[i, j] <= max_distance:
                matched_pairs.append((int(i), int(j)))

    out: list[dict] = []
    crop_pairs: list[tuple[np.ndarray, np.ndarray]] = []
    xgb_features: list[list[float]] = []

    for out_idx, (i, j) in enumerate(matched_pairs):
        p = left[i]
        q = right[j]
        pre_crop = roi(pre_gray, p)
        post_crop = roi(post_gray, q)
        if folder is not None:
            Image.fromarray(pre_crop).save(folder / f"{out_idx}-before.png")
            Image.fromarray(post_crop).save(folder / f"{out_idx}-after.png")

        b_delta = float((q["brightness"] - p["brightness"]) / max(p["brightness"], 1e-6))
        c_delta = float((q["contrast"] - p["contrast"]) / max(p["contrast"], 1e-6))
        area_delta = float(q["area"] - p["area"])
        tex_delta = float(q["texture"] - p["texture"])
        sink_delta_px = float(q["y"] - p["y"])

        crop_pairs.append((pre_crop, post_crop))
        xgb_features.append([b_delta, c_delta, area_delta, sink_delta_px])

        out.append(
            {
                "id": f"p{out_idx}",
                "index": out_idx,
                "status": "matched",
                "match_quality": "matched",
                "reason": "Optical response only. Species and toxicity are unverified.",
                "class": "uncertain",
                "confidence": None,
                "area_px": p["area"],
                "circularity": p["circularity"],
                "aspect_ratio": p["aspect"],
                "bbox": p["box"],
                "brightness_delta": b_delta,
                "contrast_delta": c_delta,
                "sink_velocity_delta_px_s": sink_delta_px,
                "area_change_px": area_delta,
                "texture_delta": tex_delta,
                "before_speed_px_s": None,
                "after_speed_px_s": None,
                "after_image": True,
            }
        )

    # Preserve the original order of precedence. Skip the legacy CNN when XGBoost wins.
    cnn_probs = []
    if runtime.xgb_model is None and (runtime.onnx_session is not None or
                                      runtime.cnn_backend.startswith("pytorch-cnn-trained")):
        try:
            cnn_probs, _ = runtime.score_paired_crops(crop_pairs)
        except Exception:
            logger.warning("Legacy CNN failed. Using the heuristic fallback.", exc_info=True)
    xgb_probs = None
    if runtime.xgb_model is not None and xgb_features:
        xgb_probs = runtime.xgb_model.predict_proba(np.asarray(xgb_features, dtype=np.float32))[:, 1]

    primary = "XGBoost" if xgb_probs is not None else ("Legacy CNN" if cnn_probs else "Heuristic")
    for idx, row in enumerate(out):
        row["primary_model"] = primary
        row["vertical_shift_px"] = float(xgb_features[idx][3])
        prob_pos: float | None = None
        if xgb_probs is not None:
            prob_pos = float(xgb_probs[idx])
        elif cnn_probs and idx < len(cnn_probs):
            prob_pos = float(cnn_probs[idx][1])
        else:
            # Heuristic fallback from empirical vesicle-collapse signature
            b_drop = -float(row["brightness_delta"] or 0.0)
            sink = float(row["sink_velocity_delta_px_s"] or 0.0)
            prob_pos = float(np.clip(0.5 + 1.8 * b_drop + 0.02 * sink, 0.05, 0.98))

        if 0.40 <= prob_pos <= 0.60:
            row["class"] = "uncertain"
            row["confidence"] = round(max(prob_pos, 1.0 - prob_pos), 3)
        elif prob_pos > 0.60:
            row["class"] = "cyano_gas_vesicle"
            row["confidence"] = round(prob_pos, 3)
        else:
            row["class"] = "non_responsive"
            row["confidence"] = round(1.0 - prob_pos, 3)

    pair_state = pair_review.compare(out, [(left[i],right[j]) for i,j in matched_pairs], pre_gray, post_gray)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    runtime.last_inference_ms = elapsed_ms
    return {
        "mode": "image",
        "primary_model": primary if out else None,
        "pair_cnn_status": pair_state,
        "review_count": sum(p["model_comparison"] == "review" for p in out),
        "particles": out,
        "alignment_verified": False,
        "alignment_method": "static-hungarian-pair",
        "alignment_px": (0.0, 0.0),
        "analysis_width": 512,
        "analysis_height": 384,
        "analysis_fps": 1,
        "before_frames": 1,
        "after_frames": 1,
        "inference_device": runtime.device,
        "inference_ms": elapsed_ms,
    }


def _sample_video_frames_cv2(
    video_path: str | Path,
    *,
    tail_bias: bool = False,
    sample_count: int = 6,
) -> tuple[list[np.ndarray], float, int]:
    """Read and sample RGB frames from a video file using OpenCV without hanging."""
    try:
        import cv2
    except ImportError:
        # Retain image and video demos on installations without OpenCV.
        frames = decode(Path(video_path))
        subset = frames[-sample_count:] if tail_bias else frames[:sample_count]
        return [np.repeat(f[..., None], 3, axis=2) for f in subset], float(FPS), len(frames)

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        cap.release()
        raise ValueError(f"Could not open video file '{Path(video_path).name}'.")

    frames: list[np.ndarray] = []
    try:
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or FPS)
        if fps <= 0 or np.isnan(fps):
            fps = float(FPS)

        if total > 0:
            if tail_bias:
                start_idx = max(0, total - min(total, max(sample_count * 3, 15)))
                indices = np.linspace(start_idx, total - 1, num=min(sample_count, total), dtype=int)
            else:
                end_idx = min(total - 1, max(sample_count * 4, 24))
                indices = np.linspace(0, end_idx, num=min(sample_count, end_idx + 1), dtype=int)
            seen = set()
            for idx in indices.tolist():
                if idx in seen:
                    continue
                seen.add(idx)
                cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
                ok, bgr = cap.read()
                if ok and bgr is not None and bgr.size > 0:
                    frames.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))

        if not frames:
            # Sequential fallback for containers without accurate frame-count metadata
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            read_limit = 90
            raw: list[np.ndarray] = []
            for _ in range(read_limit):
                ok, bgr = cap.read()
                if not ok or bgr is None or bgr.size == 0:
                    break
                raw.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
            if raw:
                if tail_bias:
                    frames = raw[-min(sample_count, len(raw)):]
                else:
                    frames = raw[:min(sample_count, len(raw))]
                total = len(raw)

        if not frames:
            raise ValueError(f"No readable video frames found in '{Path(video_path).name}'.")
        return frames, fps, max(total, len(frames))
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"Video frame decoding failed for '{Path(video_path).name}': {exc}") from exc
    finally:
        cap.release()


def process_video_pair(
    video_before: str | Path,
    video_after: str | Path,
    folder: Path | None = None,
    max_distance: float = 90.0,
) -> dict:
    """Read pre/post videos with OpenCV, sample frames, run YOLOv8 + Hungarian matching, and score."""
    t0 = time.perf_counter()
    pre_frames, pre_fps, pre_total = _sample_video_frames_cv2(video_before, tail_bias=True, sample_count=6)
    post_frames, post_fps, post_total = _sample_video_frames_cv2(video_after, tail_bias=False, sample_count=6)

    # Compare the final pre-pulse frame with an early post-pulse frame (~0.25s-0.4s after pulse)
    pre_rep = pre_frames[-1]
    post_idx = min(len(post_frames) - 1, max(1, len(post_frames) // 3))
    post_rep = post_frames[post_idx]

    result = process_image_pair(pre_rep, post_rep, folder=folder, max_distance=max_distance)
    result["mode"] = "video"
    result["alignment_method"] = "sampled-frame-hungarian"
    result["analysis_fps"] = round(float((pre_fps + post_fps) / 2.0), 2)
    result["before_frames"] = pre_total
    result["after_frames"] = post_total
    result["inference_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
    return result


def fixture():
    rng=np.random.default_rng(842)
    base=np.clip(56+ndi.gaussian_filter(rng.normal(0,12,(384,512)),1),0,255)
    yy,xx=np.ogrid[:384,:512]
    def make(post):
        frames=[]
        for t in range(12):
            a=base.copy()
            for i,(x,y) in enumerate([(90,97),(232,145),(355,235),(180,300)]):
                drift=(t*.8 if post and i==0 else 0)
                a+=(75 if post and i==0 else 115)*np.exp(-((xx-x)**2+(yy-y-drift)**2)/22)
            frames.append(a.astype('uint8'))
        return np.stack(frames)
    return make(False),make(True)

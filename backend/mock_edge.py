"""Synthetic edge-hardware telemetry generator for CyanoScan live demos.

Posts realistic capture cycles (pressure curves, drifting buoy GPS coordinates,
water sensor readings, and paired pre/post particle detections) to the FastAPI
`/api/v1/ingest/cycle` endpoint every 10-15 seconds.
"""
import argparse
import json
import math
import os
import random
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import ProxyHandler, Request, build_opener, urlopen

STATION_BASELINES = {
    "st-alpha": {
        "lat": 44.9182,
        "lng": -93.2614,
        "base_cyano": 3,
        "temp": 23.2,
        "turbidity": 6.4,
        "ph": 8.2,
        "light": 760.0,
    },
    "st-beta": {
        "lat": 44.9255,
        "lng": -93.2530,
        "base_cyano": 11,
        "temp": 26.6,
        "turbidity": 12.1,
        "ph": 8.8,
        "light": 1110.0,
    },
    "st-gamma": {
        "lat": 44.9118,
        "lng": -93.2710,
        "base_cyano": 1,
        "temp": 19.8,
        "turbidity": 2.4,
        "ph": 7.4,
        "light": 430.0,
    },
}

SPECIES_POOL = {
    "cyano_gas_vesicle": [
        "Microcystis-like colony",
        "Dolichospermum-like filament",
        "Aphanizomenon-like bundle",
    ],
    "non_responsive": [
        "Scenedesmus (harmless green algae)",
        "Cyclotella diatom",
        "Mineral silt / sediment grain",
    ],
    "uncertain": [
        "Co-aggregated organic floc",
        "Sub-focal colony aggregate",
    ],
}


def build_pressure_curve(rng: random.Random) -> list[float]:
    peak = round(380.0 + rng.uniform(-6.0, 8.0), 1)
    return [
        0.0,
        round(rng.uniform(24.0, 40.0), 1),
        round(peak * 0.48, 1),
        peak,
        round(peak * 0.98, 1),
        round(peak * 0.72, 1),
        round(peak * 0.34, 1),
        round(rng.uniform(32.0, 54.0), 1),
        round(rng.uniform(6.0, 16.0), 1),
        0.0,
    ]


def generate_cycle_payload(station_id: str, step: int, rng: random.Random | None = None) -> dict:
    rng = rng or random.Random()
    cfg = STATION_BASELINES.get(station_id, STATION_BASELINES["st-alpha"])
    now = datetime.now(timezone.utc)
    cycle_id = f"EDGE-{station_id[3:].upper()}-{now.strftime('%H%M%S')}-{step:03d}"

    # Smooth buoy GPS wander around station mooring (~30-110 m)
    angle = step * 0.45 + (0.0 if station_id == "st-alpha" else 1.7)
    dlat = math.sin(angle) * 0.0007 + rng.uniform(-0.00012, 0.00012)
    dlng = math.cos(angle) * 0.0009 + rng.uniform(-0.00012, 0.00012)

    wave = math.sin(step * 0.6)
    cyano_count = max(1, cfg["base_cyano"] + round(wave * 1.6) + rng.randint(0, 2))
    non_resp_count = rng.randint(6, 10)
    uncertain_count = rng.randint(1, 2)
    total = cyano_count + non_resp_count + uncertain_count

    particles = []
    cols = 5
    for idx in range(total):
        if idx < cyano_count:
            cls = "cyano_gas_vesicle"
            conf = round(rng.uniform(0.88, 0.97), 3)
            dbright = round(rng.uniform(-0.24, -0.15), 3)
            dcontrast = round(rng.uniform(0.24, 0.42), 3)
            dvz = round(rng.uniform(0.020, 0.034), 4)
            area = float(rng.randint(64, 140))
            circ = round(rng.uniform(0.72, 0.89), 2)
        elif idx < cyano_count + uncertain_count:
            cls = "uncertain"
            conf = round(rng.uniform(0.55, 0.68), 3)
            dbright = round(rng.uniform(-0.08, -0.04), 3)
            dcontrast = round(rng.uniform(0.06, 0.14), 3)
            dvz = round(rng.uniform(0.004, 0.009), 4)
            area = float(rng.randint(80, 155))
            circ = round(rng.uniform(0.45, 0.64), 2)
        else:
            cls = "non_responsive"
            conf = round(rng.uniform(0.89, 0.98), 3)
            dbright = round(rng.uniform(-0.018, 0.014), 3)
            dcontrast = round(rng.uniform(-0.02, 0.03), 3)
            dvz = round(rng.uniform(0.0, 0.0014), 4)
            area = float(rng.randint(28, 72))
            circ = round(rng.uniform(0.58, 0.92), 2)

        col = idx % cols
        row = idx // cols
        bx = 34 + col * 92 + rng.randint(-8, 8)
        by = 36 + row * 78 + rng.randint(-8, 8)
        particles.append(
            {
                "id": f"pt-{cycle_id.lower()}-{idx:02d}",
                "class": cls,
                "confidence": conf,
                "species_group": rng.choice(SPECIES_POOL[cls]),
                "bbox": [max(8, min(460, bx)), max(8, min(340, by)), 28, 24],
                "area_px": area,
                "circularity": circ,
                "brightness_delta": dbright,
                "contrast_delta": dcontrast,
                "sink_velocity_delta_mm_s": dvz,
            }
        )

    return {
        "id": cycle_id,
        "station_id": station_id,
        "timestamp": now.isoformat(timespec="milliseconds"),
        "source": "simulated",
        "particles": particles,
        "gps": {
            "lat": round(cfg["lat"] + dlat, 6),
            "lng": round(cfg["lng"] + dlng, 6),
            "accuracy_m": round(rng.uniform(2.1, 4.5), 1),
        },
        "temperature": round(cfg["temp"] + wave * 0.6 + rng.uniform(-0.2, 0.2), 2),
        "turbidity": round(max(0.4, cfg["turbidity"] + rng.uniform(-0.4, 0.5)), 2),
        "ph": round(min(9.4, max(6.4, cfg["ph"] + rng.uniform(-0.1, 0.1))), 2),
        "light": round(max(60.0, cfg["light"] + wave * 45.0 + rng.uniform(-20, 20)), 1),
        "pressure_curve": build_pressure_curve(rng),
        "pulse_duration_ms": round(rng.uniform(43.5, 46.5), 1),
        "pulse_success": True,
        "imaged_volume_ml": 0.0001,
        "um_per_pixel": 2.0,
    }


def post_cycle(base_url: str, api_key: str, payload: dict) -> dict:
    endpoint = base_url.rstrip("/") + "/api/v1/ingest/cycle"
    data = json.dumps(payload).encode("utf-8")
    req = Request(
        endpoint,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-API-Key": api_key,
        },
    )
    host = (urlparse(endpoint).hostname or "").lower()
    if host in ("127.0.0.1", "localhost", "::1"):
        opener = build_opener(ProxyHandler({}))
        resp_cm = opener.open(req, timeout=10)
    else:
        resp_cm = urlopen(req, timeout=10)
    with resp_cm as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser(description="CyanoScan mock edge hardware streamer")
    parser.add_argument("--url", default="http://127.0.0.1:8000", help="FastAPI base URL")
    parser.add_argument(
        "--api-key",
        default=os.environ.get("CYANO_EDGE_KEY"),
        help="Edge X-API-Key matching CYANO_EDGE_KEY on server",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=12.0,
        help="Seconds between synthetic capture cycles (recommended 10-15s)",
    )
    parser.add_argument("--once", action="store_true", help="Send a single cycle and exit")
    args = parser.parse_args()
    if not args.api_key:
        parser.error('Set CYANO_EDGE_KEY for both the server and mock client.')

    # Alternate starting with st-alpha so default active view updates immediately
    station_schedule = ["st-alpha", "st-beta", "st-alpha", "st-gamma"]
    rng = random.Random()
    step = 1

    print(
        f"[mock_edge] Streaming synthetic cycles every {args.interval:.1f}s -> {args.url}/api/v1/ingest/cycle",
        flush=True,
    )

    while True:
        station_id = station_schedule[(step - 1) % len(station_schedule)]
        payload = generate_cycle_payload(station_id, step, rng)
        try:
            res = post_cycle(args.url, args.api_key, payload)
            cy = res.get("cycle") or {}
            print(
                f"[{datetime.now().strftime('%H:%M:%S')}] POST OK | station={station_id} "
                f"cycle={payload['id']} cells/mL={cy.get('cellsPerMl')} risk={cy.get('riskLevel')} "
                f"gps=({payload['gps']['lat']},{payload['gps']['lng']})",
                flush=True,
            )
        except HTTPError as exc:
            body = exc.read().decode("utf-8", errors="ignore")
            print(f"[mock_edge] HTTP {exc.code}: {body}", flush=True)
        except (URLError, TimeoutError) as exc:
            print(f"[mock_edge] Waiting for FastAPI at {args.url} ({exc})...", flush=True)

        if args.once:
            break
        step += 1
        time.sleep(args.interval)


if __name__ == "__main__":
    main()

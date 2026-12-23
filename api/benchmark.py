"""Time and peak memory of one drift, in both modes, on made-up forcing of a realistic size.

Run from the repo root:  python api/benchmark.py
The forcing covers the training box for ten days: daily currents at 1/12 degree and hourly wind
at 0.5 degree, with smoothly varying values so the particle cloud behaves normally. Numbers are
for this computer. A shared or throttled host will be slower, so measure there too.
"""

import argparse
import sys
import time

import numpy as np
from sim.engine import DEFAULT_PARTICLES, load_config, run_drift
from sim.forcing import ArrayCube, Forcing
from sim.probability import prob_grid
from sim.track import Fix

HOUR = np.timedelta64(1, "h")
START = np.datetime64("2026-01-01T00", "ns")
T0 = START + 48 * HOUR
HOURS = 72
LIMIT_S = 5.0
LIMIT_MB = 300.0
THROTTLED_CPU = 0.1  # assumed share of one CPU on Render's free plan


def field(times: np.ndarray, step_deg: float, speed: float, step_h: int) -> ArrayCube:
    """A slowly turning flow over the training box."""
    lats = np.arange(3.5, 24.5 + step_deg / 2, step_deg)
    lons = np.arange(76.5, 100.5 + step_deg / 2, step_deg)
    days = (times - START) / np.timedelta64(1, "D")
    angle = np.radians(20 * lats[:, None] + 15 * lons[None, :]) + 0.3 * days[:, None, None]
    data = {"u": speed * np.cos(angle), "v": speed * np.sin(angle)}
    return ArrayCube(times, lats, lons, data, step_h)


def peak_memory_mb() -> float:
    """The most memory this process has held."""
    if sys.platform != "win32":
        import resource

        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return peak / (1024**2 if sys.platform == "darwin" else 1024)
    import ctypes
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + [
            (name, ctypes.c_size_t)
            for name in ("peak", "now", "a", "b", "c", "d", "page", "peak_page")
        ]

    counters = Counters(cb=ctypes.sizeof(Counters))
    kernel = ctypes.windll.kernel32
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    kernel.K32GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
    kernel.K32GetProcessMemoryInfo(kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb)
    return counters.peak / 1024**2


def main() -> None:
    """Run both modes and compare with the targets."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--particles", type=int, default=DEFAULT_PARTICLES)
    n = parser.parse_args().particles
    daily = START + np.arange(10) * 24 * HOUR
    hourly = START + np.arange(217) * HOUR
    forcing = Forcing(field(daily, 1 / 12, 0.3, 24), field(hourly, 0.5, 6.0, 1))
    track = [Fix(T0 - h * HOUR, 15.0, 85.0 - 0.005 * h, True) for h in range(25)]
    load_config()
    # one short run first, so loading the model is not counted
    run_drift((15.0, 85.0), 1.0, T0, 1, n=10, track=track, forcing=forcing)
    print(f"{HOURS} h, {n:,} particles")
    slowest = 0.0
    for mode, fixes in (("physics", None), ("ai", track)):
        wall, cpu = time.perf_counter(), time.process_time()
        got = run_drift((15.0, 85.0), 1.0, T0, HOURS, n=n, track=fixes, forcing=forcing)
        for hour in (24, 48, 72):
            prob_grid(got.lat[hour], got.lon[hour], got.weights)
        wall, cpu = time.perf_counter() - wall, time.process_time() - cpu
        if got.mode != mode:
            raise RuntimeError(got.reason)
        slowest = max(slowest, wall)
        print(
            f"  {mode:7}  {wall:5.2f} s wall, {cpu:5.2f} s CPU, "
            f"about {cpu / THROTTLED_CPU:.0f} s at {THROTTLED_CPU} CPU"
        )
    memory = peak_memory_mb()
    print(f"  peak memory {memory:.0f} MB")
    fast, small = slowest < LIMIT_S, memory < LIMIT_MB
    print(f"  under {LIMIT_S:.0f} s: {fast}, under {LIMIT_MB:.0f} MB: {small}")


if __name__ == "__main__":
    main()

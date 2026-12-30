#!/usr/bin/env python3
import argparse
import json
import os
import subprocess
import sys
import tempfile
import threading
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLES = {
    "1080p60-h264": ["1920x1080", "60", "libx264", "yuv420p", []],
    "4k60-h264": ["3840x2160", "60", "libx264", "yuv420p", []],
    "4k60-hevc10": ["3840x2160", "60", "libx265", "yuv420p10le", []],
    "4k60-hevc10-hdr": ["3840x2160", "60", "libx265", "yuv420p10le", ["-x265-params", "log-level=error:hdr10=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc", "-color_primaries", "bt2020", "-color_trc", "smpte2084", "-colorspace", "bt2020nc"]],
    "4k60-av1": ["3840x2160", "60", "libsvtav1", "yuv420p10le", []],
}
TICKS = os.sysconf("SC_CLK_TCK")


def make(folder, name, seconds):
    size, fps, codec, pix, extra = SAMPLES[name]
    path = os.path.join(folder, f"{name}-{seconds}s.mkv")
    if os.path.exists(path):
        return path
    speed = ["-preset", "10"] if codec == "libsvtav1" else ["-preset", "ultrafast"]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc2=size={size}:rate={fps}:duration={seconds}", "-f", "lavfi", "-i", f"sine=440:duration={seconds}",
                    "-c:v", codec, *speed, "-b:v", "30M", "-pix_fmt", pix, *extra, "-c:a", "libopus", path + ".part.mkv"], check=True)
    os.rename(path + ".part.mkv", path)
    return path


def tree(pid):
    out = [pid]
    for p in subprocess.run(["pgrep", "-P", str(pid)], capture_output=True, text=True).stdout.split():
        out += tree(int(p))
    return out


def usage(pid):
    cpu = rss = 0
    for p in tree(pid):
        try:
            with open(f"/proc/{p}/stat") as f:
                s = f.read().rsplit(")", 1)[1].split()
            cpu += int(s[11]) + int(s[12])
            with open(f"/proc/{p}/smaps_rollup") as f:
                rss += next(int(line.split()[1]) for line in f if line.startswith("Pss:"))
        except (OSError, StopIteration, IndexError):
            pass
    return cpu / TICKS, rss / 1024


def gpu():
    r = subprocess.run(["nvidia-smi", "--query-gpu=utilization.gpu,utilization.decoder", "--format=csv,noheader,nounits"], capture_output=True, text=True)
    return [int(x) for x in r.stdout.split(",")] if r.returncode == 0 else None


def run(argv, env, seconds, started):
    p = subprocess.Popen(argv, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    lines, go = [], threading.Event()

    def read():
        for line in p.stdout:
            lines.append(line)
            if started in line:
                go.set()
    threading.Thread(target=read, daemon=True).start()
    if started:
        go.wait(20)
    else:
        time.sleep(3)
    c0, _ = usage(p.pid)
    t0, seen, ram = time.monotonic(), [], 0
    while time.monotonic() - t0 < seconds - 1 and p.poll() is None:
        time.sleep(1)
        g = gpu()
        if g:
            seen.append(g)
        ram = max(ram, usage(p.pid)[1])
    c1, _ = usage(p.pid)
    spent = time.monotonic() - t0
    try:
        p.wait(15)
    except subprocess.TimeoutExpired:
        p.kill()
    out = {"cpu%": round((c1 - c0) / spent * 100), "ramMB": round(ram)}
    if seen:
        out["gpu%"], out["dec%"] = (round(sum(x[i] for x in seen) / len(seen)) for i in (0, 1))
    for line in lines:
        at = line.find("BENCH {")
        if at >= 0:
            out.update(json.loads(line[at + 6:line.rindex("}") + 1]))
    return out


def main():
    ap = argparse.ArgumentParser(description="CPU, GPU, RAM and frames of QtMultimedia against mpv on generated samples, inside nested niri")
    ap.add_argument("--dir", required=True, help="where the samples are kept")
    ap.add_argument("--seconds", type=int, default=10)
    ap.add_argument("--hw", default="", help="QT_FFMPEG_DECODING_HW_DEVICE_TYPES, for example cuda or vaapi")
    ap.add_argument("--no-mpv", action="store_true")
    ap.add_argument("samples", nargs="*", default=list(SAMPLES))
    a = ap.parse_args()
    if not os.environ.get("SELL_NESTED"):
        sys.exit("run inside: eval \"$(scripts/dev-nested.sh --env)\"")
    os.makedirs(a.dir, exist_ok=True)
    env = dict(os.environ, BENCH_SECONDS=str(a.seconds))
    if a.hw:
        env["QT_FFMPEG_DECODING_HW_DEVICE_TYPES"] = a.hw
    for name in a.samples:
        f = make(a.dir, name, a.seconds + 6)
        env["BENCH_FILE"] = f
        with tempfile.TemporaryDirectory() as home:
            env["XDG_STATE_HOME"] = env["XDG_CACHE_HOME"] = home
            print(name, "qt ", run(["qs", "-n", "-p", os.path.join(REPO, "dev/play-bench")], env, a.seconds, "BENCH start"), flush=True)
            if not a.no_mpv:
                print(name, "mpv", run(["mpv", "--no-config", "--hwdec=auto", "--fs", "--mute=yes", "--really-quiet", f"--length={a.seconds + 4}", f], env, a.seconds, ""), flush=True)


if __name__ == "__main__":
    main()

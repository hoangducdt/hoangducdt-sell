#!/usr/bin/env python3
import os
import re
import subprocess
import sys

try:
    import gi
    gi.require_version("Gio", "2.0")
    from gi.repository import Gio, GLib
except (ImportError, ValueError):
    print("python-gobject is not installed", file=sys.stderr)
    sys.exit(3)

USAGE = "usage: dev/screen-cast-call.py screen|window|both PICTURE.png  (asks the desktop portal like an app would, saves one frame of the first stream)"
OBJECT = "/org/freedesktop/portal/desktop"


def through_portal(bus, types):
    sender = bus.get_unique_name()[1:].replace(".", "_")
    loop = GLib.MainLoop()

    def ask(method, sig, args, options):
        got = {}
        path = f"{OBJECT}/request/{sender}/try"
        options["handle_token"] = GLib.Variant("s", "try")

        def on_response(_c, _s, _p, _i, _n, params):
            got["it"] = params
            loop.quit()

        sub = bus.signal_subscribe("org.freedesktop.portal.Desktop", "org.freedesktop.portal.Request", "Response", path, None, Gio.DBusSignalFlags.NONE, on_response)
        bus.call_sync("org.freedesktop.portal.Desktop", OBJECT, "org.freedesktop.portal.ScreenCast", method, GLib.Variant(sig, (*args, options)), None, Gio.DBusCallFlags.NONE, -1, None)
        loop.run()
        bus.signal_unsubscribe(sub)
        return got["it"].unpack()

    code, res = ask("CreateSession", "(a{sv})", (), {"session_handle_token": GLib.Variant("s", "try")})
    if code == 0:
        session = res["session_handle"]
        code, res = ask("SelectSources", "(oa{sv})", (session,), {"types": GLib.Variant("u", types)})
    if code == 0:
        code, res = ask("Start", "(osa{sv})", (session, ""), {})
    return code, res


def main():
    kinds = {"screen": 1, "window": 2, "both": 3}
    if len(sys.argv) != 3 or sys.argv[1] not in kinds:
        print(USAGE, file=sys.stderr)
        return 2
    types, picture = kinds[sys.argv[1]], sys.argv[2]
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    code, res = through_portal(bus, types)
    print("response", code, res)
    if code != 0:
        return 1
    node = res["streams"][0][0]
    done = subprocess.run(["gst-launch-1.0", "-v", "pipewiresrc", f"path={node}", "num-buffers=1", "!", "glupload", "!", "glcolorconvert", "!", "gldownload", "!", "videoconvert", "!", "video/x-raw,format=RGB", "!", "filesink", f"location={picture}.raw"], timeout=30, check=False, capture_output=True, text=True)
    size = re.search(r"width=\(int\)(\d+), height=\(int\)(\d+)", done.stdout)
    if done.returncode != 0 or not size:
        print("frame failed", done.stdout, done.stderr)
        return 1
    width, height = int(size[1]), int(size[2])
    stride = (width * 3 + 3) // 4 * 4
    with open(picture + ".raw", "rb") as f:
        raw = f.read()
    os.remove(picture + ".raw")
    rows = b"".join(raw[y * stride:y * stride + width * 3] for y in range(height))
    subprocess.run(["magick", "-size", f"{width}x{height}", "-depth", "8", "rgb:-", picture], input=rows, check=True)
    print("frame", width, height)
    return 0


if __name__ == "__main__":
    sys.exit(main())

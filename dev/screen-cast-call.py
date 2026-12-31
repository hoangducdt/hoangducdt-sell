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

USAGE = "usage: dev/screen-cast-call.py BUS-NAME screen|window|both PICTURE.png  (asks a ScreenCast backend directly, saves one frame of the first stream; BUS-NAME is org.freedesktop.portal.Desktop or org.freedesktop.impl.portal.desktop.sell)"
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


def straight(bus, name, types):
    request, session = OBJECT + "/request/try/a", OBJECT + "/session/try/a"

    def ask(method, sig, *args):
        return bus.call_sync(name, OBJECT, "org.freedesktop.impl.portal.ScreenCast", method, GLib.Variant(sig, args), GLib.VariantType("(ua{sv})"), Gio.DBusCallFlags.NONE, 300000, None).unpack()

    code, res = ask("CreateSession", "(oosa{sv})", request, session, "", {})
    if code == 0:
        code, res = ask("SelectSources", "(oosa{sv})", request, session, "", {"types": GLib.Variant("u", types), "cursor_mode": GLib.Variant("u", 2)})
    if code == 0:
        code, res = ask("Start", "(oossa{sv})", request, session, "", "", {})
    return code, res


def main():
    kinds = {"screen": 1, "window": 2, "both": 3}
    if len(sys.argv) != 4 or sys.argv[2] not in kinds:
        print(USAGE, file=sys.stderr)
        return 2
    name, types, picture = sys.argv[1], kinds[sys.argv[2]], sys.argv[3]
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    code, res = through_portal(bus, types) if name == "org.freedesktop.portal.Desktop" else straight(bus, name, types)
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

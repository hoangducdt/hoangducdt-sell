#!/usr/bin/env python3
import sys

try:
    import gi
    gi.require_version("Gio", "2.0")
    from gi.repository import Gio, GLib
except (ImportError, ValueError):
    print("python-gobject is not installed", file=sys.stderr)
    sys.exit(3)

USAGE = "usage: dev/file-portal-call.py open|save|folder FOLDER  (asks org.freedesktop.portal.FileChooser on the session bus, prints the Response)"


def options(how, folder):
    o = {"handle_token": GLib.Variant("s", "selltry"), "current_folder": GLib.Variant("ay", folder.encode() + b"\0")}
    if how == "open":
        o["multiple"] = GLib.Variant("b", True)
        o["filters"] = GLib.Variant("a(sa(us))", [("Ảnh", [(0, "*.png"), (1, "image/jpeg")]), ("Mọi tệp", [(0, "*")])])
        o["choices"] = GLib.Variant("a(ssa(ss)s)", [("enc", "Mã", [("utf8", "UTF-8"), ("latin1", "Latin-1")], "utf8")])
    elif how == "folder":
        o["directory"] = GLib.Variant("b", True)
    else:
        o["current_name"] = GLib.Variant("s", "thử.txt")
    return o


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("open", "save", "folder"):
        print(USAGE, file=sys.stderr)
        return 2
    how, folder = sys.argv[1], sys.argv[2]
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    sender = bus.get_unique_name()[1:].replace(".", "_")
    path = f"/org/freedesktop/portal/desktop/request/{sender}/selltry"
    loop = GLib.MainLoop()
    result = {}

    def on_response(_conn, _sender, _path, _iface, _signal, params):
        result["code"], result["results"] = params.unpack()
        loop.quit()

    bus.signal_subscribe("org.freedesktop.portal.Desktop", "org.freedesktop.portal.Request", "Response", path, None, Gio.DBusSignalFlags.NONE, on_response)
    method = "SaveFile" if how == "save" else "OpenFile"
    bus.call_sync("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop", "org.freedesktop.portal.FileChooser", method,
                  GLib.Variant("(ssa{sv})", ("", "Thử: " + how, options(how, folder))), GLib.VariantType("(o)"), Gio.DBusCallFlags.NONE, -1, None)
    GLib.timeout_add_seconds(300, loop.quit)
    loop.run()
    if not result:
        print("no Response")
        return 1
    print("response", result["code"], result["results"])
    return 0


if __name__ == "__main__":
    sys.exit(main())

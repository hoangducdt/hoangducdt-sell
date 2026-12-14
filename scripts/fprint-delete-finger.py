#!/usr/bin/env python3
# Delete one enrolled fingerprint of the current user (Settings → fingerprints, 5.87): fprintd's CLI only
# deletes them all. Claim the default reader, DeleteEnrolledFinger, Release — on one D-Bus connection (a
# claim ends with its connection). polkit asks for the password (net.reactivated.fprint.device.enroll).
# Exit: 0 done · 2 bad finger name · 3 no python-gobject · 4 fprintd / D-Bus error (message on stderr)
import sys

FINGERS = {"left-thumb", "left-index-finger", "left-middle-finger", "left-ring-finger", "left-little-finger",
           "right-thumb", "right-index-finger", "right-middle-finger", "right-ring-finger", "right-little-finger"}

if len(sys.argv) != 2 or sys.argv[1] not in FINGERS:
    print("usage: fprint-delete-finger.py <finger>", file=sys.stderr)
    sys.exit(2)
try:
    import gi
    gi.require_version("Gio", "2.0")
    from gi.repository import Gio, GLib
except (ImportError, ValueError):
    print("python-gobject is not installed", file=sys.stderr)
    sys.exit(3)

NAME = "net.reactivated.Fprint"
ASK = Gio.DBusCallFlags.ALLOW_INTERACTIVE_AUTHORIZATION
try:
    bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
    mgr = Gio.DBusProxy.new_sync(bus, Gio.DBusProxyFlags.NONE, None, NAME, "/net/reactivated/Fprint/Manager", NAME + ".Manager", None)
    path = mgr.call_sync("GetDefaultDevice", None, Gio.DBusCallFlags.NONE, -1, None).unpack()[0]
    dev = Gio.DBusProxy.new_sync(bus, Gio.DBusProxyFlags.NONE, None, NAME, path, NAME + ".Device", None)
    dev.call_sync("Claim", GLib.Variant("(s)", ("",)), ASK, -1, None)
    try:
        dev.call_sync("DeleteEnrolledFinger", GLib.Variant("(s)", (sys.argv[1],)), ASK, -1, None)
    finally:
        dev.call_sync("Release", None, Gio.DBusCallFlags.NONE, -1, None)
except GLib.Error as e:
    print(e.message, file=sys.stderr)
    sys.exit(4)

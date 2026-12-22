#!/usr/bin/env python3
import argparse
import os
import sys
import time

import dbus
import dbus.mainloop.glib
import dbus.service
from gi.repository import GLib

USAGE = """A throwaway MPRIS player for the nested session's bus: mpris-fake.py <name> [options].

- Plays nothing: it keeps a position, moves to the next track by itself at the end, and logs
  every call and volume change to stdout ("<seconds> pause", "<seconds> volume 0.40").
- Refuses to start outside a nested session (after eval of dev-nested.sh --env or headless.sh env).
"""
ROOT, PLAYER, PROPS = "org.mpris.MediaPlayer2", "org.mpris.MediaPlayer2.Player", "org.freedesktop.DBus.Properties"


class Fake(dbus.service.Object):
    def __init__(self, bus, args):
        self.args, self.start = args, time.monotonic()
        self.track, self.playing, self.volume = 1, True, 0.8
        self.base, self.since = args.position, time.monotonic()
        self.bus_name = dbus.service.BusName(f"{ROOT}.{args.name}", bus)
        super().__init__(self.bus_name, "/org/mpris/MediaPlayer2")
        GLib.timeout_add(50, self.advance)

    def log(self, text):
        print(f"{time.monotonic() - self.start:.2f} {text}", flush=True)

    def position(self):
        return self.base + (time.monotonic() - self.since if self.playing else 0)

    def advance(self):
        if self.playing and self.args.length and self.position() >= self.args.length:
            self.go(self.track + 1, "ended")
        return True

    def go(self, track, why):
        self.track, self.base, self.since = max(1, track), 0, time.monotonic()
        self.log(f"track {self.track} ({why})")
        self.changed("Metadata")

    def play_state(self, on, why):
        self.log(why)
        self.base, self.since, self.playing = self.position(), time.monotonic(), on
        self.changed("PlaybackStatus")

    def player(self):
        meta = {"mpris:trackid": dbus.ObjectPath(f"/fake/{self.track}"), "xesam:title": f"Bài {self.track}",
                "xesam:artist": dbus.Array([self.args.name], signature="s")}
        if self.args.length:
            meta["mpris:length"] = dbus.Int64(self.args.length * 1000000)
        out = {"PlaybackStatus": "Playing" if self.playing else "Paused", "Rate": 1.0, "MinimumRate": 1.0, "MaximumRate": 1.0,
               "Metadata": dbus.Dictionary(meta, signature="sv"), "Position": dbus.Int64(self.position() * 1000000),
               "CanGoNext": True, "CanGoPrevious": True, "CanPlay": True, "CanPause": True, "CanSeek": True, "CanControl": True}
        if not self.args.no_volume:
            out["Volume"] = self.volume
        return out

    def changed(self, key):
        self.PropertiesChanged(PLAYER, {key: self.player()[key]}, [])

    @dbus.service.signal(PROPS, signature="sa{sv}as")
    def PropertiesChanged(self, interface, changed, invalidated):
        pass

    @dbus.service.signal(PLAYER, signature="x")
    def Seeked(self, position):
        pass

    @dbus.service.method(PROPS, in_signature="ss", out_signature="v")
    def Get(self, interface, name):
        return self.GetAll(interface)[name]

    @dbus.service.method(PROPS, in_signature="s", out_signature="a{sv}")
    def GetAll(self, interface):
        if interface == PLAYER:
            return self.player()
        return {"Identity": self.args.name, "CanQuit": False, "CanRaise": False, "HasTrackList": False,
                "SupportedUriSchemes": dbus.Array([], signature="s"), "SupportedMimeTypes": dbus.Array([], signature="s")}

    @dbus.service.method(PROPS, in_signature="ssv")
    def Set(self, interface, name, value):
        if name == "Volume":
            self.volume = float(value)
            self.log(f"volume {self.volume:.2f}")
            self.changed("Volume")

    @dbus.service.method(PLAYER)
    def Pause(self):
        self.play_state(False, "pause")

    @dbus.service.method(PLAYER)
    def Play(self):
        self.play_state(True, "play")

    @dbus.service.method(PLAYER)
    def PlayPause(self):
        self.play_state(not self.playing, "playpause")

    @dbus.service.method(PLAYER)
    def Stop(self):
        self.play_state(False, "stop")

    @dbus.service.method(PLAYER)
    def Next(self):
        self.go(self.track + 1, "next")

    @dbus.service.method(PLAYER)
    def Previous(self):
        self.go(self.track - 1, "previous")

    @dbus.service.method(PLAYER, in_signature="ox")
    def SetPosition(self, _track, position):
        self.base, self.since = position / 1000000, time.monotonic()
        self.log(f"seek {self.base:.1f}")
        self.Seeked(position)


def main():
    p = argparse.ArgumentParser(usage=USAGE)
    p.add_argument("name")
    p.add_argument("--length", type=float, default=0)
    p.add_argument("--position", type=float, default=0)
    p.add_argument("--no-volume", action="store_true")
    args = p.parse_args()
    if not any(d in os.environ.get("XDG_RUNTIME_DIR", "") for d in ("hoangducdt-nested", "hoangducdt-headless")):
        print(USAGE, file=sys.stderr)
        return 2
    dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
    fake = Fake(dbus.SessionBus(), args)
    fake.log("start")
    GLib.MainLoop().run()
    return 0


if __name__ == "__main__":
    sys.exit(main())

# Sell's OneDrive in Nautilus (docs/6.159.8.3-onedrive-file-manager.md): on files and folders of the
# OneDrive mount, the right-click menu has "Always keep on this device" / "Free up space", and each
# file carries an emblem for where it is (only in the cloud, on this device, always kept, syncing,
# conflict). It talks to the mount only through the extended attributes user.sell.* (docs/6.159.6-
# onedrive-pin-free-cache.md); anything else is left alone.
#
# Installed into ~/.local/share/nautilus-python/extensions/ (needs nautilus-python); the emblems into
# ~/.local/share/icons/hicolor/scalable/emblems/. The pure part (state → emblem, menu, words) is tested
# without Nautilus: tests/onedrive-nautilus.test.js.

import json
import os
import threading

try:  # (no require_version: nautilus-python has picked the API already — Nautilus 51 is 4.1, not 4.0)
    from gi.repository import GLib, GObject, Nautilus
except ImportError:  # the tests: no Nautilus
    Nautilus = None

STATE = "user.sell.state"
PINNED = "user.sell.pinned"

WORDS = {
    "vi": {"pin": "Luôn giữ trên máy", "unpin": "Thôi luôn giữ trên máy", "free": "Giải phóng dung lượng"},
    "en": {"pin": "Always keep on this device", "unpin": "Stop always keeping on this device", "free": "Free up space"},
    "zh": {"pin": "始终保留在此设备上", "unpin": "不再始终保留在此设备上", "free": "释放空间"},
}


def language(config_path=None):
    """The shell's language (appearance.language in ~/.config/hoangducdt/config.json), vi by default."""
    path = config_path or os.path.join(
        os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "hoangducdt", "config.json")
    try:
        with open(path, encoding="utf-8") as f:
            lang = ((json.load(f).get("appearance") or {}).get("language")) or "vi"
    except (OSError, ValueError, AttributeError):
        lang = "vi"
    return lang if lang in WORDS else "vi"


def emblem(state, is_dir):
    """The emblem for a state of user.sell.state ("" = none). A folder only shows "always kept"."""
    if state == "conflict":
        return "sell-onedrive-conflict"
    if state in ("dirty", "local"):
        return "sell-onedrive-syncing"
    if state == "pinned":
        return "sell-onedrive-pinned"
    if is_dir:
        return ""
    if state == "available":
        return "sell-onedrive-available"
    if state in ("online", "partial"):
        return "sell-onedrive-online"
    return ""


def menu(items):
    """What the menu offers for the selection: items = [(state, pinned, is_dir)] of files on the mount.
    → a list of "pin" / "unpin" / "free"; nothing when one of them is not on the mount (None)."""
    if not items or any(i is None for i in items):
        return []
    out = ["unpin" if all(pinned for _, pinned, _ in items) else "pin"]
    if any(is_dir or pinned or state != "online" for state, pinned, is_dir in items):
        out.append("free")
    return out


def read(path):
    """(state, pinned, is_dir) of a path on the mount, or None elsewhere."""
    try:
        state = os.getxattr(path, STATE).decode()
        pinned = os.getxattr(path, PINNED).decode() == "1"
    except OSError:
        return None
    return state, pinned, os.path.isdir(path)


def apply(action, paths):
    """Pins, unpins or frees paths (a folder: all it holds). A file changed here and not uploaded yet is
    never freed (EBUSY): it stays, which is what the user wants anyway."""
    attr, value = (STATE, b"online") if action == "free" else (PINNED, b"1" if action == "pin" else b"0")
    for p in paths:
        try:
            os.setxattr(p, attr, value)
        except OSError:
            pass


if Nautilus is not None:

    def _path(f):
        loc = f.get_location()
        return loc.get_path() if loc is not None and f.get_uri_scheme() == "file" else None

    class SellOneDrive(GObject.GObject, Nautilus.MenuProvider, Nautilus.InfoProvider):
        def update_file_info(self, file):
            p = _path(file)
            info = read(p) if p else None
            if info:
                name = emblem(info[0], info[2])
                if name:
                    file.add_emblem(name)
            return Nautilus.OperationResult.COMPLETE

        def get_file_items(self, files):
            paths = [_path(f) for f in files]
            if not paths or None in paths:
                return []
            actions = menu([read(p) for p in paths])
            words = WORDS[language()]
            out = []
            for a in actions:
                item = Nautilus.MenuItem(name="SellOneDrive::" + a, label=words[a])
                item.connect("activate", self._run, a, paths, files)
                out.append(item)
            return out

        def _run(self, _item, action, paths, files):
            def work():
                apply(action, paths)
                GLib.idle_add(lambda: [f.invalidate_extension_info() for f in files] and False)

            threading.Thread(target=work, daemon=True).start()

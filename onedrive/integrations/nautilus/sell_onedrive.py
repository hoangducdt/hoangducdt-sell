# Sell's OneDrive in Nautilus (docs/6.159.8.3-onedrive-file-manager.md): on files and folders of the
# OneDrive mount, the right-click menu has "Always keep on this device" / "Free up space" (and, on one
# item already in the cloud, "Share" (copy a view-only / an editable link) / "View online" — docs/6.159.11-onedrive-like-microsoft.md), and each
# file carries an emblem for where it is (only in the cloud, on this device, always kept, syncing,
# conflict). It talks to the mount only through the extended attributes user.sell.* (docs/6.159.6-
# onedrive-pin-free-cache.md) and, for a link or a page, its socket (docs/6.159.7-onedrive-ipc.md);
# anything else is left alone.
#
# Installed into ~/.local/share/nautilus-python/extensions/ (needs nautilus-python); the emblems into
# ~/.local/share/icons/hicolor/scalable/emblems/. The pure part (state → emblem, menu, words) is tested
# without Nautilus: tests/onedrive-nautilus.test.js.

import json
import os

try:  # (no require_version: nautilus-python has picked the API already — Nautilus 51 is 4.1, not 4.0)
    import gi
    gi.require_version("Gdk", "4.0")
    from gi.repository import Gdk, Gio, GLib, GObject, Nautilus
except ImportError:  # the tests: no Nautilus
    Nautilus = None

STATE = "user.sell.state"
PINNED = "user.sell.pinned"

WORDS = {
    "vi": {"pin": "Luôn giữ trên máy", "unpin": "Thôi luôn giữ trên máy", "free": "Giải phóng dung lượng",
           "share": "Chia sẻ", "shareView": "Sao chép liên kết chỉ xem",
           "shareEdit": "Sao chép liên kết có thể chỉnh sửa", "web": "Xem trực tuyến",
           "copied": "Đã sao chép liên kết", "copiedBody": "Ai có liên kết này đều xem được",
           "copiedEditBody": "Ai có liên kết này đều xem và chỉnh sửa được",
           "failed": "Chưa lấy được liên kết, thử lại sau"},
    "en": {"pin": "Always keep on this device", "unpin": "Stop always keeping on this device", "free": "Free up space",
           "share": "Share", "shareView": "Copy view-only link",
           "shareEdit": "Copy link that can edit", "web": "View online",
           "copied": "Link copied", "copiedBody": "Anyone with this link can view it",
           "copiedEditBody": "Anyone with this link can view and edit it",
           "failed": "Couldn't get the link, try again later"},
    "zh": {"pin": "始终保留在此设备上", "unpin": "不再始终保留在此设备上", "free": "释放空间",
           "share": "共享", "shareView": "复制仅查看链接",
           "shareEdit": "复制可编辑链接", "web": "在线查看",
           "copied": "已复制链接", "copiedBody": "任何拥有此链接的人都可以查看",
           "copiedEditBody": "任何拥有此链接的人都可以查看和编辑",
           "failed": "暂时无法获取链接，请稍后重试"},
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
    """The emblem for a state of user.sell.state ("" = none); a folder's adds up what it holds (the daemon)."""
    if state == "conflict":
        return "sell-onedrive-conflict"
    if state in ("dirty", "local"):
        return "sell-onedrive-syncing"
    if state == "pinned":
        return "sell-onedrive-pinned"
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
    if len(items) == 1 and items[0][0] != "local":  # (made here, not uploaded yet: no link, no page)
        out += ["share", "web"]
    return out


# the Share submenu: its items → the daemon's command (a link anyone can view / anyone can edit)
SHARE = {"shareView": "share", "shareEdit": "shareEdit"}


def socket_path():
    return os.path.join(os.environ.get("XDG_RUNTIME_DIR") or "/run/user/%d" % os.getuid(), "hoangducdt", "onedrive.sock")


def ask(cmd, path):
    """The line sent to the daemon's socket (one JSON line each way)."""
    return (json.dumps({"cmd": cmd, "path": path}) + "\n").encode()


def answer(line):
    """The daemon's result from its answer line, or None (refused, an error, garbage)."""
    try:
        a = json.loads(line or "{}")
    except ValueError:
        return None
    return a.get("result") if isinstance(a, dict) and a.get("ok") else None


def read(path):
    """(state, pinned, is_dir) of a path on the mount, or None elsewhere."""
    try:
        state = os.getxattr(path, STATE).decode()
        pinned = os.getxattr(path, PINNED).decode() == "1"
    except OSError:
        return None
    return state, pinned, os.path.isdir(path)


def apply(action, paths):
    """Pins, unpins or frees paths (a folder: all it holds) — straight on the mount, when the daemon's
    socket can't be reached. A file changed here and not uploaded yet is never freed (EBUSY): it stays,
    which is what the user wants anyway."""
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
                if a == "share":  # (a submenu: view only, or can edit — as OneDrive's own Share)
                    sub = Nautilus.Menu()
                    for kind in SHARE:
                        k = Nautilus.MenuItem(name="SellOneDrive::" + kind, label=words[kind])
                        k.connect("activate", self._run, kind, paths, files)
                        sub.append_item(k)
                    item.set_submenu(sub)
                else:
                    item.connect("activate", self._run, a, paths, files)
                out.append(item)
            return out

        def _run(self, _item, action, paths, files):
            # (never a Python thread: nautilus-python holds the interpreter while Nautilus waits, so a
            # thread only moves when Nautilus next calls in — everything here runs on its main loop)
            if action in SHARE or action == "web":
                return self._link(action, paths[0])
            left = list(paths)

            def next_one(_result=None):
                if not left:
                    for f in files:
                        f.invalidate_extension_info()
                    return
                p = left.pop(0)
                request_async(action, p, next_one, fallback=lambda: (apply(action, [p]), next_one()))
            next_one()

        def _link(self, action, path):
            words = WORDS[language()]

            def done(result):
                url = (result or {}).get("url")
                if not url:
                    notify(words["failed"], "")
                elif action == "web":
                    Gio.AppInfo.launch_default_for_uri(url, None)
                else:
                    Gdk.Display.get_default().get_clipboard().set(url)
                    notify(words["copied"], words["copiedEditBody" if action == "shareEdit" else "copiedBody"])
            request_async(SHARE.get(action, action), path, done)

    def request_async(cmd, path, done, fallback=None):
        """Asks the daemon on Nautilus's main loop; done(result or None). No daemon: fallback() if given."""
        client = Gio.SocketClient()
        client.set_timeout(60)

        def connected(c, res):
            try:
                conn = c.connect_finish(res)
            except GLib.Error:
                return fallback() if fallback else done(None)
            reader = Gio.DataInputStream.new(conn.get_input_stream())

            def got(r, res2):
                try:
                    line, _ = r.read_line_finish_utf8(res2)
                except GLib.Error:
                    line = None
                conn.close(None)
                done(answer(line))

            def sent(o, res3):
                try:
                    o.write_bytes_finish(res3)
                except GLib.Error:
                    conn.close(None)
                    return done(None)
                reader.read_line_async(GLib.PRIORITY_DEFAULT, None, got)
            conn.get_output_stream().write_bytes_async(GLib.Bytes.new(ask(cmd, path)), GLib.PRIORITY_DEFAULT, None, sent)
        client.connect_async(Gio.UnixSocketAddress.new(socket_path()), None, connected)

    def notify(summary, body):
        """A desktop notification (the shell shows it)."""
        try:
            Gio.bus_get_sync(Gio.BusType.SESSION, None).call(
                "org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications",
                "Notify", GLib.Variant("(susssasa{sv}i)", ("OneDrive", 0, "folder-cloud", summary, body, [], {}, 5000)),
                None, Gio.DBusCallFlags.NONE, -1, None, None, None)
        except GLib.Error:
            pass

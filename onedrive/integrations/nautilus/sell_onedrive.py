import json
import os

try:
    import gi
    gi.require_version("Gdk", "4.0")
    gi.require_version("Gtk", "4.0")
    from gi.repository import Gdk, Gio, GLib, GObject, Gtk, Nautilus
except ImportError:
    Nautilus = None

STATE = "user.sell.state"
PINNED = "user.sell.pinned"

APP = "Hoàng Đức Sell"

WORDS = {
    "vi": {"pin": "Luôn giữ trên máy", "unpin": "Thôi luôn giữ trên máy", "free": "Giải phóng dung lượng",
           "share": "Chia sẻ", "shareView": "Sao chép liên kết chỉ xem",
           "shareEdit": "Sao chép liên kết có thể chỉnh sửa", "web": "Xem trực tuyến",
           "copied": "Đã sao chép liên kết", "copiedBody": "Ai có liên kết này đều xem được",
           "copiedEditBody": "Ai có liên kết này đều xem và chỉnh sửa được",
           "failed": "Chưa lấy được liên kết, thử lại sau",
           "versions": "Lịch sử phiên bản", "current": "Bản hiện tại", "open": "Mở", "restore": "Khôi phục",
           "restored": "Đã khôi phục phiên bản", "noVersions": "Chưa lấy được lịch sử phiên bản, thử lại sau",
           "loading": "Đang tải lịch sử phiên bản…", "pinFailed": "Chưa luôn giữ trên máy được %d mục",
           "unpinFailed": "Chưa thôi luôn giữ được %d mục", "freeFailed": "Chưa giải phóng được %d mục"},
    "en": {"pin": "Always keep on this device", "unpin": "Stop always keeping on this device", "free": "Free up space",
           "share": "Share", "shareView": "Copy view-only link",
           "shareEdit": "Copy link that can edit", "web": "View online",
           "copied": "Link copied", "copiedBody": "Anyone with this link can view it",
           "copiedEditBody": "Anyone with this link can view and edit it",
           "failed": "Couldn't get the link, try again later",
           "versions": "Version history", "current": "Current version", "open": "Open", "restore": "Restore",
           "restored": "Version restored", "noVersions": "Couldn't get the version history, try again later",
           "loading": "Loading version history…", "pinFailed": "Couldn't always keep %d items on this device",
           "unpinFailed": "Couldn't stop always keeping %d items", "freeFailed": "Couldn't free up %d items"},
    "zh": {"pin": "始终保留在此设备上", "unpin": "不再始终保留在此设备上", "free": "释放空间",
           "share": "共享", "shareView": "复制仅查看链接",
           "shareEdit": "复制可编辑链接", "web": "在线查看",
           "copied": "已复制链接", "copiedBody": "任何拥有此链接的人都可以查看",
           "copiedEditBody": "任何拥有此链接的人都可以查看和编辑",
           "failed": "暂时无法获取链接，请稍后重试",
           "versions": "版本历史记录", "current": "当前版本", "open": "打开", "restore": "还原",
           "restored": "已还原版本", "noVersions": "暂时无法获取版本历史记录，请稍后重试",
           "loading": "正在加载版本历史记录…", "pinFailed": "有 %d 项未能始终保留在此设备上",
           "unpinFailed": "有 %d 项未能取消始终保留", "freeFailed": "有 %d 项未能释放空间"},
}


def language(config_path=None):
    path = config_path or os.path.join(
        os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "hoangducdt", "config.json")
    try:
        with open(path, encoding="utf-8") as f:
            lang = ((json.load(f).get("appearance") or {}).get("language")) or "vi"
    except (OSError, ValueError, AttributeError):
        lang = "vi"
    return lang if lang in WORDS else "vi"


def emblem(state, is_dir):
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
    if not items or any(i is None for i in items):
        return []
    out = ["unpin" if all(pinned for _, pinned, _ in items) else "pin"]
    if any(is_dir or pinned or state != "online" for state, pinned, is_dir in items):
        out.append("free")
    if len(items) == 1 and items[0][0] != "local":
        out += ["share", "web"]
        if not items[0][2]:
            out.append("versions")
    return out


SHARE = {"shareView": "share", "shareEdit": "shareEdit"}


def account(path, mounts=None):
    if mounts is None:
        try:
            with open("/proc/self/mounts", encoding="utf-8", errors="surrogateescape") as f:
                mounts = f.read()
        except OSError:
            mounts = ""
    for line in mounts.splitlines():
        part = line.split(" ")
        if len(part) < 3 or part[2] != "fuse.gdrive":
            continue
        at = part[1].replace("\\040", " ").replace("\\011", "\t").replace("\\012", "\n").replace("\\134", "\\")
        if path == at or path.startswith(at + "/"):
            return "gdrive"
    return "onedrive"


def socket_path(path):
    run = os.environ.get("XDG_RUNTIME_DIR") or "/run/user/%d" % os.getuid()
    return os.path.join(run, "hoangducdt", account(path) + ".sock")


def ask(cmd, path, version=None):
    req = {"cmd": cmd, "path": path}
    if version:
        req["version"] = version
    return (json.dumps(req) + "\n").encode()


def shown(s):
    return "".join(c for c in str(s) if not (ord(c) < 0x20 or 0x7F <= ord(c) <= 0x9F or c in
                                             "\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069"))


def notice_body(text):
    return shown(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _size(n):
    for unit in ("B", "KiB", "MiB", "GiB"):
        if n < 1024 or unit == "GiB":
            return "%d %s" % (n, unit) if unit == "B" else "%.1f %s" % (n, unit)
        n /= 1024.0


DATE_FORMAT = {"vi": "%d/%m/%Y %H:%M", "en": "%m/%d/%Y %H:%M", "zh": "%Y-%m-%d %H:%M"}


def version_rows(result, lang, utc_offset=None):
    import calendar
    import time
    rows = []
    fmt = DATE_FORMAT.get(lang, DATE_FORMAT["vi"])
    for i, v in enumerate((result or {}).get("versions") or []):
        try:
            t = calendar.timegm(time.strptime(v.get("at", ""), "%Y-%m-%dT%H:%M:%SZ"))
        except ValueError:
            continue
        when = time.strftime(fmt, time.gmtime(t + utc_offset)) if utc_offset is not None else time.strftime(fmt, time.localtime(t))
        detail = _size(int(v.get("size") or 0)) + (" · " + shown(v["by"]) if v.get("by") else "")
        rows.append({"id": v.get("id", ""), "when": when, "detail": detail, "current": i == 0})
    return rows


def answer(line):
    try:
        a = json.loads(line or "{}")
    except ValueError:
        return None
    return a.get("result") if isinstance(a, dict) and a.get("ok") else None


def read(path):
    try:
        state = os.getxattr(path, STATE).decode()
        pinned = os.getxattr(path, PINNED).decode() == "1"
    except OSError:
        return None
    return state, pinned, os.path.isdir(path)


ATTRS = "xattr::sell.state,xattr::sell.pinned,standard::type"


def from_attrs(state, pinned, is_dir):
    if not state:
        return None
    return state, pinned == "1", bool(is_dir)


def info_later(path, done, query):
    query(path, lambda state, pinned, is_dir: done(from_attrs(state, pinned, is_dir)))


def apply(action, paths):
    attr, value = (STATE, b"online") if action == "free" else (PINNED, b"1" if action == "pin" else b"0")
    failed = []
    for p in paths:
        try:
            os.setxattr(p, attr, value)
        except OSError:
            failed.append(p)
    return failed


def failed_notice(action, failed, lang):
    if not failed:
        return None
    names = [os.path.basename(p.rstrip("/")) for p in failed]
    body = ", ".join(names[:3]) + (", …" if len(names) > 3 else "")
    return [WORDS[lang][action + "Failed"] % len(failed), body]


if Nautilus is not None:

    def _path(f):
        loc = f.get_location()
        return loc.get_path() if loc is not None and f.get_uri_scheme() == "file" else None

    def _emblem(file, info):
        if info:
            name = emblem(info[0], info[2])
            if name:
                file.add_emblem(name)

    class SellOneDrive(GObject.GObject, Nautilus.MenuProvider, Nautilus.InfoProvider):
        def __init__(self):
            super().__init__()
            self._pending = Gio.Cancellable()

        def update_file_info_full(self, provider, handle, closure, file):
            p = _path(file)
            if not p or not file.is_directory():
                _emblem(file, read(p) if p else None)
                return Nautilus.OperationResult.COMPLETE

            cancel = self._pending

            def query(path, cb):
                def finished(gf, res):
                    try:
                        i = gf.query_info_finish(res)
                    except GLib.Error:
                        if cancel.is_cancelled():
                            return
                        cb(None, None, False)
                        return
                    cb(i.get_attribute_string("xattr::sell.state"), i.get_attribute_string("xattr::sell.pinned"),
                       i.get_file_type() == Gio.FileType.DIRECTORY)

                Gio.File.new_for_path(path).query_info_async(ATTRS, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT,
                                                             cancel, finished)

            def done(info):
                _emblem(file, info)
                Nautilus.info_provider_update_complete_invoke(closure, provider, handle, Nautilus.OperationResult.COMPLETE)

            info_later(p, done, query)
            return Nautilus.OperationResult.IN_PROGRESS

        def cancel_update(self, provider, handle):
            self._pending.cancel()
            self._pending = Gio.Cancellable()

        def get_file_items(self, files):
            paths = [_path(f) for f in files]
            if not paths or None in paths:
                return []
            actions = menu([read(p) for p in paths])
            words = WORDS[language()]
            out = []
            for a in actions:
                item = Nautilus.MenuItem(name="SellOneDrive::" + a, label=words[a])
                if a == "share":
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
            if action in SHARE or action == "web":
                return self._link(action, paths[0])
            if action == "versions":
                return self._versions(paths[0])
            left = list(paths)
            failed = []

            def next_one():
                if not left:
                    for f in files:
                        f.invalidate_extension_info()
                    note = failed_notice(action, failed, language())
                    if note:
                        notify(*note)
                    return
                p = left.pop(0)

                def done(result):
                    if result is None:
                        failed.append(p)
                    next_one()
                request_async(action, p, done, fallback=lambda: (failed.extend(apply(action, [p])), next_one()))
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

        def _versions(self, path):
            words = WORDS[language()]
            win = Gtk.Window(title=words["versions"] + " — " + os.path.basename(path))
            win.set_default_size(480, 420)
            loading = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12, valign=Gtk.Align.CENTER)
            spinner = Gtk.Spinner()
            spinner.start()
            loading.append(spinner)
            loading.append(Gtk.Label(label=words["loading"]))
            win.set_child(loading)
            win.present()

            def got(result):
                rows = version_rows(result, language())
                if not rows:
                    win.close()
                    return notify(words["noVersions"], "")
                listbox = Gtk.ListBox(selection_mode=Gtk.SelectionMode.NONE)
                listbox.add_css_class("boxed-list")
                for r in rows:
                    line = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12,
                                   margin_top=8, margin_bottom=8, margin_start=12, margin_end=12)
                    text = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, hexpand=True)
                    when = Gtk.Label(label=r["when"], xalign=0)
                    when.add_css_class("heading")
                    detail = Gtk.Label(label=(words["current"] + " · " if r["current"] else "") + r["detail"], xalign=0)
                    detail.add_css_class("dim-label")
                    text.append(when)
                    text.append(detail)
                    line.append(text)
                    btn = Gtk.Button(label=words["open"], valign=Gtk.Align.CENTER)
                    if r["current"]:
                        btn.connect("clicked", lambda _b: Gio.AppInfo.launch_default_for_uri(GLib.filename_to_uri(path, None), None))
                    else:
                        btn.connect("clicked", lambda _b, vid=r["id"]: request_async(
                            "openVersion", path, lambda res: res and res.get("file") and Gio.AppInfo.launch_default_for_uri(
                                GLib.filename_to_uri(res["file"], None), None), version=vid))
                    line.append(btn)
                    if not r["current"]:
                        rb = Gtk.Button(label=words["restore"], valign=Gtk.Align.CENTER)
                        rb.add_css_class("suggested-action")

                        def restored(res, w=win):
                            if res is None:
                                return notify(words["noVersions"], "")
                            notify(words["restored"], os.path.basename(path))
                            w.close()
                        rb.connect("clicked", lambda _b, vid=r["id"]: request_async("restoreVersion", path, restored, version=vid))
                        line.append(rb)
                    listbox.append(line)
                scroll = Gtk.ScrolledWindow(vexpand=True, margin_top=12, margin_bottom=12, margin_start=12, margin_end=12)
                scroll.set_child(listbox)
                win.set_child(scroll)
            request_async("versions", path, got)

    def request_async(cmd, path, done, fallback=None, version=None):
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
            conn.get_output_stream().write_bytes_async(GLib.Bytes.new(ask(cmd, path, version)), GLib.PRIORITY_DEFAULT, None, sent)
        client.connect_async(Gio.UnixSocketAddress.new(socket_path(path)), None, connected)

    def notify(summary, body):
        try:
            body = notice_body(body)
            Gio.bus_get_sync(Gio.BusType.SESSION, None).call(
                "org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications",
                "Notify", GLib.Variant("(susssasa{sv}i)", (APP, 0, "folder-cloud", summary, body, [], {}, 5000)),
                None, Gio.DBusCallFlags.NONE, -1, None, None, None)
        except GLib.Error:
            pass

#!/usr/bin/env python3
import os
import sys
import tempfile
from gi.repository import Gio, GLib
import xml.etree.ElementTree as ET

ROOT, U = "/org/freedesktop/UDisks2", "org.freedesktop.UDisks2."
SPEC = ET.parse("/usr/share/dbus-1/interfaces/org.freedesktop.UDisks2.xml").getroot()
MIB = 1 << 20
PLAIN = {i.get("name"): ET.tostring(i, encoding="unicode") for i in SPEC.iter("interface")}
INFO = {n: Gio.DBusNodeInfo.new_for_xml("<node>" + x + "</node>").interfaces[0] for n, x in PLAIN.items()}
OM = Gio.DBusNodeInfo.new_for_xml('<node><interface name="org.freedesktop.DBus.ObjectManager"><method name="GetManagedObjects"><arg type="a{oa{sa{sv}}}" direction="out"/></method><signal name="InterfacesAdded"><arg type="o"/><arg type="a{sa{sv}}"/></signal><signal name="InterfacesRemoved"><arg type="o"/><arg type="as"/></signal></interface></node>').interfaces[0]
bus, objects, held, log = None, {}, {}, open(sys.argv[1], "w", buffering=1)
store = tempfile.TemporaryFile()
store.truncate(600 * MIB)
seen = [0]


def empty(t):
    return {"b": False, "y": 0, "n": 0, "q": 0, "i": 0, "u": 0, "x": 0, "t": 0, "d": 0.0, "s": "", "o": "/", "g": ""}.get(t[0], () if t[0] == "(" else {} if t.startswith("a{") else [])


def path(kind, name): return f"{ROOT}/{kind}/{name}"


def text(s): return list(s.encode()) + [0]


def props(face, given):
    out = {}
    for p in INFO[U + face].properties:
        v = given.get(p.name, empty(p.signature))
        out[p.name] = GLib.Variant(p.signature, tuple(empty(x) for x in p.signature.strip("()")) if v == () else v)
    return out


def changed():
    bus.emit_signal(None, ROOT, "org.freedesktop.DBus.ObjectManager", "InterfacesRemoved", GLib.Variant("(oas)", (ROOT, [])))


def put(p, faces):
    fresh = p not in objects
    objects[p] = faces
    for f in faces:
        if (p, f) not in held:
            held[(p, f)] = bus.register_object(p, INFO[U + f], call, lambda c, s, o, i, k: objects[o][i[len(U):]][k], None)
    for f in [f for (q, f) in held if q == p and f not in faces]:
        bus.unregister_object(held.pop((p, f)))
    return fresh


def drop(p):
    objects.pop(p, None)
    for key in [k for k in held if k[0] == p]:
        bus.unregister_object(held.pop(key))


def block(dev, size, more=None, **g):
    faces = {"Block": dict(Device=text("/dev/" + dev), PreferredDevice=text("/dev/" + dev), Id="by-id-" + dev, Size=size, Drive="/", CryptoBackingDevice="/", Symlinks=[text("/dev/disk/by-id/thu-" + dev), text("/dev/disk/by-path/usb-" + dev)], **g)}
    faces.update(more or {})
    p = path("block_devices", dev.replace("-", "_2d"))
    raw[p] = faces
    put(p, {k: props(k, v) for k, v in faces.items()})
    return p


raw = {}


def redo(p):
    put(p, {k: props(k, v) for k, v in raw[p].items()})
    changed()


def parts(table): return [p for p, f in raw.items() if f.get("Partition", {}).get("Table") == table]


def forget(p):
    for c in [q for q, f in raw.items() if f["Block"]["CryptoBackingDevice"] == p] + parts(p):
        forget(c)
    raw.pop(p, None)
    drop(p)


def fill(p, kind, opts):
    f = raw[p]
    for k in ("Filesystem", "Swapspace", "Encrypted", "PartitionTable"):
        f.pop(k, None)
    seen[0] += 1
    b = f["Block"]
    b.update(IdUsage="filesystem", IdType=kind, IdLabel=opts.get("label", ""), IdUUID=f"0000-{seen[0]:04d}")
    if kind in ("gpt", "dos", "empty"):
        for q in parts(p):
            forget(q)
        b.update(IdUsage="", IdType="", IdLabel="", IdUUID="")
        if kind != "empty":
            f["PartitionTable"] = {"Type": kind}
    elif "encrypt.passphrase" in opts:
        inner = f"dm-{seen[0]}"
        b.update(IdUsage="crypto", IdType="crypto_LUKS", IdLabel="")
        c = block(inner, b["Size"] - 16 * MIB, {"Filesystem": {}}, IdUsage="filesystem", IdType=kind, IdLabel=opts.get("label", ""), IdUUID=f"1111-{seen[0]:04d}")
        raw[c]["Block"]["CryptoBackingDevice"] = p
        f["Encrypted"] = {"CleartextDevice": c, "key": opts["encrypt.passphrase"]}
        redo(c)
    elif kind == "swap":
        b["IdUsage"] = "other"
        f["Swapspace"] = {}
    else:
        f["Filesystem"] = {}


def fail(inv, kind, words): inv.return_dbus_error(U + "Error." + kind, words)


def call(conn, sender, p, face, method, args, inv):
    face, a = face[len(U):], args.unpack()
    shown = [("***" if isinstance(x, str) and method in ("Unlock", "ChangePassphrase") else {k: ("***" if "pass" in k else v) for k, v in x.items()} if isinstance(x, dict) else x) for x in a]
    log.write(f"{p[len(ROOT) + 1:]} {face}.{method} {shown}\n")
    f, sig = raw.get(p), "".join(x.signature for x in INFO[U + face].lookup_method(method).out_args)
    out = None
    busy = f and any(raw[q].get("Filesystem", {}).get("MountPoints") or raw[q].get("Swapspace", {}).get("Active") for q in [p] + parts(p))
    if method in ("Format", "Delete", "OpenForRestore", "Resize", "Check", "Repair") and busy:
        return fail(inv, "DeviceBusy", "target is busy")
    if method == "Format":
        if a[0] in ("ext4", "btrfs", "xfs", "vfat", "exfat", "ntfs", "f2fs"):
            return slow(p, "format-mkfs", lambda: (fill(p, a[0], a[1]), redo(p), inv.return_value(None)), inv)
        fill(p, a[0], a[1])
    elif method in ("CreatePartition", "CreatePartitionAndFormat"):
        n = 1 + max([raw[q]["Partition"]["Number"] for q in parts(p)] or [0])
        dev = bytes(raw[p]["Block"]["Device"][:-1]).decode()[5:]
        new = block(f"{dev}p{n}", a[1])
        kind = a[4].get("partition-type", "")
        raw[new]["Partition"] = {"Number": n, "Offset": a[0], "Size": a[1], "Type": a[2] or "0x83", "Name": a[3], "Table": p, "IsContainer": kind == "extended", "IsContained": kind == "logical", "UUID": f"u-{n}"}
        if len(a) > 5:
            fill(new, a[5], a[6])
        redo(new)
        out = new
    elif method == "Mount":
        where = "/run/media/thu/" + (f["Block"]["IdLabel"] or "o")
        f["Filesystem"]["MountPoints"] = [text(where)]
        out = where
    elif method == "Unmount":
        f["Filesystem"]["MountPoints"] = []
    elif method == "Lock":
        forget(f["Encrypted"]["CleartextDevice"])
        f["Encrypted"]["CleartextDevice"] = "/"
    elif method == "Unlock":
        if a[0] != f["Encrypted"]["key"]:
            return fail(inv, "Failed", "Error unlocking device: No key available with this passphrase.")
        seen[0] += 1
        out = block(f"dm-{seen[0]}", f["Block"]["Size"] - 16 * MIB, {"Filesystem": {}}, IdUsage="filesystem", IdType="ext4", IdLabel="Kin", IdUUID="1111-2222")
        raw[out]["Block"]["CryptoBackingDevice"] = p
        redo(out)
        f["Encrypted"]["CleartextDevice"] = out
    elif method == "ChangePassphrase":
        if a[0] != f["Encrypted"]["key"]:
            return fail(inv, "Failed", "Error changing passphrase")
        f["Encrypted"]["key"] = a[1]
    elif method in ("Start", "Stop"):
        f["Swapspace"]["Active"] = method == "Start"
    elif method == "Delete" and face == "Partition":
        forget(p)
    elif method == "Delete":
        forget(p)
    elif method == "Resize" and face == "Partition":
        f["Block"]["Size"] = f["Partition"]["Size"] = a[0]
    elif method in ("Check", "Repair"):
        out = True
    elif method == "SetLabel":
        f["Block"]["IdLabel"] = a[0]
    elif method in ("SetName", "SetType", "SetFlags"):
        f["Partition"][method[3:]] = a[0]
    elif method in ("AddConfigurationItem", "RemoveConfigurationItem", "UpdateConfigurationItem"):
        full = args.get_child_value(1 if method[0] == "U" else 0)
        item = (full.get_child_value(0).get_string(), {full.get_child_value(1).get_child_value(i).get_child_value(0).get_string(): full.get_child_value(1).get_child_value(i).get_child_value(1).get_variant() for i in range(full.get_child_value(1).n_children())})
        old = [x for x in f["Block"].get("Configuration", []) if x[0] != item[0]]
        f["Block"]["Configuration"] = old + ([] if method[0] == "R" else [item])
    elif method in ("OpenForBackup", "OpenForRestore", "OpenForBenchmark"):
        fds = Gio.UnixFDList.new()
        fds.append(store.fileno())
        os.lseek(store.fileno(), 0, os.SEEK_SET)
        return inv.return_value_with_unix_fd_list(GLib.Variant("(h)", (0,)), fds)
    elif method == "CanFormat":
        out = (a[0] != "f2fs", "" if a[0] != "f2fs" else "mkfs.f2fs")
    elif method == "CanResize":
        if a[0] == "exfat":
            return fail(inv, "NotSupported", "Resizing filesystem 'exfat' is not supported.")
        out = (True, {"btrfs": 24, "xfs": 20, "ext4": 22}.get(a[0], 6), "")
    elif method == "SmartGetAttributes":
        out = [(5, "reallocated-sector-count", 3, 100, 100, 10, 0, 3, {}), (9, "power-on-hours", 3, 97, 97, 0, 9000 * 3600000, 2, {}), (194, "temperature-celsius-2", 3, 60, 50, 0, 313150, 4, {})]
    elif method == "SmartSetEnabled":
        drives[p]["Drive.Ata"]["SmartEnabled"] = a[0]
        put(p, {k: props(k, v) for k, v in drives[p].items()})
    elif method == "SetConfiguration":
        drives[p]["Drive"]["Configuration"] = {k: GLib.Variant("b" if isinstance(v, bool) else "i", v) for k, v in a[0].items()}
        put(p, {k: props(k, v) for k, v in drives[p].items()})
    if p in raw:
        redo(p)
    changed()
    inv.return_value(GLib.Variant("(" + sig + ")", (out,)) if sig else None)


def slow(p, name, end, inv):
    j, step = path("jobs", str(len(held))), [0.0]

    def tick():
        step[0] += 0.1
        if step[0] >= 1:
            drop(j)
            end()
            return False
        put(j, {"Job": props("Job", {"Operation": name, "Progress": step[0], "ProgressValid": True, "Objects": [p], "Cancelable": True})})
        changed()
        return True
    GLib.timeout_add(150, tick)


def manage(conn, sender, p, face, method, args, inv):
    inv.return_value(GLib.Variant("(a{oa{sa{sv}}})", ({o: {U + f: v for f, v in fs.items()} for o, fs in objects.items()},)))


drives = {}


def ready(conn, name):
    global bus
    bus = conn
    bus.register_object(ROOT, OM, manage, None, None)
    put(ROOT + "/Manager", {"Manager": props("Manager", {"Version": "2.10"})})
    d = path("drives", "Thu")
    drives[d] = {"Drive": dict(Id="Thu-1", Vendor="THU", Model="Ổ thử 600 MB", Serial="S1", Size=600 * MIB, ConnectionBus="usb", Removable=True, CanPowerOff=True, Ejectable=True),
                 "Drive.Ata": dict(SmartSupported=True, SmartEnabled=True, SmartUpdated=1798714750, SmartTemperature=313.0, SmartPowerOnSeconds=9000 * 3600, PmSupported=True, ApmSupported=True, WriteCacheSupported=True, WriteCacheEnabled=True)}
    put(d, {k: props(k, v) for k, v in drives[d].items()})
    p = block("sdy", 600 * MIB)
    raw[p]["Block"]["Drive"] = d
    redo(p)
    s = block("sdz", 9000 * MIB, {"PartitionTable": {"Type": "gpt"}})
    r = block("sdz1", 8000 * MIB, {"Partition": {"Number": 1, "Offset": MIB, "Size": 8000 * MIB, "Table": s, "Type": "x"}, "Filesystem": {"MountPoints": [text("/")]}}, IdType="ext4", IdUUID="root", IdUsage="filesystem")
    assert r


Gio.bus_own_name(Gio.BusType.SESSION, "org.freedesktop.UDisks2", 0, ready, None, lambda *a: sys.exit("no name"))
GLib.MainLoop().run()

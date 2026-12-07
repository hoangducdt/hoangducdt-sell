#!/usr/bin/env python3
"""Change fcitx5 settings the way its own config tools do: fcitx-set.py <uri>  < values.json

- uri: fcitx://config/global, fcitx://config/addon/lotus, …/lotus/lotus-macro, …/custom_keymap, …/app_rules
- values: a JSON object; strings, or objects for lists ({"0": …}) and sections ({"Hotkey": {…}})
fcitx5 checks the values, applies them at once and saves the file itself (through a dotfiles
symlink: the link is kept). The file is copied to ~/.local/state/hoangducdt/cfg-backups first.
Exit 2: fcitx5 refused / isn't running.
"""
import json
import os
import shutil
import subprocess
import sys
import time

CONF = os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "fcitx5")
FILES = {
    "fcitx://config/global": "config",
    "fcitx://config/addon/lotus": "conf/lotus.conf",
    "fcitx://config/addon/lotus/lotus-macro": "conf/lotus-macro-table.conf",
    "fcitx://config/addon/lotus/custom_keymap": "conf/lotus-custom-keymap.conf",
    "fcitx://config/addon/lotus/app_rules": "conf/lotus-app-rules.conf",
}


def file_for(uri):
    f = FILES.get(uri)
    return os.path.join(CONF, f) if f else None


def args(value):
    """a JSON object → busctl's a{sv} arguments (strings as s, objects as nested a{sv})"""
    out = ["a{sv}", str(len(value))]
    for k, v in value.items():
        out.append(str(k))
        if isinstance(v, dict):
            out += args(v)
        else:
            out += ["s", "True" if v is True else "False" if v is False else str(v)]
    return out


def main():
    if len(sys.argv) != 2 or not file_for(sys.argv[1]):
        print(__doc__, file=sys.stderr)
        return 1
    uri = sys.argv[1]
    values = json.load(sys.stdin)
    src = file_for(uri)
    if os.path.exists(src):
        bdir = os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "hoangducdt", "cfg-backups")
        os.makedirs(bdir, exist_ok=True)
        name = "fcitx-" + os.path.basename(src)
        shutil.copyfile(src, os.path.join(bdir, "%s-%s-%d" % (name, time.strftime("%Y%m%d-%H%M%S"), os.getpid())))
        old = sorted((f for f in os.listdir(bdir) if f.startswith(name + "-")), key=lambda f: os.path.getmtime(os.path.join(bdir, f)))
        for f in old[:-30]:
            os.remove(os.path.join(bdir, f))
    r = subprocess.run(["busctl", "--user", "call", "org.fcitx.Fcitx5", "/controller", "org.fcitx.Fcitx.Controller1",
                        "SetConfig", "sv", uri] + args(values), capture_output=True, text=True)
    if r.returncode != 0:
        print((r.stderr or r.stdout).strip() or "fcitx5 không nhận cấu hình", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

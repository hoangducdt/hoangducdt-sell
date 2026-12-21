#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
if [ "${1:-}" != --inside ]; then
    work=$(mktemp -d "${TMPDIR:-/tmp}/netdrive-sftp.XXXXXX")
    mkdir -p "$work/home/.ssh" "$work/run" "$work/etc" "$work/share/sub folder"
    chmod 700 "$work/home/.ssh" "$work/run"
    exec bwrap --dev-bind / / --bind "$work/home" "$HOME" --bind "$work/etc" /etc/ssh --bind "$work/run" "/run/user/$(id -u)" --unshare-pid --proc /proc --unshare-net --die-with-parent \
        --setenv XDG_RUNTIME_DIR "/run/user/$(id -u)" --setenv GVFS_DISABLE_FUSE 1 --unsetenv SSH_AUTH_SOCK \
        dbus-run-session -- "$0" --inside "$work"
fi
work=$2
port=2222
ssh-keygen -q -t ed25519 -N '' -f "$work/host"
ssh-keygen -q -t ed25519 -N '' -f "$HOME/.ssh/id_ed25519"
cp "$HOME/.ssh/id_ed25519.pub" "$work/authorized"
echo "[127.0.0.1]:$port $(cut -d' ' -f1,2 "$work/host.pub")" > "$HOME/.ssh/known_hosts"
cat > "$work/sshd_config" <<EOF
Port $port
ListenAddress 127.0.0.1
HostKey $work/host
AuthorizedKeysFile $work/authorized
PidFile none
StrictModes no
UsePAM no
PasswordAuthentication no
Subsystem sftp internal-sftp
EOF
echo hello > "$work/share/sub folder/file.txt"
/usr/bin/sshd -D -e -f "$work/sshd_config" 2> "$work/sshd.log" &
sleep 1
node - "$repo/lib/netdrives.js" "$work" "$port" "$(id -un)" <<'EOF'
const { spawnSync } = require("node:child_process");
const [, , lib, work, port, user] = process.argv;
const N = require(lib);
const run = a => { const r = spawnSync("timeout", ["20", ...a], { encoding: "utf8" }); return { code: r.status, out: r.stdout, err: r.stderr.trim() }; };
const state = d => N.mounted([d], run(["gio", "mount", "-l"]).out, "", process.env.HOME)[d.url] === true;
let failed = 0;
const check = (name, ok, more) => { if (!ok) failed++; console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + JSON.stringify(more))); };
const share = work + "/share/sub%20folder";
for (const url of [`sftp://${user}@127.0.0.1:${port}`, `sftp://127.0.0.1:${port}`, `sftp://${user}@127.0.0.1:${port}${share}`]) {
    const d = N.clean([{ url }])[0], shown = url.replace(work, "").replace(user, "USER");
    check(shown + " starts unmounted", !state(d));
    const m = run(N.mountArgv(process.env.HOME, d));
    check(shown + " mounts", m.code === 0, m);
    check(shown + " is shown as mounted", state(d), run(["gio", "mount", "-l"]).out);
    const c = run(["gio", "cat", url.includes("sub%20folder") ? url + "/file.txt" : url + share + "/file.txt"]);
    check(shown + " reads a file", c.out === "hello\n", c);
    const u = run(N.unmountArgv(process.env.HOME, d));
    check(shown + " unmounts", u.code === 0, u);
    check(shown + " is shown as unmounted", !state(d));
}
process.exitCode = failed ? 1 : 0;
EOF

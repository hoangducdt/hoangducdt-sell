const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const script = path.join(root, "scripts/docker-dir.sh");
const canMount = spawnSync("unshare", ["-rm", "sh", "-c", "mount -t tmpfs x /mnt"]).status === 0;
const skip = canMount ? false : "no user namespaces here";

const SYSTEMCTL = `#!/bin/bash
echo "$*" >> "$T/calls"
units="$DOCKER_DIR_ROOT/etc/systemd/system"
verb=$1; shift
case "$verb" in
is-active) [ "$1" = -q ] && shift; [ -e "$T/active/$1" ] ;;
stop) for u; do
        rm -f -- "$T/active/$u"
        case "$u" in *.mount) umount -- "$(sed -n 's/^Where=//p' "$units/$u")" || exit 1 ;; esac
      done ;;
start) for u; do
        case "$u" in
        *.mount)
            [ -e "$(sed -n 's/^AssertPathExists=//p' "$units/$u")" ] || exit 1
            w="$(sed -n 's/^Where=//p' "$units/$u")"
            mountpoint -q "$w" || mount -o "$(sed -n 's/^Options=//p' "$units/$u")" "$(sed -n 's/^What=//p' "$units/$u")" "$w" || exit 1 ;;
        docker.service) if [ -e "$T/break" ]; then rm -f -- "$T/break"; exit 1; fi; touch "$T/active/$u" ;;
        *) touch "$T/active/$u" ;;
        esac
      done ;;
esac
`;
const SETUP = `set -eu
mount -t tmpfs -o nosuid,nodev,noexec x "$T/disk"
export DOCKER_DIR_ROOT="$T/disk/sys" DOCKER_DIR_RUN="$T/systemctl" DOCKER_DIR_TICK=0.05
L="$DOCKER_DIR_ROOT/var/lib"
mkdir -p "$L/docker/volumes/v/_data" "$L/containerd/blobs" "$T/active" "$T/disk/data"
chmod 710 "$L/docker"
echo volume > "$L/docker/volumes/v/_data/f"; echo blob > "$L/containerd/blobs/b"; ln "$L/containerd/blobs/b" "$L/containerd/blobs/c"
touch "$T/active/docker.service" "$T/active/docker.socket" "$T/active/containerd.service"
fail() { echo "$*" >&2; exit 9; }
helper() { bash "$SCRIPT" "$@"; }
has() { [ "$(cat "$L/docker/volumes/v/_data/f")" = volume ] && [ "$(cat "$L/containerd/blobs/b")" = blob ] || fail "data gone: $1"; }
is() { [ "$1" = "$2" ] || fail "$3: got '$1', want '$2'"; }
gone() { for p; do [ ! -e "$p" ] || fail "still there: $p"; done; }
bound() { mountpoint -q "$L/docker" && mountpoint -q "$L/containerd" || fail "not mounted"; }
unbound() { if mountpoint -q "$L/docker"; then fail "still mounted"; fi; }
code() { local want=$1 out; shift; if out=$(helper "$@" 2>&1); then fail "$* did not fail"; fi; case "$out" in *"[$want]"*) ;; *) fail "$*: want [$want], got $out" ;; esac; }
running() { [ -e "$T/active/docker.service" ] && [ -e "$T/active/docker.socket" ] || fail "Docker left stopped: $1"; }
`;

function inNamespace(t, body) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-dockerdir-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    fs.mkdirSync(path.join(d, "disk"));
    fs.writeFileSync(path.join(d, "systemctl"), SYSTEMCTL, { mode: 0o755 });
    fs.writeFileSync(path.join(d, "run.sh"), SETUP + body);
    const r = spawnSync("unshare", ["-rm", "bash", path.join(d, "run.sh")], { encoding: "utf8", env: { ...process.env, T: d, SCRIPT: script } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
}

test("docker-dir: move copies, mounts back without nosuid / nodev / noexec, keeps the old copy until clean", { skip }, t => inNamespace(t, `
helper move "$T/disk/data/Docker mới/"
D="$T/disk/data/Docker mới"
has move; running move; bound
case ",$(findmnt -n -o OPTIONS "$L/docker")," in *,nosuid,*|*,nodev,*|*,noexec,*) fail "nosuid / nodev / noexec kept" ;; esac
is "$(stat -c %a "$D/docker")" 710 mode
is "$(stat -c %h "$D/containerd/blobs/b")" 2 hardlink
is "$(cat "$DOCKER_DIR_ROOT/run/hoangducdt/docker-dir")" "done" status
echo new > "$L/docker/n"; [ -e "$D/docker/n" ]
[ -d "$L/docker.hoangducdt-old" ]
code old move "$T/disk/data/Other"
helper clean; has clean
gone "$L/docker.hoangducdt-old" "$L/containerd.hoangducdt-old" "$L/hoangducdt/docker-old"
helper move "$T/disk/data/Other"; has second
[ -e "$D/docker/n" ]; helper clean; gone "$D/docker"; has "second clean"
code same move "$T/disk/data/Other"
helper reset; has reset; running reset; unbound
gone "$DOCKER_DIR_ROOT/etc/systemd/system/var-lib-docker.mount"
helper clean; has "clean after reset"; gone "$T/disk/data/Other/docker"
`));

test("docker-dir: Docker not starting with the new folder puts everything back", { skip }, t => inNamespace(t, `
touch "$T/break"; code start move "$T/disk/data/D"
has back; running back; unbound
gone "$T/disk/data/D/docker" "$L/docker.hoangducdt-old" "$L/hoangducdt/docker-old"
is "$(cat "$DOCKER_DIR_ROOT/run/hoangducdt/docker-dir")" failed status
helper move "$T/disk/data/D"; helper clean
touch "$T/break"; code start move "$T/disk/data/E"; has "back to D"; running "back to D"; bound
echo x > "$L/docker/x"; [ -e "$T/disk/data/D/docker/x" ]
touch "$T/break"; code start reset; has "reset undone"; running "reset undone"; bound
gone "$L/docker.hoangducdt-new"
helper reset; has reset
`));

test("docker-dir: adopt uses a folder that already holds the data; unsafe or used folders are refused untouched", { skip }, t => inNamespace(t, `
helper move "$T/disk/data/D"; helper clean; cp -a "$T/disk/data/D" "$T/disk/data/K"; helper reset; helper clean
echo changed > "$L/docker/volumes/v/_data/f"
code store move "$T/disk/data/K"
helper adopt "$T/disk/data/K"; has adopt; running adopt
code nostore adopt "$T/disk/data/none"
helper clean
mkdir "$T/disk/data/full"; touch "$T/disk/data/full/a"; code full move "$T/disk/data/full"
for bad in / /home /home/me /mnt/D /etc/docker /var/lib/x /usr/x relative "$T/disk" "$T/disk/data/a%h" "$T/disk/data/K/docker/in"; do code folder move "$bad"; done
has refused; running refused
`));

test("docker-dir: a setup that is not ours is left alone; a missing drive never starts an empty Docker", { skip }, t => inNamespace(t, `
mkdir -p "$DOCKER_DIR_ROOT/etc/docker"; echo '{ "data-root": "/x" }' > "$DOCKER_DIR_ROOT/etc/docker/daemon.json"
code custom move "$T/disk/data/D"; echo '{}' > "$DOCKER_DIR_ROOT/etc/docker/daemon.json"
U="$DOCKER_DIR_ROOT/etc/systemd/system"; mkdir -p "$U"; echo "[Mount]" > "$U/var-lib-docker.mount"
code foreign move "$T/disk/data/D"; is "$(cat "$U/var-lib-docker.mount")" "[Mount]" foreign
unlink "$U/var-lib-docker.mount"
mkdir -p "$L/docker/btrfs/subvolumes/a"; code driver move "$T/disk/data/D"; rmdir "$L/docker/btrfs/subvolumes/a"
has untouched; running untouched
helper move "$T/disk/data/D"; helper clean
grep -qx "RequiresMountsFor=$L/docker $L/containerd" "$U/docker.service.d/zz-hoangducdt-data.conf"
umount "$L/docker"; umount "$L/containerd"; mv "$T/disk/data/D" "$T/disk/data/away"
code missing reset
`));

test("docker-dir: a folder of the user cannot be turned into a way to other files while Docker stops (R2#2)", { skip }, t => inNamespace(t, `
E="$DOCKER_DIR_ROOT/etc"; mkdir -p "$E/ssl"; echo secret > "$E/shadow"; chmod 755 "$E"
mkdir "$T/disk/data/D"
hook() { printf '%s\\n' "$1" > "$T/on-stop"; }
sed -i 's|^stop) for u; do|stop) [ ! -e "$T/on-stop" ] \\|\\| { . "$T/on-stop"; rm -f -- "$T/on-stop"; }; for u; do|' "$T/systemctl"
hook 'ln -s "$DOCKER_DIR_ROOT/etc/shadow" "$T/disk/data/D/.hoangducdt-docker"'
code full move "$T/disk/data/D"; is "$(cat "$E/shadow")" secret "marker through a link"; has marker; running marker
unlink "$T/disk/data/D/.hoangducdt-docker"
hook 'rmdir "$T/disk/data/D"; ln -s "$DOCKER_DIR_ROOT/etc" "$T/disk/data/D"'
code folder move "$T/disk/data/D"; is "$(stat -c %a "$E")" 755 "mode of etc"; gone "$E/docker" "$E/containerd" "$E/.hoangducdt-docker"; has swapped; running swapped
unlink "$T/disk/data/D"
helper move "$T/disk/data/A"; helper clean; helper move "$T/disk/data/B"
mv "$T/disk/data/A" "$T/disk/data/away"; ln -s B "$T/disk/data/A"
code folder clean; has "clean through a link"; [ -e "$L/hoangducdt/docker-old" ] || fail "the old place was forgotten"
`));

test("docker-dir: a copy that was cut short does not block the next one; clean deletes what a power cut left under the mounts (R1#21)", { skip }, t => inNamespace(t, `
mkdir -p "$T/disk/data/D/docker.hoangducdt-new/x"
helper move "$T/disk/data/D"; has again; gone "$T/disk/data/D/docker.hoangducdt-new"
umount "$L/docker"; umount "$L/containerd"
for n in docker containerd; do rmdir "$L/$n"; mv "$L/$n.hoangducdt-old" "$L/$n"; done
"$T/systemctl" start var-lib-docker.mount var-lib-containerd.mount
helper clean; has cleaned
umount "$L/docker"; is "$(ls -A "$L/docker")" "" "left under the mount"
"$T/systemctl" start var-lib-docker.mount
helper reset; has reset
`));

test("docker-dir: what it makes has the same modes whatever the umask (R2#6)", { skip }, t => inNamespace(t, `
U="$DOCKER_DIR_ROOT/etc/systemd/system"
umask 077; helper move "$T/disk/data/D"
for p in "$DOCKER_DIR_ROOT/run/hoangducdt" "$L/hoangducdt" "$U/docker.service.d"; do is "$(stat -c %a "$p")" 755 "$p"; done
helper clean; helper reset; helper clean
umask 000; helper move "$T/disk/data/E"; is "$(stat -c %a "$U/docker.service.d")" 755 "umask 000"
`));

test("docker-dir: copying gives way to other work (R5#7)", { skip }, t => inNamespace(t, `
mkdir "$T/b"
for c in ionice nice; do printf '#!/bin/sh\\necho "%s $*" >> "$T/low"\\nexec /usr/bin/%s "$@"\\n' "$c" "$c" > "$T/b/$c"; chmod +x "$T/b/$c"; done
PATH="$T/b:$PATH" helper move "$T/disk/data/D"; has low
grep -q '^ionice -c3 nice -n19 cp ' "$T/low" && grep -q '^nice -n19 cp ' "$T/low" || fail "not low: $(cat "$T/low")"
`));

test("every root helper sets its umask: pkexec keeps the caller's (R2#6)", () => {
    const inst = fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8");
    const list = [...inst.matchAll(/"(scripts\/[\w-]+\.sh):\$SYSROOT\/usr\/lib/g)].map(m => m[1]);
    assert.ok(list.length >= 9);
    assert.deepEqual(list.filter(f => !/^umask 022$/m.test(fs.readFileSync(path.join(root, f), "utf8"))), []);
});

test("docker-dir: installed as a root helper with its own polkit action, removed on uninstall", () => {
    const inst = fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8");
    assert.match(inst, /"scripts\/docker-dir\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/docker-dir:755"/);
    assert.match(inst, /"\$sys\/usr\/lib\/hoangducdt\/docker-dir"/);
    assert.match(fs.readFileSync(path.join(root, "packages/polkit/org.hoangducdt.sell.policy"), "utf8"), /exec\.path">\/usr\/lib\/hoangducdt\/docker-dir</);
});

test("docker-dir verify: Docker starts only on the folders recorded at move, not on a folder put in their place (F1′)", { skip }, t => inNamespace(t, `
D="$T/disk/data/D" U="$DOCKER_DIR_ROOT/etc/systemd/system" C="$DOCKER_DIR_ROOT/etc/hoangducdt/docker-dir.conf" V="$DOCKER_DIR_ROOT/run/hoangducdt/docker-verify"
helper verify
helper move "$D"; helper clean
for n in docker containerd; do grep -qx "ExecStartPre=/usr/lib/hoangducdt/docker-dir verify" "$U/$n.service.d/zz-hoangducdt-data.conf" || fail "no verify in $n"; done
grep -qx "dir=$D" "$C" && grep -qx "mnt=$T/disk" "$C" && grep -qx "docker=$(stat -c %i "$D/docker")" "$C" || fail "record: $(cat "$C")"
helper verify; gone "$V"
swap() { "$T/systemctl" stop var-lib-docker.mount var-lib-containerd.mount; mv "$D" "$D.$1"; }
back() { "$T/systemctl" start var-lib-docker.mount var-lib-containerd.mount; }
swap same; mkdir -p "$D/docker" "$D/containerd"; chmod 710 "$D/docker"; touch "$D/.hoangducdt-docker"; back
code verify verify; [ -s "$V" ] || fail "no reason left for the Settings page"
"$T/systemctl" stop var-lib-docker.mount var-lib-containerd.mount; rm -rf "$D"; mv "$D.same" "$D"; back; helper verify
mkdir "$T/other"; mount -t tmpfs x "$T/other"; mkdir -p "$T/other/D/docker" "$T/other/D/containerd"; touch "$T/other/D/.hoangducdt-docker"
swap link; ln -s "$T/other/D" "$D"; back
code verify verify
"$T/systemctl" stop var-lib-docker.mount var-lib-containerd.mount; rm "$D"; mv "$D.link" "$D"; back; helper verify
helper reset; helper clean; gone "$C"; helper verify
`));

test("docker-dir verify: a folder moved before the record is checked once, then recorded; refresh adds verify to old units (F1′)", { skip }, t => inNamespace(t, `
D="$T/disk/data/D" U="$DOCKER_DIR_ROOT/etc/systemd/system" C="$DOCKER_DIR_ROOT/etc/hoangducdt/docker-dir.conf"
helper move "$D"; helper clean
rm "$C"; sed -i '/^\\[Service\\]/,$d' "$U/docker.service.d/zz-hoangducdt-data.conf"
helper refresh; grep -qx "ExecStartPre=/usr/lib/hoangducdt/docker-dir verify" "$U/docker.service.d/zz-hoangducdt-data.conf" || fail "refresh"
helper verify; grep -qx "dir=$D" "$C" || fail "not recorded"
rm "$C"; "$T/systemctl" stop var-lib-docker.mount var-lib-containerd.mount
mv "$D/docker" "$D/docker.real"; ln -s docker.real "$D/docker"; "$T/systemctl" start var-lib-docker.mount var-lib-containerd.mount
code verify verify; gone "$C"
`));

test("uninstall keeps docker-dir while Docker's units still call it, and the installer refreshes them (F1′)", () => {
    const inst = fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8");
    assert.match(inst, /\[ -n "\$dockerdir" \] \|\| helpers\+=\("\$sys\/usr\/lib\/hoangducdt\/docker-dir"\)/);
    assert.doesNotMatch(inst, /"\$sys\/usr\/lib\/hoangducdt\/drives" "\$sys\/usr\/lib\/hoangducdt\/docker-dir"/);
    assert.match(inst, /run sudo "\$SYSROOT\/usr\/lib\/hoangducdt\/docker-dir" refresh/);
});

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const A = require("../lib/dockerauto.js");

const script = path.join(__dirname, "../scripts/docker-auto.sh");
const NEW = "sha256:" + "b".repeat(64), OLD = "sha256:" + "a".repeat(64);
const DOCKER = `#!/bin/bash
echo "docker $*" >> "$LOG"
case "$*" in
  events*) cat "$D/events" ;;
  *"{{.State.Status}}|{{.Image}}"*) [ "\${@: -1}" = gone ] || echo "running|img" ;;
  *"{{.Destination}}|{{.RW}}"*) sed '/sock/d;s/$/|true|vol/' "$D/mounts"; echo "/ro|false|x" ;;
  run*'cat > "$1"'*) cat > "$D/written" ;;
  run*) [ ! -e "$D/noshell" ] || exit 127 ;;
  "cp db:/etc/one.conf -") tar -cf - -C "$D" one.conf ;;
  *"{{\\$n := .Name}}"*) echo "/db|vol"; cat "$D/others" 2>/dev/null ;;
  "cp -a -"*) cat > /dev/null; n=$(grep -c "docker cp -a" "$LOG"); [ ! -e "$D/putfail" ] || [ "$n" -gt 1 ] || { echo "disk full" >&2; exit 1; } ;;
  *"{{range .Mounts}}"*) cat "$D/mounts" ;;
  "inspect --type container --format {{.State.Status}} "*) [ "\${@: -1}" != gone ] && echo running ;;
  "inspect --type container --format {{.Name}}|"*) cat "$D/containers" ;;
  "inspect --format {{.State.Status}}"*) if [ -e "$D/broken" ] && ! [ -e "$D/back" ]; then echo "exited "; else echo "running "; fi ;;
  "image inspect"*) echo "x@${OLD}" ;;
  "tag hoangducdt-previous"*) touch "$D/back" ;;
  "ps -q --no-trunc") echo one ;;
  *" ps -q "*) echo cid ;;
  cp*) [ ! -e "$D/cpfail" ] || { echo "no space" >&2; exit 1; }; printf 'tar of %s' "$2" ;;
  *" pull "*) [ ! -e "$D/nopull" ] || { echo "no network" >&2; exit 1; } ;;
esac
exit 0
`;
function box(conf, fn) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-auto-"));
    try {
        const bin = path.join(d, "bin"), log = path.join(d, "calls"), out = path.join(d, "out");
        fs.mkdirSync(bin); fs.mkdirSync(out);
        const put = (n, t) => fs.writeFileSync(path.join(bin, n), t, { mode: 0o755 });
        put("docker", DOCKER);
        put("systemctl", '#!/bin/sh\necho "systemctl $*" >> "$LOG"\n[ "$*" != "--user is-active sell-docker-watch.service" ] || echo active\n[ "$1" != is-active ] || { [ ! -e "$D/stopped" ] && echo active; }\n');
        put("loginctl", '#!/bin/sh\necho "loginctl $*" >> "$LOG"\n[ "$1" != show-user ] || echo no\n');
        put("notify-send", '#!/bin/sh\nfor a; do m="$a"; done; echo "NOTE $m" >> "$LOG"\n');
        put("curl", `#!/bin/sh\necho "curl $*" >> "$LOG"\n[ -e "$D/offline" ] || echo '{"Descriptor":{"mediaType":"x","digest":"${NEW}","size":1},"Platforms":[]}'\n`);
        for (const f of ["events", "mounts", "containers"]) fs.writeFileSync(path.join(d, f), "");
        const env = { ...process.env, PATH: bin + ":" + process.env.PATH, HOME: d, XDG_CONFIG_HOME: path.join(d, "cfg"), XDG_STATE_HOME: path.join(d, "state"), LOG: log, D: d, DOCKER_AUTO_ONCE: "1", NODE_TEST_CONTEXT: "child" };
        const run = (cmd, input) => { const r = spawnSync("bash", [script, ...cmd.split(" ")], { input: input || "", encoding: "utf8", env, timeout: 30000 }); return { rc: r.status, out: r.stdout, err: r.stderr }; };
        const calls = () => fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
        const text = A.conf({ ...conf, ...(conf.backup ? { backupDir: out } : {}) }, s => s);
        assert.equal(run("apply", text).err, "");
        const applied = calls(); fs.writeFileSync(log, "");
        fn({ d, out, run, calls, applied, text, clear: () => fs.writeFileSync(log, ""), put: (n, t) => fs.writeFileSync(path.join(d, n), t || ""), status: () => A.parseStatus(run("status").out), units: path.join(d, "cfg/systemd/user") });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
const ev = (...l) => l.map(e => e.join("|")).join("\n") + "\n";

test("apply: only what is asked for is turned on; all off turns both units off", () => {
    box({ watch: true, hour: 21 }, ({ applied, units, run, calls, text }) => {
        assert.match(applied, /enable -q sell-docker-watch\.service/);
        assert.match(applied, /disable -q --now sell-docker-daily\.timer/);
        assert.match(fs.readFileSync(path.join(units, "sell-docker-daily.timer"), "utf8"), /OnCalendar=\*-\*-\* 21:00:00/);
        assert.match(fs.readFileSync(path.join(units, "sell-docker-watch.service"), "utf8"), /ExecStart=".*docker-auto\.sh" watch/);
        assert.doesNotMatch(applied, /linger$/m);
        assert.match(applied, /restart sell-docker-watch\.service/);
        run("apply", text);
        assert.doesNotMatch(calls(), /daemon-reload|restart/, "nothing changed, nothing reloaded");
        run("apply", text.replace("watch=1", "watch=1\nheal=1"));
        assert.match(calls(), /restart sell-docker-watch\.service/);
    });
    box({ check: true, linger: true }, ({ applied, run, calls, clear }) => {
        assert.match(applied, /enable -q sell-docker-daily\.timer/);
        assert.match(applied, /loginctl enable-linger/);
        clear(); run("apply", A.conf({}, s => s));
        assert.match(calls(), /disable -q --now sell-docker-watch\.service/);
        assert.match(calls(), /loginctl disable-linger/, "turned on here, so turned off here");
    });
    box({}, ({ applied }) => assert.doesNotMatch(applied, /linger/, "lingering set by the user is left alone"));
});

test("watch: tells about a container that died by itself, not one that was stopped, ended well, or was told a moment ago", () => box({ watch: true }, ({ put, run, calls, status }) => {
    put("events", ev(["die", "1", "crash", "3", ""], ["kill", "2", "stopped", "", "15"], ["die", "2", "stopped", "137", ""], ["die", "3", "done", "0", ""],
        ["kill", "4", "reload", "", "1"], ["die", "4", "reload", "2", ""], ["die", "1", "crash", "3", ""], ["oom", "5", "big", "", ""], ["die", "5", "big", "137", ""], ["health_status: unhealthy", "6", "ill", "", ""]));
    assert.equal(run("watch").rc, 0);
    assert.deepEqual(calls().split("\n").filter(l => l.startsWith("NOTE")), ["NOTE Container crash dừng vì lỗi (mã 3)", "NOTE Container reload dừng vì lỗi (mã 2)", "NOTE Container big hết RAM", "NOTE Container ill báo không khoẻ"]);
    assert.doesNotMatch(calls(), /docker restart/);
    assert.deepEqual(status().log.map(e => [e.kind, e.name]), [["sick", "ill"], ["oom", "big"], ["died", "reload"], ["died", "crash"]]);
}));

test("watch: an unhealthy container is restarted, three times an hour at most; Docker stopped is never woken", () => box({ heal: true }, ({ put, run, calls }) => {
    put("events", ev(...Array(6).fill(["health_status: unhealthy", "6", "ill", "", ""])));
    run("watch");
    assert.equal(calls().match(/docker restart 6/g).length, 3);
    assert.equal(calls().match(/NOTE .*đã thôi thử/g).length, 1);
}));

test("daily with Docker stopped: no docker command at all (its socket would start it)", () => box({ check: true, backup: ["db"] }, ({ put, run, calls }) => {
    put("stopped"); put("containers", "/db|postgres:16|x||||\n");
    assert.equal(run("daily").rc, 0);
    assert.doesNotMatch(calls(), /^docker /m);
}));

test("backup: paused while copied, one archive per mount, old ones removed; a failure leaves the last good ones", () => box({ backup: ["db"], keep: 3 }, ({ d, out, put, run, calls, clear, status }) => {
    put("mounts", "/data\n/etc/app\n/var/run/docker.sock\n");
    for (const n of ["20250101-000000", "20250102-000000", "20250103-000000"]) fs.mkdirSync(path.join(out, "db", n), { recursive: true });
    fs.mkdirSync(path.join(out, "db", "mine"));
    assert.equal(run("daily").rc, 0);
    const kept = fs.readdirSync(path.join(out, "db")).sort();
    assert.equal(kept.length, 4);
    assert.ok(!kept.includes("20250101-000000") && kept.includes("mine"), kept.join());
    const now = kept.find(n => n > "2025010399" && n !== "mine");
    assert.deepEqual(fs.readdirSync(path.join(out, "db", now)).map(n => n.replace(/\.(zst|gz)$/, "")).sort(), ["data.tar", "etc_app.tar"]);
    assert.equal(fs.statSync(path.join(out, "db", now)).mode & 0o077, 0);
    const c = calls();
    assert.ok(c.indexOf("docker pause db") < c.indexOf("docker cp db:/data") && c.lastIndexOf("docker cp") < c.indexOf("docker unpause db"));
    assert.doesNotMatch(c, /NOTE/, "a backup that worked is only in the log");
    clear(); put("cpfail"); run("daily");
    assert.match(calls(), /docker unpause db/);
    assert.match(calls(), /NOTE Không sao lưu được container db: \/data: no space/);
    assert.deepEqual(fs.readdirSync(path.join(out, "db")).sort(), kept);
    assert.deepEqual(status().log.map(e => e.kind), ["backupfail", "backup"]);
    clear(); fs.rmSync(out, { recursive: true }); run("daily");
    assert.equal(fs.existsSync(out), false, "a drive not mounted is not filled in");
    assert.doesNotMatch(calls(), /docker pause/);
}));

test("restore: stopped, saved as it is now, emptied, filled, started; every reason to refuse leaves the container running and untouched", () => box({ backup: ["db"], keep: 3 }, ({ out, put, run, calls, clear, status }) => {
    put("mounts", "/data\n/var/run/docker.sock\n");
    run("daily");
    const old = fs.readdirSync(path.join(out, "db"))[0], from = path.join(out, "db", "20250101-000000");
    fs.renameSync(path.join(out, "db", old), from);
    clear();
    assert.equal(run("restore db 20250101-000000").rc, 0);
    const c = calls(), at = t => { const i = c.indexOf(t); assert.ok(i >= 0, t + "\n" + c); return i; };
    const order = ["docker stop db", "docker cp db:/data -", "-mindepth 1 -delete", "docker cp -a - db:/", "docker start db"].map(at);
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.match(c, /NOTE Đã khôi phục container db/);
    assert.equal(fs.readdirSync(path.join(out, "db")).length, 2, "the state before is kept as one more copy, none removed");
    assert.deepEqual(status().backups.map(b => [b.name, b.copies.length, b.copies[1].stamp]), [["db", 2, "20250101-000000"]]);

    const refused = (cmd, why) => { clear(); assert.notEqual(run(cmd).rc, 0); assert.doesNotMatch(calls(), /docker (stop|start|cp)|-delete/); assert.match(calls(), why); };
    refused("restore gone 20250101-000000", /container không còn/);
    refused("restore db 20240101-000000", /dữ liệu không đổi/);
    put("noshell"); refused("restore db 20250101-000000", /không có công cụ/);
    fs.rmSync(path.join(out, "..", "noshell"));
    put("others", "/far|other\n/web|vol\n"); refused("restore db 20250101-000000", /container khác: web/);
    put("others", "");
    put("mounts", "/data\n/data/sub\n"); fs.copyFileSync(path.join(from, fs.readdirSync(from)[0]), path.join(from, "data_sub.tar.gz"));
    refused("restore db 20250101-000000", /bị hỏng|lồng/);
    fs.rmSync(path.join(from, "data_sub.tar.gz")); put("mounts", "/data\n");
    const file = path.join(from, fs.readdirSync(from)[0]), good = fs.readFileSync(file);
    fs.writeFileSync(file, "junk"); refused("restore db 20250101-000000", /bị hỏng/);
    fs.writeFileSync(file, good);
    put("stopped"); refused("restore db 20250101-000000", /Docker đang dừng/);
    clear(); assert.equal(run("restore ../db 20250101-000000").rc, 64); assert.equal(run("restore db ..").rc, 64); assert.equal(calls(), "");
}));

test("restore: a single mounted file is written in place, since Docker cannot replace it", () => box({ backup: ["db"] }, ({ d, out, put, run, calls, clear }) => {
    put("mounts", "/data\n/etc/one.conf\n"); put("one.conf", "a=1\n"); run("daily");
    fs.renameSync(path.join(out, "db", fs.readdirSync(path.join(out, "db"))[0]), path.join(out, "db", "20250101-000000"));
    clear(); put("one.conf", "a=2\n");
    assert.equal(run("restore db 20250101-000000").rc, 0, calls());
    assert.equal(fs.readFileSync(path.join(d, "written"), "utf8"), "a=1\n");
    assert.equal(calls().match(/docker cp -a - /g).length, 1);
}));

test("restore that fails half way: the data saved just before is put back and the container started", () => box({ backup: ["db"] }, ({ out, put, run, calls, clear }) => {
    put("mounts", "/data\n"); run("daily");
    fs.renameSync(path.join(out, "db", fs.readdirSync(path.join(out, "db"))[0]), path.join(out, "db", "20250101-000000"));
    clear(); put("putfail");
    assert.notEqual(run("restore db 20250101-000000").rc, 0);
    assert.equal(calls().match(/docker cp -a - db:/g).length, 2);
    assert.match(calls(), /docker start db/);
    assert.match(calls(), /NOTE .*đã trả dữ liệu như cũ: disk full/);
}));

test("new images: told once per version, nothing downloaded; images built here or pinned are skipped", () => box({ check: true }, ({ put, run, calls, clear }) => {
    put("containers", "/web|nginx:1|x||||\n/pin|nginx@" + OLD + "|x||||\n");
    run("daily"); run("daily");
    assert.equal(calls().match(/NOTE Có bản mới cho container web: nginx:1/g).length, 1);
    assert.doesNotMatch(calls(), /pull/);
    clear(); put("offline"); run("daily");
    assert.doesNotMatch(calls(), /NOTE/);
}));

test("update: only stacks picked, only their services with a new image; one that does not run goes back and is not tried again", () => {
    const row = d => "/shop-db-1|postgres:16|x|shop|db|" + d + "|" + d + "/compose.yml,/etc/b.yml\n";
    box({ update: [os.tmpdir()] }, ({ put, run, calls, status }) => {
        put("containers", row(os.tmpdir()) + "/other|nginx:1|x|other|web|/srv/other|/srv/other/c.yml\n");
        run("daily");
        assert.match(calls(), /docker compose -p shop -f .*compose\.yml -f \/etc\/b\.yml pull -q db\n/);
        assert.match(calls(), /up -d --no-deps db\n/);
        assert.doesNotMatch(calls(), /-p other/);
        assert.match(calls(), /docker image rm hoangducdt-previous:/);
        assert.deepEqual(status().log.map(e => [e.kind, e.name, e.detail]), [["updated", "shop", "db"]]);
    });
    box({ update: [os.tmpdir()] }, ({ put, run, calls, clear, status }) => {
        put("containers", row(os.tmpdir())); put("broken");
        run("daily");
        assert.match(calls(), /docker tag hoangducdt-previous:\w+ postgres:16/);
        assert.equal(calls().match(/up -d --no-deps db/g).length, 2);
        assert.equal(status().log[0].kind, "rolledback");
        clear(); run("daily");
        assert.doesNotMatch(calls(), / pull /);
    });
    box({ update: [os.tmpdir()] }, ({ put, run, calls, status }) => {
        put("containers", row(os.tmpdir())); put("nopull");
        run("daily");
        assert.doesNotMatch(calls(), /up -d/);
        assert.equal(status().log[0].detail, "no network");
    });
});

test("conf(), any(), text(): every kind has a message, one line each", () => {
    const c = A.conf({ watch: true, hour: 99, keep: 5, backupDir: "/a\nwatch=1", backup: ["x\ny", "ok"] }, s => s + "\n!");
    assert.ok(c.includes("hour=3\nkeep=7\ndir=/a watch=1\nbackup=ok\nmsg.died="));
    assert.equal(c.split("\n").filter(l => l === "!").length, 0);
    assert.deepEqual([A.any({}), A.any({ backup: ["a"] }), A.any({ backup: ["a"], backupDir: "/b" }), A.any({ heal: true })], [false, false, true, true]);
    assert.deepEqual(A.toggled(["a", "b"], "a"), ["b"]);
    assert.equal(A.text({ kind: "died", name: "$&", detail: "3" }, s => s), "Container $& dừng vì lỗi (mã 3)");
    const kinds = [...fs.readFileSync(script, "utf8").matchAll(/\bnote (\w+)/g)].map(m => m[1]);
    for (const k of kinds) assert.ok(A.MSG[k], k);
    for (const m of fs.readFileSync(script, "utf8").matchAll(/\(why (\w+)\)/g)) assert.ok(A.WHY[m[1]], m[1]);
    assert.equal(A.when("20251225-160559"), "25/12/2025 16:05");
});

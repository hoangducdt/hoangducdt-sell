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
last="\${@: -1}"
case "$*" in
  events*) cat "$D/events" ;;
  "inspect --type container "*) shift 3; rc=0; for n; do [ -f "$D/c/$n.json" ] && cat "$D/c/$n.json" || rc=1; done | jq -s .; exit $rc ;;
  "ps -q --no-trunc") cat "$D/running" ;;
  "ps --no-trunc --filter health=unhealthy"*) cat "$D/unhealthy" 2>/dev/null ;;
  "create "*) [ ! -e "$D/nocreate" ] || exit 1; echo helper ;;
  run*'cat > "$1"'*) cat > "$D/written" ;;
  run*'hoangducdt-try'*) [ ! -e "$D/readonly" ] || exit 1 ;;
  run*'-delete'*) echo wiped >> "$D/wiped"; [ ! -e "$D/hang" ] || { touch "$D/hanging"; sleep 20; } ;;
  run*) [ ! -e "$D/noshell" ] || exit 127 ;;
  "cp "*":/etc/one.conf -") tar -cf - -C "$D" one.conf ;;
  "cp -a -"*) cat > /dev/null; [ -e "$D/wiped" ] || exit 0; n=$(grep -c "docker cp -a" "$LOG"); [ ! -e "$D/putfail" ] || { echo x >> "$D/puts"; [ "$(wc -l < "$D/puts")" -gt "$(cat "$D/putfail")" ] || { echo "disk full" >&2; exit 1; }; } ;;
  cp*) [ ! -e "$D/cpfail" ] || { echo "no space" >&2; exit 1; }; printf 'tar of %s' "$2" ;;
  "image inspect"*) echo "x@${OLD}" ;;
  "tag "*) echo "$last=\${@: -2:1}" >> "$D/tags" ;;
  "compose version"*) ;;
  *" config -q"*) [ ! -e "$D/unset" ] || echo 'time="x" level=warning msg="The \\"DB_PASSWORD\\" variable is not set. Defaulting to a blank string."' >&2 ;;
  *" ps -q "*) echo new ;;
  *" pull "*) [ ! -e "$D/nopull" ] || { echo "no network" >&2; exit 1; } ;;
  *" up -d "*) if [ -e "$D/loop" ]; then echo '{"Id":"new","State":{"Status":"running","StartedAt":"X"},"RestartCount":X}' > "$D/loop.tpl"; fi ;;
esac
if [ -e "$D/loop.tpl" ]; then sed "s/X/$(date +%s%N)/g" "$D/loop.tpl" > "$D/c/new.json"; fi
exit 0
`;
const mount = (dest, o) => ({ Type: "volume", Name: "vol", Source: "/var/lib/docker/volumes/vol/_data", Destination: dest, RW: true, ...o });
const cont = (name, o) => ({ Id: name, Name: "/" + name, Image: "sha256:run-" + name, RestartCount: 0, Mounts: [], ...o, State: { Status: "running", ExitCode: 0, StartedAt: "t0", ...(o || {}).State }, Config: { Image: "img:1", Labels: {}, ...(o || {}).Config } });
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
        for (const f of ["events", "running"]) fs.writeFileSync(path.join(d, f), "");
        fs.mkdirSync(path.join(d, "c"));
        const add = (...l) => { for (const c of l) fs.writeFileSync(path.join(d, "c", c.Id + ".json"), JSON.stringify(c)); fs.writeFileSync(path.join(d, "running"), fs.readdirSync(path.join(d, "c")).map(n => n.slice(0, -5)).filter(n => n !== "new" && JSON.parse(fs.readFileSync(path.join(d, "c", n + ".json"))).State.Status === "running").join("\n") + "\n"); };
        add(cont("new"));
        const env = { ...process.env, PATH: bin + ":" + process.env.PATH, HOME: d, XDG_CONFIG_HOME: path.join(d, "cfg"), XDG_STATE_HOME: path.join(d, "state"), LOG: log, D: d, DOCKER_AUTO_ONCE: "1", NODE_TEST_CONTEXT: "child" };
        const run = (cmd, input) => { const r = spawnSync("bash", [script, ...cmd.split(" ")], { input: input || "", encoding: "utf8", env, timeout: 30000 }); return { rc: r.status, out: r.stdout, err: r.stderr }; };
        const calls = () => fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
        const text = A.conf({ ...conf, ...(conf.backup ? { backupDir: out } : {}) }, s => s);
        assert.equal(run("apply", text).err, "");
        const applied = calls(); fs.writeFileSync(log, "");
        fn({ d, out, env, add, run, calls, applied, text, clear: () => fs.writeFileSync(log, ""), put: (n, t) => fs.writeFileSync(path.join(d, n), t || ""), status: () => A.parseStatus(run("status").out), units: path.join(d, "cfg/systemd/user") });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
const ev = (...l) => l.map(([Action, ID, name, exitCode, signal, more]) => JSON.stringify({ Type: "container", Action, Actor: { ID, Attributes: { name, ...(exitCode ? { exitCode } : {}), ...(signal ? { signal } : {}), ...more } } })).join("\n") + "\n";
const notes = calls => calls().split("\n").filter(l => l.startsWith("NOTE"));
const oldCopy = (out, name, stamp) => { const d = path.join(out, name); fs.renameSync(path.join(d, fs.readdirSync(d)[0]), path.join(d, stamp)); return path.join(d, stamp); };
const STAMP = "20250101-000000";

test("stuck(): switched on but not running is told apart from off and from running (R4#1)", () => {
    const st = o => ({ watch: false, timer: false, ...o });
    assert.equal(A.stuck({}, st()), false);
    assert.equal(A.stuck({ watch: true }, st()), true);
    assert.equal(A.stuck({ heal: true }, st({ watch: true })), false);
    assert.equal(A.stuck({ check: true }, st({ watch: true })), true);
    assert.equal(A.stuck({ backup: ["db"] }, st()), false, "no folder yet: nothing to run");
    assert.equal(A.stuck({ backup: ["db"], backupDir: "/b" }, st({ timer: true })), false);
    const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.match(read("shell.qml"), /void \[[^\]]*DockerAuto\./, "applied when the shell starts");
    assert.match(read("services/DockerAuto.qml"), /onConfChanged/, "and when the settings change elsewhere");
});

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
    put("events", ev(["die", "1", "crash", "3"], ["kill", "2", "stopped", "", "15"], ["die", "2", "stopped", "137"], ["die", "3", "done", "0"],
        ["kill", "4", "reload", "", "1"], ["die", "4", "reload", "2"], ["die", "1", "crash", "3"], ["oom", "5", "big"], ["die", "5", "big", "137"], ["health_status: unhealthy", "6", "ill"],
        ["die", "7", "helper", "1", "", { "hoangducdt.helper": "1" }]));
    assert.equal(run("watch").rc, 0);
    assert.deepEqual(notes(calls).sort(), ["NOTE Container big hết RAM", "NOTE Container crash dừng vì lỗi (mã 3)", "NOTE Container ill báo không khoẻ", "NOTE Container reload dừng vì lỗi (mã 2)"]);
    assert.doesNotMatch(calls(), /docker restart/);
    assert.deepEqual(status().log.map(e => e.kind + " " + e.name).sort(), ["died crash", "died reload", "oom big", "sick ill"], "no line of the log is lost");
}));

test("watch: a child process out of memory does not hide the crash that comes later (R1#8)", () => box({ watch: true }, ({ put, run, calls }) => {
    put("events", ev(["oom", "5", "big"], ["die", "5", "big", "3"]));
    run("watch");
    assert.deepEqual(notes(calls).sort(), ["NOTE Container big dừng vì lỗi (mã 3)", "NOTE Container big hết RAM"]);
}));

test("watch: an unhealthy container is restarted, three times an hour at most; with notices off a crash stays quiet (R4#2)", () => box({ heal: true }, ({ put, run, calls }) => {
    put("events", ev(...Array(6).fill(["health_status: unhealthy", "6", "ill"]), ["die", "1", "crash", "3"], ["oom", "2", "big"]));
    run("watch");
    assert.equal(calls().match(/docker restart 6/g).length, 3);
    assert.equal(calls().match(/NOTE .*đã thôi thử/g).length, 1);
    assert.doesNotMatch(calls(), /crash|big/);
}));

test("watch: a container that was already unhealthy when watching starts is handled too (R1#7)", () => box({ watch: true, heal: true }, ({ put, run, calls }) => {
    put("unhealthy", JSON.stringify({ ID: "9", Names: "early" }) + "\n");
    run("watch");
    assert.match(calls(), /docker restart 9/);
    assert.match(calls(), /NOTE Container early không khoẻ, đã khởi động lại/);
}));

test("watch: labels of a container can neither hide its crash nor add an event of another one (R2#3)", () => box({ watch: true, heal: true }, ({ add, put, run, calls }) => {
    add(cont("liar", { State: { Status: "exited", ExitCode: 3 }, Config: { Image: "x", Labels: { exitCode: "0" } } }));
    put("events", ev(["die", "liar", "liar", "0"], ["die", "2", "x", "0\nhealth_status: unhealthy|victim|victim||"]));
    run("watch");
    assert.match(calls(), /NOTE Container liar dừng vì lỗi \(mã 3\)/);
    assert.doesNotMatch(calls(), /docker restart/);
}));

test("notices: text from a registry or a container never becomes markup (R2#8)", () => box({ backup: ["db"] }, ({ d, add, run, calls }) => {
    add(cont("db", { Mounts: [mount("/a&b<i>")] })); fs.writeFileSync(path.join(d, "cpfail"), "");
    run("daily");
    assert.match(calls(), /NOTE .*\/a&amp;b&lt;i&gt;: no space/);
}));

test("daily with Docker stopped: no docker command at all (its socket would start it), but it is said, once (R3#8)", () => box({ check: true, backup: ["db"] }, ({ add, put, run, calls, status }) => {
    put("stopped"); add(cont("db", { Mounts: [mount("/data")] }));
    assert.equal(run("daily").rc, 0); run("daily");
    assert.doesNotMatch(calls(), /^docker /m);
    assert.equal(notes(calls).length, 1);
    assert.deepEqual(status().log.map(e => e.kind), ["skipped", "skipped"]);
}));

test("backup: paused while copied, one archive per mount, old ones removed; a failure leaves the last good ones", () => box({ backup: ["db"], keep: 3 }, ({ add, out, put, run, calls, clear, status }) => {
    add(cont("db", { Mounts: [mount("/data"), mount("/etc/app", { RW: false }), mount("/var/run/docker.sock", { Type: "bind", Source: "/var/run/docker.sock" })] }));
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

test("backup folder inside the container's own data (also through another name): backup and restore both refuse, nothing is deleted (R1#1)", () => box({ backup: ["db"] }, ({ d, out, add, run, calls, clear }) => {
    add(cont("db", { Mounts: [mount("/data", { Source: "/elsewhere" })] })); run("daily"); oldCopy(out, "db", STAMP);
    const link = path.join(d, "alias"); fs.symlinkSync(d, link);
    for (const Source of [d, link, out, path.join(out, "db"), path.join(out, "db", STAMP), "/"]) {
        add(cont("db", { Mounts: [mount("/data", { Type: "bind", Name: "", Source })] })); clear();
        assert.notEqual(run("restore db " + STAMP).rc, 0, Source);
        run("daily");
        assert.doesNotMatch(calls(), /-delete|docker (stop|pause)/, Source);
        assert.equal(calls().match(/NOTE .*thư mục sao lưu nằm trong/g).length, 2, Source);
    }
    clear(); add(cont("db", { Mounts: [mount("/data", { Type: "bind", Name: "", Source: d + "/other" })] }));
    assert.equal(run("restore db " + STAMP).rc, 0, "a folder beside the backups is fine\n" + calls());
}));

test("restore: stopped, saved as it is now, emptied, filled, started; every reason to refuse leaves the container running and untouched", () => box({ backup: ["db"], keep: 3 }, ({ d, add, out, put, run, calls, clear, status }) => {
    const sock = mount("/var/run/docker.sock", { Type: "bind", Source: "/var/run/docker.sock" }), db = (...m) => add(cont("db", { Mounts: m }));
    db(mount("/data"), sock);
    run("daily");
    const from = oldCopy(out, "db", STAMP);
    clear();
    assert.equal(run("restore db " + STAMP).rc, 0, calls());
    const c = calls(), at = t => { const i = c.indexOf(t); assert.ok(i >= 0, t + "\n" + c); return i; };
    const order = ["hoangducdt-try", "docker stop db", "docker cp db:/data -", "-mindepth 1 -delete"].map(at);
    order.push(c.lastIndexOf("docker cp -a - helper:/"), at("docker start db"));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.match(c, /docker rm -f helper/);
    assert.doesNotMatch(c, /cp -a - db:/, "a read-only root file system would refuse it (R1#3)");
    for (const l of c.split("\n").filter(l => l.startsWith("docker run"))) assert.match(l, /--cap-drop ALL .*--security-opt no-new-privileges/, "R2#9");
    assert.match(c, /NOTE Đã khôi phục container db/);
    assert.equal(fs.readdirSync(path.join(out, "db")).length, 2, "the state before is kept as one more copy, none removed");
    assert.deepEqual(status().backups.map(b => [b.name, b.copies.length, b.copies[1].stamp]), [["db", 2, STAMP]]);

    const refused = (cmd, why) => { clear(); assert.notEqual(run(cmd).rc, 0); assert.doesNotMatch(calls(), /docker (stop|start)|cp db|-delete/); assert.match(calls(), why); };
    refused("restore gone " + STAMP, /container không còn/);
    refused("restore db 20240101-000000", /dữ liệu không đổi/);
    put("noshell"); refused("restore db " + STAMP, /không có công cụ/); fs.rmSync(path.join(d, "noshell"));
    put("readonly"); refused("restore db " + STAMP, /không ghi được/); fs.rmSync(path.join(d, "readonly"));
    add(cont("far", { Mounts: [mount("/x", { Name: "other", Source: "/o" })] }), cont("web", { Mounts: [mount("/y")] })); refused("restore db " + STAMP, /container khác: web/);
    fs.rmSync(path.join(d, "c/web.json"));
    db(mount("/data"), mount("/data/dash", { RW: false, Type: "bind", Source: "/cfg" })); refused("restore db " + STAMP, /lồng/);
    db(mount("/data"), mount("/data/later", { Name: "v2", Source: "/v2" })); refused("restore db " + STAMP, /lồng/);
    db(mount("/data"));
    const file = path.join(from, fs.readdirSync(from)[0]), good = fs.readFileSync(file);
    fs.writeFileSync(file, "junk"); refused("restore db " + STAMP, /bị hỏng/);
    fs.writeFileSync(file, good);
    put("stopped"); refused("restore db " + STAMP, /Docker đang dừng/);
    clear(); assert.equal(run("restore ../db " + STAMP).rc, 64); assert.equal(run("restore db ..").rc, 64); assert.equal(calls(), "");
}));

test("restore: a single mounted file is written in place, since Docker cannot replace it", () => box({ backup: ["db"] }, ({ add, d, out, put, run, calls, clear }) => {
    add(cont("db", { Mounts: [mount("/data"), mount("/etc/one.conf", { Type: "bind", Source: "/one.conf" })] })); put("one.conf", "a=1\n"); run("daily");
    oldCopy(out, "db", STAMP);
    clear(); put("one.conf", "a=2\n");
    assert.equal(run("restore db " + STAMP).rc, 0, calls());
    assert.equal(fs.readFileSync(path.join(d, "written"), "utf8"), "a=1\n");
}));

test("restore that fails half way: the data saved just before is put back and the container started", () => box({ backup: ["db"] }, ({ add, out, put, run, calls, clear }) => {
    add(cont("db", { Mounts: [mount("/data")] })); run("daily"); oldCopy(out, "db", STAMP);
    clear(); put("putfail", "1");
    assert.notEqual(run("restore db " + STAMP).rc, 0);
    assert.match(calls(), /docker start db/);
    assert.match(calls(), /NOTE .*đã trả dữ liệu như cũ: disk full/);
}));

test("restore that cannot even put the old data back: that copy is never pruned, and no empty backup follows (R1#2)", () => box({ backup: ["db"], keep: 3 }, ({ d, add, out, put, run, calls, clear }) => {
    add(cont("db", { Mounts: [mount("/data")] })); run("daily"); oldCopy(out, "db", STAMP);
    put("putfail", "9");
    assert.notEqual(run("restore db " + STAMP).rc, 0);
    const safe = /NOTE .*giữa chừng.* (\S+)$/m.exec(calls())[1];
    assert.ok(fs.existsSync(safe));
    clear(); add(cont("db", { Mounts: [mount("/data")], State: { Status: "exited" } }));
    for (let i = 0; i < 3; i++) run("daily");
    assert.equal(fs.readdirSync(path.join(out, "db")).length, 2, "the emptied container is not backed up over the good copies");
    assert.match(calls(), /NOTE Không sao lưu được container db: .*khôi phục trước/);
    add(cont("db", { Mounts: [mount("/data")] }));
    for (const n of ["20990101-000000", "20990102-000000", "20990103-000000"]) fs.mkdirSync(path.join(out, "db", n));
    run("daily");
    assert.ok(fs.existsSync(safe), "still kept when the container runs again");
    for (const n of ["20990101-000000", "20990102-000000", "20990103-000000"]) fs.rmSync(path.join(out, "db", n), { recursive: true });
    fs.rmSync(path.join(d, "putfail")); clear();
    const left = fs.readdirSync(path.join(out, "db")).sort();
    assert.equal(run("restore db " + path.basename(safe)).rc, 0, calls() + left);
    add(cont("db", { Mounts: [mount("/data")], State: { Status: "exited" } })); clear(); run("daily");
    assert.doesNotMatch(calls(), /NOTE Không sao lưu/, "a restore that works ends it");
}));

test("restore cut short (log out, power off): said at once, or by the next run when nothing could be said (R1#9)", () => box({ backup: ["db"] }, ({ d, env, add, out, put, run, calls, clear, status }) => {
    add(cont("db", { Mounts: [mount("/data")] })); run("daily"); oldCopy(out, "db", STAMP);
    const cut = sig => {
        for (const f of ["hanging", "wiped"]) fs.rmSync(path.join(d, f), { force: true });
        put("hang"); clear();
        spawnSync("bash", ["-c", 'setsid bash "$CUT_SCRIPT" restore db "$CUT_STAMP" & p=$!; for _ in $(seq 100); do [ -e "$D/hanging" ] && break; sleep 0.1; done; kill -"$CUT_SIG" -- -$p; wait $p'], { env: Object.assign({}, env, { CUT_SCRIPT: script, CUT_STAMP: STAMP, CUT_SIG: sig }), timeout: 30000 });
        fs.rmSync(path.join(d, "hang"));
    };
    cut("TERM");
    assert.match(calls(), /NOTE .*giữa chừng/);
    cut("KILL");
    assert.doesNotMatch(calls(), /NOTE/);
    status();
    assert.match(calls(), /NOTE .*giữa chừng.*\/db\//);
    clear(); status(); assert.doesNotMatch(calls(), /NOTE/, "once");
}));

test("new images: told once per version, nothing downloaded; images built here or pinned are skipped", () => box({ check: true }, ({ add, put, run, calls, clear }) => {
    add(cont("web", { Config: { Image: "nginx:1", Labels: null } }), cont("pin", { Config: { Image: "nginx@" + OLD } }));
    run("daily"); run("daily");
    assert.equal(calls().match(/NOTE Có bản mới cho container web: nginx:1/g).length, 1);
    assert.doesNotMatch(calls(), /pull/);
    clear(); put("offline"); run("daily");
    assert.doesNotMatch(calls(), /NOTE/);
}));

const stack = (dir, more) => cont("shop-db-1", { Config: { Image: "postgres:16", Labels: { "com.docker.compose.project": "shop", "com.docker.compose.service": "db", "com.docker.compose.project.working_dir": dir, "com.docker.compose.project.config_files": dir + "/compose.yml,/etc/b.yml", ...more } } });
test("update: only stacks picked, only their services with a new image; one that does not run goes back and is not tried again", () => {
    const T = os.tmpdir();
    box({ update: [T] }, ({ add, run, calls, status }) => {
        add(stack(T), cont("other", { Config: { Image: "nginx:1", Labels: { "com.docker.compose.project": "other", "com.docker.compose.service": "web", "com.docker.compose.project.working_dir": "/srv/other", "com.docker.compose.project.config_files": "/srv/other/c.yml" } } }));
        run("daily");
        assert.match(calls(), /docker compose -p shop --project-directory \S+ -f .*compose\.yml -f \/etc\/b\.yml pull -q db\n/);
        assert.match(calls(), /up -d --no-deps db\n/);
        assert.doesNotMatch(calls(), /-p other/);
        assert.match(calls(), /docker image rm hoangducdt-previous:/);
        assert.deepEqual(status().log.map(e => [e.kind, e.name, e.detail]), [["updated", "shop", "db"]]);
    });
    box({ update: [T] }, ({ d, add, put, run, calls, clear, status }) => {
        add(stack(T)); put("loop");
        run("daily");
        const tags = fs.readFileSync(path.join(d, "tags"), "utf8").trim().split("\n");
        assert.match(tags[0], /^hoangducdt-previous:\w+=sha256:run-shop-db-1$/, "the image that was running, not what the name points to now (R1#6)");
        assert.match(tags[1], /^postgres:16=hoangducdt-previous:/);
        assert.equal(calls().match(/up -d/g).length, 2);
        assert.match(calls(), /up -d --pull never --no-deps db/, "pull_policy: always would fetch the broken one again");
        assert.equal(status().log[0].kind, "rolledback", "a crash loop is not a version that runs (R1#4)");
        clear(); run("daily");
        assert.doesNotMatch(calls(), / pull /);
    });
    box({ update: [T] }, ({ add, put, run, calls, status }) => {
        add(stack(T)); put("nopull");
        run("daily");
        assert.doesNotMatch(calls(), /up -d/);
        assert.equal(status().log[0].detail, "no network");
    });
    box({ update: [T] }, ({ add, run, status }) => {
        add(stack(T), cont("new", { State: { Status: "running", Health: { Status: "starting" } }, Config: { Healthcheck: { Interval: 1e9, StartPeriod: 1e9, Retries: 1 } } }));
        run("daily");
        assert.equal(status().log[0].kind, "updated", "still starting after its own time limit is not broken (R1#10)");
    });
});

test("update keeps the env files and the project folder the stack was started with; missing values stop it (R1#5)", () => {
    const T = fs.mkdtempSync(path.join(os.tmpdir(), "hd-stk-"));
    try {
        fs.mkdirSync(path.join(T, "deploy")); fs.writeFileSync(path.join(T, "prod.env"), "A=1\n");
        const files = { "com.docker.compose.project.config_files": T + "/deploy/compose.yml", "com.docker.compose.project.environment_file": T + "/prod.env" };
        for (const u of [T, T + "/deploy"]) box({ update: [u] }, ({ add, put, run, calls }) => {
            add(stack(T, files)); put("loop"); run("daily");
            const l = calls().split("\n").filter(x => / (pull|up) /.test(x));
            assert.equal(l.length, 3);
            for (const x of l) assert.ok(x.includes(`--project-directory ${T} --env-file ${T}/prod.env -f ${T}/deploy/compose.yml`), x);
        });
        box({ update: [T] }, ({ add, put, run, calls }) => {
            add(stack(T, files)); put("unset"); run("daily");
            assert.match(calls(), /NOTE .*DB_PASSWORD/); assert.doesNotMatch(calls(), / (pull|up) /);
        });
        fs.rmSync(path.join(T, "prod.env"));
        box({ update: [T] }, ({ add, run, calls }) => {
            add(stack(T, files)); run("daily");
            assert.match(calls(), /NOTE .*prod\.env/); assert.doesNotMatch(calls(), / (pull|up) /);
        });
    } finally { fs.rmSync(T, { recursive: true, force: true }); }
});

test("remove: units, settings and lingering turned on here are gone; nothing else is touched", () => box({ watch: true, linger: true }, ({ d, units, run, calls, clear }) => {
    clear(); fs.writeFileSync(path.join(units, "mine.service"), "x");
    assert.equal(run("remove").rc, 0);
    assert.match(calls(), /--user disable .*--now sell-docker-watch\.service sell-docker-daily\.timer/);
    assert.match(calls(), /loginctl disable-linger/);
    assert.deepEqual(fs.readdirSync(units), ["mine.service"]);
    assert.equal(fs.existsSync(path.join(d, "cfg/hoangducdt/docker-auto.conf")), false);
    clear(); run("remove"); assert.equal(calls(), "");
}));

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

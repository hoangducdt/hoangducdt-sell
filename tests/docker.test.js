const test = require("node:test");
const assert = require("node:assert");
const { execFileSync } = require("child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const D = require("../lib/docker.js");

const M = D.MARK;
const id = c => c.repeat(64);
const lines = a => a.map(o => JSON.stringify(o)).join("\n");
const GB = 1073741824;
const PS = lines([
    { id: id("b"), name: "web", image: "nginx:1.27", state: "exited", status: "Exited (0) 2 hours ago", ports: "" },
    { id: id("a"), name: "db,db-alias", image: "postgres:16", state: "running", status: "Up 3 days (unhealthy)", ports: "0.0.0.0:8080->80/tcp, [::]:8080->80/tcp", project: "shop", service: "db" },
    { id: "nothex", name: "bad" }]);
const INSPECT = lines([
    { id: id("a"), imageId: "sha256:" + id("c"), restart: "always", mem: 2 * GB, nano: 1500000000, restarts: 4, oom: true,
        mounts: [{ Type: "volume", Name: "pg", Source: "/var/lib/docker/volumes/pg/_data", Destination: "/data" }, { Type: "bind", Source: "/srv/x", Destination: "/x" }] },
    { id: id("b"), imageId: "sha256:" + id("d"), restart: "no", mem: 32 * GB, nano: 16e9, restarts: 0, oom: false, mounts: null }]);

test("parse(): containers running first, with health, limits, restart policy, compose project, mounts", () => {
    const r = D.parse(`${M} version\n29.1.0 ${32 * GB} 16\n${M} ps\n${PS}\nnot json\n${M} inspect\n${INSPECT}\n`);
    assert.deepEqual([r.state, r.version, r.mem, r.cpus], ["ok", "29.1.0", 32 * GB, 16]);
    assert.deepEqual(r.containers.map(c => [c.name, c.state, c.short]), [["db", "running", "aaaaaaaaaaaa"], ["web", "exited", "bbbbbbbbbbbb"]]);
    const [db, web] = r.containers;
    assert.deepEqual([db.health, db.restart, db.restarts, db.oom, db.mem, db.cpus, db.project, db.service], ["unhealthy", "always", 4, false, 2 * GB, 1.5, "shop", "db"]);
    assert.deepEqual(db.mounts, [{ from: "pg", to: "/data", volume: true }, { from: "/srv/x", to: "/x", volume: false }]);
    assert.deepEqual(db.web, [{ port: 8080, url: "http://localhost:8080" }]);
    assert.deepEqual([web.mem, web.cpus, web.mounts], [0, 0, []], "a limit as big as the computer is no limit");
});

test("parse(): Docker missing, the daemon not reachable (with the reason), nothing read, no containers", () => {
    assert.equal(D.parse(`${M} missing\n`).state, "missing");
    const n = D.parse(`${M} noaccess\npermission denied while trying to connect to the Docker daemon socket\n`);
    assert.equal(n.state, "noaccess");
    assert.match(n.reason, /permission denied/);
    assert.equal(D.parse("").state, "");
    assert.deepEqual(D.parse(`${M} version\n29 1 1\n${M} ps\n${M} inspect\n`).containers, []);
});

test("parseStore(): images by tag (dangling marked once), volumes and networks in use or not, built-in networks", () => {
    const img = { ID: "sha256:" + id("c"), Repository: "postgres", Tag: "16", Size: "432MB", CreatedSince: "3 weeks ago" };
    const bad = { ID: "sha256:" + id("d"), Repository: "<none>", Tag: "<none>", Size: "120MB" };
    const r = D.parseStore(`${M} images\n${lines([img, { ...img, Tag: "latest" }, bad])}\n${M} dangling\n${lines([bad])}\n` +
        `${M} df\n${lines([{ Type: "Images", TotalCount: "2", Active: "1", Size: "552MB", Reclaimable: "120MB (21%)" }])}\n` +
        `${M} volumes\n${lines([{ Name: "pg", Size: "1.2GB", Links: "1", Driver: "local" }, { Name: "old", Size: "0B", Links: "0", Driver: "local" }])}\n` +
        `${M} networks\n${lines([{ ID: id("e"), Name: "bridge", Driver: "bridge" }, { ID: id("f"), Name: "shop_default", Driver: "bridge", Internal: "true" }])}\n${M} idle\n${id("f")}\n`);
    assert.deepEqual(r.images.map(i => [i.ref, i.dangling]), [["postgres:16", false], ["postgres:latest", false], ["sha256:" + id("d"), true]]);
    assert.deepEqual(r.df, [{ type: "Images", total: 2, active: 1, size: "552MB", reclaimable: "120MB" }]);
    assert.deepEqual(r.volumes.map(v => [v.name, v.used]), [["old", false], ["pg", true]]);
    assert.deepEqual(r.networks.map(n => [n.name, n.fixed, n.used, n.internal]), [["bridge", true, true, false], ["shop_default", false, false, true]]);
});

test("parse(): out of memory is only said of a container that is not running (R1#8)", () => {
    const of = state => D.parse(`${M} version\n29 1 1\n${M} ps\n${lines([{ id: id("a"), name: "x", state }])}\n${M} inspect\n${lines([{ id: id("a"), oom: true }])}\n`).containers[0].oom;
    assert.deepEqual(["running", "paused", "exited"].map(of), [false, false, true]);
});

test("the read: three docker calls whatever the number of containers (R5#4); a stopped service is not woken through its socket (R5#5)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-docker-")), log = path.join(d, "calls");
    const put = (n, body) => fs.writeFileSync(path.join(d, n), "#!/bin/sh\n" + body, { mode: 0o755 });
    put("docker", `echo "$1" >> "${log}"\ncase "$1" in info) echo "29 1 1" ;; ps) echo '{"id":"${id("a")}","name":"a","state":"running"}'; echo '{"id":"${id("b")}","name":"b","state":"exited"}' ;; inspect) for i; do :; done; echo "{\\"id\\":\\"$i\\",\\"restart\\":\\"always\\"}" ;; esac\n`);
    const read = () => D.parse(execFileSync("/bin/sh", D.readArgv().slice(1), { encoding: "utf8", env: { ...process.env, PATH: d + ":" + process.env.PATH } }));
    try {
        put("systemctl", "echo active\n");
        const r = read();
        assert.deepEqual(r.containers.map(c => [c.name, c.restart]), [["a", "no"], ["b", "always"]]);
        assert.deepEqual(fs.readFileSync(log, "utf8").trim().split("\n"), ["info", "ps", "inspect"]);
        fs.rmSync(log);
        put("systemctl", 'case "$2" in docker.service) echo inactive ;; *) echo active ;; esac\n');
        assert.equal(read().state, "noaccess");
        assert.ok(!fs.existsSync(log), "no docker command at all");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
    assert.equal(D.parse(`${M} noaccess\n 0 0\ncannot connect\n`).reason, "cannot connect");
});

test("the store: volumes are measured once, and only while their tab shows; what was not read stays (R5#3)", () => {
    const old = D.parseStore(`${M} df\n${lines([{ Type: "Images", TotalCount: "2" }])}\n${M} volumes\n${lines([{ Name: "pg", Links: "1" }])}\n`);
    assert.deepEqual(D.parseStore(`${M} images\n${M} df\n${lines([{ Type: "Images", TotalCount: "3" }])}\n`, old).volumes, old.volumes);
    const v = D.parseStore(`${M} volumes\n`, old);
    assert.deepEqual([v.volumes, v.df], [[], old.df]);
    for (const [on, want] of [[true, /system df -v/], [false, /system df --format/]]) {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-docker-")), log = path.join(d, "calls");
        fs.writeFileSync(path.join(d, "docker"), `#!/bin/sh\necho "$*" >> "${log}"\n`, { mode: 0o755 });
        execFileSync("/bin/sh", D.storeArgv(on).slice(1), { env: { ...process.env, PATH: d + ":" + process.env.PATH } });
        const df = fs.readFileSync(log, "utf8").split("\n").filter(l => l.startsWith("system df"));
        fs.rmSync(d, { recursive: true, force: true });
        assert.equal(df.length, 1); assert.match(df[0], want);
    }
});

test("logBatch(): only the lines that stay are formatted (R5#1)", () => {
    let n = 0;
    assert.equal(D.logBatch(["old"], Array(50000).fill("x"), l => { n++; return l; }).length, D.LOG_KEEP);
    assert.ok(n <= D.LOG_KEEP);
    for (const f of ["Docker", "DockerStacks"]) assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "../services", f + ".qml"), "utf8"), /onRead:[^\n]*(logLine|logPush)/, f);
});

test("webPorts(): one link per published TCP port, https on 443, none for databases, a fixed address kept", () => {
    assert.deepEqual(D.webPorts("0.0.0.0:8443->443/tcp, [::]:8443->443/tcp, 0.0.0.0:5432->5432/tcp, 53/udp, 192.0.2.4:81->81/tcp, 0.0.0.0:9000-9001->9000-9001/tcp"),
        [{ port: 8443, url: "https://localhost:8443" }, { port: 81, url: "http://192.0.2.4:81" }, { port: 9000, url: "http://localhost:9000" }]);
    assert.deepEqual(D.webPorts(""), []);
});

test("parseStats(): by container id", () => {
    const s = D.parseStats(lines([{ ID: id("a"), CPUPerc: "12.50%", MemPerc: "2.29%", MemUsage: "1.465MiB / 64MiB", NetIO: "1kB / 2kB", BlockIO: "0B / 0B" }]) + "\nnoise\n");
    assert.deepEqual(s[id("a")], { cpu: 12.5, mem: 2.29, used: "1.465MiB", net: "1kB / 2kB", disk: "0B / 0B" });
});

test("commands: only known actions on a real id, never a flag or a shell", () => {
    assert.deepEqual(D.actionArgv("restart", id("a")), ["docker", "restart", id("a")]);
    assert.deepEqual(D.actionArgv("rm", id("a")), ["docker", "rm", id("a")], "never forced: a running container is refused by Docker");
    assert.equal(D.actionArgv("kill", id("a")), null);
    for (const f of [x => D.actionArgv("stop", x), D.shellArgv, D.layersArgv, D.networkRmArgv, x => D.logsArgv(x), x => D.restartArgv(x, "no"), x => D.memArgv(x, GB), x => D.cpuArgv(x, 1)])
        for (const bad of ["", null, "--help", "a; rm -rf ~"]) assert.equal(f(bad), null);
    for (const f of [D.imageRmArgv, D.volumeRmArgv, D.pullArgv]) for (const bad of ["", null, "--all", "a b", "a;b"]) assert.equal(f(bad), null);
    assert.equal(D.restartArgv(id("a"), "sometimes"), null);
    assert.equal(D.pruneArgv("volumes"), null, "unused volumes hold data: only one at a time");
    assert.deepEqual(D.pruneArgv("images"), ["docker", "image", "prune", "-f"]);
    assert.deepEqual(D.pullArgv(" docker pull ghcr.io/a/b:1 "), ["docker", "pull", "ghcr.io/a/b:1"]);
});

test("limits: swap moves with memory (Docker refuses otherwise); no limit = all of the computer (Docker ignores 0)", () => {
    assert.deepEqual(D.memArgv(id("a"), GB, 32 * GB), ["docker", "update", "--memory", String(GB), "--memory-swap", String(2 * GB), id("a")]);
    assert.deepEqual(D.memArgv(id("a"), 0, 32 * GB).slice(3, 4), [String(32 * GB)]);
    assert.deepEqual(D.cpuArgv(id("a"), 0, 16), ["docker", "update", "--cpus", "16", id("a")]);
    assert.equal(D.memArgv(id("a"), 0, 0), null);
    assert.deepEqual(D.memChoices(3 * GB, 0.75 * GB).map(D.memText), ["0 MB", "256 MB", "512 MB", "768 MB", "1 GB", "2 GB"]);
    assert.deepEqual(D.cpuChoices(4, 1.5), [0, 0.5, 1, 1.5, 2]);
});

test("logs: followed, bounded, colours and control characters dropped, the time kept short", () => {
    const a = D.logsArgv(id("a"), 99999);
    assert.deepEqual(a.slice(4), ["docker", "logs", "--follow", "--tail", "2000", "--timestamps", id("a")]);
    assert.equal(D.logLine("2026-12-25T08:11:30.994058100Z \x1b[31mfailed\x1b[0m\r"), [new Date("2026-12-25T08:11:30Z")].map(d => [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, "0")).join(":"))[0] + "  failed", "in the local time zone");
    assert.equal(D.logLine("plain"), "plain");
    const many = D.logPush(Array(D.LOG_KEEP).fill("x"), ["last"]);
    assert.deepEqual([many.length, many[many.length - 1]], [D.LOG_KEEP, "last"]);
});

test("pullStep(): layers done out of those seen", () => {
    let s = { layers: {}, done: 0, total: 0 };
    for (const l of ["16: Pulling from library/x", "aaaaaaaaaaaa: Pulling fs layer", "bbbbbbbbbbbb: Already exists", "aaaaaaaaaaaa: Download complete"]) s = D.pullStep(s, l);
    assert.deepEqual([s.done, s.total], [1, 2]);
    s = D.pullStep(s, "aaaaaaaaaaaa: Pull complete");
    assert.deepEqual([s.done, s.total], [2, 2]);
});

test("parseLayers(), errorText(): plain text of what Docker says", () => {
    assert.deepEqual(D.parseLayers(lines([{ Size: "0B", CreatedBy: '/bin/sh -c #(nop)  CMD ["x"]' }, { Size: "12MB", CreatedBy: "/bin/sh -c apt   install y" }])),
        [{ size: "0B", empty: true, by: 'CMD ["x"]' }, { size: "12MB", empty: false, by: "apt install y" }]);
    assert.equal(D.errorText("warning\nError response from daemon: No such image: x:1\n"), "No such image: x:1");
    assert.equal(D.errorText(""), "");
});

test("the read scripts with no docker on PATH: say so and end; they are valid shell", () => {
    const env = { PATH: "/nonexistent" };
    assert.equal(D.parse(execFileSync("/bin/sh", D.readArgv().slice(1), { encoding: "utf8", env })).state, "missing");
    assert.deepEqual(D.parseStore(execFileSync("/bin/sh", D.storeArgv().slice(1), { encoding: "utf8", env })).images, []);
});

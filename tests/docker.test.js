// 6.153: lib/docker.js — the dashboard's Docker tab, from fixed `docker … --format "{{json .}}"` samples.
const test = require("node:test");
const assert = require("node:assert");
const D = require("../lib/docker.js");

const M = D.MARK;
const id = c => c.repeat(64);
const PS = [
    { ID: id("b"), Names: "web", Image: "nginx:1.27", State: "exited", Status: "Exited (0) 2 hours ago", Ports: "" },
    { ID: id("a"), Names: "db,db-alias", Image: "postgres:16", State: "running", Status: "Up 3 days", Ports: "0.0.0.0:5432->5432/tcp" },
    { ID: "nothex", Names: "bad" }
].map(o => JSON.stringify(o)).join("\n");
const IMAGES = JSON.stringify({ ID: "sha256:" + id("c"), Repository: "postgres", Tag: "16", Size: "432MB", CreatedSince: "3 weeks ago" });
const DANGLING = JSON.stringify({ ID: "sha256:" + id("d"), Repository: "<none>", Tag: "<none>", Size: "120MB", CreatedSince: "2 months ago" });
const DF = JSON.stringify({ Type: "Images", TotalCount: "2", Active: "1", Size: "552MB", Reclaimable: "120MB (21%)" });

test("parse(): containers running first, images (dangling marked), disk use, version", () => {
    const r = D.parse(`${M} version\n29.1.0\n${M} ps\n${PS}\nnot json\n${M} images\n${IMAGES}\n${M} dangling\n${DANGLING}\n${IMAGES}\n${M} df\n${DF}\n`);
    assert.equal(r.state, "ok");
    assert.equal(r.version, "29.1.0");
    assert.deepEqual(r.containers.map(c => [c.name, c.state, c.short]), [["db", "running", "aaaaaaaaaaaa"], ["web", "exited", "bbbbbbbbbbbb"]]);
    assert.equal(r.containers[0].ports, "0.0.0.0:5432->5432/tcp");
    assert.deepEqual(r.images.map(i => [i.repo, i.dangling, i.short]), [["postgres", false, "cccccccccccc"], ["<none>", true, "dddddddddddd"]]);
    assert.deepEqual(r.df, [{ type: "Images", total: 2, active: 1, size: "552MB", reclaimable: "120MB" }]);
    assert.equal(D.danglingCount(r.images), 1);
});

test("parse(): Docker missing, or the daemon not reachable (with the reason), or nothing at all", () => {
    assert.equal(D.parse(`${M} missing\n`).state, "missing");
    const n = D.parse(`${M} noaccess\npermission denied while trying to connect to the Docker daemon socket\n`);
    assert.equal(n.state, "noaccess");
    assert.match(n.reason, /permission denied/);
    assert.deepEqual(D.parse(`${M} version\n29\n${M} ps\n${M} images\n${M} df\n`).containers, []);
});

test("commands: only known actions on a real id; logs bounded; prune touches dangling images only", () => {
    assert.deepEqual(D.actionArgv("restart", id("a")), ["docker", "restart", id("a")]);
    assert.equal(D.actionArgv("rm", id("a")), null);
    assert.equal(D.actionArgv("stop", "a; rm -rf ~"), null);
    assert.deepEqual(D.logsArgv(id("a"), 99999), ["docker", "logs", "--tail", "2000", "--timestamps", id("a")]);
    assert.equal(D.logsArgv("--help"), null);
    assert.deepEqual(D.pruneArgv(), ["docker", "image", "prune", "-f"]);
});

test("READ_SH with no docker on PATH: says so and ends", () => {
    const out = require("child_process").execFileSync("/bin/sh", ["-c", D.READ_SH], { encoding: "utf8", env: { PATH: "/nonexistent" } });
    assert.equal(D.parse(out).state, "missing");
});

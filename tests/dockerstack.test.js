const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const S = require("../lib/dockerstack.js");

const script = path.join(__dirname, "../scripts/docker-stack.sh");
const FAKE = `#!/bin/sh
echo "$PWD| $*" >> "$LOG"
case "$*" in
  "compose version"*) [ -z "$NOPLUGIN" ] || exit 1 ;;
  ps*) [ ! -f "$STATE/labels" ] || echo one ;;
  "inspect one") cat "$STATE/labels" ;;
  *"compose ls"*) echo '[{"Name":"demo","Status":"running(1)","ConfigFiles":"/srv/demo/compose.yml"}]' ;;
  *config*) f=""; e=""; while [ $# -gt 0 ]; do case "$1" in -f) f="$2" ;; --env-file) e="$2" ;; esac; shift; done
    if grep -qs BROKEN "$f" "$e"; then echo "validating $f: services.web is wrong" >&2; exit 1; fi ;;
  *" pull "*) exit "\${PULL_RC:-0}" ;;
esac
`;
function box(fn) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-stack-"));
    try {
        const bin = path.join(d, "bin"), dir = path.join(d, "my stack"), log = path.join(d, "log");
        fs.mkdirSync(bin); fs.mkdirSync(dir);
        fs.writeFileSync(path.join(bin, "docker"), FAKE, { mode: 0o755 });
        const run = (args, input, extra) => {
            const r = spawnSync("bash", [script, ...args], { input: input || "", encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH, HOME: d, XDG_STATE_HOME: path.join(d, "state"), LOG: log, STATE: d, ...extra } });
            return { rc: r.status, out: r.stdout, err: r.stderr };
        };
        fn({ d, dir, run, log: () => fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "", backups: path.join(d, "state/hoangducdt/compose-backups") });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

test("write: checked with compose first, the old text backed up, mode kept, nothing left behind", () => box(({ dir, run, backups }) => {
    const f = path.join(dir, "compose.yml");
    fs.writeFileSync(f, "services: {}\n"); fs.chmodSync(f, 0o640);
    const md5 = S.parseFile(run(["read", dir, "compose.yml"]).out).md5;
    const bad = run(["write", dir, "compose.yml", md5], "BROKEN\n");
    assert.equal(bad.rc, 2);
    assert.equal(S.errorOf(bad.err).raw, "validating compose.yml: services.web is wrong", "the user's file name, not the temporary one");
    assert.equal(fs.readFileSync(f, "utf8"), "services: {}\n");
    const ok = run(["write", dir, "compose.yml", md5], "services: {a: {}}\n");
    assert.equal(ok.rc, 0, ok.err);
    assert.equal(fs.readFileSync(f, "utf8"), "services: {a: {}}\n");
    assert.equal(fs.statSync(f).mode & 0o777, 0o640);
    assert.deepEqual(fs.readdirSync(dir), ["compose.yml"]);
    const saved = fs.readdirSync(backups).filter(n => n !== ".lock");
    assert.equal(saved.length, 1);
    assert.equal(fs.readFileSync(path.join(backups, saved[0]), "utf8"), "services: {}\n");
    assert.equal(fs.statSync(path.join(backups, saved[0])).mode & 0o077, 0, "a backup may hold passwords");
    const stale = run(["write", dir, "compose.yml", md5], "services: {b: {}}\n");
    assert.equal(stale.rc, 3);
    assert.equal(S.errorOf(stale.err).key, S.ERRORS.conflict);
}));

test("write: a new .env is private and checked against the compose file; a symlink stays one", () => box(({ d, dir, run }) => {
    fs.writeFileSync(path.join(dir, "compose.yml"), "services: {}\n");
    assert.equal(run(["write", dir, ".env", "none"], "BROKEN=1\n").rc, 2);
    assert.equal(fs.existsSync(path.join(dir, ".env")), false);
    assert.equal(run(["write", dir, ".env", "none"], "A=1\n").rc, 0);
    assert.equal(fs.statSync(path.join(dir, ".env")).mode & 0o777, 0o600);
    const real = path.join(d, "real.yml");
    fs.writeFileSync(real, "x\n"); fs.symlinkSync(real, path.join(dir, "extra.yml"));
    assert.equal(run(["write", dir, "extra.yml", S.parseFile(run(["read", dir, "extra.yml"]).out).md5], "y\n").rc, 0);
    assert.ok(fs.lstatSync(path.join(dir, "extra.yml")).isSymbolicLink());
    assert.equal(fs.readFileSync(real, "utf8"), "y\n");
}));

test("read / write: only a compose file or .env of the folder itself", () => box(({ dir, run }) => {
    for (const n of ["../x.yml", "notes.txt", "-f.yml", "a/b.yml", ".bashrc"]) {
        assert.notEqual(run(["read", dir, n]).rc, 0, n);
        assert.notEqual(run(["write", dir, n, "none"], "x").rc, 0, n);
    }
    assert.equal(S.errorOf(run(["read", "relative", "a.yml"]).err).key, S.ERRORS.folder);
}));

test("run: in the folder, with the running project's own files; an update that cannot download does not restart", () => box(({ dir, run, log }) => {
    fs.writeFileSync(path.join(dir, "compose.yml"), "services: {}\n");
    const st = { dir, file: "compose.yml", project: "", files: [] };
    assert.equal(run(S.runArgv(script, "up", st).slice(1)).rc, 0);
    assert.match(log(), /my stack\| compose --progress plain up -d\n/);
    assert.equal(run(S.runArgv(script, "stop", { ...st, project: "demo", files: ["/a/x.yml", "/a/y.yml"] }).slice(1)).rc, 0);
    assert.match(log(), /-p demo -f \/a\/x\.yml -f \/a\/y\.yml --profile \* stop\n/, "services of a profile stop too (R1#18)");
    const before = log().match(/ up -d/g).length;
    assert.notEqual(run(S.runArgv(script, "update", st).slice(1), "", { PULL_RC: "1" }).rc, 0);
    assert.equal(log().match(/ up -d/g).length, before);
    assert.equal(run(S.runArgv(script, "update", st).slice(1)).rc, 0);
    assert.equal(log().match(/ up -d/g).length, before + 1);
    assert.equal(S.runArgv(script, "rm", st), null);
    assert.equal(S.runArgv(script, "up", { ...st, file: "" }), null);
}));

test("run: the env files and the project folder a stack was started with are used again, also after it was removed (R1#5, R2#1)", () => box(({ d, dir, run, log }) => {
    fs.mkdirSync(path.join(dir, "deploy")); fs.writeFileSync(path.join(dir, "deploy/c.yml"), "services: {}\n"); fs.writeFileSync(path.join(dir, "prod.env"), "A=1\n");
    const L = "com.docker.compose.project", file = dir + "/deploy/c.yml";
    const labels = () => fs.writeFileSync(path.join(d, "labels"), JSON.stringify([{ Config: { Labels: { [L]: "demo", [L + ".working_dir"]: dir, [L + ".config_files"]: file, [L + ".environment_file"]: dir + "/prod.env" } } }]));
    const st = { dir: dir + "/deploy", file: "c.yml", project: "demo", files: [file] }, want = `-p demo --project-directory ${dir} --env-file ${dir}/prod.env -f ${file}`;
    labels();
    for (const a of ["up", "update", "build", "down"]) {
        assert.equal(run(S.runArgv(script, a, st).slice(1)).rc, 0);
        assert.ok(log().trim().split("\n").pop().includes(want), a + "\n" + log());
    }
    fs.rmSync(path.join(d, "labels"));
    assert.equal(run(S.runArgv(script, "up", { ...st, project: "", files: [] }).slice(1)).rc, 0);
    assert.ok(log().trim().split("\n").pop().includes(want), log());
    labels(); run(["write", dir + "/deploy", "c.yml", S.parseFile(run(["read", dir + "/deploy", "c.yml"]).out).md5], "services: {a: {}}\n");
    assert.match(log(), new RegExp(`--project-directory ${dir} --env-file ${dir}/prod.env -f \\S*my stack/deploy/.hoangducdt-check.* config`));
    fs.rmSync(path.join(dir, "prod.env"));
    const gone = run(S.runArgv(script, "up", st).slice(1));
    assert.notEqual(gone.rc, 0);
    assert.equal(S.errorOf(gone.err).key, S.ERRORS.env);
    assert.equal(run(S.runArgv(script, "stop", st).slice(1)).rc, 0, "stopping needs no values");
}));

test("no compose plugin: said as such, a good file is not called wrong (R1#20)", () => box(({ dir, run }) => {
    fs.writeFileSync(path.join(dir, "compose.yml"), "services: {}\n");
    for (const a of [["run", "up", dir, ""], ["write", dir, "compose.yml", "none"]]) assert.equal(S.errorOf(run(a, "x", { NOPLUGIN: "1" }).err).key, S.ERRORS.compose);
}));

test("a folder name is only text in the error (R2#7); the file Compose itself would take is the one opened (R3#12)", () => box(({ d, run }) => {
    const odd = path.join(d, "x|y|;e touch PWNED;#"); fs.mkdirSync(odd);
    const r = run(["write", odd, "compose.yml", "none"], "BROKEN\n");
    assert.equal(S.errorOf(r.err).raw, "validating compose.yml: services.web is wrong");
    assert.ok(!fs.existsSync(path.join(odd, "PWNED")) && !fs.existsSync("PWNED"));
    for (const n of ["docker-compose.yaml", "docker-compose.yml"]) fs.writeFileSync(path.join(odd, n), "x");
    assert.equal(run(["find", odd]).out, "docker-compose.yml");
}));

test("plain(), withEol(): a Windows file is not changed by being opened, and keeps its line ends (R1#12)", () => {
    const f = "a: 1\r\nb: 2\r\n";
    assert.equal(S.plain(f), "a: 1\nb: 2\n");
    assert.equal(S.plain("a\u00a0b"), "a b");
    assert.equal(S.withEol("a: 1\nb: 3\n", f), "a: 1\r\nb: 3\r\n");
    assert.equal(S.withEol("a\nb\n", "a\n"), "a\nb\n");
});

test("parse(): a saved stack keeps its id when it starts (R1#11); two projects of one folder both show", () => {
    const off = S.parse("@@found /srv/a\tcompose.yml\n@@ls\n[]\n", []), on = S.parse('@@found /srv/a\tcompose.yml\n@@ls\n[{"Name":"a","ConfigFiles":"/srv/a/compose.yml"},{"Name":"b","ConfigFiles":"/srv/a/compose.yml"}]\n', []);
    assert.equal(off[0].id, on[0].id);
    assert.deepEqual(on.map(s => [s.project, s.saved]), [["a", true], ["b", true]]);
    assert.notEqual(on[0].id, on[1].id);
});

test("list + parse(): saved folders first known by their file, running stacks from anywhere, containers counted", () => box(({ dir, run }) => {
    fs.writeFileSync(path.join(dir, "docker-compose.yml"), "services: {}\n");
    const text = run(S.listArgv(script, [dir, "/nonexistent/x"]).slice(1)).out;
    const cs = [{ project: "demo", state: "running", health: "unhealthy" }, { project: "demo", state: "exited" }, { project: "", state: "running" }];
    const l = S.parse(text, cs);
    assert.deepEqual(l.map(s => [s.name, s.file, s.saved, s.running, s.total, s.bad]), [["demo", "compose.yml", false, 1, 2, 1], ["my stack", "docker-compose.yml", true, 0, 0, 0], ["x", "", true, 0, 0, 0]]);
    const both = S.parse('@@found /srv/demo\tcompose.yml\n@@ls\n[{"Name":"other","ConfigFiles":"/srv/demo/compose.yml,/srv/demo/b.yml"}]\n', []);
    assert.equal(both.length, 1);
    assert.deepEqual([both[0].project, both[0].files.length, both[0].saved], ["other", 2, true]);
    assert.deepEqual(S.parse("", null), []);
}));

test("cleanDir(), dirs(), parseFile()", () => {
    assert.equal(S.cleanDir("~/stacks/web/", "/home/u"), "/home/u/stacks/web");
    assert.equal(S.cleanDir("relative"), "");
    assert.equal(S.cleanDir("/"), "/");
    assert.deepEqual(S.dirs(["/a", "/a", "b", 3, "/c/"]), ["/a"]);
    assert.deepEqual(S.parseFile("none\n"), { md5: "none", text: "" });
    assert.equal(S.parseFile("oops"), null);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const probe = spawnSync("sh", ["-c", "printf '#include <security/pam_appl.h>\\n#include <systemd/sd-login.h>\\n' | cc -E -x c - >/dev/null 2>&1"]);
const skip = probe.status !== 0 && "no cc / pam / systemd headers";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-login-pam-"));
const bin = path.join(dir, "harness");
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const run = (...args) => {
    const r = spawnSync(bin, args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trimEnd();
};
const entry = (folder, name, text) => {
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    fs.writeFileSync(path.join(dir, folder, name + ".desktop"), text);
};

test("the harness builds with warnings as errors", { skip }, () => {
    const r = spawnSync("cc", ["-std=gnu17", "-O1", "-g", "-fsanitize=address,undefined", "-Wall", "-Wextra", "-Werror", "-o", bin,
        path.join(__dirname, "c", "login_pam_harness.c"), "-lpam", "-lsystemd"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
});

test("a session that ends in the very last moment of the wait did not last", { skip }, () => {
    assert.deepEqual(["0", "950", "3000"].map(ms => run("lasts", ms)), ["ended", "ended", "lasted"]);
});

test("a session is a file name in the session folders, never a path or a command", { skip }, () => {
    entry("sessions", "niri", "[Desktop Entry]\nName=Niri\nExec=niri-session\nDesktopNames=niri;GNOME;\n");
    assert.equal(run("session", "niri"), "niri-session|niri:GNOME");
    fs.writeFileSync(path.join(dir, "evil.desktop"), "[Desktop Entry]\nExec=evil\n");
    for (const bad of ["../evil", "/etc/passwd", "", ".niri", "-c", "a b", "niri;id", "none"]) assert.equal(run("session", bad), "refused", bad);
});

test("Exec: only from the main group, without field codes, not cut when too long", { skip }, () => {
    entry("sessions", "groups", "[Other]\nExec=wrong\n[Desktop Entry]\nExec=right --x %U 100%%\n[Desktop Action a]\nExec=wrong\n");
    assert.equal(run("session", "groups"), "right --x  100%|");
    entry("sessions", "long", "[Desktop Entry]\nExec=" + "a".repeat(3000) + "\n");
    assert.equal(run("session", "long"), "refused");
    entry("sessions", "empty", "[Desktop Entry]\nExec=%f\n");
    assert.equal(run("session", "empty"), "refused");
});

test("the safe session of Sell wins over a system file of the same name", { skip }, () => {
    entry("own", "sell-safe", "[Desktop Entry]\nExec=own\n");
    entry("sessions", "sell-safe", "[Desktop Entry]\nExec=other\n");
    assert.equal(run("session", "sell-safe"), "own|");
});

test("settings, names, screens", { skip }, () => {
    fs.writeFileSync(path.join(dir, "conf"), "AutoLoginUser=an\nAutoLoginUserX=no\nAutoLoginSession=\n");
    assert.equal(run("setting", "conf", "AutoLoginUser"), "an");
    assert.equal(run("setting", "conf", "AutoLoginSession"), "missing");
    assert.equal(run("setting", "absent", "AutoLoginUser"), "missing");
    assert.equal(run("name", "nguyen.an_1-x"), "good");
    assert.equal(run("name", "a\nb"), "bad");
    assert.equal(run("vt", "0x2"), "7");
    assert.equal(run("vt", "0x182"), "9");
    assert.equal(run("vt", "0xffff"), "0");
});

test("automatic sign-in is used up once", { skip }, () => {
    assert.equal(run("once", "used"), "10");
    fs.symlinkSync("elsewhere", path.join(dir, "link"));
    assert.equal(run("once", "link"), "00");
    assert.equal(fs.existsSync(path.join(dir, "elsewhere")), false);
});

test("the unlock stamp: boot-time seconds, readable by all, writable by its owner only", { skip }, () => {
    const up = Number(fs.readFileSync("/proc/uptime", "utf8").split(" ")[0]);
    assert.equal(run("stamp", "unlock", "c7"), "11");
    const file = path.join(dir, "unlock", "c7");
    const at = Number(fs.readFileSync(file, "utf8"));
    assert.ok(at >= up && at < up + 5, up + " " + at);
    assert.equal(fs.statSync(file).mode & 0o777, 0o644);
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o022, 0);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ["c7"]);
    assert.equal(run("stamp", "unlock", "../c7"), "00");
});

const talk = (reply) => new Promise((resolve, reject) => {
    const sock = path.join(dir, "s" + Math.random().toString(36).slice(2));
    let got = "", err = "";
    const server = net.createServer({ allowHalfOpen: false }, c => {
        c.on("data", b => { got += b; if (got.endsWith("\n") && reply !== null) { reply(c); reply = null; } });
        c.on("error", () => {});
    }).listen(sock, () => {
        const p = spawn("python3", ["-I", "-c", "import os,socket,sys\ns=socket.socket(socket.AF_UNIX);s.connect(sys.argv[1]);os.dup2(s.fileno(),0);os.execv(sys.argv[2],[sys.argv[2],'talk'])", sock, bin], { cwd: dir });
        p.stderr.on("data", b => { err += b; });
        p.on("error", reject);
        p.on("close", () => { server.close(); resolve({ got, err }); });
    });
});

test("the conversation: one line per message whatever PAM says, the answer comes back", { skip }, async () => {
    const r = await talk(c => c.write("mk với dấu\n"));
    assert.equal(r.got, "secret Password: failed fake\nerror no [2J\n");
    assert.match(r.err, /^0 mk với dấu\n1\n$/);
});

test("the conversation ends with an error when the greeter leaves, sends too much or a zero byte", { skip }, async () => {
    for (const reply of [c => c.end(), c => c.write("x".repeat(5000) + "\n"), c => c.write("a\0b\n")])
        assert.match((await talk(reply)).err, /^19 -\n$/);
});

test("a log line loses its colours and control characters", { skip }, () => {
    assert.equal(run("plain", "\x1b[2m12:00\x1b[0m \x1b[34mDEBUG\x1b[0m a\tb\nrest"), "12:00 DEBUG a b|");
    assert.equal(run("plain", "cut \x1b[3"), "cut |");
    assert.equal(run("plain", "end\x1b"), "end |");
    assert.equal(run("plain", ""), "|");
});

test("a text console is left alone only once the plain sign-in screen is needed", { skip }, () => {
    const mode = path.join(dir, "mode");
    assert.equal(run("trouble"), "0");
    fs.writeFileSync(mode, "full\n");
    assert.equal(run("trouble"), "0");
    fs.writeFileSync(mode, "basic\n");
    assert.equal(run("trouble"), "1");
    fs.rmSync(mode);
    fs.symlinkSync("elsewhere", mode);
    assert.equal(run("trouble"), "0");
});

test("a version that signed somebody in is marked and its failures are forgotten", { skip }, () => {
    fs.mkdirSync(path.join(dir, "keep"));
    fs.writeFileSync(path.join(dir, "keep", "failures"), "1\n");
    run("good");
    assert.deepEqual(fs.readdirSync(path.join(dir, "keep")), ["good"]);
});

test("passwords stay out of core files and off the console; the session gets its own limit back", { skip }, () => {
    assert.equal(run("cores"), "0 0 1");
    assert.equal(run("silent"), "1 0");
});

test("the NVIDIA device files are made before the sign-in screen, for every card and without hanging", { skip }, () => {
    const tool = path.join(dir, "modprobe"), calls = path.join(dir, "modprobe-calls");
    const asked = () => { const t = fs.existsSync(calls) ? fs.readFileSync(calls, "utf8").trim().split("\n") : []; fs.rmSync(calls, { force: true }); return t.sort(); };
    const card = (name, text) => {
        fs.mkdirSync(path.join(dir, "cards", name), { recursive: true });
        fs.writeFileSync(path.join(dir, "cards", name, "information"), text);
    };
    fs.writeFileSync(tool, '#!/bin/sh\necho "$* LD_PRELOAD=${LD_PRELOAD-}" >> modprobe-calls\n', { mode: 0o755 });
    assert.equal(run("graphics"), "0");
    assert.deepEqual(asked(), []);
    card("0000:08:00.0", "Model: \t\t RTX\nDevice Minor: \t 0\n");
    card("0000:09:00.0", "Model: \t\t RTX\nDevice Minor: \t 12\n");
    card("0000:0a:00.0", "Device Minor: \t x; id\n");
    assert.equal(run("graphics"), "2");
    assert.deepEqual(asked(), ["-c 0 LD_PRELOAD=", "-c 12 LD_PRELOAD=", "-c 255 LD_PRELOAD=", "-m LD_PRELOAD="]);
    fs.writeFileSync(tool, "#!/bin/sh\nexec sleep 30\n", { mode: 0o755 });
    const before = Date.now();
    run("graphics");
    assert.ok(Date.now() - before < 5000);
    fs.rmSync(tool);
    assert.equal(run("graphics"), "2");
});

test("the sign-in screen and the rescue screen never depend on that step", () => {
    const unit = fs.readFileSync(path.join(__dirname, "..", "login", "system", "units", "sell-greeter.service"), "utf8");
    assert.match(unit, /^ExecStartPre=\+-\/usr\/lib\/hoangducdt\/login\/sell-login-pam graphics$/m);
    assert.match(unit, /^NoNewPrivileges=yes$/m);
});

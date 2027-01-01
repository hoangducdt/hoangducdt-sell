const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const repo = path.join(__dirname, "..");
const hasJq = spawnSync("jq", ["--version"]).status === 0;

function sandbox(t) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-login-ctl-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    const R = path.join(d, "root"), lib = path.join(R, "usr/lib/hoangducdt"), keep = path.join(R, "var/lib/sell-login-ctl");
    fs.mkdirSync(path.join(R, "etc/pam.d"), { recursive: true });
    fs.mkdirSync(path.join(R, "etc/systemd/system"), { recursive: true });
    fs.mkdirSync(path.join(R, "usr/share/wayland-sessions"), { recursive: true });
    fs.writeFileSync(path.join(R, "etc/pam.d/system-login"), "");
    fs.writeFileSync(path.join(R, "usr/share/wayland-sessions/niri.desktop"), "");
    const ctl = (args, env = {}) => spawnSync("bash", [path.join(repo, "scripts/login-ctl.sh"), ...args], { encoding: "utf8",
        env: { ...process.env, PKEXEC_UID: "", SUDO_UID: "", ...env, SELL_LOGIN_ROOT: R, SELL_TEST_EUID: "1000" } });
    const stage = (version, oldest = 1) => {
        const s = path.join(d, "login-stage");
        fs.rmSync(s, { recursive: true, force: true });
        fs.mkdirSync(path.join(s, "sessions"), { recursive: true });
        fs.mkdirSync(path.join(s, "greeter"));
        fs.cpSync(path.join(repo, "login/system"), path.join(s, "system"), { recursive: true });
        for (const f of ["sell-login", "sell-login-pam", "sell-login-rescue", "sell-greeter", "sell-safe", "safe.kdl", "greeter/app-greeter.qml", "greeter/greeter.kdl", "sessions/sell-safe.desktop"])
            fs.writeFileSync(path.join(s, f), "v" + version);
        fs.writeFileSync(path.join(s, "VERSION"), version + "\n");
        fs.writeFileSync(path.join(s, "OLDEST"), oldest + "\n");
        return s;
    };
    const ok = (...a) => { const r = ctl(a); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    const status = () => Object.fromEntries(ok("status").trim().split("\n").map(l => l.split("=")));
    const good = () => fs.writeFileSync(path.join(keep, "good"), "");
    const calls = () => fs.existsSync(path.join(R, "calls")) ? fs.readFileSync(path.join(R, "calls"), "utf8") : "";
    return { d, R, lib, keep, ctl, stage, ok, status, good, calls };
}

test("install: files in place, nothing turned on, a version that never signed anybody in is not kept", t => {
    const s = sandbox(t);
    s.ok("install", s.stage(1));
    assert.deepEqual([s.status().version, s.status().previous, s.status().on], ["1", "0", "0"]);
    assert.ok(fs.existsSync(path.join(s.R, "etc/pam.d/sell-login")));
    assert.ok(fs.existsSync(path.join(s.R, "etc/systemd/system/sell-login-pam@.service")));
    assert.equal(fs.statSync(path.join(s.lib, "login/sell-login-pam")).mode & 0o777, 0o755);
    assert.doesNotMatch(s.calls(), /enable/);
    s.ok("install", s.stage(2));
    assert.deepEqual([s.status().version, s.status().previous], ["2", "0"]);
    s.good();
    s.ok("install", s.stage(3));
    assert.deepEqual([s.status().version, s.status().previous], ["3", "2"]);
    s.ok("install", s.stage(4));
    assert.deepEqual([s.status().version, s.status().previous], ["4", "2"], "3 never signed anybody in");
});

test("two rescue screens in a row bring the previous version back, once", t => {
    const s = sandbox(t);
    s.ok("install", s.stage(1));
    s.good();
    s.ok("install", s.stage(2));
    s.ok("failed");
    assert.equal(s.status().version, "2");
    s.ok("failed");
    assert.deepEqual([s.status().version, s.status().previous, s.status().broken], ["1", "0", "2"]);
    assert.match(s.calls(), /restart --no-block sell-login\.service/);
    s.ok("failed"); s.ok("failed"); s.ok("failed");
    assert.equal(s.status().version, "1");
});

test("off leaves alone another login manager chosen since", t => {
    const s = sandbox(t), units = path.join(s.R, "etc/systemd/system"), front = path.join(units, "display-manager.service");
    const choose = name => { fs.rmSync(front, { force: true }); fs.symlinkSync("/usr/lib/systemd/system/" + name, front); };
    fs.mkdirSync(path.join(s.R, "usr/lib/systemd/system"), { recursive: true });
    for (const n of ["sddm", "gdm"]) fs.writeFileSync(path.join(s.R, "usr/lib/systemd/system", n + ".service"), "");
    choose("sddm.service");
    s.ok("install", s.stage(1));
    s.ok("on");
    assert.equal(fs.readFileSync(path.join(s.keep, "replaced"), "utf8").trim(), "sddm.service");
    choose("gdm.service");
    fs.rmSync(path.join(s.R, "calls"));
    const r = s.ctl(["off"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(s.calls(), /^disable .*sell-login/m);
    assert.doesNotMatch(s.calls(), /enable --force|getty|set-default/);
    assert.ok(!fs.existsSync(path.join(s.keep, "replaced")));
});

test("status tells going back by choice from going back after two failures", t => {
    const back = (...steps) => {
        const s = sandbox(t);
        s.ok("install", s.stage(1));
        s.good();
        s.ok("install", s.stage(2));
        for (const step of steps) s.ok(step);
        return [s.status().version, s.status().broken, s.status().byhand];
    };
    assert.deepEqual(back("previous"), ["1", "2", "1"]);
    assert.deepEqual(back("failed", "failed"), ["1", "2", "0"]);
});

test("a version below the oldest safe one is neither installed nor brought back", t => {
    const s = sandbox(t);
    s.ok("install", s.stage(1));
    s.good();
    s.ok("install", s.stage(3, 2));
    assert.equal(s.status().previous, "0");
    assert.notEqual(s.ctl(["previous"]).status, 0);
    const r = s.ctl(["install", s.stage(1)]);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /older than the oldest safe/);
    assert.equal(s.status().version, "3");
});

test("an incomplete stage or one with a link changes nothing", t => {
    const s = sandbox(t);
    s.ok("install", s.stage(1));
    const half = s.stage(2);
    fs.rmSync(path.join(half, "sell-login-rescue"));
    assert.match(s.ctl(["install", half]).stderr, /not a complete version: sell-login-rescue/);
    const link = s.stage(2);
    fs.rmSync(path.join(link, "sell-greeter"));
    fs.symlinkSync("/etc/shadow", path.join(link, "sell-greeter"));
    assert.notEqual(s.ctl(["install", link]).status, 0);
    assert.equal(s.status().version, "1");
    assert.ok(!fs.existsSync(path.join(s.lib, "login.new")));
});

test("a stage that brings PAM or unit files of other names is refused, and remove only deletes its own names (F3)", t => {
    const s = sandbox(t);
    const pam = path.join(s.R, "etc/pam.d/system-login");
    fs.writeFileSync(pam, "system\n");
    for (const extra of ["pam.d/system-login", "units/sshd.service"]) {
        const st = s.stage(1);
        fs.writeFileSync(path.join(st, "system", extra), "evil\n");
        const r = s.ctl(["install", st]);
        assert.notEqual(r.status, 0, extra);
        assert.match(r.stderr, /not a complete version|unexpected/);
        assert.equal(fs.readFileSync(pam, "utf8"), "system\n");
        assert.ok(!fs.existsSync(path.join(s.R, "etc/systemd/system/sshd.service")));
        assert.equal(s.status().version, "0");
    }
    s.ok("install", s.stage(1));
    fs.writeFileSync(path.join(s.lib, "login/system/pam.d/system-login"), "planted\n");
    fs.writeFileSync(path.join(s.lib, "login/system/units/sshd.service"), "planted\n");
    fs.writeFileSync(path.join(s.R, "etc/systemd/system/sshd.service"), "system\n");
    s.ok("remove");
    assert.equal(fs.readFileSync(pam, "utf8"), "system\n");
    assert.equal(fs.readFileSync(path.join(s.R, "etc/systemd/system/sshd.service"), "utf8"), "system\n");
    assert.ok(!fs.existsSync(path.join(s.R, "etc/pam.d/sell-login")));
});

test("on remembers the login manager before it, off gives it back, remove refuses while on", t => {
    const s = sandbox(t);
    const dm = path.join(s.R, "etc/systemd/system/display-manager.service");
    assert.notEqual(s.ctl(["on"]).status, 0, "nothing installed");
    s.ok("install", s.stage(1));
    fs.mkdirSync(path.join(s.R, "usr/lib/systemd/system"), { recursive: true });
    fs.writeFileSync(path.join(s.R, "usr/lib/systemd/system/sddm.service"), "");
    fs.symlinkSync("/usr/lib/systemd/system/sddm.service", dm);
    s.ok("on");
    assert.equal(fs.readFileSync(path.join(s.keep, "replaced"), "utf8"), "sddm.service\n");
    assert.match(s.calls(), /enable --force sell-login\.service sell-login-pam\.socket sell-login-autologin\.service/);
    fs.rmSync(dm);
    fs.symlinkSync("/etc/systemd/system/sell-login.service", dm);
    s.ok("on");
    assert.equal(fs.readFileSync(path.join(s.keep, "replaced"), "utf8"), "sddm.service\n", "turning it on twice keeps the first one");
    assert.match(s.ctl(["remove"]).stderr, /turn it off first/);
    s.ok("off");
    assert.match(s.calls(), /enable --force sddm\.service/);
    fs.rmSync(dm);
    s.ok("remove");
    assert.deepEqual(fs.readdirSync(path.join(s.R, "etc/pam.d")), ["system-login"]);
    assert.deepEqual(fs.readdirSync(path.join(s.R, "etc/systemd/system")), []);
    assert.deepEqual(fs.readdirSync(s.lib), []);
});

test("off never leaves the computer without a way to sign in: a text one when the old login manager is gone", t => {
    for (const before of [null, "sddm.service"]) {
        const s = sandbox(t);
        s.ok("install", s.stage(1));
        if (before) fs.symlinkSync("/usr/lib/systemd/system/" + before, path.join(s.R, "etc/systemd/system/display-manager.service"));
        s.ok("on");
        const r = s.ctl(["off"]);
        assert.equal(r.status, 0, r.stderr);
        assert.match(s.calls(), /^enable getty@tty1\.service$/m, String(before));
        assert.doesNotMatch(s.calls(), /sddm/);
        assert.match(r.stderr, /text sign-in/);
    }
});

test("on that fails half-way gives the link and the start target back", t => {
    for (const fails of ["enable --force sell-login.service sell-login-pam.socket sell-login-autologin.service", "set-default graphical.target"]) {
        const s = sandbox(t);
        s.ok("install", s.stage(1));
        fs.mkdirSync(path.join(s.R, "usr/lib/systemd/system"), { recursive: true });
        fs.writeFileSync(path.join(s.R, "usr/lib/systemd/system/sddm.service"), "");
        fs.symlinkSync("/usr/lib/systemd/system/sddm.service", path.join(s.R, "etc/systemd/system/display-manager.service"));
        fs.writeFileSync(path.join(s.R, "default-target"), "multi-user.target\n");
        fs.writeFileSync(path.join(s.R, "fails"), fails + "\n");
        const r = s.ctl(["on"]);
        assert.notEqual(r.status, 0, fails);
        assert.match(r.stderr, /the sign-in screen from before stays/);
        assert.match(s.calls(), /disable sell-login\.service [^\n]*\nenable --force sddm\.service\nset-default multi-user\.target\n$/);
        assert.ok(!fs.existsSync(path.join(s.keep, "replaced")) && !fs.existsSync(path.join(s.keep, "target")));
    }
});

const oldMachine = (s, session, mark = "# hoangducdt: automatic login (Settings)") => {
    for (const d of ["etc/sddm.conf.d", "etc/xdg/weston", "usr/share/sddm/themes/hoangducdt", "usr/share/sddm/themes/mine"]) fs.mkdirSync(path.join(s.R, d), { recursive: true });
    const put = (f, text) => fs.writeFileSync(path.join(s.R, f), text);
    put("etc/sddm.conf.d/hoangducdt.conf", "# Written by Hoàng Đức Sell (Settings → Login).\n[Theme]\nCurrent=hoangducdt\n");
    put("etc/sddm.conf.d/zz-hoangducdt-autologin.conf", `${mark}\n[Autologin]\nUser=${os.userInfo().username}\nSession=${session}\nRelogin=false\n`);
    put("etc/sddm.conf.d/zz-hoangducdt-wayland.conf", "[General]\nDisplayServer=wayland\n");
    put("etc/xdg/weston/weston.ini", "[keyboard]\nmine=1\n");
    put("usr/share/sddm/themes/hoangducdt/Main.qml", "");
};
const personal = os.userInfo().uid >= 1000;

test("on carries the automatic sign-in of SDDM over, only what Sell wrote and a session that is here", { skip: !personal && "needs a person's account" }, t => {
    const after = (session, mark) => {
        const s = sandbox(t);
        oldMachine(s, session, mark);
        s.ok("install", s.stage(1));
        const r = s.ctl(["on"]);
        assert.equal(r.status, 0, r.stderr);
        const f = path.join(s.R, "etc/sell-login.conf");
        return [fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "", r.stderr];
    };
    assert.equal(after("niri.desktop")[0], `AutoLoginUser=${os.userInfo().username}\nAutoLoginSession=niri\n`);
    const x11 = after("plasmax11.desktop");
    assert.equal(x11[0], "");
    assert.match(x11[1], /not carried over/);
    assert.deepEqual(after("niri.desktop", "# mine"), ["", ""]);
});

test("turning the automatic sign-in off here is the last word: SDDM's old one never comes back", { skip: !personal && "needs a person's account" }, t => {
    const s = sandbox(t), conf = path.join(s.R, "etc/sell-login.conf");
    oldMachine(s, "niri.desktop");
    s.ok("install", s.stage(1));
    s.ok("on");
    assert.ok(fs.existsSync(conf));
    s.ok("autologin", "");
    s.ok("off");
    s.ok("on");
    assert.ok(!fs.existsSync(conf));
    assert.ok(!fs.existsSync(path.join(s.R, "etc/sddm.conf.d/zz-hoangducdt-autologin.conf")));
});

test("on: a step that fails before or after the switch leaves nothing of it", { skip: !personal && "needs a person's account" }, t => {
    const s = sandbox(t), conf = path.join(s.R, "etc/sell-login.conf");
    oldMachine(s, "niri.desktop");
    s.ok("install", s.stage(1));
    fs.mkdirSync(conf + ".new");
    let r = s.ctl(["on"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /the sign-in screen from before stays/);
    assert.doesNotMatch(s.calls(), /^enable --force sell-login/m);
    fs.rmdirSync(conf + ".new");
    fs.writeFileSync(path.join(s.R, "default-target"), "multi-user.target\n");
    fs.writeFileSync(path.join(s.R, "fails"), "set-default graphical.target\n");
    r = s.ctl(["on"]);
    assert.equal(r.status, 1);
    assert.ok(!fs.existsSync(conf) && !fs.existsSync(path.join(s.keep, "replaced")) && !fs.existsSync(path.join(s.keep, "target")));
    fs.writeFileSync(path.join(s.R, "fails"), "set-default graphical.target\nset-default multi-user.target\n");
    assert.match(s.ctl(["on"]).stderr, /is not fully back/, "what could not be put back is said");
});

test("install: a system file that cannot be written leaves the program and the files of the version before", t => {
    const unit = s => path.join(s.R, "etc/systemd/system/sell-login.service"), old = "# of version 1\n";
    for (const breaks of ["write", "place"]) {
        const s = sandbox(t), one = s.stage(1);
        fs.writeFileSync(path.join(one, "system/units/sell-login.service"), old);
        s.ok("install", one);
        s.good();
        const rules = path.join(s.R, "etc/polkit-1/rules.d");
        if (breaks === "write") { fs.rmSync(rules, { recursive: true }); fs.writeFileSync(rules, ""); }
        else { fs.rmSync(path.join(rules, "50-sell-login.rules")); fs.mkdirSync(path.join(rules, "50-sell-login.rules/x"), { recursive: true }); }
        const r = s.ctl(["install", s.stage(2)]);
        assert.equal(r.status, 1, breaks);
        assert.equal(s.status().version, "1", breaks);
        assert.equal(fs.readFileSync(unit(s), "utf8"), old, breaks);
        assert.ok(fs.existsSync(path.join(s.keep, "good")), breaks);
        assert.ok(!fs.existsSync(unit(s) + ".sell-new"), breaks);
    }
});

test("install: when systemd does not take the files, a first install leaves none and a later one puts the old ones back", t => {
    const s = sandbox(t), list = () => fs.readdirSync(s.R, { recursive: true }).filter(f => /^etc\/.*(sell-|DisplayManager)/.test(f)).sort();
    fs.writeFileSync(path.join(s.R, "fails"), "daemon-reload\n");
    assert.equal(s.ctl(["install", s.stage(1)]).status, 1);
    assert.deepEqual(list(), []);
    assert.ok(!fs.existsSync(path.join(s.lib, "login")));
    fs.rmSync(path.join(s.R, "fails"));
    s.ok("install", s.stage(1));
    assert.ok(list().length > 5 && !list().some(f => /\.sell-(new|old)$/.test(f)));
});

test("going back: a system file that cannot be written leaves the version in use whole, and the next try works", t => {
    const unit = s => path.join(s.R, "etc/systemd/system/sell-login.service");
    for (const [name, breaks, mend] of [
        ["write", s => { fs.rmSync(path.join(s.R, "etc/polkit-1/rules.d"), { recursive: true }); fs.writeFileSync(path.join(s.R, "etc/polkit-1/rules.d"), ""); }, s => fs.rmSync(path.join(s.R, "etc/polkit-1/rules.d"))],
        ["reload", s => fs.writeFileSync(path.join(s.R, "fails"), "daemon-reload\n"), s => fs.rmSync(path.join(s.R, "fails"))],
    ]) {
        const s = sandbox(t), put = (n, text) => { const d = s.stage(n); fs.writeFileSync(path.join(d, "system/units/sell-login.service"), text); s.ok("install", d); };
        put(1, "# one\n"); s.good(); put(2, "# two\n");
        s.ok("failed");
        breaks(s);
        assert.notEqual(s.ctl(["failed"]).status, 0, name);
        assert.deepEqual([s.status().version, s.status().previous, s.status().broken], ["2", "1", "0"], name);
        assert.equal(fs.readFileSync(unit(s), "utf8"), "# two\n", name);
        mend(s);
        s.ok("failed");
        assert.deepEqual([s.status().version, s.status().broken], ["1", "2"], name);
        assert.equal(fs.readFileSync(unit(s), "utf8"), "# one\n", name);
    }
});

test("a change that lost power between the program and its system files is finished by the next command", t => {
    const s = sandbox(t), unit = path.join(s.R, "etc/systemd/system/sell-login.service");
    s.ok("install", s.stage(1));
    const want = fs.readFileSync(unit, "utf8");
    fs.writeFileSync(unit, "# of another version\n");
    fs.writeFileSync(path.join(s.keep, "swapping"), "");
    s.ok("tidy");
    assert.equal(fs.readFileSync(unit, "utf8"), want);
    assert.ok(!fs.existsSync(path.join(s.keep, "swapping")));
});

test("an install that lost power around the swap still keeps the good version, never the unproven one", t => {
    const cut = (swapped, proven, signedIn) => {
        const s = sandbox(t), lib = f => path.join(s.lib, f), stray = path.join(s.d, "stray"), good = path.join(s.keep, "good");
        s.ok("install", s.stage(1));
        s.good();
        if (!proven) s.ok("install", s.stage(2));
        fs.cpSync(s.stage(3), stray, { recursive: true });
        if (swapped) { fs.renameSync(lib("login"), lib("login.new")); fs.renameSync(stray, lib("login")); } else fs.renameSync(stray, lib("login.new"));
        fs.writeFileSync(path.join(s.keep, "swapping"), `${fs.statSync(lib(swapped ? "login" : "login.new")).ino} ${proven ? 1 : 0}\n`);
        fs.rmSync(good, { force: true });
        if (signedIn) s.good();
        s.ok("tidy");
        assert.ok(!fs.existsSync(lib("login.new")) && !fs.existsSync(path.join(s.keep, "swapping")));
        return [s.status().version, s.status().previous, fs.existsSync(good)];
    };
    assert.deepEqual(cut(true, true, false), ["3", "1", false]);
    assert.deepEqual(cut(true, true, true), ["3", "1", true], "somebody signed in on the new one before this was finished");
    assert.deepEqual(cut(true, false, true), ["3", "1", true], "2 never signed anybody in: 1 stays the one to go back to");
    assert.deepEqual(cut(false, true, false), ["1", "0", true], "not swapped yet: 1 is in use and still good");
    assert.deepEqual(cut(false, false, false), ["2", "1", false]);
});

test("an empty note means nothing was swapped yet: the half-written new version goes, and is never one to go back to", t => {
    const s = sandbox(t), lib = f => path.join(s.lib, f);
    s.ok("install", s.stage(2));
    s.good();
    fs.cpSync(s.stage(3), lib("login.new"), { recursive: true });
    fs.truncateSync(lib("login.new/sell-login"));
    fs.writeFileSync(path.join(s.keep, "swapping"), "");
    s.ok("tidy");
    assert.deepEqual([s.status().version, s.status().previous], ["2", "0"]);
    assert.ok(fs.existsSync(path.join(s.keep, "good")) && !fs.existsSync(lib("login.new")));
});

test("a version with an empty file is neither installed nor gone back to", t => {
    const s = sandbox(t), two = s.stage(2);
    fs.truncateSync(path.join(two, "sell-login"));
    assert.match(s.ctl(["install", two]).stderr, /not a complete version/);
    fs.rmSync(path.join(two, "sell-login"));
    fs.mkdirSync(path.join(two, "sell-login"));
    fs.writeFileSync(path.join(two, "sell-login/x"), "x");
    assert.match(s.ctl(["install", two]).stderr, /not a complete version/, "a folder in its place");
    s.ok("install", s.stage(1));
    s.good();
    s.ok("install", s.stage(2));
    fs.truncateSync(path.join(s.lib, "login-previous/sell-login"));
    assert.notEqual(s.ctl(["previous"]).status, 0);
    assert.equal(s.status().version, "2");
});

test("a disk that does not take the data stops the swap before it starts", t => {
    const s = sandbox(t), broken = { "BASH_FUNC_sync%%": "() { return 1; }" };
    s.ok("install", s.stage(1));
    s.good();
    s.ok("install", s.stage(2));
    s.good();
    for (const args of [["install", s.stage(3)], ["previous"]]) {
        const r = s.ctl(args, broken);
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /could not write to the disk/);
        assert.deepEqual([s.status().version, s.status().previous, fs.existsSync(path.join(s.keep, "good"))], ["2", "1", true], args[0]);
        assert.ok(!fs.existsSync(path.join(s.keep, "swapping")));
    }
});

test("everything is on the disk before the versions change places", t => {
    const s = sandbox(t);
    s.ok("install", s.stage(1));
    s.good();
    for (const args of [["install", s.stage(2)], ["previous"]]) {
        const r = spawnSync("bash", ["-x", path.join(repo, "scripts/login-ctl.sh"), ...args], { encoding: "utf8", env: { ...process.env, PKEXEC_UID: "", SUDO_UID: "", SELL_LOGIN_ROOT: s.R, SELL_TEST_EUID: "1000" } });
        assert.equal(r.status, 0, r.stderr);
        const order = r.stderr.split("\n").filter(l => /^\++ (sync -f|mv -T --exchange) /.test(l)).map(l => l.split(" ")[1]);
        assert.deepEqual(order, ["sync", "mv", "sync"], args[0]);
    }
});

test("off is the way out: it works when nothing can be noted and when a cut-off change cannot be finished", t => {
    const s = sandbox(t), rules = path.join(s.R, "etc/polkit-1/rules.d");
    s.ok("install", s.stage(1));
    s.ok("on");
    fs.mkdirSync(path.join(s.lib, "login-off"));
    fs.writeFileSync(path.join(s.keep, "swapping"), "");
    fs.rmSync(rules, { recursive: true });
    fs.writeFileSync(rules, "");
    const r = s.ctl(["off"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /could not be finished[^]*could not note/);
    assert.match(s.calls(), /^disable sell-login\.service/m);
    assert.notEqual(s.ctl(["on"]).status, 0);
});

test("turning it off on purpose is remembered until it is turned on again", t => {
    const s = sandbox(t);
    s.ok("install", s.stage(1));
    assert.equal(s.status().off, "0", "installed, not turned on yet");
    s.ok("on"); s.ok("off");
    assert.equal(s.status().off, "1");
    s.ok("on");
    assert.equal(s.status().off, "0");
});

test("tidy: what Sell wrote for SDDM goes only after a session has lasted here, other files stay", t => {
    const s = sandbox(t), at = f => path.join(s.R, f), theme = at("usr/share/sddm/themes/hoangducdt"), conf = at("etc/sddm.conf.d/hoangducdt.conf");
    oldMachine(s, "niri.desktop");
    s.ok("install", s.stage(1));
    s.ok("tidy");
    assert.ok(fs.existsSync(theme) && fs.existsSync(conf), "not turned on");
    fs.symlinkSync("/etc/systemd/system/sell-login.service", at("etc/systemd/system/display-manager.service"));
    s.ok("tidy");
    assert.ok(fs.existsSync(theme) && fs.existsSync(conf), "nobody has signed in yet");
    s.good();
    s.ok("tidy");
    assert.ok(!fs.existsSync(theme) && !fs.existsSync(conf));
    assert.ok(!fs.existsSync(at("etc/sddm.conf.d")));
    assert.ok(fs.existsSync(at("etc/xdg/weston/weston.ini")) && fs.existsSync(at("usr/share/sddm/themes/mine")));
    const own = sandbox(t);
    oldMachine(own, "niri.desktop");
    fs.writeFileSync(path.join(own.R, "etc/sddm.conf.d/hoangducdt.conf"), "[Theme]\nCurrent=hoangducdt\n");
    own.ok("tidy", "now");
    assert.ok(fs.existsSync(path.join(own.R, "usr/share/sddm/themes/hoangducdt")), "a configuration somebody else wrote still points to the theme");
});

const withSddm = (t, packages, needed = "") => {
    const s = sandbox(t), at = f => path.join(s.R, f), front = at("etc/systemd/system/display-manager.service");
    const put = (f, text, mode = 0o644) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), text, { mode }); };
    put("usr/lib/systemd/system/sddm.service", "");
    put("var/lib/sddm/state.conf", "");
    for (const p of packages) put("packages/" + p, "");
    put("usr/bin/pacman", `#!/bin/bash
echo "pacman $*" >> '${s.R}/calls'
p=\${!#}
[ -e '${s.R}/packages/'"$p" ] || exit 1
[ "$1" = -R ] || exit 0
[ "$p" != '${needed}' ] || { echo "error: failed to prepare transaction" >&2; echo ":: removing $p breaks dependency '$p' required by other" >&2; exit 1; }
rm '${s.R}/packages/'"$p"
[ "$p" != sddm ] || rm '${s.R}/usr/lib/systemd/system/sddm.service'
[ ! -e '${s.R}/hook-fails' ] || { echo "error: command failed to execute correctly" >&2; exit 1; }
`, 0o755);
    put("etc/passwd", "root:x:0:0::/root:/bin/bash\nsddm:x:958:958::/var/lib/sddm:/usr/bin/nologin\n");
    put("usr/bin/userdel", `#!/bin/bash
echo "userdel $*" >> '${s.R}/calls'
[ ! -e '${s.R}/sddm-busy' ] || { echo "userdel: user sddm is currently used by process 7" >&2; exit 8; }
sed -i '/^sddm:/d' '${s.R}/etc/passwd'
`, 0o755);
    const choose = name => { fs.mkdirSync(path.dirname(front), { recursive: true }); fs.rmSync(front, { force: true }); fs.symlinkSync("/etc/systemd/system/" + name, front); };
    return { ...s, at, put, choose, has: p => fs.existsSync(at("packages/" + p)) };
};

test("tidy: once somebody has signed in here, the SDDM this screen replaced leaves the computer, and only once", t => {
    const s = withSddm(t, ["sddm", "weston"]);
    oldMachine(s, "niri.desktop");
    s.put("etc/sddm.conf.d/zz-hoangducdt-wayland.conf", "[General]\nDisplayServer=wayland\n[Wayland]\nCompositorCommand=/usr/bin/weston --shell=kiosk\n");
    s.put("etc/systemd/system/sddm.service.d/hoangducdt-tty-fallback.conf", "");
    s.choose("sddm.service");
    s.ok("install", s.stage(1));
    s.ok("on");
    s.choose("sell-login.service");
    s.ok("tidy");
    assert.ok(s.has("sddm") && s.has("weston"), "nobody has signed in yet: SDDM is the way back");
    s.good();
    s.ok("tidy");
    assert.ok(!s.has("sddm") && !s.has("weston"));
    for (const f of ["etc/sddm.conf.d", "etc/systemd/system/sddm.service.d", "var/lib/sddm", "usr/share/sddm/themes/hoangducdt"]) assert.ok(!fs.existsSync(s.at(f)), f);
    assert.ok(fs.existsSync(s.at("usr/share/sddm/themes/mine")));
    assert.deepEqual(fs.readFileSync(s.at("var/lib/sell-login-gone"), "utf8").trim().split("\n"), ["sddm", "weston"]);
    s.put("packages/sddm", "");
    s.ok("tidy");
    assert.ok(s.has("sddm"), "installed again by somebody: theirs");
    fs.rmSync(s.at("packages/sddm"));
    s.choose("sell-login.service");
    const off = s.ctl(["off"]);
    assert.match(off.stderr, /text sign-in/);
    assert.match(s.calls(), /^enable getty@tty1\.service$/m);
    fs.rmSync(s.at("etc/systemd/system/display-manager.service"));
    s.ok("remove");
    assert.match(fs.readFileSync(s.at("var/lib/sell-login-gone"), "utf8"), /^sddm$/m, "what to bring back is still known");
});

test("tidy: packages are left alone when something needs them, when they were not for SDDM, or when another manager was replaced", t => {
    const moved = (s, from) => { s.choose(from); s.ok("install", s.stage(1)); s.ok("on"); s.choose("sell-login.service"); s.good(); return s.ctl(["tidy"]); };
    const needed = withSddm(t, ["sddm"], "sddm");
    let r = moved(needed, "sddm.service");
    assert.equal(r.status, 0);
    assert.match(r.stderr, /^login-ctl: sddm was not removed: .*required by other$/m);
    assert.ok(needed.has("sddm") && fs.existsSync(needed.at("var/lib/sddm")));
    const weston = withSddm(t, ["sddm", "weston"]);
    r = moved(weston, "sddm.service");
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!weston.has("sddm") && weston.has("weston"));
    const back = withSddm(t, ["sddm"]);
    fs.mkdirSync(path.join(back.lib, "login-broken"), { recursive: true });
    back.choose("sddm.service"); back.ok("install", back.stage(1)); back.ok("on"); back.choose("sell-login.service"); back.good();
    fs.mkdirSync(path.join(back.lib, "login-broken"), { recursive: true });
    back.ok("tidy");
    assert.ok(back.has("sddm"), "a version that failed is on this computer");
    const gdm = withSddm(t, ["sddm", "gdm"]);
    gdm.put("usr/lib/systemd/system/gdm.service", "");
    moved(gdm, "gdm.service");
    assert.ok(gdm.has("sddm") && gdm.has("gdm"));
});

const weston = s => s.put("etc/sddm.conf.d/zz-hoangducdt-wayland.conf", "[Wayland]\nCompositorCommand=/usr/bin/weston --shell=kiosk\n");
const replaced = s => { weston(s); s.choose("sddm.service"); s.ok("install", s.stage(1)); s.ok("on"); s.choose("sell-login.service"); s.good(); };

test("tidy: an SDDM that cannot be removed keeps the weston and the settings it starts with", t => {
    const s = withSddm(t, ["sddm", "weston"], "sddm");
    replaced(s);
    assert.match(s.ctl(["tidy"]).stderr, /sddm was not removed/);
    assert.ok(s.has("sddm") && s.has("weston"));
    assert.ok(fs.existsSync(s.at("etc/sddm.conf.d/zz-hoangducdt-wayland.conf")));
    assert.equal(fs.readFileSync(s.at("var/lib/sell-login-gone"), "utf8"), "");
});

test("tidy: a package that left although pacman reported an error is still remembered", t => {
    const s = withSddm(t, ["sddm", "weston"]);
    replaced(s);
    s.put("hook-fails", "");
    s.ctl(["tidy"]);
    assert.ok(!s.has("sddm") && !s.has("weston"));
    assert.equal(fs.readFileSync(s.at("var/lib/sell-login-gone"), "utf8"), "sddm\nweston\n");
});

test("tidy: an sddm account still in use is removed at a later sign-in", t => {
    const s = withSddm(t, ["sddm"]);
    replaced(s);
    s.put("sddm-busy", "");
    assert.match(s.ctl(["tidy"]).stderr, /account sddm was not removed/);
    assert.match(fs.readFileSync(s.at("etc/passwd"), "utf8"), /^sddm:/m);
    fs.rmSync(s.at("sddm-busy"));
    s.ok("tidy");
    assert.doesNotMatch(fs.readFileSync(s.at("etc/passwd"), "utf8"), /^sddm:/m);
});

test("SDDM leaves right after the first good sign-in: the service watches for it", () => {
    const unit = f => fs.readFileSync(path.join(repo, "login/system/units", f), "utf8");
    assert.match(unit("sell-login.service"), /^Wants=sell-login-tidy\.path$/m);
    assert.match(unit("sell-login-tidy.path"), /^PathChanged=\/var\/lib\/sell-login-ctl\/good$/m);
    assert.match(unit("sell-login-tidy.service"), /^ExecStart=\/usr\/lib\/hoangducdt\/login-ctl tidy$/m);
});

const look = (s, files) => {
    const d = path.join(s.d, "login-look");
    fs.rmSync(d, { recursive: true, force: true });
    for (const [f, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
        fs.writeFileSync(path.join(d, f), text);
    }
    return d;
};

test("look keeps only what the sign-in screen shows", { skip: !hasJq && "no jq" }, t => {
    const s = sandbox(t), at = f => path.join(s.R, "var/lib/sell-login-look", f);
    const config = { appearance: { language: "zh", mode: "dark", secret: 1 }, ai: { key: "sk-1" }, sddm: { background: "file", file: "/home/an/x.png", dim: 0.3, extra: 2 } };
    s.ok("look", look(s, { "config.json": JSON.stringify(config), "colors.json": "{}", "background.png": "p", "input.txt": "layout=us,vn\nvariant=\"x\noptions=grp:alt_shift_toggle\nnumlock=1\nspawn=evil\n" }));
    assert.deepEqual(JSON.parse(fs.readFileSync(at("config.json"), "utf8")), { appearance: { language: "zh", mode: "dark" }, time: {},
        sddm: { background: "file", file: "/var/lib/sell-login-look/background.png", dim: 0.3 } });
    assert.deepEqual(JSON.parse(fs.readFileSync(at("basic.json"), "utf8")), { appearance: { language: "zh" } });
    const kdl = fs.readFileSync(at("niri.kdl"), "utf8");
    assert.match(kdl, /layout "us,vn"/);
    assert.match(kdl, /options "grp:alt_shift_toggle"/);
    assert.match(kdl, /numlock/);
    assert.doesNotMatch(kdl, /variant|evil/);
    assert.ok(!fs.existsSync(at("input.txt")));
});

test("look refuses strange files and broken JSON, and leaves the old look", { skip: !hasJq && "no jq" }, t => {
    const s = sandbox(t), at = f => path.join(s.R, "var/lib/sell-login-look", f);
    s.ok("look", look(s, { "config.json": "{}" }));
    for (const bad of [{ "config.json": "{}", "x.qml": "" }, { "config.json": "{" }, { "config.json": "{}", "colors.json": "[" }, { "config.json": "{}", "fonts/a b.ttf": "" }, { "colors.json": "{}" }])
        assert.notEqual(s.ctl(["look", look(s, bad)]).status, 0, JSON.stringify(bad));
    assert.ok(fs.existsSync(at("config.json")));
    assert.ok(!fs.existsSync(at("../sell-login-look.new")));
});

test("autologin: only the person who asked, only an installed session", t => {
    const s = sandbox(t), conf = path.join(s.R, "etc/sell-login.conf"), uid = String(process.getuid()), me = os.userInfo().username;
    assert.notEqual(s.ctl(["autologin", "niri"]).status, 0, "no PKEXEC_UID");
    assert.notEqual(s.ctl(["autologin", "niri"], { PKEXEC_UID: "0" }).status, 0, "root");
    for (const bad of ["../niri", "none", "a\nb"]) assert.notEqual(s.ctl(["autologin", bad], { PKEXEC_UID: uid }).status, 0, bad);
    assert.ok(!fs.existsSync(conf));
    if (Number(uid) < 1000 || !/^[a-z_][a-z0-9_-]{0,31}$/.test(me)) return;
    assert.equal(s.ctl(["autologin", "niri"], { PKEXEC_UID: uid }).status, 0);
    assert.equal(fs.readFileSync(conf, "utf8"), `AutoLoginUser=${me}\nAutoLoginSession=niri\n`);
    s.ok("autologin", "");
    assert.ok(!fs.existsSync(conf));
});

test("login-look.sh collects the look; its folder name is fixed", t => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-login-look-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    const run = (...a) => spawnSync("bash", [path.join(repo, "scripts/login-look.sh"), ...a], { encoding: "utf8", env: { ...process.env, LOGIN_FC_MATCH: "false" } });
    fs.writeFileSync(path.join(d, "c.json"), "{\"a\":1}");
    fs.writeFileSync(path.join(d, "w.png"), "w");
    const out = path.join(d, "login-look");
    const r = run(out, path.join(d, "c.json"), path.join(d, "none"), path.join(d, "w.png"), "background.png", path.join(d, "none"), "Inter", "layout=us");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(fs.readdirSync(out).sort(), ["background.png", "config.json", "input.txt"]);
    assert.equal(run(d, "", "", "", "", "", "", "").status, 2);
});

test("every file login-ctl.sh asks for is made by login-build.sh, and the greeter looks for its shell there", () => {
    const build = fs.readFileSync(path.join(repo, "scripts/login-build.sh"), "utf8");
    assert.match(build, /login\/\{VERSION,OLDEST\}/);
    assert.match(fs.readFileSync(path.join(repo, "login/greeter/sell-greeter"), "utf8"), /\$here\/greeter\}/);
    const oldest = Number(fs.readFileSync(path.join(repo, "login/OLDEST"), "utf8")), version = Number(fs.readFileSync(path.join(repo, "login/VERSION"), "utf8"));
    assert.ok(version >= oldest && oldest >= 1);
});

test("going back that was cut short is finished later, never undone", t => {
    const s = sandbox(t);
    const versions = () => [s.status().version, s.status().previous, s.status().broken];
    const inode = name => fs.statSync(path.join(s.lib, name)).ino + "\n";
    s.ok("install", s.stage(1));
    s.good();
    s.ok("install", s.stage(2));
    fs.writeFileSync(path.join(s.keep, "leaving"), inode("login"));
    s.ok("failed");
    assert.deepEqual(versions(), ["2", "1", "0"], "cut before the exchange");
    for (const [from, to] of [["login", "x"], ["login-previous", "login"], ["x", "login-previous"]]) fs.renameSync(path.join(s.lib, from), path.join(s.lib, to));
    fs.writeFileSync(path.join(s.keep, "leaving"), inode("login-previous"));
    s.ok("failed");
    assert.deepEqual(versions(), ["1", "0", "2"], "cut after the exchange");
});

test("two changes never run at once", t => {
    const s = sandbox(t);
    s.ok("install", s.stage(1));
    const r = spawnSync("flock", [path.join(s.keep, "lock"), "bash", "-c", 'exec "$@"', "x", "env", "SELL_LOGIN_ROOT=" + s.R, "bash", path.join(repo, "scripts/login-ctl.sh"), "off"], { encoding: "utf8" });
    assert.match(r.stderr, /another change is running/);
    assert.equal(s.ctl(["off"]).status, 0);
});

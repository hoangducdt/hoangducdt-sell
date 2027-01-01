const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
process.env.DOT_LANG = "vi";
const root = path.join(__dirname, "..");

function sandbox(extra) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-inst-"));
    const bin = path.join(d, "bin"), home = path.join(d, "home"), log = path.join(d, "calls.log");
    fs.mkdirSync(bin); fs.mkdirSync(path.join(home, ".config/niri"), { recursive: true });
    fs.writeFileSync(path.join(home, ".config/niri/config.kdl"), "// user config\n");
    for (const c of ["pacman", "systemctl", "niri"]) fs.writeFileSync(path.join(bin, c), `#!/bin/sh\necho "${c} $*" >> "${log}"\n[ "${c} $1" = "pacman -Si" ] && exit 0\n[ "${c} $1" = "pacman -T" ] && exit 127\n[ "${c} $1" = "systemctl is-active" ] && exit 3\nexit 0\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "sudo"), `#!/bin/sh\n[ "$1" = -k ] && { echo "sudo -k" >> "${log}"; exit 0; }\nexec "$@"\n`, { mode: 0o755 });
    const all = Object.assign({ "file-portal": '[ "$1" = status ] && echo off; exit 0', "helper-build": '[ "$1" = --check ] && echo ok; exit 0' }, extra || {});
    for (const [n, body] of Object.entries(all)) fs.writeFileSync(path.join(bin, n), "#!/bin/sh\necho \"" + n + " $*\" >> \"" + log + "\"\n" + body + "\n", { mode: 0o755 });
    const builds = Object.fromEntries(["FILES", "CLIP", "GET", "NIGHT"].map(t => [`SELL_${t}_BUILD`, path.join(bin, "helper-build")]));
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/install.sh"), ...a], { encoding: "utf8", env: { ...process.env, ...builds, PATH: bin + ":" + process.env.PATH, HOME: home, XDG_CONFIG_HOME: path.join(home, ".config"), SELL_SYSROOT: path.join(d, "sys"), SELL_FILE_PORTAL: path.join(bin, "file-portal") } });
    return { d, home, log, run, builds, calls: () => fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "" };
}

test("install.sh: packages lists parse (no comments or blanks), every optional group described", () => {
    const req = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--list", "required"], { encoding: "utf8" }).stdout.trim().split("\n");
    assert.ok(req.includes("quickshell") && req.includes("niri") && req.includes("kitty"));
    assert.ok(req.every(p => /^[a-z0-9@._+-]+$/.test(p)), req.join(","));
    const groups = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--list", "groups"], { encoding: "utf8" }).stdout.trim().split("\n");
    assert.ok(groups.some(g => g.startsWith("login\t")));
    assert.ok(groups.every(g => g.split("\t").length === 3 && g.split("\t")[2].length > 0), groups.join("|"));
    const names = groups.map(g => g.split("\t")[0]), od = groups[names.indexOf("onedrive")].split("\t");
    assert.equal(names.indexOf("gdrive"), names.indexOf("onedrive") + 1, names.join(","));
    const gd = groups[names.indexOf("gdrive")].split("\t");
    assert.equal(gd[1], od[1]);
    assert.match(gd[2], /^Google Drive: /);
});

test("install.sh --yes: installs required + chosen groups, links, adds the autostart fragment, emits progress", () => {
    const s = sandbox();
    try {
        const r = s.run("--yes", "--groups", "record,input", "--progress");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        const calls = s.calls();
        assert.match(calls, /pacman -S --needed --noconfirm .*quickshell/);
        assert.match(calls, /pacman -S --needed --noconfirm .*wf-recorder/);
        assert.match(calls, /pacman -S --needed --noconfirm .*fcitx5/);
        assert.doesNotMatch(calls, /sddm/);
        assert.equal(fs.readlinkSync(path.join(s.home, ".config/quickshell/hoangducdt")), root);
        assert.match(fs.readFileSync(path.join(s.home, ".config/niri/sell-autostart.kdl"), "utf8"), /spawn-at-startup ".*\/\.config\/quickshell\/hoangducdt\/scripts\/run\.sh"/);
        assert.match(fs.readFileSync(path.join(s.home, ".config/niri/config.kdl"), "utf8"), /include "sell-autostart\.kdl"/);
        assert.match(r.stdout, /^@progress \d+ \d+ /m);
        assert.match(calls, /systemctl enable --now NetworkManager/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh --dry-run changes nothing; --uninstall removes the link and the include", () => {
    const s = sandbox();
    try {
        let r = s.run("--dry-run", "--yes");
        assert.equal(r.status, 0, r.stderr);
        assert.equal(s.calls().includes("pacman -S "), false);
        assert.ok(!fs.existsSync(path.join(s.home, ".config/quickshell/hoangducdt")));
        assert.match(r.stdout, /pacman -S --needed/);
        r = s.run("--yes", "--link-only");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(fs.existsSync(path.join(s.home, ".config/quickshell/hoangducdt")));
        r = s.run("--uninstall");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.existsSync(path.join(s.home, ".config/quickshell/hoangducdt")));
        assert.doesNotMatch(fs.readFileSync(path.join(s.home, ".config/niri/config.kdl"), "utf8"), /^include "sell-autostart\.kdl"/m);
        assert.ok(fs.readdirSync(path.join(s.home, ".local/state/hoangducdt/niri-backups")).some(f => f.startsWith("config.kdl-")));
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install → uninstall → install → uninstall: config.kdl is back as it was (audit 5 R1#9)", () => {
    const s = sandbox();
    try {
        const cfg = path.join(s.home, ".config/niri/config.kdl");
        for (let i = 0; i < 3; i++) {
            let r = s.run("--yes", "--link-only");
            assert.equal(r.status, 0, r.stderr);
            assert.equal((fs.readFileSync(cfg, "utf8").match(/Added by sell/g) || []).length, 1);
            r = s.run("--uninstall");
            assert.equal(r.status, 0, r.stderr);
            assert.equal(fs.readFileSync(cfg, "utf8"), "// user config\n");
        }
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh from hoangducdt-dot (--progress): no niri config yet is fine — dot links its own right after; the fragment is written", () => {
    const s = sandbox();
    try {
        fs.rmSync(path.join(s.home, ".config/niri/config.kdl"));
        const r = s.run("--yes", "--groups", "none", "--progress");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.match(fs.readFileSync(path.join(s.home, ".config/niri/sell-autostart.kdl"), "utf8"), /spawn-at-startup ".*\/\.config\/quickshell\/hoangducdt\/scripts\/run\.sh"/);
        assert.ok(!fs.existsSync(path.join(s.home, ".config/niri/config.kdl")));
        assert.doesNotMatch(r.stderr, /chưa tự chạy/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh alone, no niri config and no niri default to copy: says so last, and fails", () => {
    const s = sandbox();
    try {
        fs.rmSync(path.join(s.home, ".config/niri/config.kdl"));
        const r = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--yes", "--groups", "none"], { encoding: "utf8", env: { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), NIRI_DEFAULT_CONFIG: "/nonexistent", SELL_SYSROOT: path.join(s.d, "sys") } });
        assert.equal(r.status, 1);
        assert.match(r.stderr, /--link-only/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: a package that conflicts doesn't stop the rest — the others are installed, the shell linked and started (audit R3#2)", () => {
    const s = sandbox({ pacman: `[ "$1" = -Si ] && exit 0\n[ "$1" = -T ] && exit 127\n[ "$1" = -Qq ] && exit 1\ncase " $* " in *" cava "*) exit 1;; esac\nexit 0` });
    try {
        const r = s.run("--yes", "--groups", "none");
        assert.match(s.calls(), /pacman -S --needed --noconfirm quickshell$/m);
        assert.match(r.stderr, /cava/);
        assert.ok(fs.existsSync(path.join(s.home, ".config/niri/sell-autostart.kdl")));
        assert.notEqual(r.status, 0);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: quickshell-git is accepted (it provides quickshell: kept, never swapped) — 5.51", () => {
    const s = sandbox({ pacman: `[ "$1" = -Qq ] && [ "$2" = quickshell-git ] && echo quickshell-git && exit 0\nexit 0` });
    try {
        const r = s.run("--yes", "--groups", "none");
        assert.equal(r.status, 0, r.stderr);
        assert.doesNotMatch(r.stderr, /quickshell-git/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: no niri config yet → niri's default one, with the shell's includes (audit R4#2)", () => {
    const s = sandbox();
    try {
        fs.rmSync(path.join(s.home, ".config/niri/config.kdl"));
        const def = path.join(s.d, "default-config.kdl"); fs.writeFileSync(def, "// niri default\n");
        const r = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--yes", "--groups", "none"], { encoding: "utf8", env: { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), NIRI_DEFAULT_CONFIG: def, SELL_SYSROOT: path.join(s.d, "sys") } });
        const cfg = fs.readFileSync(path.join(s.home, ".config/niri/config.kdl"), "utf8");
        assert.match(cfg, /niri default/, r.stderr);
        assert.match(cfg, /include "sell-autostart\.kdl"/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: a network managed by iwd / systemd-networkd is left alone; tlp keeps power-profiles-daemon off (audit R4#14)", () => {
    const s = sandbox({ systemctl: `case "$*" in *"is-active -q iwd"*) exit 0;; *is-active*) exit 3;; esac\nexit 0`, pacman: `[ "$1" = -Qq ] && [ "$2" = tlp ] && echo tlp && exit 0\n[ "$1" = -Si ] && exit 0\n[ "$1" = -T ] && exit 127\n[ "$1" = -Qq ] && exit 1\nexit 0` });
    try {
        s.run("--yes", "--groups", "none");
        const c = s.calls();
        assert.doesNotMatch(c, /enable --now NetworkManager/);
        assert.doesNotMatch(c, /enable --now power-profiles-daemon/);
        assert.match(c, /enable --now bluetooth/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh --uninstall: every sell-*.kdl include and the lines added to kitty / fish / gtk go (audit R4#8, R1#25)", () => {
    const s = sandbox();
    try {
        const c = path.join(s.home, ".config");
        fs.writeFileSync(path.join(c, "niri/config.kdl"), '// mine\ninclude "sell-colors.kdl"\ninclude "sell-binds.kdl"\ninclude "sell-autostart.kdl"\n');
        fs.mkdirSync(path.join(c, "kitty"), { recursive: true });
        fs.writeFileSync(path.join(c, "kitty/kitty.conf"), "font_size 11\n\n# màu theo theme của shell\ninclude sell-theme.conf\n");
        const css = ["gtk-3.0", "gtk-4.0"].map(d => path.join(c, d, "gtk.css"));
        for (const f of css) { fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, '@import url("mine.css");\n@import url("sell.css");\nwindow { margin: 0; }\n'); }
        const r = s.run("--uninstall");
        for (const f of css) assert.equal(fs.readFileSync(f, "utf8"), '@import url("mine.css");\nwindow { margin: 0; }\n');
        assert.doesNotMatch(r.stderr, /awk:/);
        assert.doesNotMatch(fs.readFileSync(path.join(c, "kitty/kitty.conf"), "utf8"), /sell-theme/, r.stderr);
        assert.match(fs.readFileSync(path.join(c, "kitty/kitty.conf"), "utf8"), /font_size 11/);
        assert.match(s.calls(), /niri validate|niri/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh update (--groups none): root helpers already installed but older than the repo are installed again; not installed → left alone (audit R3#6)", () => {
    const s = sandbox();
    const sys = path.join(s.d, "sys"), lib = path.join(sys, "usr/lib/hoangducdt");
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/install.sh"), ...a], { encoding: "utf8", env: { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), SELL_SYSROOT: sys } });
    try {
        let r = run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.ok(!fs.existsSync(lib), "never installed → not installed by an update");
        fs.mkdirSync(lib, { recursive: true });
        fs.writeFileSync(path.join(lib, "login-ctl"), "#!/bin/sh\n# old\n", { mode: 0o755 });
        for (const gone of ["sddm-install", "autologin"]) fs.writeFileSync(path.join(lib, gone), "#!/bin/sh\n", { mode: 0o755 });
        fs.copyFileSync(path.join(root, "scripts/plymouth-video.sh"), path.join(lib, "plymouth-video"));
        r = run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.equal(fs.readFileSync(path.join(lib, "login-ctl"), "utf8"), fs.readFileSync(path.join(root, "scripts/login-ctl.sh"), "utf8"));
        for (const gone of ["sddm-install", "autologin"]) assert.ok(!fs.existsSync(path.join(lib, gone)), gone);
        assert.equal(fs.statSync(path.join(lib, "login-ctl")).mode & 0o777, 0o755);
        assert.ok(fs.existsSync(path.join(sys, "usr/share/polkit-1/actions/org.hoangducdt.sell.policy")));
        fs.writeFileSync(s.log, "");
        r = run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.doesNotMatch(r.stdout, /Trợ giúp hệ thống/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh --uninstall: the root helpers and the polkit action go too (audit 3 R2#10)", () => {
    const s = sandbox();
    const sys = path.join(s.d, "sys"), lib = path.join(sys, "usr/lib/hoangducdt"), pol = path.join(sys, "usr/share/polkit-1/actions");
    try {
        fs.mkdirSync(lib, { recursive: true }); fs.mkdirSync(pol, { recursive: true });
        for (const f of [path.join(lib, "sddm-install"), path.join(lib, "plymouth-video"), path.join(pol, "org.hoangducdt.sell.policy")]) fs.writeFileSync(f, "x");
        const r = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--uninstall"], { encoding: "utf8", env: { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), SELL_SYSROOT: sys } });
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.ok(!fs.existsSync(lib), "helpers gone");
        assert.ok(!fs.existsSync(path.join(pol, "org.hoangducdt.sell.policy")));
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: a root helper that fails to install is said at the end, rc 1, no 'Xong'", () => {
    const s = sandbox({ sudo: '[ "$1" = install ] && exit 1\nexec "$@"' });
    const sys = path.join(s.d, "sys");
    try {
        const r = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--yes", "--groups", "login", "--no-services"], { encoding: "utf8", env: { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), SELL_SYSROOT: sys } });
        assert.equal(r.status, 1, r.stdout + r.stderr);
        assert.match(r.stderr, /trợ giúp hệ thống/i);
        assert.doesNotMatch(r.stdout, /^Xong\. Đăng nhập/m);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh --uninstall: the shell's login screen is put back by the root helper before it goes", () => {
    const s = sandbox();
    const sys = path.join(s.d, "sys"), lib = path.join(sys, "usr/lib/hoangducdt"), log = path.join(s.d, "helper.log");
    try {
        fs.mkdirSync(lib, { recursive: true }); fs.mkdirSync(path.join(sys, "etc/sddm.conf.d"), { recursive: true });
        fs.writeFileSync(path.join(sys, "etc/sddm.conf.d/hoangducdt.conf"), "[Theme]\nCurrent=hoangducdt\n");
        fs.writeFileSync(path.join(lib, "login-ctl"), `#!/bin/sh\necho "helper $*" >> "${log}"\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(lib, "plymouth-video"), "x");
        const r = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--uninstall", "--yes"], { encoding: "utf8", env: { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), SELL_SYSROOT: sys } });
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.equal(fs.readFileSync(log, "utf8"), "helper tidy now\n");
        assert.ok(!fs.existsSync(lib), "helpers gone after");
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("required packages: iw (hotspot device count)", () => {
    const req = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--list", "required"], { encoding: "utf8" }).stdout.split("\n");
    assert.ok(req.includes("iw"));
    assert.match(fs.readFileSync(path.join(root, "lib/hotspot.js"), "utf8"), /\["iw", "dev"/);
});

test("install.sh --uninstall: sell includes in cfg/*.kdl go too", () => {
    const s = sandbox();
    try {
        const c = path.join(s.home, ".config/niri");
        fs.mkdirSync(path.join(c, "cfg"), { recursive: true });
        fs.writeFileSync(path.join(c, "cfg/extra.kdl"), '// mine\ninclude "../sell-binds.kdl"\n');
        const r = s.run("--uninstall");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.equal(fs.readFileSync(path.join(c, "cfg/extra.kdl"), "utf8"), "// mine\n");
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh under hoangducdt-dot (SELL_AUR_CMD): AUR packages go through dot's build (never paru -S beside its sudo ticket; its PKGBUILD review applies)", () => {
    const s = sandbox({ pacman: `[ "$1" = -T ] && exit 127\n[ "$1" = -Si ] && case "$2" in fcitx5-lotus*) exit 1;; esac\nexit 0`, paru: "exit 0", aurcmd: "exit 0" });
    try {
        const env = { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), SELL_SYSROOT: path.join(s.d, "sys") };
        let r = spawnSync("bash", [path.join(root, "scripts/install.sh"), "--yes", "--groups", "input"], { encoding: "utf8", env: { ...env, SELL_AUR_CMD: "aurcmd --x" } });
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.match(s.calls(), /^aurcmd --x fcitx5-lotus\S*$/m);
        assert.doesNotMatch(s.calls(), /^paru /m);
        fs.writeFileSync(s.log, "");
        spawnSync("bash", [path.join(root, "scripts/install.sh"), "--yes", "--groups", "input"], { encoding: "utf8", env });
        assert.match(s.calls(), /^sudo -k\n(?:.*\n)*?paru -S --needed .*fcitx5-lotus/m);
        assert.doesNotMatch(s.calls(), /^paru .*--noconfirm/m);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("niri-include.sh: an include lost and added again leaves one 'Added by sell' comment", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-inc-"));
    try {
        const bin = path.join(d, "bin"), cfgDir = path.join(d, "config/niri"), cfg = path.join(cfgDir, "config.kdl");
        fs.mkdirSync(bin); fs.mkdirSync(cfgDir, { recursive: true });
        fs.writeFileSync(path.join(bin, "niri"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
        fs.writeFileSync(cfg, "// mine\n");
        const env = { ...process.env, PATH: bin + ":" + process.env.PATH, HOME: d, XDG_CONFIG_HOME: path.join(d, "config"), XDG_STATE_HOME: path.join(d, "state") };
        for (let i = 0; i < 3; i++) {
            const r = spawnSync("bash", [path.join(root, "scripts/niri-include.sh")], { encoding: "utf8", env });
            assert.equal(r.status, 0, r.stderr + r.stdout);
            fs.writeFileSync(cfg, fs.readFileSync(cfg, "utf8").replace(/^include "sell-[^"]*"\n/gm, ""));
        }
        spawnSync("bash", [path.join(root, "scripts/niri-include.sh")], { encoding: "utf8", env });
        const s = fs.readFileSync(cfg, "utf8");
        assert.equal((s.match(/Added by sell/g) || []).length, 1, s);
        assert.equal((s.match(/^include "sell-layout\.kdl"$/gm) || []).length, 1, s);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

function odSandbox(state, buildExit = 0) {
    const s = sandbox();
    const fake = path.join(s.d, "od-build");
    fs.writeFileSync(fake, `#!/bin/sh\necho "od-build $*" >> "${s.log}"\n[ "$1" = --check ] && { echo ${state}; exit 0; }\necho "go: network down"\nexit ${buildExit}\n`, { mode: 0o755 });
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/install.sh"), ...a], { encoding: "utf8", env: { ...process.env, ...s.builds,
        PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"),
        SELL_SYSROOT: path.join(s.d, "sys"), SELL_ONEDRIVE_BUILD: fake } });
    return Object.assign(s, { run });
}

test("install.sh --groups onedrive: go (required) / fuse3 / xdg-user-dirs (folder backup — audit 6.159.10 F-17), the build, the service turned on", () => {
    const s = odSandbox("missing");
    try {
        const r = s.run("--yes", "--groups", "onedrive");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        const calls = s.calls();
        assert.doesNotMatch(calls, /nautilus/);
        assert.match(calls, /pacman -S --needed --noconfirm .*\bgo\b(.*\n)*.*fuse3.*xdg-user-dirs/);
        assert.match(calls, /^od-build $/m);
        assert.match(calls, /systemctl --user enable --now sell-onedrive\.service/);
        assert.match(calls, /^sudo -k\n(?:.*\n)*?od-build $/m);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh called by the installer: the drive build runs in a session of its own and leaves the caller's sudo ticket alone (audit 13 S2#1)", () => {
    const s = odSandbox("missing");
    try {
        fs.writeFileSync(path.join(s.d, "od-build"), `[ "$1" = --check ] && { echo missing; exit 0; }
read -ra a < /proc/$$/stat; echo "od-build own=$([ "\${a[5]}" = $$ ] && echo yes) tty=\${a[6]} in=$(readlink /proc/$$/fd/0)" >> "${s.log}"\n`, { mode: 0o755 });
        process.env.SELL_AUR_CMD = "true";
        const r = s.run("--yes", "--groups", "onedrive");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.match(s.calls(), /^od-build own=yes tty=0 in=\/dev\/null$/m);
        assert.doesNotMatch(s.calls(), /^sudo -k$/m);
    } finally { delete process.env.SELL_AUR_CMD; fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh --groups gdrive / onedrive,gdrive: one build, each chosen drive turned on", () => {
    for (const [g, one, google] of [["gdrive", false, true], ["onedrive,gdrive", true, true]]) {
        const s = odSandbox("missing");
        try {
            const r = s.run("--yes", "--groups", g);
            assert.equal(r.status, 0, r.stderr + r.stdout);
            assert.equal((s.calls().match(/^od-build $/gm) || []).length, 1, g);
            assert.match(s.calls(), /pacman -S --needed --noconfirm .*\bgo\b(.*\n)*.*fuse3/);
            assert.equal(/enable --now sell-onedrive\.service/.test(s.calls()), one, g);
            assert.equal(/enable --now sell-gdrive\.service/.test(s.calls()), google, g);
            assert.equal(/OneDrive/.test(r.stdout), one, g + ": " + r.stdout);
            assert.match(r.stdout, /Google Drive/, g);
        } finally { fs.rmSync(s.d, { recursive: true }); }
    }
});

test("install.sh --dry-run --groups onedrive: the build in the plan, nothing built", () => {
    const s = odSandbox("missing");
    try {
        const r = s.run("--dry-run", "--yes", "--groups", "onedrive");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.match(r.stdout, /\[dry-run\] bash .*od-build/);
        assert.match(r.stdout, /\[dry-run\] systemctl --user enable --now sell-onedrive\.service/);
        assert.doesNotMatch(s.calls(), /^od-build $/m);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh --groups onedrive: a service that does not start is told", () => {
    const s = odSandbox("missing");
    try {
        fs.writeFileSync(path.join(s.d, "bin", "systemctl"), `#!/bin/sh\necho "systemctl $*" >> "${s.log}"\n[ "$2 $3" = "enable --now" ] && exit 1\n[ "$2" = is-active ] && exit 3\nexit 0\n`, { mode: 0o755 });
        const r = s.run("--yes", "--groups", "onedrive");
        assert.match(s.calls(), /systemctl --user enable sell-onedrive\.service/, "turned on for the next login all the same");
        assert.match(r.stderr, /OneDrive: .*(chưa chạy|not running)/i, r.stderr);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh update (--groups none): OneDrive built again only when installed and stale; never turned on there", () => {
    for (const [state, built] of [["stale", true], ["ok", false], ["missing", false]]) {
        const s = odSandbox(state);
        try {
            const r = s.run("--yes", "--groups", "none", "--no-services");
            assert.equal(r.status, 0, r.stderr + r.stdout);
            assert.equal(/^od-build $/m.test(s.calls()), built, state);
            assert.doesNotMatch(s.calls(), /enable --now sell-onedrive/);
        } finally { fs.rmSync(s.d, { recursive: true }); }
    }
});

test("install.sh --uninstall: OneDrive's service and files go (the sign-in and data stay: onedrive-build.sh --uninstall)", () => {
    const s = odSandbox("ok");
    try {
        s.run("--yes", "--groups", "none", "--no-services");
        const r = s.run("--uninstall");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.match(s.calls(), /^od-build --uninstall$/m);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: the keyboard-LED udev rule is installed on every run when missing or old, applied keeping the LEDs as they are; --uninstall removes it", () => {
    const s = sandbox({ udevadm: "exit 0" });
    const sys = path.join(s.d, "sys"), rule = path.join(sys, "etc/udev/rules.d/90-hoangducdt-kbd-leds.rules");
    const led = (n, b, trig) => { const p = path.join(sys, "sys/class/leds", n); fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, "brightness"), b + "\n"); fs.writeFileSync(path.join(p, "trigger"), trig + "\n"); return p; };
    const num = led("input12::numlock", 1, "kbd-numlock"), caps = led("input12::capslock", 0, "kbd-capslock"), other = led("amdgpu_bl0", 7, "none");
    try {
        let r = s.run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        const body = fs.readFileSync(rule, "utf8");
        assert.equal(body, fs.readFileSync(path.join(root, "packages/udev/90-hoangducdt-kbd-leds.rules"), "utf8"));
        assert.match(body, /SUBSYSTEM=="leds".*ATTR\{trigger\}="none"/);
        assert.equal(fs.statSync(rule).mode & 0o777, 0o644);
        assert.match(s.calls(), /udevadm control --reload/);
        assert.equal(fs.readFileSync(path.join(num, "trigger"), "utf8").trim(), "none");
        assert.equal(fs.readFileSync(path.join(num, "brightness"), "utf8").trim(), "1", "Num Lock's LED stays on");
        assert.equal(fs.readFileSync(path.join(caps, "trigger"), "utf8").trim(), "none");
        assert.equal(fs.readFileSync(path.join(other, "brightness"), "utf8").trim(), "7", "other LEDs untouched");
        fs.writeFileSync(s.log, "");
        r = s.run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.doesNotMatch(s.calls(), /udevadm/);
        assert.match(spawnSync("bash", [path.join(root, "scripts/install.sh"), "--list", "system"], { encoding: "utf8" }).stdout, /\/etc\/udev\/rules\.d\/90-hoangducdt-kbd-leds\.rules/);
        r = s.run("--uninstall", "--yes");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.ok(!fs.existsSync(rule), "rule gone");
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: the CPU power reading is installed where the machine has a counter, left alone when current, removed by --uninstall", () => {
    const s = sandbox({ udevadm: "exit 0", systemctl: "exit 0" });
    const sys = path.join(s.d, "sys"), zone = path.join(sys, "sys/class/powercap/intel-rapl:0"), file = path.join(sys, "usr/lib/hoangducdt/cpu-power");
    try {
        let r = s.run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.ok(!fs.existsSync(file), "no counter, nothing installed");
        fs.mkdirSync(zone, { recursive: true });
        fs.writeFileSync(path.join(zone, "energy_uj"), "1\n");
        fs.writeFileSync(path.join(zone, "name"), "package-0\n");
        r = s.run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.ok(fs.existsSync(file));
        assert.match(s.calls(), /systemctl enable --now hoangducdt-cpu-power\.socket/);
        fs.writeFileSync(s.log, "");
        r = s.run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.doesNotMatch(s.calls(), /systemctl (?!is-)[^\n]*cpu-power|install -D[^\n]*cpu-power/);
        r = s.run("--uninstall", "--yes");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.ok(!fs.existsSync(file) && !fs.existsSync(path.join(sys, "etc/systemd/system/hoangducdt-cpu-power.socket")));
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh: Firefox gets the download extension where it switches it on by itself; same file is left alone; --uninstall removes it", () => {
    const s = sandbox({ udevadm: "exit 0", install: 'exec /usr/bin/install "$@"' });
    const xpi = path.join(s.d, "sys/usr/lib/firefox/browser/extensions/sell-get@hoangducdt.github.io.xpi"), src = path.join(s.home, ".local/share/hoangducdt/get/extension.xpi");
    const pref = path.join(s.d, "sys/usr/lib/firefox/browser/defaults/preferences/hoangducdt-sell.js");
    const wrote = () => s.calls().split("\n").filter(l => l.startsWith("install ") && l.includes(".xpi")).length;
    try {
        fs.mkdirSync(path.dirname(src), { recursive: true });
        fs.writeFileSync(src, "one");
        assert.equal(s.run("--yes", "--groups", "none", "--no-services").status, 0);
        assert.ok(!fs.existsSync(xpi), "no Firefox: nothing written");
        fs.mkdirSync(path.join(s.d, "sys/usr/lib/firefox/browser"), { recursive: true });
        const r = s.run("--yes", "--groups", "none", "--no-services");
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(xpi, "utf8"), "one");
        assert.match(fs.readFileSync(pref, "utf8"), /startupScanScopes", 4/, "a profile that is already there sees it at the first start");
        s.run("--yes", "--groups", "none", "--no-services");
        assert.equal(wrote(), 1);
        fs.writeFileSync(src, "two");
        s.run("--yes", "--link-only", "--no-services");
        assert.equal(fs.readFileSync(xpi, "utf8"), "two");
        assert.equal(fs.statSync(xpi).mode & 0o777, 0o644);
        assert.equal(s.run("--uninstall", "--yes").status, 0);
        assert.ok(!fs.existsSync(xpi));
        assert.ok(!fs.existsSync(pref));
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("install.sh --groups gdrive: a failed build leaves the chosen drive marked install-pending, only it", () => {
    const pend = (s, a) => path.join(s.home, ".local/state/hoangducdt", a, "install-pending");
    const s = odSandbox("missing", 5);
    try {
        s.run("--yes", "--groups", "gdrive");
        assert.ok(fs.existsSync(pend(s, "gdrive")), s.calls());
        assert.equal(fs.readFileSync(pend(s, "gdrive"), "utf8"), "\n");
        assert.ok(!fs.existsSync(pend(s, "onedrive")));
        assert.doesNotMatch(s.calls(), /enable --now sell-gdrive/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
    const ok = odSandbox("missing");
    try {
        const r = ok.run("--yes", "--groups", "gdrive");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.ok(!fs.existsSync(pend(ok, "gdrive")), "on: no longer pending");
    } finally { fs.rmSync(ok.d, { recursive: true }); }
});

test("install.sh: updating a stale drive program names it", () => {
    const s = odSandbox("stale");
    try {
        const r = s.run("--dry-run", "--yes", "--groups", "none");
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.doesNotMatch(r.stdout, /(^|==>|!!)\s*:/m, r.stdout);
        assert.match(r.stdout, /build/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("SECURITY.md names every root helper install.sh installs, in all three languages (audit 12 R2#11)", () => {
    const names = [...fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8").matchAll(/"?scripts\/([a-z-]+\.sh):\$SYSROOT\/usr\/lib\/hoangducdt\/([a-z-]+):755/g)].map(m => [m[1], m[2]]);
    assert.ok(names.length >= 8, String(names.length));
    for (const f of ["SECURITY.md", "SECURITY.En.md", "SECURITY.Zh.md"]) {
        const text = fs.readFileSync(path.join(root, f), "utf8");
        for (const [src, dst] of names) assert.ok(text.includes("`scripts/" + src + "`") && text.includes("`" + dst + "`"), f + ": " + dst);
        assert.match(text, /sell-onedrive/, f);
        assert.match(text, /google_app\.go/, f);
    }
});

test("install.sh --uninstall: includes with properties go too, commented ones stay (audit 12 R1#11)", () => {
    const s = sandbox();
    try {
        const cfg = path.join(s.home, ".config/niri/config.kdl");
        fs.mkdirSync(path.dirname(cfg), { recursive: true });
        fs.writeFileSync(cfg, '/*\ninclude "sell-input.kdl"\n*/\ninclude optional=true "sell-autostart.kdl"\nlayout { gaps 4; }\n');
        const r = s.run("--uninstall");
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.equal(fs.readFileSync(cfg, "utf8"), '/*\ninclude "sell-input.kdl"\n*/\nlayout { gaps 4; }\n');
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("install.sh: a cloud drive build that fails without a word on stdout is still a failure (audit 12 R1#6)", () => {
    const s = odSandbox("stale", 7);
    try {
        const fake = path.join(s.d, "od-build");
        fs.writeFileSync(fake, `#!/bin/sh\n[ "$1" = --check ] && { echo stale; exit 0; }\necho "built, but not restarted" >&2\nexit 7\n`, { mode: 0o755 });
        let r = s.run("--yes", "--groups", "none");
        assert.equal(r.status, 1, r.stdout + r.stderr);
        assert.match(r.stderr, /built, but not restarted/);
        fs.writeFileSync(fake, `#!/bin/sh\n[ "$1" = --check ] && { echo stale; exit 0; }\nexit 6\n`, { mode: 0o755 });
        r = s.run("--yes", "--groups", "none");
        assert.equal(r.status, 1, r.stdout + r.stderr);
        assert.match(r.stderr, /build không xong/);
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("install.sh --groups gdrive says where to sign in (audit 12 R4#7)", () => {
    const s = odSandbox("missing");
    try {
        const r = s.run("--yes", "--groups", "gdrive");
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.match(r.stdout, /Google Drive: đăng nhập trong shell/);
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("install.sh --uninstall: the automatic Docker jobs stop and go, linger too when the shell turned it on; a moved data folder is told (R1#15)", () => {
    const s = sandbox({ loginctl: '[ "$1" = show-user ] && echo no; exit 0', docker: "exit 1" });
    try {
        const env = { ...process.env, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"), XDG_STATE_HOME: path.join(s.home, ".local/state") };
        const units = path.join(s.home, ".config/systemd/user"), left = () => fs.existsSync(units) ? fs.readdirSync(units).filter(f => f.startsWith("sell-docker")) : [];
        spawnSync("bash", [path.join(root, "scripts/docker-auto.sh"), "apply"], { input: "watch=1\ncheck=1\nlinger=1\n", env });
        assert.equal(left().length, 3);
        fs.mkdirSync(path.join(s.d, "sys/etc/systemd/system"), { recursive: true });
        fs.writeFileSync(path.join(s.d, "sys/etc/systemd/system/var-lib-docker.mount"), "[Mount]\nWhat=/mnt/Data/Docker/docker\n");
        const go = (...a) => spawnSync("bash", [path.join(root, "scripts/install.sh"), "--uninstall", "--yes", ...a], { encoding: "utf8", env: { ...env, SELL_SYSROOT: path.join(s.d, "sys") } });
        go("--dry-run");
        assert.equal(left().length, 3, "a dry run changes nothing");
        const r = go();
        assert.equal(r.status, 0, r.stderr);
        assert.deepEqual(left(), []);
        assert.match(s.calls(), /systemctl --user disable [^\n]*--now [^\n]*sell-docker-watch\.service/);
        assert.match(s.calls(), /loginctl disable-linger/);
        assert.match(r.stdout, /\/mnt\/Data\/Docker/);
    } finally { fs.rmSync(s.d, { recursive: true }); }
});

test("README names every root helper install.sh copies (R4#8); no stray file at the top of the repo (R1#22)", () => {
    const helpers = [...fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8").matchAll(/\$SYSROOT\/usr\/lib\/hoangducdt\/([\w-]+):/g)].map(m => m[1]);
    for (const f of ["README.md", "README.En.md", "README.Zh.md"]) {
        const text = fs.readFileSync(path.join(root, f), "utf8");
        assert.deepEqual(helpers.filter(h => !text.includes("`" + h + "`")), [], f);
        assert.ok(text.includes("var-lib-docker.mount"), f);
    }
    const top = spawnSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).stdout.split("\n").filter(f => f && !f.includes("/"));
    assert.deepEqual(top.filter(f => !/^(\.[\w.-]+|[A-Z_]+(\.(En|Zh))?\.md|LICENSE|package\.json|ruff\.toml|eslint\.config\.js|shell\.qml|app-[a-z]+\.qml)$/.test(f)), []);
});

function helperSandbox(tool, state, buildExit = 0) {
    const s = sandbox();
    const fake = path.join(s.d, tool + "-build");
    fs.writeFileSync(fake, `#!/bin/sh\necho "${tool}-build $*" >> "${s.log}"\n[ "$1" = --check ] && { echo ${state}; exit 0; }\necho "build failed: go: network down"\nexit ${buildExit}\n`, { mode: 0o755 });
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/install.sh"), ...a], { encoding: "utf8", env: { ...process.env, ...s.builds,
        PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home, XDG_CONFIG_HOME: path.join(s.home, ".config"),
        SELL_SYSROOT: path.join(s.d, "sys"), [`SELL_${tool.toUpperCase()}_BUILD`]: fake } });
    return Object.assign(s, { run });
}

for (const tool of ["files", "clip", "get", "night"]) {
    test(`install.sh: ${tool}: the helper is built on a fresh install and rebuilt when stale (the file chooser and the clipboard store need it), go is required`, () => {
        assert.match(fs.readFileSync(path.join(root, "packages/required.txt"), "utf8"), /^go$/m);
        for (const [state, built] of [["stale", true], ["missing", true], ["ok", false]]) {
            const s = helperSandbox(tool, state);
            try {
                const r = s.run("--yes", "--groups", "none", "--no-services");
                assert.equal(r.status, 0, r.stderr + r.stdout);
                assert.equal(s.calls().split("\n").includes(tool + "-build "), built, state + "\n" + s.calls());
            } finally { fs.rmSync(s.d, { recursive: true }); }
        }
    });

    test(`install.sh: ${tool}: a failed rebuild of the helper is told and the install goes on`, () => {
        const s = helperSandbox(tool, "stale", 5);
        try {
            const r = s.run("--yes", "--groups", "none", "--no-services");
            assert.equal(r.status, 0, r.stderr + r.stdout);
            assert.match(r.stdout + r.stderr, /network down/);
            assert.ok(fs.existsSync(path.join(s.home, ".config/quickshell/hoangducdt")), "stopped before linking the shell");
        } finally { fs.rmSync(s.d, { recursive: true }); }
    });

    test(`install.sh --uninstall: ${tool}: the helper goes (${tool}-build.sh --uninstall), nothing when it was never built`, () => {
        for (const [state, removed] of [["ok", true], ["missing", false]]) {
            const s = helperSandbox(tool, state);
            try {
                s.run("--yes", "--groups", "none", "--no-services");
                const r = s.run("--uninstall");
                assert.equal(r.status, 0, r.stderr + r.stdout);
                assert.equal(s.calls().split("\n").includes(tool + "-build --uninstall"), removed, state);
            } finally { fs.rmSync(s.d, { recursive: true }); }
        }
    });
}

test("install.sh --uninstall: the Sell file chooser is handed back to the system first, only when it is on", () => {
    const on = sandbox({ "file-portal": '[ "$1" = status ] && echo on; exit 0' });
    try {
        assert.equal(on.run("--uninstall").status, 0);
        assert.match(on.calls(), /^file-portal remove$/m);
    } finally { fs.rmSync(on.d, { recursive: true, force: true }); }
    const off = sandbox();
    try {
        assert.equal(off.run("--uninstall").status, 0);
        assert.doesNotMatch(off.calls(), /^file-portal remove$/m);
    } finally { fs.rmSync(off.d, { recursive: true, force: true }); }
});

test("install.sh --uninstall: the GTK chooser Sell put in place without Nautilus is taken away too, though the switch says off", () => {
    const s = sandbox();
    try {
        const unit = path.join(s.d, "home/.config/systemd/user/xdg-desktop-portal.service.d");
        fs.mkdirSync(unit, { recursive: true });
        fs.writeFileSync(path.join(unit, "hoangducdt-sell.conf"), "");
        assert.equal(s.run("--uninstall").status, 0);
        assert.match(s.calls(), /^file-portal remove$/m);
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("install.sh: go is not installed when the package carries the binaries built from it (hoangducdt-sell-bin / -git); the login manager still asks for it", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-pre-"));
    try {
        const list = (what, pre) => spawnSync("bash", [path.join(root, "scripts/install.sh"), "--list", what],
            { encoding: "utf8", env: { ...process.env, SELL_PREBUILT: pre } }).stdout.trim().split("\n");
        const none = path.join(d, "none");
        assert.ok(list("required", none).includes("go"));
        assert.ok(list("onedrive", none).includes("go"));
        const want = s => spawnSync("bash", [path.join(root, "scripts", s), "--want"], { encoding: "utf8" }).stdout;
        for (const [n, s] of [["sell-files", "files-build.sh"], ["sell-clip", "clip-build.sh"], ["sell-get", "get-build.sh"], ["sell-night", "night-build.sh"], ["sell-drive", "onedrive-build.sh"]]) {
            fs.writeFileSync(path.join(d, n), "#!/bin/sh\n", { mode: 0o755 });
            assert.ok(list(n === "sell-drive" ? "onedrive" : "required", d).includes("go"), n + " without its .version: go is still needed");
            fs.writeFileSync(path.join(d, n + ".version"), "other\n");
            assert.ok(list(n === "sell-drive" ? "onedrive" : "required", d).includes("go"), n + " built from other sources: go is still needed");
            fs.writeFileSync(path.join(d, n + ".version"), want(s));
        }
        assert.ok(!list("required", d).includes("go"));
        assert.ok(list("required", d).includes("quickshell"));
        assert.ok(!list("onedrive", d).includes("go"));
        assert.ok(!list("gdrive", d).includes("go"));
        assert.ok(list("login", d).includes("go"), "the login screen is always built here");
        fs.rmSync(path.join(d, "sell-clip"));
        assert.ok(list("required", d).includes("go"), "one binary missing: go is needed to build it");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

function loginMachine(t, { build = "", status = "version=0\non=0\nlook=0\nrunning=0", fails = "" } = {}) {
    const s = sandbox(), sys = path.join(s.d, "sys"), log = path.join(s.d, "ctl.log"), ctl = path.join(s.d, "bin/fake-ctl");
    t.after(() => fs.rmSync(s.d, { recursive: true }));
    fs.writeFileSync(ctl, `#!/bin/sh\ncase "$1" in status) printf '${status}\\n'; exit 0 ;; esac\necho "$1" >> '${log}'\n[ "$1" != '${fails}' ] || { echo "ctl: broken" >&2; exit 1; }\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(s.d, "bin/sudo"), `#!/bin/sh\ncase "$*" in "install -Dm755 "*login-ctl) for to; do :; done; mkdir -p "$(dirname "$to")"; exec cp '${ctl}' "$to" ;; esac\nexec "$@"\n`, { mode: 0o755 });
    const make = path.join(s.d, "bin/fake-build");
    fs.writeFileSync(make, `#!/bin/sh\necho build >> '${log}'\n${build}\nmkdir -p "$1"\n`, { mode: 0o755 });
    const run = (...a) => runWith({}, ...a);
    const runWith = (env, ...a) => spawnSync("bash", [path.join(root, "scripts/install.sh"), "--yes", "--no-services", ...a], { encoding: "utf8",
        env: { ...process.env, ...s.builds, SELL_LOGIN_BUILD: make, PATH: path.join(s.d, "bin") + ":" + process.env.PATH, HOME: s.home,
            XDG_CONFIG_HOME: path.join(s.home, ".config"), XDG_CACHE_HOME: path.join(s.home, ".cache"), SELL_SYSROOT: sys, SELL_FILE_PORTAL: path.join(s.d, "bin/file-portal"), ...env } });
    return { d: s.d, sys, ctl, run, runWith, steps: () => fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : [] };
}

test("install.sh --groups login: build, install, look, and only then on", t => {
    const m = loginMachine(t), r = m.run("--groups", "login");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(m.steps(), ["build", "install", "look", "on"]);
});

test("install.sh --groups login: a failed step never turns the new sign-in screen on, is said, rc 1", t => {
    for (const [how, steps, why] of [[{ build: "echo 'build failed: no network'; exit 5" }, ["build"], /build failed: no network/], [{ fails: "install" }, ["build", "install"], /ctl: broken/]]) {
        const m = loginMachine(t, how), r = m.run("--groups", "login");
        assert.equal(r.status, 1);
        assert.deepEqual(m.steps(), steps);
        assert.match(r.stderr, /Chưa đổi sang màn đăng nhập của Sell/);
        assert.match(r.stderr, why);
    }
});

test("install.sh update: an installed sign-in screen gets the newer version, one that is not installed or was given up stays so", t => {
    const want = Number(fs.readFileSync(path.join(root, "login/VERSION"), "utf8"));
    const same = spawnSync("bash", [path.join(root, "scripts/login-build.sh"), "--want"], { encoding: "utf8" }).stdout.trim(), other = "0".repeat(64);
    assert.match(same, /^[0-9a-f]{64}$/);
    const steps = status => {
        const m = loginMachine(t, { status });
        fs.mkdirSync(path.join(m.sys, "usr/lib/hoangducdt"), { recursive: true });
        fs.copyFileSync(m.ctl, path.join(m.sys, "usr/lib/hoangducdt/login-ctl"));
        const r = m.run("--groups", "none");
        assert.equal(r.status, 0, r.stderr);
        return m.steps().filter(x => x);
    };
    assert.deepEqual(steps(`version=${want - 1}\non=1\nlook=1\nrunning=1`), ["build", "install"]);
    assert.deepEqual(steps(`version=${want}\ncontent=${same}\non=1\nlook=1\nrunning=1`), []);
    assert.deepEqual(steps(`version=${want}\ncontent=${other}\non=1\nlook=1\nrunning=1`), ["build", "install"], "the number was not raised, the files changed");
    assert.deepEqual(steps(`version=${want + 1}\ncontent=${other}\non=1\nrunning=1`), []);
    assert.deepEqual(steps(`version=${want}\ncontent=${other}\nbroken=${want}\nbrokencontent=${same}\non=1\nrunning=1`), []);
    assert.deepEqual(steps(`version=${want}\ncontent=${other}\nbroken=${want}\nbrokencontent=${"1".repeat(64)}\non=1\nrunning=1`), ["build", "install"], "what came after the broken one is tried");
    assert.deepEqual(steps("version=0\non=0"), []);
    assert.deepEqual(steps(`version=${want - 1}\nbroken=${want}\non=1\nrunning=1`), []);
});

function oldTheme(m, front = "sddm.service") {
    for (const d of ["usr/share/sddm/themes/hoangducdt", "etc/sddm.conf.d", "etc/systemd/system"]) fs.mkdirSync(path.join(m.sys, d), { recursive: true });
    fs.writeFileSync(path.join(m.sys, "etc/sddm.conf.d/hoangducdt.conf"), "[Theme]\nCurrent=hoangducdt\n");
    fs.symlinkSync("/usr/lib/systemd/system/" + front, path.join(m.sys, "etc/systemd/system/display-manager.service"));
}

test("install.sh update: a computer SDDM signs in with Sell's old theme moves to Sell's sign-in screen; another login manager stays", t => {
    let m = loginMachine(t);
    oldTheme(m);
    const r = m.run("--groups", "none");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(m.steps(), ["build", "install", "look", "on"]);
    m = loginMachine(t);
    oldTheme(m, "gdm.service");
    assert.equal(m.run("--groups", "none").status, 0);
    assert.deepEqual(m.steps(), []);
});

test("install.sh update: a move that was cut off between install and on is finished next time; one turned off on purpose is not", t => {
    const want = Number(fs.readFileSync(path.join(root, "login/VERSION"), "utf8"));
    const same = spawnSync("bash", [path.join(root, "scripts/login-build.sh"), "--want"], { encoding: "utf8" }).stdout.trim();
    for (const [marked, off] of [[true, 0], [false, 0], [true, 1]]) {
        const cut = marked && !off;
        const m = loginMachine(t, { status: `version=${want}\ncontent=${same}\non=0\noff=${off}\nlook=0\nrunning=0` }), mark = path.join(m.d, "state/hoangducdt/login-moving");
        oldTheme(m);
        fs.mkdirSync(path.join(m.sys, "usr/lib/hoangducdt"), { recursive: true });
        fs.copyFileSync(m.ctl, path.join(m.sys, "usr/lib/hoangducdt/login-ctl"));
        if (marked) { fs.mkdirSync(path.dirname(mark), { recursive: true }); fs.writeFileSync(mark, ""); }
        assert.equal(m.runWith({ XDG_STATE_HOME: path.join(m.d, "state") }, "--groups", "none").status, 0);
        assert.deepEqual(m.steps(), cut ? ["look", "on"] : []);
        if (!off) assert.ok(!fs.existsSync(mark));
    }
});

test("login-setup.sh: the first look has NumLock when niri or the SDDM screen from before had it", t => {
    const keys = prepare => {
        const m = loginMachine(t), home = path.join(m.d, "cfg");
        fs.mkdirSync(path.join(home, "niri"), { recursive: true });
        fs.writeFileSync(path.join(home, "niri/config.kdl"), "");
        prepare(m, home);
        fs.writeFileSync(path.join(m.d, "bin/sudo"), fs.readFileSync(path.join(m.d, "bin/sudo"), "utf8").replace('exec "$@"', `[ "$2" != look ] || cp "$3/input.txt" '${m.d}/keys'\nexec "$@"`), { mode: 0o755 });
        const r = m.runWith({ XDG_CONFIG_HOME: home }, "--groups", "login");
        assert.equal(r.status, 0, r.stderr);
        return /^numlock=1$/m.test(fs.readFileSync(path.join(m.d, "keys"), "utf8"));
    };
    const put = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    assert.equal(keys(() => {}), false);
    assert.equal(keys((m, h) => put(path.join(h, "niri/cfg/input.kdl"), "input {\n    keyboard {\n        // numlock\n    }\n}\n")), false);
    assert.equal(keys((m, h) => put(path.join(h, "niri/cfg/input.kdl"), "input {\n    keyboard {\n        numlock\n    }\n}\n")), true);
    assert.equal(keys(m => put(path.join(m.sys, "etc/xdg/weston/weston.ini"), "# Written by Hoàng Đức Sell (Settings → Login): NumLock on the login screen. Delete to turn it off.\n[keyboard]\nnumlock-on=true\n")), true);
});

test("outside the tests, the variables made for them point nothing root runs somewhere else", t => {
    const m = loginMachine(t), ctl = path.join(m.sys, "usr/lib/hoangducdt/login-ctl"), seen = path.join(m.d, "seen");
    fs.mkdirSync(path.dirname(ctl), { recursive: true });
    fs.writeFileSync(ctl, `#!/bin/sh\necho used >> '${seen}'\n`, { mode: 0o755 });
    const ask = env => { fs.rmSync(seen, { force: true }); spawnSync("bash", [path.join(root, "scripts/login-setup.sh"), "--check"], { env: { PATH: process.env.PATH, HOME: m.d, SELL_SYSROOT: m.sys, ...env } }); return fs.existsSync(seen); };
    assert.equal(ask({ NODE_TEST_CONTEXT: "child-v8" }), true);
    assert.equal(ask({}), false);
    for (const f of ["login-setup.sh", "install.sh"]) {
        const src = fs.readFileSync(path.join(root, "scripts", f), "utf8"), gate = src.indexOf("|| unset SELL_SYSROOT SELL_LOGIN_ROOT SELL_LOGIN_BUILD SELL_LOGIN_SEALED SELL_LOGIN_TMP");
        assert.ok(gate > 0 && !/\$\{?SELL_(SYSROOT|LOGIN_(ROOT|BUILD|SEALED|TMP))/.test(src.slice(0, gate)), f);
    }
});

test("the sign-in programs use nothing from outside: root may build them", () => {
    assert.doesNotMatch(fs.readFileSync(path.join(root, "login/go.mod"), "utf8"), /^\s*require\b/m);
    assert.ok(!fs.existsSync(path.join(root, "login/go.sum")));
});

test("install.sh: SELL_LOGIN_SCREEN=skip leaves the sign-in screen to the installer that called it", t => {
    const m = loginMachine(t);
    oldTheme(m);
    assert.equal(m.runWith({ SELL_LOGIN_SCREEN: "skip" }, "--groups", "login").status, 0);
    assert.deepEqual(m.steps(), []);
    assert.ok(fs.existsSync(path.join(m.sys, "usr/lib/hoangducdt/login-ctl")), "the helper is there for that installer");
});

test("login-setup.sh: from a folder only root can write, the build never passes through the person's own folders", t => {
    const m = loginMachine(t, { build: `echo "$1" > "$(dirname "$0")/../where"; [ -z "$XDG_RUNTIME_DIR" ] || exit 9` }), tmp = path.join(m.d, "tmp");
    fs.mkdirSync(tmp);
    const r = m.runWith({ SELL_LOGIN_SEALED: "1", SELL_LOGIN_TMP: tmp, XDG_RUNTIME_DIR: "/run/user/x" }, "--groups", "login");
    assert.equal(r.status, 0, r.stderr);
    assert.match(fs.readFileSync(path.join(m.d, "where"), "utf8"), new RegExp("^" + tmp + "/sell-login\\.\\w{6}/login-stage\n$"));
    assert.deepEqual(fs.readdirSync(tmp), [], "nothing is left behind");
});

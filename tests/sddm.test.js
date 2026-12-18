const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const S = require("../lib/sddm.js");

const root = path.join(__dirname, "..");
const themeDir = path.join(root, "sddm/hoangducdt");

function ini(text) {
    const out = {};
    let sec = "";
    for (const l of text.split("\n")) {
        const s = /^\[(.+)\]$/.exec(l.trim());
        if (s) { sec = s[1]; out[sec] = out[sec] || {}; continue; }
        const kv = /^([^#=]+)=(.*)$/.exec(l);
        if (kv && sec) out[sec][kv[1].trim()] = /^".*"$/.test(kv[2]) ? kv[2].slice(1, -1).replace(/\\(.)/g, "$1") : kv[2];
    }
    return out;
}

test("normalize falls back to defaults for unknown values", () => {
    const o = S.normalize({ position: "top", clock: "huge", dim: 3, buttons: { power: false, bogus: true }, background: 5 });
    assert.equal(o.position, "center");
    assert.equal(o.clock, "large");
    assert.equal(o.dim, 0.8);
    assert.equal(o.buttons.power, false);
    assert.equal(o.buttons.reboot, true);
    assert.equal(o.buttons.bogus, undefined);
    assert.equal(o.background, "wallpaper");
    assert.deepEqual(S.normalize(undefined), S.normalize(S.DEFAULTS));
});

test("backgroundSource picks wallpaper / file / none and names the copied file", () => {
    assert.deepEqual(S.backgroundSource({ background: "wallpaper" }, "/w/a b.JPG", "image"), { src: "/w/a b.JPG", kind: "image", name: "background.jpg" });
    assert.deepEqual(S.backgroundSource({ background: "file", file: "/v/x.webm" }, "/w/a.png", "image", "video"), { src: "/v/x.webm", kind: "video", name: "background.webm" });
    assert.deepEqual(S.backgroundSource({ background: "color" }, "/w/a.png", "image"), { src: "", kind: "color", name: "" });
    // no usable file (unknown kind / empty) → solid colour, never a broken path
    // nothing usable → the theme's own default video (shipped in the theme: nothing to copy)
    assert.deepEqual(S.backgroundSource({ background: "wallpaper" }, "", null), { src: "", kind: "video", name: S.DEFAULT_BG });
    assert.deepEqual(S.backgroundSource({ background: "file", file: "/x/readme.txt" }, "", null, null), { src: "", kind: "video", name: S.DEFAULT_BG });
    assert.deepEqual(S.backgroundSource({ background: "default" }, "/w/a.png", "image"), { src: "", kind: "video", name: S.DEFAULT_BG });
    assert.equal(S.normalize({ background: "default" }).background, "default");
    const fs = require("node:fs"), path = require("node:path");
    assert.ok(fs.statSync(path.join(__dirname, "../sddm/hoangducdt", S.DEFAULT_BG)).size > 100000, "default video shipped");
});

test("userConf writes one [General] section the theme reads", () => {
    const txt = S.userConf({ position: "left", clock: "stacked", dim: 0.25, buttons: { session: false, keyboard: true } },
        { kind: "video", name: "background.mp4" },
        { primary: "#aabbcc", onPrimary: "#001122", surface: "#101010", surfaceContainer: "#202020", onSurface: "#eeeeee", onSurfaceVariant: "#cccccc", outline: "#888888", error: "#ff0000" },
        { font: "Inter", language: "en", hour12: true, radius: 18 });
    const c = ini(txt).General;
    assert.equal(c.position, "left");
    assert.equal(c.clock, "stacked");
    assert.equal(c.dim, "0.25");
    assert.equal(c.backgroundType, "video");
    assert.equal(c.background, "background.mp4");
    assert.equal(c.showSession, "false");
    assert.equal(c.showKeyboard, "true");
    assert.equal(c.showPower, "true");
    assert.equal(c.primary, "#aabbcc");
    assert.equal(c.font, "Inter");
    assert.equal(c.language, "en");
    assert.equal(c.hour12, "true");
    assert.equal(c.radius, "18");
});

test("userConf strips newlines/brackets so a value can't inject keys", () => {
    const txt = S.userConf({}, { kind: "color", name: "" }, { primary: "#fff\n[Theme]\nCurrent=x" }, { font: "A\nshowPower=false" });
    const c = ini(txt);
    assert.equal(c.Theme, undefined);
    assert.equal(c.General.showPower, "true");
    assert.equal(c.General.primary, "#fff[Theme]Current=x".replace(/[[\]]/g, ""));
});

test("effectiveTheme follows SDDM's read order (last file wins)", () => {
    const files = [
        { path: "/usr/lib/sddm/sddm.conf.d/default.conf", text: "[Theme]\nCurrent=\n" },
        { path: "/etc/sddm.conf.d/10-material-you.conf", text: "[Theme]\nCurrent=material-you\n[General]\nX=1\n" },
        { path: "/etc/sddm.conf.d/hoangducdt.conf", text: "# c\n[Theme]\nCurrent=hoangducdt\n" }
    ];
    assert.equal(S.effectiveTheme(files), "hoangducdt");
    assert.equal(S.effectiveTheme(files.slice(0, 2)), "material-you");
    assert.equal(S.effectiveTheme(files.slice(0, 1)), "");
    // a Current= under another section doesn't count
    assert.equal(S.effectiveTheme([{ path: "a", text: "[General]\nCurrent=nope\n" }]), "");
});

test("parseStatus reads the script's status dump", () => {
    const out = "file\t/etc/sddm.conf.d/10-material-you.conf\n[Theme]\nCurrent=material-you\nfile\t/etc/sddm.conf.d/hoangducdt.conf\n[Theme]\nCurrent=hoangducdt\nflag\tinstalled\nflag\tvkb\n";
    const s = S.parseStatus(out);
    assert.equal(s.current, "hoangducdt");
    assert.equal(s.installed, true);
    assert.equal(s.ours, true);
    assert.equal(s.vkb, true);
    const s2 = S.parseStatus("file\t/etc/sddm.conf.d/10-m.conf\n[Theme]\nCurrent=m\n");
    assert.deepEqual([s2.current, s2.installed, s2.ours, s2.vkb], ["m", false, false, false]);
});

test("theme files exist and metadata points at Main.qml + theme.conf", () => {
    for (const f of ["Main.qml", "theme.conf", "metadata.desktop", "strings.js", "VideoBg.qml", "VirtualKeyboard.qml"])
        assert.ok(fs.existsSync(path.join(themeDir, f)), f);
    const md = ini(fs.readFileSync(path.join(themeDir, "metadata.desktop"), "utf8")).SddmGreeterTheme;
    assert.equal(md.MainScript, "Main.qml");
    assert.equal(md.ConfigFile, "theme.conf");
    assert.equal(md.QtVersion, "6");
    // every key userConf writes has a default in theme.conf (the greeter must work without .user)
    const defs = ini(fs.readFileSync(path.join(themeDir, "theme.conf"), "utf8")).General;
    for (const k of Object.keys(ini(S.userConf({}, { kind: "color", name: "" }, {}, {})).General))
        assert.ok(k in defs, "theme.conf lacks " + k);
});

test("greeter strings cover vi/en/zh", () => {
    const src = fs.readFileSync(path.join(themeDir, "strings.js"), "utf8");
    const T = new Function(src.replace(/^\.pragma.*$/m, "") + "; return STRINGS;")();
    const keys = Object.keys(T.vi);
    assert.ok(keys.length > 5);
    for (const l of ["en", "zh"]) assert.deepEqual(Object.keys(T[l]).sort(), keys.slice().sort(), l);
    // every tr("key") used in the theme exists
    for (const f of ["Main.qml"]) {
        const q = fs.readFileSync(path.join(themeDir, f), "utf8");
        for (const m of q.matchAll(/\btr\("(\w+)"\)/g)) assert.ok(keys.includes(m[1]), f + ": " + m[1]);
    }
});

// scripts/sddm-install.sh against an isolated tree (SDDM_THEMES_DIR / SDDM_CONF_DIR overrides)
test("sddm-install.sh stage → install → status → restore", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sddm-"));
    const themes = path.join(tmp, "themes"), conf = path.join(tmp, "conf.d"), stage = path.join(tmp, "stage", "hoangducdt");
    fs.mkdirSync(themes); fs.mkdirSync(conf);
    fs.mkdirSync(path.join(themes, "material-you"));
    fs.writeFileSync(path.join(conf, "10-material-you.conf"), "[Theme]\nCurrent=material-you\n");
    const bg = path.join(tmp, "my wall.png");
    fs.writeFileSync(bg, "PNG");
    const env = { ...process.env, SDDM_THEMES_DIR: themes, SDDM_CONF_DIR: conf, SDDM_MAIN_CONF: path.join(tmp, "sddm.conf"), SDDM_LIB_CONF_DIR: path.join(tmp, "nolib") };
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), ...a], { encoding: "utf8", env });
    try {
        let r = run("stage", stage, "[General]\nposition=left\n", bg, "background.png");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(fs.existsSync(path.join(stage, "Main.qml")));
        assert.equal(fs.readFileSync(path.join(stage, "theme.conf.user"), "utf8"), "[General]\nposition=left\n");
        assert.equal(fs.readFileSync(path.join(stage, "background.png"), "utf8"), "PNG");

        r = run("status");
        assert.equal(S.parseStatus(r.stdout).current, "material-you");

        r = run("install", stage, "0");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(fs.existsSync(path.join(themes, "hoangducdt", "Main.qml")));
        assert.ok(fs.existsSync(path.join(themes, "material-you")), "other themes untouched");
        assert.equal(fs.readFileSync(path.join(conf, "10-material-you.conf"), "utf8"), "[Theme]\nCurrent=material-you\n");
        const st = S.parseStatus(run("status").stdout);
        assert.deepEqual([st.current, st.installed, st.ours], ["hoangducdt", true, true]);
        let sys = ini(fs.readFileSync(path.join(conf, "hoangducdt.conf"), "utf8"));
        assert.equal(sys.Theme.Current, "hoangducdt");
        assert.equal(sys.General, undefined, "input method only for the virtual keyboard");
        assert.equal(run("install", stage, "1").status, 0);
        sys = ini(fs.readFileSync(path.join(conf, "hoangducdt.conf"), "utf8"));
        assert.equal(sys.General.InputMethod, "qtvirtualkeyboard");

        // re-stage without a background drops the old copy
        r = run("stage", stage, "[General]\n", "", "");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.existsSync(path.join(stage, "background.png")));

        // install refuses a symlinked stage dir (the copy would point into an unreadable home)
        const link = path.join(tmp, "link", "hoangducdt");
        fs.mkdirSync(path.dirname(link)); fs.symlinkSync(stage, link);
        assert.notEqual(run("install", link, "0").status, 0);
        // install refuses a directory that isn't a staged theme
        r = run("install", tmp, "0");
        assert.notEqual(r.status, 0);
        // 4.7.3: anything but files and folders (a FIFO here; a link swapped in after a check) is
        // refused on the root-owned copy, and nothing of it is installed
        r = run("restore"); assert.equal(r.status, 0, r.stderr);
        assert.equal(run("stage", stage, "[General]\n", "", "").status, 0);
        spawnSync("mkfifo", [path.join(stage, "pipe")]);
        r = run("install", stage, "0");
        assert.notEqual(r.status, 0);
        assert.ok(!fs.existsSync(path.join(themes, "hoangducdt")));
        assert.ok(!fs.existsSync(path.join(themes, ".hoangducdt.new")));
        fs.rmSync(path.join(stage, "pipe"));
        const src = fs.readFileSync(path.join(root, "scripts/sddm-install.sh"), "utf8");
        const inst = src.slice(src.indexOf("install)"), src.indexOf("restore)"));
        assert.ok(inst.indexOf('cp -rP') < inst.indexOf('find "$tmp"'), "checks run on the copy, after it is made");

        r = run("restore");
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.existsSync(path.join(conf, "hoangducdt.conf")));
        assert.ok(!fs.existsSync(path.join(themes, "hoangducdt")));
        assert.equal(S.parseStatus(run("status").stdout).current, "material-you");
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("config defaults match lib/sddm.js DEFAULTS", () => {
    const D = require("../lib/defaults.js");
    assert.deepEqual((D.DEFAULTS || D).sddm, S.DEFAULTS);
});

test("greeter hour text: 12-hour clock really is 12-hour", () => {
    const src = fs.readFileSync(path.join(themeDir, "strings.js"), "utf8");
    const G = new Function(src.replace(/^\.pragma.*$/m, "") + "; return { hourText };")();
    assert.equal(G.hourText(16, true), "4");
    assert.equal(G.hourText(0, true), "12");
    assert.equal(G.hourText(12, true), "12");
    assert.equal(G.hourText(7, false), "07");
    assert.equal(G.hourText(16, false), "16");
});

test("userConf quotes values so Qt reads ',' ';' '\\' '\"' as one string", () => {
    const txt = S.userConf({}, { kind: "color", name: "" }, {}, { font: 'Noto Sans, Sans; x "y" \\z' });
    assert.match(txt, /^font="Noto Sans, Sans; x \\"y\\" \\\\z"$/m);
});

test("parseStatus names the file that decides the theme", () => {
    const s = S.parseStatus("file\t/etc/sddm.conf.d/hoangducdt.conf\n[Theme]\nCurrent=hoangducdt\nfile\t/etc/sddm.conf.d/kde_settings.conf\n[Theme]\nCurrent=breeze\n");
    assert.equal(s.current, "breeze");
    assert.equal(s.winner, "/etc/sddm.conf.d/kde_settings.conf");
    assert.equal(S.parseStatus("").winner, "");
});

test("resultOf maps script/pkexec exit codes", () => {
    assert.deepEqual(S.resultOf("install", 0), { kind: "installed", ok: true });
    assert.deepEqual(S.resultOf("restore", 0), { kind: "restored", ok: true });
    assert.deepEqual(S.resultOf("install", 126), { kind: "cancelled", ok: false });
    assert.deepEqual(S.resultOf("install", 127), { kind: "denied", ok: false });   // not authorized / no agent
    assert.deepEqual(S.resultOf("stage", 1), { kind: "error", ok: false });
    assert.deepEqual(S.resultOf("install", -1), { kind: "error", ok: false });     // failed to start
});

test("stage: a font only in the user's home is copied into the theme (the greeter runs as sddm)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sddmfont-"));
    try {
        const home = path.join(tmp, "home"), fontDir = path.join(home, ".local/share/fonts");
        fs.mkdirSync(fontDir, { recursive: true });
        fs.writeFileSync(path.join(fontDir, "My Font.otf"), "font");
        const fake = path.join(tmp, "fcmatch");
        // %{family}: "Mine" is installed (in ~), anything else falls back to the same home font
        fs.writeFileSync(fake, `#!/bin/sh\ncase "$*" in *family*Mine*) echo "Mine";; *family*) echo "Mine";; *Mine*|*Ghost*) echo "${fontDir}/My Font.otf";; *) echo /usr/share/fonts/x.ttf;; esac\n`, { mode: 0o755 });
        const run = (font, dir) => spawnSync("bash", [path.join(__dirname, "../scripts/sddm-install.sh"), "stage", dir, `[General]\nfont="${font}"\n`, "", ""],
            { encoding: "utf8", env: { ...process.env, HOME: home, SDDM_FC_MATCH: fake } });
        const d1 = path.join(tmp, "a", "hoangducdt");
        let r = run("Mine", d1);
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(path.join(d1, "font.otf"), "utf8"), "font");
        assert.match(fs.readFileSync(path.join(d1, "theme.conf.user"), "utf8"), /^fontFile="font\.otf"$/m);
        const d2 = path.join(tmp, "b", "hoangducdt");
        r = run("System Sans", d2);
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.readdirSync(d2).some(f => f.startsWith("font.")));
        assert.ok(!/fontFile/.test(fs.readFileSync(path.join(d2, "theme.conf.user"), "utf8")));
        // a family that isn't installed: fc-match's fallback (a home font) is not shipped
        const d3 = path.join(tmp, "c", "hoangducdt");
        r = run("Ghost", d3);
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!fs.readdirSync(d3).some(f => f.startsWith("font.")));
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("SDDM theme defaults are the shell's default dark palette (one look before the first login)", () => {
    const P = require("../lib/palette.js"), d = P.DEFAULT_DARK;
    const conf = require("node:fs").readFileSync(require("node:path").join(__dirname, "../sddm/hoangducdt/theme.conf"), "utf8");
    const get = k => (conf.match(new RegExp("^" + k + "=(#[0-9a-fA-F]{6})", "m")) || [])[1];
    for (const [k, role] of [["primary", "m3primary"], ["onPrimary", "m3onPrimary"], ["surface", "m3surface"], ["surfaceContainer", "m3surfaceContainer"],
                              ["onSurface", "m3onSurface"], ["onSurfaceVariant", "m3onSurfaceVariant"], ["outline", "m3outline"], ["error", "m3error"]])
        assert.equal(get(k), d[role], k);
    // Main.qml's own fallbacks (no theme.conf) too
    const main = require("node:fs").readFileSync(require("node:path").join(__dirname, "../sddm/hoangducdt/Main.qml"), "utf8");
    for (const [k, role] of [["primary", "m3primary"], ["surface", "m3surface"], ["onSurface", "m3onSurface"], ["outline", "m3outline"]])
        assert.match(main, new RegExp('cfg\\("' + k + '", "' + d[role] + '"\\)'), "Main.qml " + k);
});

test("sddm-install.sh install refuses a stage with a symlink inside (the greeter would run a file the user can still change) (audit R2#5)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sddm-l-"));
    const themes = path.join(tmp, "themes"), conf = path.join(tmp, "conf.d"), stage = path.join(tmp, "stage", "hoangducdt");
    fs.mkdirSync(themes); fs.mkdirSync(conf);
    const env = { ...process.env, SDDM_THEMES_DIR: themes, SDDM_CONF_DIR: conf, SDDM_MAIN_CONF: path.join(tmp, "sddm.conf"), SDDM_LIB_CONF_DIR: path.join(tmp, "nolib") };
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), ...a], { encoding: "utf8", env });
    try {
        assert.equal(run("stage", stage, "[General]\n", "", "").status, 0);
        const evil = path.join(tmp, "evil.qml"); fs.writeFileSync(evil, "x");
        fs.rmSync(path.join(stage, "Main.qml")); fs.symlinkSync(evil, path.join(stage, "Main.qml"));
        const r = run("install", stage, "0");
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /symlink/);
        assert.ok(!fs.existsSync(path.join(themes, "hoangducdt")));
    } finally { fs.rmSync(tmp, { recursive: true }); }
});

test("privileged steps run root-owned helpers through their own polkit action, never `pkexec bash <a file in the user's home>` (audit R2#4)", () => {
    for (const f of ["services/LoginTheme.qml", "services/BootSplash.qml"]) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        assert.doesNotMatch(src, /"pkexec", "bash"/, f);
    }
    const pol = fs.readFileSync(path.join(root, "packages/polkit/org.hoangducdt.sell.policy"), "utf8");
    assert.match(pol, /org\.freedesktop\.policykit\.exec\.path">\/usr\/lib\/hoangducdt\/sddm-install</);
    assert.match(pol, /org\.freedesktop\.policykit\.exec\.path">\/usr\/lib\/hoangducdt\/plymouth-video</);
    assert.match(fs.readFileSync(path.join(root, "scripts/install.sh"), "utf8"), /"scripts\/sddm-install\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/sddm-install:755"/);
});

test("preview: ✕ / Esc close the greeter — the theme logs a marker (sddm-greeter connects nothing to Qt.quit()) and sddm-install.sh preview ends it", () => {
    const main = fs.readFileSync(path.join(root, "sddm/hoangducdt/Main.qml"), "utf8");
    assert.doesNotMatch(main, /Qt\.quit\(\)/, "Qt.quit() does nothing in sddm-greeter");
    assert.match(main, /console\.log\("sell-preview: close"\)/);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sddm-p-"));
    const bin = path.join(tmp, "bin"), stage = path.join(tmp, "stage", "hoangducdt");
    fs.mkdirSync(bin);
    // a greeter that would run for 30 s; a journal that logs the marker after 0.3 s and then keeps following
    fs.writeFileSync(path.join(bin, "sddm-greeter-qt6"), "#!/bin/sh\nexec sleep 30\n", { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "journalctl"), "#!/bin/sh\nsleep 0.3; echo 'sell-preview: close'; exec sleep 30\n", { mode: 0o755 });
    const env = { ...process.env, PATH: bin + ":" + process.env.PATH };
    try {
        assert.equal(spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), "stage", stage, "[General]\n", "", ""], { encoding: "utf8", env }).status, 0);
        const t0 = Date.now();
        const r = spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), "preview", stage], { encoding: "utf8", env, timeout: 10000 });
        assert.ok(Date.now() - t0 < 5000, "preview still running after the marker (" + (Date.now() - t0) + " ms) " + r.stderr);
        // nothing left behind (the journal follower included)
        const left = spawnSync("pgrep", ["-f", bin], { encoding: "utf8" }).stdout.trim();
        assert.equal(left, "", "left running: " + left);
    } finally { spawnSync("pkill", ["-f", bin]); fs.rmSync(tmp, { recursive: true }); }
});

test("Settings steps under the windows while the login preview runs (it covered the greeter and its ✕ on its screen), as for a file dialog", () => {
    const lt = fs.readFileSync(path.join(root, "services/LoginTheme.qml"), "utf8");
    assert.match(lt, /readonly property bool previewing: greeter\.running/);
    const sw = fs.readFileSync(path.join(root, "modules/settings/SettingsWindow.qml"), "utf8");
    assert.match(sw, /readonly property bool yielded: FilePicker\.busy \|\| LoginTheme\.previewing/);
    assert.match(sw, /WlrLayershell\.layer: win\.yielded \? WlrLayer\.Bottom/);
    assert.match(sw, /keyboardFocus: open && !win\.yielded/);
    assert.match(sw, /enabled: win\.open && !win\.yielded/);
});

// The login screen drew its own rough copies of the desktop widgets: digital / rolling clocks fell back to
// "large", the card, the date under the clock, its format and the desk palette were ignored — what Settings
// → Login showed on the lock screen never reached SDDM (2026-12-15, reported by the user). It now draws the
// same styles and options as modules/widgets/WidgetBody.qml, with the same palette.
test("login screen: every desktop clock style and widget option the lock screen draws reaches SDDM", () => {
    const fs = require("node:fs"), path = require("node:path");
    const main = fs.readFileSync(path.join(__dirname, "../sddm/hoangducdt/Main.qml"), "utf8");
    const W = require("../lib/widgets.js");
    for (const c of W.TYPES.clock.schema.find(f => f.key === "style").choices)
        assert.match(main, new RegExp(`st === "${c.value}"`), "clock style " + c.value);
    assert.doesNotMatch(main, /digital: "large"/, "no style mapped onto another");
    for (const k of ["showDate", "dateFormat", "seconds", "card", "nav", "weekdays", "otherMonths"])
        assert.match(main, new RegExp(`\\.${k}\\b`), "option " + k);
    // the colours: the shell's and the desk palette (text straight on the background in light mode)
    for (const k of ["secondary", "tertiary", "deskPrimary", "deskSecondary", "deskTertiary", "deskOnSurface", "deskOnSurfaceVariant", "deskOutline"])
        assert.ok(S.COLOR_KEYS.includes(k), "colour " + k);
    const conf = S.userConf({}, null, {}, { radiusLarge: 24, fontSmall: 12, fontLarger: 18, light: true });
    for (const k of ["radiusLarge=\"24\"", "fontSmall=\"12\"", "fontLarger=\"18\"", "light=\"true\""]) assert.ok(conf.includes(k), k);
    const lt = fs.readFileSync(path.join(__dirname, "../services/LoginTheme.qml"), "utf8");
    assert.match(lt, /deskPrimary: _hex\(d\.m3primary\)/);
    assert.match(lt, /radiusLarge: Theme\.rounding\.large/);
});

test("stage: the LCD clock's segment geometry ships with the theme (the greeter can't read lib/)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sddmseg-"));
    try {
        const d = path.join(tmp, "hoangducdt");
        const r = spawnSync("bash", [path.join(__dirname, "../scripts/sddm-install.sh"), "stage", d, "[General]\n", "", ""], { encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(path.join(d, "segments.js"), "utf8"), fs.readFileSync(path.join(__dirname, "../lib/segments.js"), "utf8"));
        assert.equal(fs.readFileSync(path.join(d, "datefmt.js"), "utf8"), fs.readFileSync(path.join(__dirname, "../lib/datefmt.js"), "utf8"));
        assert.ok(fs.existsSync(path.join(d, "LcdClock.qml")));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// Settings → Login changes reach the login screen only through Apply (root): the page now says when the
// installed theme no longer matches the settings (2026-12-15: "whatever I change, it stays the same")
test("pending: the installed theme.conf.user differs from what Apply would write", () => {
    const want = S.userConf({ dim: 0.5 }, { kind: "color", name: "" }, { primary: "#112233" }, { layout: "abc", font: "Inter" });
    const out = "file\t/etc/sddm.conf.d/hoangducdt.conf\n[Theme]\nCurrent=hoangducdt\n\nflag\tinstalled\ninstalledconf\n" + want + "fontFile=\"font.otf\"\n";
    const s = S.parseStatus(out);
    assert.equal(s.current, "hoangducdt");
    assert.equal(S.pending(s.installedConf, want), false, "the same settings (+ the font copied in) → nothing pending");
    assert.equal(S.pending(s.installedConf, want.replace('layout="abc"', 'layout="xyz"')), true);
    assert.equal(S.pending(s.installedConf, want.replace('preview="false"', 'preview="true"')), false, "preview is not a setting");
    assert.equal(S.pending("", want), false, "nothing installed → nothing to say");
    const page = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/settings/pages/LoginPage.qml"), "utf8");
    assert.match(page, /LoginTheme\.pending/);
    const sh = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/sddm-install.sh"), "utf8");
    assert.match(sh, /installedconf/);
});

// The login screen runs in weston (kiosk), which reads none of niri's settings: niri's numlock left the
// password field needing NumLock pressed first. The theme carries numlock=; install turns weston's
// [keyboard] numlock-on on from it (weston searches /etc/xdg/weston/weston.ini; it said "Starting with
// no config file" before). A weston.ini that isn't ours is never touched; off / restore remove ours.
test("sddm-install.sh install: numlock=true in the theme → weston numlock-on; false / restore remove it; a foreign weston.ini untouched", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hd-sddm-num-"));
    const themes = path.join(tmp, "themes"), conf = path.join(tmp, "conf.d"), stage = path.join(tmp, "stage", "hoangducdt");
    const wini = path.join(tmp, "xdg", "weston", "weston.ini");
    const env = { ...process.env, SDDM_THEMES_DIR: themes, SDDM_CONF_DIR: conf, SDDM_MAIN_CONF: path.join(tmp, "sddm.conf"),
                  SDDM_LIB_CONF_DIR: path.join(tmp, "nolib"), SDDM_WESTON_INI: wini };
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/sddm-install.sh"), ...a], { encoding: "utf8", env });
    try {
        assert.equal(run("stage", stage, "[General]\nnumlock=true\n", "", "").status, 0);
        let r = run("install", stage, "0"); assert.equal(r.status, 0, r.stderr);
        assert.equal(ini(fs.readFileSync(wini, "utf8")).keyboard["numlock-on"], "true");
        assert.equal(run("stage", stage, "[General]\nnumlock=false\n", "", "").status, 0);
        r = run("install", stage, "0"); assert.equal(r.status, 0, r.stderr);
        assert.throws(() => fs.readFileSync(wini), { code: "ENOENT" }, "off: weston's default (off), our file gone");
        assert.equal(run("stage", stage, "[General]\nnumlock=true\n", "", "").status, 0);
        assert.equal(run("install", stage, "0").status, 0);
        assert.equal(run("restore").status, 0);
        assert.throws(() => fs.readFileSync(wini), { code: "ENOENT" }, "restore takes it away");
        fs.writeFileSync(wini, "[core]\nidle-time=0\n");
        r = run("install", stage, "0"); assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(wini, "utf8"), "[core]\nidle-time=0\n", "someone else's weston.ini stays as it is");
        assert.equal(run("restore").status, 0);
        assert.equal(fs.readFileSync(wini, "utf8"), "[core]\nidle-time=0\n");
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
test("userConf carries numlock (the login screen follows niri's numlock; a change shows as not applied yet)", () => {
    assert.equal(ini(S.userConf({}, null, {}, { numlock: true })).General.numlock, "true");
    assert.equal(ini(S.userConf({}, null, {}, {})).General.numlock, "false");
    assert.equal(S.pending(S.userConf({}, null, {}, { numlock: false }), S.userConf({}, null, {}, { numlock: true })), true);
});

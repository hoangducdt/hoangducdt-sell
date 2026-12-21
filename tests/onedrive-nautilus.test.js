// 6.159.8.3: Sell's OneDrive in Nautilus (onedrive/integrations/nautilus/sell_onedrive.py) — the pure part,
// run in python3 without Nautilus: state → emblem, what the menu offers, the words in the shell's language.
const test = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const MOD = path.join(__dirname, "..", "onedrive", "integrations", "nautilus", "sell_onedrive.py");
const hasPython = spawnSync("python3", ["-c", "1"]).status === 0;

function py(code) {
    const src = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("m", ${JSON.stringify(MOD)})
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
${code}`;
    const r = spawnSync("python3", ["-I", "-B", "-c", src], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: os.tmpdir() } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
}

// (a folder too, as OneDrive's own: the daemon gives it what its contents add up to — 6.159.11.1)
test("emblem: conflict / syncing / always kept first; then on this device or in the cloud — files and folders", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps([m.emblem(s, d) for s, d in [("conflict", False), ("dirty", True), ("local", False), ("pinned", True),
        ("pinned", False), ("online", True), ("available", False), ("online", False), ("partial", False), ("weird", False),
        ("available", True), ("conflict", True)]]))`);
    assert.deepEqual(out, ["sell-onedrive-conflict", "sell-onedrive-syncing", "sell-onedrive-syncing", "sell-onedrive-pinned",
        "sell-onedrive-pinned", "sell-onedrive-online", "sell-onedrive-available", "sell-onedrive-online", "sell-onedrive-online", "",
        "sell-onedrive-available", "sell-onedrive-conflict"]);
});

test("menu: pin unless all are kept (then unpin); free unless all are only in the cloud; share / web for one item; nothing off the mount", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps([m.menu(x) for x in [
        [("online", False, False)],
        [("available", False, False)],
        [("pinned", True, False), ("pinned", True, True)],
        [("pinned", True, False), ("online", False, False)],
        [("online", False, True)],
        [("online", False, False), None],
        [],
        [("local", False, False)],
        [("dirty", False, False)]]]))`);
    // one item in the cloud: also Share (copy a link) and View online, as in OneDrive's own menu; not
    // for something made here and not uploaded yet ("local")
    // (a file — not a folder — also Version history)
    assert.deepEqual(out, [["pin", "share", "web", "versions"], ["pin", "free", "share", "web", "versions"], ["unpin", "free"], ["pin", "free"],
        ["pin", "free", "share", "web"], [], [], ["pin", "free"], ["pin", "free", "share", "web", "versions"]]);
});

test("language: the shell's appearance.language, vi when missing, broken or unknown; every language has every word", { skip: !hasPython }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "od-naut-"));
    const cfg = (o) => { const p = path.join(dir, Math.random() + ".json"); fs.writeFileSync(p, typeof o === "string" ? o : JSON.stringify(o)); return p; };
    const paths = [cfg({ appearance: { language: "zh" } }), cfg({ appearance: { language: "fr" } }), cfg("{"), path.join(dir, "none.json"), cfg({ appearance: null })];
    const out = py(`print(json.dumps([m.language(p) for p in ${JSON.stringify(paths)}] + [sorted(m.WORDS[l]) == sorted(m.WORDS["vi"]) for l in m.WORDS]))`);
    assert.deepEqual(out, ["zh", "vi", "vi", "vi", "vi", true, true, true]);
    fs.rmSync(dir, { recursive: true, force: true });
});

test("ask / answer: one JSON line each way with the daemon; its result, None when refused or broken", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps([json.loads(m.ask("share", "/x/a b")), m.ask("web", "/y").endswith(b"\\n"),
        m.answer('{"ok":true,"result":{"url":"u"}}'), m.answer('{"ok":false,"error":"x"}'), m.answer("{"), m.answer(None), m.answer("[1]")]))`);
    assert.deepEqual(out, [{ cmd: "share", path: "/x/a b" }, true, { url: "u" }, null, null, null, null]);
});

test("Share: a submenu — a view-only link and a link that can edit, as OneDrive's own; every language has both", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps([m.SHARE, [all(k in m.WORDS[l] for k in ["share", "shareView", "shareEdit", "copiedEditBody"]) for l in m.WORDS]]))`);
    assert.deepEqual(out, [{ shareView: "share", shareEdit: "shareEdit" }, [true, true, true]]);
});

test("Version history: one row a version, newest first — when (local time), size and who; the first is the file now (no Restore); the request carries the version", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps([m.version_rows({"versions": [
        {"id": "3.0", "at": "2026-12-19T08:00:00Z", "size": 3 << 20, "by": "Đức"},
        {"id": "2.0", "at": "2026-12-18T07:30:00Z", "size": 20, "by": ""}]}, "vi", 7 * 3600),
        m.version_rows(None, "vi"), json.loads(m.ask("restoreVersion", "/a", "2.0")),
        [all(k in m.WORDS[l] for k in ["versions", "current", "open", "restore", "restored", "noVersions"]) for l in m.WORDS]]))`);
    assert.deepEqual(out, [[
        { id: "3.0", when: "19/12/2026 15:00", detail: "3.0 MiB · Đức", current: true },
        { id: "2.0", when: "18/12/2026 14:30", detail: "20 B", current: false }],
        [], { cmd: "restoreVersion", path: "/a", version: "2.0" }, [true, true, true]]);
});

// audit 6.159.10 P5-4: Nautilus asked each emblem on its main thread — a folder's state adds up all it
// holds: a folder of 78 000 files listed in ~18 s, the window frozen. It is read asynchronously now (GIO's
// own threads: a Python thread never ran inside Nautilus — the first folder waited for ever).
test("info_later: the read does not hold the caller; the answer comes when the read ends; nothing off the mount", { skip: !hasPython }, () => {
    const out = py(`pending = []
got = []
m.info_later("/x", got.append, lambda p, cb: pending.append(cb))
before = list(got)
pending[0]("online", "1", True)
m.info_later("/y", got.append, lambda p, cb: cb(None, None, False))
print(json.dumps([before, got, m.ATTRS]))`);
    assert.deepEqual(out, [[], [["online", true, true], null], "xattr::sell.state,xattr::sell.pinned,standard::type"]);
});

// audit 6.159.10 UX-15: Nautilus wrote "KB" where Settings writes "KiB" (both count by 1024), and the version
// dates dd/MM/yyyy in every language — one unit, the date as the language writes it
test("sizes in KiB / MiB as Settings; version dates by language", { skip: !hasPython }, () => {
    const out = py(`v = {"versions": [{"id": "1.0", "at": "2026-12-19T08:00:00Z", "size": 1536, "by": ""}]}
print(json.dumps([m._size(20), m._size(1536), m._size(3 << 20), m._size(5 << 30),
    [m.version_rows(v, l, 0)[0]["when"] for l in ("vi", "en", "zh")]]))`);
    assert.deepEqual(out, ["20 B", "1.5 KiB", "3.0 MiB", "5.0 GiB", ["19/12/2026 08:00", "12/19/2026 08:00", "2026-12-19 08:00"]]);
});

// audit 6.159.10 UX-17: Version history said nothing for up to 60 s; a pin / free that failed said nothing
// (apply swallowed every error, a refusal of the daemon was taken as done); notices came from a bare
// "OneDrive" where the shell's own OneDrive notices come from the shell's name
test("loading, what did not get done, the shell's app name", { skip: !hasPython }, () => {
    const appJs = fs.readFileSync(path.join(__dirname, "..", "lib", "proc.js"), "utf8").match(/const APP = "([^"]+)"/)[1];
    const out = py(`print(json.dumps([m.APP,
    [all(k in m.WORDS[l] for k in ["loading", "pinFailed", "unpinFailed", "freeFailed"]) for l in m.WORDS],
    m.failed_notice("free", ["/m/a.txt", "/m/b/c.png"], "vi"),
    m.failed_notice("pin", ["/m/1", "/m/2", "/m/3", "/m/4"], "en"),
    m.failed_notice("free", [], "vi"),
    m.apply("pin", ["/nonexistent/sell-onedrive-test"])]))`);
    assert.deepEqual(out, [appJs, [true, true, true],
        ["Chưa giải phóng được 2 mục", "a.txt, c.png"],
        ["Couldn't always keep 4 items on this device", "1, 2, 3, …"],
        null,
        ["/nonexistent/sell-onedrive-test"]]);
});

// 6.160.5: two daemons, one a drive: a command goes to the one that has the file
test("account: a path under the Google Drive mount goes to its daemon, any other to OneDrive's", { skip: !hasPython }, () => {
    const out = py(`mounts = "sell-onedrive /d/OneDrive fuse.onedrive rw 0 0\\nsell-gdrive /d/My\\\\040Drive fuse.gdrive rw 0 0\\n"
print(json.dumps([m.account(p, mounts) for p in ["/d/My Drive/a", "/d/My Drive", "/d/My Drive 2/a", "/d/OneDrive/a"]] + [m.socket_path("/x").endswith("/hoangducdt/onedrive.sock")]))`);
    assert.deepEqual(out, ["gdrive", "gdrive", "onedrive", "onedrive", true]);
});

test("audit 6.160.8 R1-15: a version's author is shown without direction overrides or control characters", { skip: !hasPython }, () => {
    const out = py(`print(json.dumps(m.version_rows({"versions": [{"id": "1", "at": "2026-01-02T03:04:05Z", "size": 1, "by": "Eve\\u202egpj.exe\\x07"}]}, "en", 0)[0]["detail"]))`);
    assert.ok(!/[\u202e\u0007]/.test(out), out);
    assert.match(out, /Evegpj\.exe$/);
});

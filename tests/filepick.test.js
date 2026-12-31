const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/filepick.js");
const FB = require("../lib/filebrowser.js");

const ask = o => JSON.stringify(Object.assign({ mode: "open" }, o));

test("request: a chooser request is read with safe defaults, anything else is no request", () => {
    const r = P.request(ask({ title: "Chọn ảnh", multiple: true, folder: "/home/u/%E1%BA%A2nh", filters: [{ name: "Ảnh", rules: [[0, "*.png"], [1, "image/jpeg"]] }], filter: 0 }));
    assert.equal(r.mode, "open");
    assert.equal(r.title, "Chọn ảnh");
    assert.equal(r.multiple, true);
    assert.equal(r.directory, false);
    assert.equal(r.folder, "/home/u/%E1%BA%A2nh");
    assert.equal(r.filters.length, 1);
    assert.equal(r.filter, 0);
    assert.equal(P.request(ask({ folder: "relative", filter: 5, filters: [] })).folder, "");
    assert.equal(P.request(ask({ filter: 5, filters: [] })).filter, -1);
    assert.equal(P.request(ask({ filters: [{ name: "A", rules: [[0, "*.a"]] }] })).filter, 0);
    assert.equal(P.request(""), null);
    assert.equal(P.request("{"), null);
    assert.equal(P.request(JSON.stringify({ mode: "delete" })), null);
    assert.deepEqual(P.request(ask({ mode: "saveFiles", files: ["a.txt", "../x", "b%2Fc", "ok%20d"] })).files, ["a.txt", "ok%20d"]);
});

test("heading and acceptLabel: the app's own words win, an underscore mnemonic is dropped", () => {
    assert.equal(P.heading(P.request(ask({}))), "Mở tệp");
    assert.equal(P.heading(P.request(ask({ directory: true }))), "Chọn thư mục");
    assert.equal(P.heading(P.request(ask({ mode: "save" }))), "Lưu tệp");
    assert.equal(P.heading(P.request(ask({ mode: "saveFiles" }))), "Chọn thư mục để lưu");
    assert.equal(P.heading(P.request(ask({ title: "Nhập" }))), "Nhập");
    assert.equal(P.acceptLabel(P.request(ask({ label: "_Import" }))), "Import");
    assert.equal(P.acceptLabel(P.request(ask({ label: "Rock__n" }))), "Rock_n");
    assert.equal(P.acceptLabel(P.request(ask({}))), "Mở");
    assert.equal(P.acceptLabel(P.request(ask({ directory: true }))), "Chọn");
    assert.equal(P.acceptLabel(P.request(ask({ mode: "save" }))), "Lưu");
});

test("shows: folders always, files by glob (any case) or MIME (with type/*); folder choosers list folders only", () => {
    const req = P.request(ask({ filters: [{ name: "Ảnh", rules: [[0, "*.png"], [1, "image/jpeg"], [1, "text/*"]] }, { name: "Tất cả", rules: [[0, "*"]] }] }));
    const f = req.filters[0];
    assert.equal(P.shows({ n: "Dir", d: true }, f, req), true);
    assert.equal(P.shows({ n: "A.PNG", m: "image/png" }, f, req), true);
    assert.equal(P.shows({ n: "a.jpg", m: "image/jpeg" }, f, req), true);
    assert.equal(P.shows({ n: "notes", m: "text/plain" }, f, req), true);
    assert.equal(P.shows({ n: "a.gif", m: "image/gif" }, f, req), false);
    assert.equal(P.shows({ n: "a.gif", m: "image/gif" }, req.filters[1], req), true);
    assert.equal(P.shows({ n: "a.gif" }, null, req), true);
    assert.equal(P.shows({ n: "a.JPG", m: "" }, { rules: [[0, "*.[jJ][pP][gG]"]] }, req), true);
    assert.equal(P.shows({ n: "a.png", m: "" }, { rules: [[0, "*.[!p]ng"]] }, req), false);
    assert.equal(P.shows({ n: "a.(1)", m: "" }, { rules: [[0, "*.(?)"]] }, req), true);
    assert.equal(P.shows({ n: "a[", m: "" }, { rules: [[0, "a["]] }, req), true);
    assert.equal(P.shows({ n: "a.txt", m: "text/plain" }, null, P.request(ask({ directory: true }))), false);
});

test("chosen: what Open hands back — files, or folders in a folder chooser (the open folder when none is picked); one unless multiple", () => {
    const list = [{ p: "/h/a.txt" }, { p: "/h/d", d: true }, { p: "/h/b.txt" }];
    assert.deepEqual(P.chosen(P.request(ask({})), list, "/h"), ["/h/a.txt"]);
    assert.deepEqual(P.chosen(P.request(ask({ multiple: true })), list, "/h"), ["/h/a.txt", "/h/b.txt"]);
    assert.deepEqual(P.chosen(P.request(ask({ directory: true })), list, "/h"), ["/h/d"]);
    assert.deepEqual(P.chosen(P.request(ask({ directory: true })), [], "/h"), ["/h"]);
    assert.deepEqual(P.chosen(P.request(ask({})), [{ p: "/h/d", d: true }], "/h"), []);
    assert.deepEqual(P.chosen(P.request(ask({ mode: "saveFiles" })), list, "/h"), ["/h/d"]);
    assert.deepEqual(P.chosen(P.request(ask({ mode: "saveFiles" })), [], "/h"), ["/h"]);
});

test("saveName: a typed name becomes one encoded path piece, or nothing when it cannot be a file name", () => {
    assert.equal(P.saveName("Báo cáo 1.txt", FB.encode), "B%C3%A1o%20c%C3%A1o%201.txt");
    assert.equal(P.saveName("  a.txt ", FB.encode), "a.txt");
    assert.equal(P.saveName("a/b", FB.encode), "");
    assert.equal(P.saveName("..", FB.encode), "");
    assert.equal(P.saveName(".", FB.encode), "");
    assert.equal(P.saveName("", FB.encode), "");
    assert.equal(P.saveName("a\u0000b", FB.encode), "");
    assert.equal(P.saveName("x".repeat(256), FB.encode), "");
    assert.equal(P.saveName("ệ".repeat(86), FB.encode), "");
    assert.equal(P.saveName("ệ".repeat(85), FB.encode), encodeURIComponent("ệ".repeat(85)));
});

test("answer: the result line for the portal — URIs, the filter in use; Save puts the name in the open folder, Save files puts every name there", () => {
    const open = P.request(ask({ filters: [{ name: "A", rules: [[0, "*.a"]] }] }));
    assert.deepEqual(JSON.parse(P.answer(open, ["/h/x%20y.a"], 0)), { uris: ["file:///h/x%20y.a"], filter: 0 });
    assert.deepEqual(JSON.parse(P.answer(P.request(ask({ mode: "save" })), ["/h/n.txt"], -1)), { uris: ["file:///h/n.txt"], filter: -1 });
    assert.deepEqual(P.saveFilesTargets("/h/d", ["a.txt", "b%20c"]), ["/h/d/a.txt", "/h/d/b%20c"]);
    assert.equal(P.answer(open, [], 0), "");
    assert.equal(P.answer(open, ["rel"], 0), "");
});

test("decide: Save goes on only when the disk said nothing is there", () => {
    const save = P.request(ask({ mode: "save" }));
    assert.deepEqual(P.decide(save, ["/h/new.txt"], ["none"], ""), { act: "go" });
    assert.deepEqual(P.decide(save, ["/h/d"], ["folder"], ""), { act: "enter", path: "/h/d" });
    assert.deepEqual(P.decide(save, ["/h/a.txt"], ["file"], ""), { act: "ask", key: "/h/a.txt", names: ["a.txt"] });
    assert.deepEqual(P.decide(save, ["/h/a.txt"], ["file"], "/h/a.txt"), { act: "go" });
    assert.deepEqual(P.decide(save, ["/h/a.txt"], ["error"], ""), { act: "refuse", why: "error", names: ["a.txt"] });
    assert.deepEqual(P.decide(save, ["/h/a.txt"], [], ""), { act: "refuse", why: "error", names: [] });
});

test("decide: Save Files asks before writing over any file it would replace, and never over a folder", () => {
    const many = P.request(ask({ mode: "saveFiles", files: ["a", "b", "c"] }));
    const at = ["/h/a", "/h/b", "/h/c"];
    assert.deepEqual(P.decide(many, at, ["none", "none", "none"], ""), { act: "go" });
    assert.deepEqual(P.decide(many, at, ["none", "file", "file"], ""), { act: "ask", key: "/h/b\n/h/c", names: ["b", "c"] });
    const asked = P.decide(many, at, ["none", "file", "file"], "");
    assert.deepEqual(P.decide(many, at, ["none", "file", "file"], asked.key), { act: "go" });
    const one = P.decide(many, at, ["file", "none", "none"], "");
    assert.deepEqual(P.decide(many, at, ["file", "file", "none"], one.key), { act: "ask", key: P.decide(many, at, ["file", "file", "none"], "").key, names: ["a", "b"] });
    assert.notEqual(one.key, P.decide(many, at, ["file", "file", "none"], "").key);
    assert.deepEqual(P.decide(many, at, ["none", "folder", "file"], ""), { act: "refuse", why: "folder", names: ["b"] });
    assert.deepEqual(P.decide(many, at, ["none", "error", "none"], ""), { act: "refuse", why: "error", names: ["b"] });
});

test("decide: Open never asks the disk", () => {
    const open = P.request(ask({}));
    assert.deepEqual(P.decide(open, ["/h/a"], [], ""), { act: "go" });
    assert.equal(P.needsLook(open), false);
    assert.equal(P.needsLook(P.request(ask({ mode: "save" }))), true);
    assert.equal(P.needsLook(P.request(ask({ mode: "saveFiles", files: ["a"] }))), true);
});

test("PickBar takes the disk's word at accept time, not the folder listing", () => {
    const fs = require("node:fs");
    const bar = fs.readFileSync(require("node:path").join(__dirname, "../modules/apps/files/PickBar.qml"), "utf8");
    assert.equal(P.clash, undefined);
    assert.ok(!/entries/.test(bar), "PickBar still reads the folder listing");
});
test("tooSoon: a second press right after the question does not count as the answer", () => {
    assert.equal(P.tooSoon(1000, 1000 + P.CONFIRM_MS - 1), true);
    assert.equal(P.tooSoon(1000, 1000 + P.CONFIRM_MS), false);
    assert.equal(P.tooSoon(0, 5), false);
});

test("request: Save Files keeps names that are not UTF-8, as the Go side sends them, and drops bad pieces", () => {
    const r = P.request(ask({ mode: "saveFiles", files: ["a.txt", "b%FF", "%2E%2E", "c%2Fd", "%", "x%00"] }));
    assert.deepEqual(r.files, ["a.txt", "b%FF"]);
});

test("saveFilesTargets: the same name twice gets a free name, never the same path", () => {
    assert.deepEqual(P.saveFilesTargets("/h", ["a.txt", "a.txt", "b", "a.txt", "b"]), ["/h/a.txt", "/h/a%20(2).txt", "/h/b", "/h/a%20(3).txt", "/h/b%20(2)"]);
    assert.deepEqual(P.saveFilesTargets("/h", ["a%20(2).txt", "a.txt", "a.txt"]), ["/h/a%20(2).txt", "/h/a.txt", "/h/a%20(3).txt"]);
    assert.deepEqual(P.saveFilesTargets("/h", ["a.txt", "a.txt", "a%20(2).txt"]), ["/h/a.txt", "/h/a%20(3).txt", "/h/a%20(2).txt"]);
});

test("saveFilesTargets: a numbered name never goes past 255 bytes, and multi-byte letters are not split", () => {
    const bytes = s => Buffer.from(decodeURIComponent(s)).length;
    const long = "a".repeat(251) + ".txt";
    const out = P.saveFilesTargets("/h", [long, long]).map(p => p.slice(3));
    assert.equal(out[0], long);
    assert.equal(bytes(out[1]), 255);
    assert.ok(out[1].endsWith("%20(2).txt"));
    const viet = "%E1%BB%87".repeat(83) + ".md";
    const v = P.saveFilesTargets("/h", [viet, viet]).map(p => p.slice(3))[1];
    assert.ok(Buffer.from(decodeURIComponent(v)).length <= 255);
    assert.match(v, /^(%E1%BB%87)+%20\(2\)\.md$/);
});

test("saveFilesTargets: names that differ only in case are numbered too, since vfat and exfat see one file", () => {
    assert.deepEqual(P.saveFilesTargets("/h", ["a.txt", "A.TXT"]), ["/h/a.txt", "/h/A%20(2).TXT"]);
    assert.deepEqual(P.saveFilesTargets("/h", ["A%20(2).TXT", "a.txt", "A.txt"]), ["/h/A%20(2).TXT", "/h/a.txt", "/h/A%20(3).txt"]);
    const up = encodeURIComponent("Ệ") + ".txt", low = encodeURIComponent("ệ") + ".txt";
    assert.deepEqual(P.saveFilesTargets("/h", [up, low]), ["/h/" + up, "/h/" + encodeURIComponent("ệ") + "%20(2).txt"]);
    const e = encodeURIComponent("ệ"), E = encodeURIComponent("Ệ");
    assert.deepEqual(P.saveFilesTargets("/h", [e + ".txt", E + "%20(2).txt", E + ".txt"]), ["/h/" + e + ".txt", "/h/" + E + "%20(2).txt", "/h/" + E + "%20(3).txt"]);
    assert.deepEqual(P.saveFilesTargets("/h", ["%C4.txt", "%c4.txt", "%E4.txt"]), ["/h/%C4.txt", "/h/%c4%20(2).txt", "/h/%E4.txt"]);
});

test("shows: a type filter also takes files whose type is a kind of it, as the helper lists their parent types", () => {
    const f = { rules: [[1, "text/plain"]] };
    assert.equal(P.shows({ n: "a.md", m: "text/markdown", u: ["text/plain"] }, f, {}), true);
    assert.equal(P.shows({ n: "a.png", m: "image/png" }, f, {}), false);
    assert.equal(P.shows({ n: "a.svg", m: "image/svg+xml", u: ["application/xml", "text/plain"] }, { rules: [[1, "application/*"]] }, {}), true);
});

test("pickerArgv: the shell's own file dialogs ask the Sell chooser, a folder start opens there and a file start opens its folder with its name", () => {
    const { spawnSync } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "picker-"));
    try {
        fs.mkdirSync(path.join(d, "scripts"));
        fs.mkdirSync(path.join(d, "a b"));
        fs.writeFileSync(path.join(d, "a b", "x.txt"), "");
        fs.writeFileSync(path.join(d, "scripts", "app.sh"), '#!/bin/sh\nprintf "%s" "$SELL_PICK" > "$(dirname "$0")/asked"\n[ -n "$ANSWER" ] && printf "%s" "$ANSWER" > "$SELL_PICK_OUT"\nexit 0\n', { mode: 0o755 });
        fs.writeFileSync(path.join(d, "scripts", "files-build.sh"), '#!/bin/sh\n[ -z "$BROKEN" ] || { echo "go: downloading"; echo "$BROKEN"; exit 4; }\necho ok\n', { mode: 0o755 });
        const run = (opts, answer, broken) => {
            const a = P.pickerArgv(d, opts, d, FB.encode);
            const r = spawnSync(a[0], a.slice(1), { encoding: "utf8", env: { ...process.env, ANSWER: answer || "", BROKEN: broken || "" } });
            return { out: r.stdout, req: P.request(fs.readFileSync(path.join(d, "scripts", "asked"), "utf8")) };
        };
        const dir = run({ start: path.join(d, "a b"), title: "T", filters: ["Ảnh | *.png *.JPG", "*.json"] });
        assert.equal(dir.req.mode, "open");
        assert.equal(dir.req.folder, FB.encode(path.join(d, "a b")));
        assert.equal(dir.req.title, "T");
        assert.deepEqual(dir.req.filters, [{ name: "Ảnh", rules: [[0, "*.png"], [0, "*.JPG"]] }, { name: "*.json", rules: [[0, "*.json"]] }]);
        const file = run({ save: true, start: path.join(d, "a b", "new name.txt") });
        assert.equal(file.req.mode, "save");
        assert.equal(file.req.folder, FB.encode(path.join(d, "a b")));
        assert.equal(file.req.name, "new name.txt");
        assert.equal(run({ folder: true, start: "~/x" }).req.directory, true);
        assert.equal(run({ start: "~/a b" }).req.folder, FB.encode(path.join(d, "a b")), "~ is the home folder");
        const picked = run({ start: d }, JSON.stringify({ uris: ["file://" + FB.encode("/t/a b/%41 é.txt")], filter: -1 }));
        assert.equal(P.pickerPath(picked.out), "/t/a b/%41 é.txt");
        assert.equal(P.pickerPath(run({ start: d }).out), "", "closed without choosing");
        assert.equal(P.pickerPath("junk"), "");
        assert.equal(P.pickerError(picked.out), "");
        assert.equal(P.pickerError(run({ start: d }).out), "", "a cancel is not an error");
        fs.rmSync(path.join(d, "scripts", "asked"));
        const r = spawnSync("sh", P.pickerArgv(d, { start: d }, d, FB.encode).slice(1), { encoding: "utf8", env: { ...process.env, BROKEN: "missing go" } });
        assert.equal(P.pickerError(r.stdout), "missing go", "the file manager's helper cannot be built: said, not taken for a cancel");
        assert.equal(P.pickerPath(r.stdout), "");
        assert.ok(!fs.existsSync(path.join(d, "scripts", "asked")), "the chooser is not opened without its helper");
        assert.equal(P.pickerPath(JSON.stringify({ uris: ["file://" + FB.encode("/h/ a b .txt ")] }) + "\n"), "/h/ a b .txt ", "spaces that belong to the name stay");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
    const svc = fs.readFileSync(path.join(__dirname, "../services/FilePicker.qml"), "utf8");
    assert.ok(!/zenity/.test(svc), "the shell no longer needs zenity to pick a file");
    assert.match(svc, /P\.pickerArgv\(Quickshell\.shellDir, o, Quickshell\.env\("HOME"\), FB\.encode\)/);
    assert.match(svc, /const bad = P\.pickerError\(text\);\n\s*if \(bad\) Quickshell\.execDetached\(Proc\.notifyArgv\(I18n\.tr\("Chưa dựng tiến trình nền của app Tệp \(scripts\/files-build\.sh\)"\), bad\)\);/);
    const req = fs.readFileSync(path.join(__dirname, "../packages/required.txt"), "utf8");
    assert.ok(!/^zenity$/m.test(req), "zenity is not a required package");
});

test("every caller of FilePicker.pick uses options the picker knows", () => {
    const fs = require("node:fs"), path = require("node:path"), root = path.join(__dirname, "..");
    const known = new Set(["title", "folder", "save", "start", "filters", "multiple"]), bad = [];
    let seen = 0;
    for (const f of fs.readdirSync(path.join(root, "modules"), { recursive: true }).filter(f => f.endsWith(".qml"))) {
        const text = fs.readFileSync(path.join(root, "modules", f), "utf8");
        for (const m of text.matchAll(/FilePicker\.pick\(\{([^}]*)\}/g)) {
            seen++;
            const bare = m[1].replace(/"[^"]*"/g, '""').replace(/\[[^\]]*\]/g, "[]").replace(/\([^()]*\)/g, "()");
            for (const part of bare.split(",")) {
                const key = part.split(":")[0].trim();
                if (key && !known.has(key)) bad.push(f + ": " + key);
            }
        }
    }
    assert.ok(seen > 5);
    assert.deepEqual(bad, []);
});

test("picker: several files can be picked at once and all of them come back", () => {
    const argv = P.pickerArgv("/s", { multiple: true, start: "/home/u" }, "/home/u", s => s);
    assert.equal(JSON.parse(argv[argv.length - 1]).multiple, true);
    const one = P.pickerArgv("/s", { multiple: true, save: true }, "/home/u", s => s);
    assert.ok(!JSON.parse(one[one.length - 1]).multiple);
    assert.deepEqual(P.pickerPaths(JSON.stringify({ uris: ["file:///a/t%E1%BB%87p.txt", "file:///b", "http://x"] })), ["/a/tệp.txt", "/b"]);
    assert.deepEqual(P.pickerPaths("không phải json"), []);
});

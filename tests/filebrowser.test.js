const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/filebrowser.js");
const { fold } = require("../lib/fuzzy.js");

test("encode matches sell-files: the same plain bytes, every other byte as %XX upper case", () => {
    assert.equal(B.encode("/home/a b/tệp$&+,:=@!'()*-._~.txt"), "/home/a%20b/t%E1%BB%87p$&+,:=@!'()*-._~.txt");
    assert.equal(B.encode("/x/50%"), "/x/50%25");
    assert.equal(B.encode("relative"), "");
});

test("shown: a segment back to text; bytes that are not UTF-8 become U+FFFD, control characters are dropped", () => {
    assert.equal(B.shown("t%E1%BB%87p%20a"), "tệp a");
    assert.equal(B.shown("bad%FFname"), "bad\uFFFDname");
    assert.equal(B.shown("two%0Alines"), "twolines");
    assert.equal(B.shown("%"), "%");
});

test("parent, uri, title", () => {
    assert.equal(B.parent("/a/b%20c"), "/a");
    assert.equal(B.parent("/a"), "/");
    assert.equal(B.parent("/"), "");
    assert.equal(B.uri("/a/b%20c"), "file:///a/b%20c");
    assert.deepEqual(B.title("/home/u", "/home/u"), { kind: "home", name: "u" });
    assert.deepEqual(B.title("/", "/home/u"), { kind: "root", name: "/" });
    assert.deepEqual(B.title("/home/u/T%C3%A0i", "/home/u"), { kind: "dir", name: "Tài" });
});

test("crumbs start at home when inside it, at / otherwise; each crumb opens its own folder", () => {
    assert.deepEqual(B.crumbs("/home/u/a/b%20c", "/home/u"), [
        { kind: "home", name: "u", path: "/home/u" }, { kind: "dir", name: "a", path: "/home/u/a" }, { kind: "dir", name: "b c", path: "/home/u/a/b%20c" }]);
    assert.deepEqual(B.crumbs("/home/uv", "/home/u"), [
        { kind: "root", name: "/", path: "/" }, { kind: "dir", name: "home", path: "/home" }, { kind: "dir", name: "uv", path: "/home/uv" }]);
    assert.deepEqual(B.crumbs("/", "/home/u"), [{ kind: "root", name: "/", path: "/" }]);
});

test("tabs: a new tab opens beside the current one and becomes current; closing the last tab closes the window", () => {
    let s = B.tabs("/a");
    s = B.openTab(s, "/b");
    s = B.activate(s, 0);
    s = B.openTab(s, "/c");
    assert.deepEqual(s.tabs.map(t => B.here(s, s.tabs.indexOf(t))), ["/a", "/c", "/b"]);
    assert.equal(s.current, 1);
    s = B.closeTab(s, 1);
    assert.deepEqual(s.tabs.map((_, i) => B.here(s, i)), ["/a", "/b"]);
    assert.equal(s.current, 1, "closing the current tab moves to the one on its right, as Explorer does");
    s = B.closeTab(s, 0);
    assert.equal(s.current, 0);
    assert.equal(B.closeTab(s, 0), null);
    assert.equal(B.activate(s, 7), s);
});

test("tabs: closing a tab left of the current keeps the same tab current; tab ids stay unique", () => {
    let s = B.openTab(B.openTab(B.tabs("/a"), "/b"), "/c");
    s = B.closeTab(s, 0);
    assert.equal(B.here(s), "/c");
    const ids = B.openTab(s, "/d").tabs.map(t => t.id);
    assert.equal(new Set(ids).size, ids.length);
});

test("tabs: moving a tab keeps the current tab current", () => {
    let s = B.openTab(B.openTab(B.tabs("/a"), "/b"), "/c");
    s = B.activate(s, 0);
    s = B.moveTab(s, 0, 2);
    assert.deepEqual(s.tabs.map((_, i) => B.here(s, i)), ["/b", "/c", "/a"]);
    assert.equal(B.here(s), "/a");
    assert.equal(B.moveTab(s, 0, 9), s);
});

test("history per tab: go drops the forward list, back / forward / up, the same folder adds nothing", () => {
    let s = B.tabs("/a");
    s = B.go(s, "/a/b");
    s = B.go(s, "/a/b");
    s = B.go(s, "/a/b/c");
    assert.equal(s.tabs[0].hist.length, 3);
    s = B.back(s);
    assert.equal(B.here(s), "/a/b");
    assert.ok(B.canForward(s) && B.canBack(s));
    s = B.go(s, "/x");
    assert.ok(!B.canForward(s));
    s = B.up(s);
    assert.equal(B.here(s), "/");
    assert.equal(B.up(s), s);
    s = B.openTab(s, "/z");
    assert.ok(!B.canBack(s), "a new tab has its own history");
    s = B.activate(s, 0);
    assert.equal(B.here(s), "/");
});

test("history keeps at most 100 steps", () => {
    let s = B.tabs("/0");
    for (let i = 1; i <= 150; i++) s = B.go(s, "/" + i);
    assert.equal(s.tabs[0].hist.length, 100);
    assert.equal(B.here(s), "/150");
});

test("visible: hidden entries only when asked; folders first, else in sell-files' order; search ignores case and Vietnamese marks", () => {
    const e = [
        { n: "đá.txt", o: 0 }, { n: "Ảnh", d: true, o: 1 }, { n: ".an", h: true, o: 2 }, { n: "ba", o: 3 }, { n: "Áo", d: true, o: 4 }];
    assert.deepEqual(B.visible(e, "", false, fold).map(x => x.n), ["Ảnh", "Áo", "đá.txt", "ba"]);
    assert.deepEqual(B.visible(e, "", true, fold).map(x => x.n), ["Ảnh", "Áo", "đá.txt", ".an", "ba"]);
    assert.deepEqual(B.visible(e, "DA", false, fold).map(x => x.n), ["đá.txt"]);
    assert.deepEqual(B.visible(e, "a", false, fold).map(x => x.n), ["Ảnh", "Áo", "đá.txt", "ba"]);
    assert.deepEqual(B.visible(null, "", false, fold), []);
});

test("requests are one JSON line each; thumbs only for files with a type, at most 200", () => {
    assert.equal(B.listLine(4, "/a%20b"), '{"id":4,"op":"list","dir":"/a%20b"}');
    assert.equal(B.watchLine(["/a", "/b"]), '{"op":"watch","dirs":["/a","/b"]}');
    const many = Array.from({ length: 250 }, (_, i) => ({ p: "/f" + i, m: "image/png" }));
    const t = JSON.parse(B.thumbsLine([{ p: "/d", d: true, m: "inode/directory" }, { p: "/x", m: "" }, { p: "/y", m: "image/png" }].concat(many)));
    assert.equal(t.op, "thumbs");
    assert.equal(t.src[0], "/y");
    assert.equal(t.src.length, 200);
    assert.equal(t.mimes.length, 200);
});

test("parse: one line of sell-files output, or null", () => {
    assert.deepEqual(B.parse('{"ev":"list","id":1,"entries":[]}'), { ev: "list", id: 1, entries: [] });
    assert.equal(B.parse("not json"), null);
    assert.equal(B.parse('"str"'), null);
    assert.equal(B.parse('{"no":"ev"}'), null);
});

test("helperArgv builds when needed then runs the helper; paths stay arguments", () => {
    assert.equal(B.binDir("", "/home/u"), "/home/u/.local/bin");
    assert.equal(B.binDir("relative", "/home/u"), "/home/u/.local/bin");
    assert.equal(B.binDir("/opt/b", "/home/u"), "/opt/b");
    const a = B.helperArgv("/repo dir", "/home/u/.local/bin");
    assert.equal(a[0], "sh");
    assert.deepEqual(a.slice(3), ["sh", "/repo dir/scripts/files-build.sh", "/home/u/.local/bin/sell-files"]);
    assert.match(a[2], /exec "\$2"/);
});

test("icon for an entry: folders, links, broken links and common types", () => {
    assert.equal(B.icon({ d: true }), "folder");
    assert.equal(B.icon({ b: true, l: true }), "link_off");
    assert.equal(B.icon({ m: "image/png" }), "image");
    assert.equal(B.icon({ m: "video/webm" }), "movie");
    assert.equal(B.icon({ m: "audio/flac" }), "music_note");
    assert.equal(B.icon({ m: "application/pdf" }), "picture_as_pdf");
    assert.equal(B.icon({ m: "application/zip" }), "folder_zip");
    assert.equal(B.icon({ m: "text/plain" }), "description");
    assert.equal(B.icon({ m: "application/x-whatever" }), "draft");
});

test("places: the user's folders that exist, in a fixed order, encoded; home and junk lines left out", () => {
    const a = B.placesArgv();
    assert.equal(a[0], "sh");
    const got = B.places("PICTURES\t/home/u/Ảnh\nDESKTOP\t/home/u/Desktop\nMUSIC\t/home/u\nBOGUS\t/x\nVIDEOS\trelative\n", "/home/u");
    assert.deepEqual(got, [{ key: "DESKTOP", path: "/home/u/Desktop" }, { key: "PICTURES", path: "/home/u/%E1%BA%A2nh" }]);
});

test("iconNames: freedesktop names from the most exact to the generic one, as icon themes name them", () => {
    const special = B.specials("/home/u", [{ key: "DOCUMENTS", path: "/home/u/Docs" }, { key: "DOWNLOAD", path: "/home/u/Down" }]);
    assert.deepEqual(B.iconNames({ d: true, p: "/home/u/Docs" }, special), ["folder-documents", "folder"]);
    assert.deepEqual(B.iconNames({ d: true, p: "/home/u" }, special), ["user-home", "folder"]);
    assert.deepEqual(B.iconNames({ d: true, p: "/" }, special), ["drive-harddisk", "folder"]);
    assert.deepEqual(B.iconNames({ d: true, p: "/x" }, special), ["folder"]);
    assert.deepEqual(B.iconNames({ m: "image/png" }, special), ["image-png", "image-x-generic", "text-x-generic"]);
    assert.deepEqual(B.iconNames({ m: "application/vnd.oasis.opendocument.text" }, special), ["application-vnd.oasis.opendocument.text", "x-office-document", "text-x-generic"]);
    assert.deepEqual(B.iconNames({ m: "application/zip" }, special), ["application-zip", "package-x-generic", "text-x-generic"]);
    assert.deepEqual(B.iconNames({ m: "application/x-executable" }, special), ["application-x-executable", "application-x-executable", "text-x-generic"]);
    assert.deepEqual(B.iconNames({ m: "" }, special), ["text-x-generic"]);
    assert.deepEqual(B.iconNames({ b: true, l: true, m: "" }, special), ["emblem-unreadable", "text-x-generic"]);
});

test("specials: home, the root and each user folder by its encoded path", () => {
    assert.deepEqual(B.specials("/home/u", [{ key: "MUSIC", path: "/home/u/Nh%E1%BA%A1c" }, { key: "TEMPLATES", path: "/home/u/T" }]),
        { "/home/u": "user-home", "/": "drive-harddisk", "/home/u/Nh%E1%BA%A1c": "folder-music", "/home/u/T": "folder-templates" });
    assert.ok(B.SIDEBAR_KEYS.indexOf("TEMPLATES") < 0 && B.SIDEBAR_KEYS.indexOf("PUBLICSHARE") < 0);
});

test("visible sorts by name (sell-files' order), date, size or type, folders always first; desc reverses inside each group", () => {
    const e = [
        { n: "b", o: 1, t: 10, s: 5, m: "text/plain" }, { n: "a", o: 0, t: 30, s: 1, m: "image/png" },
        { n: "D", d: true, o: 3, t: 20, s: 0 }, { n: "c", o: 2, t: 20, s: 9, m: "audio/flac" }, { n: "C", d: true, o: 4, t: 5, s: 0 }];
    const names = (key, desc) => B.visible(e, "", false, fold, { key, desc }).map(x => x.n).join("");
    assert.equal(names("name", false), "DCabc");
    assert.equal(names("name", true), "CDcba");
    assert.equal(names("date", false), "CDbca");
    assert.equal(names("date", true), "DCacb");
    assert.equal(names("size", false), "DCabc");
    assert.equal(names("size", true), "DCcba");
    assert.equal(names("type", false), "DCcab");
    assert.equal(B.visible(e, "", false, fold).map(x => x.n).join(""), "DCabc");
});

test("nextSort: the same column flips the direction, another column starts ascending (dates and sizes newest / largest first)", () => {
    assert.deepEqual(B.nextSort({ key: "name", desc: false }, "name"), { key: "name", desc: true });
    assert.deepEqual(B.nextSort({ key: "name", desc: true }, "size"), { key: "size", desc: true });
    assert.deepEqual(B.nextSort({ key: "size", desc: true }, "date"), { key: "date", desc: true });
    assert.deepEqual(B.nextSort({ key: "date", desc: true }, "name"), { key: "name", desc: false });
});

test("saveState / loadState: tabs (where each is now), the current one, the view, hidden files and the sort survive a restart", () => {
    let s = B.openTab(B.go(B.tabs("/h"), "/h/a"), "/usr");
    s = B.activate(s, 0);
    const text = B.saveState(s, { grid: false, hidden: true, sort: { key: "size", desc: true } });
    const back = B.loadState(text, "/h", "");
    assert.deepEqual(back.tabSet.tabs.map((_, i) => B.here(back.tabSet, i)), ["/h/a", "/usr"]);
    assert.equal(back.tabSet.current, 0);
    assert.deepEqual([back.grid, back.hidden, back.sort], [false, true, { key: "size", desc: true }]);
    const moved = B.openTab(back.tabSet, "/x");
    assert.deepEqual(moved.tabs.map(t => t.id), [1, 3, 2]);
});

test("loadState: a folder given on the command line opens alone; the view settings stay", () => {
    const text = B.saveState(B.openTab(B.tabs("/a"), "/b"), { grid: false, hidden: false, sort: { key: "date", desc: true } });
    const back = B.loadState(text, "/h", "/given");
    assert.deepEqual(back.tabSet, B.tabs("/given"));
    assert.equal(back.grid, false);
    assert.deepEqual(back.sort, { key: "date", desc: true });
});

test("loadState: nothing saved, broken or odd files fall back to home in a grid, sorted by name", () => {
    const plain = { tabSet: B.tabs("/h"), grid: true, view: "large", ext: true, compact: false, cols: B.COLS.slice(), group: "none", pins: [], hidden: false, preview: false, check: false, card: true, sort: { key: "name", desc: false } };
    for (const text of ["", "{", "null", "[]", '{"v":9,"tabs":["/a"]}', '{"v":1,"tabs":[]}', '{"v":1,"tabs":["rel", 5]}'])
        assert.deepEqual(B.loadState(text, "/h", ""), plain, text);
    const odd = B.loadState('{"v":1,"tabs":["/a","nope","/b"],"current":7,"grid":"yes","hidden":1,"sort":{"key":"evil","desc":"x"}}', "/h", "");
    assert.deepEqual(odd.tabSet.tabs.map((_, i) => B.here(odd.tabSet, i)), ["/a", "/b"]);
    assert.equal(odd.tabSet.current, 0);
    assert.deepEqual([odd.grid, odd.hidden, odd.sort], [true, false, { key: "name", desc: false }]);
    const many = B.loadState(JSON.stringify({ v: 1, tabs: Array.from({ length: 50 }, (_, i) => "/t" + i), current: 40 }), "/h", "");
    assert.equal(many.tabSet.tabs.length, B.MAX_TABS);
    assert.equal(many.tabSet.current, 0);
});

test("realPath: the exact path for programs that take one; empty when the name is not UTF-8 (shown() would be lossy)", () => {
    assert.equal(B.realPath("/h/T%E1%BB%87p%20a"), "/h/Tệp a");
    assert.equal(B.realPath("/h/a%FFb"), "");
    assert.equal(B.realPath(""), "");
});

test("menuItems: what the right-click menu offers for a folder, a file, a dangling link and a name that is not UTF-8", () => {
    assert.deepEqual(B.menuItems({ d: true, p: "/h/a" }), ["open", "tab", "pin", "copy"]);
    assert.deepEqual(B.menuItems({ p: "/h/a.txt", m: "text/plain" }), ["open", "with", "copy"]);
    assert.deepEqual(B.menuItems({ p: "/h/a.bin", m: "" }), ["open", "copy"]);
    assert.deepEqual(B.menuItems({ p: "/h/gone", b: true, l: true }), ["copy"]);
    assert.deepEqual(B.menuItems({ p: "/h/a%FF.txt", m: "text/plain" }), ["open"]);
    assert.deepEqual(B.menuItems({ d: true, p: "/h/a%FF" }), ["open", "tab"]);
});

test("handlersArgv: apps for the type and for text/plain when it is a text type, so a .md file gets the text editors", () => {
    const { execFileSync } = require("node:child_process");
    const fake = 'echo "$1.desktop"';
    const run = m => execFileSync(B.handlersArgv(fake, m)[0], B.handlersArgv(fake, m).slice(1), { encoding: "utf8" }).trim().split("\n");
    assert.deepEqual(run("text/markdown"), ["text/markdown.desktop", "text/plain.desktop"]);
    assert.deepEqual(run("text/plain"), ["text/plain.desktop"]);
    assert.deepEqual(run("image/png"), ["image/png.desktop"]);
    assert.equal(B.handlersArgv(fake, "image/png")[0], "sh");
});

test("jump: Home, End, Page Up and Page Down move the selection and stay inside the list", () => {
    assert.equal(B.jump(5, 100, "home", 10), 0);
    assert.equal(B.jump(5, 100, "end", 10), 99);
    assert.equal(B.jump(5, 100, "pagedown", 10), 15);
    assert.equal(B.jump(95, 100, "pagedown", 10), 99);
    assert.equal(B.jump(5, 100, "pageup", 10), 0);
    assert.equal(B.jump(50, 100, "pageup", 10), 40);
    assert.equal(B.jump(-1, 100, "pagedown", 10), 9);
    assert.equal(B.jump(3, 0, "end", 10), -1);
    assert.equal(B.jump(3, 100, "pagedown", 0), 4);
    assert.equal(B.jump(3, 100, "other", 10), 3);
});

test("previewKind: images by type, text by type or a few known text types, nothing for folders, broken links or odd names", () => {
    assert.equal(B.previewKind({ p: "/a.png", m: "image/png" }), "image");
    assert.equal(B.previewKind({ p: "/a.svg", m: "image/svg+xml" }), "image");
    assert.equal(B.previewKind({ p: "/a.md", m: "text/markdown" }), "text");
    assert.equal(B.previewKind({ p: "/a.json", m: "application/json" }), "text");
    assert.equal(B.previewKind({ p: "/a.sh", m: "application/x-shellscript" }), "text");
    assert.equal(B.previewKind({ p: "/a.pdf", m: "application/pdf" }), "none");
    assert.equal(B.previewKind({ d: true, p: "/d" }), "none");
    assert.equal(B.previewKind({ p: "/gone", m: "text/plain", b: true }), "none");
    assert.equal(B.previewKind({ p: "/a%FF.txt", m: "text/plain" }), "none");
    assert.equal(B.previewKind(null), "none");
});

test("headArgv / previewText: the first PREVIEW_BYTES through sh; binary looks empty, control characters go, a cut UTF-8 tail is dropped", () => {
    const a = B.headArgv("/h/a b.txt");
    assert.equal(a[0], "sh");
    assert.equal(a[a.length - 1], "/h/a b.txt");
    assert.ok(a.join(" ").includes(String(B.PREVIEW_BYTES)));
    assert.equal(B.previewText("dòng 1\r\ndòng 2\tx\u001b[31m"), "dòng 1\ndòng 2\tx[31m");
    assert.equal(B.previewText("abc\u0000def"), null);
    assert.equal(B.previewText("abc\uFFFD"), "abc");
    assert.equal(B.previewText(""), "");
});

test("saveState / loadState keep the preview pane on or off, off when never saved", () => {
    const text = B.saveState(B.tabs("/a"), { grid: true, hidden: false, preview: true, sort: { key: "name", desc: false } });
    assert.equal(B.loadState(text, "/h", "").preview, true);
    assert.equal(B.loadState("", "/h", "").preview, false);
});

test("VIEWS: every icon size is a grid with a bigger cell than the next; list and details are rows", () => {
    const icons = ["xl", "large", "medium", "small"];
    for (let i = 0; i < icons.length; i++) {
        assert.equal(B.VIEWS[icons[i]].grid, true, icons[i]);
        if (i) assert.ok(B.VIEWS[icons[i]].cell < B.VIEWS[icons[i - 1]].cell, icons[i]);
    }
    assert.equal(B.VIEWS.details.grid, false);
    assert.equal(B.VIEWS.list.grid, true);
    assert.ok(B.VIEWS.list.wide);
});

test("displayName: the extension is hidden only for files when asked, never for folders or dot files", () => {
    assert.equal(B.displayName({ n: "a.tar.gz" }, true), "a.tar.gz");
    assert.equal(B.displayName({ n: "a.tar.gz" }, false), "a.tar");
    assert.equal(B.displayName({ n: "ghi chú.md" }, false), "ghi chú");
    assert.equal(B.displayName({ n: ".bashrc" }, false), ".bashrc");
    assert.equal(B.displayName({ n: "v1.2", d: true }, false), "v1.2");
    assert.equal(B.displayName({ n: "README" }, false), "README");
});

test("loadState: the view, extensions and compact rows survive; an old file with grid true / false maps to large / details", () => {
    const text = B.saveState(B.tabs("/a"), { view: "small", ext: false, compact: true, grid: true, hidden: false, preview: false, sort: { key: "name", desc: false } });
    const back = B.loadState(text, "/h", "");
    assert.deepEqual([back.view, back.ext, back.compact], ["small", false, true]);
    assert.equal(B.loadState('{"v":1,"tabs":["/a"],"grid":false}', "/h", "").view, "details");
    assert.equal(B.loadState('{"v":1,"tabs":["/a"],"grid":true}', "/h", "").view, "large");
    assert.equal(B.loadState('{"v":1,"tabs":["/a"],"view":"evil"}', "/h", "").view, "large");
    assert.deepEqual([B.loadState("", "/h", "").ext, B.loadState("", "/h", "").compact], [true, false]);
});

test("sortMenu: the columns as radios, then ascending / descending, then the groups, the current ones checked", () => {
    const m = B.sortMenu({ key: "size", desc: true });
    assert.deepEqual(m.filter(i => i.key && !i.key.startsWith("group:")).map(i => i.key), ["sort:name", "sort:date", "sort:type", "sort:size", "dir:asc", "dir:desc"]);
    assert.deepEqual(m.filter(i => i.check === 1).map(i => i.key), ["sort:size", "dir:desc", "group:none"]);
    assert.ok(m.every(i => i.sep || i.radio));
});

test("viewMenu: the view modes as radios, then the panes and the shown things as check boxes", () => {
    const m = B.viewMenu({ view: "details", preview: true, ext: false, hidden: true, compact: false });
    assert.deepEqual(m.filter(i => i.radio).map(i => i.key), ["view:xl", "view:large", "view:medium", "view:small", "view:list", "view:details"]);
    assert.deepEqual(m.filter(i => i.check === 1).map(i => i.key), ["view:details", "toggle:preview", "toggle:hidden"]);
    assert.deepEqual(m.filter(i => i.key && !i.radio).map(i => i.key), ["toggle:preview", "toggle:compact", "toggle:ext", "toggle:hidden", "toggle:check"]);
});

test("applyMenu: a picked key changes the matching setting and nothing else", () => {
    const st = { view: "large", preview: false, ext: true, hidden: false, compact: false, sort: { key: "name", desc: false } };
    assert.deepEqual(B.applyMenu(st, "view:small").view, "small");
    assert.deepEqual(B.applyMenu(st, "toggle:ext").ext, false);
    assert.deepEqual(B.applyMenu(st, "sort:date").sort, { key: "date", desc: false });
    assert.deepEqual(B.applyMenu(B.applyMenu(st, "sort:size"), "dir:desc").sort, { key: "size", desc: true });
    assert.deepEqual(B.applyMenu(st, "view:evil"), st);
    assert.deepEqual(B.applyMenu(st, "toggle:sort"), st);
    assert.equal(st.view, "large");
});

test("pick: a click selects one, Ctrl toggles, Shift selects the range from the anchor, Ctrl+Shift adds the range", () => {
    const e = ["a", "b", "c", "d", "e"].map(n => ({ p: "/" + n, n }));
    let s = B.pick(B.NO_PICK, e, 1, "one");
    assert.deepEqual([s.sel, s.anchor], [["/b"], 1]);
    s = B.pick(s, e, 3, "toggle");
    assert.deepEqual([s.sel, s.anchor], [["/b", "/d"], 3]);
    s = B.pick(s, e, 1, "toggle");
    assert.deepEqual(s.sel, ["/d"]);
    s = B.pick(B.pick(B.NO_PICK, e, 1, "one"), e, 3, "range");
    assert.deepEqual([s.sel, s.anchor], [["/b", "/c", "/d"], 1]);
    s = B.pick(s, e, 0, "range");
    assert.deepEqual(s.sel, ["/a", "/b"]);
    s = B.pick(B.pick(B.NO_PICK, e, 4, "one"), e, 0, "addrange");
    assert.deepEqual(s.sel, ["/a", "/b", "/c", "/d", "/e"]);
    assert.deepEqual(B.pick(s, e, 9, "one"), s);
});

test("pickAll / pickNone / pickInvert, and picked() keeps only what is still shown, in list order", () => {
    const e = ["a", "b", "c"].map(n => ({ p: "/" + n, n }));
    assert.deepEqual(B.pickAll(e).sel, ["/a", "/b", "/c"]);
    assert.deepEqual(B.pickNone().sel, []);
    assert.deepEqual(B.pickInvert(B.pick(B.NO_PICK, e, 1, "one"), e).sel, ["/a", "/c"]);
    const s = { sel: ["/c", "/gone", "/a"], anchor: 0 };
    assert.deepEqual(B.picked(s, e).map(x => x.n), ["a", "c"]);
});

test("statusLine: how many shown, how many picked and the size of the picked files", () => {
    const e = [{ p: "/d", n: "d", d: true }, { p: "/a", n: "a", s: 1500 }, { p: "/b", n: "b", s: 500 }];
    assert.deepEqual(B.statusLine(e, B.NO_PICK), { count: 3, picked: 0, bytes: 0 });
    assert.deepEqual(B.statusLine(e, { sel: ["/a", "/b", "/d"], anchor: 0 }), { count: 3, picked: 3, bytes: 2000 });
});

test("inDirArgv: runs the program inside the folder through sh, and does not run it when the folder is gone", () => {
    const { execFileSync, spawnSync } = require("node:child_process");
    const os = require("node:os"), path = require("node:path"), fs = require("node:fs");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fb-dir "));
    try {
        const a = B.inDirArgv(d, ["pwd"]);
        assert.equal(a[0], "sh");
        assert.equal(execFileSync(a[0], a.slice(1), { encoding: "utf8" }).trim(), fs.realpathSync(d));
        const gone = B.inDirArgv(path.join(d, "nope"), ["echo", "ran"]);
        const r = spawnSync(gone[0], gone.slice(1), { encoding: "utf8" });
        assert.notEqual(r.status, 0);
        assert.equal(r.stdout, "");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("moreMenu: select all / none / invert, then terminal and copy folder path; the select items only when there is something to pick", () => {
    assert.deepEqual(B.moreMenu(3, 1).filter(i => i.key).map(i => i.key), ["pick:all", "pick:none", "pick:invert", "terminal", "copydir"]);
    assert.deepEqual(B.moreMenu(0, 0).filter(i => i.key).map(i => i.key), ["terminal", "copydir"]);
    assert.ok(B.moreMenu(3, 0).find(i => i.key === "pick:none").dim);
});

const folderKeys = o => B.folderMenu(o).filter(i => i.key).map(i => i.key);
test("folderMenu: right click on empty space offers create, paste, undo, order, view, reload and the folder commands", () => {
    assert.deepEqual(folderKeys({ count: 3, picked: 1, undo: true }), ["new:folder", "new:file", "paste", "undo", "menu:sort", "menu:view", "reload", "pick:all", "pick:none", "pick:invert", "terminal", "copydir"]);
    assert.deepEqual(folderKeys({ count: 0, picked: 0, undo: true }), ["new:folder", "new:file", "paste", "undo", "menu:sort", "menu:view", "reload", "terminal", "copydir"]);
    const dim = (o, key) => !!B.folderMenu(o).find(i => i.key === key).dim;
    assert.ok(dim({ count: 1, picked: 0, undo: false }, "undo"));
    assert.ok(!dim({ count: 1, picked: 0, undo: true }, "undo"));
    assert.ok(!dim({ count: 1, picked: 1, undo: true }, "pick:none"));
});

test("folderMenu: a folder that did not open offers nothing that writes or picks", () => {
    assert.deepEqual(folderKeys({ bad: true, count: 3, picked: 1, undo: true }), ["menu:sort", "menu:view", "reload"]);
});

test("folderMenu: the window handles every key itself, none falls through to the view settings in silence", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    const from = src.indexOf("function picked(key"), body = src.slice(from, src.indexOf("function dropMenu(", from));
    for (const key of folderKeys({ count: 3, picked: 1, undo: true })) assert.ok(body.includes(`"${key}"`), key);
});

test("placeMenu: unpin and eject only where they apply, a drive not mounted yet can only be opened", () => {
    const keys = p => B.placeMenu(p).map(i => i.key.replace("place:", ""));
    assert.deepEqual(keys({ path: "/home/a" }), ["open", "tab", "copy"]);
    assert.deepEqual(keys({ path: "/home/a/x", pin: true }), ["open", "tab", "copy", "unpin"]);
    assert.deepEqual(keys({ path: "/run/media/a/USB", disk: true, eject: "eject" }), ["open", "tab", "copy", "eject"]);
    assert.deepEqual(keys({ path: "/mnt/D", disk: true, eject: "" }), ["open", "tab", "copy"]);
    assert.deepEqual(keys({ path: "/home/a/x%FF", pin: true }), ["open", "tab", "unpin"], "no copy that would empty the clipboard");
    assert.deepEqual(keys({ path: "volume:/dev/sdb1", dev: "/dev/sdb1" }), ["open", "tab"]);
});

test("the folder and sidebar menus are translated", () => {
    const { DICT } = require("../lib/i18n.js");
    const all = B.folderMenu({ count: 1, picked: 1, undo: true }).concat(B.placeMenu({ path: "/run/media/a/U", pin: true, eject: "eject" }));
    for (const i of all) if (i.label) assert.ok(DICT[i.label], i.label);
});

test("menuPos: a menu stays inside the window, one taller than it starts at the top edge", () => {
    assert.equal(B.menuPos(100, 200, 600, 8), 100);
    assert.equal(B.menuPos(500, 200, 600, 8), 392);
    assert.equal(B.menuPos(300, 578, 360, 8), 8);
    assert.equal(B.menuPos(2, 100, 360, 8), 8);
});

test("joins: a picked row joins the picked rows right above and below it, so a run is drawn as one block", () => {
    const e = ["a", "b", "c", "d", "e"].map(n => ({ p: "/" + n }));
    const on = { "/b": true, "/c": true, "/d": true };
    assert.deepEqual(B.joins(e, on, 1), { up: false, down: true });
    assert.deepEqual(B.joins(e, on, 2), { up: true, down: true });
    assert.deepEqual(B.joins(e, on, 3), { up: true, down: false });
    assert.deepEqual(B.joins(e, on, 0), { up: false, down: false });
    assert.deepEqual(B.joins(e, { "/a": true, "/e": true }, 4), { up: false, down: false });
});

test("mimeComment: the comment in the asked language, Simplified Chinese for zh, English when there is none", () => {
    const xml = '<mime-type type="application/pdf">\n  <comment>PDF document</comment>\n  <comment xml:lang="zh-Hant-TW">PDF 文件</comment>\n  <comment xml:lang="zh-Hans-CN">PDF 文档</comment>\n  <comment xml:lang="vi">Tài liệu PDF</comment>\n  <acronym>PDF</acronym>\n</mime-type>';
    assert.equal(B.mimeComment(xml, "vi"), "Tài liệu PDF");
    assert.equal(B.mimeComment(xml, "zh"), "PDF 文档");
    assert.equal(B.mimeComment(xml, "en"), "PDF document");
    assert.equal(B.mimeComment(xml.replace(/.*xml:lang="vi".*\n/, ""), "vi"), "PDF document");
    assert.equal(B.mimeComment("<comment>A &amp; B &lt;x&gt;</comment>", "en"), "A & B <x>");
    assert.equal(B.mimeComment("", "vi"), "");
});

test("mimeFilesArgv / parseMimeFiles: one read for many types, odd type names never reach the path", () => {
    const { execFileSync } = require("node:child_process");
    const os = require("node:os"), path = require("node:path"), fs = require("node:fs");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fb-mime-"));
    try {
        fs.mkdirSync(path.join(d, "mime/text"), { recursive: true });
        fs.writeFileSync(path.join(d, "mime/text/x-a.xml"), '<comment>A file</comment><comment xml:lang="vi">Tệp A</comment>');
        const a = B.mimeFilesArgv(["text/x-a", "../../etc/passwd", "text/x-missing", "text/x-a"]);
        assert.equal(a[0], "sh");
        assert.ok(a.indexOf("../../etc/passwd") < 0);
        assert.equal(a.filter(x => x === "text/x-a").length, 1);
        const out = execFileSync(a[0], a.slice(1), { encoding: "utf8", env: Object.assign({}, process.env, { XDG_DATA_HOME: d, XDG_DATA_DIRS: d }) });
        assert.deepEqual(B.parseMimeFiles(out, "vi"), { "text/x-a": "Tệp A", "text/x-missing": "" });
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("loadState keeps the four column widths when they look sane, the defaults otherwise", () => {
    const base = { view: "details", ext: true, compact: false, hidden: false, preview: false, check: false, card: true, sort: { key: "name", desc: false } };
    const text = B.saveState(B.tabs("/a"), Object.assign({ cols: [300, 140, 200, 80] }, base));
    assert.deepEqual(B.loadState(text, "/h", "").cols, [300, 140, 200, 80]);
    assert.deepEqual(B.loadState("", "/h", "").cols, B.COLS);
    for (const bad of [[1, 2, 3], [10, 140, 200, 80], [300, 140, 200, 99999], ["a", 1, 2, 3], "x"])
        assert.deepEqual(B.loadState(JSON.stringify({ v: 1, tabs: ["/a"], cols: bad }), "/h", "").cols, B.COLS, JSON.stringify(bad));
    assert.deepEqual(B.loadState(JSON.stringify({ v: 1, tabs: ["/a"], cols: [300.6, 140, 200, 80] }), "/h", "").cols, [301, 140, 200, 80]);
});

test("grouped by date: Explorer's buckets in local time, newest first, the week starting on Monday", () => {
    const now = new Date(2026, 11, 24, 15, 0).getTime();
    const at = (...a) => new Date(...a).getTime();
    const list = [[2025, 5, 1], [2026, 1, 2], [2026, 10, 10], [2026, 11, 3], [2026, 11, 15], [2026, 11, 21, 9], [2026, 11, 23, 23], [2026, 11, 24, 10]]
        .map((d, i) => ({ p: "/" + i, n: String(i), t: at(...d) }));
    const newest = ["Hôm nay", "Hôm qua", "Đầu tuần này", "Tuần trước", "Đầu tháng này", "Tháng trước", "Đầu năm nay", "Lâu rồi"];
    assert.deepEqual(B.grouped(list, "date", { now }).map(e => e.g), newest, "newest first unless asked");
    assert.deepEqual(B.grouped(list, "date", { now, desc: true }).map(e => e.g), newest);
    assert.deepEqual(B.grouped(list, "date", { now, desc: false }).map(e => e.g), newest.slice().reverse());
    assert.equal(B.grouped([{ p: "/a", n: "a", s: 1 }, { p: "/b", n: "b", s: 0 }], "size", { desc: true })[0].g, "Rất nhỏ");
    assert.equal(list[0].g, undefined);
});

test("grouped by name, size and type keeps the order inside each group", () => {
    const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
    const names = ["2x", "Ảnh", "bé", "Đen", "kem", "Quả", "zeta", "_x"].map(n => ({ p: "/" + n, n }));
    assert.deepEqual(B.grouped(names, "name", { fold }).map(e => e.g + ":" + e.n),
        ["0 – 9:2x", "A – H:Ảnh", "A – H:bé", "A – H:Đen", "I – P:kem", "Q – Z:Quả", "Q – Z:zeta", "Khác:_x"]);
    const KB = 1024, MB = KB * KB;
    const sizes = [{ p: "/d", n: "d", d: true }, { p: "/0", n: "0", s: 0 }, { p: "/a", n: "a", s: 5 * KB }, { p: "/b", n: "b", s: 900 * KB },
        { p: "/c", n: "c", s: 20 * MB }, { p: "/e", n: "e", s: 512 * MB }, { p: "/f", n: "f", s: 2048 * MB }, { p: "/h", n: "h", s: 8192 * MB }];
    assert.deepEqual(B.grouped(sizes.slice().reverse(), "size", {}).map(e => e.g),
        ["Thư mục", "Trống", "Rất nhỏ", "Nhỏ", "Vừa", "Lớn", "Rất lớn", "Khổng lồ"]);
    const typed = [{ p: "/1", n: "1", m: "text/markdown" }, { p: "/2", n: "2", d: true }, { p: "/3", n: "3", m: "image/png" }, { p: "/4", n: "4" }, { p: "/5", n: "5", m: "text/markdown" }];
    assert.deepEqual(B.grouped(typed, "type", { kinds: { "text/markdown": "Markdown document", "image/png": "Ảnh PNG" } }).map(e => e.g + ":" + e.n),
        ["Thư mục:2", "Ảnh PNG:3", "Không rõ:4", "Markdown document:1", "Markdown document:5"]);
    assert.strictEqual(B.grouped(typed, "none", {}), typed);
    assert.deepEqual(B.groupCounts(B.grouped(typed, "type", {})), { "Thư mục": 1, "image/png": 1, "Không rõ": 1, "text/markdown": 2 });
});

test("Sort menu offers Group by; applyMenu and the saved state keep a known group only", () => {
    const st = { sort: { key: "name", desc: false }, group: "none" };
    const keys = B.sortMenu(st.sort, "date").filter(i => i.key && i.key.startsWith("group:"));
    assert.deepEqual(keys.map(i => i.key), ["group:none", "group:name", "group:date", "group:type", "group:size"]);
    assert.deepEqual(keys.filter(i => i.check === 1).map(i => i.key), ["group:date"]);
    assert.equal(B.applyMenu(st, "group:type").group, "type");
    assert.strictEqual(B.applyMenu(st, "group:bogus"), st);
    const base = { view: "details", ext: true, compact: false, hidden: false, preview: false, check: false, card: true, sort: { key: "name", desc: false } };
    assert.equal(B.loadState(B.saveState(B.tabs("/a"), Object.assign({ group: "size" }, base)), "/h", "").group, "size");
    assert.equal(B.loadState(JSON.stringify({ v: 1, tabs: ["/a"], group: "x" }), "/h", "").group, "none");
});

test("boxPick: the items under the box become the selection, with Ctrl they join the selection the drag started from", () => {
    const e = ["a", "b", "c", "d", "e"].map(n => ({ p: "/" + n }));
    const base = { sel: ["/a"], anchor: 0 };
    assert.deepEqual(B.boxPick(base, e, [3, 1, 2, 2, -1, 9], false), { sel: ["/b", "/c", "/d"], anchor: 1 });
    assert.deepEqual(B.boxPick(base, e, [3], true), { sel: ["/a", "/d"], anchor: 3 });
    assert.deepEqual(B.boxPick({ sel: ["/a", "/d"], anchor: 0 }, e, [3], true), { sel: ["/a"], anchor: 0 }, "Ctrl over a picked item unpicks it, as in Explorer");
    assert.deepEqual(B.boxPick(base, e, [], false), { sel: [], anchor: -1 });
});

test("boxPoints: sample points every half cell across the box, edges included, in content coordinates", () => {
    const pts = B.boxPoints({ x: 10, y: 20, w: 100, h: 30 }, 40, 32);
    assert.deepEqual(pts[0], { x: 10, y: 20 });
    assert.ok(pts.some(p => p.x === 110 && p.y === 50));
    assert.ok(pts.every(p => p.x >= 10 && p.x <= 110 && p.y >= 20 && p.y <= 50));
    assert.equal(B.boxPoints({ x: 0, y: 0, w: 0, h: 0 }, 40, 32).length, 1);
    assert.ok(B.boxPoints({ x: 0, y: 0, w: 1e6, h: 1e6 }, 1, 1).length <= 4096, "bounded");
});

test("togglePin: adds a folder at the end or takes it away, absolute paths only, at most MAX_PINS", () => {
    assert.deepEqual(B.togglePin([], "/a"), ["/a"]);
    assert.deepEqual(B.togglePin(["/a", "/b"], "/a"), ["/b"]);
    assert.deepEqual(B.togglePin(["/a"], "rel"), ["/a"]);
    const full = Array.from({ length: B.MAX_PINS }, (_, i) => "/p" + i);
    assert.deepEqual(B.togglePin(full, "/new"), full);
});

test("menuItems offers pin for a folder that is not pinned, unpin for one that is, nothing for files", () => {
    assert.deepEqual(B.menuItems({ d: true, p: "/h/a" }, []), ["open", "tab", "pin", "copy"]);
    assert.deepEqual(B.menuItems({ d: true, p: "/h/a" }, ["/h/a"]), ["open", "tab", "unpin", "copy"]);
    assert.deepEqual(B.menuItems({ p: "/h/a.txt", m: "text/plain" }, ["/h/a.txt"]), ["open", "with", "copy"]);
});

test("loadState keeps the pinned folders: absolute, unique, at most MAX_PINS", () => {
    const base = { view: "details", ext: true, compact: false, hidden: false, preview: false, check: false, card: true, sort: { key: "name", desc: false } };
    assert.deepEqual(B.loadState(B.saveState(B.tabs("/a"), Object.assign({ pins: ["/x", "/y"] }, base)), "/h", "").pins, ["/x", "/y"]);
    assert.deepEqual(B.loadState(JSON.stringify({ v: 1, tabs: ["/a"], pins: ["/x", "rel", 3, "/x", "/z"] }), "/h", "").pins, ["/x", "/z"]);
    assert.deepEqual(B.loadState("", "/h", "").pins, []);
    const many = Array.from({ length: B.MAX_PINS + 5 }, (_, i) => "/p" + i);
    assert.equal(B.loadState(JSON.stringify({ v: 1, tabs: ["/a"], pins: many }), "/h", "").pins.length, B.MAX_PINS);
});

test("drives: devices under /mnt, /media and /run/media, Sell's cloud drives and network shares, each once, with readable names", () => {
    const text = [
        "/dev/nvme0n1p2 / btrfs rw 0 0", "/dev/nvme0n1p1 /boot vfat rw 0 0", "/dev/nvme0n1p2 /home btrfs rw 0 0",
        "/dev/sda1 /mnt/data btrfs rw 0 0", "/dev/sdb1 /mnt/games btrfs rw 0 0", "/dev/sdc1 /run/media/u/My\\040Disk vfat rw 0 0",
        "sell-onedrive /mnt/data/OneDrive fuse.onedrive rw 0 0", "sell-gdrive /mnt/data/GoogleDrive fuse.gdrive rw 0 0",
        "//nas/share /mnt/nas cifs rw 0 0", "host:/srv /media/nfs nfs4 rw 0 0", "u@h:/ /home/u/remote fuse.sshfs rw 0 0",
        "tmpfs /tmp tmpfs rw 0 0", "gvfsd-fuse /run/user/1000/gvfs fuse.gvfsd-fuse rw 0 0", "/dev/sda1 /mnt/data btrfs rw 0 0", "broken"].join("\n");
    assert.deepEqual(B.drives(text), [
        { kind: "drive", name: "data", path: "/mnt/data", eject: "" }, { kind: "drive", name: "games", path: "/mnt/games", eject: "" }, { kind: "drive", name: "My Disk", path: "/run/media/u/My Disk", eject: "eject" },
        { kind: "cloud", name: "Google Drive", path: "/mnt/data/GoogleDrive", eject: "", account: "gdrive" }, { kind: "cloud", name: "OneDrive", path: "/mnt/data/OneDrive", eject: "", account: "onedrive" },
        { kind: "network", name: "nas", path: "/mnt/nas", eject: "umount" }, { kind: "network", name: "nfs", path: "/media/nfs", eject: "umount" }, { kind: "network", name: "remote", path: "/home/u/remote", eject: "fuse" }]);
    assert.deepEqual(B.drives(""), []);
    assert.equal(B.mountsArgv()[0], "sh");
});

test("drives sorts each group by name, as the mount order says nothing to the user", () => {
    const text = ["/dev/sdb1 /mnt/x btrfs rw 0 0", "/dev/sdf1 /mnt/b btrfs rw 0 0", "/dev/sda1 /mnt/m btrfs rw 0 0", "/dev/sdd1 /mnt/d10 ext4 rw 0 0", "/dev/sde1 /mnt/d9 ext4 rw 0 0"].join("\n");
    assert.deepEqual(B.drives(text).map(d => d.name), ["b", "d9", "d10", "m", "x"]);
});

test("spaceArgv / parseSpace: one df for every drive, paths with spaces, a stuck share cannot hang it", () => {
    const a = B.spaceArgv(["/", "/mnt/My Disk"]);
    assert.equal(a[0], "sh");
    assert.ok(a.join(" ").indexOf("timeout") >= 0);
    assert.deepEqual(a.slice(-2), ["/", "/mnt/My Disk"]);
    const text = "Mounted on       1B-blocks         Used        Avail\n/              495810760704 146066227200 348373909504\n/mnt/My Disk    1000 250 750\nbad line\n/mnt/z 0 0 0\n";
    assert.deepEqual(B.parseSpace(text), { "/": { size: 495810760704, used: 146066227200, avail: 348373909504 }, "/mnt/My Disk": { size: 1000, used: 250, avail: 750 } });
    assert.deepEqual(B.parseSpace(""), {});
});

test("spaceShare: used share for the bar, warn when nearly full", () => {
    assert.deepEqual(B.spaceShare({ size: 1000, used: 250, avail: 750 }), { used: 0.25, warn: false });
    assert.deepEqual(B.spaceShare({ size: 1000, used: 950, avail: 50 }), { used: 0.95, warn: true });
    assert.deepEqual(B.spaceShare({ size: 1000, used: 900, avail: 50 }), { used: 0.95, warn: true }, "reserved blocks count as used, as the free space is what matters");
    assert.equal(B.spaceShare(null), null);
});

test("subdirsArgv / parseSubdirs: the folders right inside, links to folders too, natural order, hidden ones only when asked", () => {
    const { execFileSync } = require("node:child_process");
    const os = require("node:os"), path = require("node:path"), fs = require("node:fs");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "fb-sub "));
    try {
        for (const n of ["b10", "b9", ".hid", "a b", "c%20d", "e%"]) fs.mkdirSync(path.join(d, n));
        fs.writeFileSync(path.join(d, "file.txt"), "");
        fs.symlinkSync(path.join(d, "b9"), path.join(d, "link"));
        const a = B.subdirsArgv(B.encode(d));
        assert.equal(a[0], "sh");
        const out = execFileSync(a[0], a.slice(1), { encoding: "utf8" });
        assert.deepEqual(B.parseSubdirs(out, d, false).map(e => e.name), ["a b", "b9", "b10", "c%20d", "e%", "link"]);
        assert.deepEqual(B.parseSubdirs(out, d, true).map(e => e.name), [".hid", "a b", "b9", "b10", "c%20d", "e%", "link"]);
        const kids = B.parseSubdirs(out, B.encode(d), false);
        for (const k of kids) assert.equal(B.realPath(k.path), d + "/" + k.name, "the path of a child opens and copies as itself");
        assert.equal(B.realPath(B.parseSubdirs(out, "/", false)[0].path), "/a b");
        const none = B.subdirsArgv("/x%FF");
        assert.equal(execFileSync(none[0], none.slice(1), { encoding: "utf8", cwd: d }), "", "a path that is not valid text does not list the current folder");
        const gone = B.subdirsArgv(path.join(d, "nope"));
        assert.equal(execFileSync(gone[0], gone.slice(1), { encoding: "utf8" }), "");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("parseSubdirs drops names that are not valid text and stops at MAX_SUBDIRS", () => {
    assert.deepEqual(B.parseSubdirs("ok\u0000bad\ufffd\u0000", "/x", false).map(e => e.name), ["ok"]);
    const many = Array.from({ length: B.MAX_SUBDIRS + 7 }, (_, i) => "d" + i).join("\u0000");
    assert.equal(B.parseSubdirs(many, "/x", false).length, B.MAX_SUBDIRS);
});

test("treeRows: opened folders show their children right below, one level deeper, the deeper ones too", () => {
    const top = [{ path: "/h", name: "h" }, { head: "Máy tính" }, { path: "/", name: "Hệ thống" }];
    const kids = { "/h": [{ path: "/h/a", name: "a" }, { path: "/h/b", name: "b" }], "/h/a": [{ path: "/h/a/x", name: "x" }], "/": [] };
    const rows = B.treeRows(top, { "/h": true, "/h/a": true, "/": true }, kids);
    assert.deepEqual(rows.map(r => (r.head || r.path) + ":" + (r.depth || 0) + (r.open ? "+" : "")), ["/h:0+", "/h/a:1+", "/h/a/x:2", "/h/b:1", "Máy tính:0", "/:0+"]);
    assert.deepEqual(B.treeRows(top, {}, kids).map(r => r.head || r.path), ["/h", "Máy tính", "/"]);
    assert.equal(B.treeRows(top, { "/h": true }, {})[0].loading, true, "opened but not read yet");
});

test("typeCommands: Set as background only for what the shell's wallpaper takes (an SVG was offered and silently ignored)", () => {
    const W = require("../lib/wallpaper.js");
    assert.deepEqual(B.typeCommands({ p: "/h/a.png", m: "image/png" }, W.kind).map(c => c.key), ["wallpaper"]);
    assert.deepEqual(B.typeCommands({ p: "/h/a.mp4", m: "video/mp4" }, W.kind).map(c => c.key), ["wallpaper"]);
    assert.deepEqual(B.typeCommands({ p: "/h/logo.svg", m: "image/svg+xml" }, W.kind), []);
    assert.deepEqual(B.typeCommands({ p: "/h/a.txt", m: "text/plain" }, W.kind), []);
    assert.deepEqual(B.typeCommands({ p: "/h/d.png", d: true, m: "image/png" }, W.kind), []);
    assert.deepEqual(B.typeCommands({ p: "/h/a%FF.png", m: "image/png" }, W.kind), []);
    assert.deepEqual(B.typeCommands({ p: "/h/a.png", m: "image/png" }), [], "without the shell's rule nothing is offered");
    assert.deepEqual(B.typeCommands(null, W.kind), []);
    assert.deepEqual(B.menuItems({ p: "/h/a.png", m: "image/png" }, [], W.kind), ["open", "with", "wallpaper", "copy"]);
});

test("imageMetaArgv / parseImageMeta: picture size from file's header line, the EXIF date in local time, nothing when odd", () => {
    const a = B.imageMetaArgv("/h/a b.jpg");
    assert.equal(a[0], "sh");
    assert.equal(a[a.length - 1], "/h/a b.jpg");
    assert.ok(a.join(" ").indexOf("timeout") >= 0);
    assert.deepEqual(B.parseImageMeta("PNG image data, 1920 x 1080, 8-bit/color RGBA, non-interlaced\n"), { w: 1920, h: 1080, taken: 0 });
    assert.deepEqual(B.parseImageMeta("JPEG image data, JFIF standard 1.01, resolution (DPI), density 72x72, segment length 16, precision 8, 4000x3000, components 3\n2024:05:01 10:20:30\n"),
        { w: 4000, h: 3000, taken: new Date(2024, 4, 1, 10, 20, 30).getTime() });
    assert.deepEqual(B.parseImageMeta("data\n0000:00:00 00:00:00\n"), { w: 0, h: 0, taken: 0 });
    assert.deepEqual(B.parseImageMeta(""), { w: 0, h: 0, taken: 0 });
});

test("tipRows: type, date modified, size for a file, each with how to show it; a folder has no size; type falls back to the MIME type", () => {
    const kinds = { "image/png": "Ảnh PNG" };
    assert.deepEqual(B.tipRows({ p: "/h/a.png", m: "image/png", t: 1000, s: 2048 }, kinds), [["Loại", "Ảnh PNG", "text"], ["Ngày sửa", 1000, "date"], ["Kích thước", 2048, "size"]]);
    assert.deepEqual(B.tipRows({ p: "/h/x.q", m: "application/x-q", t: 5, s: 0 }, kinds), [["Loại", "application/x-q", "text"], ["Ngày sửa", 5, "date"], ["Kích thước", 0, "size"]]);
    assert.deepEqual(B.tipRows({ p: "/h/d", d: true, t: 7 }, kinds), [["Loại", "Thư mục", "word"], ["Ngày sửa", 7, "date"]]);
    assert.deepEqual(B.tipRows({ p: "/h/b", b: true, t: 0 }, kinds), [["Loại", "Liên kết hỏng", "word"]]);
    assert.deepEqual(B.tipRows(null, kinds), []);
});

test("loadState: several folders given (a file manager gets %F) open one tab each, the first current, at most MAX_TABS", () => {
    const back = B.loadState(JSON.stringify({ v: 1, tabs: ["/saved"], view: "details" }), "/h", ["/a", "/b"]);
    assert.deepEqual(back.tabSet.tabs.map(t => t.hist), [["/a"], ["/b"]]);
    assert.equal(back.tabSet.current, 0);
    assert.equal(back.tabSet.next, 3);
    assert.equal(back.view, "details");
    assert.deepEqual(B.loadState("", "/h", []).tabSet.tabs.map(t => t.hist), [["/h"]]);
    assert.deepEqual(B.loadState("", "/h", ["/a"]).tabSet, B.loadState("", "/h", "/a").tabSet);
    assert.equal(B.loadState("", "/h", Array.from({ length: 40 }, (_, i) => "/g" + i)).tabSet.tabs.length, B.MAX_TABS);
    assert.deepEqual(B.loadState("", "/h", ["rel", "/ok"]).tabSet.tabs.map(t => t.hist), [["/ok"]]);
});

test("writeItems: cut, copy, rename for anything; trash only with a path gio can take (not for a name that is not UTF-8); share for a real file", () => {
    assert.deepEqual(B.writeItems({ p: "/h/a.txt" }), ["cut", "copyItem", "rename", "share", "trash"]);
    assert.deepEqual(B.writeItems({ p: "/h/d", d: true }), ["cut", "copyItem", "rename", "trash"]);
    assert.deepEqual(B.writeItems({ p: "/h/gone", b: true, l: true }), ["cut", "copyItem", "rename", "trash"]);
    assert.deepEqual(B.writeItems({ p: "/h/a%FF.txt" }), ["cut", "copyItem", "rename"]);
    assert.deepEqual(B.writeItems(null), []);
});

test("pinName: a pinned folder shows its real name, not the encoded path", () => {
    assert.equal(B.pinName("/h/th%C6%B0%20m%E1%BB%A5c"), "thư mục");
    assert.equal(B.pinName("/h/a%25b"), "a%b");
    assert.equal(B.pinName("/"), "/");
});

test("ejectArgv: a USB drive is ejected (powered off), a FUSE share unmounted by the user, a kernel share tried with umount; nothing for the rest", () => {
    assert.deepEqual(B.ejectArgv({ path: "/run/media/u/My Disk", eject: "eject" }), ["timeout", "60", "gio", "mount", "-e", "/run/media/u/My Disk"]);
    assert.deepEqual(B.ejectArgv({ path: "/home/u/remote", eject: "fuse" }), ["timeout", "60", "fusermount3", "-u", "/home/u/remote"]);
    assert.deepEqual(B.ejectArgv({ path: "/mnt/nas", eject: "umount" }), ["timeout", "60", "umount", "/mnt/nas"]);
    assert.equal(B.ejectArgv({ path: "/mnt/data", eject: "" }), null);
    assert.equal(B.ejectArgv({ path: "rel", eject: "eject" }), null);
    assert.equal(B.ejectArgv(null), null);
});

test("inside: a folder is inside a drive when it is the drive or under it", () => {
    assert.equal(B.inside("/run/media/u/D/x", "/run/media/u/D"), true);
    assert.equal(B.inside("/run/media/u/D", "/run/media/u/D"), true);
    assert.equal(B.inside("/run/media/u/D2", "/run/media/u/D"), false);
});

test("an entry's n is already the shown name: the Files app never decodes it again (%41 stays %41, not A)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const dir = path.join(__dirname, "../modules/apps/files");
    const twice = fs.readdirSync(dir).filter(f => f.endsWith(".qml")).flatMap(f =>
        fs.readFileSync(path.join(dir, f), "utf8").split("\n").map((l, i) => ({ f, i: i + 1, l }))
            .filter(x => /FB\.shown\([^()]*\.n\)/.test(x.l)).map(x => `${x.f}:${x.i}`));
    assert.deepEqual(twice, []);
    assert.equal(B.shown("%2541 ph%E1%BA%A7n.txt"), "%41 phần.txt");
});

test("keepShown: what is picked is cut down to what is on screen, and the Shift anchor follows its item by path", () => {
    const old = [{ p: "/a" }, { p: "/xb" }, { p: "/xc" }, { p: "/xd" }];
    const now = [{ p: "/xb" }, { p: "/xc" }, { p: "/xd" }];
    assert.deepEqual(B.keepShown({ sel: ["/xc"], anchor: 2 }, old, now), { sel: ["/xc"], anchor: 1 });
    assert.deepEqual(B.pick(B.keepShown({ sel: ["/xc"], anchor: 2 }, old, now), now, 2, "range").sel, ["/xc", "/xd"]);
    assert.deepEqual(B.keepShown({ sel: ["/a", "/xc"], anchor: 0 }, old, now), { sel: ["/xc"], anchor: -1 });
    assert.deepEqual(B.keepShown({ sel: ["/a"], anchor: 0 }, old, []), { sel: [], anchor: -1 });
    const st = { sel: ["/xb"], anchor: 1 };
    assert.equal(B.keepShown(st, old, old), st);
    assert.deepEqual(B.keepShown({ sel: ["/c"], anchor: 1 }, [{ head: "x" }, { p: "/c" }], [{ p: "/c" }]), { sel: ["/c"], anchor: 0 });
});

test("follow: after the list changes the keyboard cursor stays on the same item, else the first picked one, else nowhere", () => {
    const now = [{ p: "/aaa" }, { p: "/bbb" }, { p: "/ccc" }, { p: "/ddd" }];
    assert.equal(B.follow(now, "/ddd", []), 3);
    assert.equal(B.follow(now, "/gone", ["/zzz", "/ccc", "/bbb"]), 1);
    assert.equal(B.follow(now, "", []), -1);
    assert.equal(B.follow([{ head: "x" }, { p: "/a" }], "/a", []), 1);
});

test("EntryView keeps its cursor on the same item across reloads and picks only when a key or a click moves it", () => {
    const v = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/EntryView.qml"), "utf8");
    assert.match(v, /if \(!clicking && keyMoving && currentIndex >= 0\) picking\(currentIndex, "one"\)/);
    assert.match(v, /onEntriesChanged: \{ Qt\.callLater\(follow\); thumbTimer\.restart\(\); \}/);
    assert.equal((v.match(/onEntriesChanged:/g) || []).length, 1);
    assert.ok(!/curPath = currentEntry/.test(v), "currentEntry is a binding that may still hold the old item");
    assert.equal((v.match(/curPath = FB\.pathAt\(entries, currentIndex\)/g) || []).length, 2);
    assert.match(v, /currentIndex = FB\.follow\(entries, curPath, pickState\.sel\)/);
    assert.match(v, /if \(!pickState\.sel\.length && FB\.isMoveKey\(e\.key\)/);
    for (const k of [0x01000012, 0x01000013, 0x01000014, 0x01000015]) assert.ok(B.isMoveKey(k), "arrow " + k);
    for (const k of [0x01000010, 0x01000011, 0x01000016, 0x01000017]) assert.ok(!B.isMoveKey(k), "Home, End, PageUp, PageDown jump instead: " + k);
    assert.match(v, /view\.positionViewAtIndex\(view\.currentIndex, GridView\.Contain\);\n\s*if \(!pickState\.sel\.length && view\.currentIndex >= 0\) \{ curPath = FB\.pathAt\(entries, view\.currentIndex\); picking\(view\.currentIndex, "one"\); \}/);
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    assert.match(w, /onShownChanged:[^\n]*FB\.keepShown\(pickState, lastShown, shown\)/);
});

test("helper bookkeeping: a request waits until its last event, and a dead helper fails every waiting request instead of replaying it", () => {
    let w = B.waiting([], JSON.stringify({ id: 4, op: "copy" }));
    w = B.waiting(w, JSON.stringify({ op: "watch", dirs: [] }));
    w = B.waiting(w, JSON.stringify({ id: 5, op: "lstat" }));
    assert.deepEqual(w, [4, 5]);
    assert.equal(B.lineId(JSON.stringify({ id: 7, op: "list" })), 7);
    assert.equal(B.lineId(JSON.stringify({ op: "watch" })), undefined);
    assert.equal(B.lineId("not json"), undefined);
    assert.deepEqual(B.settled(w, { ev: "progress", id: 4 }), [4, 5]);
    assert.deepEqual(B.settled(w, { ev: "clash", id: 4 }), [4, 5]);
    assert.deepEqual(B.settled(w, { ev: "done", id: 4 }), [5]);
    for (const ev of ["list", "error", "link", "lstat", "cloudstate"]) assert.deepEqual(B.settled([5], { ev, id: 5 }), []);
    let many = [];
    for (let i = 1; i <= 720; i++) { many = B.waiting(many, JSON.stringify({ id: i, op: "cloud", do: "state" })); many = B.settled(many, { ev: "cloudstate", id: i }); }
    assert.deepEqual(many, []);
    assert.deepEqual(B.waiting([], JSON.stringify({ id: 4, op: "answer", do: "skip" })), []);
    assert.deepEqual(B.waiting([], JSON.stringify({ id: 4, op: "cancel" })), []);
    let q = [];
    for (let i = 0; i < 60; i++) q = B.enqueue(q, JSON.stringify({ op: "thumbs", src: [String(i)] }), 50);
    q = B.enqueue(q, JSON.stringify({ id: 9, op: "list" }), 50);
    for (let i = 0; i < 60; i++) q = B.enqueue(q, JSON.stringify({ op: "watch", dirs: [String(i)] }), 50);
    assert.equal(q.length, 51);
    assert.ok(q.some(l => JSON.parse(l).id === 9), "a request someone waits for is never dropped");
    const O = require("../lib/fileops.js");
    assert.notEqual(O.errorKey("dead"), O.errorKey("other"));
    const h = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FilesHelper.qml"), "utf8");
    assert.match(h, /const id = FB\.lineId\(line\);\n\s*if \(dead && id !== undefined\) \{ Qt\.callLater\(\(\) => failed\(id, "dead"\)\); return; \}/);
    assert.match(h, /for \(const id of gone\) root\.failed\(id, "dead"\);/);
    assert.match(h, /else queue = FB\.enqueue\(queue, line, 50\);/);
});

test("helperArgv: a build that went fine says nothing on stderr, so a later crash message is not 'ok'; a failed build still explains itself", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), cp = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "helper-"));
    fs.mkdirSync(path.join(d, "scripts"));
    const run = build => {
        fs.writeFileSync(path.join(d, "scripts/files-build.sh"), build);
        const a = B.helperArgv(d, d);
        return cp.spawnSync(a[0], a.slice(1), { encoding: "utf8" });
    };
    fs.writeFileSync(path.join(d, "sell-files"), "#!/bin/sh\necho crashed >&2\nexit 2\n", { mode: 0o755 });
    let r = run("echo ok\n");
    assert.equal(r.stderr, "crashed\n");
    fs.rmSync(path.join(d, "sell-files"));
    r = run("echo 'go: not found'\nexit 3\n");
    assert.equal(r.status, 4);
    assert.equal(r.stderr, "go: not found\n");
    fs.rmSync(d, { recursive: true });
});

test("the name-clash box takes the keyboard while it is up: Esc stops, Enter does what the lit button says, nothing reaches the files behind it", () => {
    const fs = require("node:fs"), path = require("node:path");
    const c = fs.readFileSync(path.join(__dirname, "../modules/apps/files/ClashDialog.qml"), "utf8");
    assert.match(c, /Keys\.onPressed: e => \{\n[^\n]*Key_Backtab\) \{ e\.accepted = false; return; \}\n\s*e\.accepted = true;\n\s*if \(e\.isAutoRepeat\) return;\n\s*if \(e\.key === Qt\.Key_Escape\) answered\("stop", false\);\n\s*else if \(e\.key === Qt\.Key_Return \|\| e\.key === Qt\.Key_Enter\) answered\(main, all\);/);
    const w = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    assert.match(w, /readonly property bool modal: shareDialog\.visible \|\| packDialog\.visible \|\| archiveDialog\.visible \|\| fileJobs\.locked !== null \|\| nameDialog\.visible \|\| fileJobs\.clash !== null/);
    assert.match(w, /Keys\.onPressed: e => \{\n\s*if \(win\.modal\) return;/);
    assert.match(w, /onAnswered: \(how, all\) => fileJobs\.answer\(how, all\)/);
    assert.match(c, /onClashChanged: if \(clash\) \{ all = false; onlyNewer = false; keep = ""; forceActiveFocus\(\); .* \} else done\(\)/);
    assert.match(w, /onDone: win\.focusList\(\)/);
    assert.match(c, /e\.accepted = true;\n\s*if \(e\.isAutoRepeat\) return;/);
});

test("the computer in the file window is not called a calculator in other languages", () => {
    const fs = require("node:fs"), dir = require("node:path").join(__dirname, "../modules/apps/files");
    for (const f of fs.readdirSync(dir)) assert.doesNotMatch(fs.readFileSync(dir + "/" + f, "utf8"), /I18n\.tr\("Máy tính"\)/, f);
});

test("pathAt: the path of an item by index, empty for headers and out of range", () => {
    assert.equal(B.pathAt([{ p: "/a" }, { head: "x" }], 0), "/a");
    assert.equal(B.pathAt([{ p: "/a" }, { head: "x" }], 1), "");
    assert.equal(B.pathAt([{ p: "/a" }], 5), "");
    assert.equal(B.pathAt([{ p: "/a" }], -1), "");
});

test("thumbRange: thumbnails are asked for what is on screen plus a page either side, in the order shown, skipping ones already made", () => {
    const list = Array.from({ length: 1000 }, (_, i) => ({ p: "/f" + i, m: "image/png" }));
    list[505] = { head: "x" };
    list[506] = { p: "/dir", d: true, m: "inode/directory" };
    const got = B.thumbRange(list, 500, 520, { "/f510": B.thumbStamp(list[510]) });
    assert.deepEqual(got.slice(0, 18).map(e => e.p), Array.from({ length: 21 }, (_, i) => "/f" + (500 + i)).filter(p => !["/f505", "/f506", "/f510"].includes(p)), "what is on screen comes first");
    assert.ok(got.some(e => e.p === "/f479") && got.some(e => e.p === "/f541"));
    assert.ok(!got.some(e => e.p === "/f510" || e.p === "/dir" || !e.p));
    assert.equal(B.thumbRange(list, -1, -1, {}).length, 200);
    assert.equal(B.thumbRange(list, -1, -1, {})[0].p, "/f0");
    const big = Array.from({ length: 1000 }, (_, i) => ({ p: "/f" + i, m: "image/png" }));
    const wide = B.thumbRange(big, 400, 519, {}).map(e => e.p);
    for (let i = 400; i <= 519; i++) assert.ok(wide.includes("/f" + i), "on screen " + i);
    assert.ok(B.thumbRange(big, -1, 699, {}).some(e => e.p === "/f699"), "a group heading at the top still asks for what is shown");
    assert.ok(B.thumbRange(big, -1, 699, {}).some(e => e.p === "/f650"));
    assert.equal(B.thumbRange(big, 680, -1, {})[0].p, "/f680");
    const changed = Object.assign({}, big[3], { t: 99 });
    assert.equal(B.thumbRange([changed], 0, 0, { "/f3": B.thumbStamp(big[3]) }).length, 1, "a picture rewritten under the same name is asked for again");
    const v = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/EntryView.qml"), "utf8");
    assert.match(v, /wantThumbs\(FB\.thumbRange\(entries, /);
    assert.match(v, /onContentYChanged: thumbTimer\.restart\(\)/);
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    assert.match(w, /onWantThumbs: list => helper\.thumbs\(list\)/);
    assert.match(w, /made\[path\] = FB\.thumbStamp\(e\);/);
    assert.match(v, /, made\)\);/);
    assert.ok(!/helper\.thumbs\(list\);/.test(w), "a listing no longer asks for the first 200 by name");
});

test("unpicked: what the chooser starts (a terminal, an app, gio open) does not inherit the chooser's request, so a file manager opened from it is a file manager", () => {
    const a = B.unpicked(["sh", "-c", 'echo "${SELL_PICK-none} ${SELL_PICK_OUT-none}"']);
    const r = require("node:child_process").spawnSync(a[0], a.slice(1), { encoding: "utf8", env: { ...process.env, SELL_PICK: "{}", SELL_PICK_OUT: "/x" } });
    assert.equal(r.stdout, "none none\n");
    assert.equal(B.unpicked(null), null);
    const fs = require("node:fs"), path = require("node:path");
    const w = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    assert.match(w, /Quickshell\.execDetached\(FB\.unpicked\(FB\.inDirArgv\(dir, \[L\.terminalOf\(userConfig\)\]\)\)\)/);
    assert.match(w, /Quickshell\.execDetached\(FB\.unpicked\(\["gio", "open", FB\.uri\(e\.p\)\]\)\)/);
    const m = fs.readFileSync(path.join(__dirname, "../modules/apps/files/EntryMenu.qml"), "utf8");
    assert.match(m, /if \(a\) Quickshell\.execDetached\(FB\.unpicked\(a\)\);/);
});

test("a folder read only in part shows what was read and says the list may be missing some (C2)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const helper = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FilesHelper.qml"), "utf8");
    const win = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    assert.match(helper, /signal listed\(int id, string dir, var entries, bool partial\)/);
    assert.match(helper, /if \(m\.ev === "list"\) listed\(m\.id, m\.dir, m\.entries \|\| \[\], m\.partial === true\);/);
    assert.match(win, /onListed: \(id, dir, list, partial\) => \{/);
    assert.match(win, /if \(partial\) win\.say\(I18n\.tr\("Không đọc hết được thư mục này: danh sách có thể thiếu mục"\)\);/);
    assert.match(fs.readFileSync(path.join(__dirname, "../files/main.go"), "utf8"), /"partial": part != nil/);
});

test("a folder shown again keeps its cloud marks until the new ones arrive", () => {
    const old = [{ p: "/a", c: "online" }, { p: "/b", c: "pinned", k: true }];
    const now = B.keepMarks([{ p: "/a" }, { p: "/b" }, { p: "/new" }], old);
    assert.deepEqual(now.map(e => e.c), ["online", "pinned", undefined]);
    assert.equal(B.withMarks(now, [{ p: "/a", c: "online" }, { p: "/b", c: "pinned", k: true }]), now, "nothing changed: the same list, so the view is not rebuilt");
    assert.deepEqual(B.withMarks(now, [{ p: "/a", c: "available" }]).map(e => [e.c, !!e.k]), [["available", false], [undefined, false], [undefined, false]]);
});

test("a new or just arrived item takes the keyboard cursor together with the selection", () => {
    const read = f => require("fs").readFileSync(require("path").join(__dirname, "../modules/apps/files", f), "utf8");
    assert.match(read("EntryView.qml"), /function stand\(path: string\): void \{ curPath = path; Qt\.callLater\(follow\); \}/);
    const w = read("FilesWindow.qml");
    assert.match(w, /win\.pickState = \{ sel: \[win\.wantPick\], anchor: -1 \}; view\.stand\(win\.wantPick\);/);
    assert.match(w, /if \(there\.length\) \{ win\.pickState = \{ sel: there, anchor: -1 \}; view\.stand\(there\[0\]\); \}/);
});

test("the trash is a place of its own: kept in tabs, no parent folder, no path to copy", () => {
    const T = require("../lib/trash.js");
    assert.equal(B.TRASH, T.ADDRESS);
    assert.equal(B.title(B.TRASH, "/home/u").kind, "trash");
    assert.deepEqual(B.crumbs(B.TRASH, "/home/u").map(c => c.kind), ["trash"]);
    const s = B.go(B.tabs("/home/u"), B.TRASH);
    assert.equal(B.up(s), s);
    assert.equal(B.here(B.back(s)), "/home/u");
    const saved = B.saveState(s, { view: "large", sort: { key: "name", desc: false } });
    assert.equal(B.here(B.loadState(saved, "/home/u", []).tabSet), B.TRASH);
    assert.equal(B.here(B.loadState("", "/home/u", [B.TRASH]).tabSet), B.TRASH);
    assert.deepEqual(B.placeMenu({ path: B.TRASH }).map(r => r.key), ["place:open", "place:tab"]);
    const dim = (chosen, all) => B.trashMenu(chosen, all).filter(r => r.dim).map(r => r.key);
    assert.deepEqual(dim([], 0), ["trash:open", "trash:restore", "trash:purge", "trash:all"]);
    assert.deepEqual(dim([{ d: true }], 1), ["trash:open"]);
    assert.deepEqual(dim([{ d: false }], 1), []);
});

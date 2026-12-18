const test = require("node:test");
const assert = require("node:assert");
const L = require("../lib/launcher.js");

test("categoryOf maps freedesktop categories to launcher groups", () => {
    assert.equal(L.categoryOf(["GTK", "Network", "WebBrowser"]), "internet");
    assert.equal(L.categoryOf(["Development", "IDE"]), "dev");
    assert.equal(L.categoryOf(["AudioVideo", "Player"]), "media");
    assert.equal(L.categoryOf(["Game"]), "games");
    assert.equal(L.categoryOf(["Settings", "System"]), "system");
    assert.equal(L.categoryOf([]), "other");
    assert.equal(L.categoryOf(undefined), "other");
    assert.ok(L.CATEGORIES.every(c => c.id && c.label && c.icon));
});

test("parsePrefix picks the provider and the search term", () => {
    assert.deepEqual(L.parsePrefix("fire"), { mode: "apps", term: "fire" });
    assert.deepEqual(L.parsePrefix(">reload"), { mode: "commands", term: "reload" });
    assert.deepEqual(L.parsePrefix(";abc"), { mode: "clipboard", term: "abc" });
    assert.deepEqual(L.parsePrefix(":smile"), { mode: "emoji", term: "smile" });
    assert.deepEqual(L.parsePrefix("#kitty"), { mode: "windows", term: "kitty" });
    assert.deepEqual(L.parsePrefix("~forest"), { mode: "wallpapers", term: "forest" });
    assert.deepEqual(L.parsePrefix("?qml layer"), { mode: "web", term: "qml layer" });
    assert.deepEqual(L.parsePrefix("/"), { mode: "providers", term: "" });
    assert.deepEqual(L.parsePrefix("/usr/bin"), { mode: "apps", term: "/usr/bin" });
    assert.ok(L.PROVIDERS.every(p => p.prefix && p.label && p.icon));
});

test("recordLaunch keeps counts and a de-duplicated recent list", () => {
    let s = L.normaliseUsage(null);
    s = L.recordLaunch(s, "a", 1);
    s = L.recordLaunch(s, "b", 2);
    s = L.recordLaunch(s, "a", 3);
    assert.equal(s.counts.a, 2);
    assert.deepEqual(s.recent, ["a", "b"]);
    for (let i = 0; i < 40; i++) s = L.recordLaunch(s, "x" + i, 10 + i);
    assert.equal(s.recent.length, L.MAX_RECENT);
    assert.equal(s.recent[0], "x39");
});

test("normaliseUsage migrates the old counts-only file", () => {
    assert.deepEqual(L.normaliseUsage({ firefox: 3 }), { counts: { firefox: 3 }, recent: [] });
    assert.deepEqual(L.normaliseUsage({ counts: { a: 1 }, recent: ["a"] }), { counts: { a: 1 }, recent: ["a"] });
    assert.deepEqual(L.normaliseUsage("junk"), { counts: {}, recent: [] });
});

test("webUrl encodes the query for each engine; unknown falls back to the first", () => {
    assert.equal(L.webUrl("duckduckgo", "a b&c"), "https://duckduckgo.com/?q=a%20b%26c");
    assert.equal(L.webUrl("archwiki", "niri"), "https://wiki.archlinux.org/index.php?search=niri");
    assert.equal(L.webUrl("nope", "x"), L.webUrl(L.ENGINES[0].id, "x"));
    assert.ok(L.ENGINES.every(e => e.id && e.label && e.url.includes("%s")));
});

test("togglePin adds at the end or removes", () => {
    assert.deepEqual(L.togglePin(["a"], "b"), ["a", "b"]);
    assert.deepEqual(L.togglePin(["a", "b"], "a"), ["b"]);
    assert.deepEqual(L.togglePin(undefined, "a"), ["a"]);
});

test("terminalArgv wraps a command for the chosen terminal", () => {
    assert.deepEqual(L.terminalArgv("kitty", ["htop"]), ["kitty", "-e", "htop"]);
    assert.deepEqual(L.terminalArgv("foot", ["nvim", "a b"]), ["foot", "nvim", "a b"]);
    assert.deepEqual(L.terminalArgv("gnome-terminal", ["top"]), ["gnome-terminal", "--", "top"]);
    assert.deepEqual(L.terminalArgv("", ["top"]), ["kitty", "-e", "top"]);
});

test("gridMove navigates a grid with wrap-free clamping", () => {
    assert.equal(L.gridMove(0, 6, 20, "right"), 1);
    assert.equal(L.gridMove(5, 6, 20, "right"), 6);
    assert.equal(L.gridMove(0, 6, 20, "left"), 0);
    assert.equal(L.gridMove(2, 6, 20, "down"), 8);
    assert.equal(L.gridMove(17, 6, 20, "down"), 19);
    assert.equal(L.gridMove(3, 6, 20, "up"), 3);
    assert.equal(L.gridMove(9, 6, 20, "up"), 3);
});

test("review: shellJoin quotes arguments safely", () => {
    assert.equal(L.shellJoin(["code", "--new-window"]), "code --new-window");
    assert.equal(L.shellJoin(["sh", "-c", "a b"]), "sh -c 'a b'");
    assert.equal(L.shellJoin(["echo", "it's"]), "echo 'it'\\''s'");
});

// 4.7.9.2: general.terminal and launcher.terminal did the same job → one key (general.terminal);
// a config that only set the old launcher.terminal keeps its terminal.
test("terminalOf: the user's general.terminal, else the old launcher.terminal, else kitty", () => {
    const L = require("../lib/launcher.js");
    assert.equal(L.terminalOf({}), "kitty");
    assert.equal(L.terminalOf(null), "kitty");
    assert.equal(L.terminalOf({ launcher: { terminal: "foot" } }), "foot");
    assert.equal(L.terminalOf({ general: { terminal: "wezterm" }, launcher: { terminal: "foot" } }), "wezterm");
    assert.equal(L.terminalOf({ general: { terminal: "  " }, launcher: { terminal: "foot" } }), "foot");
    assert.equal(L.terminalOf({ general: { terminal: 3 } }), "kitty");
    assert.equal(L.terminalOf({ general: { terminal: " alacritty " } }), "alacritty");
});

test("enterPick: Enter in the app picker takes the one match, an exact app-id, or the typed id when nothing matches", () => {
  assert.equal(L.enterPick("btop", ["btop"]), "btop");                       // the only match
  assert.equal(L.enterPick("  Firefox ", ["firefox", "firefox-dev"]), "firefox"); // exact id (case, spaces)
  assert.equal(L.enterPick("fire", ["firefox", "firefox-dev"]), "");          // ambiguous: keep filtering
  assert.equal(L.enterPick("my.app", []), "my.app");                          // no match: the typed id
  assert.equal(L.enterPick("   ", []), "");
});

// N1 (2026-12-14): window actions from the launcher's "#" mode
test("windowQuery / filterWindows: ws:N and app:x narrow the list, the rest is the text to rank by", () => {
    const L = require("../lib/launcher.js");
    assert.deepEqual(L.windowQuery("ws:2 app:fire  docs"), { ws: 2, app: "fire", text: "docs" });
    assert.deepEqual(L.windowQuery("w:3"), { ws: 3, app: "", text: "" });
    assert.deepEqual(L.windowQuery("mail"), { ws: 0, app: "", text: "mail" });
    assert.deepEqual(L.windowQuery("ws:x app:"), { ws: 0, app: "", text: "ws:x app:" }, "a filter without a value is plain text");
    const wss = [{ id: 10, idx: 1 }, { id: 11, idx: 2 }];
    const wins = [{ id: 1, app_id: "firefox", workspace_id: 11 }, { id: 2, app_id: "kitty", workspace_id: 11 }, { id: 3, app_id: "org.mozilla.firefox", workspace_id: 10 }];
    assert.deepEqual(L.filterWindows(wins, wss, L.windowQuery("ws:2")).map(w => w.id), [1, 2]);
    assert.deepEqual(L.filterWindows(wins, wss, L.windowQuery("app:FIREFOX")).map(w => w.id), [1, 3]);
    assert.deepEqual(L.filterWindows(wins, wss, L.windowQuery("ws:2 app:fire")).map(w => w.id), [1]);
    assert.equal(L.filterWindows(wins, wss, L.windowQuery("ws:9")).length, 0);
});

test("windowArgv: niri actions on one window by id, never on the focused one by accident", () => {
    const L = require("../lib/launcher.js");
    assert.deepEqual(L.windowArgv("close", 7), ["close-window", "--id", "7"]);
    assert.deepEqual(L.windowArgv("float", 7), ["toggle-window-floating", "--id", "7"]);
    assert.deepEqual(L.windowArgv("ws", 7, 3), ["move-window-to-workspace", "--window-id", "7", "--focus", "false", "3"]);
    assert.equal(L.windowArgv("close", undefined), null);
    assert.equal(L.windowArgv("ws", 7, 0), null);
    assert.equal(L.windowArgv("rm", 7), null);
});

// audit 7 R1#M8: in "#" mode Delete closed the selected window even with the cursor inside the text
// (deleting a letter after it closed a window) — Delete closes only with the cursor at the end
test("windowKey: Delete closes only with the cursor at the end; Ctrl+F floats; Ctrl+1…9 moves (audit 7 R1#M8)", () => {
    const L = require("../lib/launcher.js");
    assert.deepEqual(L.windowKey("Delete", false, true), { act: "close", n: 0 });
    assert.equal(L.windowKey("Delete", false, false), null, "a letter after the cursor: deleted, no window closed");
    assert.deepEqual(L.windowKey("F", true, false), { act: "float", n: 0 });
    assert.deepEqual(L.windowKey("S", true, false), { act: "sticky", n: 0 }, "6.38: Ctrl+S pins the window to every workspace");
    assert.equal(L.windowKey("S", false, true), null);
    assert.equal(L.windowKey("F", false, true), null);
    assert.deepEqual(L.windowKey("3", true, false), { act: "ws", n: 3 });
    assert.equal(L.windowKey("0", true, true), null);
    assert.equal(L.windowKey("x", true, true), null);
});

// A rescan of the desktop entries (Quickshell watches ~/.local/share, which GTK rewrites with recently-used.xbel)
// gave the launcher a new results array: its unkeyed ScriptModel rebuilt every row, the list jumped and a scroll
// under way was undone. Rows now carry a stable key (rowKeys) and the views match rows by it.
test("rowKeys: apps by id, windows by id, the rest by text and place; equal rows from a new array keep their key", () => {
    const L2 = require("../lib/launcher.js");
    const a = [{ title: "Ark", entry: { id: "org.kde.ark" } }, { title: "Ark", entry: { id: "ark2" } }, { title: "w", windowId: 7 }, { title: "x", icon: "i" }, { title: "x", icon: "i" }];
    const k = L2.rowKeys(a).map(r => r.key);
    assert.deepEqual(k.slice(0, 3), ["app:org.kde.ark", "app:ark2", "win:7"]);
    assert.equal(new Set(k).size, k.length, "unique");
    const again = L2.rowKeys(a.map(r => Object.assign({}, r))).map(r => r.key);
    assert.deepEqual(again, k);
    // the same app twice (pinned and listed is never the case, but a search may): still unique
    const dup = L2.rowKeys([{ entry: { id: "a" } }, { entry: { id: "a" } }]).map(r => r.key);
    assert.equal(new Set(dup).size, 2);
});

test("the launcher's list and grid match rows by key (a rescan does not rebuild them)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/launcher/Launcher.qml"), "utf8");
    const models = src.match(/model:\s*ScriptModel\s*\{[^}]*\}/g) || [];
    assert.ok(models.length >= 2);
    for (const m of models) assert.match(m, /objectProp:\s*"key"/, m);
    assert.match(src, /L\.rowKeys\(/);
});

// 5.80 on a real session: "@ROAD" searched "ROA" — onTextChanged read `mode` / `term`, bindings on `text` that may
// not be updated yet when the handler runs (QML gives no order), so the file search ran one key behind and stayed on
// "Searching…" once typing stopped. The handler parses the text itself.
test("launcher onTextChanged parses the new text itself (no stale mode / term)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/launcher/Launcher.qml"), "utf8");
    const m = src.match(/\n    onTextChanged: \{([\s\S]*?)\n    \}/);
    assert.ok(m, "onTextChanged block");
    // (6.66: with the same providers turned off as the `pp` binding — a turned-off "@" still ran the file search)
    assert.match(m[1], /L\.parsePrefix\(text, provOff, scriptProvs\)/);
    assert.match(src, /readonly property var pp: L\.parsePrefix\(text, provOff, scriptProvs\)/);
    assert.doesNotMatch(m[1].replace(/\/\/.*/g, "").replace(/\b\w+\.(mode|term)\b/g, ""), /\b(mode|term)\b/);
});

// 6.66: providers turned off / reordered (launcher.providersOff / launcher.providerOrder)
test("parsePrefix skips a provider that is turned off", () => {
    assert.deepEqual(L.parsePrefix("+firefox", ["packages"]), { mode: "apps", term: "+firefox" });
    assert.deepEqual(L.parsePrefix("@notes", ["find", "web"]), { mode: "apps", term: "@notes" });
    assert.deepEqual(L.parsePrefix("+firefox", ["find"]), { mode: "packages", term: "firefox" });
    // garbage in the config: nothing turned off
    assert.deepEqual(L.parsePrefix(">x", "commands"), { mode: "commands", term: "x" });
    assert.deepEqual(L.parsePrefix(">x", [null, 3]), { mode: "commands", term: "x" });
    // "/" (the list of providers) cannot be turned off
    assert.deepEqual(L.parsePrefix("/", ["providers"]), { mode: "providers", term: "" });
});

test("providerList orders by the user's list, the rest after in the built-in order", () => {
    const all = L.PROVIDERS.map(p => p.mode);
    assert.deepEqual(L.providerList().map(p => p.mode), all);
    assert.ok(L.providerList().every(p => p.on));
    const l = L.providerList(["web", "bogus", "clipboard", "web", 5], ["clipboard", "nope"]);
    assert.deepEqual(l.map(p => p.mode).slice(0, 2), ["web", "clipboard"]);
    assert.equal(l.length, L.PROVIDERS.length);
    assert.deepEqual(l.map(p => p.mode).slice(2), all.filter(m => m !== "web" && m !== "clipboard"));
    assert.equal(l.find(p => p.mode === "clipboard").on, false);
    assert.equal(l.find(p => p.mode === "web").on, true);
    assert.equal(L.providerList("x", null).length, L.PROVIDERS.length);
    // the built-in entries are not changed
    assert.ok(L.PROVIDERS.every(p => p.on === undefined));
});

test("moveProvider swaps a provider with its neighbour and gives the whole order", () => {
    const all = L.PROVIDERS.map(p => p.mode);
    const up = L.moveProvider([], all[2], -1);
    assert.deepEqual(up.slice(0, 3), [all[0], all[2], all[1]]);
    assert.equal(up.length, all.length);
    assert.deepEqual(L.moveProvider([], all[0], -1), all);
    assert.deepEqual(L.moveProvider([], all[all.length - 1], 1), all);
    assert.deepEqual(L.moveProvider(["web"], "web", 1).slice(0, 2), ["web", all[0]].reverse());
    assert.deepEqual(L.moveProvider([], "bogus", 1), all);
});

test("toggleProvider adds or drops a mode in the off list", () => {
    assert.deepEqual(L.toggleProvider([], "web"), ["web"]);
    assert.deepEqual(L.toggleProvider(["web", "find"], "web"), ["find"]);
    assert.deepEqual(L.toggleProvider("junk", "find"), ["find"]);
    assert.deepEqual(L.toggleProvider(["web"], "bogus"), ["web"]);
});

test("slash commands (6.80, 6.81): /define, /kill, /port — the word then a space or the end; '/' alone still lists", () => {
    assert.deepEqual(L.parsePrefix("/define  serendipity"), { mode: "define", term: "serendipity" });
    assert.deepEqual(L.parsePrefix("/define"), { mode: "define", term: "" });
    assert.deepEqual(L.parsePrefix("/kill firefox"), { mode: "kill", term: "firefox" });
    assert.deepEqual(L.parsePrefix("/port 8080"), { mode: "port", term: "8080" });
    assert.deepEqual(L.parsePrefix("/"), { mode: "providers", term: "" });
    // a prefix of the word, another word, a path: the app search as before
    assert.deepEqual(L.parsePrefix("/def"), { mode: "apps", term: "/def" });
    assert.deepEqual(L.parsePrefix("/defineX"), { mode: "apps", term: "/defineX" });
    assert.deepEqual(L.parsePrefix("/usr/bin"), { mode: "apps", term: "/usr/bin" });
    assert.ok(L.SLASH.every(s => s.word && s.mode && s.label && s.icon));
});

test("6.111: \"$\" runs a shell command unless a script provider already uses \"$\"", () => {
    assert.deepEqual(L.parsePrefix("$ ls -la"), { mode: "run", term: "ls -la" });
    const sp = [{ prefix: "$", mode: "script:$", label: "Notes", icon: "x" }];
    assert.equal(L.parsePrefix("$ be", [], sp).mode, "script:$");
    assert.ok(!L.builtinPrefixes().includes("$"));
    assert.ok(L.builtinPrefixes().includes(">"));
    assert.deepEqual(L.providerList([], [], sp).filter(p => p.prefix === "$").map(p => p.mode), ["script:$"]);
});

test("steamEntry: a Proton game's window (app_id steam_app_<id>) finds the desktop file Steam made for it (Icon=steam_icon_<id>) — no icon on the bar / dock otherwise", () => {
    const steam = { id: "steam", icon: "steam", command: ["steam"] };
    const game = { id: "Onimusha Way of the Sword", icon: "steam_icon_2638890", command: ["steam", "steam://rungameid/2638890"] };
    const byExec = { id: "g2", icon: "custom", command: ["steam", "steam://rungameid/42"] };
    assert.equal(L.steamEntry("steam_app_2638890", [steam, game]), game);
    assert.equal(L.steamEntry("steam_app_42", [steam, byExec]), byExec);
    assert.equal(L.steamEntry("steam_app_420", [steam, byExec]), null);   // not a prefix match
    assert.equal(L.steamEntry("steam", [steam, game]), null);
    assert.equal(L.steamEntry("steam_app_x", [game]), null);
    assert.equal(L.steamEntry("steam_app_1", null), null);
});

test("steamAppId: the desktop file Steam makes for a game is that game's window (steam_app_<id>) — the game picker listed it twice, once under an app_id no window has", () => {
    assert.equal(L.steamAppId({ id: "Onimusha Way of the Sword", icon: "steam_icon_2638890", command: ["steam", "steam://rungameid/2638890"] }), "steam_app_2638890");
    assert.equal(L.steamAppId({ id: "g", icon: "x", command: ["steam", "steam://rungameid/42"] }), "steam_app_42");
    assert.equal(L.steamAppId({ id: "g", icon: "steam_icon_7", command: [] }), "steam_app_7");
    assert.equal(L.steamAppId({ id: "steam", icon: "steam", command: ["steam"] }), "");
    assert.equal(L.steamAppId({ id: "x", command: ["steam", "steam://rungameid/1;rm"] }), "");
    assert.equal(L.steamAppId(null), "");
});

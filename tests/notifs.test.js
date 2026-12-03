const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/notifs.js");

test("isMuted is case-insensitive and trims", () => {
    assert.equal(N.isMuted("Discord", ["discord"]), true);
    assert.equal(N.isMuted(" Spotify ", ["SPOTIFY"]), true);
    assert.equal(N.isMuted("Firefox", ["discord"]), false);
    assert.equal(N.isMuted("", ["discord"]), false);
    assert.equal(N.isMuted("x", null), false);
});

test("toggleMuted adds and removes without duplicates, input untouched", () => {
    const list = ["Discord"];
    const a = N.toggleMuted(list, "spotify");
    assert.deepEqual(a, ["Discord", "spotify"]);
    assert.deepEqual(list, ["Discord"]);
    assert.deepEqual(N.toggleMuted(a, "DISCORD"), ["spotify"]);
    assert.deepEqual(N.toggleMuted([], ""), []);
});

test("knownApps merges history apps and muted apps, unique, sorted", () => {
    const hist = [{ appName: "Firefox" }, { appName: "discord" }, { appName: "" }, { appName: "Firefox" }];
    assert.deepEqual(N.knownApps(hist, ["Discord", "Telegram"]), ["discord", "Firefox", "Telegram"]);
});

test("non-array muted config (hand-edited) is treated as empty", () => {
    assert.deepEqual(N.knownApps([{ appName: "A" }], "Discord"), ["A"]);
    assert.deepEqual(N.toggleMuted("Discord", "x"), ["x"]);
    assert.equal(N.isMuted("Discord", "Discord"), false);
});

test("groupByApp keeps newest-first order inside groups and orders groups by latest", () => {
    const h = [
        { id: 5, appName: "Discord", time: 50 }, { id: 4, appName: "Firefox", time: 40 },
        { id: 3, appName: "discord", time: 30 }, { id: 2, appName: "", time: 20 }
    ];
    const g = N.groupByApp(h);
    assert.deepEqual(g.map(x => x.app), ["Discord", "Firefox", "Hệ thống"]);
    assert.deepEqual(g[0].items.map(i => i.id), [5, 3]);
    assert.equal(g[0].latest, 50);
    assert.deepEqual(N.groupByApp([]), []);
});

test("toastTimeout: per-urgency defaults, app timeout respected only when allowed, 0 = stay", () => {
    const cfg = { low: 3000, normal: 5000, critical: 0, respectApp: true };
    assert.equal(N.toastTimeout(0, -1, cfg), 3000);
    assert.equal(N.toastTimeout(1, -1, cfg), 5000);
    assert.equal(N.toastTimeout(2, -1, cfg), 0);
    assert.equal(N.toastTimeout(1, 8000, cfg), 8000);
    assert.equal(N.toastTimeout(1, 8000, Object.assign({}, cfg, { respectApp: false })), 5000);
    assert.equal(N.toastTimeout(2, 4000, cfg), 0);           // critical stays unless its own setting says otherwise
    assert.equal(N.toastTimeout(2, 4000, Object.assign({}, cfg, { critical: 10000 })), 10000);
    assert.equal(N.toastTimeout(1, 0, cfg), 5000);           // app "0" (server default) → ours
});

test("positionSpec maps a corner to window anchors and panel edges", () => {
    assert.deepEqual(N.positionSpec("top-right"), { top: true, bottom: false, left: false, right: true, edges: ["top", "right"], from: "right" });
    assert.deepEqual(N.positionSpec("bottom-left"), { top: false, bottom: true, left: true, right: false, edges: ["bottom", "left"], from: "left" });
    assert.deepEqual(N.positionSpec("top-center"), { top: true, bottom: false, left: false, right: false, edges: ["top"], from: "top" });
    assert.deepEqual(N.positionSpec("nonsense"), N.positionSpec("top-right"));
});

// Tester (02/12): portal / Electron notifications come with app_name "" + desktop-entry: no name,
// grouped as "Hệ thống"; a ".desktop" suffix lost the icon; a missing theme icon showed the
// purple/black "missing" square instead of the bell.
test("entryId strips .desktop; displayName falls back to the entry's Name, then the id", () => {
  assert.equal(N.entryId("org.gnome.Nautilus.desktop"), "org.gnome.Nautilus");
  assert.equal(N.entryId(" vlc "), "vlc");
  assert.equal(N.displayName("Firefox", "firefox", "Firefox Web"), "Firefox");
  assert.equal(N.displayName("", "vlc", "VLC media player"), "VLC media player");
  assert.equal(N.displayName("  ", "org.gnome.Nautilus.desktop", ""), "org.gnome.Nautilus");
  assert.equal(N.displayName("", "", ""), "");
});
test("iconCandidates: a real image, then icon names in order (app_icon, the entry's icon)", () => {
  assert.deepEqual(N.iconCandidates("image://icon/org.telegram.desktop", "org.telegram.desktop", "telegram"),
                   { image: "", names: ["org.telegram.desktop", "telegram"] });
  assert.deepEqual(N.iconCandidates("image://qsimage/12/3", "firefox", ""), { image: "image://qsimage/12/3", names: ["firefox"] });
  assert.deepEqual(N.iconCandidates("", "/tmp/a.png", "vlc"), { image: "/tmp/a.png", names: ["vlc"] });
  assert.deepEqual(N.iconCandidates("", "file:///tmp/a.png", ""), { image: "file:///tmp/a.png", names: [] });
  assert.deepEqual(N.iconCandidates("", "", ""), { image: "", names: [] });
});

test("swipe: past 40 % of the card's width or a fast flick dismisses; a short slow drag springs back", () => {
    const N = require("../lib/notifs.js");
    assert.equal(N.swipe(170, 0, 400), "dismiss");     // > 40 %
    assert.equal(N.swipe(-170, 0, 400), "dismiss");    // either way
    assert.equal(N.swipe(100, 0, 400), "back");
    assert.equal(N.swipe(60, 900, 400), "dismiss");    // fast flick
    assert.equal(N.swipe(-60, -900, 400), "dismiss");
    assert.equal(N.swipe(60, -900, 400), "back");      // flick against the drag: no
    assert.equal(N.swipe(10, 900, 400), "back");       // a twitch is not a flick
    assert.equal(N.swipe(0, 0, 0), "back");
});

test("decide: rules by app and/or text (case/diacritics ignored), until; critical always shows", () => {
    const N = require("../lib/notifs.js");
    const n = (app, summary, body, urgency) => ({ app, summary, body: body || "", urgency: urgency ?? 1 });
    const ctx = { dnd: false, muted: [], autoDnd: false };
    assert.equal(N.decide(n("Discord", "Hi"), [], 0, ctx), "show");
    const rules = [
        { app: "discord", match: "đang gõ", action: "drop" },
        { app: "Discord", action: "mute", until: 1000 },
        { match: "OTP", action: "show" }
    ];
    assert.equal(N.decide(n("Discord", "Bob Dang go"), rules, 0, ctx), "drop");
    assert.equal(N.decide(n("Discord", "Hi"), rules, 500, ctx), "quiet");
    assert.equal(N.decide(n("Discord", "Hi"), rules, 2000, ctx), "show");       // expired
    assert.equal(N.decide(n("Bank", "Your otp is 1234"), rules, 0, Object.assign({}, ctx, { dnd: true })), "show");
    assert.equal(N.decide(n("Mail", "x"), rules, 0, Object.assign({}, ctx, { dnd: true })), "quiet");
    assert.equal(N.decide(n("Mail", "x"), rules, 0, Object.assign({}, ctx, { autoDnd: true })), "quiet");
    assert.equal(N.decide(n("Mail", "x"), rules, 0, Object.assign({}, ctx, { muted: ["mail"] })), "quiet");
    assert.equal(N.decide(n("Discord", "Bob dang go", "", 2), rules, 0, ctx), "show");   // critical
    // a rule with neither app nor match matches nothing (never silences everything by accident)
    assert.equal(N.decide(n("Mail", "x"), [{ action: "drop" }], 0, ctx), "show");
    assert.equal(N.decide(n("Mail", "x"), [{ app: "Mail", action: "bogus" }], 0, ctx), "show");
});

test("autoDnd: while recording / sharing the screen (default on), in fullscreen (default off)", () => {
    const N = require("../lib/notifs.js");
    assert.equal(N.autoDnd({ recording: true }, {}), true);
    assert.equal(N.autoDnd({ recording: true }, { dndWhileRecording: false }), false);
    assert.equal(N.autoDnd({ fullscreen: true }, {}), false);
    assert.equal(N.autoDnd({ fullscreen: true }, { dndFullscreen: true }), true);
    assert.equal(N.autoDnd({}, { dndFullscreen: true }), false);
});

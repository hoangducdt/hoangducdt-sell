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
  assert.deepEqual(N.iconCandidates("", "/tmp/a.png", "vlc"), { image: "file:///tmp/a.png", names: ["vlc"] });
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

test("rules editor: cleanRules drops invalid and expired rules (input untouched)", () => {
    const rules = [{ app: "a", action: "mute" }, { action: "drop" }, { app: "b", action: "zap" }, { match: "x", action: "show", until: 100 }, null, { match: "y", action: "drop", until: 500 }];
    assert.deepEqual(N.cleanRules(rules, 200), [{ app: "a", action: "mute" }, { match: "y", action: "drop", until: 500 }]);
    assert.equal(rules.length, 6);
    assert.deepEqual(N.cleanRules("nope", 0), []);
});

test("rules editor: addRule trims, needs app or text, puts the new rule first, replaces the same app+text, minutes → until", () => {
    const base = [{ app: "Discord", action: "mute" }, { match: "otp", action: "show" }];
    assert.equal(N.addRule(base, { app: " ", match: "", action: "mute" }, 0), null);
    assert.equal(N.addRule(base, { app: "x", action: "zap" }, 0), null);
    assert.deepEqual(N.addRule(base, { app: " Slack ", match: "", action: "drop" }, 0),
                     [{ app: "Slack", action: "drop" }, ...base]);
    // the same app (case ignored) and text: replaced, not one more
    assert.deepEqual(N.addRule(base, { app: "discord", action: "drop", minutes: 60 }, 1000),
                     [{ app: "discord", action: "drop", until: 1000 + 3600000 }, { match: "otp", action: "show" }]);
    assert.deepEqual(N.addRule(base, { match: "Mã OTP", action: "show" }, 0)[0], { match: "Mã OTP", action: "show" });
    assert.equal(base.length, 2);
});

test("rules editor: removeRule takes the rule shown (not its place); minutesLeft", () => {
    const rules = [{ app: "old", action: "mute", until: 10 }, { app: "a", action: "mute" }, { app: "b", action: "drop" }];
    assert.deepEqual(N.removeRule(rules, { app: "a", action: "mute" }, 50), [{ app: "b", action: "drop" }]);
    assert.deepEqual(N.removeRule(rules, { app: "zz", action: "mute" }, 50), [{ app: "a", action: "mute" }, { app: "b", action: "drop" }]);
    assert.equal(N.minutesLeft({ until: 1000 + 90 * 60000 }, 1000), 90);
    assert.equal(N.minutesLeft({ until: 1000 + 30001 }, 1000), 1);
    assert.equal(N.minutesLeft({ app: "a" }, 1000), 0);
});

test("history: muteRuleFor finds the app's own mute rule (app only, not expired); toggleMuteFor adds it for N minutes, or takes it away", () => {
    const now = 1000;
    const rules = [{ app: "Slack", match: "x", action: "mute" }, { app: "Discord", action: "drop" }, { app: "discord", action: "mute", until: now + 60000 }];
    assert.equal(N.muteRuleFor(rules, "Discord", now), 2);
    assert.equal(N.muteRuleFor(rules, "Slack", now), -1);           // one with text is not "the app muted"
    assert.equal(N.muteRuleFor(rules, "Discord", now + 60000), -1); // expired
    // on: first, for 60 minutes; off: just that rule goes
    assert.deepEqual(N.toggleMuteFor([], "Spotify", 60, now), [{ app: "Spotify", action: "mute", until: now + 3600000 }]);
    assert.deepEqual(N.toggleMuteFor(rules, "DISCORD", 60, now), rules.slice(0, 2));
    assert.equal(N.toggleMuteFor([], "  ", 60, now), null);
});

test("iconCandidates: an image-path hint naming a file (image://icon//path, notify-send -i file) is a picture", () => {
  assert.deepEqual(N.iconCandidates("image://icon//tmp/a%20b.png", "/tmp/a b.png", ""), { image: "file:///tmp/a b.png", names: [] });
  assert.deepEqual(N.iconCandidates("image://icon/file:///tmp/x.png", "", "app"), { image: "file:///tmp/x.png", names: ["app"] });
  assert.deepEqual(N.iconCandidates("", "/tmp/y.png", ""), { image: "file:///tmp/y.png", names: [] });
});

// audit 3 R2#4: a one-pass `<img…>` strip was beaten by `<im<img>g src=…>` — StyledText then fetched
// the remote image (the sender learns IP + when it was read). Only a fixed whitelist of tags stays.
test("safeBody: only plain formatting tags survive; every other '<' is shown as text", () => {
    for (const evil of ['<im<img>g src="http://h/x.png">', '<img src="http://h/x.png">', '<IMG SRC=http://h/x>',
        '<<img>img src=x>', '<font color=red><img src=x></font>', '<a href="javascript:x">y</a>', '<a href="http://h" onclick=x>y</a>'])
        assert.doesNotMatch(N.safeBody(evil), /<(?!\/?(b|i|u|br|p)\s*\/?>|a href="https?:\/\/[^"<>]*">|\/a>)/i, evil);
    assert.equal(N.safeBody("<b>Hi</b> <i>x</i><br/>"), "<b>Hi</b> <i>x</i><br/>");
    assert.equal(N.safeBody('<a href="https://ex.org/p?q=1">link</a>'), '<a href="https://ex.org/p?q=1">link</a>');
    assert.equal(N.safeBody("1 < 2"), "1 &lt; 2");
    assert.equal(N.safeBody(null), "");
});

// audit 4 R1#H3: the page lists the rules as of its last change; a timed rule ending while it is open
// shifted every index — the delete button then removed the rule after the one clicked
test("rules editor: a rule expiring while the page is open never makes delete remove another one", () => {
    const t0 = 1e12, min = 60000;
    const rules = [{ app: "A", action: "mute", until: t0 + 5 * min }, { app: "B", action: "mute" }, { app: "C", action: "drop" }];
    const shown = N.cleanRules(rules, t0);
    assert.deepEqual(N.removeRule(rules, shown[1], t0 + 6 * min).map(r => r.app), ["C"]);
    // History's "mute this app" toggle still takes its own rule away
    const m = N.toggleMuteFor([{ app: "X", action: "mute" }, { app: "Y", action: "drop" }], "X", 30, t0);
    assert.deepEqual(m, [{ app: "Y", action: "drop" }]);
});

// 5.46 quiet hours: Do not disturb by itself between two times of day (overnight too)
test("quiet hours: inside the window (also across midnight), the next change of state, bad times → off", () => {
    const N = require("../lib/notifs.js");
    const at = (h, m) => new Date(2026, 11, 6, h, m, 0, 0);
    assert.equal(N.quietNow(at(23, 0), "22:00", "07:00"), true);
    assert.equal(N.quietNow(at(6, 59), "22:00", "07:00"), true);
    assert.equal(N.quietNow(at(7, 0), "22:00", "07:00"), false, "the end time itself is outside");
    assert.equal(N.quietNow(at(12, 0), "12:00", "13:30"), true);
    assert.equal(N.quietNow(at(14, 0), "12:00", "13:30"), false);
    assert.equal(N.quietNow(at(1, 0), "x", "07:00"), false);
    assert.equal(N.quietNow(at(1, 0), "07:00", "07:00"), false, "an empty window");
    assert.equal(N.quietNextMs(at(21, 30), "22:00", "07:00"), 30 * 60000);
    assert.equal(N.quietNextMs(at(23, 0), "22:00", "07:00"), 8 * 3600000, "across midnight");
    assert.equal(N.quietNextMs(at(1, 0), "x", "07:00"), 0);
    assert.equal(N.autoDnd({ quiet: true }, {}), true);
});

// 5.77: one-time codes in notifications
test("otpCode: finds the code next to a code word (en / vi / zh), split codes joined", () => {
    assert.equal(N.otpCode("Google", "G-482913 is your Google verification code."), "482913");
    assert.equal(N.otpCode("Ngân hàng", "Mã OTP của bạn là 123 456. Không chia sẻ mã này."), "123456");
    assert.equal(N.otpCode("", "Mã xác nhận: 8842"), "8842");
    assert.equal(N.otpCode("验证码", "您的验证码为 66 但 772910 才是"), "772910");
    assert.equal(N.otpCode("Your login code", "<b>5531-2290</b>"), "55312290");
    assert.equal(N.otpCode("GitHub", "Your authentication code is 019283"), "019283");
});

test("otpCode: ordinary messages offer nothing (no code word, prices, times, dates, years, phone numbers)", () => {
    assert.equal(N.otpCode("Lan", "Hẹn 19:30 ở quán, mang 250000 nhé"), "");
    assert.equal(N.otpCode("Shop", "Your code expires in 2026, order total 1299 USD"), "");
    assert.equal(N.otpCode("Bank", "Verification: call 0912345678 if this wasn't you"), "");
    assert.equal(N.otpCode("Calendar", "Code review at 10.30 on 14/12"), "");
    assert.equal(N.otpCode("", ""), "");
    assert.equal(N.otpCode(null, undefined), "");
});

// 5.82: keyboard in the notification history
test("navIds: a group's latest item, all of it when expanded, groups max 12", () => {
    const groups = [{ key: "a", items: [{ id: 1 }, { id: 2 }] }, { key: "b", items: [{ id: 3 }] }];
    assert.deepEqual(N.navIds(groups, {}), [1, 3]);
    assert.deepEqual(N.navIds(groups, { a: true }), [1, 2, 3]);
    const many = Array.from({ length: 14 }, (_, k) => ({ key: "g" + k, items: [{ id: k }] }));
    assert.equal(N.navIds(many, {}).length, 12);
    assert.deepEqual(N.navIds(null, null), []);
    // 6.116: no 15 cap (the group scrolls); topics keep their order
    const big = [{ key: "a", items: Array.from({ length: 20 }, (_, k) => ({ id: k, summary: "x" })) }];
    assert.equal(N.navIds(big, { a: true }).length, 20);
    const t = [{ key: "a", items: [{ id: 1, summary: "Alice" }, { id: 2, summary: "Bob" }, { id: 3, summary: "Alice" }] }];
    assert.deepEqual(N.navIds(t, { a: true }), [1, 3, 2]);
});

// 6.116: topics inside an app's group
test("topicOf: the title without counts, case and accents folded", () => {
    assert.equal(N.topicOf({ summary: "Alice (3)" }), N.topicOf({ summary: "alice" }));
    assert.equal(N.topicOf({ summary: "3 new messages" }), N.topicOf({ summary: "12 new messages" }));
    assert.equal(N.topicOf({ summary: "Đức" }), N.topicOf({ summary: "duc" }));
    assert.notEqual(N.topicOf({ summary: "Alice" }), N.topicOf({ summary: "Bob" }));
    assert.equal(N.topicOf({ summary: "" }), "");
    assert.equal(N.topicOf(null), "");
});

test("groupRows: one row folded; open with 2+ topics → a header per topic (newest first) then its items", () => {
    const g = { key: "a", items: [{ id: 1, summary: "Alice", time: 30 }, { id: 2, summary: "Bob (2)", time: 20 }, { id: 3, summary: "Alice", time: 10 }, { id: 4, summary: "Bob", time: 5 }] };
    assert.deepEqual(N.groupRows(g, false), [{ kind: "item", item: g.items[0] }]);
    const r = N.groupRows(g, true);
    assert.deepEqual(r.map(x => x.kind === "topic" ? "T:" + x.title + ":" + x.ids.join(",") : x.item.id), ["T:Alice:1,3", 1, 3, "T:Bob (2):2,4", 2, 4]);
    // one topic (or none): no headers
    const one = { key: "b", items: [{ id: 5, summary: "Alice" }, { id: 6, summary: "Alice (2)" }] };
    assert.deepEqual(N.groupRows(one, true).map(x => x.kind), ["item", "item"]);
    assert.deepEqual(N.groupRows({ items: [] }, true), []);
    assert.deepEqual(N.groupRows(null, true), []);
    // a group handed through a Repeater's modelData: items is a QML sequence, not an Array
    const seq = { key: "c", items: { length: 2, 0: { id: 7, summary: "A" }, 1: { id: 8, summary: "B" } } };
    assert.deepEqual(N.groupRows(seq, true).filter(x => x.kind === "item").map(x => x.item.id), [7, 8]);
    assert.deepEqual(N.groupRows(seq, false).map(x => x.item.id), [7]);
});

test("navMove: up / down without wrapping, home / end, a gone selection lands at its old place", () => {
    const ids = [5, 6, 7];
    assert.equal(N.navMove(ids, null, "down", 0), 5);   // first press selects the first row
    assert.equal(N.navMove(ids, 5, "down"), 6);
    assert.equal(N.navMove(ids, 7, "down"), 7);
    assert.equal(N.navMove(ids, 5, "up"), 5);
    assert.equal(N.navMove(ids, 6, "end"), 7);
    assert.equal(N.navMove(ids, 7, "home"), 5);
    assert.equal(N.navMove(ids, 99, "", 2), 7);          // dismissed: the row now in its place
    assert.equal(N.navMove(ids, 99, "", 9), 7);
    assert.equal(N.navMove([], 5, "down"), null);
});

// audit 7 R1#M5: ordinary messages read as a code — "pin" is also Vietnamese for battery, "#4821" is an
// issue number, mAh a capacity, 20241130 a date
test("otpCode: battery, issue numbers, capacities and dates are not codes; real codes still are (audit 7 R1#M5)", () => {
    const N = require("../lib/notifs.js");
    for (const [s, b] of [["Pin yếu", "Pin còn 2650 mAh"], ["GitHub", "PR #4821 merged: refactor code paths"],
                          ["Chat", "PIN this message: order 558812"], ["Shop", "Invoice 20241130 – promo code"]])
        assert.equal(N.otpCode(s, b), "", s + ": " + b);
    assert.equal(N.otpCode("Bank", "Your verification code is 482913"), "482913");
    assert.equal(N.otpCode("Bank", "Mã PIN của bạn: 4829"), "4829");
    assert.equal(N.otpCode("App", "Your PIN code: 7731"), "7731");
});

// audit 8 R5#F1: otpCode ran in the UI thread on every notification card / history row, quadratic in
// the body (tags stripped by /<[^>]*>/ rescanning to the end at each "<"; every code word × every
// number): 100 KB of "<" took seconds. A code is near the start: only the start is read, in one pass.
test("otpCode: a huge body sent by an app costs next to nothing", () => {
    const N = require("../lib/notifs.js");
    for (const [s, b] of [["x", "<".repeat(200000)], ["code", "code 1234 ".repeat(20000)], ["x", "<a ".repeat(100000)]]) {
        const t = Date.now(); N.otpCode(s, b);
        // (a wide margin: the quadratic cost was seconds; 100 ms flapped on a busy CI machine — audit 9 R1-L10)
        assert.ok(Date.now() - t < 1000, "took " + (Date.now() - t) + " ms");
    }
    assert.equal(N.otpCode("x", "<".repeat(200000)), "");
    assert.equal(N.otpCode("", "Your verification code is 123 456"), "123456");
    assert.equal(N.otpCode("", "<b>Mã OTP</b>: <i>482913</i>"), "482913");
});

// audit 9 R5-L2: the first 2000 characters were cut before the tags were taken out — a mail whose code
// follows a long link or style tag had no code left to find
test("otpCode: a code after a long tag is still found", () => {
    const N = require("../lib/notifs.js");
    assert.equal(N.otpCode("Bank", '<a href="https://x/' + "q".repeat(3000) + '">link</a> Your verification code is 482913'), "482913");
});

// 6.59: the notification's own picture (album art, a screenshot…) shown large in the content
test("picture: the image hint when it is a picture, not a theme icon name", () => {
  assert.equal(N.picture("image://qsimage/12/3"), "image://qsimage/12/3");
  assert.equal(N.picture("/tmp/a.png"), "file:///tmp/a.png");
  assert.equal(N.picture("file:///tmp/a.png"), "file:///tmp/a.png");
  assert.equal(N.picture("image://icon//tmp/cover.jpg"), "file:///tmp/cover.jpg");
  assert.equal(N.picture("image://icon/org.telegram.desktop"), "");
  assert.equal(N.picture(""), "");
});
test("bigPicture: large enough to show in the content (an avatar stays the icon)", () => {
  assert.equal(N.bigPicture(512, 512), true);
  assert.equal(N.bigPicture(1920, 1080), true);
  assert.equal(N.bigPicture(96, 96), false);
  assert.equal(N.bigPicture(600, 40), false);
  assert.equal(N.bigPicture(0, 0), false);
});

// 6.67: the Nth action button (the default action is the card itself, not a button)
test("actionAt picks the Nth button action, 1-based, skipping the default one", () => {
    const acts = [{ identifier: "default", text: "" }, { identifier: "read", text: "Mark read" }, { identifier: "reply", text: "Reply" }];
    assert.equal(N.actionAt(acts, 1).identifier, "read");
    assert.equal(N.actionAt(acts, "2").identifier, "reply");
    assert.equal(N.actionAt(acts, " 2 ").identifier, "reply");
    assert.equal(N.actionAt(acts, 3), null);
    assert.equal(N.actionAt(acts, 0), null);
    assert.equal(N.actionAt(acts, -1), null);
    assert.equal(N.actionAt(acts, "1.5"), null);
    assert.equal(N.actionAt(acts, "x"), null);
    assert.equal(N.actionAt(null, 1), null);
    assert.equal(N.actionAt([null, { identifier: "a" }], 1).identifier, "a");
    assert.equal(N.buttonActions(acts).length, 2);
    // a QML list (Quickshell's Notification.actions) is array-like, not an Array: the buttons all vanished
    const qmlList = { length: 3, 0: acts[0], 1: acts[1], 2: acts[2] };
    assert.deepEqual(N.buttonActions(qmlList).map(a => a.identifier), ["read", "reply"]);
    assert.equal(N.actionAt(qmlList, 2).identifier, "reply");
    assert.deepEqual(N.buttonActions({}), []);
    assert.deepEqual(N.buttonActions("ab"), []);
});

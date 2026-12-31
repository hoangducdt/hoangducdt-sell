const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "../modules/polkit/PolkitDialog.qml"), "utf8");
const Q = require("./lib/qmlblocks.js");

test("PolkitDialog: a Timer cancels the request while open, restarted by typing and each new request", () => {
    const timers = Q.blocks(src, "Timer").map(b => b.own);
    const t = timers.find(o => /onTriggered:[^\n]*win\.cancel\(\)/.test(o));
    assert.ok(t, "a Timer that cancels");
    assert.match(t, /running:\s*win\.open\b/);
    assert.doesNotMatch(t, /repeat:\s*true/);
    const ms = Number((/interval:\s*(\d+)/.exec(t) || [])[1]);
    assert.ok(ms >= 2 * 60000 && ms <= 10 * 60000, "a few minutes: " + ms);
    assert.match(src, /onTextChanged:[^\n]*idle\.restart\(\)/, "typing restarts it");
    assert.match(src, /onFlowChanged:[^\n]*\{[^}]*idle\.restart\(\)|function reset\(\)[^}]*idle\.restart\(\)/, "a new request restarts it");
});

test("PolkitDialog: a temporarily locked account says how long and takes no password (pam_faillock)", () => {
    const { lockedMinutes } = require("../lib/polkit.js");
    assert.equal(lockedMinutes("(8 minutes left to unlock)"), 8);
    assert.equal(lockedMinutes("The account is locked due to 3 failed logins.\n(1 minute left to unlock)"), 1);
    assert.equal(lockedMinutes("The account is locked due to 3 failed logins."), 0);
    for (const m of ["", undefined, "Place your finger on the reader", "5 minutes left"]) assert.equal(lockedMinutes(m), -1, String(m));
    assert.match(src, /readonly property int locked: P\.lockedMinutes\(flow\?\.supplementaryMessage\)/);
    assert.match(src, /function submit\(\): void \{\s*if \(locked >= 0\) return;/);
    const pill = Q.blocks(src, "InputPill").map(b => b.own).join("\n");
    assert.match(pill, /visible: win\.locked < 0/);
});

test("a full-screen drawer without a blur region has a solid card, so the text behind it cannot show through", () => {
    const root = path.join(__dirname, "../modules"), bad = [];
    for (const f of fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith(".qml"))) {
        const s = fs.readFileSync(path.join(root, f), "utf8");
        if (!/^DrawerWindow \{/m.test(s) || /panelCard:/.test(s)) continue;
        if (Q.blocks(s, "StyledRect").some(b => /anchors\.centerIn: parent/.test(b.own) && /color: Theme\.tint\(Theme\.colors\.m3surfaceContainer/.test(b.own))) bad.push(f);
    }
    assert.deepEqual(bad, []);
});

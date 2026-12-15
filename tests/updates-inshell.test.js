const { test } = require("node:test");
const assert = require("node:assert");
const U = require("../lib/updates.js");

// 6.33.1: the system upgrade run inside the shell — pacman through pkexec (polkit asks), the AUR helper as the
// user with pkexec as its sudo; AUR left to a terminal when PKGBUILDs must be reviewed.
test("shellUpgradeSteps: repo through pkexec, never sudo; AUR helper as the user", () => {
    const s = U.shellUpgradeSteps("paru", false, true, true);
    assert.deepStrictEqual(s.steps.map(x => x.what), ["repo", "aur"]);
    assert.deepStrictEqual(s.steps[0].argv, ["pkexec", "pacman", "-Syu", "--noconfirm"]);
    const aur = s.steps[1].argv;
    assert.strictEqual(aur[0], "paru");
    assert.ok(aur.includes("-Sua") && aur.includes("--noconfirm"));
    assert.deepStrictEqual(aur.slice(aur.indexOf("--sudo"), aur.indexOf("--sudo") + 2), ["--sudo", "pkexec"]);
    assert.ok(!aur.includes("sudo"));
    assert.strictEqual(s.aurInTerminal, false);
    const y = U.shellUpgradeSteps("yay", false, true, true).steps[1].argv;
    assert.strictEqual(y[0], "yay");
    assert.ok(y.includes("--answerdiff") && y.includes("--sudo"));
});

test("shellUpgradeSteps: review mode or no AUR update → no AUR step", () => {
    const r = U.shellUpgradeSteps("paru", true, true, true);
    assert.deepStrictEqual(r.steps.map(x => x.what), ["repo"]);
    assert.strictEqual(r.aurInTerminal, true);   // PKGBUILDs are read in a terminal
    assert.deepStrictEqual(U.shellUpgradeSteps("paru", false, false, true).steps.map(x => x.what), ["repo"]);
    assert.strictEqual(U.shellUpgradeSteps("paru", false, false, true).aurInTerminal, false);
    assert.deepStrictEqual(U.shellUpgradeSteps("", false, true, true).steps.map(x => x.what), ["repo"]);
    assert.deepStrictEqual(U.shellUpgradeSteps("evil;rm", false, true, true).steps.map(x => x.what), ["repo"]);
});

test("shellUpgradeSteps: AUR in the shell is opt-in (it skips the PKGBUILD review)", () => {
    const s = U.shellUpgradeSteps("paru", false, true);
    assert.deepStrictEqual(s.steps.map(x => x.what), ["repo"]);
    assert.strictEqual(s.aurInTerminal, true);
});

test("stepOutcome: pkexec dismissed / refused, other failures", () => {
    assert.strictEqual(U.stepOutcome(0), "ok");
    assert.strictEqual(U.stepOutcome(126), "cancelled");
    assert.strictEqual(U.stepOutcome(127), "denied");
    assert.strictEqual(U.stepOutcome(1), "error");
    assert.strictEqual(U.stepOutcome(-1), "error");
});

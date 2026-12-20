// 5.96: interface strings carry no developer notes — the end user needs no command, internal tool or
// path to use Settings (docs/5.96-settings-no-dev-notes.md). Each part of 5.96 adds what it removed.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "lib", "i18n.js");

function keys(src) {
    const D = {};
    // (the dictionary's keys: the source strings, as I18n.tr gets them)
    for (const m of src.matchAll(/^ {4}("(?:[^"\\]|\\.)*"): \[/gm)) D[JSON.parse(m[1])] = true;
    return Object.keys(D);
}

// 5.96.3: no "qs … ipc call …" in a string (the bar's own command modules excepted: the user writes
// commands there — BarPage builds that line apart)
test("no IPC command in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => /\bipc call\b/.test(k));
    assert.deepEqual(bad, []);
});

// 5.96.4: no internal tool, daemon or system path named only to say how a thing works (the tools a
// feature is for stay: pacman / Flatpak / AUR, PKGBUILD as the review choice, kitty…)
const INTERNAL = /\brestic\b|(tạo|đọc|của) kho(?=[\s…,.;)]|$)|keyring|Secret Service|secret-tool|\(gpg\)|~\/\.cache\/cliphist|\/etc\/fstab|\/etc\/ufw|\(XDG\)|hostnamectl|power-profiles-daemon|systemctl suspend|qua polkit|polkit từ chối|qua pkexec|udisks\/polkit|\binitramfs\b|\brclone\b(?!:)|enable_auth|wayvnc\/config/i;   // (audit 11 R4#7: initramfs, rclone but its "rclone:" address form, wayvnc config keys)
test("no internal tool name in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => INTERNAL.test(k));
    assert.deepEqual(bad, []);
});

// 5.96.2: no service / system command (systemctl, usermod, journalctl, mkinitcpio, pacman -U…) to type:
// a button does it, or plain words say what is wrong
const SYSTEM_CMD = /systemctl|usermod|journalctl|mkinitcpio|plymouth-set-default-theme|pacman -U|IgnorePkg/;
test("no system command in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => SYSTEM_CMD.test(k));
    assert.deepEqual(bad, []);
});

// 5.96.1: a missing package is installed with a button (Software.installPackages), never "sudo pacman -S …"
// to type — neither in a translated string nor in a literal one (the launcher's subtitles)
test("no package install command in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => /sudo pacman -S\b/.test(k));
    const { execFileSync } = require("node:child_process");
    let lit = "";
    try {
        lit = execFileSync("git", ["grep", "-n", "\"sudo pacman -S", "--", "modules", "services", "components"],
            { cwd: path.join(__dirname, ".."), encoding: "utf8" });
    } catch (e) { if (e.status !== 1) throw e; }      // (1: nothing found)
    assert.deepEqual(bad, []);
    assert.equal(lit, "");
});

module.exports = { keys };

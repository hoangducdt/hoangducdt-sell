const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "lib", "i18n.js");

function keys(src) {
    const D = {};
    for (const m of src.matchAll(/^ {4}("(?:[^"\\]|\\.)*"): \[/gm)) D[JSON.parse(m[1])] = true;
    return Object.keys(D);
}

test("no IPC command in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => /\bipc call\b/.test(k));
    assert.deepEqual(bad, []);
});

const INTERNAL = /\brestic\b|(tạo|đọc|của) kho(?=[\s…,.;)]|$)|keyring|Secret Service|secret-tool|\(gpg\)|~\/\.cache\/cliphist|\/etc\/fstab|\/etc\/ufw|\(XDG\)|hostnamectl|power-profiles-daemon|systemctl suspend|qua polkit|polkit từ chối|qua pkexec|udisks\/polkit|\binitramfs\b|\brclone\b(?!:)|enable_auth|wayvnc\/config/i;
test("no internal tool name in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => INTERNAL.test(k));
    assert.deepEqual(bad, []);
});

const SYSTEM_CMD = /systemctl|usermod|journalctl|mkinitcpio|plymouth-set-default-theme|pacman -U|IgnorePkg/;
test("no system command in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => SYSTEM_CMD.test(k));
    assert.deepEqual(bad, []);
});

test("no package install command in an interface string", () => {
    const bad = keys(fs.readFileSync(SRC, "utf8")).filter(k => /sudo pacman -S\b/.test(k));
    const { execFileSync } = require("node:child_process");
    let lit = "";
    try {
        lit = execFileSync("git", ["grep", "-n", "\"sudo pacman -S", "--", "modules", "services", "components"],
            { cwd: path.join(__dirname, ".."), encoding: "utf8" });
    } catch (e) { if (e.status !== 1) throw e; }
    assert.deepEqual(bad, []);
    assert.equal(lit, "");
});

module.exports = { keys };

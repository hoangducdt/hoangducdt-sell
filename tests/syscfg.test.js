// 6.157.11: system language, console keyboard, Secure Boot, system services (lib/syscfg.js)
const test = require("node:test");
const assert = require("node:assert");
const S = require("../lib/syscfg.js");

test("parseStatus / locales", () => {
    const st = "System Locale: LANG=en_US.UTF-8\n               LC_TIME=vi_VN\n    VC Keymap: us\n   X11 Layout: us\n    X11 Model: pc105\n";
    assert.deepStrictEqual(S.parseStatus(st), { lang: "en_US.UTF-8", keymap: "us", x11: "us" });
    assert.deepStrictEqual(S.parseStatus("System Locale: LC_CTYPE=C LANG=vi_VN.UTF-8\n"), { lang: "vi_VN.UTF-8", keymap: "", x11: "" });
    assert.deepStrictEqual(S.locales("C.UTF-8\nen_US.UTF-8\nvi_VN.UTF-8\nde_DE.ISO-8859-1\n"), ["en_US.UTF-8", "vi_VN.UTF-8"]);
});

test("argv: a generated locale only; locale-gen for the three languages only; a keymap name only", () => {
    assert.deepStrictEqual(S.setLocaleArgv("vi_VN.UTF-8", ["vi_VN.UTF-8"]), ["localectl", "set-locale", "LANG=vi_VN.UTF-8"]);
    assert.strictEqual(S.setLocaleArgv("zh_CN.UTF-8", ["vi_VN.UTF-8"]), null);
    assert.strictEqual(S.setLocaleArgv("x;y", ["x;y"]), null);
    const g = S.genLocaleArgv("zh_CN.UTF-8");
    assert.deepStrictEqual([g[0], g[g.length - 1]], ["sudo", "zh_CN.UTF-8 UTF-8"]);
    assert.strictEqual(S.genLocaleArgv("de_DE.UTF-8"), null);
    assert.deepStrictEqual(S.keymapArgv("de-latin1"), ["localectl", "set-keymap", "--no-convert", "de-latin1"]);
    assert.strictEqual(S.keymapArgv("us; rm"), null);
});

test("secureBoot: the firmware's bytes", () => {
    assert.deepStrictEqual(S.secureBoot("uefi\nSecureBoot 1\nSetupMode 0\n"), { uefi: true, on: true, setup: false, known: true });
    assert.deepStrictEqual(S.secureBoot("uefi\n"), { uefi: true, on: false, setup: false, known: false });
    assert.deepStrictEqual(S.secureBoot(""), { uefi: false, on: false, setup: false, known: false });
});

test("parseServices / serviceArgv: the listed units only", () => {
    const t = "Id=bluetooth.service\nLoadState=loaded\nActiveState=active\nUnitFileState=enabled\n\nId=sshd.service\nLoadState=not-found\nActiveState=inactive\nUnitFileState=\n";
    assert.deepStrictEqual(S.parseServices(t), { "bluetooth.service": { loaded: true, active: true, enabled: true }, "sshd.service": { loaded: false, active: false, enabled: false } });
    assert.deepStrictEqual(S.serviceArgv("sshd.service", true), ["systemctl", "enable", "--now", "sshd.service"]);
    assert.deepStrictEqual(S.serviceArgv("cups.socket", false), ["systemctl", "disable", "--now", "cups.socket"]);
    assert.strictEqual(S.serviceArgv("NetworkManager.service", false), null);
});

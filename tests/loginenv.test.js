const test = require("node:test");
const assert = require("node:assert");
const E = require("../lib/loginenv.js");

test("parseEnv0 reads NUL-separated K=V after the marker, ignoring what login scripts print", () => {
    const out = "Welcome!\n" + E.MARKER + "\0PATH=/a:/b\0DOTNET_ROOT=/d\0MULTI=x\ny=1\0EQ=a=b\0bad\0";
    assert.deepEqual(E.parseEnv0(out), { PATH: "/a:/b", DOTNET_ROOT: "/d", MULTI: "x\ny=1", EQ: "a=b" });
    assert.deepEqual(E.parseEnv0("no marker\0PATH=/x\0"), {});
    assert.deepEqual(E.parseEnv0(""), {});
});

test("envDelta keeps only variables the login shell adds or changes", () => {
    const login = { PATH: "/home/u/.dotnet:/usr/bin", DOTNET_ROOT: "/home/u/.dotnet", HOME: "/home/u", PWD: "/tmp", SHLVL: "2", _: "/usr/bin/env" };
    const current = { PATH: "/usr/bin", HOME: "/home/u" };
    assert.deepEqual(E.envDelta(login, k => current[k] ?? null), { PATH: "/home/u/.dotnet:/usr/bin", DOTNET_ROOT: "/home/u/.dotnet" });
});

test("envDelta never forwards session-owned or volatile variables", () => {
    const login = { WAYLAND_DISPLAY: "wayland-9", DISPLAY: ":9", NIRI_SOCKET: "/x", XDG_RUNTIME_DIR: "/r", DBUS_SESSION_BUS_ADDRESS: "u", TERM: "dumb", OLDPWD: "/", FOO: "1" };
    assert.deepEqual(E.envDelta(login, () => null), { FOO: "1" });
});

test("loginCommand runs the user's shell as a login shell, falling back to sh", () => {
    assert.deepEqual(E.loginCommand("/usr/bin/fish").slice(0, 3), ["/usr/bin/fish", "-l", "-c"]);
    assert.deepEqual(E.loginCommand("").slice(0, 2), ["/bin/sh", "-l"]);
    assert.ok(E.loginCommand("/bin/bash")[3].includes(E.MARKER));
});

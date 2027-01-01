const test = require("node:test");
const assert = require("node:assert");
const A = require("../lib/account.js");

test("parsePasswd: the user, the full name (GECOS first field), the shell", () => {
    assert.deepStrictEqual(A.parsePasswd("u:x:1000:1000:Hoàng Đức,,,:/home/u:/usr/bin/fish\n"), { user: "u", name: "Hoàng Đức", shell: "/usr/bin/fish" });
    assert.deepStrictEqual(A.parsePasswd("u:x:1000:1000::/home/u:/bin/bash"), { user: "u", name: "", shell: "/bin/bash" });
    assert.deepStrictEqual(A.parsePasswd(""), { user: "", name: "", shell: "" });
});

test("shells: login shells only, one path each (/usr/bin first), the current path kept", () => {
    const etc = "# Pathnames\n\n/bin/sh\n/bin/bash\n/bin/rbash\n/usr/bin/sh\n/usr/bin/bash\n/usr/bin/rbash\n/usr/bin/systemd-home-fallback-shell\n/usr/bin/git-shell\n/usr/bin/fish\n/bin/fish\n/usr/bin/nologin\n";
    assert.deepStrictEqual(A.shells(etc, "/usr/bin/fish"), [{ path: "/usr/bin/bash", name: "bash" }, { path: "/usr/bin/fish", name: "fish" }]);
    assert.strictEqual(A.shells(etc, "/bin/bash").find(s => s.name === "bash").path, "/bin/bash");
    assert.deepStrictEqual(A.shells("", ""), []);
});

test("nameOk / chfnArgv / chshArgv / passwdArgv", () => {
    assert.ok(A.nameOk("Hoàng Đức"));
    for (const bad of ["", "  ", "a:b", "a,b", "a=b", "a\nb", "x".repeat(65)]) assert.ok(!A.nameOk(bad), JSON.stringify(bad));
    assert.deepStrictEqual(A.chfnArgv(" Hoàng Đức "), ["chfn", "-f", "Hoàng Đức"]);
    assert.strictEqual(A.chfnArgv("a,b"), null);
    const list = [{ path: "/usr/bin/fish", name: "fish" }];
    assert.deepStrictEqual(A.chshArgv("/usr/bin/fish", list), ["chsh", "-s", "/usr/bin/fish"]);
    assert.strictEqual(A.chshArgv("/tmp/evil", list), null);
    assert.deepStrictEqual(A.passwdArgv(), ["passwd"]);
});


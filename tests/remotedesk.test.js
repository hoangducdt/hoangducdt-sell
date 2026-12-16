// 6.52.1: the remote desktop tile — wayvnc, on this machine only unless its config asks for a password.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/remotedesk.js");

test("parseCfg: key=value lines, comments, booleans", () => {
    assert.deepEqual(R.parseCfg("# x\naddress=0.0.0.0\nport = 5901\nenable_auth=true\npassword=p\n"),
        { address: "0.0.0.0", port: 5901, auth: true });
    assert.deepEqual(R.parseCfg(""), { address: "", port: 0, auth: false });
    assert.equal(R.parseCfg("enable_auth=false").auth, false);
});

test("loopback addresses", () => {
    for (const a of ["127.0.0.1", "localhost", "::1", "127.1.2.3"]) assert.equal(R.loopback(a), true, a);
    for (const a of ["0.0.0.0", "192.168.1.5", "::", ""]) assert.equal(R.loopback(a), false, a);
});

test("plan: this machine by default; the network only with a password in wayvnc's config", () => {
    assert.deepEqual(R.plan({ lan: false, port: 5900 }, R.parseCfg("")), { argv: ["wayvnc", "127.0.0.1", "5900"], where: "127.0.0.1:5900" });
    assert.equal(R.plan({ lan: true, port: 5900 }, R.parseCfg("")).error, "noauth");
    assert.equal(R.plan({ lan: true, port: 5900 }, R.parseCfg("enable_auth=false")).error, "noauth");
    assert.deepEqual(R.plan({ lan: true, port: 5901 }, R.parseCfg("enable_auth=true")), { argv: ["wayvnc", "0.0.0.0", "5901"], where: "0.0.0.0:5901" });
    assert.equal(R.plan({ lan: false, port: 70000 }, R.parseCfg("")).argv[2], "5900", "bad port → default");
});

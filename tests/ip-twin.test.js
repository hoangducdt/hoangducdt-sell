const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const FILES = ["lib/globaldns.js", "lib/netprofile.js", "lib/vpnextra.js"];
const block = src => { const m = /^const IP_V4_RE = [\s\S]*?^function ipKey\(s\) \{.*\}$/m.exec(src); return m ? m[0] : null; };

test("one IP check: the same block, byte for byte, in each lib that reads addresses (B10, criterion 3)", () => {
    const blocks = FILES.map(f => block(read(f)));
    blocks.forEach((b, i) => assert.ok(b, FILES[i] + " has no IP block"));
    for (let i = 1; i < blocks.length; i++) assert.equal(blocks[i], blocks[0], FILES[i] + " differs from " + FILES[0]);
    for (const f of FILES) assert.doesNotMatch(read(f).replace(block(read(f)), ""), /\/\^\[0-9A-Fa-f:\]\{2,39\}\$\/|25\[0-5\]\|2\[0-4\]/, f + " keeps an older, looser check");
});

test("the three libs agree on every address case (B10)", () => {
    const NP = require("../lib/netprofile.js"), V = require("../lib/vpnextra.js");
    const good = ["1.1.1.1", "255.255.255.255", "0.0.0.0", "::1", "fd00::1", "2606:4700:4700:0:0:0:0:1111", "1:2:3:4:5:6:7::", "::ffff:1"];
    const bad = ["999.1.1.1", "256.0.0.1", "08.8.8.8", "010.1.1.1", "1.1.1", "1.1.1.1.1", ":::", "1:2::3::4", "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7", "12345::1", "g::1", ":1::2", "1::2:"];
    for (const a of good) {
        assert.ok(NP.isV4(a) || NP.isV6(a), "netprofile good " + a);
        assert.notEqual(V.parseDns(a), null, "vpnextra good " + a);
        assert.equal(V.parseDns(a).v4.length + V.parseDns(a).v6.length, 1, "vpnextra good " + a);
    }
    for (const a of bad) {
        assert.ok(!NP.isV4(a) && !NP.isV6(a), "netprofile bad " + a);
        assert.ok(V.parseDns(a) === null || V.parseDns(a).v4.length + V.parseDns(a).v6.length === 0, "vpnextra bad " + a);
    }
});

test("NetProfiles: a long IPv6 and NetworkManager's short form are the same server, so nothing is applied again and again (B10)", () => {
    const NP = require("../lib/netprofile.js");
    const prof = { v4: { dns: "1.1.1.1" }, v6: { dns: "2606:4700:4700::1111" } };
    assert.equal(NP.needsShared(prof, ["1.1.1.1", "2606:4700:4700:0:0:0:0:1111"]), false);
    assert.equal(NP.needsShared(prof, ["1.1.1.1", "2606:4700:4700:0000:0000:0000:0000:1111"]), false);
    assert.equal(NP.needsShared(prof, ["1.1.1.1", "2606:4700:4700::1001"]), true);
    assert.equal(NP.dnsPick([{ id: "cf", servers: "1.1.1.1, 2606:4700:4700::1111" }], "1.1.1.1", "2606:4700:4700:0:0:0:0:1111"), "cf");
});

test("NetProfiles: an automatic apply runs once per connection, its DNS now and the shared servers; a change to either runs it again (B10)", () => {
    const NP = require("../lib/netprofile.js");
    const prof = { uuid: "u1", v4: { dns: "8.8.8.8" }, v6: { dns: "" } };
    const k = NP.autoKey(prof, ["1.1.1.1"]);
    assert.equal(NP.autoKey(prof, ["1.1.1.1"]), k);
    assert.notEqual(NP.autoKey(prof, ["9.9.9.9"]), k, "the user picked other shared servers");
    assert.notEqual(NP.autoKey({ ...prof, v4: { dns: "8.8.4.4" } }, ["1.1.1.1"]), k, "the connection's DNS changed");
    assert.notEqual(NP.autoKey({ ...prof, uuid: "u2" }, ["1.1.1.1"]), k);
    const src = read("services/NetProfiles.qml");
    assert.match(src, /const k = P\.autoKey\(p, root\.shared\.servers\);\s*if \(root\.tried\[k\]\) continue;\s*root\.tried\[k\] = true;/, "a failed or done apply is not queued again by itself");
});

test("ipKey writes one address one way in each lib, so the twins stay in use (CodeQL js/unused-local-variable)", () => {
    for (const f of FILES) {
        const L = require("../" + f);
        assert.equal(typeof L.ipKey, "function", f);
        assert.equal(L.ipKey("2606:4700:4700:0:0:0:0:1111"), L.ipKey("2606:4700:4700::1111"), f);
        assert.equal(L.ipKey("FD00::1"), "fd00:0:0:0:0:0:0:1", f);
        assert.equal(L.ipKey("1.1.1.1"), "1.1.1.1", f);
    }
});

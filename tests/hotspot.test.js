const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../lib/hotspot.js");

test("hotspot: SSID 1–32 bytes, no control characters; WPA password 8–63 printable ASCII, no edge spaces", () => {
    assert.ok(H.validSsid("Nhà Đức"));
    assert.ok(!H.validSsid(""));
    assert.ok(!H.validSsid("a".repeat(33)));
    assert.ok(!H.validSsid("ă".repeat(17)));          // 34 bytes in UTF-8
    assert.ok(!H.validSsid("x\ny"));
    assert.ok(!H.validSsid(" edge"));                 // nmcli edit trims: it would save another name
    assert.ok(H.validPassword("12345678"));
    assert.ok(H.validPassword("a b c d e"));
    assert.ok(!H.validPassword("1234567"));
    assert.ok(!H.validPassword("x".repeat(64)));
    assert.ok(!H.validPassword("mật khẩu1"));
    assert.ok(!H.validPassword("pass\nword1"));
    assert.ok(!H.validPassword(" leading1"));
});

test("hotspot: settings go to `nmcli connection edit` on stdin (never argv); invalid input → null", () => {
    assert.deepEqual(H.editArgv(), ["nmcli", "connection", "edit", "id", H.NAME]);
    assert.equal(H.editInput("Nhà Đức", "secret123"),
                 "set 802-11-wireless.ssid Nhà Đức\nset 802-11-wireless-security.psk secret123\nsave persistent\nquit\n");
    assert.equal(H.editInput("ok", ""), "set 802-11-wireless.ssid ok\nsave persistent\nquit\n");   // password kept
    assert.equal(H.editInput("ok", "short"), null);
    assert.equal(H.editInput("a\nremove x", "secret123"), null);
    assert.equal(H.editInput("ok", "secret123\nsave"), null);
});

test("hotspot: start script — creates the profile once with a random password made inside sh (printf builtin)", () => {
    const a = H.startArgv("wlan0", "my-pc");
    assert.equal(a[0], "sh");
    assert.deepEqual(a.slice(3), ["sh", "wlan0", "my-pc", H.NAME]);
    const s = a[2];
    assert.match(s, /\/dev\/urandom/);
    assert.match(s, /printf '[^']*psk %s/);
    assert.match(s, /802-11-wireless\.mode ap/);
    assert.match(s, /ipv4\.method shared/);
    assert.match(s, /autoconnect no/);
    assert.match(s, /connection up id "\$3"/);
    assert.ok(!/wlan0|my-pc/.test(s));                 // values only as $1 $2 $3
    assert.equal(H.startArgv("wlan0; x", "a"), null);
    assert.equal(H.startArgv("wlan0", "bad\nname")[5], "");   // → the host name, inside sh
    assert.deepEqual(H.stopArgv(), ["nmcli", "connection", "down", "id", H.NAME]);
});

test("hotspot: reading back SSID + password (-s -g) and counting connected clients", () => {
    assert.deepEqual(H.secretsArgv(), ["nmcli", "-s", "-g", "802-11-wireless.ssid,802-11-wireless-security.psk", "connection", "show", "id", H.NAME]);
    assert.deepEqual(H.parseSecrets("Nhà Đức\nsecret123\n"), { ssid: "Nhà Đức", password: "secret123" });
    assert.deepEqual(H.parseSecrets("a\\:b\npw\\\\x1234\n"), { ssid: "a:b", password: "pw\\x1234" });   // nmcli -g escapes : and \
    assert.deepEqual(H.parseSecrets(""), { ssid: "", password: "" });
    assert.equal(H.stations("Station aa:bb:cc:dd:ee:ff (on wlan0)\n\tinactive time:\t10 ms\nStation 11:22:33:44:55:66 (on wlan0)\n"), 2);
    assert.equal(H.stations(""), 0);
    assert.deepEqual(H.stationsArgv("wlan0"), ["iw", "dev", "wlan0", "station", "dump"]);
});

test("hotspot: active = the Wi-Fi device carries the hotspot profile", () => {
    const devs = [{ dev: "eth0", type: "ethernet", connected: true, conn: "Wired" }, { dev: "wlan0", type: "wifi", connected: true, conn: H.NAME }];
    assert.equal(H.isActive(devs), true);
    assert.equal(H.isActive([{ dev: "wlan0", type: "wifi", connected: true, conn: "Home" }]), false);
    assert.equal(H.wifiDev(devs), "wlan0");
    assert.equal(H.wifiDev([]), "");
});

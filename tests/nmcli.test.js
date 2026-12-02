const test = require("node:test");
const assert = require("node:assert/strict");

test("parseDevices: ethernet and Wi-Fi cards with their state and connection (escaped colons kept)", () => {
    const N = require("../lib/nmcli.js");
    const out = "HoangDuc:ethernet:connected:Wired\ndocker0:bridge:connected (externally):docker0\n8C\\:D9:bt:disconnected:\nwlan0:wifi:connected:Nha\\:Tang2\np2p-dev-wlan0:wifi-p2p:disconnected:\n";
    assert.deepEqual(N.parseDevices(out), [
        { dev: "HoangDuc", type: "ethernet", connected: true, conn: "Wired" },
        { dev: "wlan0", type: "wifi", connected: true, conn: "Nha:Tang2" }]);
});

test("primaryDevice: the card the default route goes through (lowest metric) — that is what the Internet uses", () => {
    const N = require("../lib/nmcli.js");
    const devs = [{ dev: "eth0", type: "ethernet", connected: true, conn: "Wired" }, { dev: "wlan0", type: "wifi", connected: true, conn: "Nha" }];
    assert.equal(N.primaryDevice(devs, "default via 192.168.1.1 dev wlan0 proto dhcp metric 600\ndefault via 192.168.1.1 dev eth0 proto static metric 100\n").dev, "eth0");
    assert.equal(N.primaryDevice(devs, "default via 10.0.0.1 dev wlan0 metric 50\ndefault via 192.168.1.1 dev eth0 metric 100\n").dev, "wlan0");
    assert.equal(N.primaryDevice(devs, "").dev, "eth0");            // no route yet: a connected cable first
    assert.equal(N.primaryDevice([], ""), null);
});

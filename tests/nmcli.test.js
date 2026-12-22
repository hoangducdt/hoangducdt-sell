const test = require("node:test");
const assert = require("node:assert/strict");

test("parseDevices: ethernet and Wi-Fi cards with their state and connection (escaped colons kept)", () => {
    const N = require("../lib/nmcli.js");
    const out = "enp3s0:ethernet:connected:Wired\ndocker0:bridge:connected (externally):docker0\n8C\\:D9:bt:disconnected:\nwlan0:wifi:connected:Home\\:5G\np2p-dev-wlan0:wifi-p2p:disconnected:\n";
    assert.deepEqual(N.parseDevices(out), [
        { dev: "enp3s0", type: "ethernet", connected: true, conn: "Wired" },
        { dev: "wlan0", type: "wifi", connected: true, conn: "Home:5G" }]);
});

test("primaryDevice: the card the default route goes through (lowest metric) — that is what the Internet uses", () => {
    const N = require("../lib/nmcli.js");
    const devs = [{ dev: "eth0", type: "ethernet", connected: true, conn: "Wired" }, { dev: "wlan0", type: "wifi", connected: true, conn: "Nha" }];
    assert.equal(N.primaryDevice(devs, "default via 192.168.1.1 dev wlan0 proto dhcp metric 600\ndefault via 192.168.1.1 dev eth0 proto static metric 100\n").dev, "eth0");
    assert.equal(N.primaryDevice(devs, "default via 10.0.0.1 dev wlan0 metric 50\ndefault via 192.168.1.1 dev eth0 metric 100\n").dev, "wlan0");
    assert.equal(N.primaryDevice(devs, "").dev, "eth0");
    assert.equal(N.primaryDevice([], ""), null);
});

test("4.7.6: 'connected (externally)' counts; VPN / modem kept as kind other; the local network stays primary", () => {
    const N = require("../lib/nmcli.js");
    const out = "eth0:ethernet:connected (externally):eth0\nwg0:wireguard:connected:office\nwwan0:gsm:connected:Viettel\ndocker0:bridge:connected (externally):docker0\nwlan0:wifi:connecting (configuring):Nha\n";
    const d = N.parseDevices(out);
    assert.deepEqual(d.map(x => [x.dev, x.type, x.connected]), [["eth0", "ethernet", true], ["wg0", "other", true], ["wwan0", "other", true], ["wlan0", "wifi", false]]);
    assert.equal(d.find(x => x.dev === "wwan0").via, "gsm");
    assert.equal(N.primaryDevice(d, "default dev wg0 proto static metric 50\ndefault via 192.168.1.1 dev eth0 metric 100\n").dev, "eth0");
    const m = N.parseDevices("wwan0:gsm:connected:Viettel\nwlan0:wifi:disconnected:\n");
    assert.equal(N.primaryDevice(m, "default via 10.64.0.1 dev wwan0 metric 700\n").dev, "wwan0");
    assert.equal(N.primaryDevice(m, "").dev, "wwan0");
});

test("wifiDisconnectArgv: every connected Wi-Fi card, none → null", () => {
    const N = require("../lib/nmcli.js");
    const devs = [{ dev: "wlan0", type: "wifi", connected: false }, { dev: "enp5s0", type: "ethernet", connected: true },
                  { dev: "wlan1", type: "wifi", connected: true }];
    assert.deepEqual(N.wifiDisconnectArgv(devs), ["nmcli", "device", "disconnect", "wlan1"]);
    assert.equal(N.wifiDisconnectArgv(devs.slice(0, 2)), null);
    assert.equal(N.wifiDisconnectArgv(null), null);
});

test("parseSavedWifi: profiles (uuid, name) by their real SSID", () => {
    const N = require("../lib/nmcli.js");
    const text = "connection.id:Nhà\nconnection.uuid:1111-a\n802-11-wireless.ssid:Home\\:5G\n\nconnection.id:Cafe\nconnection.uuid:2222-b\n802-11-wireless.ssid:Cafe\n\n";
    const s = N.parseSavedWifi(text);
    assert.deepEqual(s, [{ id: "Nhà", uuid: "1111-a", ssid: "Home:5G" }, { id: "Cafe", uuid: "2222-b", ssid: "Cafe" }]);
    assert.equal(N.savedUuid(s, "Home:5G"), "1111-a");
    assert.equal(N.savedUuid(s, "Nhà"), "");
    assert.deepEqual(N.parseSavedWifi(""), []);
});

test("parseVpns: VPN and WireGuard profiles from `nmcli -t -f NAME,UUID,TYPE,ACTIVE connection show`", () => {
    const N = require("../lib/nmcli.js");
    const text = "Wired:baad-1:802-3-ethernet:yes\nOffice\\: HQ:aaaa-2:vpn:no\nwg-home:bbbb-3:wireguard:yes\ndocker0:cccc-4:bridge:yes\n";
    assert.deepEqual(N.parseVpns(text), [
        { name: "Office: HQ", uuid: "aaaa-2", type: "vpn", active: false },
        { name: "wg-home", uuid: "bbbb-3", type: "wireguard", active: true }
    ]);
    assert.deepEqual(N.parseVpns(""), []);
});

test("vpnToggle: any up → take them all down; none up → bring up the preferred one (else the first); uuids only", () => {
    const N = require("../lib/nmcli.js");
    const vpns = [{ name: "a", uuid: "u1", active: false }, { name: "b", uuid: "u2", active: true }];
    assert.deepEqual(N.vpnToggle(vpns, ""), [["nmcli", "connection", "down", "uuid", "u2"]]);
    const off = vpns.map(v => Object.assign({}, v, { active: false }));
    assert.deepEqual(N.vpnToggle(off, "u2"), [["nmcli", "-w", "30", "connection", "up", "uuid", "u2"]]);
    assert.deepEqual(N.vpnToggle(off, "gone"), [["nmcli", "-w", "30", "connection", "up", "uuid", "u1"]]);
    assert.deepEqual(N.vpnToggle([], ""), []);
});

test("portalNotice: only the step into a captive portal notifies (not every refresh while it lasts)", () => {
    const N = require("../lib/nmcli.js");
    assert.equal(N.portalNotice("full", "portal"), true);
    assert.equal(N.portalNotice("unknown", "portal"), true);
    assert.equal(N.portalNotice("portal", "portal"), false);
    assert.equal(N.portalNotice("portal", "full"), false);
    assert.equal(N.portalNotice("limited", "none"), false);
});

test("checkUri: NetworkManager's connectivity-check URL from busctl, only plain http(s)", () => {
    const N = require("../lib/nmcli.js");
    assert.equal(N.checkUri('s "http://ping.archlinux.org/nm-check.txt"\n'), "http://ping.archlinux.org/nm-check.txt");
    assert.equal(N.checkUri('s ""\n'), "");
    assert.equal(N.checkUri('s "file:///etc/passwd"'), "");
    assert.equal(N.checkUri(""), "");
});

test("wifiSecret: key-mgmt / psk / wep-key0 lines from nmcli -s -g (escapes undone)", () => {
    const N = require("../lib/nmcli.js");
    assert.deepEqual(N.wifiSecretArgv("u-1"), ["nmcli", "-s", "-g", "802-11-wireless-security.key-mgmt,802-11-wireless-security.psk,802-11-wireless-security.wep-key0", "connection", "show", "uuid", "u-1"]);
    assert.deepEqual(N.parseWifiSecret("wpa-psk\nab\\:c\n\n"), { security: "wpa-psk", password: "ab:c" });
    assert.deepEqual(N.parseWifiSecret("none\n\nk3y\n"), { security: "none", password: "k3y" });
    assert.deepEqual(N.parseWifiSecret(""), { security: "", password: "" });
});

test("wifiQr: the WIFI: string phones scan to join (special characters escaped; enterprise not shareable)", () => {
    const N = require("../lib/nmcli.js");
    assert.equal(N.wifiQr("Nha", "wpa-psk", "p@ss"), "WIFI:T:WPA;S:Nha;P:p@ss;;");
    assert.equal(N.wifiQr("Café;1", "sae", 'a\\b,c:d"e'), 'WIFI:T:WPA;S:Café\\;1;P:a\\\\b\\,c\\:d\\"e;;');
    assert.equal(N.wifiQr("Open", "", ""), "WIFI:T:nopass;S:Open;;");
    assert.equal(N.wifiQr("Open", "owe", ""), "WIFI:T:nopass;S:Open;;");
    assert.equal(N.wifiQr("Old", "none", "k3y"), "WIFI:T:WEP;S:Old;P:k3y;;");
    assert.equal(N.wifiQr("Corp", "wpa-eap", ""), "");
    assert.equal(N.wifiQr("", "wpa-psk", "x"), "");
});

test("details (6.18): IP, netmask, gateway, DNS, MAC from nmcli -t device show (colons escaped or not)", () => {
    const N = require("../lib/nmcli.js");
    assert.deepEqual(N.detailsArgv("wlan0"), ["nmcli", "-t", "-f", "GENERAL.HWADDR,IP4.ADDRESS,IP4.GATEWAY,IP4.DNS,IP6.ADDRESS", "device", "show", "wlan0"]);
    const out = "GENERAL.HWADDR:8C\\:D9\\:00\\:11\\:22\\:33\nIP4.ADDRESS[1]:192.168.1.23/24\nIP4.GATEWAY:192.168.1.1\nIP4.DNS[1]:1.1.1.1\nIP4.DNS[2]:8.8.8.8\nIP6.ADDRESS[1]:fe80\\:\\:1/64\n";
    assert.deepEqual(N.parseDetails(out), { mac: "8C:D9:00:11:22:33", ip: "192.168.1.23", netmask: "255.255.255.0", gateway: "192.168.1.1", dns: ["1.1.1.1", "8.8.8.8"], ip6: "fe80::1/64" });
    assert.equal(N.netmask(20), "255.255.240.0");
    assert.equal(N.netmask(32), "255.255.255.255");
    assert.deepEqual(N.parseDetails(""), { mac: "", ip: "", netmask: "", gateway: "", dns: [], ip6: "" });
});

test("activeAp (6.18): the access point in use — BSSID, band, signal, rate", () => {
    const N = require("../lib/nmcli.js");
    const out = " :AA\\:BB\\:CC\\:DD\\:EE\\:01:2437 MHz:40:65 Mbit/s\n*:AA\\:BB\\:CC\\:DD\\:EE\\:02:5180 MHz:72:540 Mbit/s\n";
    assert.deepEqual(N.activeAp(out), { bssid: "AA:BB:CC:DD:EE:02", freq: "5180 MHz", band: "5 GHz", signal: 72, rate: "540 Mbit/s" });
    assert.equal(N.activeAp(" :x:2437 MHz:40:65 Mbit/s\n"), null);
    assert.equal(N.activeAp("*:AA:2437 MHz:40:1 Mbit/s").band, "2.4 GHz");
});

test("meteredOf: NetworkManager's Metered — yes / guessed yes; no, guessed no, unknown or nothing: not", () => {
    const N = require("../lib/nmcli.js");
    assert.equal(N.meteredOf("u 1\n"), true); assert.equal(N.meteredOf("u 3"), true);
    assert.equal(N.meteredOf("u 4"), false); assert.equal(N.meteredOf("u 0"), false); assert.equal(N.meteredOf(""), false);
});

test("withActive: the Wi-Fi in use from the connected cards, mapped through saved profiles; in use first", () => {
    const N = require("../lib/nmcli.js");
    const scanned = [{ ssid: "A", signal: 90, secure: true, active: true }, { ssid: "B", signal: 50, secure: false, active: false }];
    const wifi = conn => [{ dev: "wlan0", type: "wifi", connected: !!conn, conn: conn }];
    assert.deepStrictEqual(N.withActive(scanned, wifi(""), []).map(n => n.active), [false, false], "disconnected: none in use");
    const b = N.withActive(scanned, wifi("B"), []);
    assert.deepStrictEqual(b.map(n => [n.ssid, n.active]), [["B", true], ["A", false]], "connected to B: B in use, first");
    const named = N.withActive(scanned, wifi("Home profile"), [{ id: "Home profile", uuid: "u", ssid: "A" }]);
    assert.deepStrictEqual(named.map(n => [n.ssid, n.active]), [["A", true], ["B", false]], "a profile named apart from its SSID");
    assert.deepStrictEqual(N.withActive(scanned, [{ dev: "eth0", type: "ethernet", connected: true, conn: "A" }], []).map(n => n.active), [false, false], "a cable is no Wi-Fi");
    assert.strictEqual(scanned[0].active, true, "the scanned list is not changed");
});

test("a hidden / bidi character in an SSID is shown as ⟨U+…⟩ where a password is asked", () => {
    const N = require("../lib/nmcli.js");
    assert.deepEqual(N.ssidShown("Free\u200bWiFi"), { text: "Free⟨U+200B⟩WiFi", hidden: true });
    assert.deepEqual(N.ssidShown("Cafe\u202eipf"), { text: "Cafe⟨U+202E⟩ipf", hidden: true });
    assert.deepEqual(N.ssidShown("Cafe Đà Lạt"), { text: "Cafe Đà Lạt", hidden: false });
});
test("QML: every SSID shown in the network popup / page goes through Nm.ssidShown", () => {
    const fs = require("node:fs"), path = require("node:path"), bad = [];
    for (const f of ["modules/network/NetworkPopup.qml", "modules/settings/pages/NetworkPage.qml"]) {
        fs.readFileSync(path.join(__dirname, "..", f), "utf8").split("\n").forEach((l, i) => {
            for (const m of l.matchAll(/\b(?:text|title|label):([^;]*)/g)) if (/\b(?:ssid|askFor)\b/.test(m[1]) && !/ssidShown/.test(m[1])) bad.push(f + ":" + (i + 1));
        });
    }
    assert.deepEqual(bad, []);
});

test("hidden Wi-Fi: the password is asked for, never an argument; bad names and passwords are refused (6.167.4)", () => {
    const { hiddenArgv } = require("../lib/nmcli.js");
    assert.deepEqual(hiddenArgv("Quán cà phê", "matkhau1"), ["nmcli", "-w", "30", "--ask", "device", "wifi", "connect", "Quán cà phê", "hidden", "yes"]);
    assert.deepEqual(hiddenArgv("Open", ""), ["nmcli", "-w", "30", "device", "wifi", "connect", "Open", "hidden", "yes"]);
    for (const [n, p] of [["", ""], ["  ", ""], ["-x", ""], ["x".repeat(33), ""], ["ê".repeat(17), ""], ["ok", "short"]]) assert.equal(hiddenArgv(n, p), null, n + p);
});

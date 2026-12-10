// Wi-Fi hotspot through one NetworkManager profile ("sell-hotspot": AP mode, ipv4 shared = NAT +
// DHCP over the other connection). The password lives in NM's store (root-only); it never goes
// into argv, a log or config.json: it is made inside sh (printf is a builtin) or written to
// `nmcli connection edit` on stdin, and read back with `nmcli -s -g` only to show it.

const NAME = "sell-hotspot";

function utf8Len(s) {
    let n = 0;
    for (const ch of String(s)) {
        const c = ch.codePointAt(0);
        n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    }
    return n;
}

// (nmcli edit trims a value: edge spaces would save another name / password)
function validSsid(s) {
    s = String(s || "");
    const n = utf8Len(s);
    return n >= 1 && n <= 32 && !/[\x00-\x1f\x7f]/.test(s) && s.trim() === s;
}
function validPassword(p) {
    p = String(p || "");
    return /^[\x20-\x7e]{8,63}$/.test(p) && p.trim() === p;
}
function validIfname(i) {
    return /^[A-Za-z0-9_.-]{1,15}$/.test(String(i || ""));
}

function editArgv() { return ["nmcli", "connection", "edit", "id", NAME]; }
// stdin for editArgv(); an empty password keeps the saved one. null = invalid input.
function editInput(ssid, password) {
    if (!validSsid(ssid) || (password !== "" && !validPassword(password))) return null;
    return "set 802-11-wireless.ssid " + ssid + "\n" + (password ? "set 802-11-wireless-security.psk " + password + "\n" : "") + "save persistent\nquit\n";
}

const START = [
    'ifn=$1; ssid=$2; [ -n "$ssid" ] || ssid=$(uname -n | cut -c1-32)',
    'if ! nmcli -t -f NAME connection show | grep -qxF -- "$3"; then',
    '  nmcli connection add type wifi ifname "$ifn" con-name "$3" autoconnect no ssid "$ssid" 802-11-wireless.mode ap 802-11-wireless.band bg' +
    ' ipv4.method shared ipv6.method disabled wifi-sec.key-mgmt wpa-psk wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.group ccmp >/dev/null || exit 1',
    "  pw=$(LC_ALL=C tr -dc 'a-km-zA-HJ-NP-Z2-9' </dev/urandom | head -c 12)",
    "  printf 'set 802-11-wireless-security.psk %s\\nsave persistent\\nquit\\n' \"$pw\" | nmcli connection edit id \"$3\" >/dev/null || exit 1",
    'else',
    '  nmcli connection modify id "$3" connection.interface-name "$ifn" || exit 1',
    'fi',
    'exec nmcli -w 30 connection up id "$3"'
].join("\n");

// bring the hotspot up on `ifname` (the profile is made on first use: SSID `ssid` or the host name, random password)
function startArgv(ifname, ssid) {
    if (!validIfname(ifname)) return null;
    return ["sh", "-c", START, "sh", ifname, validSsid(ssid) ? ssid : "", NAME];
}
function stopArgv() { return ["nmcli", "connection", "down", "id", NAME]; }

function secretsArgv() {
    return ["nmcli", "-s", "-g", "802-11-wireless.ssid,802-11-wireless-security.psk", "connection", "show", "id", NAME];
}
function parseSecrets(text) {
    const l = String(text || "").split("\n");
    const un = s => String(s || "").replace(/\\(.)/g, "$1");
    return { ssid: un(l[0]), password: un(l[1]) };
}

function stationsArgv(ifname) { return ["iw", "dev", ifname, "station", "dump"]; }
function stations(text) {
    return (String(text || "").match(/^Station /gm) || []).length;
}

function isActive(devices) {
    return (devices || []).some(d => d.type === "wifi" && d.conn === NAME);
}
function wifiDev(devices) {
    const d = (devices || []).find(x => x.type === "wifi");
    return d ? d.dev : "";
}

if (typeof module !== "undefined")
    module.exports = { NAME, validSsid, validPassword, editArgv, editInput, startArgv, stopArgv, secretsArgv, parseSecrets, stationsArgv, stations, isActive, wifiDev };

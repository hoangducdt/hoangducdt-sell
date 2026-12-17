// 6.29: phones over KDE Connect: kdeconnect-cli (devices, ping, ring, share) and the battery plugin's
// D-Bus properties (org.kde.kdeconnect.device.battery: charge, isCharging). Nothing when kdeconnectd
// is not installed ("@none").
const ID_RE = /^[A-Za-z0-9_]{1,128}$/;   // device ids are D-Bus path parts

const LIST_SH =
    'command -v kdeconnect-cli >/dev/null 2>&1 || { echo @none; exit 0; }\n' +
    'echo @known; timeout 5 kdeconnect-cli -l --id-name-only 2>/dev/null\n' +
    'a=$(timeout 5 kdeconnect-cli -a --id-only 2>/dev/null); echo @online; printf "%s\\n" "$a"\n' +
    'for id in $a; do case "$id" in *[!A-Za-z0-9_]*) continue;; esac\n' +
    '  printf "@bat %s " "$id"; timeout 3 busctl --user get-property org.kde.kdeconnect "/modules/kdeconnect/devices/$id/battery" ' +
    'org.kde.kdeconnect.device.battery charge isCharging 2>/dev/null | tr "\\n" " "; echo\n' +
    'done\n';

// → { available, devices: [{ id, name, online, battery (-1 unknown), charging }] }
function parse(text) {
    const t = String(text || "");
    if (/^@none/m.test(t) || !/^@known/m.test(t)) return { available: false, devices: [] };
    const known = [], online = {}, bat = {};
    let sec = "";
    for (const line of t.split("\n")) {
        if (line === "@known" || line === "@online") { sec = line; continue; }
        const b = /^@bat (\S+) i (\d+) b (true|false)/.exec(line);
        if (b) { bat[b[1]] = { battery: Math.min(100, +b[2]), charging: b[3] === "true" }; continue; }
        if (line.charAt(0) === "@") { sec = ""; continue; }
        if (sec === "@known") {
            const sp = line.indexOf(" "), id = sp > 0 ? line.slice(0, sp) : line;
            if (ID_RE.test(id)) known.push({ id, name: sp > 0 ? line.slice(sp + 1).trim() : id });
        } else if (sec === "@online" && ID_RE.test(line.trim())) online[line.trim()] = true;
    }
    return { available: true, devices: known.map(d => ({ id: d.id, name: d.name, online: !!online[d.id],
        battery: bat[d.id] ? bat[d.id].battery : -1, charging: bat[d.id] ? bat[d.id].charging : false })) };
}

function actionArgv(id, kind, file) {
    if (!ID_RE.test(String(id || ""))) return null;
    if (kind === "ping") return ["kdeconnect-cli", "-d", id, "--ping"];
    if (kind === "ring") return ["kdeconnect-cli", "-d", id, "--ring"];
    if (kind === "share") return String(file || "").charAt(0) === "/" ? ["kdeconnect-cli", "-d", id, "--share", file] : null;
    return null;
}

// 6.77: what a piece of text is to the phone — "path" (absolute file path), "url" (http(s)), "text"
var MAX_TEXT = 65536;
function kindOf(t) {
    var s = String(t == null ? "" : t).trim();
    if (s.charAt(0) === "/" && s.indexOf("\n") < 0) return "path";
    if (/^https?:\/\/\S+$/i.test(s)) return "url";
    return "text";
}
function sendArgv(id, payload) {
    if (!ID_RE.test(String(id || ""))) return null;
    var raw = String(payload == null ? "" : payload);
    if (!raw.trim() || raw.length > MAX_TEXT) return null;
    var k = kindOf(raw);
    return k === "text" ? ["kdeconnect-cli", "-d", id, "--share-text", raw] : ["kdeconnect-cli", "-d", id, "--share", raw.trim()];
}
function firstOnline(devices) {
    var d = (devices || []).filter(function (x) { return x.online; })[0];
    return d ? d.id : "";
}

// 6.100: find my phone — the phone to ring / ping: the named one if online, else the first online
function findTarget(devices, id) {
    var on = (devices || []).filter(function (x) { return x && x.online; });
    var d = id ? on.filter(function (x) { return x.id === id; })[0] : on[0];
    return d ? { id: d.id, name: d.name } : null;
}
// the launcher's rows: ring then ping, per online phone
function findRows(devices) {
    var out = [];
    (devices || []).forEach(function (d) {
        if (d && d.online) { out.push({ id: d.id, name: d.name, kind: "ring" }); out.push({ id: d.id, name: d.name, kind: "ping" }); }
    });
    return out;
}

function batteryIcon(level, charging) {
    if (!(level >= 0)) return "smartphone";
    if (charging) return "battery_charging_full";
    if (level >= 85) return "battery_full";
    if (level <= 15) return "battery_alert";
    return "battery_" + Math.max(1, Math.min(6, Math.round(level / 100 * 7))) + "_bar";
}

if (typeof module !== "undefined")
    module.exports = { LIST_SH, parse, actionArgv, batteryIcon, MAX_TEXT, kindOf, sendArgv, firstOnline, findTarget, findRows };

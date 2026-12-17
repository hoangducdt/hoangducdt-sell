// 6.112.1: is an app using the location right now (GeoClue2 on the system bus) — the bar's privacy
// chip. Read only when geoclue is already running (NameHasOwner does not start a D-Bus-activated
// service), and again on its property / owner changes (services/Location.qml, `gdbus monitor`).
// Plain functions (no .pragma): also loaded by node for the tests.

const G = "org.freedesktop.GeoClue2";
// "@off" | "@inuse <busctl value>" then "@client <Active>|<DesktopId>" per client (50 at most)
const CHECK_SH =
    'o=$(gdbus call --system --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus'
    + ' --method org.freedesktop.DBus.NameHasOwner ' + G + ' 2>/dev/null)\n'
    + 'case $o in *true*) ;; *) echo @off; exit 0 ;; esac\n'
    + 'G=' + G + '\n'
    + 'echo "@inuse $(busctl --system get-property $G /org/freedesktop/GeoClue2/Manager $G.Manager InUse 2>/dev/null)"\n'
    + 'for p in $(busctl --system --list tree $G 2>/dev/null | grep -E "^/org/freedesktop/GeoClue2/Client/[0-9]+$" | head -n 50); do\n'
    + '  echo "@client $(busctl --system get-property $G "$p" $G.Client Active 2>/dev/null)|$(busctl --system get-property $G "$p" $G.Client DesktopId 2>/dev/null)"\n'
    + 'done\n'
    + 'exit 0\n';

// "?" = an app not known (the chip says "unknown app"): in use but no client could be read
const UNKNOWN = "?";
function parse(text) {
    const out = { running: false, inUse: false, apps: [] };
    let any = false;
    for (const line of String(text || "").split("\n")) {
        const m = /^@inuse (.*)$/.exec(line);
        if (m) { out.running = true; out.inUse = /^b true\s*$/.test(m[1]); continue; }
        const c = /^@client (.*?)\|(.*)$/.exec(line);
        if (!c || !/^b true\s*$/.test(c[1])) continue;
        const id = (/^s "(.*)"\s*$/.exec(c[2]) || [])[1] || "";
        any = true;
        const app = id || UNKNOWN;
        if (out.apps.indexOf(app) < 0) out.apps.push(app);
    }
    if (!out.inUse) out.apps = [];
    else if (!any) out.apps = [UNKNOWN];
    return out;
}

// a `gdbus monitor` line worth reading the state again for (a client's LocationUpdated is not)
function isChange(line) {
    const l = String(line || "");
    return /PropertiesChanged|is now owned by|does not have an owner|InterfacesAdded|InterfacesRemoved/.test(l);
}

if (typeof module !== "undefined") module.exports = { CHECK_SH, UNKNOWN, parse, isChange };

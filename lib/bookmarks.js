// 6.103: browser bookmarks in the launcher ("/bm …", services/Bookmarks.qml). Firefox-like profiles:
// a copy of places.sqlite (the browser keeps it locked) read with sqlite3; Chromium-like ones: their
// Bookmarks JSON file. Read when the mode is first used, then on each reopen of the launcher at most
// every 5 minutes. Plain functions (no .pragma): also loaded by node for the tests.

const MAX = 5000;
const Q = "SELECT replace(replace(ifnull(b.title,''),char(9),' '),char(10),' '), p.url FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk "
    + "WHERE b.type = 1 AND (p.url LIKE 'http://%' OR p.url LIKE 'https://%') ORDER BY b.lastModified DESC LIMIT 2000;";
const LIST_SH =
    'for f in "$HOME"/.mozilla/firefox/*/places.sqlite "$HOME"/.zen/*/places.sqlite "$HOME"/.librewolf/*/places.sqlite '
    + '"$HOME"/.floorp/*/places.sqlite "$HOME"/.var/app/org.mozilla.firefox/.mozilla/firefox/*/places.sqlite; do\n'
    + '  [ -f "$f" ] || continue\n'
    + '  command -v sqlite3 >/dev/null 2>&1 || { echo @nosqlite; break; }\n'
    + '  t=$(mktemp -d "${TMPDIR:-/tmp}/sell-bm.XXXXXX") || continue\n'
    + '  cp -- "$f" "$t/p.sqlite" 2>/dev/null && { [ -f "$f-wal" ] && cp -- "$f-wal" "$t/p.sqlite-wal"; echo "@ff $f"; '
    + 'timeout 5 sqlite3 -separator "$(printf \'\\t\')" "$t/p.sqlite" "' + Q + '" 2>/dev/null; }\n'
    + '  rm -rf -- "$t"\n'
    + 'done\n'
    + 'for f in "$HOME"/.config/chromium/*/Bookmarks "$HOME"/.config/google-chrome/*/Bookmarks "$HOME"/.config/BraveSoftware/Brave-Browser/*/Bookmarks '
    + '"$HOME"/.config/vivaldi/*/Bookmarks "$HOME"/.config/microsoft-edge/*/Bookmarks; do\n'
    + '  [ -f "$f" ] || continue; echo "@json $f"; head -c 8000000 -- "$f" | tr "\\n" " "; echo\n'
    + 'done\n';

const BROWSERS = [["/.zen/", "Zen"], ["/.librewolf/", "LibreWolf"], ["/.floorp/", "Floorp"], ["firefox", "Firefox"],
    ["google-chrome", "Chrome"], ["Brave-Browser", "Brave"], ["vivaldi", "Vivaldi"], ["microsoft-edge", "Edge"], ["chromium", "Chromium"]];
function browserOf(p) {
    const s = String(p || "");
    const b = BROWSERS.find(x => s.indexOf(x[0]) >= 0);
    return b ? b[1] : "";
}
function _http(u) { return typeof u === "string" && /^https?:\/\/[^\s]+$/i.test(u); }
function _host(u) { const m = /^https?:\/\/([^/?#]+)/i.exec(u); return m ? m[1] : u; }

function parse(text) {
    const out = [], seen = {};
    const add = (title, url, browser, folder) => {
        if (!_http(url) || seen[url] || out.length >= MAX) return;
        seen[url] = true;
        out.push({ title: String(title || "").trim() || _host(url), url, browser, folder: folder || "" });
    };
    let kind = "", browser = "";
    for (const line of String(text || "").split("\n")) {
        if (line.startsWith("@ff ")) { kind = "ff"; browser = browserOf(line.slice(4)); continue; }
        if (line.startsWith("@json ")) { kind = "json"; browser = browserOf(line.slice(6)); continue; }
        if (line.charAt(0) === "@") { kind = ""; continue; }
        if (kind === "ff") {
            const tab = line.indexOf("\t");
            if (tab >= 0) add(line.slice(0, tab), line.slice(tab + 1).trim(), browser, "");
        } else if (kind === "json" && line.trim()) {
            let d;
            try { d = JSON.parse(line); } catch (e) { continue; }
            const walk = (n, folder) => {
                if (!n || typeof n !== "object") return;
                if (n.type === "url") add(n.name, n.url, browser, folder);
                if (Array.isArray(n.children)) for (const c of n.children) walk(c, n.type === "folder" && n.name && !folder ? n.name : folder);
            };
            for (const k of Object.keys(d.roots || {})) walk(d.roots[k], "");
        }
    }
    return out;
}

function openArgv(url) { return _http(url) ? ["xdg-open", url] : null; }

if (typeof module !== "undefined") module.exports = { MAX, LIST_SH, browserOf, parse, openArgv };

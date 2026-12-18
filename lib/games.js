// 6.150: the launcher's game library ("/game", services/Games.qml) — the games installed through Steam (every
// library folder), Heroic (Epic, GOG, Amazon, added games) and Lutris, read from the launchers' own files:
// nothing downloaded, covers only from their caches. LIST_SH prints each file after a marker line; parse()
// reads that back into one list.

const MARK = "@@sell-game@@";

// Steam's KeyValues text (libraryfolders.vdf, appmanifest_*.acf, localconfig.vdf): "key" "value" and
// "key" { … }; // comments; \" \\ \n \t escapes. Keys as written (get() looks them up case-insensitively).
function parseVdf(text) {
    const s = String(text || ""), n = s.length;
    let i = 0;
    function str() {
        let out = "";
        i++;   // (the opening quote)
        while (i < n && s[i] !== '"') {
            if (s[i] === "\\" && i + 1 < n) {
                const c = s[i + 1];
                out += c === "n" ? "\n" : c === "t" ? "\t" : c;
                i += 2;
            } else out += s[i++];
        }
        i++;
        return out;
    }
    function skip() {
        for (;;) {
            while (i < n && /\s/.test(s[i])) i++;
            if (s[i] === "/" && s[i + 1] === "/") { while (i < n && s[i] !== "\n") i++; continue; }
            return;
        }
    }
    function obj(depth) {
        const o = {};
        for (;;) {
            skip();
            if (i >= n) return o;
            if (s[i] === "}") { i++; return o; }
            if (s[i] !== '"') { i++; continue; }   // (stray text: skipped)
            const k = str();
            skip();
            if (s[i] === "{") { i++; o[k] = depth < 32 ? obj(depth + 1) : {}; }
            else if (s[i] === '"') o[k] = str();
        }
    }
    return obj(0);
}
function get(o, ...path) {
    let cur = o;
    for (const k of path) {
        if (!cur || typeof cur !== "object") return undefined;
        const lk = k.toLowerCase(), key = Object.keys(cur).find(x => x.toLowerCase() === lk);
        cur = key === undefined ? undefined : cur[key];
    }
    return cur;
}
const _num = v => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };

// Steam's own tools, installed like games
const STEAM_TOOL = /^(Proton\b|Steam Linux Runtime|Steamworks Common Redistributables|Steamworks SDK Redist)/i;
const STEAM_TOOL_IDS = new Set(["228980", "1070560", "1391110", "1628350"]);

// One sh script, every source: the marker line, then the file. Steam: each root (native, ~/.steam, Flatpak) once
// (by its real path), each library folder it lists, each manifest + the cover of its game (librarycache/<id>/…,
// newer Steam: in a hashed sub-folder; older: <id>_header.jpg), landscape first; the playtimes of each Steam user. Heroic (native / Flatpak): installed games and their titles, playtimes. Lutris: the installed games
// (sqlite3, read-only), and the cover / banner of each.
const LIST_SH = `
m() { printf '\\n${MARK}\\t%s\\t%s\\t%s\\n' "$1" "$2" "$3"; }
seen=" "
for r in "$HOME/.local/share/Steam" "$HOME/.steam/steam" "$HOME/.var/app/com.valvesoftware.Steam/.local/share/Steam"; do
  [ -f "$r/steamapps/libraryfolders.vdf" ] || continue
  rr=$(realpath "$r" 2>/dev/null) || continue
  case "$seen" in *" $rr "*) continue;; esac
  seen="$seen$rr "
  sed -n 's/^[[:space:]]*"path"[[:space:]]*"\\(.*\\)"[[:space:]]*$/\\1/p' "$rr/steamapps/libraryfolders.vdf" | sed 's/\\\\\\\\/\\\\/g' | sort -u | while IFS= read -r lib; do
    for f in "$lib"/steamapps/appmanifest_*.acf; do
      [ -f "$f" ] || continue
      id=$(sed -n 's/^[[:space:]]*"appid"[[:space:]]*"\\([0-9]*\\)".*/\\1/p' "$f" | head -n 1)
      c=""; lc="$rr/appcache/librarycache"
      if [ -n "$id" ]; then
        for n in header.jpg library_header.jpg library_600x900.jpg library_capsule.jpg; do
          [ -f "$lc/\${id}_$n" ] && { c="$lc/\${id}_$n"; break; }
          [ -d "$lc/$id" ] && c=$(find "$lc/$id" -maxdepth 2 -name "$n" -print -quit 2>/dev/null)
          [ -n "$c" ] && break
        done
      fi
      m steam-acf "$lib" "$c"; cat "$f"
    done
  done
  for f in "$rr"/userdata/*/config/localconfig.vdf; do [ -f "$f" ] && { m steam-local "" ""; cat "$f"; }; done
done
for h in "\${XDG_CONFIG_HOME:-$HOME/.config}/heroic" "$HOME/.var/app/com.heroicgameslauncher.hgl/config/heroic"; do
  [ -d "$h" ] || continue
  for k in legendaryConfig/legendary/installed.json:legendary gog_store/installed.json:gog-installed gog_store/library.json:gog-library \\
           nile_config/nile/installed.json:nile-installed nile_config/nile/library.json:nile-library sideload_apps/library.json:sideload store/timestamp.json:time; do
    [ -f "$h/\${k%%:*}" ] && { m "heroic-\${k##*:}" "" ""; cat "$h/\${k%%:*}"; }
  done
done
for d in "\${XDG_DATA_HOME:-$HOME/.local/share}/lutris" "$HOME/.var/app/net.lutris.Lutris/data/lutris"; do
  [ -f "$d/pga.db" ] && command -v sqlite3 >/dev/null 2>&1 || continue
  q="file:$d/pga.db?immutable=1"
  m lutris "" ""; sqlite3 -readonly -json "$q" "select id, slug, name, runner, playtime, lastplayed from games where installed = 1"
  sqlite3 -readonly "$q" "select slug from games where installed = 1" | while IFS= read -r s; do
    for p in "$d/banners/$s.jpg" "\${XDG_CACHE_HOME:-$HOME/.cache}/lutris/banners/$s.jpg" "$d/coverart/$s.jpg" "\${XDG_CACHE_HOME:-$HOME/.cache}/lutris/coverart/$s.jpg"; do
      [ -f "$p" ] && { m lutris-cover "$s" "$p"; break; }
    done
  done
done
:`;
function listArgv() { return ["sh", "-c", LIST_SH]; }

function _sections(text) {
    const out = [];
    let cur = null;
    for (const line of String(text || "").split("\n")) {
        if (line.startsWith(MARK + "\t")) {
            const f = line.split("\t");
            cur = { kind: f[1] || "", a: f[2] || "", b: f[3] || "", lines: [] };
            out.push(cur);
        } else if (cur) cur.lines.push(line);
    }
    return out.map(x => ({ kind: x.kind, a: x.a, b: x.b, body: x.lines.join("\n") }));
}
function _json(t) { try { return JSON.parse(t); } catch (e) { return null; } }
const _arr = v => Array.isArray(v) ? v : [];
const _isoSec = v => { const t = Date.parse(String(v || "")); return Number.isFinite(t) && t > 0 ? Math.floor(t / 1000) : 0; };

const SOURCES = { steam: "Steam", heroic: "Heroic", lutris: "Lutris" };

// [{ key, source, id, title, cover, minutes, last (unix s), runner (heroic) }], most recently played first
function parse(text) {
    const secs = _sections(text);
    const games = new Map();
    const add = g => { if (g.title && !games.has(g.key)) games.set(g.key, g); };

    // Steam: playtime / last played of every user (the larger one wins)
    const steamTime = {};
    for (const s of secs.filter(x => x.kind === "steam-local")) {
        const apps = get(parseVdf(s.body), "UserLocalConfigStore", "Software", "Valve", "Steam", "apps") || {};
        for (const id of Object.keys(apps)) {
            const t = steamTime[id] || { minutes: 0, last: 0 };
            t.minutes = Math.max(t.minutes, _num(get(apps[id], "Playtime")));
            t.last = Math.max(t.last, _num(get(apps[id], "LastPlayed")));
            steamTime[id] = t;
        }
    }
    for (const s of secs.filter(x => x.kind === "steam-acf")) {
        const a = get(parseVdf(s.body), "AppState");
        const id = String(get(a, "appid") || ""), name = String(get(a, "name") || "").trim();
        if (!/^\d+$/.test(id) || !name || STEAM_TOOL_IDS.has(id) || STEAM_TOOL.test(name)) continue;
        if (!(_num(get(a, "StateFlags")) & 4)) continue;   // (not fully installed: downloading, uninstalling)
        const t = steamTime[id] || { minutes: 0, last: 0 };
        add({ key: "steam:" + id, source: "steam", id, title: name, cover: s.b, minutes: t.minutes,
              last: Math.max(t.last, _num(get(a, "LastPlayed"))) });
    }

    // Heroic: titles of GOG / Amazon games come from their library files; playtimes from store/timestamp.json
    const H = k => { const s = secs.find(x => x.kind === "heroic-" + k); return s ? _json(s.body) : null; };
    const time = H("time") || {};
    const hAdd = (runner, app, title) => {
        app = String(app || ""); title = String(title || "").trim();
        if (!app || !title) return;
        const t = time[app] && typeof time[app] === "object" ? time[app] : {};
        add({ key: "heroic:" + runner + ":" + app, source: "heroic", id: app, runner, title, cover: "",
              minutes: _num(t.totalPlayed), last: _isoSec(t.lastPlayed) });
    };
    const leg = H("legendary");
    if (leg && typeof leg === "object") for (const k of Object.keys(leg)) hAdd("legendary", leg[k] && leg[k].app_name || k, leg[k] && leg[k].title);
    const gogLib = H("gog-library"), gogTitles = {};
    for (const g of _arr(gogLib && gogLib.games)) if (g) gogTitles[g.app_name] = g.title;
    for (const g of _arr((H("gog-installed") || {}).installed)) if (g) hAdd("gog", g.appName, gogTitles[g.appName]);
    const nileTitles = {};
    for (const g of _arr(H("nile-library"))) if (g && g.product) nileTitles[g.product.id] = g.product.title;
    for (const g of _arr(H("nile-installed"))) if (g) hAdd("nile", g.id, nileTitles[g.id]);
    for (const g of _arr((H("sideload") || {}).games)) if (g && g.is_installed !== false) hAdd("sideload", g.app_name, g.title);

    // Lutris: playtime in hours, lastplayed unix seconds
    const covers = {};
    for (const s of secs.filter(x => x.kind === "lutris-cover")) covers[s.a] = s.b;
    for (const s of secs.filter(x => x.kind === "lutris"))
        for (const g of _arr(_json(s.body.trim() || "[]")))
            if (g && Number.isInteger(g.id))
                add({ key: "lutris:" + g.id, source: "lutris", id: String(g.id), title: String(g.name || g.slug || "").trim(),
                      cover: covers[g.slug] || "", minutes: Math.round(_num(g.playtime) * 60), last: _num(g.lastplayed) });

    return [...games.values()].sort((x, y) => (y.last - x.last) || x.title.localeCompare(y.title));
}

// A Steam game asked of a Steam still starting (steam://rungameid as its first argument, or a few s after
// it started) stayed black for good under Proton — the same from a terminal; 60 s after the start it ran
// (checked 2026-12-18). Steam not running (~/.steam/steam.pid, its own file, gone or stale): started
// first, the game asked for STEAM_COLD_WAIT s later. No `steam` command (Flatpak): the URL as before.
// $1 = app id (digits only), $2 = the wait.
const STEAM_COLD_WAIT = 45;
const STEAM_LAUNCH_SH = `p=$(cat "$HOME/.steam/steam.pid" 2>/dev/null)
if command -v steam >/dev/null 2>&1 && ! { [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }; then
  steam >/dev/null 2>&1 &
  sleep "$2"
fi
exec xdg-open "steam://rungameid/$1"`;

// what Enter runs: the launcher's own URL (its desktop file handles it)
function launchArgv(g) {
    if (!g) return null;
    if (g.source === "steam" && /^\d+$/.test(g.id)) return ["sh", "-c", STEAM_LAUNCH_SH, "sh", g.id, String(STEAM_COLD_WAIT)];
    if (g.source === "lutris" && /^\d+$/.test(g.id)) return ["xdg-open", "lutris:rungameid/" + g.id];
    if (g.source === "heroic" && g.id && /^(legendary|gog|nile|sideload)$/.test(g.runner))
        return ["xdg-open", "heroic://launch?appName=" + encodeURIComponent(g.id) + "&runner=" + g.runner];
    return null;
}

// played time, rounded: { n, unit: "h" | "min" } or null (never played)
function playtime(minutes) {
    const m = _num(minutes);
    if (!m) return null;
    return m >= 60 ? { n: Math.round(m / 6) / 10, unit: "h" } : { n: Math.round(m), unit: "min" };
}

if (typeof module !== "undefined") module.exports = { STEAM_LAUNCH_SH, STEAM_COLD_WAIT, MARK, parseVdf, get, listArgv, parse, launchArgv, playtime, SOURCES, LIST_SH };

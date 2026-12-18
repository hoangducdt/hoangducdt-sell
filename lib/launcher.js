// Launcher logic: providers/prefixes, app categories, usage (counts + recent), web search,
// pins, terminal wrapping and grid navigation.

const PROVIDERS = [
    { prefix: ">", mode: "commands", label: "Lệnh của shell", icon: "terminal" },
    { prefix: "=", mode: "apps", label: "Máy tính (gõ phép tính)", icon: "calculate" },
    { prefix: "#", mode: "windows", label: "Cửa sổ đang mở (lọc ws:2 app:firefox · Del đóng · Ctrl+F nổi · Ctrl+S dính · Ctrl+số chuyển workspace)", icon: "select_window" },
    { prefix: "~", mode: "wallpapers", label: "Hình nền", icon: "wallpaper" },
    { prefix: ";", mode: "clipboard", label: "Lịch sử clipboard", icon: "content_paste" },
    { prefix: ":", mode: "emoji", label: "Emoji & ký hiệu (mũi tên, toán, Hy Lạp…)", icon: "mood" },
    { prefix: "*", mode: "files", label: "Tệp gần đây", icon: "history" },
    { prefix: "+", mode: "packages", label: "Tìm & cài gói (pacman, Flatpak, AUR)", icon: "deployed_code" },
    { prefix: "@", mode: "find", label: "Tìm tệp trong thư mục nhà (plocate / fd)", icon: "search" },
    { prefix: "?", mode: "web", label: "Tìm trên web", icon: "travel_explore" },
    { prefix: "!", mode: "translate", label: "Dịch nhanh qua AI (vd. !en xin chào)", icon: "translate" },
    { prefix: "%", mode: "agenda", label: "Lịch & việc cần làm (Enter: xong / bỏ xong, mở link họp)", icon: "event" },
    { prefix: "&", mode: "snippets", label: "Đoạn văn mẫu (Enter: chép vào clipboard)", icon: "text_snippet" },
    { prefix: "$", mode: "run", label: "Chạy lệnh shell (Ctrl+Enter: trong terminal), nhớ lịch sử", icon: "terminal", yields: true }
];
// 6.111: a built-in marked `yields` gives its prefix to a script provider that already uses it ("$" was
// the example prefix of lib/scriptprov.js before "$ cmd" was built in)
function builtinPrefixes() { return PROVIDERS.filter(p => !p.yields).map(p => p.prefix); }

// 6.80, 6.81: commands typed as "/<word> …" (the word, then a space or the end); "/" alone lists the
// prefixes and these
const SLASH = [
    { word: "define", mode: "define", label: "Tra từ điển (Wiktionary)", icon: "dictionary" },
    { word: "kill", mode: "kill", label: "Dừng tiến trình theo tên hoặc cổng (:8080)", icon: "dangerous" },
    { word: "port", mode: "port", label: "Cổng đang nghe và tiến trình giữ cổng", icon: "lan" },
    { word: "bm", mode: "bookmarks", label: "Bookmark trình duyệt (Firefox, Chromium…)", icon: "bookmarks" },
    { word: "ssh", mode: "ssh", label: "SSH: máy trong ~/.ssh/config, known_hosts; khoá công khai", icon: "dns" },
    { word: "tmux", mode: "mux", label: "Phiên tmux / zellij: nối vào, đổi tên, xoá", icon: "terminal" },
    { word: "lan", mode: "lan", label: "Gửi tệp qua LAN tới thiết bị LocalSend", icon: "share" },
    { word: "hist", mode: "history", label: "Lịch sử lệnh fish / bash / zsh (Enter: chép)", icon: "manage_history" },
    { word: "game", mode: "games", label: "Thư viện game: Steam, Heroic, Lutris (Enter: chơi)", icon: "sports_esports" }
];

// off: the modes turned off (config launcher.providersOff) — their prefix is then plain text for the app
// search. "/" (the list of providers) is always on.
function _modes(l) { return Array.isArray(l) ? l.filter(x => typeof x === "string") : []; }
// extra: the user's script providers (lib/scriptprov.js normalise: { prefix, mode: "script:<prefix>", … })
function _all(extra) {
    const ex = Array.isArray(extra) ? extra.filter(p => p && typeof p.mode === "string" && typeof p.prefix === "string") : [];
    return PROVIDERS.filter(p => !p.yields || !ex.some(e => e.prefix === p.prefix)).concat(ex);
}
function parsePrefix(text, off, extra) {
    const t = String(text || "");
    if (t === "/") return { mode: "providers", term: "" };
    const sm = t.match(/^\/([a-z]+)(?:\s+|$)/);
    const sc = sm && SLASH.find(x => x.word === sm[1]);
    if (sc) return { mode: sc.mode, term: t.slice(sm[0].length).replace(/^\s+/, "") };
    const c = t.charAt(0), no = _modes(off);
    for (const p of _all(extra))
        if (p.prefix === c && p.mode !== "apps" && no.indexOf(p.mode) < 0) return { mode: p.mode, term: t.slice(1).replace(/^\s+/, "") };
    return { mode: "apps", term: t };
}

// 6.66: the providers in the user's order (launcher.providerOrder: modes; unknown / repeated ones skipped,
// the ones not named after it in the built-in order), each a copy with on: false when turned off
function providerList(order, off, extra) {
    const all = _all(extra), no = _modes(off), seen = new Set(), out = [];
    for (const m of _modes(order).concat(all.map(p => p.mode))) {
        const p = all.find(x => x.mode === m);
        if (!p || seen.has(m)) continue;
        seen.add(m);
        out.push(Object.assign({}, p, { on: no.indexOf(m) < 0 }));
    }
    return out;
}
// the whole order after moving one provider up (dir -1) or down (+1)
function moveProvider(order, mode, dir, extra) {
    const l = providerList(order, [], extra).map(p => p.mode), i = l.indexOf(mode), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= l.length) return l;
    [l[i], l[j]] = [l[j], l[i]];
    return l;
}
// the off list with one mode turned on / off (an unknown mode: unchanged)
function toggleProvider(off, mode, extra) {
    const l = _modes(off);
    if (!_all(extra).some(p => p.mode === mode)) return l;
    return l.indexOf(mode) >= 0 ? l.filter(m => m !== mode) : l.concat([mode]);
}

const CATEGORIES = [
    { id: "internet", label: "Internet", icon: "language", match: ["Network", "WebBrowser", "Email", "Chat", "InstantMessaging"] },
    { id: "dev", label: "Lập trình", icon: "code", match: ["Development", "IDE", "TextEditor"] },
    { id: "media", label: "Đa phương tiện", icon: "movie", match: ["AudioVideo", "Audio", "Video", "Player", "Music"] },
    { id: "graphics", label: "Đồ hoạ", icon: "palette", match: ["Graphics", "Photography", "2DGraphics", "3DGraphics"] },
    { id: "games", label: "Trò chơi", icon: "sports_esports", match: ["Game"] },
    { id: "office", label: "Văn phòng", icon: "description", match: ["Office", "WordProcessor", "Spreadsheet", "Presentation"] },
    { id: "edu", label: "Học tập", icon: "school", match: ["Education", "Science"] },
    { id: "system", label: "Hệ thống", icon: "settings", match: ["System", "Settings", "Monitor", "PackageManager", "TerminalEmulator"] },
    { id: "utility", label: "Tiện ích", icon: "handyman", match: ["Utility", "Accessories", "FileManager", "Archiving"] },
    { id: "other", label: "Khác", icon: "apps", match: [] }
];

function categoryOf(cats) {
    const list = Array.isArray(cats) ? cats : [];
    for (const c of CATEGORIES)
        if (c.match.some(m => list.indexOf(m) >= 0)) return c.id;
    return "other";
}

const MAX_RECENT = 24;

function normaliseUsage(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return { counts: {}, recent: [] };
    if (d.counts && typeof d.counts === "object")
        return { counts: Object.assign({}, d.counts), recent: Array.isArray(d.recent) ? d.recent.slice(0, MAX_RECENT) : [] };
    // old format: the whole object was the counts map
    const counts = {};
    for (const k in d) if (typeof d[k] === "number") counts[k] = d[k];
    return { counts, recent: [] };
}

function recordLaunch(state, id, _now) {
    const s = normaliseUsage(state);
    s.counts[id] = (s.counts[id] || 0) + 1;
    s.recent = [id].concat(s.recent.filter(x => x !== id)).slice(0, MAX_RECENT);
    return s;
}

const ENGINES = [
    { id: "google", label: "Google", url: "https://www.google.com/search?q=%s" },
    { id: "duckduckgo", label: "DuckDuckGo", url: "https://duckduckgo.com/?q=%s" },
    { id: "bing", label: "Bing", url: "https://www.bing.com/search?q=%s" },
    { id: "brave", label: "Brave", url: "https://search.brave.com/search?q=%s" },
    { id: "youtube", label: "YouTube", url: "https://www.youtube.com/results?search_query=%s" },
    { id: "github", label: "GitHub", url: "https://github.com/search?q=%s" },
    { id: "archwiki", label: "ArchWiki", url: "https://wiki.archlinux.org/index.php?search=%s" },
    { id: "aur", label: "AUR", url: "https://aur.archlinux.org/packages?K=%s" }
];

function webUrl(engine, q) {
    const e = ENGINES.find(x => x.id === engine) || ENGINES[0];
    return e.url.replace("%s", encodeURIComponent(String(q || "")));
}

function togglePin(list, id) {
    const l = Array.isArray(list) ? list.slice() : [];
    const i = l.indexOf(id);
    if (i >= 0) l.splice(i, 1); else l.push(id);
    return l;
}

// The terminal the shell opens, from the USER config: general.terminal, else launcher.terminal
// (the old key for the same thing, kept for configs that set it), else kitty.
function terminalOf(user) {
    const pick = v => typeof v === "string" && v.trim() ? v.trim() : "";
    const u = user || {};
    return pick(u.general && u.general.terminal) || pick(u.launcher && u.launcher.terminal) || "kitty";
}

// How each terminal takes a command to run.
function terminalArgv(term, argv) {
    const t = term || "kitty";
    const base = t.split("/").pop();
    if (base === "foot") return [t].concat(argv);
    if (base === "gnome-terminal" || base === "kgx" || base === "ptyxis") return [t, "--"].concat(argv);
    if (base === "wezterm") return [t, "start", "--"].concat(argv);
    return [t, "-e"].concat(argv);
}

// argv → one shell command line (single-quoted where needed)
function shellJoin(argv) {
    return (argv || []).map(a => /^[A-Za-z0-9_@%+=:,./-]+$/.test(String(a)) ? String(a) : "'" + String(a).replace(/'/g, "'\\''") + "'").join(" ");
}

function gridMove(i, cols, count, dir) {
    if (count <= 0) return 0;
    let j = i;
    if (dir === "right") j = i + 1;
    else if (dir === "left") j = i - 1;
    else if (dir === "down") j = i + cols;
    else if (dir === "up") j = i - cols;
    if (dir === "up" && j < 0) return i;
    return Math.max(0, Math.min(count - 1, j));
}

// App picker (Settings): what Enter takes, given the typed text and the app-ids still listed —
// the only match, an exact app-id (case ignored), or the text itself when nothing matches; "" = none
// (several matches: keep filtering).
function enterPick(text, ids) {
    const t = String(text ?? "").trim();
    if (!t) return "";
    if (!ids.length) return t;
    if (ids.length === 1) return ids[0];
    return ids.find(id => id.toLowerCase() === t.toLowerCase()) ?? "";
}

// ── command palette (5.56): the ">" mode also finds niri actions and Settings rows ──
// niri actions offered: a fixed list (nothing typed is run); labels: lib/binds.js NIRI
const NIRI_ACTIONS = [
    { action: "toggle-overview", icon: "grid_view" },
    { action: "close-window", icon: "close" },
    { action: "fullscreen-window", icon: "fullscreen" },
    { action: "toggle-windowed-fullscreen", icon: "fit_screen" },
    { action: "maximize-column", icon: "width_full" },
    { action: "expand-column-to-available-width", icon: "expand" },
    { action: "switch-preset-column-width", icon: "width_normal" },
    { action: "center-column", icon: "align_horizontal_center" },
    { action: "center-visible-columns", icon: "view_column" },
    { action: "toggle-column-tabbed-display", icon: "tab" },
    { action: "toggle-window-floating", icon: "picture_in_picture" },
    { action: "switch-focus-between-floating-and-tiling", icon: "swap_horiz" },
    { action: "consume-or-expel-window-left", icon: "input" },
    { action: "reset-window-height", icon: "height" },
    { action: "power-off-monitors", icon: "monitor" }
];
// Settings search rows (lib/settingsindex.js ENTRIES) → palette rows, one per page + title;
// tr: I18n.tr. query: what to search in Settings when picked.
function paletteSettings(entries, tr) {
    const seen = {}, out = [];
    for (const e of entries || []) {
        const k = e.page + "\u0000" + e.title;
        if (seen[k]) continue;
        seen[k] = true;
        const where = [tr("Cài đặt")].concat(e.title === e.page && !e.section ? [] : [tr(e.page)], e.section ? [tr(e.section)] : []);
        out.push({ title: tr(e.title), subtitle: where.join(" › "), icon: e.icon, query: tr(e.title), page: e.page });
    }
    return out;
}
// the first key bound to a niri action (listBinds rows: { key, action }) — "" when none
function bindKeyFor(binds, action) {
    const b = (binds || []).find(x => x && (x.action === action || String(x.action || "").startsWith(action + " ")));
    return b ? String(b.key || "") : "";
}

// ── window actions from the "#" mode (N1, 2026-12-14) ──
// "ws:2 app:fire docs" → { ws: 2, app: "fire", text: "docs" } (w: = ws:); a filter without a value stays text
function windowQuery(term) {
    let ws = 0, app = "";
    const rest = [];
    for (const tok of String(term || "").trim().split(/\s+/).filter(Boolean)) {
        let m = /^(?:ws|w):(\d{1,3})$/i.exec(tok);
        if (m && +m[1] > 0) { ws = +m[1]; continue; }
        m = /^app:(.+)$/i.exec(tok);
        if (m) { app = m[1].toLowerCase(); continue; }
        rest.push(tok);
    }
    return { ws, app, text: rest.join(" ") };
}
// the windows on workspace index q.ws (any output) whose app_id contains q.app
function filterWindows(windows, workspaces, q) {
    const idxOf = {};
    for (const w of workspaces || []) idxOf[w.id] = w.idx;
    return (windows || []).filter(w => (!q.ws || idxOf[w.workspace_id] === q.ws) && (!q.app || String(w.app_id || "").toLowerCase().indexOf(q.app) >= 0));
}
// "#" mode's keys on the selected window (5.89) → { act: close | float | sticky | ws, n } or null (the key is the
// text field's). key: "Delete", a letter or a digit · ctrl held · atEnd: the cursor after the last
// character — Delete closes only there; inside the text it deletes a letter (audit 7 R1#M8)
function windowKey(key, ctrl, atEnd) {
    if (key === "Delete") return atEnd && !ctrl ? { act: "close", n: 0 } : null;
    if (!ctrl) return null;
    if (key === "F") return { act: "float", n: 0 };
    if (key === "S") return { act: "sticky", n: 0 };   // 6.38: services/Sticky.qml, not a niri action
    if (/^[1-9]$/.test(key)) return { act: "ws", n: Number(key) };
    return null;
}
// niri msg action argv for one window, by id (never the focused one by default): close | float | ws (to index n)
function windowArgv(kind, id, n) {
    if (!(Number.isInteger(id) && id >= 0)) return null;
    if (kind === "close") return ["close-window", "--id", String(id)];
    if (kind === "float") return ["toggle-window-floating", "--id", String(id)];
    if (kind === "ws" && Number.isInteger(n) && n > 0) return ["move-window-to-workspace", "--window-id", String(id), "--focus", "false", String(n)];
    return null;
}

// Launcher rows with a stable "key" for the views' ScriptModel (objectProp): an app by its id, a window by its
// id, anything else by its text; a repeat gets "#n". A new results array with the same rows (a desktop-entry
// rescan — Quickshell watches ~/.local/share, which GTK rewrites with recently-used.xbel) then keeps the
// delegates and the scroll instead of rebuilding every row.
function rowKeys(rows) {
    const seen = {};
    return (rows || []).map(r => {
        const base = r && r.entry && r.entry.id ? "app:" + r.entry.id
            : r && r.windowId !== undefined && r.windowId !== null ? "win:" + r.windowId
            : "row:" + [r && r.title, r && r.subtitle, r && (r.icon || r.appIcon || r.image)].map(x => String(x ?? "")).join("|");
        const n = seen[base] = (seen[base] || 0) + 1;
        return Object.assign({}, r, { key: n > 1 ? base + "#" + n : base });
    });
}

// Launch or focus (6.10): the window to jump to instead of starting the app again — its most
// recently used window (app_id = the entry's id or StartupWMClass, any case); one of them focused →
// the next one, so opening it again cycles. null: none open, launch it.
function launchTarget(entry, windows, focusedId) {
    const keys = [entry && entry.id, entry && entry.startupClass].filter(Boolean).map(k => String(k).toLowerCase());
    if (!keys.length) return null;
    const t = w => w.focus_timestamp ? w.focus_timestamp.secs * 1e9 + (w.focus_timestamp.nanos || 0) : -1;
    const ws = (windows || []).filter(w => w.app_id && keys.indexOf(String(w.app_id).toLowerCase()) >= 0)
        .sort((a, b) => t(b) - t(a));
    if (!ws.length) return null;
    const i = ws.findIndex(w => w.id === focusedId);
    return i < 0 ? ws[0].id : ws[(i + 1) % ws.length].id;
}

// A Proton / native Steam game's window has app_id steam_app_<id>; the desktop file Steam makes for it is
// named after the game (Icon=steam_icon_<id>, Exec=steam steam://rungameid/<id>), which the heuristic lookup
// by app_id cannot find. The entry of that game in list, or null.
function steamEntry(appId, list) {
    const m = /^steam_app_(\d+)$/.exec(appId || "");
    if (!m || !list) return null;
    const url = "steam://rungameid/" + m[1];
    for (const a of list)
        if (a && (a.icon === "steam_icon_" + m[1] || (a.command || []).indexOf(url) >= 0)) return a;
    return null;
}

// The other way: the window app_id of the game a Steam-made desktop file starts ("" = not one) — the
// file's own id (the game's name) is no window's, so a picker offering it beside the game made two.
function steamAppId(entry) {
    if (!entry) return "";
    for (const a of entry.command || []) {
        const m = /^steam:\/\/rungameid\/(\d+)$/.exec(a);
        if (m) return "steam_app_" + m[1];
    }
    const i = /^steam_icon_(\d+)$/.exec(entry.icon || "");
    return i ? "steam_app_" + i[1] : "";
}

if (typeof module !== "undefined")
    module.exports = { steamAppId, steamEntry, builtinPrefixes, launchTarget, rowKeys, windowKey, windowQuery, filterWindows, windowArgv, NIRI_ACTIONS, paletteSettings, bindKeyFor, PROVIDERS, SLASH, parsePrefix, providerList, moveProvider, toggleProvider, CATEGORIES, categoryOf, MAX_RECENT, normaliseUsage, recordLaunch, ENGINES, webUrl, togglePin, terminalOf, terminalArgv, gridMove, shellJoin, enterPick };

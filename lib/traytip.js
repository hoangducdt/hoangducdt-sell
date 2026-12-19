// What a tray icon says when pointed at (StatusNotifierItem ToolTip: a title and a description, often
// with markup — <b>, <br>, entities). The tray drawer (modules/tray/TrayDrawer.qml) shows it above the
// app's menu, and on its own for an app without a menu — before, the drawer showed only the menu and
// the hover text was lost (3.21). Shown as plain text: the text comes from any app over D-Bus.

const ENT = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", "#39": "'" };

// markup → plain text: line breaks kept, every tag dropped (again until none is left: "<<b>b>"
// leaves no tag behind), entities decoded once at the end, spaces folded, long text cut
function plain(s, max) {
    let t = String(s ?? "").replace(/\r\n?/g, "\n");
    t = t.replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n");
    for (let prev = ""; prev !== t;) { prev = t; t = t.replace(/<[^<>]*>/g, ""); }
    t = t.replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/g, (m, k) => ENT[k]);
    const lines = t.split("\n").map(l => l.replace(/[ \t\u00a0]+/g, " ").trim());
    t = lines.filter((l, i) => l !== "" || (i > 0 && lines[i - 1] !== "")).join("\n").trim();
    const n = max || 400;
    return t.length > n ? t.slice(0, n - 1).replace(/\s+$/, "") + "…" : t;
}

// it: { id, title, tooltipTitle, tooltipDescription } (a SystemTrayItem) →
//   { title: the tooltip's first line, else the app's name, else its id; body: the description, or
//     the rest of a tooltip title of several lines (some apps put their whole status there) — not
//     when it only repeats the title; app: the app's name when the title is something else (a song,
//     a status) — never the id ("discord_status_icon_1" says nothing to a person) }
function info(it) {
    const o = it || {};
    const name = plain(o.title, 80);
    const lines = plain(o.tooltipTitle, 600).split("\n");
    const tt = plain(lines[0], 120);
    const title = tt || name || plain(o.id, 80);
    const body = plain(o.tooltipDescription) || plain(lines.slice(1).join("\n"));
    return { title, body: body && body !== title ? body : "", app: tt && name && tt !== name ? name : "" };
}

// the icon to draw: some apps pass "name?path=/dir" — the file in that folder
function iconSource(icon) {
    const s = String(icon ?? "");
    if (!s.includes("?path=")) return s;
    const [name, dir] = s.split("?path=");
    return "file://" + dir + "/" + name.slice(name.lastIndexOf("/") + 1);
}

// 6.19.1: an icon of the user's choice per app (bar.tray.icons: { lower-case id: "symbol:<Material name>" |
// "/abs/path.png|svg|…" }) → { kind: "symbol", name } | { kind: "file", url } | null (the app's own icon)
const IMG_RE = /\.(png|svg|svgz|jpe?g|webp|xpm|ico)$/i;
function customIcon(icons, id) {
    if (!icons || typeof icons !== "object") return null;
    const want = String(id ?? "").toLowerCase();
    const key = Object.keys(icons).find(k => k.toLowerCase() === want);
    const v = key === undefined ? undefined : icons[key];
    if (typeof v !== "string") return null;
    const sym = /^symbol:([a-z0-9_]{1,64})$/.exec(v);
    if (sym) return { kind: "symbol", name: sym[1] };
    if (v.charAt(0) === "/" && IMG_RE.test(v) && !/[\n\r]/.test(v) && v.length < 1024) return { kind: "file", url: "file://" + v };
    return null;
}
function setIcon(icons, id, value) {
    const out = Object.assign({}, icons || {});
    const k = String(id ?? "").toLowerCase();
    for (const x of Object.keys(out)) if (x.toLowerCase() === k) delete out[x];
    if (value) out[k] = value;
    return out;
}

// 6.19: which tray icons the bar shows, in which order. items: [{ id, passive }] in the tray's own
// order; cfg (bar.tray): { order: [ids first, in this order], hidden: [ids → overflow], showPassive }.
// Ids compare case-insensitively. → { shown: [indices], hidden: [indices] }
function arrange(items, cfg) {
    const c = cfg || {};
    const low = a => (Array.isArray(a) ? a : []).map(x => String(x).toLowerCase());
    const order = low(c.order), hidden = low(c.hidden);
    const rank = it => { const r = order.indexOf(String(it.id).toLowerCase()); return r < 0 ? order.length : r; };
    const idx = (items || []).map((it, i) => i).filter(i => c.showPassive !== false || !items[i].passive);
    idx.sort((a, b) => rank(items[a]) - rank(items[b]) || a - b);
    const isHidden = i => hidden.indexOf(String(items[i].id).toLowerCase()) >= 0;
    return { shown: idx.filter(i => !isHidden(i)), hidden: idx.filter(isHidden) };
}
// the saved order after moving `id` one step (dir -1 / +1); ids present but not saved yet are added
// in the tray's order first, so a move always has a full list to work on
function move(order, present, id, dir) {
    const out = (order || []).slice();
    for (const p of present || []) if (out.indexOf(p) < 0) out.push(p);
    const i = out.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= out.length) return out;
    out[i] = out[j]; out[j] = id;
    return out;
}

if (typeof module !== "undefined") module.exports = { customIcon, setIcon, arrange, move, plain, info, iconSource };

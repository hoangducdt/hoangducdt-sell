const ENT = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", "#39": "'" };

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

function info(it) {
    const o = it || {};
    const name = plain(o.title, 80);
    const lines = plain(o.tooltipTitle, 600).split("\n");
    const tt = plain(lines[0], 120);
    const title = tt || name || plain(o.id, 80);
    const body = plain(o.tooltipDescription) || plain(lines.slice(1).join("\n"));
    return { title, body: body && body !== title ? body : "", app: tt && name && tt !== name ? name : "" };
}

function iconSource(icon) {
    const s = String(icon ?? "");
    if (!s.includes("?path=")) return s;
    const [name, dir] = s.split("?path=");
    return "file://" + dir + "/" + name.slice(name.lastIndexOf("/") + 1);
}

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
function move(order, present, id, dir) {
    const out = (order || []).slice();
    for (const p of present || []) if (out.indexOf(p) < 0) out.push(p);
    const i = out.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= out.length) return out;
    out[i] = out[j]; out[j] = id;
    return out;
}

if (typeof module !== "undefined") module.exports = { customIcon, setIcon, arrange, move, plain, info, iconSource };

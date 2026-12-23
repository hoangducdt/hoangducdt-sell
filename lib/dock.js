function _ts(win) {
    const t = win.focus_timestamp;
    return t ? t.secs * 1e9 + (t.nanos || 0) : 0;
}

function buildItems(pinned, windows, opts) {
    const showRunning = !opts || opts.showRunning !== false;
    const installed = opts && opts.installed;
    const items = [];
    const byKey = {};
    for (const id of pinned) {
        const it = { appId: id, kind: "app", pinned: true, windows: [], focused: false, urgent: false };
        byKey[id.toLowerCase()] = it;
        items.push(it);
    }
    for (const win of windows) {
        if (!win.app_id) continue;
        const key = win.app_id.toLowerCase();
        let it = byKey[key];
        if (!it) {
            if (!showRunning) continue;
            it = { appId: win.app_id, kind: "app", pinned: false, windows: [], focused: false, urgent: false };
            byKey[key] = it;
            items.push(it);
        }
        it.windows.push(win);
        if (win.is_focused) it.focused = true;
        if (win.is_urgent) it.urgent = true;
    }
    for (const it of items) it.windows.sort((a, b) => _ts(b) - _ts(a));
    return installed ? items.filter(it => !it.pinned || it.windows.length || installed(it.appId)) : items;
}

function pickWindow(item, focusedId) {
    const ws = item.windows;
    if (ws.length === 0) return null;
    const urgent = ws.find(w => w.is_urgent && w.id !== focusedId);
    if (urgent) return urgent.id;
    const i = ws.findIndex(w => w.id === focusedId);
    return i < 0 ? ws[0].id : ws[(i + 1) % ws.length].id;
}

function togglePin(pinned, appId) {
    const k = appId.toLowerCase();
    return pinned.some(p => p.toLowerCase() === k) ? pinned.filter(p => p.toLowerCase() !== k) : pinned.concat([appId]);
}

function scopeWindows(windows, workspaces, scope, output) {
    if (scope !== "output" && scope !== "workspace") return windows.slice();
    const ok = {};
    for (const w of workspaces || []) {
        if (w.output !== output) continue;
        if (scope === "workspace" && !w.is_active) continue;
        ok[w.id] = true;
    }
    return windows.filter(w => ok[w.workspace_id]);
}

const EDGES = ["top", "bottom", "left", "right"];
const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" };
function dockEdge(pos, barEdge, barOn) {
    const e = EDGES.indexOf(pos) >= 0 ? pos : "bottom";
    return barOn && e === barEdge ? OPPOSITE[e] : e;
}

function movePinned(pinned, appId, to) {
    const list = (pinned || []).slice();
    const i = list.indexOf(appId);
    if (i < 0) return list;
    list.splice(i, 1);
    list.splice(Math.max(0, Math.min(list.length, Math.round(to))), 0, appId);
    return list;
}

function dropPinned(pinned, appId, slot) {
    const list = pinned || [];
    const from = list.indexOf(appId);
    if (from < 0) return list.slice();
    return movePinned(list, appId, from < slot ? slot - 1 : slot);
}

function addPinned(pinned, appId) {
    const list = (pinned || []).slice();
    if (appId && list.indexOf(appId) < 0) list.push(appId);
    return list;
}

function placeEdges(which, edge, barEdge, dockEdge) {
    const out = { bar: barEdge, dock: dockEdge };
    const other = which === "bar" ? "dock" : "bar";
    if (out[other] === edge) out[other] = out[which];
    out[which] = edge;
    return out;
}

const STYLES = ["auto", "floating", "attached", "flat", "glass", "compact"];
function dockLook(style, frameOn) {
    const s = STYLES.indexOf(style) >= 0 ? style : "auto";
    const base = { floating: true, square: false, border: 0.12, scale: 1 };
    switch (s) {
    case "auto": return Object.assign(base, { floating: !frameOn });
    case "attached": return Object.assign(base, { floating: false });
    case "flat": return Object.assign(base, { floating: false, square: true, border: 0 });
    case "glass": return Object.assign(base, { border: 0.3 });
    case "compact": return Object.assign(base, { scale: 0.8 });
    default: return base;
    }
}

function dockReserve(iconSize, look, gap) {
    return Math.round(iconSize * look.scale) + 20 + (look.floating ? gap : 0);
}

function _button(kind, extra) {
    return Object.assign({ appId: "sell:" + kind, kind: kind, pinned: false, windows: [], focused: false, urgent: false }, extra || {});
}
function withButtons(items, opts) {
    const o = opts || {};
    const out = (items || []).slice();
    if (o.launcher) out.unshift(_button("launcher"));
    if (o.trash) out.push(_button("trash", { count: Math.max(0, Math.floor(Number(o.trashCount) || 0)) }));
    return out;
}

function withOverflow(items, max) {
    const list = (items || []).slice();
    const m = Math.floor(Number(max) || 0);
    if (m <= 0 || list.length <= m) return list;
    const apps = list.filter(i => (i.kind || "app") !== "launcher" && i.kind !== "trash");
    const lead = list.filter(i => i.kind === "launcher");
    const tail = list.filter(i => i.kind === "trash");
    const room = Math.max(1, m - lead.length - tail.length - 1);
    const hidden = apps.slice(room);
    if (!hidden.length) return list;
    const more = _button("overflow", { items: hidden, focused: hidden.some(i => i.focused), urgent: hidden.some(i => i.urgent) });
    return lead.concat(apps.slice(0, room), [more], tail);
}

function fitCount(screenLen, cell) {
    const n = Math.floor((screenLen * 0.9 - 12) / (cell + 2));
    return Math.max(0, n);
}

const FOLDER = "folder:";
function isFolderToken(id) { return String(id).indexOf(FOLDER) === 0; }
function folderName(name) { return Array.from(String(name || "").trim()).slice(0, 32).join(""); }
function _folders(f) { return f && typeof f === "object" && !Array.isArray(f) ? f : {}; }

function expandPinned(pinned, folders) {
    const fs = _folders(folders);
    const out = [];
    for (const id of pinned || []) {
        if (!isFolderToken(id)) { out.push(id); continue; }
        for (const a of fs[id.slice(FOLDER.length)] || []) if (out.indexOf(a) < 0) out.push(a);
    }
    return out;
}

function foldFolders(items, pinned, folders) {
    const fs = _folders(folders);
    const owner = {};
    for (const id of pinned || []) {
        if (!isFolderToken(id)) continue;
        for (const a of fs[id.slice(FOLDER.length)] || []) if (!owner[a.toLowerCase()]) owner[a.toLowerCase()] = id;
    }
    const groups = {};
    const out = [];
    for (const it of items || []) {
        const tok = it.kind === "app" || !it.kind ? owner[String(it.appId).toLowerCase()] : undefined;
        if (!tok) { out.push(it); continue; }
        let g = groups[tok];
        if (!g) {
            g = groups[tok] = { appId: tok, kind: "folder", name: tok.slice(FOLDER.length), pinned: true, windows: [], items: [], focused: false, urgent: false };
            out.push(g);
        }
        g.items.push(it);
        if (it.focused) g.focused = true;
        if (it.urgent) g.urgent = true;
    }
    return out;
}

function folderOf(folders, appId) {
    const fs = _folders(folders);
    for (const k in fs) if ((fs[k] || []).indexOf(appId) >= 0) return k;
    return "";
}

function addToFolder(pinned, folders, appId, name) {
    const n = folderName(name);
    const list = (pinned || []).slice();
    const fs = JSON.parse(JSON.stringify(_folders(folders)));
    if (!n || !appId || isFolderToken(appId)) return { pinned: list, folders: fs };
    const tok = FOLDER + n;
    const from = folderOf(fs, appId);
    if (from === n) return { pinned: list, folders: fs };
    if (from) {
        fs[from] = fs[from].filter(a => a !== appId);
        if (!fs[from].length) { delete fs[from]; const t = list.indexOf(FOLDER + from); if (t >= 0) list.splice(t, 1); }
    }
    const at = list.indexOf(appId);
    if (list.indexOf(tok) < 0) {
        if (at >= 0) list[at] = tok; else list.push(tok);
    } else if (at >= 0) list.splice(at, 1);
    fs[n] = (fs[n] || []).concat([appId]);
    return { pinned: list, folders: fs };
}

function removeFromFolder(pinned, folders, appId) {
    const list = (pinned || []).slice();
    const fs = JSON.parse(JSON.stringify(_folders(folders)));
    const n = folderOf(fs, appId);
    if (!n) return { pinned: list, folders: fs };
    fs[n] = fs[n].filter(a => a !== appId);
    const t = list.indexOf(FOLDER + n);
    if (list.indexOf(appId) < 0) list.splice(t >= 0 ? t + 1 : list.length, 0, appId);
    if (!fs[n].length) { delete fs[n]; const i = list.indexOf(FOLDER + n); if (i >= 0) list.splice(i, 1); }
    return { pinned: list, folders: fs };
}

const FOLD = 0.3;
function dropAction(f, kindAt, canFold) {
    const x = Number(f) || 0, n = Math.round(x);
    if (n === 0) return { kind: "none", by: 0 };
    if (canFold && kindAt(n) === "folder") {
        const past = (x - n) * Math.sign(n);
        if (Math.abs(x - n) <= FOLD) return { kind: "fold", by: n };
        if (past < 0) return n - Math.sign(n) === 0 ? { kind: "none", by: 0 } : { kind: "move", by: n - Math.sign(n) };
    }
    return { kind: "move", by: n };
}

function dockSlotAt(span, x, y, w, h) {
    if (!span || !span.step) return -1;
    const vert = span.edge === "left" || span.edge === "right";
    const along = vert ? y : x;
    const depth = span.edge === "bottom" ? h - y : span.edge === "top" ? y : span.edge === "left" ? x : w - x;
    if (depth < 0 || depth > span.reach || along < span.from || along > span.to) return -1;
    const n = (span.ids || []).length;
    return Math.max(0, Math.min(n, Math.round((along - span.from - 6) / span.step)));
}

function outOfFolder(pinned, folders, appId, ids, slot) {
    if (!folderOf(folders, appId)) return { pinned: (pinned || []).slice(), folders: JSON.parse(JSON.stringify(_folders(folders))) };
    const r = removeFromFolder(pinned, folders, appId);
    const list = r.pinned.filter(a => a !== appId);
    const l = ids || [];
    let at = list.length;
    for (let k = Math.max(0, slot); k < l.length; k++) {
        const i = list.indexOf(l[k]);
        if (l[k] !== appId && i >= 0) { at = i; break; }
    }
    list.splice(at, 0, appId);
    return { pinned: list, folders: r.folders };
}

function moveInFolder(folders, name, appId, to) {
    const fs = JSON.parse(JSON.stringify(_folders(folders)));
    const l = fs[name];
    if (!Array.isArray(l)) return fs;
    const i = l.indexOf(appId);
    if (i < 0) return fs;
    l.splice(i, 1);
    l.splice(Math.max(0, Math.min(l.length, Math.round(Number(to) || 0))), 0, appId);
    return fs;
}

function renameFolder(pinned, folders, from, to) {
    const list = (pinned || []).slice();
    const fs = JSON.parse(JSON.stringify(_folders(folders)));
    const n = folderName(to);
    if (!fs[from] || !n) return { pinned: list, folders: fs, ok: false };
    if (n === from) return { pinned: list, folders: fs, ok: true };
    if (fs[n]) return { pinned: list, folders: fs, ok: false };
    fs[n] = fs[from];
    delete fs[from];
    for (let i = 0; i < list.length; i++) if (list[i] === FOLDER + from) list[i] = FOLDER + n;
    return { pinned: list, folders: fs, ok: true };
}

function dissolveFolder(pinned, folders, name) {
    const fs = JSON.parse(JSON.stringify(_folders(folders)));
    const apps = fs[name] || [];
    delete fs[name];
    const out = [];
    let placed = false;
    for (const id of pinned || []) {
        if (id === FOLDER + name) {
            placed = true;
            for (const a of apps) if (out.indexOf(a) < 0 && (pinned || []).indexOf(a) < 0) out.push(a);
        } else if (out.indexOf(id) < 0) out.push(id);
    }
    if (!placed) for (const a of apps) if (out.indexOf(a) < 0) out.push(a);
    return { pinned: out, folders: fs };
}

function newFolderName(folders, base) {
    const fs = _folders(folders);
    for (let i = 1; ; i++) if (!fs[base + " " + i]) return base + " " + i;
}

function mergeSpans(dock, menu, E) {
    if (!dock || !(dock.reach > 0)) return [];
    const out = [{ x0: dock.from, x1: dock.to, d: dock.reach - E }];
    if (menu && menu.depth > dock.reach && menu.a1 > menu.a0) out.push({ x0: menu.a0, x1: menu.a1, d: menu.depth - E });
    return out;
}
function edgeMatrix(edge, W, H, E) {
    switch (edge) {
    case "top": return [1, 0, 0, 0, 0, 1, 0, E, 0, 0, 1, 0, 0, 0, 0, 1];
    case "left": return [0, 1, 0, E, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    case "right": return [0, -1, 0, W - E, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    default: return [1, 0, 0, 0, 0, -1, 0, H - E, 0, 0, 1, 0, 0, 0, 0, 1];
    }
}
function edgePieces(pieces, edge, W, H, E) {
    return (pieces || []).map(p => {
        let r;
        if (edge === "top") r = { x: p.x, y: E + p.y, w: p.w, h: p.h };
        else if (edge === "left") r = { x: E + p.y, y: p.x, w: p.h, h: p.w };
        else if (edge === "right") r = { x: W - E - p.y - p.h, y: p.x, w: p.h, h: p.w };
        else r = { x: p.x, y: H - E - p.y - p.h, w: p.w, h: p.h };
        return Object.assign({ shape: p.shape, op: p.op }, r);
    });
}

function menuOnDock(span, x, half) {
    return !!span && !!span.shown && span.edge === "bottom" && x + half > span.from && x - half < span.to;
}

if (typeof module !== "undefined") module.exports = { menuOnDock, dockSlotAt, outOfFolder, dropAction, FOLD, moveInFolder, mergeSpans, edgeMatrix, edgePieces, renameFolder, dissolveFolder, isFolderToken, folderName, expandPinned, foldFolders, folderOf, addToFolder, removeFromFolder, newFolderName, withOverflow, fitCount, withButtons, dockReserve, buildItems, pickWindow, togglePin, scopeWindows, dockEdge, dockLook, placeEdges, movePinned, dropPinned, addPinned, STYLES, EDGES };

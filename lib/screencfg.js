const PER_SCREEN = {
    bar: ["position", "thickness", "iconSize", "modules", "autoHide", "autoHideDelay", "smartHide",
          "clock.face", "clock.dateFormat", "clock.dateStyle", "clock.seconds", "clock.showDate",
          "clock.zones", "island",
          "workspaces.face", "workspaces.showEmpty", "workspaces.count", "workspaces.windowCount",
          "media.showTitle", "media.hideWhenIdle", "media.maxWidth", "media.lyrics",
          "taskbar.scope", "taskbar.titles", "taskbar.maxWidth",
          "visualiser.style", "visualiser.width", "sysmon.items", "sysmon.graph", "sysmon.thresholds"],
    dock: ["position", "autoHide", "autoHideDelay", "smartHide", "iconSize", "magnify", "blur", "style",
           "background", "showRunning", "scope", "indicators", "badges", "pinned", "folders", "maxItems",
           "launcherButton", "trashButton"]
};

const ABSENT = {};
const M = {
    isPlainObject: v => v !== null && typeof v === "object" && !Array.isArray(v),
    clone: v => v === undefined ? v : JSON.parse(JSON.stringify(v)),
    getPath(obj, path, fallback) {
        let cur = obj;
        for (const p of path.split(".")) {
            if (cur === null || typeof cur !== "object" || !Object.prototype.hasOwnProperty.call(cur, p)) return fallback;
            cur = cur[p];
        }
        return cur === undefined ? fallback : cur;
    },
    setPath(obj, path, value) {
        const out = M.isPlainObject(obj) ? M.clone(obj) : {};
        const parts = path.split(".");
        let cur = out;
        for (let i = 0; i < parts.length - 1; i++) {
            if (!M.isPlainObject(cur[parts[i]])) cur[parts[i]] = {};
            cur = cur[parts[i]];
        }
        cur[parts[parts.length - 1]] = M.clone(value);
        return out;
    }
};

function perScreen(section, key) {
    return (PER_SCREEN[section] || []).indexOf(key) >= 0;
}

function idsFromOutputs(outputs) {
    const out = {};
    for (const k in (outputs || {})) {
        const o = outputs[k] || {};
        if (("logical" in o && o.logical == null) || ("current_mode" in o && o.current_mode == null)) continue;
        const parts = [o.make, o.model, o.serial].map(x => String(x || "").replace(/["]/g, "").trim());
        if (parts.every(x => x && x !== "Unknown")) out[o.name || k] = parts.join(" ").replace(/\./g, "_");
    }
    return out;
}
function screenKey(ids, port) {
    const id = ids ? ids[port] : "";
    if (!id) return port;
    for (const p in ids) if (p !== port && ids[p] === id) return port;
    return id;
}
function _portsOf(ids, entry) {
    const own = [], twins = [];
    for (const p in (ids || {})) {
        if (screenKey(ids, p) === entry) own.push(p);
        else if (ids[p] === entry) twins.push(p);
    }
    return own.length ? own : twins.length ? twins : [entry];
}
function toPorts(list, ids) {
    const out = [];
    for (const e of (list || [])) {
        const neg = _neg(e), k = neg ? e.slice(1) : e;
        for (const p of _portsOf(ids, k)) if (out.indexOf((neg ? "!" : "") + p) < 0) out.push((neg ? "!" : "") + p);
    }
    return out;
}
function toKeys(list, ids) {
    return (list || []).map(p => _neg(p) ? "!" + screenKey(ids, p.slice(1)) : screenKey(ids, p));
}
function _neg(e) { return typeof e === "string" && e.charAt(0) === "!"; }
function mapToPorts(map, ids) {
    const out = {}, own = {};
    for (const k in (map || {})) for (const p of _portsOf(ids, k)) {
        if (own[p]) continue;
        out[p] = map[k];
        if (k === p) own[p] = true;
    }
    return out;
}
function _keys(ids, screen) {
    const k = screenKey(ids, screen);
    if (k !== screen) return [screen, k];
    const id = ids ? ids[screen] : "";
    return id ? [screen, id] : [screen];
}
function _own(section, screen, key) {
    return section + ".perScreen." + screen + "." + key;
}
function _found(data, section, screen, key, ids) {
    if (!screen || !perScreen(section, key)) return "";
    for (const k of _keys(ids, screen)) if (M.getPath(data, _own(section, k, key), ABSENT) !== ABSENT) return k;
    return "";
}
function has(data, section, screen, key, ids) {
    return _found(data, section, screen, key, ids) !== "";
}
function get(data, section, screen, key, fallback, ids) {
    const k = _found(data, section, screen, key, ids);
    if (k) return M.getPath(data, _own(section, k, key), fallback);
    return M.getPath(data, section + "." + key, fallback);
}
function _migrate(user, section, screen, ids) {
    const k = screenKey(ids, screen);
    const ps = M.isPlainObject(user) && M.isPlainObject(user[section]) ? user[section].perScreen : null;
    if (k === screen || !M.isPlainObject(ps) || !M.isPlainObject(ps[screen])) return user;
    const out = M.clone(user);
    out[section].perScreen[k] = _deep(M.isPlainObject(ps[k]) ? ps[k] : {}, ps[screen]);
    delete out[section].perScreen[screen];
    return out;
}
function _deep(a, b) {
    const out = M.clone(a);
    for (const k in b) out[k] = M.isPlainObject(out[k]) && M.isPlainObject(b[k]) ? _deep(out[k], b[k]) : M.clone(b[k]);
    return out;
}

function _unset(obj, parts) {
    if (!M.isPlainObject(obj) || !Object.prototype.hasOwnProperty.call(obj, parts[0])) return obj;
    const out = M.clone(obj);
    if (parts.length === 1) { delete out[parts[0]]; return out; }
    const child = _unset(out[parts[0]], parts.slice(1));
    if (M.isPlainObject(child) && Object.keys(child).length === 0) delete out[parts[0]];
    else out[parts[0]] = child;
    return out;
}
function set(user, section, screen, key, value, ids) {
    if (!screen || !perScreen(section, key)) return value === undefined ? _unset(user, (section + "." + key).split(".")) : M.setPath(user, section + "." + key, value);
    user = _migrate(user, section, screen, ids);
    screen = screenKey(ids, screen);
    if (value === undefined) {
        const out = _unset(user, [section, "perScreen", screen].concat(key.split(".")));
        return M.isPlainObject(out[section]) && M.isPlainObject(out[section].perScreen) && Object.keys(out[section].perScreen).length === 0
            ? _unset(out, [section, "perScreen"]) : out;
    }
    return M.setPath(user, _own(section, screen, key), value);
}
function clear(user, section, screen, ids) {
    let out = _unset(_unset(user, [section, "perScreen", screen]), [section, "perScreen", screenKey(ids, screen)]);
    if (M.isPlainObject(out[section]) && M.isPlainObject(out[section].perScreen) && Object.keys(out[section].perScreen).length === 0)
        out = _unset(out, [section, "perScreen"]);
    return out;
}
function overrides(data, section, screen, ids) {
    return (PER_SCREEN[section] || []).filter(k => has(data, section, screen, k, ids));
}

function dateStyle(user, screen, ids) {
    const style = get(user, "bar", screen, "clock.dateStyle", null, ids);
    if (style) return style;
    return get(user, "bar", screen, "clock.dateFormat", null, ids) ? "custom" : "en";
}

function isShownOn(screens, name, enabled) {
    if (enabled === false) return false;
    const l = screens || [];
    if (l.length === 0) return true;
    if (l.every(_neg)) return l.indexOf("!" + name) < 0;
    return l.indexOf(name) >= 0;
}
function showOn(screens, all, name, on, enabled) {
    if (enabled === false) return on ? { screens: [name], enabled: true } : { screens: screens || [], enabled: false };
    const cur = screens || [];
    if (cur.length === 0 || cur.every(_neg)) {
        let hid = cur.map(e => e.slice(1)).filter(n => n !== name);
        if (!on) hid = hid.concat([name]);
        if ((all || []).length && all.every(n => hid.indexOf(n) >= 0)) return { screens: cur, enabled: false };
        return { screens: hid.map(n => "!" + n), enabled: true };
    }
    let l = (screens && screens.length ? screens : all).filter(n => n !== name);
    if (on) l = l.concat([name]);
    if (l.length === 0) return { screens: screens || [], enabled: false };
    return { screens: all.every(n => l.indexOf(n) >= 0) ? [] : l, enabled: true };
}

if (typeof module !== "undefined") module.exports = { idsFromOutputs, screenKey, toPorts, toKeys, mapToPorts, PER_SCREEN, perScreen, has, get, set, clear, overrides, dateStyle, isShownOn, showOn };

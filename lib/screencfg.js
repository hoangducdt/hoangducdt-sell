// Bar / dock settings per screen: the common value (bar.<key>) and a screen's own
// (bar.perScreen.<screen>.<key>), which wins on that screen. Which screens show the bar/dock and
// whether it is on at all stay common; the rest, geometry included (position, thickness, icon
// size: Theme.barEdgeFor / insetsFor / dockEdgeFor), can differ per screen. Pure, self-contained: usable from QML (import "screencfg.js" as SC) and node.

const PER_SCREEN = {
    bar: ["position", "thickness", "iconSize", "modules", "autoHide", "autoHideDelay",
          "clock.face", "clock.dateFormat", "clock.dateStyle", "clock.seconds", "clock.showDate",
          "workspaces.face", "workspaces.showEmpty", "workspaces.count",
          "media.showTitle", "media.hideWhenIdle", "media.maxWidth",
          "visualiser.style", "visualiser.width", "sysmon.items"],
    dock: ["position", "autoHide", "autoHideDelay", "smartHide", "iconSize", "magnify", "blur", "style", "opacity",
           "background", "showRunning", "scope", "indicators", "badges", "pinned"]
};

const ABSENT = {};
// (the small part of lib/merge.js needed here: a QML JS import cannot require it)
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
function _own(section, screen, key) {
    return section + ".perScreen." + screen + "." + key;
}
function has(data, section, screen, key) {
    return !!screen && perScreen(section, key) && M.getPath(data, _own(section, screen, key), ABSENT) !== ABSENT;
}
// The value on a screen ("" = the common value)
function get(data, section, screen, key, fallback) {
    if (has(data, section, screen, key)) return M.getPath(data, _own(section, screen, key), fallback);
    return M.getPath(data, section + "." + key, fallback);
}

// path without its last part, pruning objects left empty
function _unset(obj, parts) {
    if (!M.isPlainObject(obj) || !Object.prototype.hasOwnProperty.call(obj, parts[0])) return obj;
    const out = M.clone(obj);
    if (parts.length === 1) { delete out[parts[0]]; return out; }
    const child = _unset(out[parts[0]], parts.slice(1));
    if (M.isPlainObject(child) && Object.keys(child).length === 0) delete out[parts[0]];
    else out[parts[0]] = child;
    return out;
}
// New user config with a screen's value set (undefined = back to the common value). No screen,
// or a key that is not per screen: the common value.
function set(user, section, screen, key, value) {
    if (!screen || !perScreen(section, key)) return value === undefined ? _unset(user, (section + "." + key).split(".")) : M.setPath(user, section + "." + key, value);
    if (value === undefined) {
        const out = _unset(user, [section, "perScreen", screen].concat(key.split(".")));
        return M.isPlainObject(out[section]) && M.isPlainObject(out[section].perScreen) && Object.keys(out[section].perScreen).length === 0
            ? _unset(out, [section, "perScreen"]) : out;
    }
    return M.setPath(user, _own(section, screen, key), value);
}
// A screen back to the common values
function clear(user, section, screen) {
    let out = _unset(user, [section, "perScreen", screen]);
    if (M.isPlainObject(out[section]) && M.isPlainObject(out[section].perScreen) && Object.keys(out[section].perScreen).length === 0)
        out = _unset(out, [section, "perScreen"]);
    return out;
}
// The per-screen keys a screen sets
function overrides(data, section, screen) {
    return (PER_SCREEN[section] || []).filter(k => has(data, section, screen, k));
}

// The bar clock's date style on a screen, from the USER config only (the defaults carry a
// clock.dateFormat, so the merged data would always look "custom"): the style set, else "custom"
// when the user set their own pattern (configs from before date styles), else "en".
function dateStyle(user, screen) {
    const style = get(user, "bar", screen, "clock.dateStyle", null);
    if (style) return style;
    return get(user, "bar", screen, "clock.dateFormat", null) ? "custom" : "en";
}

// Is the bar/dock on a screen (section.screens, [] = all; section.enabled)
function isShownOn(screens, name, enabled) {
    return enabled !== false && (!screens || screens.length === 0 || screens.indexOf(name) >= 0);
}
// Show / hide on one screen → { screens, enabled }. Hiding it on the last screen turns it off
// (an empty list would mean every screen); showing it while off shows it on that screen only.
function showOn(screens, all, name, on, enabled) {
    if (enabled === false) return on ? { screens: [name], enabled: true } : { screens: screens || [], enabled: false };
    let l = (screens && screens.length ? screens : all).filter(n => n !== name);
    if (on) l = l.concat([name]);
    if (l.length === 0) return { screens: screens || [], enabled: false };
    return { screens: all.every(n => l.indexOf(n) >= 0) ? [] : l, enabled: true };
}

if (typeof module !== "undefined") module.exports = { PER_SCREEN, perScreen, has, get, set, clear, overrides, dateStyle, isShownOn, showOn };

function list(json) {
    return Object.keys(json || {}).sort().map(k => Object.assign({ name: k }, json[k]));
}

const _modeStr = m => m.width + "x" + m.height + "@" + (m.refresh_rate / 1000).toFixed(3);
function _modeOf(o) {
    const m = (o.modes || [])[o.current_mode ?? -1];
    return m ? _modeStr(m) : "";
}

function ids(outs, idOf) {
    const solo = outs.map(o => idOf(o, [o])), res = {};
    const ports = outs.map(o => o.name);
    outs.forEach((o, i) => {
        const same = ports.filter((p, j) => solo[j] === solo[i]).sort();
        res[o.name] = same.length > 1 ? solo[i] + " #" + (same.indexOf(o.name) + 1) : solo[i];
    });
    return res;
}

function profileKey(outs, idOf) {
    const id = ids(outs, idOf);
    return outs.map(o => id[o.name]).sort().join(" + ");
}

function capture(outs, idOf, extraOf) {
    const p = {}, id = ids(outs, idOf);
    for (const o of outs) {
        p[id[o.name]] = o.logical
            ? { on: true, mode: _modeOf(o), scale: Number(o.logical.scale) || 1, x: Math.round(o.logical.x || 0), y: Math.round(o.logical.y || 0) }
            : { on: false };
        const more = o.logical && extraOf ? extraOf(o) : {};
        for (const k of ["transform", "vrr"]) if (more[k] !== undefined) p[id[o.name]][k] = more[k];
    }
    return p;
}

function plan(profile, outs, idOf, extraOf) {
    const msg = (o, ...a) => ["niri", "msg", "output", o.name].concat(a);
    if (!outs.length) return [];
    if (!profile) return outs.some(o => o.logical) ? [] : outs.map(o => msg(o, "on"));
    const id = ids(outs, idOf);
    const want = outs.map(o => ({ o, w: profile[id[o.name]] }));
    const onAfter = want.filter(x => x.w ? x.w.on : !!x.o.logical);
    if (!onAfter.length) {
        const keep = want.find(x => x.o.logical) || want[0];
        keep.w = keep.o.logical ? null : { on: true };
    }
    const ons = [], offs = [];
    for (const { o, w } of want) {
        if (!w) continue;
        if (!w.on) { if (o.logical) offs.push(msg(o, "off")); continue; }
        if (!o.logical) ons.push(msg(o, "on"));
        const modes = (o.modes || []).map(_modeStr);
        if (w.mode && w.mode !== _modeOf(o) && modes.includes(w.mode)) ons.push(msg(o, "mode", w.mode));
        const l = o.logical || {};
        if (w.scale && (!o.logical || Math.abs(Number(l.scale) - w.scale) > 0.001)) ons.push(msg(o, "scale", String(w.scale)));
        const now = o.logical && extraOf ? extraOf(o) : {};
        if (w.transform && w.transform !== now.transform) ons.push(msg(o, "transform", w.transform));
        if (w.vrr && w.vrr !== now.vrr) ons.push(msg(o, "vrr", w.vrr === "off" ? "off" : "on").concat(w.vrr === "demand" ? ["--on-demand"] : []));
        if (w.x !== undefined && (!o.logical || Math.round(l.x) !== w.x || Math.round(l.y) !== w.y))
            ons.push(msg(o, "position", "set", String(w.x), String(w.y)));
    }
    return ons.concat(offs);
}

if (typeof module !== "undefined") module.exports = { list, profileKey, capture, plan };

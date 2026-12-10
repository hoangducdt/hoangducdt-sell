// Display profiles (5.50): the layout of every connected monitor (on/off, mode, scale, position) saved
// under the set of monitors connected; when that set shows up again (a dock plugged / pulled) it is
// applied live with `niri msg output …` — the KDL file is not rewritten. Monitors are named by
// outputId (lib/outputs.js: make model serial, else the port), so a dock renaming ports does not matter;
// two identical monitors (a generic serial) are "<make model serial> #1 / #2" in port order — which of
// the two is which cannot be told, but the layout survives a dock renaming their ports (audit 5 R3#11).
// idOf = outputs.js outputId(o, all) (passed in: QML cannot require).

// `niri msg --json outputs` (port → output) → [output] with name = port, sorted by port
function list(json) {
    return Object.keys(json || {}).sort().map(k => Object.assign({ name: k }, json[k]));
}

// (the same text as outputs.js modeString — not reachable from here in QML, which cannot require)
const _modeStr = m => m.width + "x" + m.height + "@" + (m.refresh_rate / 1000).toFixed(3);
function _modeOf(o) {
    const m = (o.modes || [])[o.current_mode ?? -1];
    return m ? _modeStr(m) : "";
}

// port → the monitor's name in a profile (idOf alone, without the others: make model serial, else the port)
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

function capture(outs, idOf) {
    const p = {}, id = ids(outs, idOf);
    for (const o of outs) {
        p[id[o.name]] = o.logical
            ? { on: true, mode: _modeOf(o), scale: Number(o.logical.scale) || 1, x: Math.round(o.logical.x || 0), y: Math.round(o.logical.y || 0) }
            : { on: false };
    }
    return p;
}

// The niri commands that bring the monitors to `profile` (null = no profile for this set). Monitors
// turned on come first, those turned off last, and at least one monitor always stays on: a profile
// that would leave none on keeps / brings back the first one. Without a profile nothing changes —
// unless every monitor is off (a dock pulled while the built-in screen was off): then all come on.
function plan(profile, outs, idOf) {
    const msg = (o, ...a) => ["niri", "msg", "output", o.name].concat(a);
    if (!outs.length) return [];
    if (!profile) return outs.some(o => o.logical) ? [] : outs.map(o => msg(o, "on"));
    const id = ids(outs, idOf);
    const want = outs.map(o => ({ o, w: profile[id[o.name]] }));
    // the result: what the profile says, else as it is now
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
        // (a mode the monitor no longer offers is left out)
        if (w.mode && w.mode !== _modeOf(o) && modes.includes(w.mode)) ons.push(msg(o, "mode", w.mode));
        const l = o.logical || {};
        if (w.scale && (!o.logical || Math.abs(Number(l.scale) - w.scale) > 0.001)) ons.push(msg(o, "scale", String(w.scale)));
        if (w.x !== undefined && (!o.logical || Math.round(l.x) !== w.x || Math.round(l.y) !== w.y))
            ons.push(msg(o, "position", "set", String(w.x), String(w.y)));
    }
    return ons.concat(offs);
}

if (typeof module !== "undefined") module.exports = { list, profileKey, capture, plan };

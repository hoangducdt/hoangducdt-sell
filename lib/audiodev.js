// Audio devices: switching the output from a key / IPC (the OSD names it), and the cards' profiles.

// the output after (dir 1) / before (dir -1) `current` in `names`, wrapping ("" = none other)
function nextOutput(names, current, dir) {
    const l = Array.isArray(names) ? names : [];
    if (l.length < 2 && l[0] === current) return "";
    if (!l.length) return "";
    const i = l.indexOf(current);
    if (i < 0) return l[0];
    return l[(i + (dir < 0 ? -1 : 1) + l.length) % l.length];
}

function label(n) { return n ? String(n.description || n.nickname || n.name || "") : ""; }

// show the OSD for an output switch: armed (not startup), a real new name (not a sink gone briefly)
function outputChanged(armed, last, now) { return !!armed && !!now && now !== last; }

if (typeof module !== "undefined") module.exports = { nextOutput, label, outputChanged };

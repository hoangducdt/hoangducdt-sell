// Idle dimming: the screens fade `dimSeconds` before an idle event (screen off, lock); any input
// cancels it. Seconds idle at which the dim starts; 0 = no dim (event or dimming off, or no room).
function dimAt(minutes, dimSeconds) {
    const m = Number(minutes) || 0, d = Number(dimSeconds) || 0;
    return m > 0 && d > 0 && m * 60 > d ? m * 60 - d : 0;
}

if (typeof module !== "undefined") module.exports = { dimAt };

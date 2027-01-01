const HOLD_MS = 4000, DOUBLE_MS = 500;

function press(state, now) {
    if (!state.on) return { on: true, at: now, go: false };
    if (now - state.at < DOUBLE_MS) return { on: true, at: state.at, go: false };
    return { on: false, at: 0, go: true };
}

if (typeof module !== "undefined") module.exports = { HOLD_MS, DOUBLE_MS, press };

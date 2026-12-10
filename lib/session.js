// Two-step confirmation for power actions. A confirm must come at least MIN_GAP ms
// after arming (defeats double-clicks and key auto-repeat) and within ARM_TIMEOUT.

const MIN_GAP = 500;
const ARM_TIMEOUT = 4000;

function initial() {
    return { armed: "", armedAt: 0 };
}

// Returns { state, action } — action is the id to run, or null.
function press(state, id, now, isAutoRepeat) {
    if (isAutoRepeat) return { state, action: null };
    if (state.armed === id) {
        const dt = now - state.armedAt;
        if (dt < MIN_GAP) return { state, action: null };
        if (dt <= ARM_TIMEOUT) return { state: initial(), action: id };
    }
    return { state: { armed: id, armedAt: now }, action: null };
}

if (typeof module !== "undefined") module.exports = { MIN_GAP, ARM_TIMEOUT, initial, press };

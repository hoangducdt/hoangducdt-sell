// Mouse-wheel / touchpad scrolling with momentum (components/SmoothWheel): each wheel event adds to a
// velocity handed to Flickable.flick(), so the list coasts and slows down like a touch flick.

// The step of one event: the touchpad's pixel delta when it carries more, else half the wheel angle
// (one notch = 120 → 60)
function delta(pixel, angle) {
    const a = angle / 2;
    return pixel !== 0 && Math.abs(pixel) >= Math.abs(a) ? pixel : a;
}

// Whether to scroll this view for a delta (> 0 = towards the start): only with room that way; at an
// edge, or with nothing to scroll, the event is left to the panel around it.
function wants(pos, max, d) {
    if (!(max > 0) || d === 0) return false;
    return d > 0 ? pos > 0.5 : pos < max - 0.5;
}

// The new velocity (px/s, flick()'s sign = the delta's): the previous one fades (time constant 90 ms,
// gone in ~0.2 s), this event's step × scale is added, capped at ±maxV.
function velocity(prev, dtMs, d, scale, maxV) {
    const v = prev * Math.exp(-Math.max(0, dtMs) / 90) + d * scale;
    return Math.max(-maxV, Math.min(maxV, v));
}

if (typeof module !== "undefined") module.exports = { delta, wants, velocity };

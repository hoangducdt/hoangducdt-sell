// Seven-segment digits for the LCD-style bar clock, and the mirrored waveform used by the
// "wave" visualiser.

const MAP = { "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd",
              "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g" };

function segments(ch) {
    const s = MAP[ch];
    return s ? s.split("").sort().join("") : "";
}

// Digit geometry for a cell w×h with segment thickness t: [{ k, x, y, w, h }]. Vertical
// segments sit between the horizontal ones with a small gap, so even a 12 px digit stays legible.
function thickness(h) { return Math.max(1.5, Math.min(h / 5, Math.round(h / 7 * 2) / 2)); }
function digitWidth(h) { return Math.round(h * 0.62); }
function layout(w, h, t) {
    const g = h >= 24 ? Math.max(0.5, t * 0.25) : 0;    // gap where segments meet (none when small: it rounds into noise)
    const half = h / 2;
    const vl = half - t / 2 - t / 2 - 2 * g;            // vertical segment length (each half)
    const hw = w - 2 * t - 2 * g;                       // horizontal segment length
    return [
        { k: "a", x: t + g, y: 0, w: hw, h: t },
        { k: "b", x: w - t, y: t / 2 + g + t / 2, w: t, h: vl },
        { k: "c", x: w - t, y: half + t / 2 + g, w: t, h: vl },
        { k: "d", x: t + g, y: h - t, w: hw, h: t },
        { k: "e", x: 0, y: half + t / 2 + g, w: t, h: vl },
        { k: "f", x: 0, y: t / 2 + g + t / 2, w: t, h: vl },
        { k: "g", x: t + g, y: half - t / 2, w: hw, h: t }
    ];
}

// values: 0..1 per band → [{ x, h }] where h is the half-height (mirrored around the middle),
// clamped to [minFrac, 1] of the half-height.
function wavePoints(values, width, height, minFrac) {
    const n = values ? values.length : 0;
    if (n === 0) return [];
    const half = height / 2;
    const out = [];
    for (let i = 0; i < n; i++) {
        let v = Number(values[i]) || 0;
        v = Math.max(minFrac, Math.min(1, v));
        out.push({ x: n === 1 ? width / 2 : (i / (n - 1)) * width, h: v * half });
    }
    return out;
}

// Average `values` into n bands (for small bar widgets fed by a wide cava output).
// peak = true keeps each group's loudest band (punchier for tiny widgets).
function downsample(values, n, peak) {
    const len = values ? values.length : 0;
    if (!len || n <= 0) return [];
    if (n >= len) return values.slice();
    const out = [];
    for (let i = 0; i < n; i++) {
        const a = Math.floor(i * len / n), b = Math.max(a + 1, Math.floor((i + 1) * len / n));
        let sum = 0, mx = 0;
        for (let j = a; j < b; j++) { const v = Number(values[j]) || 0; sum += v; if (v > mx) mx = v; }
        out.push(peak ? mx : sum / (b - a));
    }
    return out;
}

// Exponential smoothing of displayed values towards the targets (time constant tauMs),
// fluid motion instead of raw per-frame jumps.
// two arrays of numbers hold the same values (cava's silent lines are new arrays of zeros)
function sameValues(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}
function smoothTowards(display, target, dtMs, tauMs) {
    const k = tauMs > 0 ? 1 - Math.exp(-Math.max(0, dtMs) / tauMs) : 1;
    const out = [];
    for (let i = 0; i < target.length; i++) {
        const t = Number(target[i]) || 0;
        const d = i < display.length ? display[i] : 0;
        const v = d + (t - d) * k;
        out.push(Math.abs(t - v) < 1 / 512 ? t : v);
    }
    return out;
}

// How many bars a visualiser draws: the bands asked for (0 = every cava band), at most one per
// ~6 px of width (more can't be seen, each costs a draw per frame); 0 = no grouping needed.
function visBands(requested, available, width) {
    const room = Math.max(8, Math.floor(width / 6));
    const want = requested > 0 ? requested : available;
    if (want <= room) return requested > 0 ? requested : 0;
    return room;
}

// The visualisers' colour band (stops 0 / .35 / .65 / 1 = colour 0, 1, 2, 0) at t ∈ [0,1]:
// mix colour `a` into colour `b` by f. The ring uses it around the circle, the bars across.
const BAND_STOPS = [0, 0.35, 0.65, 1];
function bandMix(t) {
    const x = Math.max(0, Math.min(1, t));
    for (let i = 0; i < 3; i++) {
        if (x < BAND_STOPS[i + 1] || i === 2)
            return { a: i, b: (i + 1) % 3, f: (x - BAND_STOPS[i]) / (BAND_STOPS[i + 1] - BAND_STOPS[i]) };
    }
    return { a: 0, b: 1, f: 0 };
}

// Frame pacing: st = { acc } (ms since the last drawn frame). Returns { due, dt, acc }: draw when
// 1/fps has gone by (a little slack: vsync jitter), stepping by dt = all the time since then.
function paced(st, dtMs, fps) {
    const acc = (st && st.acc || 0) + Math.max(0, dtMs);
    if (!(fps > 0) || acc >= 1000 / fps - 2) return { due: true, dt: acc, acc: 0 };
    return { due: false, dt: 0, acc: acc };
}

if (typeof module !== "undefined") module.exports = { paced, segments, thickness, digitWidth, layout, wavePoints, downsample, smoothTowards, sameValues, bandMix, visBands };

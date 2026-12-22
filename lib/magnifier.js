const MIN = 1, MAX = 12, DEFAULT = 2, SHARP_FROM = 4;
const LEVELS = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MODES = ["full", "lens"];

function clampZoom(v) {
    const n = typeof v === "number" || typeof v === "string" ? parseFloat(v) : NaN;
    return isFinite(n) ? Math.max(MIN, Math.min(MAX, n)) : DEFAULT;
}

function step(zoom, dir) {
    if (dir > 0) return LEVELS.find(l => l > zoom + 1e-6) ?? MAX;
    const below = LEVELS.filter(l => l < zoom - 1e-6);
    return below.length ? below[below.length - 1] : MIN;
}

function sharp(zoom) { return zoom >= SHARP_FROM; }

function scaleOf(pictureSize, logicalSize) { return pictureSize > 0 && logicalSize > 0 ? pictureSize / logicalSize : 1; }

function snap(v, scale) { return Math.round(v * scale) / scale; }

function offset(pointer, size, zoom, scale) {
    const p = Math.max(0, Math.min(size, pointer));
    return Math.max(size - size * zoom, Math.min(0, snap(p - p * zoom, scale)));
}

function pixelAt(pos, off, zoom, scale) { return (pos - off) / zoom * scale; }

function lens(pointer, lensSize, zoom, scale) {
    const pos = snap(pointer - lensSize / 2, scale);
    return { pos, offset: snap(pointer - pointer * zoom, scale) - pos };
}

function levels(invert, contrast) {
    if (!invert && !contrast) return null;
    return {
        minIn: contrast ? "#00404040" : "#00000000",
        maxIn: contrast ? "#ffc0c0c0" : "#ffffffff",
        minOut: invert ? "#00ffffff" : "#00000000",
        maxOut: invert ? "#ff000000" : "#ffffffff"
    };
}

function start(cfg) {
    const c = cfg || {};
    return { zoom: clampZoom(c.zoom), mode: MODES.indexOf(c.mode) >= 0 ? c.mode : "full", invert: c.invert === true, contrast: c.contrast === true };
}

function changes(cfg, state) {
    const was = start(cfg);
    return ["zoom", "mode", "invert", "contrast"].filter(k => state[k] !== was[k]).map(k => [k, state[k]]);
}

const SHOT_SH = 'umask 077; timeout 5 grim -t ppm -o "$2" "$3" || exit 1; for f in "$1"/sell-magnifier-*.ppm; do [ "$f" = "$3" ] || rm -f -- "$f"; done';
function shotFile(dir, seq) { return dir + "/sell-magnifier-" + seq + ".ppm"; }
function shotArgv(dir, file, output) { return ["sh", "-c", SHOT_SH, "sh", dir, output, file]; }

if (typeof module !== "undefined") module.exports = { MIN, MAX, LEVELS, MODES, clampZoom, step, sharp, scaleOf, snap, offset, pixelAt, lens, levels, start, changes, shotFile, shotArgv };

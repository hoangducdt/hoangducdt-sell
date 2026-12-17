// 6.93: sliders always on the bar (modules/bar/BarSlider.qml) — one bar module per kind.
const KINDS = {
    "slider-volume": { kind: "volume", icon: "volume_up", label: "Thanh trượt âm lượng" },
    "slider-mic": { kind: "mic", icon: "mic", label: "Thanh trượt micro" },
    "slider-brightness": { kind: "brightness", icon: "brightness_6", label: "Thanh trượt độ sáng" },
    "slider-kbd": { kind: "kbd", icon: "keyboard", label: "Thanh trượt đèn bàn phím" }
};

function _clamp(x) { return Math.max(0, Math.min(1, x)); }
// the pointer at `pos` along a track `len` long → 0–1 (vertical: the bottom is 0)
function fracAt(pos, len, vertical) {
    if (!(len > 0)) return 0;
    const f = _clamp(pos / len);
    return vertical ? 1 - f : f;
}
// one wheel notch: 5 %
function wheel(frac, dir) { return Math.round(_clamp(frac + (dir > 0 ? 0.05 : -0.05)) * 100) / 100; }
// keyboard backlights have few levels (often 0–3)
function kbdLevel(frac, max) { return max > 0 ? Math.round(_clamp(frac) * max) : 0; }
// bar.sliderLength → px
function length(x) { const n = Math.round(Number(x)); return isFinite(n) && x !== undefined && x !== null ? Math.max(40, Math.min(240, n)) : 90; }

if (typeof module !== "undefined") module.exports = { KINDS, fracAt, wheel, kbdLevel, length };

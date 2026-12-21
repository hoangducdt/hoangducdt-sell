const PRESS = 0.6, RELEASE = 0.35;
const BUTTON = { south: "select", east: "back", start: "close", mode: "close",
                 dup: "up", ddown: "down", dleft: "left", dright: "right" };
const DIRS = ["up", "down", "left", "right"];

var STATE0 = { dir: {}, held: "" };

function _axisDir(axis, v, was) {
    const a = Math.abs(v), lim = was ? RELEASE : PRESS;
    if (a < lim) return "";
    if (axis === "lx" || axis === "hatx") return v < 0 ? "left" : "right";
    return v < 0 ? "up" : "down";
}
function step(s, input) {
    s = s || STATE0;
    const i = input || {};
    if (i.button !== undefined) {
        const what = BUTTON[i.button];
        if (!what) return { s, out: [] };
        if (DIRS.indexOf(what) >= 0) {
            const dir = Object.assign({}, s.dir, { [i.button]: i.down ? what : "" });
            return { s: { dir, held: _held(dir) }, out: i.down && s.dir[i.button] !== what ? [what] : [] };
        }
        return { s, out: i.down ? [what] : [] };
    }
    if (["lx", "ly", "hatx", "haty"].indexOf(i.axis) < 0 || !Number.isFinite(i.v)) return { s, out: [] };
    const src = i.axis[0] === "h" ? "hat" : "stick", prev = s.dir[src] || "";
    const mine = prev && ((i.axis.endsWith("x")) === (prev === "left" || prev === "right"));
    const d = _axisDir(i.axis, i.v, mine && !!prev);
    let next = prev;
    if (d) next = d;
    else if (mine) next = "";
    if (next === prev) return { s, out: [] };
    const dir = Object.assign({}, s.dir, { [src]: next });
    return { s: { dir, held: _held(dir) }, out: next ? [next] : [] };
}
function _held(dir) { for (const k of Object.keys(dir)) if (dir[k]) return dir[k]; return ""; }

function move(i, dir, n, cols) {
    if (n <= 0) return 0;
    const c = Math.max(1, cols | 0);
    i = Math.max(0, Math.min(n - 1, i | 0));
    if (dir === "left") return i % c > 0 ? i - 1 : i;
    if (dir === "right") return i % c < c - 1 && i + 1 < n ? i + 1 : i;
    if (dir === "up") return i - c >= 0 ? i - c : i;
    if (dir === "down") {
        if (i + c < n) return i + c;
        return Math.floor(i / c) < Math.floor((n - 1) / c) ? n - 1 : i;
    }
    return i;
}

const QUICK = [
    { id: "vol-down", icon: "volume_down", label: "Nhỏ tiếng" },
    { id: "vol-up", icon: "volume_up", label: "To tiếng" },
    { id: "mute", icon: "volume_off", label: "Tắt / bật tiếng" },
    { id: "lock", icon: "lock", label: "Khoá" },
    { id: "suspend", icon: "bedtime", label: "Ngủ", confirm: true },
    { id: "poweroff", icon: "power_settings_new", label: "Tắt máy", confirm: true },
    { id: "bigpicture", icon: "tv", label: "Steam Big Picture" },
    { id: "close", icon: "close", label: "Thoát chế độ sofa" }
];

if (typeof module !== "undefined") module.exports = { PRESS, RELEASE, STATE0, step, move, QUICK };

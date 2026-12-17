// 6.54: the on-screen keyboard (modules/osk) — keys typed into the focused window with wtype
// (virtual-keyboard protocol; niri has it). The panel never takes the keyboard focus itself.
// A key: { c: character, s: its shifted one } | { k: named key } | { mod: shift|ctrl|alt|caps }; w: width (1 = a letter).

function _row(chars, shifted) { return chars.split("").map((c, i) => ({ c, s: shifted ? shifted[i] : c.toUpperCase() })); }
const ROWS = [
    [{ k: "Escape", label: "Esc" }].concat(_row("1234567890-=", "!@#$%^&*()_+"), [{ k: "BackSpace", label: "⌫", w: 1.5 }]),
    [{ k: "Tab", label: "Tab", w: 1.5 }].concat(_row("qwertyuiop[]", "QWERTYUIOP{}"), [{ c: "\\", s: "|" }]),
    [{ mod: "caps", label: "Caps", w: 1.75 }].concat(_row("asdfghjkl;'", "ASDFGHJKL:\""), [{ k: "Return", label: "Enter", w: 1.75 }]),
    [{ mod: "shift", label: "Shift", w: 2.25 }].concat(_row("zxcvbnm,./", "ZXCVBNM<>?"), [{ k: "Up", label: "↑" }, { k: "Delete", label: "Del" }]),
    [{ mod: "ctrl", label: "Ctrl", w: 1.5 }, { mod: "alt", label: "Alt", w: 1.5 }, { c: "`", s: "~" },
     { c: " ", label: "", w: 6 }, { k: "Left", label: "←" }, { k: "Down", label: "↓" }, { k: "Right", label: "→" }, { k: "Home", label: "Home" }, { k: "End", label: "End" }]
];

function initial() { return { shift: false, ctrl: false, alt: false, caps: false }; }

// the label shown on a key now
function label(key, st) {
    if (key.label !== undefined) return key.label;
    const letter = /^[a-z]$/.test(key.c), up = key.s ?? key.c;
    return letter ? (st.shift !== st.caps ? up : key.c) : (st.shift ? up : key.c);
}

// what a press sends (null for a modifier). With Ctrl / Alt held a character goes as a key (-k)
// so the shortcut works; otherwise the character itself is typed (wtype handles the keymap).
function argv(key, st) {
    if (key.mod) return null;
    const mods = [];
    if (st.ctrl || st.alt) {
        if (st.shift) mods.push("shift");
        if (st.ctrl) mods.push("ctrl");
        if (st.alt) mods.push("alt");
    } else if (key.k && st.shift) mods.push("shift");
    const sym = key.k || (key.c === " " ? "space" : key.c);
    if (mods.length || key.k) {
        const out = ["wtype"];
        for (const m of mods) out.push("-M", m);
        out.push("-k", sym);
        for (const m of mods.slice().reverse()) out.push("-m", m);
        return out;
    }
    const letter = /^[a-z]$/.test(key.c), up = key.s ?? (letter ? key.c.toUpperCase() : key.c);
    const ch = letter ? (st.shift !== st.caps ? up : key.c) : (st.shift ? up : key.c);
    return ["wtype", "--", ch];
}

// the state after a press: a modifier toggles; any other key ends the one-shot ones (Caps stays)
function press(st, key) {
    const n = Object.assign({}, st);
    if (key.mod) { n[key.mod] = !st[key.mod]; return n; }
    n.shift = false; n.ctrl = false; n.alt = false;
    return n;
}

if (typeof module !== "undefined") module.exports = { ROWS, initial, label, argv, press };

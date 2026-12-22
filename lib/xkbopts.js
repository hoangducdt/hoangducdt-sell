const GROUPS = {
    switchKey: [
        { value: "", label: "Không" }, { value: "grp:alt_shift_toggle", label: "Alt+Shift" }, { value: "grp:win_space_toggle", label: "Super+Space" },
        { value: "grp:ctrl_shift_toggle", label: "Ctrl+Shift" }, { value: "grp:caps_toggle", label: "Caps Lock" }
    ],
    caps: [
        { value: "", label: "Caps Lock" }, { value: "ctrl:nocaps", label: "Ctrl" }, { value: "caps:escape", label: "Esc" },
        { value: "caps:swapescape", label: "Đổi chỗ với Esc" }, { value: "caps:none", label: "Không làm gì" }
    ],
    compose: [
        { value: "", label: "Không" }, { value: "compose:ralt", label: "Alt phải" }, { value: "compose:rctrl", label: "Ctrl phải" },
        { value: "compose:rwin", label: "Super phải" }, { value: "compose:menu", label: "Menu" }, { value: "compose:caps", label: "Caps Lock" }
    ],
    altwin: [
        { value: "", label: "Không" }, { value: "altwin:swap_alt_win", label: "Cả hai bên" }, { value: "altwin:swap_lalt_lwin", label: "Bên trái" }
    ]
};

const _list = s => String(s || "").split(",").map(x => x.trim()).filter(x => x);
const _of = group => GROUPS[group].map(o => o.value).filter(v => v);
const _usesCaps = v => /caps/.test(v);

function get(options, group) {
    const have = _list(options);
    return _of(group).find(v => have.indexOf(v) >= 0) || "";
}

function set(options, group, value) {
    const own = _of(group);
    const known = Object.keys(GROUPS).reduce((a, g) => a.concat(_of(g)), []);
    const rest = _list(options).filter(v => own.indexOf(v) < 0 && !(_usesCaps(value) && _usesCaps(v) && known.indexOf(v) >= 0));
    return rest.concat(value ? [value] : []).join(",");
}

function parseVariants(lst) {
    const out = {};
    let on = false;
    for (const l of String(lst || "").split("\n")) {
        if (l[0] === "!") { on = /^! variant/.test(l); continue; }
        const m = on ? /^\s+(\S+)\s+([^\s:]+):\s*(.+)$/.exec(l) : null;
        if (m) (out[m[2]] = out[m[2]] || []).push({ value: m[1], label: m[3].trim() });
    }
    return out;
}

const layouts = s => String(s || "").split(",").map(x => x.trim());
function variantAt(variant, i) { return layouts(variant)[i] || ""; }
function _join(l) { return l.some(x => x) ? l.join(",") : ""; }
function setVariant(layout, variant, i, value) { return _join(layouts(layout).map((_, j) => j === i ? value : variantAt(variant, j))); }
function keepVariants(before, variant, after) {
    const old = layouts(before);
    return _join(layouts(after).map((l, i) => old[i] === l ? variantAt(variant, i) : ""));
}

if (typeof module !== "undefined") module.exports = { GROUPS, get, set, parseVariants, layouts, variantAt, setVariant, keepVariants };

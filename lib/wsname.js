// 6.58: renaming a workspace from the bar (the one right-clicked, 6.60.1), through niri
// (`set-workspace-name`, an empty name → `unset-workspace-name`). The name is checked first:
// niri's names are unique (compared ignoring case) and a bare number would read as an index.

function clean(name) {
    return String(name === null || name === undefined ? "" : name).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
}

// all: Niri workspaces [{ id, name }]; → "" (fine) | "taken" | "number"
function check(all, id, name) {
    const n = clean(name);
    if (!n) return "";
    if (/^\d+$/.test(n)) return "number";
    const low = n.toLowerCase();
    return (all || []).some(w => w && w.id !== id && typeof w.name === "string" && w.name.toLowerCase() === low) ? "taken" : "";
}

// idx: the workspace's index on its screen (niri's references are those of the focused screen)
function argv(output, idx, name) {
    const n = clean(name);
    return n ? ["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action set-workspace-name --workspace "$2" -- "$3"', "sh", String(output), String(idx), n]
             : ["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action unset-workspace-name "$2"', "sh", String(output), String(idx)];
}

if (typeof module !== "undefined") module.exports = { clean, check, argv };

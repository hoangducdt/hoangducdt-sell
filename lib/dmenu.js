// dmenu mode (6.12): `… | scripts/dmenu.sh [-p prompt]` → the launcher lists the lines, the choice
// is printed. The script makes a private folder sell-dmenu.XXXXXX in the runtime folder with the
// list (in) and a FIFO (out); the shell reads one and writes the other.

const MAX = 5000;

function items(text) {
    return String(text || "").split("\n").map(l => l.replace(/\r$/, "")).filter(l => l.trim() !== "").slice(0, MAX);
}

// The folder an IPC call names: only one the script made (no "..", right inside the runtime folder).
function validDir(dir, runtime) {
    const d = String(dir || ""), r = String(runtime || "").replace(/\/+$/, "");
    if (!r || d.indexOf("/../") >= 0 || /\/\.\.?$/.test(d)) return false;
    return /^sell-dmenu\.[A-Za-z0-9]+$/.test(d.slice(r.length + 1)) && d.slice(0, r.length + 1) === r + "/";
}

// Enter: the selected row, else what was typed (dmenu prints the input when nothing matches); "" = cancel.
function pick(row, typed) {
    return row !== undefined && row !== null ? String(row) : String(typed || "");
}

// Writing to the FIFO blocks until the script reads it: a script that is gone → give up after 5 s.
function answerArgv(dir, choice) {
    return ["timeout", "5", "sh", "-c", 'printf "%s\\n" "$1" > "$2/out"', "sh", String(choice), String(dir)];
}

if (typeof module !== "undefined") module.exports = { MAX, items, validDir, pick, answerArgv };

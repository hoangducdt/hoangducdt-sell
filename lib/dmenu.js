const MAX = 5000;

function items(text) {
    return String(text || "").split("\n").map(l => l.replace(/\r$/, "")).filter(l => l.trim() !== "").slice(0, MAX);
}

function validDir(dir, runtime) {
    const d = String(dir || ""), r = String(runtime || "").replace(/\/+$/, "");
    if (!r || d.indexOf("/../") >= 0 || /\/\.\.?$/.test(d)) return false;
    return /^sell-dmenu\.[A-Za-z0-9]+$/.test(d.slice(r.length + 1)) && d.slice(0, r.length + 1) === r + "/";
}

function pick(row, typed) {
    return row !== undefined && row !== null ? String(row) : String(typed || "");
}

function answerArgv(dir, choice) {
    return ["timeout", "5", "sh", "-c", 'printf "%s\\n" "$1" > "$2/out"', "sh", String(choice), String(dir)];
}

if (typeof module !== "undefined") module.exports = { MAX, items, validDir, pick, answerArgv };

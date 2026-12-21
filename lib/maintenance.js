const RUN = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/;

function parse(text) {
    let dot = "", real = "", pkg = "";
    const runs = [];
    for (const line of String(text || "").split("\n")) {
        const [k, v] = line.split("\t");
        if (k === "dot" && v) dot = v;
        else if (k === "real" && v) real = v;
        else if (k === "pkg" && v) pkg = v;
        else if (k === "run" && RUN.test(v || "")) {
            const m = RUN.exec(v);
            runs.push({ id: v, label: `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` });
        }
    }
    runs.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    return { dot, runs, real, pkg };
}

function installKind(m) {
    if (m && m.dot) return "dot";
    return m && (m.pkg || String(m.real || "").startsWith("/usr/")) ? "package" : "git";
}

const HOLD = 'shift; "$@"; echo; printf "%s" "$0"; read -r _';
const _L = (typeof require !== "undefined") ? require("./launcher.js") : null;
function _wrap(f) {
    const w = f || (_L ? _L.terminalArgv : null);
    if (!w) throw new Error("terminalArgv not given");
    return w;
}
function inTerminal(terminal, closeText, argv, termArgv) { return _wrap(termArgv)(terminal || "kitty", ["sh", "-c", HOLD, closeText, "x", ...argv]); }

const lang = l => ["vi", "en", "zh"].includes(l) ? ["--lang", l] : [];

function updateCmd(terminal, dot, closeText, l, termArgv) { return inTerminal(terminal, closeText, [dot + "/install.sh", ...lang(l), "--update"], termArgv); }

function restoreCmd(terminal, dot, run, dry, closeText, l, termArgv) {
    if (!RUN.test(String(run))) throw new Error("not an install run: " + run);
    return inTerminal(terminal, closeText, [dot + "/install.sh", ...lang(l), "--restore", run, ...(dry ? ["--dry-run"] : [])], termArgv);
}

function restartCmd(config, shellDir) {
    return ["niri", "msg", "action", "spawn", "--", "sh", "-c", 'while qs -c "$1" kill >/dev/null 2>&1; do :; done; sleep 1; exec "$2" -c "$1"', "sh", config, shellDir + "/scripts/run.sh"];
}

if (typeof module !== "undefined") module.exports = { parse, installKind, inTerminal, updateCmd, restoreCmd, restartCmd };

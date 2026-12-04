// Settings → About → Bảo trì: the dotfiles installer's update / restore (run in a terminal: they ask
// for the sudo password and print their progress), and restarting the shell.
// The probe (AboutPage) prints "dot<TAB><repo>" (from ~/.local/state/hoangducdt-dot/dot-dir, else
// ~/dotfiles, when it has install.sh) and "run<TAB><id>" for each ~/.dotfiles-backup/<id> holding a
// manifest.tsv. Values reach the commands as arguments ("$1"…), never inside the script text.

const RUN = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/;

function parse(text) {
    let dot = "";
    const runs = [];
    for (const line of String(text || "").split("\n")) {
        const [k, v] = line.split("\t");
        if (k === "dot" && v) dot = v;
        else if (k === "run" && RUN.test(v || "")) {
            const m = RUN.exec(v);
            runs.push({ id: v, label: `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` });
        }
    }
    runs.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    return { dot, runs };
}

// the terminal stays open at the end (the result is read there): "Enter" closes it
const HOLD = 'shift; "$@"; echo; printf "%s" "$0"; read -r _';
function inTerminal(terminal, closeText, argv) { return [terminal || "kitty", "sh", "-c", HOLD, closeText, "x", ...argv]; }

// the installer speaks the shell's language (the terminal's $LANG may be another one)
const lang = l => ["vi", "en", "zh"].includes(l) ? ["--lang", l] : [];

function updateCmd(terminal, dot, closeText, l) { return inTerminal(terminal, closeText, [dot + "/install.sh", ...lang(l), "--update"]); }

function restoreCmd(terminal, dot, run, dry, closeText, l) {
    if (!RUN.test(String(run))) throw new Error("not an install run: " + run);
    return inTerminal(terminal, closeText, [dot + "/install.sh", ...lang(l), "--restore", run, ...(dry ? ["--dry-run"] : [])]);
}

// started by niri: the new shell has the session's environment and outlives this one
// (started again through scripts/run.sh — no GTK in the shell, the icon theme passed: 4.16 M#2;
// every instance killed: `qs kill` stops one at a time)
function restartCmd(config, shellDir) {
    return ["niri", "msg", "action", "spawn", "--", "sh", "-c", 'while qs -c "$1" kill >/dev/null 2>&1; do :; done; sleep 1; exec "$2" -c "$1"', "sh", config, shellDir + "/scripts/run.sh"];
}

if (typeof module !== "undefined") module.exports = { parse, inTerminal, updateCmd, restoreCmd, restartCmd };

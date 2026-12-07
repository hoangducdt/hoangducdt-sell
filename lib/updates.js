// Package updates waiting (system panel tile + a dot on the control button).
// services/Updates.qml runs CHECK and hands its output to parse(): checkupdates (pacman-contrib: a
// temporary copy of the sync db, no root, never touches the real one) and, when there is an AUR
// helper, `<helper> -Qua`. Upgrading opens a terminal (sudo asks there); the shell never runs pacman
// as root itself.

const HELPERS = ["paru", "yay"];

// prints "@helper <name>", the repo list, "@code <checkupdates exit>", then the AUR list and its exit,
// and "@review" when the installer (hoangducdt-dot) was told to build only reviewed AUR packages
// (AUR_REVIEW=yes in its options.env — the line its own aur_review_on reads)
const CHECK = 'h=""; for c in paru yay; do command -v "$c" >/dev/null 2>&1 && { h=$c; break; }; done; '
    + 'echo "@helper $h"; echo "@repo"; checkupdates 2>/dev/null; echo "@code $?"; '
    + 'if [ -n "$h" ]; then echo "@aur"; "$h" -Qua 2>/dev/null; echo "@aurcode $?"; fi; '
    + 'grep -qx "AUR_REVIEW=yes" "${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt-dot/options.env" 2>/dev/null && echo "@review"; true';

const PKG = /^([A-Za-z0-9@._+-]+) (\S+) -> (\S+)/;

function parse(text) {
    const r = { ok: false, helper: "", repo: [], aur: [], count: 0, review: false };
    let part = "", code = null;
    for (const line of String(text || "").split("\n")) {
        if (line.startsWith("@helper")) { const h = line.slice(7).trim(); r.helper = HELPERS.indexOf(h) >= 0 ? h : ""; continue; }
        if (line === "@repo") { part = "repo"; continue; }
        if (line === "@aur") { part = "aur"; continue; }
        if (line === "@review") { r.review = true; part = ""; continue; }
        if (line.startsWith("@code ")) { code = parseInt(line.slice(6), 10); part = ""; continue; }
        if (line.startsWith("@aurcode ")) { const c = parseInt(line.slice(9), 10); if (c !== 0) r.aur = []; part = ""; continue; }
        const m = PKG.exec(line);
        if (m && part) r[part].push({ name: m[1], from: m[2], to: m[3] });
    }
    // checkupdates: 0 = updates listed, 2 = none, anything else = failed (no network, …)
    r.ok = code === 0 || code === 2;
    if (!r.ok) { r.repo = []; r.aur = []; }
    r.count = r.repo.length + r.aur.length;
    return r;
}

// review: AUR_REVIEW=yes (parse) — paru then shows every PKGBUILD before building, whatever paru.conf
// says (--review undoes a SkipReview there; audit 5 R2#10). yay asks "Diffs to show?" by its default.
function upgradeArgv(helper, review) {
    if (HELPERS.indexOf(helper) < 0) return ["sudo", "pacman", "-Syu"];
    return helper === "paru" && review ? ["paru", "-Syu", "--review"] : [helper, "-Syu"];
}

// last: ms of the last check (0 = never) · forced: the panel was opened (check if > 30 min old)
const FORCED_AGE = 30 * 60e3;
function due(last, now, interval, forced) {
    if (!last) return true;
    return now - last >= (forced ? FORCED_AGE : interval);
}

if (typeof module !== "undefined") module.exports = { CHECK, parse, upgradeArgv, due, HELPERS };

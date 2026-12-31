const FIELDS = ["COREDUMP_PID", "COREDUMP_EXE", "COREDUMP_COMM", "COREDUMP_SIGNAL_NAME", "COREDUMP_CGROUP", "COREDUMP_ENVIRON"];
const WATCH_SH = "exec journalctl -f -n0 -q -o json --all --output-fields=" + FIELDS.join(",") +
    ' MESSAGE_ID=fc2e22bc6ee647b6b90729ab34a250b1 COREDUMP_UID="$(id -u)"';
const PERIOD = 3600000;
const INSTALLED = /^\/(usr|opt|app|nix|snap|var\/lib\/(flatpak|snapd))\/|^\/tmp\/\.mount_|\/steamapps\/common\//;
const NESTED = /hoangducdt-nested/;
const SYSTEM = /^[/](system|machine)[.]slice[/]/;
const DOCKER = /[/]docker[-/][0-9a-f]{12,}/;

function _text(v) {
    if (typeof v === "string") return v;
    return Array.isArray(v) ? v.map(c => String.fromCharCode(c & 255)).join("") : null;
}
function _env(v) {
    const t = _text(v);
    if (t === null) return null;
    const get = k => { const m = new RegExp("^" + k + "=(.*)$", "m").exec(t); return m ? m[1] : ""; };
    const steam = get("SteamAppId");
    return { runtime: get("XDG_RUNTIME_DIR"), display: get("WAYLAND_DISPLAY") !== "" || get("DISPLAY") !== "", steam: /^[1-9]\d*$/.test(steam) ? steam : "" };
}

function parseLine(line) {
    let j;
    try { j = JSON.parse(line); } catch (e) { return null; }
    if (!j || !/^\d+$/.test(j.COREDUMP_PID || "")) return null;
    return { pid: Number(j.COREDUMP_PID), exe: (_text(j.COREDUMP_EXE) || "").replace(/ \(deleted\)$/, ""), comm: _text(j.COREDUMP_COMM) || "",
             signal: _text(j.COREDUMP_SIGNAL_NAME) || "", cgroup: _text(j.COREDUMP_CGROUP) || "", env: _env(j.COREDUMP_ENVIRON) };
}

function judge(ev, o) {
    if (!ev || ev.signal === "SIGQUIT" || !INSTALLED.test(ev.exe)) return null;
    if (ev.env && ((ev.env.runtime && ev.env.runtime !== o.runtime) || !ev.env.display)) return null;
    if (NESTED.test(ev.cgroup) && !NESTED.test(o.runtime)) return null;
    if (SYSTEM.test(ev.cgroup) || DOCKER.test(ev.cgroup)) return null;
    const parts = ev.exe.split("/"), base = parts.pop(), dir = parts.pop() || "";
    const steam = ev.env && ev.env.steam ? "steam_app_" + ev.env.steam : "";
    const key = steam || base;
    if ((o.ignore || []).indexOf(key) >= 0) return null;
    const own = /^(bin|sbin|lib|lib64|libexec|usr)$/.test(dir) ? "" : dir;
    return { key, pid: ev.pid, signal: ev.signal, lookups: [steam, base, own].filter((x, i, a) => x && a.indexOf(x) === i) };
}

function add(groups, hit) {
    const was = groups[hit.key];
    return Object.assign({}, groups, { [hit.key]: { hit, count: (was ? was.count : 0) + 1, told: was ? was.told : -1 } });
}
function flush(groups, now) {
    const next = Object.assign({}, groups), notices = [];
    for (const k in groups) {
        const g = groups[k];
        if (!g.count || (g.told >= 0 && now - g.told < PERIOD)) continue;
        notices.push(Object.assign({ count: g.count }, g.hit));
        next[k] = { hit: g.hit, count: 0, told: now };
    }
    return { groups: next, notices };
}

function infoArgv(pid) {
    return /^\d+$/.test(String(pid)) ? ["env", "SYSTEMD_PAGER=less", "SYSTEMD_LESS=RSMK", "coredumpctl", "-1", "info", String(pid)] : null;
}
function addIgnore(list, key) {
    const l = Array.isArray(list) ? list : [];
    return key && l.indexOf(key) < 0 ? l.concat([key]) : l;
}

if (typeof module !== "undefined") module.exports = { WATCH_SH, PERIOD, parseLine, judge, add, flush, infoArgv, addIgnore };

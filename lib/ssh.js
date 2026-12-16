// 6.104: SSH in the launcher ("/ssh …", services/Ssh.qml): hosts from ~/.ssh/config (and the files it
// Includes) and ~/.ssh/known_hosts (hashed entries cannot be read and are left out), opened in the
// terminal; the public keys (~/.ssh/*.pub) to copy. Private keys are never read.
// Plain functions (no .pragma): also loaded by node for the tests.

const MAX = 2000;
// @config <file> / @known <file> / @pub <file> sections; Include: up to 20 lines, 50 files, globs and
// "~/" expanded, relative to ~/.ssh as ssh does
const LIST_SH =
    'd="$HOME/.ssh"\n'
    + 'show() { [ -f "$1" ] || return 0; echo "@config $1"; head -c 1000000 -- "$1"; echo; }\n'
    + 'if [ -f "$d/config" ]; then\n'
    + '  show "$d/config"\n'
    + '  pats=$(sed -n "s/^[[:space:]]*[Ii][Nn][Cc][Ll][Uu][Dd][Ee][[:space:]=][[:space:]]*//p" "$d/config" | head -n 20)\n'
    + '  n=0; set -f\n'
    + '  for p in $pats; do\n'
    + '    case $p in "~/"*) p="$HOME/${p#\\~/}";; /*) ;; *) p="$d/$p";; esac\n'
    + '    set +f; for f in $p; do n=$((n+1)); [ "$n" -le 50 ] && show "$f"; done; set -f\n'
    + '  done; set +f\n'
    + 'fi\n'
    + '[ -f "$d/known_hosts" ] && { echo "@known $d/known_hosts"; head -c 2000000 -- "$d/known_hosts"; echo; }\n'
    + 'for f in "$d"/*.pub; do [ -f "$f" ] && { echo "@pub $f"; head -c 20000 -- "$f" | head -n 1; echo; }; done\n'
    + 'exit 0\n';

// a name ssh takes as the destination: no option-like start, no spaces or shell-odd characters
function _name(s) { return typeof s === "string" && /^[A-Za-z0-9_.%+:\[\]-]+(@[A-Za-z0-9_.%+:\[\]-]+)?$/.test(s) && s.charAt(0) !== "-"; }
function _port(p) { return p === "" || p === undefined || /^[0-9]{1,5}$/.test(String(p)); }

function parse(text) {
    const hosts = [], keys = [], seen = {};
    const add = h => {
        if (!_name(h.name) || seen[h.name] || hosts.length >= MAX) return;
        seen[h.name] = true;
        hosts.push(h);
    };
    let kind = "", file = "", block = [];
    const known = [];
    for (const raw of String(text || "").split("\n")) {
        const line = raw.replace(/\r$/, "");
        const sec = /^@(config|known|pub) (.*)$/.exec(line);
        if (sec) { kind = sec[1]; file = sec[2]; block = []; continue; }
        const t = line.trim();
        if (!t || t.charAt(0) === "#") continue;
        if (kind === "config") {
            const m = /^(\w+)\s*(?:=\s*|\s+)(.*)$/.exec(t);
            if (!m) continue;
            const k = m[1].toLowerCase(), v = m[2].trim().replace(/^"(.*)"$/, "$1");
            if (k === "host") {
                block = v.split(/\s+/).filter(n => n && !/[*?!]/.test(n))
                    .map(n => ({ name: n, host: "", user: "", port: "", from: "config" }));
                block.forEach(add);
            } else if (k === "match") block = [];
            else if (k === "hostname") block.forEach(h => { if (!h.host) h.host = v; });
            else if (k === "user") block.forEach(h => { if (!h.user) h.user = v; });
            else if (k === "port") block.forEach(h => { if (!h.port && _port(v)) h.port = v; });
        } else if (kind === "known") known.push(t);
        else if (kind === "pub") {
            const m = /^((?:ssh|ecdsa|sk)-\S+) (\S+)(?: (.*))?$/.exec(t);
            if (m) keys.push({ file, name: file.split("/").pop().replace(/\.pub$/, ""), type: m[1], comment: (m[3] || "").trim(), line: t });
            kind = "";
        }
    }
    // known_hosts after the config, and not a second time for a config HostName
    for (const h of hosts) if (h.host) seen[h.host] = true;
    for (const t of known) {
        if (t.charAt(0) === "@" || t.startsWith("|")) continue;     // @cert-authority / @revoked, hashed
        for (const n of t.split(/\s+/)[0].split(",")) {
            if (/[*?!]/.test(n)) continue;
            const b = /^\[([^\]]+)\]:([0-9]{1,5})$/.exec(n);
            add(b ? { name: b[1], host: "", user: "", port: b[2], from: "known" } : { name: n, host: "", user: "", port: "", from: "known" });
        }
    }
    return { hosts, keys };
}

// argv for the terminal; a config alias goes as is (ssh reads its own port / user), others with their port
function sshArgv(h) {
    if (!h || !_name(h.name) || !_port(h.port)) return null;
    return ["ssh"].concat(h.from !== "config" && h.port ? ["-p", String(h.port)] : [], ["--", h.name]);
}

// what the user typed: [user@]host[:port], when it can be a destination
function typed(term) {
    const m = /^(?:([A-Za-z0-9_.-]+)@)?([A-Za-z0-9_.-]+)(?::([0-9]{1,5}))?$/.exec(String(term || "").trim());
    if (!m || m[2].charAt(0) === "-" || (m[1] || "").charAt(0) === "-") return null;
    return { name: (m[1] ? m[1] + "@" : "") + m[2], from: "typed", host: m[2], user: m[1] || "", port: m[3] || "" };
}

if (typeof module !== "undefined") module.exports = { MAX, LIST_SH, parse, sshArgv, typed };

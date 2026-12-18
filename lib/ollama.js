// 6.157.2: managing the local Ollama (Settings → Trợ lý AI → "Ollama trên máy", shown only when the
// `ollama` command is there): the service (systemctl, polkit asks), the models downloaded (ollama list /
// pull / rm), the ones loaded in memory (ollama ps / stop), where the models are kept. services/Ollama.qml.

// `ollama list` / `ollama ps`: columns aligned under the header (values hold spaces: "2.0 GB",
// "17 hours ago", "100% GPU") → [{ name, id, size, … }] by the header's column starts
function parseTable(text) {
    const lines = String(text || "").split("\n").filter(l => l.trim());
    if (!lines.length) return [];
    const head = lines[0];
    const cols = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(head))) cols.push({ key: m[0].toLowerCase(), at: m.index });
    if (!cols.length || cols[0].key !== "name") return [];
    return lines.slice(1).map(l => {
        const row = {};
        cols.forEach((c, i) => { row[c.key] = l.slice(c.at, i + 1 < cols.length ? cols[i + 1].at : undefined).trim(); });
        return row;
    }).filter(r => r.name);
}

// a model name as Ollama takes it: [host/][namespace/]name[:tag] — never an option or a path
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*){0,2}(:[A-Za-z0-9][A-Za-z0-9._-]*)?$/;
function validModel(name) { const n = String(name ?? ""); return n.length <= 200 && MODEL_RE.test(n) && n.indexOf("..") < 0; }
function pullArgv(name) { return validModel(name) ? ["ollama", "pull", name] : null; }
function rmArgv(name) { return validModel(name) ? ["ollama", "rm", name] : null; }
function stopArgv(name) { return validModel(name) ? ["ollama", "stop", name] : null; }

// the service: start | stop | enable | disable (systemd asks polkit; the shell's agent shows it)
const UNIT = "ollama.service";
function svcArgv(action) {
    return ["start", "stop", "restart", "enable", "disable"].indexOf(action) >= 0 ? ["systemctl", action, UNIT] : null;
}

// one frame of `ollama pull` (ANSI codes, a spinner, a bar) → { text, percent } (percent -1: none)
function pullStatus(chunk) {
    const plain = String(chunk || "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[\u2800-\u28ff\u2580-\u259f]/g, "");
    const line = plain.split(/[\r\n]/).map(l => l.trim()).filter(l => l).pop() || "";
    const pc = /(\d{1,3})%/.exec(line);
    const size = /([\d.]+\s*[KMGT]?B\s*\/\s*[\d.]+\s*[KMGT]?B)/.exec(line);
    const what = line.replace(/:\s*\d{1,3}%.*$/, "").replace(/\s+/g, " ").trim();
    return { text: size ? what + " · " + size[1].replace(/\s+/g, " ") : what, percent: pc ? Math.min(100, Number(pc[1])) : -1 };
}

// `systemctl show ollama.service -p Environment --value` (KEY=value, a value with spaces quoted whole:
// "OLLAMA_MODELS=/mnt/x y") → { KEY: value }
function parseEnv(text) {
    const out = {};
    const re = /"([^"]*)"|(\S+)/g;
    let m;
    while ((m = re.exec(String(text || "")))) {
        const kv = m[1] !== undefined ? m[1] : m[2], i = kv.indexOf("=");
        if (i > 0) out[kv.slice(0, i)] = kv.slice(i + 1);
    }
    return out;
}
// where the models are: OLLAMA_MODELS, else the package's default (the service's home)
function modelsDir(env) {
    return env.OLLAMA_MODELS || ((env.HOME || "/var/lib/ollama").replace(/\/$/, "") + "/.ollama/models");
}
// "2.0 GB" + "512 MB" … → the total, in the largest unit used
function totalSize(rows) {
    const mult = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };
    let n = 0;
    for (const r of rows || []) {
        const m = /([\d.]+)\s*([KMGT]?B)/.exec(r.size || "");
        if (m) n += Number(m[1]) * mult[m[2]];
    }
    if (!n) return "";
    for (const u of ["TB", "GB", "MB", "KB"]) if (n >= mult[u]) return (n / mult[u]).toFixed(1) + " " + u;
    return n + " B";
}

if (typeof module !== "undefined") module.exports = { parseTable, validModel, pullArgv, rmArgv, stopArgv, UNIT, svcArgv, pullStatus, parseEnv, modelsDir, totalSize };

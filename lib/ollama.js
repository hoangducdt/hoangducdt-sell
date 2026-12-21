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

const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*){0,2}(:[A-Za-z0-9][A-Za-z0-9._-]*)?$/;
function validModel(name) { const n = String(name ?? ""); return n.length <= 200 && MODEL_RE.test(n) && n.indexOf("..") < 0; }
function pullArgv(name) { return validModel(name) ? ["ollama", "pull", name] : null; }
function rmArgv(name) { return validModel(name) ? ["ollama", "rm", name] : null; }
function stopArgv(name) { return validModel(name) ? ["ollama", "stop", name] : null; }

const UNIT = "ollama.service";
function svcArgv(action) {
    return ["start", "stop", "restart", "enable", "disable"].indexOf(action) >= 0 ? ["systemctl", action, UNIT] : null;
}

function pullStatus(chunk) {
    const plain = String(chunk || "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[\u2800-\u28ff\u2580-\u259f]/g, "");
    const line = plain.split(/[\r\n]/).map(l => l.trim()).filter(l => l).pop() || "";
    const pc = /(\d{1,3})%/.exec(line);
    const size = /([\d.]+\s*[KMGT]?B\s*\/\s*[\d.]+\s*[KMGT]?B)/.exec(line);
    const what = line.replace(/:\s*\d{1,3}%.*$/, "").replace(/\s+/g, " ").trim();
    return { text: size ? what + " · " + size[1].replace(/\s+/g, " ") : what, percent: pc ? Math.min(100, Number(pc[1])) : -1 };
}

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
function modelsDir(env) {
    return env.OLLAMA_MODELS || ((env.HOME || "/var/lib/ollama").replace(/\/$/, "") + "/.ollama/models");
}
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

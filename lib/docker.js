// 6.153: the dashboard's Docker tab (docs/6.153-docker-panel.md; services/Docker.qml) — containers (running /
// stopped), start / stop / restart, their logs; images and disk use, pruning the dangling images (asked
// first). One sh script reads everything at once (READ_SH), one section after each marker line.

const MARK = "@@sell-docker@@";
const READ_SH = [
    'if ! command -v docker >/dev/null 2>&1; then echo "' + MARK + ' missing"; exit 0; fi',
    'err=$(docker info --format "{{.ServerVersion}}" 2>&1) || { echo "' + MARK + ' noaccess"; printf "%s\\n" "$err" | tail -n 3; exit 0; }',
    'echo "' + MARK + ' version"; printf "%s\\n" "$err"',
    'echo "' + MARK + ' ps"; docker ps -a --no-trunc --format "{{json .}}" 2>/dev/null',
    'echo "' + MARK + ' images"; docker images --no-trunc --format "{{json .}}" 2>/dev/null',
    'echo "' + MARK + ' dangling"; docker images --filter dangling=true --no-trunc --format "{{json .}}" 2>/dev/null',
    'echo "' + MARK + ' df"; docker system df --format "{{json .}}" 2>/dev/null',
    ':'].join("\n");
function readArgv() { return ["sh", "-c", READ_SH]; }

function _sections(text) {
    const out = {};
    let cur = null;
    for (const line of String(text || "").split("\n")) {
        const m = line.startsWith(MARK + " ") ? line.slice(MARK.length + 1).trim() : null;
        if (m) { cur = m; out[cur] = out[cur] || []; }
        else if (cur && line.trim()) out[cur].push(line);
    }
    return out;
}
function _json(l) { try { const o = JSON.parse(l); return o && typeof o === "object" ? o : null; } catch (e) { return null; } }
const ID_RE = /^(sha256:)?[0-9a-f]{12,64}$/;

// → { state: "missing" | "noaccess" | "ok", reason, version, containers, images, df }
function parse(text) {
    const s = _sections(text);
    if (s.missing) return { state: "missing", reason: "", version: "", containers: [], images: [], df: [] };
    if (s.noaccess) return { state: "noaccess", reason: s.noaccess.join("\n").trim(), version: "", containers: [], images: [], df: [] };
    const containers = (s.ps || []).map(_json).filter(o => o && ID_RE.test(o.ID || "")).map(o => ({
        id: o.ID, short: o.ID.replace(/^sha256:/, "").slice(0, 12), name: String(o.Names || "").split(",")[0],
        image: String(o.Image || ""), state: String(o.State || "").toLowerCase(), status: String(o.Status || ""),
        ports: String(o.Ports || "") }));
    const order = st => st === "running" ? 0 : st === "paused" || st === "restarting" ? 1 : 2;
    containers.sort((a, b) => order(a.state) - order(b.state) || a.name.localeCompare(b.name));
    // (the dangling images are read on their own: `docker images` may hide them)
    const seen = new Set();
    const images = (s.images || []).concat(s.dangling || []).map(_json).filter(o => o && !seen.has(o.ID) && seen.add(o.ID)).filter(o => o && ID_RE.test(o.ID || "")).map(o => ({
        id: o.ID, short: o.ID.replace(/^sha256:/, "").slice(0, 12),
        repo: String(o.Repository || ""), tag: String(o.Tag || ""), size: String(o.Size || ""), created: String(o.CreatedSince || ""),
        dangling: o.Repository === "<none>" || o.Tag === "<none>" }));
    const df = (s.df || []).map(_json).filter(Boolean).map(o => ({
        type: String(o.Type || ""), total: Number(o.TotalCount) || 0, active: Number(o.Active) || 0,
        size: String(o.Size || ""), reclaimable: String(o.Reclaimable || "").replace(/\s*\(.*\)$/, "") }));
    return { state: "ok", reason: "", version: (s.version || [""])[0].trim(), containers, images, df };
}

// what a container's buttons run (null for anything else)
const ACTIONS = ["start", "stop", "restart"];
function actionArgv(action, id) {
    if (ACTIONS.indexOf(action) < 0 || !ID_RE.test(String(id || ""))) return null;
    return ["docker", action, id];
}
function logsArgv(id, lines) {
    if (!ID_RE.test(String(id || ""))) return null;
    const n = Math.max(10, Math.min(2000, Math.round(Number(lines) || 200)));
    return ["docker", "logs", "--tail", String(n), "--timestamps", id];
}
// only the dangling images (no name), never ones a container uses
function pruneArgv() { return ["docker", "image", "prune", "-f"]; }
function danglingCount(images) { return (images || []).filter(i => i.dangling).length; }

if (typeof module !== "undefined") module.exports = { MARK, READ_SH, readArgv, parse, ACTIONS, actionArgv, logsArgv, pruneArgv, danglingCount };

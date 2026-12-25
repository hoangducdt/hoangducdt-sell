const MARK = "@@sell-docker@@";
const _tpl = o => "{" + Object.keys(o).map(k => '"' + k + '":{{json ' + o[k] + "}}").join(",") + "}";
const PS_FORMAT = _tpl({ id: ".ID", name: ".Names", image: ".Image", state: ".State", status: ".Status", ports: ".Ports",
    project: '(.Label "com.docker.compose.project")', service: '(.Label "com.docker.compose.service")' });
const INSPECT_FORMAT = _tpl({ id: ".Id", imageId: ".Image", restart: ".HostConfig.RestartPolicy.Name", mem: ".HostConfig.Memory",
    nano: ".HostConfig.NanoCpus", restarts: ".RestartCount", oom: ".State.OOMKilled", mounts: ".Mounts" });
const READ_SH = [
    'if ! command -v docker >/dev/null 2>&1; then echo "' + MARK + ' missing"; exit 0; fi',
    'if [ "$(systemctl is-active docker.service 2>/dev/null)" != active ] && [ "$(systemctl is-active docker.socket 2>/dev/null)" = active ]; then echo "' + MARK + ' noaccess"; exit 0; fi',
    'err=$(docker info --format "{{.ServerVersion}} {{.MemTotal}} {{.NCPU}}" 2>&1) || { echo "' + MARK + ' noaccess"; printf "%s\\n" "$err" | tail -n 3; exit 0; }',
    'echo "' + MARK + ' version"; printf "%s\\n" "$err"',
    'all=$(docker ps -a --no-trunc --format "$1" 2>/dev/null)',
    'echo "' + MARK + ' ps"; printf "%s\\n" "$all"',
    'ids=$(printf "%s\\n" "$all" | sed -n \'s/^{"id":"\\([0-9a-f]*\\)".*/\\1/p\')',
    'echo "' + MARK + ' inspect"; [ -z "$ids" ] || printf "%s\\n" "$ids" | xargs docker inspect --format "$2" 2>/dev/null',
    ':'].join("\n");
const STORE_SH = [
    'command -v docker >/dev/null 2>&1 || exit 0',
    'echo "' + MARK + ' images"; docker images --no-trunc --format "{{json .}}" 2>/dev/null',
    'echo "' + MARK + ' dangling"; docker images --filter dangling=true --no-trunc --format "{{json .}}" 2>/dev/null',
    'if [ "$1" != volumes ]; then echo "' + MARK + ' df"; docker system df --format "{{json .}}" 2>/dev/null; else',
    'echo "' + MARK + ' volumes"; docker system df -v --format "{{range .Volumes}}{{json .}}{{println}}{{end}}" 2>/dev/null; fi',
    'echo "' + MARK + ' networks"; docker network ls --no-trunc --format "{{json .}}" 2>/dev/null',
    'echo "' + MARK + ' idle"; docker network ls --no-trunc -q --filter dangling=true 2>/dev/null',
    ':'].join("\n");
function readArgv() { return ["sh", "-c", READ_SH, "sh", PS_FORMAT, INSPECT_FORMAT]; }
function storeArgv(volumes) { return ["sh", "-c", STORE_SH, "sh", volumes ? "volumes" : "df"]; }
function statsArgv() { return ["docker", "stats", "--no-stream", "--no-trunc", "--format", "{{json .}}"]; }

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
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,254}$/;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9._/:@-]{0,254}$/;
const _short = id => String(id).replace(/^sha256:/, "").slice(0, 12);

function healthOf(status) {
    const m = /\((healthy|unhealthy|health: starting)\)/.exec(String(status || ""));
    return !m ? "" : m[1] === "health: starting" ? "starting" : m[1];
}
const NOT_WEB = [21, 22, 25, 53, 110, 143, 389, 465, 587, 636, 993, 995, 1433, 1521, 1883, 3306, 3389, 5432, 5672, 6379, 9092, 11211, 27017];
function webPorts(ports) {
    const out = [], seen = {};
    for (const p of String(ports || "").split(",")) {
        const m = /^\s*(.*):(\d+)(?:-\d+)?->(\d+)(?:-\d+)?\/tcp\s*$/.exec(p);
        if (!m || seen[m[2]] || NOT_WEB.indexOf(Number(m[3])) >= 0) continue;
        seen[m[2]] = true;
        const any = ["0.0.0.0", "[::]", "::", "127.0.0.1", "[::1]"].indexOf(m[1]) >= 0;
        out.push({ port: Number(m[2]), url: (m[3] === "443" || m[3] === "8443" ? "https" : "http") + "://" + (any ? "localhost" : m[1]) + ":" + m[2] });
    }
    return out;
}

function parse(text) {
    const s = _sections(text);
    const none = { reason: "", version: "", mem: 0, cpus: 0, containers: [] };
    if (s.missing) return Object.assign(none, { state: "missing" });
    if (s.noaccess) return Object.assign(none, { state: "noaccess", reason: s.noaccess.filter(l => !/^\s*0 0\s*$/.test(l)).join("\n").trim() });
    if (!s.version) return Object.assign(none, { state: "" });
    const v = (s.version[0] || "").trim().split(" ");
    const mem = Number(v[1]) || 0, cpus = Number(v[2]) || 0;
    const more = {};
    for (const o of (s.inspect || []).map(_json)) if (o) more[o.id] = o;
    const containers = (s.ps || []).map(_json).filter(o => o && ID_RE.test(o.id || "")).map(o => {
        const x = more[o.id] || {}, cpu = (Number(x.nano) || 0) / 1e9, limit = Number(x.mem) || 0;
        return { id: o.id, short: _short(o.id), name: String(o.name || "").split(",")[0],
            image: String(o.image || ""), imageId: String(x.imageId || ""), state: String(o.state || "").toLowerCase(), status: String(o.status || ""),
            health: healthOf(o.status), ports: String(o.ports || ""), web: webPorts(o.ports),
            project: String(o.project || ""), service: String(o.service || ""), restart: String(x.restart || "no"), restarts: Number(x.restarts) || 0,
            oom: x.oom === true && !/^(running|paused)$/i.test(String(o.state)), mem: mem && limit >= mem ? 0 : limit, cpus: cpus && cpu >= cpus ? 0 : cpu,
            mounts: (Array.isArray(x.mounts) ? x.mounts : []).map(m => ({ from: String(m.Type === "volume" ? m.Name : m.Source || ""), to: String(m.Destination || ""), volume: m.Type === "volume" })) };
    });
    const order = st => st === "running" ? 0 : st === "paused" || st === "restarting" ? 1 : 2;
    containers.sort((a, b) => order(a.state) - order(b.state) || a.name.localeCompare(b.name));
    return { state: "ok", reason: "", version: v[0], mem, cpus, containers };
}

const FIXED_NETWORKS = ["bridge", "host", "none"];
function parseStore(text, before) {
    const s = _sections(text);
    const seen = new Set();
    const images = (s.images || []).concat(s.dangling || []).map(_json).filter(o => o && ID_RE.test(o.ID || "")).map(o => ({
        id: o.ID, short: _short(o.ID), repo: String(o.Repository || ""), tag: String(o.Tag || ""), size: String(o.Size || ""), created: String(o.CreatedSince || ""),
        dangling: o.Repository === "<none>" || o.Tag === "<none>" })).filter(i => {
        i.ref = i.dangling ? i.id : i.repo + ":" + i.tag;
        return !seen.has(i.ref) && seen.add(i.ref);
    });
    const df = (s.df || []).map(_json).filter(Boolean).map(o => ({
        type: String(o.Type || ""), total: Number(o.TotalCount) || 0, active: Number(o.Active) || 0,
        size: String(o.Size || ""), reclaimable: String(o.Reclaimable || "").replace(/\s*\(.*\)$/, "") }));
    const volumes = (s.volumes || []).map(_json).filter(o => o && NAME_RE.test(o.Name || "")).map(o => ({
        name: o.Name, size: String(o.Size || ""), used: Number(o.Links) > 0, driver: String(o.Driver || "") })).sort((a, b) => a.name.localeCompare(b.name));
    const idle = new Set((s.idle || []).map(l => l.trim()));
    const networks = (s.networks || []).map(_json).filter(o => o && ID_RE.test(o.ID || "")).map(o => ({
        id: o.ID, name: String(o.Name || ""), driver: String(o.Driver || ""), internal: String(o.Internal) === "true",
        fixed: FIXED_NETWORKS.indexOf(o.Name) >= 0, used: !idle.has(o.ID) })).sort((a, b) => a.name.localeCompare(b.name));
    return { images, df: before && !s.df ? before.df : df, volumes: before && !s.volumes ? before.volumes : volumes, networks };
}

function parseStats(text) {
    const out = {};
    for (const o of String(text || "").split("\n").map(_json)) {
        if (!o || !ID_RE.test(o.ID || "")) continue;
        out[o.ID] = { cpu: parseFloat(o.CPUPerc) || 0, mem: parseFloat(o.MemPerc) || 0, used: String(o.MemUsage || "").split(" / ")[0], net: String(o.NetIO || ""), disk: String(o.BlockIO || "") };
    }
    return out;
}

const ACTIONS = ["start", "stop", "restart", "pause", "unpause", "rm"];
function actionArgv(action, id) {
    if (ACTIONS.indexOf(action) < 0 || !ID_RE.test(String(id || ""))) return null;
    return ["docker", action, id];
}
const RESTARTS = ["no", "on-failure", "unless-stopped", "always"];
function restartArgv(id, policy) {
    if (RESTARTS.indexOf(policy) < 0 || !ID_RE.test(String(id || ""))) return null;
    return ["docker", "update", "--restart", policy, id];
}
function memArgv(id, bytes, host) {
    const n = Math.round(Number(bytes) || Number(host) || 0);
    if (n < 6 * 1048576 || !ID_RE.test(String(id || ""))) return null;
    return ["docker", "update", "--memory", String(n), "--memory-swap", String(n * 2), id];
}
function cpuArgv(id, cpus, host) {
    const n = Number(cpus) || Number(host) || 0;
    if (!(n >= 0.01) || !ID_RE.test(String(id || ""))) return null;
    return ["docker", "update", "--cpus", String(n), id];
}
function _choices(list, host, now) {
    const out = [0].concat(list.filter(v => !host || v < host));
    if (now && out.indexOf(now) < 0) out.push(now);
    return out.sort((a, b) => a - b);
}
function memChoices(host, now) { return _choices([0.25, 0.5, 1, 2, 4, 8, 16].map(g => g * 1073741824), host, now); }
function cpuChoices(host, now) { return _choices([0.5, 1, 2, 4, 8], host, now); }
function memText(b) { return b >= 1073741824 ? String(Math.round(b / 107374182.4) / 10) + " GB" : Math.round(b / 1048576) + " MB"; }

function logsArgv(id, lines) {
    if (!ID_RE.test(String(id || ""))) return null;
    const n = Math.max(10, Math.min(2000, Math.round(Number(lines) || 200)));
    return ["sh", "-c", 'exec "$@" 2>&1', "sh", "docker", "logs", "--follow", "--tail", String(n), "--timestamps", id];
}
const LOG_KEEP = 1000;
function logPush(lines, add) { const a = lines.concat(add); return a.length > LOG_KEEP ? a.slice(a.length - LOG_KEEP) : a; }
function logBatch(lines, raw, line) { return logPush(lines, raw.slice(-LOG_KEEP).map(line || logLine)); }
const _two = n => (n < 10 ? "0" : "") + n;
function logLine(l) {
    const t = String(l).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[\x00-\x08\x0b-\x1f]/g, "");
    const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?(Z|[+-]\d\d:\d\d)\s?(.*)$/.exec(t);
    if (!m) return t;
    const d = new Date(m[1] + m[2]);
    return _two(d.getHours()) + ":" + _two(d.getMinutes()) + ":" + _two(d.getSeconds()) + "  " + m[3];
}
function shellArgv(id) {
    if (!ID_RE.test(String(id || ""))) return null;
    return ["docker", "exec", "-it", id, "sh", "-c", "if command -v bash >/dev/null 2>&1; then exec bash; else exec sh; fi"];
}

function cleanRef(text) {
    const r = String(text || "").trim().replace(/^docker\s+pull\s+/, "");
    return REF_RE.test(r) ? r : "";
}
function pullArgv(ref) { const r = cleanRef(ref); return r ? ["docker", "pull", r] : null; }
function pullStep(st, line) {
    const m = /^([0-9a-f]{12}): (.*)$/.exec(String(line).trim());
    if (!m) return st;
    const layers = Object.assign({}, st.layers);
    layers[m[1]] = /^(Pull complete|Already exists)/.test(m[2]);
    const k = Object.keys(layers);
    return { layers, done: k.filter(i => layers[i]).length, total: k.length };
}
function imageRmArgv(ref) { return REF_RE.test(String(ref || "")) ? ["docker", "image", "rm", ref] : null; }
function layersArgv(id) { return ID_RE.test(String(id || "")) ? ["docker", "history", "--no-trunc", "--format", "{{json .}}", id] : null; }
function parseLayers(text) {
    return String(text || "").split("\n").map(_json).filter(Boolean).map(o => ({
        size: String(o.Size || ""), empty: String(o.Size) === "0B", by: String(o.CreatedBy || "").replace(/^\/bin\/sh -c (#\(nop\)\s*)?/, "").replace(/\s+/g, " ").trim() }));
}
function volumeRmArgv(name) { return NAME_RE.test(String(name || "")) ? ["docker", "volume", "rm", name] : null; }
function networkRmArgv(id) { return ID_RE.test(String(id || "")) ? ["docker", "network", "rm", id] : null; }
const PRUNES = { images: ["image", "prune", "-f"], cache: ["builder", "prune", "-f"], networks: ["network", "prune", "-f"] };
function pruneArgv(what) { return PRUNES[what] ? ["docker"].concat(PRUNES[what]) : null; }
function errorText(text) {
    const l = String(text || "").split("\n").map(x => x.trim()).filter(Boolean);
    return (l.filter(x => /^Error|^error/.test(x)).pop() || l.pop() || "").replace(/^Error response from daemon: /, "");
}

if (typeof module !== "undefined") module.exports = { MARK, READ_SH, STORE_SH, readArgv, storeArgv, statsArgv, healthOf, webPorts, parse, parseStore, parseStats,
    ACTIONS, actionArgv, RESTARTS, restartArgv, memArgv, cpuArgv, memChoices, cpuChoices, memText, logsArgv, LOG_KEEP, logPush, logBatch, logLine, shellArgv,
    cleanRef, pullArgv, pullStep, imageRmArgv, layersArgv, parseLayers, volumeRmArgv, networkRmArgv, pruneArgv, errorText };

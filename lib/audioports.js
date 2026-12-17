// 6.55: the port of each output (speakers / headphones / line out…) — `pactl -f json list sinks`.
// Only outputs with a real choice are listed (2+ ports not reported unplugged).

function outputs(json) {
    let list;
    try { list = JSON.parse(json || ""); } catch (e) { return []; }
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const s of list) {
        if (!s || typeof s !== "object") continue;
        const ports = (s.ports || []).filter(p => p && p.name && p.availability !== "not available")
            .map(p => ({ name: p.name, label: p.description || p.name }));
        if (ports.length < 2) continue;
        out.push({ sink: s.name, label: s.description || s.name, active: s.active_port || "", ports });
    }
    return out;
}

function setArgv(sink, port) { return ["pactl", "set-sink-port", sink, port]; }
function listArgv() { return ["pactl", "-f", "json", "list", "sinks"]; }

// 6.55.1: per-app output. pactl names each app stream (sink-input) by its own index and the
// sink by number; the Pipewire node (what the page lists) is matched through "object.id".
function parse(json) {
    try { const v = JSON.parse(json || ""); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}

function sinks(json) {
    const out = parse(json).filter(s => s && s.name).map(s => ({ name: s.name, label: s.description || s.name }));
    return out.length >= 2 ? out : [];
}

function routes(sinksJson, inputsJson) {
    const byIndex = {};
    for (const s of parse(sinksJson)) if (s && s.name) byIndex[s.index] = s.name;
    const out = {};
    for (const i of parse(inputsJson)) {
        const node = i && i.properties && i.properties["object.id"];
        if (node === undefined || node === null || !(i.sink in byIndex)) continue;
        out[String(node)] = { input: i.index, sink: byIndex[i.sink] };
    }
    return out;
}

function inputsArgv() { return ["pactl", "-f", "json", "list", "sink-inputs"]; }
function moveArgv(input, sink) { return ["pactl", "move-sink-input", String(input), sink]; }

if (typeof module !== "undefined") module.exports = { outputs, setArgv, listArgv, sinks, routes, inputsArgv, moveArgv };

// 6.55: the port of each output (speakers / headphones / line out…) — `pactl -f json list sinks`.
// Only outputs with a real choice are listed (2+ ports not reported unplugged).

function outputs(json) {
    let list;
    try { list = JSON.parse(json || ""); } catch (e) { return []; }
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const s of list) {
        const ports = (s.ports || []).filter(p => p && p.name && p.availability !== "not available")
            .map(p => ({ name: p.name, label: p.description || p.name }));
        if (ports.length < 2) continue;
        out.push({ sink: s.name, label: s.description || s.name, active: s.active_port || "", ports });
    }
    return out;
}

function setArgv(sink, port) { return ["pactl", "set-sink-port", sink, port]; }
function listArgv() { return ["pactl", "-f", "json", "list", "sinks"]; }

if (typeof module !== "undefined") module.exports = { outputs, setArgv, listArgv };

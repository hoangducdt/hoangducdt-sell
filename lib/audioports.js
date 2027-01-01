const PASSTHROUGH_FORMATS = [
    { id: "ac3-iec61937", label: "AC3" },
    { id: "eac3-iec61937", label: "E-AC3" },
    { id: "mpeg-iec61937", label: "MPEG" },
    { id: "dts-iec61937", label: "DTS" },
    { id: "mpeg2-aac-iec61937", label: "AAC" }
];

const CHANNEL_LABELS = {
    "front-left": "Trái trước",
    "front-right": "Phải trước",
    "front-center": "Giữa trước",
    "lfe": "Siêu trầm (LFE)",
    "rear-left": "Trái sau",
    "rear-right": "Phải sau",
    "rear-center": "Giữa sau",
    "side-left": "Trái bên",
    "side-right": "Phải bên",
    "mono": "Mono"
};

const HIDDEN_REC = /^(pavucontrol|quickshell|qs)$/i;

function clampPct(v) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(150, n));
}

function parse(json) {
    try { const v = JSON.parse(json || ""); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}

function parseChannels(vol) {
    if (!vol || typeof vol !== "object") return [];
    const out = [];
    for (const k of Object.keys(vol)) {
        const c = vol[k];
        if (!c || typeof c !== "object") continue;
        let pct = NaN;
        if (typeof c.value_percent === "string") pct = parseInt(c.value_percent, 10);
        if (!Number.isFinite(pct) && typeof c.value === "number") pct = Math.round(c.value / 65536 * 100);
        if (!Number.isFinite(pct)) pct = 0;
        out.push({ name: k, label: CHANNEL_LABELS[k] || k, pct: clampPct(pct) });
    }
    return out;
}

function parseFormats(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const f of list) {
        if (typeof f === "string" && f) out.push(f.split(",")[0].trim());
        else if (f && typeof f === "object") {
            const k = Object.keys(f)[0];
            if (k) out.push(k);
        }
    }
    return out;
}

function isDigitalSink(s) {
    if (!s || typeof s !== "object") return false;
    const fmts = parseFormats(s.formats);
    if (fmts.some(f => f !== "pcm")) return true;
    const hay = String(s.name || "") + " " + String(s.active_port || "") + " " + String(s.description || "");
    return /hdmi|iec958|spdif|displayport|digital/i.test(hay);
}

function outputs(json) {
    const out = [];
    for (const s of parse(json)) {
        if (!s || typeof s !== "object" || !s.name) continue;
        const ports = (s.ports || []).filter(p => p && p.name && p.availability !== "not available")
            .map(p => ({ name: p.name, label: p.description || p.name }));
        if (ports.length < 2) continue;
        out.push({ sink: s.name, label: s.description || s.name, active: s.active_port || "", ports });
    }
    return out;
}

function setArgv(sink, port) { return ["pactl", "set-sink-port", sink, port]; }
function listArgv() { return ["pactl", "-f", "json", "list", "sinks"]; }

function sinks(json) {
    const out = parse(json).filter(s => s && s.name).map(s => ({ name: s.name, label: s.description || s.name, serial: _serial(s) }));
    return out.length >= 2 ? out : [];
}

function sinkDetails(json) {
    const out = [];
    for (const s of parse(json)) {
        if (!s || typeof s !== "object" || !s.name) continue;
        const formats = parseFormats(s.formats);
        out.push({
            index: Number(s.index),
            name: s.name,
            label: s.description || s.name,
            monitor: s.monitor_source || (s.name + ".monitor"),
            mute: Boolean(s.mute),
            channels: parseChannels(s.volume),
            formats,
            digital: isDigitalSink(s)
        });
    }
    return out;
}

function setSinkVolumeArgv(sink, pcts) {
    const list = Array.isArray(pcts) ? pcts : [pcts];
    return ["pactl", "set-sink-volume", String(sink)].concat(list.map(p => clampPct(p) + "%"));
}

function setSinkMuteArgv(sink, mute) {
    return ["pactl", "set-sink-mute", String(sink), mute ? "1" : "0"];
}

const EVENT_SOUND_KEY = "restore.stream.Output/Audio.media.role:Notification";
const EVENT_SOUND_STATE = "Output/Audio:media.role:Notification=";

function eventSoundArgv(stateHome) { return ["cat", stateHome + "/wireplumber/stream-properties"]; }

function parseEventSound(text) {
    const none = { pct: 100, mute: false, channels: ["MONO"] };
    const line = String(text || "").split("\n").find(l => l.indexOf(EVENT_SOUND_STATE) === 0);
    if (!line) return none;
    let v;
    try { v = JSON.parse(line.slice(EVENT_SOUND_STATE.length)); } catch (e) { return none; }
    const linear = Number(v.volume);
    return {
        pct: Number.isFinite(linear) && linear >= 0 ? Math.round(Math.cbrt(linear) * 100) : 100,
        mute: v.mute === true,
        channels: Array.isArray(v.channelMap) && v.channelMap.length ? v.channelMap.map(String) : none.channels
    };
}

function setEventSoundArgv(pct, mute, channels) {
    const map = channels && channels.length ? channels : ["MONO"];
    const linear = Math.pow(Math.min(150, Math.max(0, Number(pct) || 0)) / 100, 3);
    const value = { volume: linear, mute: !!mute, channels: map, volumes: map.map(() => linear) };
    return ["pw-metadata", "-n", "route-settings", "0", EVENT_SOUND_KEY, JSON.stringify(value), "Spa:String:JSON"];
}

function subscribeArgv() { return ["pactl", "subscribe"]; }

function isAudioEvent(line) {
    return /^Event '(new|remove|change)' on (sink|source|sink-input|source-output|card|server) #/.test(String(line || ""));
}

function loudestPct(channels) {
    return Math.max(0, ...(channels || []).map(c => Number(c.pct) || 0));
}

function setSinkFormatsArgv(sinkIndex, enabled) {
    const allowed = new Set(PASSTHROUGH_FORMATS.map(f => f.id));
    const chosen = (Array.isArray(enabled) ? enabled : []).filter(f => allowed.has(f));
    const uniq = ["pcm"].concat([...new Set(chosen)]);
    return ["sh", "-c", 'pactl set-sink-formats "$1" "$2" && sleep 0.4 && pactl set-sink-formats "$1" "$2" && sleep 0.4', "sh", String(sinkIndex), uniq.join("; ")];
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

function routeDetails(sinksJson, inputsJson) {
    const byIndex = {};
    for (const s of parse(sinksJson)) if (s && s.name) byIndex[s.index] = s.name;
    const out = {};
    for (const i of parse(inputsJson)) {
        const node = i && i.properties && i.properties["object.id"];
        if (node === undefined || node === null || !(i.sink in byIndex)) continue;
        out[String(node)] = {
            input: i.index,
            pin: _pinned(i.properties),
            sink: byIndex[i.sink],
            channels: parseChannels(i.volume),
            mute: Boolean(i.mute)
        };
    }
    return out;
}

function inputsArgv() { return ["pactl", "-f", "json", "list", "sink-inputs"]; }
function _pinned(p) { return p && p["target.object"] !== undefined && p["object.id"] !== undefined ? String(p["object.id"]) : ""; }
function _serial(d) { return d && d.properties && d.properties["object.serial"] !== undefined ? String(d.properties["object.serial"]) : ""; }
function _move(verb, stream, target, pin, serial) {
    const argv = ["pactl", verb, String(stream), String(target)];
    return pin && serial ? ["sh", "-c", 'pactl "$1" "$2" "$3" && pw-metadata "$4" target.object "$5" Spa:Id > /dev/null', "sh", ...argv.slice(1), pin, serial] : argv;
}
function moveArgv(input, sink, pin, serial) { return _move("move-sink-input", input, sink, pin, serial); }
function setSinkInputVolumeArgv(input, pcts) {
    const list = Array.isArray(pcts) ? pcts : [pcts];
    return ["pactl", "set-sink-input-volume", String(input)].concat(list.map(p => clampPct(p) + "%"));
}

function sourcesArgv() { return ["pactl", "-f", "json", "list", "sources"]; }

function inputPorts(sourcesJson) {
    const out = [];
    for (const s of parse(sourcesJson)) {
        if (!s || typeof s !== "object" || !s.name) continue;
        if (s.monitor_of_sink != null || /\.monitor$/.test(s.name)) continue;
        const ports = (s.ports || []).filter(p => p && p.name && p.availability !== "not available")
            .map(p => ({ name: p.name, label: p.description || p.name }));
        if (ports.length < 2) continue;
        out.push({ source: s.name, label: s.description || s.name, active: s.active_port || "", ports });
    }
    return out;
}

function setSourcePortArgv(source, port) { return ["pactl", "set-source-port", String(source), String(port)]; }

function sourceDetails(sourcesJson) {
    const out = [];
    for (const s of parse(sourcesJson)) {
        if (!s || typeof s !== "object" || !s.name) continue;
        const isMonitor = s.monitor_of_sink != null || /\.monitor$/.test(s.name);
        out.push({
            index: Number(s.index),
            name: s.name,
            label: s.description || s.name,
            isMonitor,
            serial: _serial(s),
            mute: Boolean(s.mute),
            channels: parseChannels(s.volume)
        });
    }
    return out;
}

function setSourceVolumeArgv(source, pcts) {
    const list = Array.isArray(pcts) ? pcts : [pcts];
    return ["pactl", "set-source-volume", String(source)].concat(list.map(p => clampPct(p) + "%"));
}

function setSourceMuteArgv(source, mute) {
    return ["pactl", "set-source-mute", String(source), mute ? "1" : "0"];
}

function sourceOutputsArgv() { return ["pactl", "-f", "json", "list", "source-outputs"]; }

function recordings(sourcesJson, outputsJson) {
    const byIndex = {};
    for (const s of parse(sourcesJson)) {
        if (s && s.name) byIndex[s.index] = { name: s.name, label: s.description || s.name };
    }
    const out = [];
    for (const o of parse(outputsJson)) {
        if (!o || typeof o !== "object") continue;
        const p = o.properties || {};
        const app = String(p["application.name"] || "");
        const bin = String(p["application.process.binary"] || "").replace(/^.*\//, "");
        const media = String(p["media.name"] || "");
        if (HIDDEN_REC.test(app) || HIDDEN_REC.test(bin) || app === "sell-meter" && /^(parec|pacat)$/.test(bin) && media === "Peak detect") continue;
        const src = byIndex[o.source] || { name: "", label: "" };
        const channels = parseChannels(o.volume);
        const vol = channels.length ? Math.max(...channels.map(c => c.pct)) : 100;
        const name = app || bin || media || ("Stream #" + o.index);
        out.push({
            index: Number(o.index),
            pin: _pinned(p),
            nodeId: p["object.id"] !== undefined ? String(p["object.id"]) : "",
            name,
            media: media && media !== name ? media : "",
            source: src.name,
            sourceLabel: src.label,
            mute: Boolean(o.mute),
            volume: vol,
            channels
        });
    }
    return out;
}

function moveSourceOutputArgv(output, source, pin, serial) {
    return _move("move-source-output", output, source, pin, serial);
}

function balanced(channels, pct) {
    const l = (channels || []).map(c => c.pct), top = Math.max(0, ...l);
    return l.length ? l.map(x => top > 0 ? x * pct / top : pct) : [pct];
}

function setSourceOutputVolumeArgv(output, pcts) {
    const list = Array.isArray(pcts) ? pcts : [pcts];
    return ["pactl", "set-source-output-volume", String(output)].concat(list.map(p => clampPct(p) + "%"));
}

function setSourceOutputMuteArgv(output, mute) {
    return ["pactl", "set-source-output-mute", String(output), mute ? "1" : "0"];
}

function cardsArgv() { return ["pactl", "-f", "json", "list", "cards"]; }

function parseLatencyMs(v) {
    if (typeof v === "number") return Number.isFinite(v) ? Math.round(v / 1000) : 0;
    const s = String(v || "").trim();
    const m = /^(-?\d+(?:\.\d+)?)\s*(usec|us|msec|ms)?$/i.exec(s);
    if (!m) return 0;
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n)) return 0;
    const unit = (m[2] || "usec").toLowerCase();
    return Math.round(unit === "ms" || unit === "msec" ? n : n / 1000);
}

function createQueue() { return { order: [], map: {} }; }

function enqueueCmd(q, key, argv) {
    if (!q || !key || !Array.isArray(argv) || !argv.length) return;
    if (!(key in q.map)) q.order.push(key);
    q.map[key] = argv;
}

function nextCmd(q) {
    if (!q || !q.order.length) return null;
    const k = q.order.shift();
    const argv = q.map[k];
    delete q.map[k];
    return argv || null;
}

function cards(cardsJson) {
    const out = [];
    for (const c of parse(cardsJson)) {
        if (!c || typeof c !== "object" || !c.name) continue;
        const props = c.properties || {};
        const label = props["device.description"] || props["alsa.card_name"] || c.name;
        const profiles = [];
        if (c.profiles && typeof c.profiles === "object") {
            for (const name of Object.keys(c.profiles)) {
                const pr = c.profiles[name];
                if (!pr || typeof pr !== "object") continue;
                const available = pr.available !== false && pr.available !== "no";
                profiles.push({
                    name,
                    label: pr.description || name,
                    available,
                    priority: Number(pr.priority) || 0
                });
            }
            profiles.sort((a, b) => Number(b.available) - Number(a.available) || b.priority - a.priority);
        }
        const ports = [];
        if (c.ports && typeof c.ports === "object") {
            for (const name of Object.keys(c.ports)) {
                const pt = c.ports[name];
                if (!pt || typeof pt !== "object" || pt.availability === "not available") continue;
                if (Array.isArray(pt.profiles) && !pt.profiles.includes(c.active_profile)) continue;
                ports.push({
                    name,
                    label: pt.description || name,
                    direction: pt.type || pt.direction || "",
                    latencyMs: parseLatencyMs(pt.latency_offset)
                });
            }
        }
        out.push({
            index: Number(c.index),
            name: c.name,
            label,
            activeProfile: c.active_profile || "",
            profiles,
            ports
        });
    }
    return out;
}

function setCardProfileArgv(card, profile) {
    return ["pactl", "set-card-profile", String(card), String(profile)];
}

function setLatencyOffsetArgv(card, port, ms) {
    const n = Math.round(Number(ms));
    const clamped = Number.isFinite(n) ? Math.max(-500, Math.min(500, n)) : 0;
    return ["pactl", "set-port-latency-offset", String(card), String(port), String(clamped * 1000)];
}

const SNAP_MARKS = ["#sinks", "#sources", "#inputs", "#outputs", "#cards"];

function snapshotArgv() {
    const script = [
        'printf "#sinks\\n"; pactl -f json list sinks 2>/dev/null || printf "[]"',
        'printf "\\n#sources\\n"; pactl -f json list sources 2>/dev/null || printf "[]"',
        'printf "\\n#inputs\\n"; pactl -f json list sink-inputs 2>/dev/null || printf "[]"',
        'printf "\\n#outputs\\n"; pactl -f json list source-outputs 2>/dev/null || printf "[]"',
        'printf "\\n#cards\\n"; pactl -f json list cards 2>/dev/null || printf "[]"'
    ].join("; ");
    return ["sh", "-c", script];
}

function parseSnapshot(text) {
    const s = String(text || "");
    const out = { sinks: "[]", sources: "[]", inputs: "[]", outputs: "[]", cards: "[]" };
    const keys = ["sinks", "sources", "inputs", "outputs", "cards"];
    for (let i = 0; i < SNAP_MARKS.length; i++) {
        const mark = SNAP_MARKS[i] + "\n";
        const start = s.indexOf(mark);
        if (start < 0) continue;
        const from = start + mark.length;
        const next = i + 1 < SNAP_MARKS.length ? s.indexOf("\n" + SNAP_MARKS[i + 1] + "\n", from) : -1;
        out[keys[i]] = (next < 0 ? s.slice(from) : s.slice(from, next)).trim() || "[]";
    }
    return out;
}

if (typeof module !== "undefined") {
    module.exports = {
        setSinkMuteArgv, loudestPct, subscribeArgv, isAudioEvent, eventSoundArgv, parseEventSound, setEventSoundArgv,
        PASSTHROUGH_FORMATS,
        CHANNEL_LABELS,
        clampPct,
        parseChannels,
        parseFormats,
        isDigitalSink,
        outputs,
        setArgv,
        listArgv,
        sinks,
        sinkDetails,
        setSinkVolumeArgv,
        setSinkFormatsArgv,
        routes,
        routeDetails,
        inputsArgv,
        moveArgv,
        setSinkInputVolumeArgv,
        sourcesArgv,
        inputPorts,
        setSourcePortArgv,
        sourceDetails,
        setSourceVolumeArgv,
        setSourceMuteArgv,
        sourceOutputsArgv,
        recordings,
        moveSourceOutputArgv,
        balanced,
        setSourceOutputVolumeArgv,
        setSourceOutputMuteArgv,
        cardsArgv,
        parseLatencyMs,
        createQueue,
        enqueueCmd,
        nextCmd,
        cards,
        setCardProfileArgv,
        setLatencyOffsetArgv,
        snapshotArgv,
        parseSnapshot
    };
}

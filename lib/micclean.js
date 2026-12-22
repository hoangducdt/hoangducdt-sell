const NODE = "sell_mic_source";
const CAPTURE = "sell_mic_capture";
const FAR = "sell_mic_far";
const FAR_OUT = "sell_mic_far_out";
const TEST_SECONDS = 4;

const TEST_SH = 'umask 077; p=; trap \'rm -f -- "$1"; [ -z "$p" ] || kill "$p" 2>/dev/null; exit 0\' TERM INT; rm -f -- "$1"; ' +
    'timeout -s INT "$3" pw-record --target "$2" --rate 48000 --channels 1 "$1" & p=$!; wait "$p"; r=$?; ' +
    'if { [ "$r" != 0 ] && [ "$r" != 124 ]; } || [ "$(stat -c %s -- "$1" 2>/dev/null || echo 0)" -lt 1000 ]; then rm -f -- "$1"; exit 3; fi; ' +
    'echo play; pw-play "$1" & p=$!; wait "$p"; r=$?; rm -f -- "$1"; [ "$r" = 0 ] || exit 4';

function _safe(t) {
    return typeof t === "string" && /^[^"\\\n\r{}]+$/.test(t);
}

function isHardwareSource(n) {
    if (!n || /^sell_mic_/.test(String(n.name))) return false;
    const p = n.properties || {};
    if (p["node.virtual"] === "true" || p["node.virtual"] === true) return false;
    if (/^(alsa_input|bluez_input)\./.test(String(n.name))) return true;
    return !p["node.link-group"] && !!(p["device.id"] || p["device.api"]);
}

function pickTarget(names, wanted, current) {
    if (names.indexOf(wanted) >= 0) return wanted;
    if (names.indexOf(current) >= 0) return current;
    return names[0] || "";
}

function sourcesChanged(o) {
    if (!o.names.length) return "";
    const next = pickTarget(o.names, o.wanted, o.names.indexOf(o.active) >= 0 ? o.active : o.current);
    return next === o.active ? "" : next;
}

function moveArgs(captureId, target) {
    if (captureId === undefined || captureId === null || !_safe(target) || /^sell_mic_/.test(target)) return null;
    return ["pw-metadata", String(captureId), "target.object", target];
}

function userOverrode(asserted, preferred) {
    return !!asserted && !!preferred && preferred !== NODE;
}

function defaultArgs(name) {
    const base = ["pw-metadata", "-n", "default"], key = "default.configured.audio.source";
    return _safe(name) ? base.concat(["0", key, JSON.stringify({ name: name }), "Spa:String:JSON"]) : base.concat(["-d", "0", key]);
}

function parseState(text) {
    let d = {};
    try { d = JSON.parse(text) || {}; } catch (e) { d = {}; }
    const name = v => _safe(v) && v !== NODE ? v : "";
    return { enabled: d.enabled === true, target: name(d.target), prev: name(d.prev) };
}

function conf(target) {
    const to = _safe(target) ? ' target.object = "' + target + '"' : "";
    return [
        "context.properties = { log.level = 0 }",
        "context.spa-libs = {",
        "    audio.convert.* = audioconvert/libspa-audioconvert",
        "    support.*       = support/libspa-support",
        "}",
        "context.modules = [",
        "    { name = libpipewire-module-rt args = { } flags = [ ifexists nofail ] }",
        "    { name = libpipewire-module-protocol-native }",
        "    { name = libpipewire-module-client-node }",
        "    { name = libpipewire-module-adapter }",
        "    { name = libpipewire-module-echo-cancel",
        "        args = {",
        "            library.name = aec/libspa-aec-webrtc",
        "            audio.rate = 48000",
        "            audio.channels = 1",
        "            audio.position = [ MONO ]",
        "            aec.args = {",
        "                webrtc.noise_suppression = true",
        "                webrtc.high_pass_filter = true",
        "                webrtc.transient_suppression = false",
        "                webrtc.voice_detection = false",
        "                webrtc.gain_control = false",
        "            }",
        '            capture.props = { node.name = "' + CAPTURE + '" media.class = "Stream/Input/Audio/Internal" node.passive = true node.dont-fallback = true node.linger = true' + to + " }",
        '            source.props = { node.name = "' + NODE + '" node.description = "Micro đã khử ồn (sell)" }',
        '            sink.props = { node.name = "' + FAR + '" media.class = "Stream/Input/Audio/Internal" node.autoconnect = false }',
        '            playback.props = { node.name = "' + FAR_OUT + '" media.class = "Stream/Output/Audio/Internal" node.autoconnect = false }',
        "        }",
        "    }",
        "]",
        ""
    ].join("\n");
}

if (typeof module !== "undefined") module.exports = { NODE, CAPTURE, FAR, FAR_OUT, TEST_SECONDS, TEST_SH, isHardwareSource, pickTarget, sourcesChanged, moveArgs, userOverrode, defaultArgs, parseState, conf };

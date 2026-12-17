// 6.83: "Máy này" at the top of Settings → Giới thiệu — what the machine is (OS, kernel, CPU, GPU, RAM,
// model, niri / Quickshell versions, uptime) read by one shell script, and the host name changed with
// hostnamectl. Plain functions (no .pragma): also loaded by node for the tests.

// one line per field: key \t value (a missing tool just leaves its line out)
const INFO_SCRIPT = [
    '. /etc/os-release 2>/dev/null; printf "os\\t%s\\n" "${PRETTY_NAME:-$NAME}"',
    'printf "kernel\\t%s\\n" "$(uname -r)"',
    'printf "cpu\\t%s\\n" "$(grep -m1 "model name" /proc/cpuinfo | cut -d: -f2-)"',
    'printf "threads\\t%s\\n" "$(nproc)"',
    'printf "mem\\t%s\\n" "$(awk \'/^MemTotal:/ {print $2}\' /proc/meminfo)"',
    'command -v lspci >/dev/null && lspci -mm | grep -E "\\"(VGA compatible controller|3D controller|Display controller)\\"" | sed "s/^/gpu\\t/"',
    'd=/sys/devices/virtual/dmi/id; for k in sys_vendor:vendor product_name:product board_vendor:bvendor board_name:board; do printf "%s\\t%s\\n" "${k#*:}" "$(cat "$d/${k%%:*}" 2>/dev/null)"; done',
    'printf "host\\t%s\\n" "$(cat /proc/sys/kernel/hostname)"',
    'printf "niri\\t%s\\n" "$(niri --version 2>/dev/null)"',
    'printf "qs\\t%s\\n" "$(qs --version 2>/dev/null | head -n1)"',
    'printf "uptime\\t%s\\n" "$(cut -d" " -f1 /proc/uptime)"',
    "true"
].join("\n");

// the firmware's placeholders: not a model name
const PLACEHOLDER = /^(|system product name|system manufacturer|to be filled by o\.?e\.?m\.?|default string|not applicable|none|o\.e\.m\.|unknown)$/i;
function model(vendor, product, bvendor, board) {
    const v = String(vendor || "").trim(), p = String(product || "").trim();
    const bv = String(bvendor || "").trim(), b = String(board || "").trim();
    if (!PLACEHOLDER.test(p)) return ((PLACEHOLDER.test(v) ? "" : v + " ") + p).trim();
    if (!PLACEHOLDER.test(b)) return ((PLACEHOLDER.test(bv) ? "" : bv + " ") + b).trim();
    return "";
}

// an `lspci -mm` line → "<vendor> <device>", the bracketed short names when there are some
function gpuName(line) {
    const q = String(line || "").match(/"[^"]*"/g) || [];
    if (q.length < 3) return "";
    const f = q.map(s => s.slice(1, -1));
    const short = s => { const m = /\[([^\]]+)\]/.exec(s); return m ? m[1] : s; };
    const vendor = /\[/.test(f[1]) ? short(f[1]) : f[1].split(" ")[0];
    return (vendor + " " + short(f[2])).trim();
}

function parseInfo(text) {
    const i = { os: "", kernel: "", cpu: "", threads: 0, memBytes: 0, gpus: [], model: "", host: "", niri: "", quickshell: "", uptimeSec: 0 };
    const raw = {};
    for (const line of String(text || "").split("\n")) {
        const t = line.indexOf("\t");
        if (t < 0) continue;
        const k = line.slice(0, t), v = line.slice(t + 1).trim();
        if (k === "gpu") { const g = gpuName(v); if (g) i.gpus.push(g); }
        else raw[k] = v;
    }
    i.os = raw.os || "";
    i.kernel = raw.kernel || "";
    i.cpu = String(raw.cpu || "").replace(/\s+/g, " ").trim();
    i.threads = parseInt(raw.threads, 10) || 0;
    i.memBytes = (parseInt(raw.mem, 10) || 0) * 1024;
    i.model = model(raw.vendor, raw.product, raw.bvendor, raw.board);
    i.host = raw.host || "";
    i.niri = (/(\d+(?:\.\d+)+)/.exec(raw.niri || "") || [])[1] || "";
    i.quickshell = (/(\d+(?:\.\d+)+)/.exec(raw.qs || "") || [])[1] || "";
    i.uptimeSec = Math.floor(parseFloat(raw.uptime) || 0);
    return i;
}

// a static host name: labels of letters, digits and "-" (not at either end) separated by dots, ≤ 64
function validHostname(h) {
    const s = String(h == null ? "" : h).trim();
    if (!s || s.length > 64) return null;
    return s.split(".").every(l => /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(l)) ? s : null;
}
function hostnameArgv(h) { const s = validHostname(h); return s ? ["hostnamectl", "hostname", s] : null; }

function _gib(b) { return (Math.round(b / 1024 ** 3 * 10) / 10) + " GiB"; }
function report(i) {
    return [
        "OS: " + i.os, "Kernel: " + i.kernel,
        "CPU: " + i.cpu + (i.threads ? " (" + i.threads + ")" : ""),
        "GPU: " + i.gpus.join(", "), "RAM: " + _gib(i.memBytes),
        i.model ? "Model: " + i.model : "",
        "niri: " + i.niri + " · Quickshell: " + i.quickshell
    ].filter(Boolean).join("\n");
}

if (typeof module !== "undefined") module.exports = { INFO_SCRIPT, model, gpuName, parseInfo, validHostname, hostnameArgv, report };

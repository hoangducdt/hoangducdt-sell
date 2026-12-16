// 6.68: printers (CUPS) — `LC_ALL=C lpstat -p -d -o` read into printers, the default one and the queue;
// the argv to cancel a job / every job of a printer, and to add a printer (the system tool).

const NAME = /^[A-Za-z0-9_.@][A-Za-z0-9_.@-]*$/;      // a CUPS queue name as lpstat prints it (no option-like "-x")
const JOB = /^([A-Za-z0-9_.@][A-Za-z0-9_.@-]*)-([0-9]+)$/;

// "printer X is idle.  enabled since …" · "printer X now printing X-12.  …" (older: "is now printing") ·
// "printer X disabled since … -" then "\treason" lines · "system default destination: X" ·
// "X-12   user   2048   date" (a job: size in bytes)
function parse(text) {
    const out = { running: true, printers: [], jobs: [], default: "" };
    let last = null;
    for (const line of String(text || "").split("\n")) {
        if (/scheduler is not running|unable to connect to server/i.test(line)) { out.running = false; continue; }
        let m = line.match(/^printer (\S+) (?:is )?(idle|now printing (\S+)\.(?:\s|$)|disabled)/);
        if (m) {
            last = { name: m[1], state: m[2] === "idle" ? "idle" : m[2] === "disabled" ? "disabled" : "printing",
                     job: m[3] ?? "", reason: "", isDefault: false };
            out.printers.push(last);
            continue;
        }
        if (/^\t/.test(line) && last) { last.reason = (last.reason ? last.reason + " " : "") + line.trim(); continue; }
        m = line.match(/^system default destination: (\S+)/);
        if (m) { out.default = m[1]; continue; }
        m = line.match(/^(\S+)\s+(\S+)\s+([0-9]+)\s/);
        const j = m ? m[1].match(JOB) : null;
        if (j) out.jobs.push({ id: m[1], printer: j[1], user: m[2], size: parseInt(m[3], 10), printing: false });
        last = null;
    }
    for (const p of out.printers) p.isDefault = p.name === out.default;
    for (const j of out.jobs) j.printing = out.printers.some(p => p.job === j.id);
    return out;
}

function cancelArgv(id) { return JOB.test(String(id)) ? ["cancel", String(id)] : null; }
function cancelAllArgv(printer) { return NAME.test(String(printer)) ? ["cancel", "-a", String(printer)] : null; }
function addArgv(haveTool) { return haveTool ? ["system-config-printer"] : ["xdg-open", "http://localhost:631/admin"]; }

function sizeText(b) {
    if (!(b >= 0)) return "";
    if (b < 1024) return b + " B";
    if (b < 1048576) return Math.round(b / 1024) + " KB";
    return (b / 1048576).toFixed(1) + " MB";
}

if (typeof module !== "undefined") module.exports = { parse, cancelArgv, cancelAllArgv, addArgv, sizeText };

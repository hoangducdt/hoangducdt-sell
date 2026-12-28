const NAME = /^[A-Za-z0-9_.@][A-Za-z0-9_.@-]*$/;
const JOB = /^([A-Za-z0-9_.@][A-Za-z0-9_.@-]*)-([0-9]+)$/;

const DETAIL = /^\t(\t|Form mounted|Content types|Printer types|Description|Alerts|Location|Connection|Interface|On fault|After fault|Users allowed|Forms allowed|Banner required|Charset sets|Default )/;

function parse(text) {
    const out = { running: true, printers: [], jobs: [], default: "" };
    const devices = {};
    let last = null;
    for (const line of String(text || "").split("\n")) {
        if (/scheduler is not running|unable to connect to server/i.test(line)) { out.running = false; continue; }
        let m = line.match(/^printer (\S+) (?:is )?(idle|now printing (\S+)\.(?:\s|$)|disabled)/);
        if (m) {
            last = { name: m[1], state: m[2] === "idle" ? "idle" : m[2] === "disabled" ? "disabled" : "printing",
                     job: m[3] ?? "", reason: "", isDefault: false, title: "", uri: "" };
            out.printers.push(last);
            continue;
        }
        m = line.match(/^device for (\S+): (\S+)/);
        if (m) { devices[m[1]] = m[2]; continue; }
        if (DETAIL.test(line)) {
            m = line.match(/^\tDescription: (.+)$/);
            if (m && last) last.title = m[1];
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
    for (const p of out.printers) { p.isDefault = p.name === out.default; p.title = p.title || p.name; p.uri = devices[p.name] || ""; }
    for (const j of out.jobs) j.printing = out.printers.some(p => p.job === j.id);
    return out;
}

function cancelArgv(id) { return JOB.test(String(id)) ? ["cancel", String(id)] : null; }
function cancelAllArgv(printer) { return NAME.test(String(printer)) ? ["cancel", "-a", String(printer)] : null; }
function addArgv(haveTool) { return haveTool ? ["system-config-printer"] : ["xdg-open", "http://localhost:631/admin"]; }

const HELPER = "/usr/lib/hoangducdt/printers";
const URI = /^ipps?:\/\/(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9._-]+)(:[0-9]{1,5})?\/[\][A-Za-z0-9._~%/:?=&+-]*$/;
function uriOk(u) { return String(u).length <= 1000 && URI.test(String(u)); }
function titleOk(t) { return cleanTitle(t).length > 0; }
function cleanTitle(t) { return Array.from(String(t || "").replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim()).slice(0, 100).join("").trim(); }
function addressOf(text) {
    const s = String(text || "").trim();
    if (/^ipps?:\/\//.test(s)) { const u = /^ipps?:\/\/[^/]+$/.test(s) ? s + "/ipp/print" : s; return uriOk(u) ? u : ""; }
    const u = "ipp://" + s + "/ipp/print";
    return /^(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9_][A-Za-z0-9._-]*)(:[0-9]{1,5})?$/.test(s) && uriOk(u) ? u : "";
}
function queueName(title, taken) {
    const base = cleanTitle(title).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "Printer";
    const used = new Set((taken || []).map(n => String(n).toLowerCase()));
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = base + "_" + i;
    return name;
}
function newArgv(name, uri, title) { return NAME.test(String(name)) && uriOk(uri) && titleOk(title) ? ["pkexec", HELPER, "add", String(name), String(uri), cleanTitle(title)] : null; }
function titleArgv(name, title) { return NAME.test(String(name)) && titleOk(title) ? ["pkexec", HELPER, "title", String(name), cleanTitle(title)] : null; }
function removeArgv(name) { return NAME.test(String(name)) ? ["pkexec", HELPER, "remove", String(name)] : null; }

const EACH_SH = 'for v in "$IPPFIND_SERVICE_URI" "$IPPFIND_SERVICE_NAME" "$IPPFIND_TXT_TY" "$IPPFIND_TXT_NOTE" "$IPPFIND_TXT_UUID" "$IPPFIND_TXT_PDL"; do printf "%s" "$v" | tr "\\n\\t\\r" "   "; printf "\\t"; done; echo';
function findArgv() { return ["sh", "-c", 'timeout 10 ippfind -T 5 _ipps._tcp _ipp._tcp -x sh -c "$1" ";" </dev/null; echo "#usb"; LC_ALL=C timeout 10 setsid -w lpinfo --include-schemes usb -l -v </dev/null 2>/dev/null; true', "sh", EACH_SH]; }
const DRIVERLESS = /(^|,)(image\/urf|image\/pwg-raster|application\/pdf)(,|$)/i;
function found(text) {
    const [net, usb] = String(text || "").split(/^#usb$/m), out = [], seen = new Set();
    for (const line of net.split("\n")) {
        const [uri, name, model, note, uuid, pdl] = line.split("\t");
        const key = uuid || (name + "|" + uri);
        if (pdl === undefined || !uriOk(uri) || seen.has(key)) continue;
        seen.add(key);
        out.push({ uri, uuid, title: cleanTitle(name) || cleanTitle(model) || uri, model: cleanTitle([model, note].filter(Boolean).join(" · ")), driverless: DRIVERLESS.test(pdl) });
    }
    for (const block of String(usb || "").split(/^Device: /m)) {
        const u = block.match(/uri = (usb:\/\/\S+)/), m = block.match(/make-and-model = ([^\n]*)/);
        if (u) out.push({ uri: u[1], uuid: "", title: cleanTitle(m && m[1]) || u[1], model: "USB", driverless: false });
    }
    return out;
}
function isAdded(item, printers) { const bare = u => String(u).replace(/^ipps?:/, ""); return (printers || []).some(p => p.uri && (bare(p.uri) === bare(item.uri) || item.uri.endsWith("/printers/" + p.name))); }

function optionsArgv(name) { return NAME.test(String(name)) ? ["env", "LC_ALL=C", "lpoptions", "-p", String(name), "-l"] : null; }
const SIDES = { None: "one-sided", DuplexNoTumble: "two-sided-long-edge", DuplexTumble: "two-sided-short-edge" };
const PAPERS = ["A3", "A4", "A5", "A6", "B4", "B5", "Letter", "Legal", "Tabloid"];
function options(text) {
    const out = { papers: [], paper: "", sides: [], side: "" };
    for (const line of String(text || "").split("\n")) {
        const m = line.match(/^(PageSize|Duplex)\/[^:]*: (.*)$/);
        if (!m) continue;
        const l = m[2].split(" ").filter(Boolean), now = (l.find(v => v[0] === "*") || "").slice(1), all = l.map(v => v.replace(/^\*/, ""));
        if (m[1] === "PageSize") { out.paper = now; out.papers = PAPERS.filter(p => all.includes(p)); if (now && !out.papers.includes(now)) out.papers.push(now); }
        else { out.side = SIDES[now] || ""; out.sides = Object.keys(SIDES).filter(k => all.includes(k)).map(k => SIDES[k]); }
    }
    return out;
}
function paperArgv(name, paper) { return NAME.test(String(name)) && /^[A-Za-z0-9._-]+$/.test(String(paper)) ? ["lpoptions", "-p", String(name), "-o", "media=" + paper] : null; }
function sidesArgv(name, side) { return NAME.test(String(name)) && Object.values(SIDES).includes(side) ? ["lpoptions", "-p", String(name), "-o", "sides=" + side] : null; }

const TEST_PAGE = "/usr/share/cups/data/default-testpage.pdf";
function defaultArgv(printer) { return NAME.test(String(printer)) ? ["lpoptions", "-d", String(printer)] : null; }
function testArgv(printer) { return NAME.test(String(printer)) ? ["lp", "-d", String(printer), "-t", "Test page", TEST_PAGE] : null; }

function sizeText(b) {
    if (!(b >= 0)) return "";
    if (b < 1024) return b + " B";
    if (b < 1048576) return Math.round(b / 1024) + " KB";
    return (b / 1048576).toFixed(1) + " MB";
}

function pollMs(o) {
    o = o || {};
    if (o.watching) return 3000;
    return o.chip && o.printers > 0 ? 10000 : 0;
}
function chipTip(jobs, tr) {
    const l = Array.isArray(jobs) ? jobs : [];
    if (!l.length) return "";
    const now = l.find(j => j.printing);
    return (now ? now.printer + ": " + now.id + " · " : "") + tr("%1 lệnh in").replace("%1", l.length);
}

if (typeof module !== "undefined") module.exports = { HELPER, uriOk, cleanTitle, addressOf, queueName, newArgv, titleArgv, removeArgv, findArgv, EACH_SH, found, isAdded, optionsArgv, options, paperArgv, sidesArgv, pollMs, chipTip, parse, cancelArgv, cancelAllArgv, addArgv, defaultArgv, testArgv, TEST_PAGE, sizeText };

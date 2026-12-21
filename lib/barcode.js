const KINDS = [
    { id: "qr", zint: "QRCODE", label: "QR", icon: "qr_code_2", twoD: true },
    { id: "code128", zint: "CODE128", label: "Code 128", icon: "barcode", twoD: false },
    { id: "ean13", zint: "EANX", label: "EAN-13", icon: "barcode", twoD: false },
    { id: "datamatrix", zint: "DATAMATRIX", label: "Data Matrix", icon: "qr_code", twoD: true },
    { id: "pdf417", zint: "PDF417", label: "PDF417", icon: "view_week", twoD: true }
];

function kind(id) { return KINDS.find(k => k.id === id) || null; }

function check(id, text) {
    const k = kind(id);
    if (!k) return "kind";
    const t = String(text || "");
    if (!t) return "empty";
    if (t.length > 2000) return "long";
    if (id === "ean13" && !/^\d{12,13}$/.test(t)) return "ean";
    if (id === "code128" && /[^\x00-\xff]/.test(t)) return "latin1";
    return "";
}

function hex(c) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(c || ""));
    return m ? m[1].toUpperCase() : "";
}

function argv(id, out, fg, bg) {
    const k = kind(id);
    const a = ["zint", "-b", k.zint];
    if (k.twoD) a.push("--eci=26");
    a.push(k.twoD ? "--scale=8" : "--scale=3");
    const f = hex(fg), b = hex(bg);
    if (f && b) a.push("--fg=" + f, "--bg=" + b);
    return a.concat(["-i", "-", "-o", out]);
}

function error(stderr) {
    const m = /^Error \d+: (.*)$/m.exec(String(stderr || ""));
    return m ? m[1].trim() : "";
}

function pad(n) { return (n < 10 ? "0" : "") + n; }
function saveName(id, d) {
    return id + "-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + ".png";
}

if (typeof module !== "undefined") module.exports = { KINDS, kind, check, argv, error, saveName };

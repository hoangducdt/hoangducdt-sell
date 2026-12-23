function _hex2(n) { return (n < 16 ? "0" : "") + n.toString(16); }

const CODE = [
    ["shell", /^#!.*\b(sh|bash|zsh|fish)\b|^\s*(sudo |echo |export |cd |if \[)/m],
    ["python", /^\s*(def |class \w+.*:|import \w+|from \w+ import)/m],
    ["json", /^\s*[{[][\s\S]*"\w[^"]*"\s*:/],
    ["js", /\b(function\s*\w*\s*\(|const |let |=>|console\.)/],
    ["qml", /^\s*import Qt|^\s*\w+\s*\{\s*$[\s\S]*:\s/m],
    ["c", /#include\s*<|\bint\s+main\s*\(/],
    ["css", /^[.#]?[\w-]+\s*\{[\s\S]*:\s*[^;]+;/m]
];

function classify(text) {
    const t = String(text || "").trim();
    if (!t) return { kind: "text" };
    const one = t.indexOf("\n") < 0;
    if (one) {
        let m = /^https?:\/\/([^/\s?#]+)\S*$/i.exec(t);
        if (m) return { kind: "url", value: t, host: m[1].toLowerCase() };
        if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(t)) return { kind: "email", value: t };
        m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t);
        if (m) {
            const h = m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1];
            const v = "#" + h.toLowerCase(), n = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
            return { kind: "color", value: v, rgb: "rgb(" + n.join(", ") + ")", from: "hex" };
        }
        m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*[\d.]+\s*)?\)$/i.exec(t);
        if (m && [m[1], m[2], m[3]].every(x => +x <= 255)) {
            const n = [+m[1], +m[2], +m[3]];
            return { kind: "color", value: "#" + n.map(_hex2).join(""), rgb: "rgb(" + n.join(", ") + ")", from: "rgb" };
        }
        if (/^file:\/\/\/\S/.test(t)) { try { return { kind: "file", value: decodeURIComponent(t.slice(7)) }; } catch (e) { } }
        if (/^\/[^\0\n]*[^/\s]$/.test(t) && t.length < 4096) return { kind: "file", value: t };
        if (/^\+?[\d\s().-]{8,20}$/.test(t) && !/^\d{4}-\d\d-\d\d$/.test(t)) {
            const d = t.replace(/[^\d+]/g, "");
            const digits = d.replace(/\+/g, "").length;
            if (digits >= 8 && digits <= 15 && d.lastIndexOf("+") <= 0) return { kind: "phone", value: d };
        }
        return { kind: "text" };
    }
    for (const [lang, re] of CODE)
        if (re.test(t)) return { kind: "code", lang, lines: t.split("\n").length };
    return { kind: "text" };
}

function action(c) {
    switch (c && c.kind) {
    case "url": return { label: "Mở link", argv: ["xdg-open", c.value] };
    case "email": return { label: "Viết thư", argv: ["xdg-open", "mailto:" + c.value] };
    case "file": return { label: "Mở tệp", argv: ["xdg-open", c.value] };
    case "color": return c.from === "rgb" ? { label: "Chép dạng hex", copy: c.value } : { label: "Chép dạng rgb()", copy: c.rgb };
    case "phone":
        return { label: "Gửi sang điện thoại", argv: ["sh", "-c", 'd=$(kdeconnect-cli -a --id-only 2>/dev/null | head -n1); [ -n "$d" ] && kdeconnect-cli -d "$d" --share-text "$1"', "sh", c.value] };
    }
    return null;
}
function qrArgv(text, out) { return { command: ["sh", "-c", 'printf %s "$SELL_TEXT" | qrencode -s 8 -m 2 -o "$1" && xdg-open "$1"', "sh", out], environment: { SELL_TEXT: String(text) } }; }
function whole(preview) { const p = String(preview || ""); return p.length < 100 && !/…$/.test(p); }
const ICONS = { url: "link", email: "mail", phone: "call", color: "palette", file: "description", code: "code", text: "content_paste" };
const NAMES = { url: "Link", email: "Email", phone: "Số điện thoại", color: "Màu", file: "Tệp", code: "Mã", text: "" };

if (typeof module !== "undefined") module.exports = { classify, action, qrArgv, whole, ICONS, NAMES };

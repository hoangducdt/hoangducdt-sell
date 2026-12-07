// Parse GTK/gsettings font strings like "'Adwaita Sans 11'".

const STYLE_WORDS = ["Bold", "Italic", "Oblique", "Light", "Medium", "Semi-Bold", "SemiBold", "Regular", "Thin", "Heavy", "Black", "Condensed"];

function parseGtkFont(raw) {
    if (typeof raw !== "string") return null;
    let s = raw.trim().replace(/^'(.*)'$/, "$1").trim();
    if (!s || /no such (key|schema)/i.test(s)) return null;
    let size = 0;
    const m = s.match(/^(.*\S)\s+(\d+(?:\.\d+)?)$/);
    if (m) {
        s = m[1];
        size = parseFloat(m[2]);
    }
    const words = s.split(/\s+/);
    while (words.length > 1 && STYLE_WORDS.indexOf(words[words.length - 1]) >= 0) words.pop();
    return { family: words.join(" "), size };
}

if (typeof module !== "undefined") module.exports = { parseGtkFont };

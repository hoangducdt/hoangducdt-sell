// Task lines in the scratch notes (5.45): "- [ ] task" / "- [x] task" (also * or +, any indent) are
// shown as checkboxes under the notes; a click flips that one line in the text — the notes file
// stays plain Markdown.

const RE = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)(.*)$/;

// → [{ line (index in the text), done, text }]
function parse(text) {
    const out = [];
    String(text || "").split("\n").forEach((l, i) => {
        const m = RE.exec(l);
        if (m && m[4].trim()) out.push({ line: i, done: m[2] !== " ", text: m[4].trim() });
    });
    return out;
}

// the text with line `line` ticked / unticked (any other line, or a line that is no task: unchanged)
function toggle(text, line) {
    const lines = String(text || "").split("\n");
    const m = RE.exec(lines[line] || "");
    if (!m) return String(text || "");
    lines[line] = m[1] + (m[2] === " " ? "x" : " ") + m[3] + m[4];
    return lines.join("\n");
}

if (typeof module !== "undefined") module.exports = { parse, toggle };

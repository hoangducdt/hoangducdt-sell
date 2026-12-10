// Line-based editors for app configs shown in Settings (kitty.conf, starship.toml, config.fish).
// Edits replace/insert/remove whole lines; everything else in the file stays as it is.

const _lines = t => String(t).split("\n");
const _join = ls => ls.join("\n");
const _ensureNl = s => (s && !s.endsWith("\n") ? s + "\n" : s);

// ── kitty.conf: "key value", "#key value" = disabled ──
const KRE = /^(\s*)(#\s*)?([a-z][a-z0-9_]*)\s+(\S.*?)\s*$/;
const kitty = {
    entries(text) {
        const out = [];
        _lines(text).forEach((l, i) => {
            const m = KRE.exec(l);
            // commented prose ("# BEGIN …", "# vim:…") isn't an option: only key-like words
            if (m && !(m[2] && /[:.]$/.test(m[3]))) out.push({ line: i, key: m[3], value: m[4], enabled: !m[2] });
        });
        // commented lines only count when they look like a real option (no sentence after)
        return out.filter(e => e.enabled || !/\s{2,}|[.!?]$/.test(e.value) && e.value.split(" ").length <= 4);
    },
    setValue(text, line, value) {
        const ls = _lines(text), m = KRE.exec(ls[line] || "");
        if (!m) return text;
        ls[line] = m[1] + (m[2] || "") + m[3] + " " + String(value).trim();
        return _join(ls);
    },
    setEnabled(text, line, on) {
        const ls = _lines(text), m = KRE.exec(ls[line] || "");
        if (!m) return text;
        ls[line] = m[1] + (on ? "" : "# ") + m[3] + " " + m[4];
        return _join(ls);
    },
    remove(text, line) { const ls = _lines(text); if (KRE.test(ls[line] || "")) ls.splice(line, 1); return _join(ls); },
    add(text, key, value) { return _ensureNl(String(text).replace(/\n+$/, "\n")) + key + " " + value + "\n"; }
};

// ── TOML (flat keys under [section] headers; multi-line """/''' strings skipped) ──
const toml = {
    _scan(text) {
        const ls = _lines(text), keys = [], secs = [{ name: "", line: -1, last: -1 }];
        let sec = "";
        for (let i = 0; i < ls.length; i++) {
            const l = ls[i];
            const h = /^\s*(\[\[[^\[\]]+\]\]|\[[^\[\]]+\])\s*(#.*)?$/.exec(l);
            if (h) {
                const raw = h[1].trim();
                sec = raw.startsWith("[[") ? "[[" + raw.slice(2, -2).trim() + "]]" : raw.slice(1, -1).trim();
                secs.push({ name: sec, line: i, last: i });
                continue;
            }
            const k = /^\s*([A-Za-z0-9_.\-"]+)\s*=\s*(.*)$/.exec(l);
            if (!k) continue;
            let end = i;
            const q = /^("""|''')/.exec(k[2]);
            if (q && k[2].split(q[1]).length < 3) { end = i + 1; while (end < ls.length && ls[end].indexOf(q[1]) < 0) end++; }
            else if (/^[\[{]/.test(k[2])) {
                // multi-line array / inline table: until the brackets balance (strings ignored)
                const bal = t => { let d = 0; for (const c of t.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "")) { if (c === "[" || c === "{") d++; else if (c === "]" || c === "}") d--; } return d; };
                let depth = bal(k[2].replace(/#.*$/, ""));
                while (depth > 0 && end + 1 < ls.length) { end++; depth += bal(ls[end].replace(/#.*$/, "")); }
            }
            keys.push({ section: sec, key: k[1], value: k[2], line: i, end });
            secs[secs.length - 1].last = end;
            i = end;
        }
        return { ls, keys, secs };
    },
    entries(text) { return toml._scan(text).keys; },
    sections(text) { return toml._scan(text).secs.map(s => s.name); },
    setValue(text, line, raw) {
        const { ls, keys } = toml._scan(text), k = keys.find(e => e.line === line);
        if (!k) return text;
        ls.splice(k.line, k.end - k.line + 1, k.key + " = " + String(raw).trim());
        return _join(ls);
    },
    remove(text, line) {
        const { ls, keys } = toml._scan(text), k = keys.find(e => e.line === line);
        if (!k) return text;
        ls.splice(k.line, k.end - k.line + 1);
        return _join(ls);
    },
    add(text, section, key, raw) {
        const { ls, secs } = toml._scan(text), s = secs.find(x => x.name === section);
        const line = key + " = " + String(raw).trim();
        // top-level keys must come before the first table header
        if (section === "" && secs.length > 1) {
            const top = secs[0];
            ls.splice(top.last >= 0 ? top.last + 1 : 0, 0, line);
            return _join(ls);
        }
        if (!s || (s.name === "" && s.last < 0 && section !== "")) {
            return _ensureNl(String(text).replace(/\n+$/, "\n")) + "\n[" + section + "]\n" + line + "\n";
        }
        ls.splice(Math.max(s.last, s.line) + 1, 0, line);
        return _join(ls);
    }
};

// ── config.fish: `set -gx NAME VALUE`, `abbr -a NAME VALUE`, `alias NAME VALUE` / `alias NAME=VALUE` ──
const FRE = /^(\s*)(set\s+(?:-[a-zA-Z]+\s+)*?-gx|set\s+-x|abbr\s+(?:-a|--add)|alias)\s+([A-Za-z0-9_.\-]+)(?:\s+|=)(.*?)\s*$/;
const fish = {
    entries(text) {
        const out = [];
        const ls = _lines(text);
        ls.forEach((l, i) => {
            // lines continued with "\" (or continuing one) are left alone: editing one half would
            // leave the other half to run as its own command
            if (/\\\s*$/.test(l) || (i > 0 && /\\\s*$/.test(ls[i - 1]))) return;
            const m = FRE.exec(l);
            if (m) out.push({ line: i, kind: m[2].startsWith("set") ? "set" : m[2].startsWith("abbr") ? "abbr" : "alias", name: m[3], value: m[4] });
        });
        return out;
    },
    setValue(text, line, value) {
        const ls = _lines(text), m = FRE.exec(ls[line] || "");
        if (!m) return text;
        ls[line] = m[1] + m[2] + " " + m[3] + " " + String(value).trim();
        return _join(ls);
    },
    remove(text, line) { const ls = _lines(text); if (FRE.test(ls[line] || "")) ls.splice(line, 1); return _join(ls); },
    add(text, kind, name, value) {
        const head = kind === "set" ? "set -gx" : kind === "abbr" ? "abbr -a" : "alias";
        return _ensureNl(String(text).replace(/\n+$/, "\n")) + head + " " + name + " " + value + "\n";
    }
};

if (typeof module !== "undefined") module.exports = { kitty, toml, fish };

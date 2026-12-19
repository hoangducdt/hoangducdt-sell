// A reader's output split into sections by "@@NAME" lines → { NAME: text } (the services that read several
// files in one run: Account, Backup, Firewall, SysCfg).
function sections(text) {
    const out = {};
    let key = "", buf = [];
    for (const line of String(text || "").split("\n")) {
        const m = /^@@([A-Z]+)$/.exec(line);
        if (m) { if (key) out[key] = buf.join("\n"); key = m[1]; buf = []; }
        else buf.push(line);
    }
    if (key) out[key] = buf.join("\n");
    return out;
}

if (typeof module !== "undefined") module.exports = { sections };

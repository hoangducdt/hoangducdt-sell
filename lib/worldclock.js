const MAX = 6;
const ZONE = /^(?:UTC|GMT|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/;

function _city(z) { return z.slice(z.lastIndexOf("/") + 1).replace(/_/g, " "); }

function zones(str) {
    const out = [];
    for (const part of String(str == null ? "" : str).split(/[,;\n]/)) {
        const i = part.indexOf("=");
        const zone = (i < 0 ? part : part.slice(0, i)).trim();
        if (!ZONE.test(zone) || out.some(o => o.zone === zone)) continue;
        const label = (i < 0 ? "" : part.slice(i + 1)).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 24);
        out.push({ zone, label: label || _city(zone) });
        if (out.length >= MAX) break;
    }
    return out;
}

function argv(list) {
    const script = 'for z; do if [ -f "/usr/share/zoneinfo/$z" ]; then TZ="$z" date +%z; else echo "?"; fi; done';
    return ["sh", "-c", script, "worldclock"].concat((list || []).map(o => o.zone));
}

function offsets(out, n) {
    const lines = String(out == null ? "" : out).split("\n");
    const res = [];
    for (let i = 0; i < n; i++) {
        const m = /^([+-])(\d\d)(\d\d)$/.exec((lines[i] || "").trim());
        res.push(m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : null);
    }
    return res;
}

function shift(now, offMin) {
    return new Date(now.getTime() + (offMin + now.getTimezoneOffset()) * 60000);
}

function dayDiff(now, shifted) {
    const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const b = Date.UTC(shifted.getFullYear(), shifted.getMonth(), shifted.getDate());
    return Math.round((b - a) / 86400000);
}

if (typeof module !== "undefined") module.exports = { MAX, zones, argv, offsets, shift, dayDiff };

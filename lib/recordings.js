// Screen recordings (Quick settings → Quay màn hình → details): the files in <Videos>/Recordings,
// newest first. Listed by `find` only when the page opens.

const VIDEO = /\.(mp4|mkv|webm|mov)$/i;

// the listing: modification time, size, path — NUL-separated (a name may hold anything but NUL)
function listArgv(dir) { return ["find", dir, "-maxdepth", "1", "-type", "f", "-printf", "%T@\\t%s\\t%p\\0"]; }

// find's output → [{ path, name, time (ms), size }], newest first, at most `max`
function parse(text, max) {
    const out = [];
    for (const rec of String(text || "").split("\0")) {
        const m = /^(\d+(?:\.\d+)?)\t(\d+)\t([\s\S]+)$/.exec(rec);   // ([\s\S]: QML's JS has no "s" flag)
        if (!m || !VIDEO.test(m[3])) continue;
        out.push({ path: m[3], name: m[3].slice(m[3].lastIndexOf("/") + 1), time: Math.round(parseFloat(m[1]) * 1000), size: parseInt(m[2], 10) });
    }
    out.sort((a, b) => b.time - a.time);
    return out.slice(0, max > 0 ? max : out.length);
}

if (typeof module !== "undefined") module.exports = { listArgv, parse };

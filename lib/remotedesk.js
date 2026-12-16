// 6.52.1: the remote desktop tile — runs wayvnc (niri has the capture and virtual input protocols it
// needs). This machine only (127.0.0.1, reached over an SSH tunnel) unless remoteDesktop.lan is on;
// the network is refused while wayvnc's own config (~/.config/wayvnc/config) has no enable_auth=true,
// so a VNC server without a password is never opened to other machines.

// wayvnc's config: key=value lines → { address, port, auth }
function parseCfg(text) {
    const out = { address: "", port: 0, auth: false };
    for (const raw of String(text || "").split("\n")) {
        const l = raw.trim();
        if (!l || l[0] === "#") continue;
        const i = l.indexOf("=");
        if (i < 0) continue;
        const k = l.slice(0, i).trim(), v = l.slice(i + 1).trim();
        if (k === "address") out.address = v;
        else if (k === "port") out.port = parseInt(v, 10) || 0;
        else if (k === "enable_auth") out.auth = v === "true";
    }
    return out;
}

function loopback(a) { return a === "localhost" || a === "::1" || /^127\.\d+\.\d+\.\d+$/.test(String(a)); }

// o = { lan, port } (remoteDesktop config) → { argv, where } | { error: "noauth" }
function plan(o, cfg) {
    const p = Number(o && o.port);
    const port = Number.isInteger(p) && p > 0 && p < 65536 ? p : 5900;
    const lan = !!(o && o.lan);
    if (lan && !(cfg && cfg.auth)) return { error: "noauth" };
    const addr = lan ? "0.0.0.0" : "127.0.0.1";
    return { argv: ["wayvnc", addr, String(port)], where: addr + ":" + port };
}

if (typeof module !== "undefined") module.exports = { parseCfg, loopback, plan };

const HELPER = "/usr/lib/hoangducdt/login-ctl";

function parseStatus(text) {
    const kv = {};
    for (const line of String(text || "").split("\n")) {
        const m = /^([a-z]+)=(.*)$/.exec(line.trim());
        if (m) kv[m[1]] = m[2];
    }
    const n = k => /^\d{1,9}$/.test(kv[k] || "") ? Number(kv[k]) : 0;
    const hex = k => /^[0-9a-f]{64}$/.test(kv[k] || "") ? kv[k] : "";
    return { content: hex("content"), want: hex("want"), version: n("version"), previous: n("previous"), broken: n("broken"), on: n("on") === 1, look: n("look") === 1, running: n("running") === 1, other: n("other") === 1, byhand: n("byhand") === 1, autologin: kv.autologin || "" };
}

function stateOf(status, here) {
    if (!status || !status.version) return "absent";
    if (status.broken) return "reverted";
    if (here > status.version || (here === status.version && status.want && status.want !== status.content)) return "outdated";
    if (status.on) return status.running ? "on" : "onNext";
    return status.running ? "offNext" : "off";
}

function actions(state, status) {
    const out = [];
    if (state === "absent") return ["install"];
    if (state === "outdated" || state === "reverted") out.push("install");
    out.push("look");
    if (status.previous && state !== "reverted") out.push("previous");
    out.push(status.on ? "off" : "on");
    if (!status.on && !status.running) out.push("remove");
    return out;
}

function warning(text) {
    const said = String(text || "").split("\n").filter(l => l.startsWith("login-ctl: ") && !l.includes("no other login manager"));
    return said.length ? said[said.length - 1].slice("login-ctl: ".length) : "";
}

function keyboardLines(kb, numlock) {
    const out = [];
    for (const k of ["layout", "variant", "options"]) {
        const v = String((kb || {})[k] || "").trim();
        if (/^[A-Za-z0-9_,:()+-]{1,200}$/.test(v)) out.push(k + "=" + v);
    }
    if (numlock) out.push("numlock=1");
    return out.join("\n");
}

function backgroundName(name) {
    const m = /^background\.([A-Za-z0-9]{1,5})$/.exec(String(name || ""));
    return m ? "background." + m[1].toLowerCase() : "";
}

function sessionId(value) {
    const id = String(value || "").split("/").pop();
    return /^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/.test(id) ? id : "niri";
}

if (typeof module !== "undefined") module.exports = { HELPER, parseStatus, stateOf, actions, warning, keyboardLines, backgroundName, sessionId };

const FINGERS = ["left-thumb", "left-index-finger", "left-middle-finger", "left-ring-finger", "left-little-finger",
    "right-thumb", "right-index-finger", "right-middle-finger", "right-ring-finger", "right-little-finger"];

function parseList(text) {
    const t = String(text || "");
    if (/not found|No such file/i.test(t) && !/Using device/.test(t)) return { device: "", fingers: [], state: "missing" };
    if (/Impossible to get devices/.test(t)) return { device: "", fingers: [], state: "error" };
    if (/No devices available/.test(t)) return { device: "", fingers: [], state: "nodevice" };
    const m = /^Fingerprints for user \S+ on (.+?) \([^()]*\):\s*$/m.exec(t) || /^User \S+ has no fingers enrolled for (.+?)\.\s*$/m.exec(t);
    const fingers = [];
    const row = /^\s*-\s*#\d+:\s*(\S+)\s*$/gm;
    for (let f; (f = row.exec(t)) !== null;) if (FINGERS.indexOf(f[1]) >= 0 && fingers.indexOf(f[1]) < 0) fingers.push(f[1]);
    if (!m && !fingers.length) return { device: "", fingers: [], state: /Using device/.test(t) ? "ok" : "error" };
    return { device: m ? m[1] : "", fingers, state: "ok" };
}

const RETRY = ["retry-scan", "swipe-too-short", "finger-not-centered", "remove-and-retry"];
function enrollLine(line) {
    const l = String(line || "").trim();
    const m = /^Enroll result: enroll-([a-z-]+)$/.exec(l);
    if (m) {
        if (m[1] === "stage-passed") return { kind: "stage" };
        if (m[1] === "completed") return { kind: "done" };
        if (RETRY.indexOf(m[1]) >= 0) return { kind: "retry", why: m[1] };
        return { kind: "fail", why: m[1] };
    }
    if (/^(Place|Swipe) your /.test(l)) return { kind: "prompt" };
    return null;
}

function enrollArgv(user, finger) { return FINGERS.indexOf(finger) >= 0 ? ["fprintd-enroll", "-f", finger, String(user)] : null; }
function deleteArgv(shellDir, finger) { return FINGERS.indexOf(finger) >= 0 ? ["python3", "-I", shellDir + "/scripts/fprint-delete-finger.py", finger] : null; }

if (typeof module !== "undefined") module.exports = { FINGERS, parseList, enrollLine, enrollArgv, deleteArgv };

// The config-writer queue shared by NiriCfg and AppCfg (components/CfgStore.qml): edits are
// functions applied to the text as last written, one write at a time (audit 3 R1#6).

// one queued edit on the current text: { text } to write, { skip } when it changes nothing,
// { error } when the edit function throws
function apply(job, cur) {
    let nt;
    try { nt = job.fn(cur); } catch (e) { return { error: String(e) }; }
    return nt === cur ? { skip: true } : { text: nt };
}

// what the writer's exit code means: "retry" = the file changed elsewhere since it was read
// (exit 3) — read it again, then the same edit once more on that; "saved"; "failed" = later edits
// were based on text that was not written, they are dropped (each still ends: jobDone)
function onExit(code, retried) {
    if (code === 3 && !retried) return "retry";
    return code === 0 ? "saved" : "failed";
}

if (typeof module !== "undefined") module.exports = { apply, onExit };

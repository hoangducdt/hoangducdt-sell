function apply(job, cur) {
    let nt;
    try { nt = job.fn(cur); } catch (e) { return { error: String(e) }; }
    return nt === cur ? { skip: true } : { text: nt };
}

function onExit(code, retried) {
    if (code === 3 && !retried) return "retry";
    return code === 0 ? "saved" : "failed";
}

if (typeof module !== "undefined") module.exports = { apply, onExit };

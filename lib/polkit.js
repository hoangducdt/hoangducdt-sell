function lockedMinutes(message) {
    const s = String(message || ""), m = /\((\d+) minutes? left to unlock\)/.exec(s);
    return m ? Number(m[1]) : /account is locked due to \d+ failed/.test(s) ? 0 : -1;
}

if (typeof module !== "undefined") module.exports = { lockedMinutes };

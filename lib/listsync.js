function plan(oldKeys, newKeys) {
    const ops = [];
    const cur = oldKeys.slice();
    const want = new Set(newKeys);
    for (let i = cur.length - 1; i >= 0; i--)
        if (!want.has(cur[i])) { ops.push({ op: "remove", at: i }); cur.splice(i, 1); }
    for (let i = 0; i < newKeys.length; i++) {
        if (cur[i] === newKeys[i]) continue;
        const j = cur.indexOf(newKeys[i], i + 1);
        if (j >= 0) { ops.push({ op: "move", from: j, to: i }); cur.splice(i, 0, cur.splice(j, 1)[0]); }
        else { ops.push({ op: "insert", at: i, key: newKeys[i] }); cur.splice(i, 0, newKeys[i]); }
    }
    return ops;
}

function keyOf(row) {
    return String(row.key !== undefined ? row.key : row.label) + "\u0000" + !!row.upload;
}

if (typeof module !== "undefined") module.exports = { plan, keyOf };

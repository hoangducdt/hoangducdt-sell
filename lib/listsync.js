// A list shown by a Repeater, kept in place (6.159.11): a Repeater given a new JS array rebuilds every
// row, so a progress bar inside never animates (it starts again at its new width) and a card of them
// flickers on each update. plan() says how to turn the rows shown (by key) into the new ones with the
// fewest changes — rows that stay are updated where they are (ListModel.set), moved when their place
// changed, never removed and made again. Applied by components/KeyedList.qml.

// ops: { op: "remove", at } | { op: "insert", at, key } | { op: "move", from, to }, in order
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

// a row's key: its label (a file name, or a fixed label) and whether it is an upload
function keyOf(row) {
    return String(row.key !== undefined ? row.key : row.label) + "\u0000" + !!row.upload;
}

if (typeof module !== "undefined") module.exports = { plan, keyOf };

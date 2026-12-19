import QtQuick
import "../lib/listsync.js" as LS

// A ListModel kept in place from a JS array (lib/listsync.js): rows that stay are updated where they are,
// so their delegates live on and a Behavior inside them (a progress bar's width) animates — a Repeater
// fed a new array rebuilt every row on each update, and a card of progress bars flickered. Rows must hold
// the same roles with the same types every time (strings, numbers, bools).
ListModel {
    id: root
    // rows: the new list; keyOf: a row → its key (default: lib/listsync.js keyOf)
    function sync(rows: var, keyOf: var): void {
        const k = keyOf || LS.keyOf;
        const seen = {};
        const next = (rows || []).map(r => {
            let key = k(r);
            seen[key] = (seen[key] || 0) + 1;
            if (seen[key] > 1) key += "\u0000" + seen[key];   // (two files of one name: each its own row)
            return Object.assign({}, r, { _key: key });
        });
        const cur = [];
        for (let i = 0; i < count; i++) cur.push(get(i)._key);
        const byKey = {};
        for (const r of next) byKey[r._key] = r;
        for (const o of LS.plan(cur, next.map(r => r._key))) {
            if (o.op === "remove") remove(o.at, 1);
            else if (o.op === "insert") insert(o.at, byKey[o.key]);
            else move(o.from, o.to, 1);
        }
        for (let i = 0; i < next.length; i++) set(i, next[i]);
    }
}

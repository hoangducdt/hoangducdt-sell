import QtQuick
import "../lib/listsync.js" as LS

ListModel {
    id: root
    function sync(rows: var, keyOf: var): void {
        const k = keyOf || LS.keyOf;
        const seen = {};
        const next = (rows || []).map(r => {
            let key = k(r);
            seen[key] = (seen[key] || 0) + 1;
            if (seen[key] > 1) key += "\u0000" + seen[key];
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

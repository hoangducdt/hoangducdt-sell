// 6.76: global undo for deletions (desktop widgets, presets, clipboard entries, autostart lines,
// to-dos). services/Undo.qml keeps the stack of { label, restore } and shows "Undo" for a while.
// Plain functions (no .pragma): also loaded by node for the tests.

var MAX = 10;
var SHOW_MS = 8000;      // how long the undo bar stays

function push(stack, entry) {
    var s = (stack || []).concat([entry]);
    return s.length > MAX ? s.slice(s.length - MAX) : s;
}
function pop(stack) {
    var s = (stack || []).slice();
    var e = s.length ? s.pop() : null;
    return { entry: e, stack: s };
}

// a line out of a text ({ text, line }; null when there is no such line) · and back at its place
function cutLine(text, i) {
    var ls = String(text).split("\n");
    if (i < 0 || i >= ls.length) return null;
    var line = ls.splice(i, 1)[0];
    return { text: ls.join("\n"), line: line };
}
function putLine(text, i, line) {
    if (text === "") return line;
    var ls = String(text).split("\n");
    ls.splice(Math.min(Math.max(0, i), ls.length), 0, line);
    return ls.join("\n");
}

// a removed item back into a list at its old index (same list when it is there already)
function putBack(list, item, i, key) {
    var l = (list || []).slice();
    if (l.some(function (x) { return key(x) === key(item); })) return list;
    l.splice(Math.min(Math.max(0, i), l.length), 0, item);
    return l;
}

if (typeof module !== "undefined") module.exports = { MAX, SHOW_MS, push, pop, cutLine, putLine, putBack };

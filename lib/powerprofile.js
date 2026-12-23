const ORDER = ["power-saver", "balanced", "performance"];

function modes(hasPerformance) { return hasPerformance ? ORDER.slice() : ORDER.slice(0, 2); }
function next(list, current) { return list[(list.indexOf(current) + 1) % list.length]; }

if (typeof module !== "undefined") module.exports = { ORDER, modes, next };

const HELPER = "/usr/lib/hoangducdt/lid";
const ACTIONS = ["suspend", "hibernate", "lock", "ignore"];
const DOCKED = ["ignore", "suspend"];

function parse(text) {
    const v = String(text || "").split("\n").map(l => { const m = /^s "(.*)"$/.exec(l.trim()); return m ? m[1] : null; }).filter(x => x !== null);
    if (v.length < 3) return null;
    return { battery: v[0], ac: v[1] || v[0], docked: v[2], canHibernate: v[3] === "yes" };
}
function argv(battery, ac, docked) {
    if (ACTIONS.indexOf(battery) < 0 || ACTIONS.indexOf(ac) < 0 || DOCKED.indexOf(docked) < 0) return null;
    return ["pkexec", HELPER, "set", battery, ac, docked];
}

function dotOptions(battery, ac) {
    return ACTIONS.indexOf(battery) >= 0 && ACTIONS.indexOf(ac) >= 0 ? { LID_ACTION: battery, LID_ACTION_AC: ac } : null;
}
if (typeof module !== "undefined") module.exports = { HELPER, ACTIONS, DOCKED, parse, argv, dotOptions };

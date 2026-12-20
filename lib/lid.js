// 6.157.7: what closing the lid does, in Settings → Thông báo & Nguồn → Nguồn & nghỉ → "Gập nắp" (laptops only:
// a battery or a lid switch). Read from logind itself (busctl get-property: the values in force, whatever
// file set them); written by the root helper scripts/lid.sh (/usr/lib/hoangducdt/lid, pkexec) into
// /etc/systemd/logind.conf.d/zz-hoangducdt-lid.conf — the file hoangducdt-dot's Laptop part writes — then
// logind reloaded (no restart: the session stays). services/Lid.qml; docs/6.157.7-lid.md.

const HELPER = "/usr/lib/hoangducdt/lid";
const ACTIONS = ["suspend", "hibernate", "lock", "ignore"];
const DOCKED = ["ignore", "suspend"];

// `busctl get-property … HandleLidSwitch HandleLidSwitchExternalPower HandleLidSwitchDocked` + CanHibernate
// (each line `s "value"`) → { battery, ac, docked, canHibernate } — an empty "on power" = the same as on battery
function parse(text) {
    const v = String(text || "").split("\n").map(l => { const m = /^s "(.*)"$/.exec(l.trim()); return m ? m[1] : null; }).filter(x => x !== null);
    if (v.length < 3) return null;
    return { battery: v[0], ac: v[1] || v[0], docked: v[2], canHibernate: v[3] === "yes" };
}
function argv(battery, ac, docked) {
    if (ACTIONS.indexOf(battery) < 0 || ACTIONS.indexOf(ac) < 0 || DOCKED.indexOf(docked) < 0) return null;
    return ["pkexec", HELPER, "set", battery, ac, docked];
}

// the system installer's options for it (hoangducdt-dot, Laptop: LID_ACTION / LID_ACTION_AC), saved in its
// options.env after a change here (audit 11 R1#11); null for a value it does not know
function dotOptions(battery, ac) {
    return ACTIONS.indexOf(battery) >= 0 && ACTIONS.indexOf(ac) >= 0 ? { LID_ACTION: battery, LID_ACTION_AC: ac } : null;
}
if (typeof module !== "undefined") module.exports = { HELPER, ACTIONS, DOCKED, parse, argv, dotOptions };

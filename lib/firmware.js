// 6.108: firmware updates through fwupd (services/Firmware.qml, Settings → System → Firmware): the
// devices fwupd can update and, for each, the newest release offered. Installing runs `fwupdmgr update`
// in a terminal (it asks to confirm and may need a reboot). Plain functions (no .pragma): also loaded by
// node for the tests.

// $1 = 1: refresh the metadata first (network)
const LIST_SH =
    'command -v fwupdmgr >/dev/null 2>&1 || { echo @missing; exit 0; }\n'
    + '[ "$1" = 1 ] && timeout 120 fwupdmgr refresh --force >/dev/null 2>&1\n'
    + 'echo @devices; timeout 60 fwupdmgr get-devices --json 2>/dev/null\n'
    + 'echo; echo @updates; timeout 120 fwupdmgr get-updates --json 2>/dev/null\n'
    + 'exit 0\n';

function _json(s) { try { const v = JSON.parse(s); return v && Array.isArray(v.Devices) ? v.Devices : []; } catch (e) { return []; } }
function _flags(d) { return Array.isArray(d.Flags) ? d.Flags : []; }

// → { missing, devices: [{ id, name, vendor, version, update: { version, summary, urgency, reboot } | null }], count }
function parse(out) {
    const t = String(out || "");
    if (/^@missing$/m.test(t)) return { missing: true, devices: [], count: 0 };
    const di = t.indexOf("@devices\n"), ui = t.indexOf("@updates\n");
    // (only objects: a null entry threw — audit 10 R1#14)
    const obj = x => !!x && typeof x === "object";
    const devs = (di >= 0 ? _json(t.slice(di + 9, ui > di ? ui : undefined)) : []).filter(obj);
    const ups = (ui >= 0 ? _json(t.slice(ui + 9)) : []).filter(obj);
    const upd = {};
    for (const u of ups) {
        const r = Array.isArray(u.Releases) && u.Releases[0];
        if (u.DeviceId && r) upd[u.DeviceId] = { version: String(r.Version || ""), summary: String(r.Summary || ""), urgency: String(r.Urgency || ""),
                                                reboot: _flags(u).indexOf("needs-reboot") >= 0 };
    }
    const devices = devs.filter(d => d.Name && d.DeviceId && _flags(d).indexOf("updatable") >= 0)
        .map(d => ({ id: d.DeviceId, name: String(d.Name), vendor: String(d.Vendor || ""), version: String(d.Version || ""), update: upd[d.DeviceId] || null }))
        .sort((a, b) => (b.update ? 1 : 0) - (a.update ? 1 : 0) || a.name.localeCompare(b.name));
    return { missing: false, devices, count: devices.filter(d => d.update).length };
}

function updateArgv(id) { return typeof id === "string" && /^[0-9a-f]{40}$/.test(id) ? ["fwupdmgr", "update", id] : null; }

if (typeof module !== "undefined") module.exports = { LIST_SH, parse, updateArgv };

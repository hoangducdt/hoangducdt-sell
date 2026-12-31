const FAULTS = {
    gone: "Thiết bị không còn trong mạng, tìm lại",
    file: "Không đọc được tệp này",
    network: "Không mở được cổng cho thiết bị lấy tệp",
    address: "Thiết bị không phát được loại địa chỉ này",
    device: "Thiết bị không trả lời",
    refused: "Thiết bị không phát được tệp này",
    lost: "Mất liên lạc với thiết bị"
};
const KINDS = { chromecast: "cast", renderer: "tv", server: "dns" };

function heard(line) {
    let m = null;
    try { m = JSON.parse(line); } catch (e) { return null; }
    return m && typeof m === "object" && ["device", "found", "list", "status", "error"].indexOf(m.t) >= 0 ? m : null;
}
function joined(list, d) {
    if (!d || !d.id || !KINDS[d.kind]) return list;
    return list.filter(x => x.id !== d.id || x.kind !== d.kind).concat([d]).sort((a, b) => a.name.localeCompare(b.name));
}
function fault(code) { return FAULTS[code] || FAULTS.device; }
function castable(path) { return path.charAt(0) === "/" || /^https?:\/\//.test(path); }

const SHARE = /^(smb:\/\/[^/]+\/[^/]+)\/?/i;
const SHARE_SH = 'at() { gio info -- "$1" 2>/dev/null | sed -n "s/^local path: //p"; }; p=$(at "$1"); [ -n "$p" ] || { timeout 20 gio mount -a -- "$2" < /dev/null >&2; p=$(at "$1"); }; [ -n "$p" ] || exit 3; printf "%s\\n" "$p"';
function shareArgv(url) { const m = SHARE.exec(url); return m ? ["sh", "-c", SHARE_SH, "sh", url, m[1]] : null; }

if (typeof module !== "undefined") module.exports = { FAULTS, KINDS, heard, joined, fault, castable, shareArgv };

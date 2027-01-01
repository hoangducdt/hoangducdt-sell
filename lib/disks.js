const HELPER_SH = '[ -x "$2" ] || "$1" >/dev/null || exit 4; exec "$2" disks';
function helperArgv(repo, bindir) { return ["sh", "-c", HELPER_SH, "sh", repo + "/scripts/files-build.sh", bindir + "/sell-files"]; }
function binDir(env, home) { const d = String(env || ""); return d.charAt(0) === "/" ? d : home + "/.local/bin"; }

const MIB = 1048576;
const SCHEMES = [
    { id: "gpt", label: "GPT (ổ mới, trên 2 TB)" },
    { id: "dos", label: "MBR (máy cũ)" },
    { id: "empty", label: "Không có bảng phân vùng" }
];
const FS_TYPES = [
    { id: "ext4", label: "ext4", hint: "Dành cho Linux" },
    { id: "btrfs", label: "btrfs", hint: "Dành cho Linux" },
    { id: "xfs", label: "XFS", hint: "Dành cho Linux" },
    { id: "f2fs", label: "F2FS", hint: "Dành cho Linux, ổ flash" },
    { id: "exfat", label: "exFAT", hint: "Dùng chung với Windows, macOS" },
    { id: "ntfs", label: "NTFS", hint: "Dùng chung với Windows" },
    { id: "vfat", label: "FAT32", hint: "Mọi thiết bị, tệp dưới 4 GB" },
    { id: "swap", label: "Swap", hint: "Bộ nhớ ảo của Linux" },
    { id: "", label: "Để trống", hint: "Chưa định dạng" }
];
const GPT_TYPES = [
    { id: "0fc63daf-8483-4772-8e79-3d69d8477de4", label: "Linux" },
    { id: "c12a7328-f81f-11d2-ba4b-00a0c93ec93b", label: "EFI" },
    { id: "0657fd6d-a4ab-43c4-84e5-0933c84b4f4f", label: "Swap" },
    { id: "ebd0a0a2-b9e5-4433-87c0-68b6b72699c7", label: "Windows" },
    { id: "ca7d7ccb-63ed-4c53-861c-1742536059cc", label: "LUKS" },
    { id: "e6d6d379-f507-44c2-a23c-238f2a3df928", label: "LVM" }
];
const DOS_TYPES = [
    { id: "0x83", label: "Linux" },
    { id: "0xef", label: "EFI" },
    { id: "0x82", label: "Swap" },
    { id: "0x07", label: "NTFS / exFAT" },
    { id: "0x0c", label: "FAT32" },
    { id: "0x8e", label: "LVM" }
];
const STANDBY = [{ id: -1, label: "Theo ổ" }, { id: 0, label: "Không ngủ" }, { id: 60, label: "5 phút" }, { id: 120, label: "10 phút" }, { id: 240, label: "20 phút" }, { id: 242, label: "1 giờ" }, { id: 244, label: "2 giờ" }];
const APM = [{ id: -1, label: "Theo ổ" }, { id: 1, label: "Tiết kiệm nhất" }, { id: 127, label: "Tiết kiệm" }, { id: 128, label: "Cân bằng" }, { id: 254, label: "Nhanh nhất" }];
const AAM = [{ id: -1, label: "Theo ổ" }, { id: 128, label: "Êm nhất" }, { id: 254, label: "Nhanh nhất" }];
const MOUNT_OPTIONS = "nosuid,nodev,nofail,x-gvfs-show,x-systemd.device-timeout=10s";
const TYPED = ["formatDisk", "formatPart", "deletePart", "restore", "benchWrite", "ownAll"];
const GUARDED = ["formatDisk", "formatPartition", "createPartition", "deletePartition", "editPartition", "resizePartition", "restoreImage", "benchmark", "repairFS", "changePassphrase", "takeOwnership"];

const SAMPLES = [20, 40, 100, 500, 1000].map(n => ({ id: n, label: String(n) }));
const SAMPLE_SIZES = [1, 4, 10, 100].map(n => ({ id: n * MIB, label: n + " MiB" }));
const BY_NAMES = { uuid: "Mã của hệ tệp (UUID)", label: "Nhãn", partuuid: "Mã của phân vùng", partlabel: "Tên phân vùng", id: "Số máy của ổ", path: "Cổng cắm", device: "Tên thiết bị" };
function nameChoices(b) { return (b && b.names || []).map(n => ({ id: n.by, label: BY_NAMES[n.by] || n.by, hint: n.source })); }
function nameNow(b) {
    const source = b && b.fstab && b.fstab.source, list = b && b.names || [];
    if (!source) return list.length ? list[0].by : "";
    const n = list.find(x => x.source === source);
    return n ? n.by : "";
}

const TITLES = { label: "Đổi nhãn", bench: "Đo tốc độ đọc", formatDisk: "Định dạng cả ổ đĩa", formatPart: "Định dạng phân vùng", createPart: "Tạo phân vùng mới", deletePart: "Xoá phân vùng", editPart: "Sửa phân vùng", resizePart: "Đổi cỡ phân vùng", unlock: "Mở khoá ổ mã hoá",
        changePass: "Đổi mật khẩu ổ mã hoá", restore: "Phục hồi ảnh đĩa", benchWrite: "Đo tốc độ đọc và ghi", fstab: "Gắn lúc khởi động", crypttab: "Mở khoá lúc khởi động", power: "Tiết kiệm điện của ổ", newImage: "Tạo ảnh đĩa mới", smart: "Sức khoẻ ổ đĩa", ownAll: "Nhận cả tệp bên trong" };
const WARNINGS = { formatDisk: "Mọi phân vùng và dữ liệu trên ổ này sẽ mất.", formatPart: "Mọi dữ liệu trên phân vùng này sẽ mất.", deletePart: "Phân vùng và mọi dữ liệu trong đó sẽ mất.", restore: "Ảnh sẽ ghi đè mọi dữ liệu trên ổ này.",
        benchWrite: "Phép đo ghi lại đúng dữ liệu vừa đọc. Mất điện giữa chừng có thể làm hỏng dữ liệu.",
        ownAll: "Mọi tệp và thư mục trên phân vùng này sẽ đổi sang tài khoản của bạn, không lấy lại được chủ cũ." };
const KINDS = [{ id: "primary", label: "Phân vùng chính" }, { id: "extended", label: "Phân vùng mở rộng" }];
const SELFTESTS = [{ id: "short", label: "Tự kiểm nhanh" }, { id: "extended", label: "Tự kiểm kỹ" }, { id: "abort", label: "Dừng tự kiểm" }];
function protectText(b) {
    const why = b && b.protectReason || "";
    if (why === "swap") return ["Ổ này đang dùng làm swap. Tắt swap trước khi sửa phân vùng.", ""];
    if (why.split("/").length > 2 && why !== "/boot/efi") return ["Ổ này đang được gắn ở %1 cho dịch vụ của máy nên không định dạng hay xoá được ở đây.", why];
    return ["Ổ này đang chạy hệ thống nên không định dạng hay xoá được ở đây.", ""];
}
function ownable(block) { return !!block && ["ext2", "ext3", "ext4", "btrfs", "xfs", "f2fs"].indexOf(block.idType) >= 0; }
function healthActions(smart) { return !smart ? [] : smart.off ? [{ id: "enable", label: "Bật SMART" }] : SELFTESTS; }
function erases(mode, drive) {
    const out = [{ id: "", label: "Nhanh" }, { id: "zero", label: "Ghi đè toàn bộ (lâu)" }];
    if (mode === "formatDisk" && drive && drive.eraseMinutes > 0) out.push({ id: "ata-secure-erase", label: "Xoá an toàn của ổ" });
    if (mode === "formatDisk" && drive && drive.eraseBetter > 0) out.push({ id: "ata-secure-erase-enhanced", label: "Xoá an toàn nâng cao" });
    return out;
}

function guardOf(b) { return { device: String(b.device || ""), id: String(b.id || ""), size: Number(b.size) || 0, uuid: String(b.idUUID || "") }; }
function request(id, op, block, more) {
    const r = Object.assign({ id, op }, more || {});
    if (block) r.path = block.path;
    if (block && GUARDED.indexOf(op) >= 0) r.guard = guardOf(block);
    return JSON.stringify(r);
}

function gone(block, drive, snap) {
    if (!snap) return false;
    const now = block ? (snap.blocks || {})[block.path] : null;
    if (block && (!now || now.id !== block.id || now.drive !== block.drive)) return true;
    return !!drive && !(snap.drives || {})[drive.path];
}

function shortName(b) { return String(b && b.device || "").replace(/^\/dev\//, ""); }
function confirmMatches(typed, block) { const want = shortName(block); return !!want && String(typed || "").trim() === want; }
function typeOk(mode, typed, block) { return TYPED.indexOf(mode) < 0 || confirmMatches(typed, block); }

function diskTitle(view) {
    if (!view || !view.block) return "";
    if (view.drive && view.drive.model) return view.drive.model;
    if (view.block.isLoop && view.block.loopBackingFile) return String(view.block.loopBackingFile).split("/").pop();
    return view.block.idLabel || shortName(view.block);
}
function diskIcon(view) {
    const b = view && view.block, d = view && view.drive;
    if (b && b.isLoop) return "album";
    if (d && (d.bus === "usb" || d.removable)) return "usb";
    return d && d.rotationRate > 0 ? "hard_drive_2" : "hard_drive";
}
function visibleViews(snap) { return (snap && Array.isArray(snap.views) ? snap.views : []).filter(v => v && v.block && !/^\/dev\/zram/.test(v.block.device)); }
function noMedia(block) { return !!block && !(block.size > 0); }
function viewAt(views, path) {
    const list = views || [];
    return list.find(v => v.block.path === path) || list[0] || null;
}
function segmentKey(s) { return s ? s.kind + ":" + (s.blockPath || s.offset) : ""; }
function segmentAt(view, key) {
    const list = view && Array.isArray(view.segments) ? view.segments : [];
    return list.find(s => segmentKey(s) === key) || list.filter(s => s.kind !== "free").reduce((a, s) => !a || (s.size || 0) > (a.size || 0) ? s : a, null) || list[0] || null;
}
function widths(segments, total, gap, least) {
    const n = (segments || []).length;
    if (!n) return [];
    const room = Math.max(0, total - gap * (n - 1)), min = Math.min(least, room / n), sum = segments.reduce((a, s) => a + Math.max(0, s.frac), 0) || 1;
    let w = segments.map(s => room * Math.max(0, s.frac) / sum);
    const small = w.map(x => x < min), need = w.reduce((a, x, i) => a + (small[i] ? min - x : 0), 0), big = w.reduce((a, x, i) => a + (small[i] ? 0 : x - min), 0);
    w = w.map((x, i) => small[i] ? min : x - (big ? need * (x - min) / big : 0));
    return w;
}
function segmentLabel(seg, blocks) {
    if (!seg) return "";
    if (seg.kind === "free") return "Trống";
    if (seg.kind === "extended") return "Mở rộng";
    const b = blocks && blocks[seg.blockPath];
    if (!b) return "";
    const clear = b.cleartextDevice ? blocks[b.cleartextDevice] : null;
    return b.idLabel || (clear && clear.idLabel) || b.partName || shortName(b);
}
function fsName(b) {
    if (!b) return "";
    if (b.isEncrypted) return "LUKS";
    const t = FS_TYPES.find(x => x.id && x.id === b.idType);
    return t ? t.label : String(b.idType || "");
}
function roomAfter(view, block) {
    const list = view && view.segments || [], at = list.findIndex(s => s.blockPath === block.path);
    const next = list[at + 1];
    return block.size + (at >= 0 && next && next.kind === "free" && !!next.within === !!block.isContained ? next.size : 0);
}
function mebibytes(text) { const n = Math.floor(Number(String(text).trim())); return n > 0 && n < 1e12 ? n : 0; }
function defaultMount(b) {
    const n = String(b.idLabel || "").replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
    return "/mnt/" + (n || b.idUUID);
}
function partTypes(b, blocks) { const t = b && blocks && blocks[b.partTable]; return t && t.tableType === "dos" ? DOS_TYPES : GPT_TYPES; }

function changes(block, form) {
    const out = {};
    if (form.name !== (block.partName || "")) out.name = form.name;
    if (form.partType !== (block.partType || "")) out.partType = form.partType;
    if (form.label !== (block.idLabel || "")) out.label = form.label;
    if (!!form.boot !== bootable(block)) out.boot = !!form.boot;
    return out;
}
function bootable(block) { return !!(block && block.bootable); }

function plan(mode, block, form, view) {
    const f = form || {}, secret = String(f.pass || ""), twice = secret !== "" && secret === f.again;
    const fs = { fsType: f.fsType || "", label: f.label || "", luks: !!f.luks, passphrase: f.luks ? secret : "", erase: f.erase || "" };
    if (!typeOk(mode, f.typed, block)) return null;
    switch (mode) {
    case "formatDisk": return { op: "formatDisk", scheme: f.scheme, erase: f.erase || "" };
    case "formatPart":
        if (f.luks && !twice) return null;
        return Object.assign({ op: "formatPartition" }, fs, { fsType: fs.fsType || "empty" });
    case "createPart": {
        const size = mebibytes(f.size) * MIB;
        if (!size || size > f.room + MIB || f.luks && !twice) return null;
        const out = { op: "createPartition", offset: f.offset, size: Math.min(size, f.room), kind: f.kind || "" };
        if (f.kind === "extended") return Object.assign(out, { partType: "0x05" });
        return Object.assign(out, fs, fs.fsType ? {} : { luks: false, passphrase: "" });
    }
    case "deletePart": return { op: "deletePartition" };
    case "ownAll": return { op: "takeOwnership", recursive: true };
    case "editPart": { const c = changes(block, f); return Object.keys(c).length ? Object.assign({ op: "editPartition" }, c) : null; }
    case "label": return f.label !== (block.idLabel || "") ? { op: "editPartition", label: f.label || "" } : null;
    case "bench": return { op: "benchmark", samples: f.samples, sampleSize: f.sampleSize };
    case "resizePart": {
        const size = mebibytes(f.size) * MIB;
        if (!size || size === block.size || size > roomAfter(view, block) || size < block.size && !block.hasFilesystem && block.idType) return null;
        return { op: "resizePartition", size };
    }
    case "unlock": return secret ? { op: "unlock", passphrase: secret } : null;
    case "changePass": return f.old && twice ? { op: "changePassphrase", passphrase: f.old, newPassphrase: secret } : null;
    case "restore": return f.file ? { op: "restoreImage", file: f.file } : null;
    case "benchWrite": return { op: "benchmark", writeMode: true, samples: f.samples, sampleSize: f.sampleSize };
    case "fstab": return f.on ? (f.dir && f.options ? { op: "setFstab", enable: true, by: f.by || "", dir: f.dir, options: f.options } : null) : { op: "setFstab", enable: false };
    case "crypttab": return f.on ? { op: "setCrypttab", enable: true, passphrase: secret } : { op: "setCrypttab", enable: false };
    case "power": return { op: "driveConfig", standby: f.standby, apm: f.apm, aam: f.aam };
    case "newImage": { const size = mebibytes(f.size) * MIB; return f.file && size ? { op: "newImage", file: f.file, size } : null; }
    }
    return null;
}

const ERRORS = {
    protected: "Ổ này đang chạy hệ thống nên Sell không cho ghi",
    blocked: "Thiết bị bị chặn bởi SELL_DISKS_ONLY",
    mismatch: "Ổ đã đổi khác trước khi ghi nên đã dừng, chưa ghi gì",
    notfound: "Không tìm thấy thiết bị",
    invalid: "Thông tin nhập chưa đúng",
    task: "Đang có việc khác chạy trên ổ, chờ xong đã",
    busy: "Có ứng dụng đang dùng ổ này, đóng nó rồi thử lại",
    denied: "Chưa được cấp quyền",
    cancelled: "Đã huỷ",
    unsupported: "Ổ hoặc hệ tệp này không hỗ trợ việc đó",
    damaged: "Hệ tệp có lỗi chưa sửa được, chưa đổi cỡ gì: lưu dữ liệu ra chỗ khác rồi bấm Sửa lỗi",
    unchecked: "Hệ tệp đã đổi cỡ nhưng kiểm lại còn lỗi: xem lại cỡ phân vùng, lưu dữ liệu ra chỗ khác rồi bấm Sửa lỗi",
    notool: "Chưa cài công cụ cho hệ tệp này: cài nhóm gói Định dạng ổ đĩa rồi thử lại",
    passphrase: "Sai mật khẩu",
    toobig: "Ảnh lớn hơn ổ đích",
    nospace: "Không đủ chỗ trống để lưu ảnh",
    shrink: "Chỉ thu nhỏ được phân vùng có hệ tệp",
    exists: "Đã có tệp trùng tên ở đó, chưa ghi gì",
    noroot: "Sell không tìm ra ổ đang chạy hệ thống nên chỉ cho sửa ảnh đĩa"
};
const SYSTEM_DRIVE_NOTE = "Đây là ổ chạy hệ thống: tắt bộ đệm ghi làm máy chậm hẳn, cho ổ ngủ thì máy khựng mỗi lần ổ thức dậy";
function errorText(code) { return ERRORS[code] || "Thao tác ổ đĩa thất bại"; }
const DONE = { formatDisk: "Đã định dạng", formatPartition: "Đã định dạng", createPartition: "Đã tạo phân vùng", deletePartition: "Đã xoá phân vùng", resizePartition: "Đã đổi cỡ", mount: "Đã gắn", unmount: "Đã tháo", unlock: "Đã mở khoá", lock: "Đã khoá",
    changePassphrase: "Đã đổi mật khẩu", backupImage: "Đã lưu ảnh", restoreImage: "Đã phục hồi ảnh", powerOff: "Rút ổ ra được rồi", eject: "Rút ổ ra được rồi" };
function doneText(m) {
    if (m.op === "checkFS") return m.clean ? "Hệ tệp không có lỗi" : "Hệ tệp có lỗi, nên bấm Sửa lỗi";
    if (m.op === "repairFS") return m.clean ? "Đã sửa xong" : "Chưa sửa hết lỗi";
    if (m.op === "backupImage" && m.badBytes > 0) return "Đã lưu ảnh, có chỗ không đọc được nên ghi thành 0";
    return DONE[m.op] || "Xong";
}
const JOBS = { "format-mkfs": "Đang định dạng", "format-erase": "Đang ghi đè", "ata-secure-erase": "Đang xoá an toàn", "ata-enhanced-secure-erase": "Đang xoá an toàn", "filesystem-check": "Đang kiểm tra", "filesystem-repair": "Đang sửa lỗi", "filesystem-resize": "Đang đổi cỡ",
    "partition-modify": "Đang đổi cỡ", "encrypted-unlock": "Đang mở khoá", "filesystem-unmount": "Đang tháo", backupImage: "Đang lưu ảnh", restoreImage: "Đang phục hồi ảnh", benchmark: "Đang đo tốc độ", formatDisk: "Đang định dạng", formatPartition: "Đang định dạng",
    createPartition: "Đang tạo phân vùng", checkFS: "Đang kiểm tra", repairFS: "Đang sửa lỗi", resizePartition: "Đang đổi cỡ" };
function jobText(op) { return JOBS[op] || "Đang làm"; }
const LONG = ["backupImage", "restoreImage", "benchmark", "formatDisk", "formatPartition", "createPartition", "checkFS", "repairFS", "resizePartition"];
function isLong(op) { return LONG.indexOf(op) >= 0; }
function jobPart(snap) { const j = (snap && snap.jobs || []).find(x => x.known); return j ? { op: j.operation, part: Math.max(0, Math.min(1, j.progress)) } : null; }

const ATTRS = { "reallocated-sector-count": "Cung đã thay", "power-on-hours": "Thời gian chạy", "power-on-seconds-2": "Thời gian chạy", "start-stop-count": "Số lần quay", "power-cycle-count": "Số lần bật", "current-pending-sector": "Cung chờ thay", "offline-uncorrectable": "Cung không sửa được",
    "udma-crc-error-count": "Lỗi truyền dữ liệu", "temperature-celsius-2": "Nhiệt độ", "airflow-temperature-celsius": "Nhiệt độ", "wear-leveling-count": "Độ mòn", percent_used: "Độ mòn (%)", avail_spare: "Dự phòng còn lại (%)", spare_thresh: "Ngưỡng dự phòng (%)",
    total_data_read: "Đã đọc", total_data_written: "Đã ghi", power_cycles: "Số lần bật", power_on_hours: "Số giờ chạy", unsafe_shutdowns: "Số lần mất điện đột ngột", media_errors: "Lỗi vùng nhớ", num_err_log_entries: "Số lỗi ghi nhận", ctrl_busy_time: "Thời gian bận (phút)",
    wctemp: "Nhiệt độ bắt đầu cảnh báo", cctemp: "Nhiệt độ nguy hiểm", warning_temp_time: "Thời gian quá nóng (phút)", critical_temp_time: "Thời gian nóng nguy hiểm (phút)" };
function healthText(smart) { return smart.failing ? "Ổ sắp hỏng, sao lưu ngay" : smart.off ? "SMART đang tắt nên chưa biết sức khoẻ của ổ" : smart.unread ? "Không đọc được sức khoẻ của ổ" : "Ổ còn tốt"; }
function attrName(name) { return ATTRS[name] || String(name).replace(/[-_]/g, " "); }
function attrValue(a, bytes) {
    if (/^total_data_/.test(a.name) && bytes) return bytes(a.pretty);
    if (/^[wc]ctemp$/.test(a.name)) return a.pretty > 0 ? Math.round(a.pretty - 273.15) + " °C" : "—";
    if (a.prettyUnit === 2) return Math.round(a.pretty / 3600000) + " h";
    if (a.prettyUnit === 4) return Math.round(a.pretty / 1000 - 273.15) + " °C";
    return String(a.pretty);
}
function benchPoints(result, key) {
    const list = result && result.samples || [], top = Math.max(1, ...list.map(s => Math.max(s.readMBs || 0, s.writeMBs || 0)));
    return list.map(s => (s[key] || 0) / top);
}

if (typeof module !== "undefined") module.exports = { SYSTEM_DRIVE_NOTE, SAMPLES, SAMPLE_SIZES, BY_NAMES, nameChoices, nameNow, helperArgv, binDir, MIB, SCHEMES, FS_TYPES, GPT_TYPES, DOS_TYPES, STANDBY, APM, AAM, MOUNT_OPTIONS, TYPED, TITLES, WARNINGS, KINDS, SELFTESTS, erases, guardOf, request, shortName, confirmMatches, diskTitle, diskIcon, visibleViews, noMedia, viewAt, gone, segmentKey, segmentAt, widths, segmentLabel, fsName, roomAfter,
    mebibytes, defaultMount, partTypes, changes, bootable, plan, ERRORS, errorText, DONE, doneText, JOBS, jobText, isLong, jobPart, ATTRS, healthText, healthActions, ownable, protectText, attrName, attrValue, benchPoints };

const HELPER_SH = '[ -x "$2" ] || "$1" >/dev/null || exit 4; exec "$2" disks';
function helperArgv(repo, bindir) { return ["sh", "-c", HELPER_SH, "sh", repo + "/scripts/files-build.sh", bindir + "/sell-files"]; }
function binDir(env, home) { const d = String(env || ""); return d.charAt(0) === "/" ? d : home + "/.local/bin"; }

const SCHEMES = [
    { id: "gpt", label: "GPT (hiện đại, ổ > 2 TB)" },
    { id: "dos", label: "MBR / DOS (tương thích cũ)" },
    { id: "empty", label: "Trống (không bảng phân vùng)" }
];

const FS_TYPES = [
    { id: "ext4", label: "ext4 (Linux)" },
    { id: "btrfs", label: "btrfs (Linux)" },
    { id: "xfs", label: "XFS (Linux)" },
    { id: "vfat", label: "FAT32 (USB, EFI)" },
    { id: "exfat", label: "exFAT (đa hệ điều hành)" },
    { id: "ntfs", label: "NTFS (Windows)" },
    { id: "f2fs", label: "F2FS (flash)" },
    { id: "swap", label: "Swap (bộ nhớ ảo)" }
];

const PART_TYPES = [
    { id: "0fc63daf-8483-4772-8e79-3d69d8477de4", label: "Linux filesystem" },
    { id: "c12a7328-f81f-11d2-ba4b-00a0c93ec93b", label: "EFI System" },
    { id: "0657fd6d-a4ab-43c4-84e5-0933c84b4f4f", label: "Linux swap" },
    { id: "ebd0a0a2-b9e5-4433-87c0-68b6b72699c7", label: "Microsoft basic data" }
];

function guardOf(block) {
    if (!block) return null;
    return {
        device: String(block.device || ""),
        id: String(block.id || ""),
        size: Number(block.size) || 0,
        uuid: String(block.idUUID || "")
    };
}

function confirmTarget(block) {
    const dev = String(block && block.device || "");
    const idx = dev.lastIndexOf("/");
    return idx >= 0 ? dev.slice(idx + 1) : dev;
}

function confirmMatches(typed, block) {
    const want = confirmTarget(block);
    return !!want && String(typed || "").trim() === want;
}

function diskTitle(view) {
    if (!view || !view.block) return "";
    if (view.drive && view.drive.model) return view.drive.model;
    if (view.block.isLoop && view.block.loopBackingFile) {
        const p = view.block.loopBackingFile;
        const i = p.lastIndexOf("/");
        return (i >= 0 ? p.slice(i + 1) : p) + " (" + confirmTarget(view.block) + ")";
    }
    return view.block.device || "";
}

function segmentLabel(seg, blocks) {
    if (!seg) return "";
    if (seg.kind === "free") return "Trống";
    const b = blocks && seg.blockPath ? blocks[seg.blockPath] : null;
    if (!b) return "";
    const head = b.idLabel || b.partName || ("p" + (b.partNumber || ""));
    const kind = b.isEncrypted ? "LUKS" : (b.idType || "");
    return kind ? (head + " · " + kind) : head;
}

function errorKey(code) {
    switch (code) {
    case "protected": return "Ổ đĩa đang được bảo vệ (chứa hệ thống hoặc swap đang bật)";
    case "blocked": return "Thiết bị bị chặn bởi SELL_DISKS_ONLY";
    case "mismatch": return "Thông tin ổ đĩa đã thay đổi trước khi ghi — đã hủy để bảo vệ dữ liệu";
    case "notfound": return "Không tìm thấy thiết bị";
    case "invalid": return "Tham số không hợp lệ";
    default: return "Thao tác ổ đĩa thất bại";
    }
}

function _line(obj) { return JSON.stringify(obj); }
function refreshLine(id) { return _line({ id, op: "refresh" }); }
function canFormatLine(id, fsType) { return fsType ? _line({ id, op: "canFormat", fsType: String(fsType) }) : ""; }
function mountLine(id, path) { return path ? _line({ id, op: "mount", path }) : ""; }
function unmountLine(id, path) { return path ? _line({ id, op: "unmount", path }) : ""; }
function powerOffLine(id, drivePath) { return drivePath ? _line({ id, op: "powerOff", drivePath }) : ""; }
function loopAttachLine(id, file, readOnly) { return file ? _line({ id, op: "loopAttach", file, readOnly: !!readOnly }) : ""; }
function loopDetachLine(id, path) { return path ? _line({ id, op: "loopDetach", path }) : ""; }

function formatDiskLine(id, block, scheme, eraseZero) {
    if (!block || !block.path || !scheme) return "";
    return _line({ id, op: "formatDisk", path: block.path, scheme: String(scheme), eraseZero: !!eraseZero, guard: guardOf(block) });
}

function formatPartLine(id, block, fsType, label, luks, passphrase, eraseZero) {
    if (!block || !block.path || !fsType) return "";
    if (luks && !passphrase) return "";
    return _line({
        id,
        op: "formatPartition",
        path: block.path,
        fsType: String(fsType),
        label: String(label || ""),
        luks: !!luks,
        passphrase: luks ? String(passphrase) : "",
        eraseZero: !!eraseZero,
        guard: guardOf(block)
    });
}

function createPartLine(id, tableBlock, offset, size, partType, name, fsType, label, luks, passphrase, eraseZero) {
    if (!tableBlock || !tableBlock.path || !(Number(size) > 0)) return "";
    if (luks && !passphrase) return "";
    const payload = {
        id,
        op: "createPartition",
        path: tableBlock.path,
        offset: Math.max(0, Math.floor(Number(offset) || 0)),
        size: Math.floor(Number(size)),
        fsType: String(fsType || ""),
        label: String(label || ""),
        luks: !!luks,
        passphrase: luks ? String(passphrase) : "",
        eraseZero: !!eraseZero,
        guard: guardOf(tableBlock)
    };
    if (partType) payload.partType = String(partType);
    if (name) payload.name = String(name);
    return _line(payload);
}

function deletePartLine(id, block) {
    if (!block || !block.path) return "";
    return _line({ id, op: "deletePartition", path: block.path, guard: guardOf(block) });
}

function editPartLine(id, path, opts) {
    if (!path || !opts) return "";
    const payload = { id, op: "editPartition", path };
    if (opts.name !== undefined) payload.name = String(opts.name);
    if (opts.partType !== undefined) payload.partType = String(opts.partType);
    if (opts.flags !== undefined) payload.flags = Number(opts.flags) || 0;
    if (opts.label !== undefined) payload.label = String(opts.label);
    return _line(payload);
}

function resizePartLine(id, block, newSize) {
    if (!block || !block.path || !(Number(newSize) > 0)) return "";
    return _line({ id, op: "resizePartition", path: block.path, size: Math.floor(Number(newSize)), guard: guardOf(block) });
}

function checkFsLine(id, path) { return path ? _line({ id, op: "checkFS", path }) : ""; }
function repairFsLine(id, path) { return path ? _line({ id, op: "repairFS", path }) : ""; }
function takeOwnerLine(id, path) { return path ? _line({ id, op: "takeOwnership", path }) : ""; }
function unlockLine(id, path, passphrase) { return path && passphrase ? _line({ id, op: "unlock", path, passphrase: String(passphrase) }) : ""; }
function lockLine(id, path) { return path ? _line({ id, op: "lock", path }) : ""; }
function changePassLine(id, path, oldPass, newPass) { return path && oldPass && newPass ? _line({ id, op: "changePassphrase", path, passphrase: String(oldPass), newPassphrase: String(newPass) }) : ""; }
function swapLine(id, path, start) { return path ? _line({ id, op: start ? "swapStart" : "swapStop", path }) : ""; }
function crypttabLine(id, path, enable) { return path ? _line({ id, op: "setCrypttab", path, luks: !!enable }) : ""; }
function smartDetailLine(id, drivePath) { return drivePath ? _line({ id, op: "smartDetail", drivePath }) : ""; }
function smartTestLine(id, drivePath, kind) { return drivePath && kind ? _line({ id, op: "smartTest", drivePath, kind }) : ""; }
function driveConfigLine(id, drivePath, standbyNow, writeCache) {
    if (!drivePath) return "";
    const p = { id, op: "driveConfig", drivePath, standbyNow: !!standbyNow };
    if (writeCache !== null && writeCache !== undefined) p.writeCache = !!writeCache;
    return _line(p);
}
function backupLine(id, path, file) { return path && file ? _line({ id, op: "backupImage", path, file }) : ""; }
function restoreLine(id, block, file) { return block && block.path && file ? _line({ id, op: "restoreImage", path: block.path, file, guard: guardOf(block) }) : ""; }
function benchmarkLine(id, block, writeMode) {
    if (!block || !block.path) return "";
    return _line({ id, op: "benchmark", path: block.path, writeMode: !!writeMode, guard: writeMode ? guardOf(block) : undefined });
}

if (typeof module !== "undefined") {
    module.exports = {
        helperArgv,
        binDir,
        SCHEMES,
        FS_TYPES,
        PART_TYPES,
        guardOf,
        confirmTarget,
        confirmMatches,
        diskTitle,
        segmentLabel,
        errorKey,
        refreshLine,
        canFormatLine,
        mountLine,
        unmountLine,
        powerOffLine,
        loopAttachLine,
        loopDetachLine,
        formatDiskLine,
        formatPartLine,
        createPartLine,
        deletePartLine,
        editPartLine,
        resizePartLine,
        checkFsLine,
        repairFsLine,
        takeOwnerLine,
        unlockLine,
        lockLine,
        changePassLine,
        swapLine,
        crypttabLine,
        smartDetailLine,
        smartTestLine,
        driveConfigLine,
        backupLine,
        restoreLine,
        benchmarkLine
    };
}

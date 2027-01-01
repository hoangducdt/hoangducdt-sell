const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../lib/disks.js");

test("disk manager launchers import the Quickshell singleton used on click", () => {
    for (const file of ["apps/files/PlacesBar.qml", "dashboard/StorageView.qml"]) {
        const qml = require("node:fs").readFileSync(require.resolve("../modules/" + file), "utf8");
        assert.match(qml, /^import Quickshell$/m, file);
        assert.match(qml, /Quickshell\.execDetached\((FB\.unpicked\()?\[Quickshell\.shellPath\("scripts\/app\.sh"\), "disks"\]\)/, file);
    }
});

test("a dialog of the disk manager puts the cursor in its first field; Enter works except where data is erased", () => {
    const qml = require("node:fs").readFileSync(require.resolve("../modules/apps/disks/DisksDialogs.qml"), "utf8");
    assert.match(qml, /open = true;\s+Qt\.callLater\(aim\);/);
    assert.match(qml, /function enter\(\): void \{ if \(ready && !typed\) accepted\(\); \}/);
    const ids = [...qml.matchAll(/LabeledField \{\s+id: (\w+)/g)].map(m => m[1]);
    assert.equal(ids.length, (qml.match(/^ {4}LabeledField \{/gm) || []).length);
    assert.deepEqual(qml.match(/fields: \[([^\]]+)\]/)[1].split(", "), ids);
    assert.equal((qml.match(/onSent: root\.enter\(\)/g) || []).length, ids.length);
});
test("an empty card reader offers nothing to erase or read", () => {
    assert.equal(D.noMedia({ size: 0 }), true);
    assert.equal(D.noMedia({ size: 4096 }), false);
    assert.equal(D.noMedia(null), false);
});

const M = D.MIB;
const disk = { path: "/b/sdy", device: "/dev/sdy", id: "by-id-sdy", size: 600 * M, idUUID: "u0", tableType: "gpt" };
const part = { path: "/b/sdy1", device: "/dev/sdy1", id: "p1", size: 200 * M, idUUID: "u1", idType: "ext4", idLabel: "Mot", hasFilesystem: true, isPartition: true, partTable: "/b/sdy", bootable: true, partType: "x", partName: "" };
const view = { block: disk, segments: [{ kind: "part", blockPath: "/b/sdy1", offset: M, size: 200 * M, frac: 0.33 }, { kind: "free", offset: 201 * M, size: 398 * M, frac: 0.66 }] };

test("what destroys data needs the exact device name", () => {
    for (const mode of D.TYPED) {
        const form = { scheme: "gpt", fsType: "ext4", file: "/a.img" };
        assert.equal(D.plan(mode, disk, form, view), null, mode);
        assert.equal(D.plan(mode, disk, { ...form, typed: "sdy1" }, view), null, mode);
        assert.ok(D.plan(mode, disk, { ...form, typed: " sdy " }, view), mode);
    }
    assert.equal(D.confirmMatches("", {}), false);
});

test("what writes carries the identity of the device", () => {
    const r = JSON.parse(D.request(7, "formatDisk", disk, { scheme: "gpt" }));
    assert.deepEqual(r, { id: 7, op: "formatDisk", scheme: "gpt", path: "/b/sdy", guard: { device: "/dev/sdy", id: "by-id-sdy", size: 600 * M, uuid: "u0" } });
    assert.equal(JSON.parse(D.request(8, "mount", part)).guard, undefined);
    for (const op of ["takeOwnership", "createPartition", "deletePartition", "editPartition", "resizePartition", "restoreImage", "formatPartition", "benchmark"]) assert.ok(JSON.parse(D.request(1, op, part)).guard, op);
});

test("a new password is typed twice", () => {
    const f = { typed: "sdy1", fsType: "ext4", luks: true, pass: "a b", again: "a" };
    assert.equal(D.plan("formatPart", part, f, view), null);
    assert.equal(D.plan("formatPart", part, { ...f, again: "a b" }, view).passphrase, "a b");
    assert.equal(D.plan("changePass", part, { old: "x", pass: "n", again: "m" }, view), null);
    assert.equal(D.plan("changePass", part, { old: "x", pass: "n", again: "n" }, view).newPassphrase, "n");
    assert.equal(D.plan("formatPart", part, { ...f, luks: false }, view).passphrase, "");
});

test("a new partition stays inside the free space", () => {
    const f = { size: "100", room: 398 * M, offset: 201 * M, fsType: "xfs", kind: "" };
    assert.equal(D.plan("createPart", disk, f, view).size, 100 * M);
    assert.equal(D.plan("createPart", disk, { ...f, size: "4000" }, view), null);
    assert.equal(D.plan("createPart", disk, { ...f, size: "x" }, view), null);
    assert.deepEqual(D.plan("createPart", disk, { ...f, kind: "extended", luks: true, pass: "1", again: "1" }, view), { op: "createPartition", offset: 201 * M, size: 100 * M, kind: "extended", partType: "0x05" });
});

test("resize: up to the free space behind it, smaller only with a file system", () => {
    assert.equal(D.roomAfter(view, part), 598 * M);
    assert.equal(D.plan("resizePart", part, { size: "598" }, view).size, 598 * M);
    assert.equal(D.plan("resizePart", part, { size: "599" }, view), null);
    assert.equal(D.plan("resizePart", part, { size: "200" }, view), null);
    assert.equal(D.plan("resizePart", part, { size: "100" }, view).size, 100 * M);
    assert.equal(D.plan("resizePart", { ...part, hasFilesystem: false, idType: "crypto_LUKS" }, { size: "100" }, view), null);
});

test("edit sends only what changed", () => {
    const same = { name: "", partType: "x", label: "Mot", boot: true };
    assert.equal(D.plan("editPart", part, same, view), null);
    assert.deepEqual(D.changes(part, { ...same, boot: false }), { boot: false });
    assert.deepEqual(D.changes({ ...part, bootable: false }, same), { boot: true });
    assert.deepEqual(D.changes(part, { ...same, label: "Hai" }), { label: "Hai" });
    assert.equal(D.partTypes(part, { "/b/sdy": { tableType: "dos" } }), D.DOS_TYPES);
});

test("the chosen drive and partition are kept by path, not by place in the list", () => {
    const other = { block: { path: "/b/sda", device: "/dev/sda" }, segments: [] };
    assert.equal(D.viewAt([other, view], "/b/sdy"), view);
    assert.equal(D.viewAt([other], "/b/sdy"), other);
    assert.equal(D.segmentAt(view, "part:/b/sdy1").blockPath, "/b/sdy1");
    assert.equal(D.segmentAt(view, "gone").kind, "part");
    const gap = { kind: "free", offset: 0, size: 1048576 }, boot = { kind: "part", blockPath: "/b/p1", size: 4e9 }, root = { kind: "part", blockPath: "/b/p2", size: 4e11 };
    assert.equal(D.segmentAt({ segments: [gap, boot, root] }, ""), root, "a disk opens on its largest partition, not on the sliver before it");
    assert.equal(D.segmentAt({ segments: [gap] }, ""), gap);
});

test("map widths fill the row and stay readable", () => {
    const w = D.widths([{ frac: 0.001 }, { frac: 0 }, { frac: 0.9 }], 508, 4, 64);
    assert.equal(Math.round(w.reduce((a, b) => a + b)), 500);
    assert.ok(w[0] >= 64 && w[1] >= 64 && w[2] > 300);
    assert.equal(Math.round(D.widths(Array(20).fill({ frac: 0.05 }), 276, 4, 64)[0]), 10);
    assert.deepEqual(D.widths([], 100, 4, 64), []);
});

test("words: errors, results, values", () => {
    assert.equal(D.errorText("busy"), D.ERRORS.busy);
    assert.equal(D.errorText("?"), "Thao tác ổ đĩa thất bại");
    assert.equal(D.doneText({ op: "checkFS", clean: false }), "Hệ tệp có lỗi, nên bấm Sửa lỗi");
    assert.equal(D.attrValue({ name: "temperature-celsius-2", pretty: 313150, prettyUnit: 4 }), "40 °C");
    assert.equal(D.attrValue({ name: "wctemp", pretty: 343 }), "70 °C");
    assert.equal(D.attrValue({ name: "cctemp", pretty: 0 }), "—");
    for (const name of ["wctemp", "cctemp", "warning_temp_time", "critical_temp_time"]) assert.notEqual(D.attrName(name), name.replace(/_/g, " "));
    assert.equal(D.healthText({ failing: true, unread: true }), "Ổ sắp hỏng, sao lưu ngay");
    assert.equal(D.healthText({ failing: false, unread: true }), "Không đọc được sức khoẻ của ổ");
    assert.equal(D.healthText({ failing: false, unread: true, off: true }), "SMART đang tắt nên chưa biết sức khoẻ của ổ");
    assert.deepEqual(D.healthActions({ off: true }).map(x => x.id), ["enable"]);
    assert.deepEqual(D.healthActions({}).map(x => x.id), ["short", "extended", "abort"]);
    assert.deepEqual(D.healthActions(null), []);
    for (const t of ["ext4", "btrfs", "xfs", "f2fs"]) assert.equal(D.ownable({ idType: t }), true, t);
    for (const t of ["vfat", "exfat", "ntfs", ""]) assert.equal(D.ownable({ idType: t }), false, t);
    assert.equal(D.ownable(null), false);
    const own = { device: "/dev/sdb1", idType: "ext4" };
    assert.equal(D.plan("ownAll", own, { typed: "" }, null), null);
    assert.equal(D.plan("ownAll", own, { typed: "sda1" }, null), null);
    assert.deepEqual(D.plan("ownAll", own, { typed: "sdb1" }, null), { op: "takeOwnership", recursive: true });
    assert.deepEqual(D.protectText({ protectReason: "/var/lib/docker" }), ["Ổ này đang được gắn ở %1 cho dịch vụ của máy nên không định dạng hay xoá được ở đây.", "/var/lib/docker"]);
    for (const r of ["/", "/home", "/boot", ""]) assert.match(D.protectText({ protectReason: r })[0], /đang chạy hệ thống/);
    assert.match(D.protectText({ protectReason: "swap" })[0], /swap/);
    assert.equal(D.healthText({ failing: false }), "Ổ còn tốt");
    assert.equal(D.attrValue({ name: "power-on-hours", pretty: 32400000000, prettyUnit: 2 }), "9000 h");
    assert.deepEqual(D.jobPart({ jobs: [{ operation: "format-mkfs", progress: 0.4, known: true }] }), { op: "format-mkfs", part: 0.4 });
    assert.equal(D.defaultMount({ idLabel: "Dữ liệu", idUUID: "9" }), "/mnt/D__li_u");
    assert.equal(D.defaultMount({ idLabel: "", idUUID: "9" }), "/mnt/9");
});

test("disks: a name already taken and an unknown system disk have their own words", () => {
    assert.match(D.errorText("exists"), /chưa ghi gì/);
    assert.match(D.errorText("noroot"), /ảnh đĩa/);
    assert.ok(D.SYSTEM_DRIVE_NOTE.length > 0);
});

test("a file system without a partition of its own can get a new label", () => {
    const b = { path: "/dm", device: "/dev/dm-0", idLabel: "cũ" };
    assert.equal(D.plan("label", b, { label: "cũ" }), null);
    assert.deepEqual(D.plan("label", b, { label: "mới" }), { op: "editPartition", label: "mới" });
});

test("measuring sends how often and how much", () => {
    assert.deepEqual(D.plan("bench", { path: "/x" }, { samples: 100, sampleSize: D.MIB }), { op: "benchmark", samples: 100, sampleSize: D.MIB });
    assert.equal(D.plan("benchWrite", { device: "/dev/sdb1" }, { samples: 1, sampleSize: 1, typed: "sdb" }), null);
    assert.equal(D.plan("benchWrite", { device: "/dev/sdb1" }, { samples: 20, sampleSize: 1, typed: "sdb1" }).samples, 20);
});

test("fstab: the name in use is chosen, an unknown one is kept", () => {
    const names = [{ by: "uuid", source: "UUID=1" }, { by: "label", source: "LABEL=a" }];
    assert.equal(D.nameNow({ names }), "uuid");
    assert.equal(D.nameNow({ names, fstab: { source: "LABEL=a" } }), "label");
    assert.equal(D.nameNow({ names, fstab: { source: "PARTLABEL=z" } }), "");
    assert.deepEqual(D.nameChoices({ names }).map(x => x.hint), ["UUID=1", "LABEL=a"]);
    assert.equal(D.plan("fstab", {}, { on: true, dir: "/mnt/a", options: "x", by: "label" }).by, "label");
    const { DICT } = require("../lib/i18n.js");
    for (const s of Object.values(D.BY_NAMES)) assert.ok(DICT[s], s);
});

test("a second press never confirms for another target, and only the left button confirms", () => {
    const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const chip = read("components/Chip.qml"), confirm = read("components/ConfirmChip.qml");
    assert.match(chip, /StateLayer \{[^}]*acceptedButtons: Qt\.LeftButton\b/);
    assert.match(confirm, /property var subject/);
    assert.match(confirm, /AskTwice \{[^}]*subject: root\.subject/);
    const win = read("modules/apps/disks/DisksWindow.qml");
    const chips = win.match(/ConfirmChip \{.*/g);
    assert.equal(chips.length, 2);
    for (const c of chips) assert.match(c, /subject: /);
    assert.match(read("modules/apps/files/ArchiveDialog.qml"), /ConfirmChip \{[^\n]*subject: root\.selectedPaths/);
    assert.match(win, /dialog\.show\("ownAll"/);
});

test("a dialog about a drive that was pulled out, or whose name now belongs to another drive, closes and says so", () => {
    const b = { path: "/b/sdx1", id: "by-x1", drive: "/d/x" }, y = { path: "/b/sdy", id: "by-y", drive: "/d/y" }, drives = { "/d/x": {}, "/d/y": {} };
    const snap = { blocks: { "/b/sdx1": b, "/b/sdy": y }, drives };
    assert.equal(D.gone(b, { path: "/d/x" }, snap), false);
    assert.equal(D.gone(Object.assign({}, b, { idLabel: "old" }), { path: "/d/x" }, snap), false);
    assert.equal(D.gone(b, { path: "/d/x" }, { blocks: { "/b/sdy": y }, drives: { "/d/y": {} } }), true);
    assert.equal(D.gone(b, { path: "/d/x" }, { blocks: { "/b/sdx1": { path: "/b/sdx1", id: "by-z", drive: "/d/z" } }, drives }), true);
    assert.equal(D.gone(null, { path: "/d/z" }, snap), true);
    assert.equal(D.gone(null, { path: "/d/y" }, snap), false);
    assert.equal(D.gone(null, null, snap), false);
    assert.equal(D.gone(b, null, null), false, "a helper that stopped says nothing about the drives");
    const w = require("fs").readFileSync(require("path").join(__dirname, "../modules/apps/disks/DisksWindow.qml"), "utf8");
    assert.match(w, /if \(dialog\.open && dialog\.mode !== "newImage" && D\.gone\(dialog\.block, dialog\.drive, s\)\) \{ dialog\.quit\(\); win\.say\(I18n\.tr\("Ổ hoặc phân vùng này không còn nữa, chưa làm gì"\), true\); \}/);
});

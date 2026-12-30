const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/disks.js");

const blk = {
    path: "/org/freedesktop/UDisks2/block_devices/loop3",
    device: "/dev/loop3",
    id: "loop-3-id",
    size: 134217728,
    idUUID: "uuid-3",
    isLoop: true,
    loopBackingFile: "/tmp/test.img"
};

test("guardOf + confirmTarget + confirmMatches require exact drive name", () => {
    assert.deepEqual(D.guardOf(blk), { device: "/dev/loop3", id: "loop-3-id", size: 134217728, uuid: "uuid-3" });
    assert.equal(D.confirmTarget(blk), "loop3");
    assert.equal(D.confirmMatches("loop3", blk), true);
    assert.equal(D.confirmMatches("loop30", blk), false);
    assert.equal(D.confirmMatches("", blk), false);
    assert.equal(D.diskTitle({ block: blk }), "test.img (loop3)");
});

test("destructive request builders always embed Guard and enforce passphrase for LUKS", () => {
    const fd = JSON.parse(D.formatDiskLine(1, blk, "gpt", true));
    assert.equal(fd.op, "formatDisk");
    assert.equal(fd.eraseZero, true);
    assert.equal(fd.guard.device, "/dev/loop3");

    assert.equal(D.formatPartLine(2, blk, "ext4", "Data", true, "", false), "");
    const fp = JSON.parse(D.formatPartLine(2, blk, "ext4", "Data", true, "secret", false));
    assert.equal(fp.luks, true);
    assert.equal(fp.passphrase, "secret");
    assert.equal(fp.guard.uuid, "uuid-3");

    const cp = JSON.parse(D.createPartLine(3, blk, 1048576, 67108864, "", "data", "btrfs", "Work", false, "", false));
    assert.equal(cp.op, "createPartition");
    assert.equal(cp.fsType, "btrfs");
    assert.equal(cp.guard.size, 134217728);

    const dp = JSON.parse(D.deletePartLine(4, blk));
    assert.equal(dp.op, "deletePartition");
    assert.equal(dp.guard.id, "loop-3-id");

    const rst = JSON.parse(D.restoreLine(5, blk, "/tmp/in.img"));
    assert.equal(rst.op, "restoreImage");
    assert.equal(rst.guard.device, "/dev/loop3");
});

test("segmentLabel, errorKey, and non-destructive builders", () => {
    assert.equal(D.segmentLabel({ kind: "free" }, {}), "Trống");
    assert.equal(D.segmentLabel({ kind: "part", blockPath: "/p1" }, { "/p1": { partNumber: 1, idType: "ext4", idLabel: "Home" } }), "Home · ext4");
    assert.equal(D.errorKey("protected"), "Ổ đĩa đang được bảo vệ (chứa hệ thống hoặc swap đang bật)");
    assert.equal(JSON.parse(D.swapLine(6, "/p2", true)).op, "swapStart");
    assert.equal(JSON.parse(D.crypttabLine(7, "/p2", true)).op, "setCrypttab");
    assert.equal(JSON.parse(D.smartTestLine(8, "/d1", "short")).kind, "short");
    assert.equal(JSON.parse(D.driveConfigLine(9, "/d1", false, true)).writeCache, true);
});

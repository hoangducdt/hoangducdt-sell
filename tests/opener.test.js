// "Open folder" buttons: when the folder handler is a terminal (kitty registers kitty-open.desktop
// for inode/directory, and it wins when mimeapps.list names nothing) a file manager opens instead.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const O = require("../lib/opener.js");

function run(defaultApp, tools) {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "opener-"));
    const log = path.join(bin, "log");
    const stub = (name, body) => fs.writeFileSync(path.join(bin, name), "#!/bin/sh\n" + body + "\n", { mode: 0o755 });
    stub("xdg-mime", `echo "${defaultApp}"`);
    for (const t of tools) stub(t, `echo "${t} $*" >> "${log}"`);
    const argv = O.dirArgv("/run/media/u/My Stick");
    assert.equal(argv[0], "sh");
    execFileSync("/bin/sh", argv.slice(1), { env: { PATH: bin } });   // only the stubs: never a real file manager
    const out = fs.readFileSync(log, "utf8").trim();
    fs.rmSync(bin, { recursive: true });
    return out;
}

test("opener: kitty as the folder handler → a file manager opens the folder", () => {
    assert.equal(run("kitty-open.desktop", ["xdg-open", "nautilus"]), "nautilus /run/media/u/My Stick");
});
test("opener: no folder handler → a file manager", () => {
    assert.equal(run("", ["xdg-open", "thunar"]), "thunar /run/media/u/My Stick");
});
test("opener: a file manager as the handler → xdg-open (the user's choice)", () => {
    assert.equal(run("org.gnome.Nautilus.desktop", ["xdg-open", "nautilus"]), "xdg-open /run/media/u/My Stick");
});
test("opener: no file manager installed → xdg-open anyway", () => {
    assert.equal(run("kitty-open.desktop", ["xdg-open"]), "xdg-open /run/media/u/My Stick");
});
test("opener: only absolute paths (no option injection)", () => {
    assert.equal(O.dirArgv("-x"), null);
    assert.equal(O.dirArgv(""), null);
    assert.equal(O.dirArgv("/a/b")[0], "sh");
});

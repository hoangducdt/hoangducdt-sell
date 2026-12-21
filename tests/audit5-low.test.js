const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("config writers: the temp file beside the real one is removed on exit (audit 5 R1#14)", () => {
    for (const f of ["scripts/niri-cfg-write.sh", "scripts/app-cfg-write.sh"])
        assert.match(src(f), /trap 'rm -rf "\$work"; \[ -z "\$tmp" \] \|\| rm -f -- "\$tmp"' EXIT/, f);
});

test("dashboard: the seconds clock runs only while it shows (audit 5 R5#3)", () => {
    assert.match(src("modules/dashboard/Overview.qml"), /SystemClock \{ id: clock; precision: SystemClock\.Seconds; enabled: root\.active \}/);
});

test("smoke test log: no fixed name in /tmp (audit 5 R2#14)", () => {
    for (const f of ["scripts/quickshell-next.sh", ".github/workflows/quickshell-next.yml"]) assert.doesNotMatch(src(f), /\/tmp\/smoke\.log/, f);
});

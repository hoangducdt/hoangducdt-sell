// Background singletons only exist once something reads them: the ones that must run from the start
// are touched in shell.qml's Component.onCompleted (6.52.2 auto-rotate was missed: it rotated only
// after Settings / the system panel had been opened once).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

test("shell.qml starts the background services that react on their own", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "shell.qml"), "utf8");
    const list = (src.match(/void \[([^\]]*)\]/) || [])[1] || "";
    for (const s of ["AutoRotate", "Hooks"]) assert.match(list, new RegExp("\\b" + s + "\\."), s + " missing");
});

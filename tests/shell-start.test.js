const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

test("shell.qml starts the background services that react on their own", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "shell.qml"), "utf8");
    const list = (src.match(/void \[([^\]]*)\]/) || [])[1] || "";
    for (const s of ["AutoRotate", "Hooks"]) assert.match(list, new RegExp("\\b" + s + "\\."), s + " missing");
});

"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.join(__dirname, "../scripts/browser-link.sh"), file = "io.github.hoangducdt.sell_get.json";

test("the bridge is written only for browsers that are there, can be run, and goes away whole", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell link-"));
    try {
        const env = { PATH: process.env.PATH, HOME: home };
        const edge = path.join(home, ".config/microsoft-edge"), fox = path.join(home, ".config/mozilla"), other = path.join(edge, "NativeMessagingHosts/other.json");
        fs.mkdirSync(path.dirname(other), { recursive: true });
        fs.mkdirSync(fox, { recursive: true });
        fs.writeFileSync(other, "{}");
        fs.mkdirSync(path.join(home, ".local/bin"), { recursive: true });
        fs.writeFileSync(path.join(home, ".local/bin/sell-get"), `#!/bin/sh\n[ "$1" = pack ] && echo ${"a".repeat(32)} 1.2.3 || echo "$1"\n`, { mode: 0o755 });
        const go = (...a) => { const r = spawnSync("bash", [script, ...a], { env, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
        go(); go();
        const a = JSON.parse(fs.readFileSync(path.join(edge, "NativeMessagingHosts", file))), b = JSON.parse(fs.readFileSync(path.join(fox, "native-messaging-hosts", file)));
        assert.equal(a.allowed_origins[0], `chrome-extension://${"a".repeat(32)}/`);
        const mine = path.join(edge, "External Extensions", `${"a".repeat(32)}.json`), theirs = path.join(edge, "External Extensions/other.json");
        assert.equal(JSON.parse(fs.readFileSync(mine)).external_version, "1.2.3");
        fs.writeFileSync(theirs, "{}");
        assert.deepEqual(b.allowed_extensions, ["sell-get@hoangducdt.github.io"]);
        assert.equal(spawnSync(a.path, ["chrome-extension://x/"], { encoding: "utf8" }).stdout, "browser\n");
        assert.ok(!fs.existsSync(path.join(home, ".config/BraveSoftware")));
        go("--remove");
        assert.deepEqual(fs.readdirSync(path.dirname(other)), ["other.json"]);
        assert.ok(!fs.existsSync(a.path));
        assert.deepEqual(fs.readdirSync(path.dirname(mine)), ["other.json"]);
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

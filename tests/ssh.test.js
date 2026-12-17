const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const S = require("../lib/ssh.js");

const text = [
    "@config /h/.ssh/config",
    "# comment",
    "Host web web-alias",
    "  HostName 10.0.0.5",
    "  User deploy",
    "  Port 2222",
    "Host *.internal !bad",
    "  User x",
    "Host=pi",
    "  hostname raspberrypi.local",
    "Match host foo",
    "  User nobody",
    "@known /h/.ssh/known_hosts",
    "github.com,140.82.112.3 ssh-ed25519 AAAA",
    "[git.example.org]:2200 ssh-ed25519 AAAA",
    "|1|abc=|def= ssh-rsa AAAA",
    "@cert-authority *.corp ssh-rsa AAAA",
    "10.0.0.5 ssh-ed25519 AAAA",
    "-oProxyCommand=evil ssh-rsa AAAA",
    "@pub /h/.ssh/id_ed25519.pub",
    "ssh-ed25519 AAAAC3Nz me@laptop",
    "@pub /h/.ssh/bad.pub",
    "not a key"
].join("\n");

test("parse: config hosts (no patterns), known_hosts (no hashed / CA / option-like), keys", () => {
    const r = S.parse(text);
    assert.deepEqual(r.hosts.map(h => h.name), ["web", "web-alias", "pi", "github.com", "140.82.112.3", "git.example.org"]);
    const web = r.hosts[0];
    assert.equal(web.host, "10.0.0.5");
    assert.equal(web.user, "deploy");
    assert.equal(web.port, "2222");
    assert.equal(web.from, "config");
    assert.equal(r.hosts[2].host, "raspberrypi.local");
    const git = r.hosts.find(h => h.name === "git.example.org");
    assert.equal(git.port, "2200");
    assert.equal(git.from, "known");
    assert.deepEqual(r.keys, [{ file: "/h/.ssh/id_ed25519.pub", name: "id_ed25519", type: "ssh-ed25519", comment: "me@laptop", line: "ssh-ed25519 AAAAC3Nz me@laptop" }]);
    assert.deepEqual(S.parse(""), { hosts: [], keys: [] });
});

test("sshArgv: config alias as is, known host with its port, refuses option-like / odd names", () => {
    assert.deepEqual(S.sshArgv({ name: "web", from: "config", port: "2222" }), ["ssh", "--", "web"]);
    assert.deepEqual(S.sshArgv({ name: "git.example.org", from: "known", port: "2200" }), ["ssh", "-p", "2200", "--", "git.example.org"]);
    assert.deepEqual(S.sshArgv({ name: "user@host.lan" }), ["ssh", "--", "user@host.lan"]);
    assert.equal(S.sshArgv({ name: "-oProxyCommand=x" }), null);
    assert.equal(S.sshArgv({ name: "a b" }), null);
    assert.equal(S.sshArgv({ name: "h", from: "known", port: "22x" }), null);
});

test("typed: a typed user@host[:port] not in the list becomes a target", () => {
    assert.deepEqual(S.typed("root@1.2.3.4"), { name: "root@1.2.3.4", from: "typed", host: "1.2.3.4", user: "root", port: "" });
    assert.deepEqual(S.typed("box:2201"), { name: "box", from: "typed", host: "box", user: "", port: "2201" });
    assert.equal(S.typed(""), null);
    assert.equal(S.typed("-oX"), null);
    assert.equal(S.typed("two words"), null);
});

test("LIST_SH: reads config + Include (glob, relative), known_hosts and keys from a fake HOME", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sell-ssh-"));
    const d = path.join(home, ".ssh");
    fs.mkdirSync(path.join(d, "conf.d"), { recursive: true });
    fs.writeFileSync(path.join(d, "config"), "Include conf.d/*.conf ~/.ssh/extra\nHost main\n");
    fs.writeFileSync(path.join(d, "conf.d", "a.conf"), "Host inc-a\n");
    fs.writeFileSync(path.join(d, "extra"), "Host inc-b\n");
    fs.writeFileSync(path.join(d, "known_hosts"), "kh.example ssh-ed25519 AAAA\n");
    fs.writeFileSync(path.join(d, "id_rsa.pub"), "ssh-rsa AAAAB3 u@h\n");
    fs.writeFileSync(path.join(d, "id_rsa"), "PRIVATE\n");
    try {
        const r = spawnSync("sh", ["-c", S.LIST_SH], { env: { HOME: home, PATH: process.env.PATH }, encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!r.stdout.includes("PRIVATE"));
        const p = S.parse(r.stdout);
        assert.deepEqual(p.hosts.map(h => h.name).sort(), ["inc-a", "inc-b", "kh.example", "main"]);
        assert.equal(p.keys[0].name, "id_rsa");
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
    const empty = spawnSync("sh", ["-c", S.LIST_SH], { env: { HOME: "/nonexistent-sell", PATH: process.env.PATH }, encoding: "utf8" });
    assert.equal(empty.status, 0);
    assert.deepEqual(S.parse(empty.stdout), { hosts: [], keys: [] });
});

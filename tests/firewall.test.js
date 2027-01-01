const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const F = require("../lib/firewall.js");

const USER = `*filter
:ufw-user-input - [0:0]
### RULES ###

### tuple ### allow tcp 27040 0.0.0.0/0 any 192.168.0.0/16 Steam - in
-A ufw-user-input -p tcp --dport 27040 -s 192.168.0.0/16 -j ACCEPT -m comment --comment 'dapp_Steam'
### tuple ### allow udp 27031:27036 0.0.0.0/0 any 192.168.0.0/16 Steam - in
### tuple ### allow tcp 53317 0.0.0.0/0 any 192.168.0.0/16 in
### tuple ### allow udp 53317 0.0.0.0/0 any 192.168.0.0/16 in
### tuple ### allow tcp 53317 0.0.0.0/0 any 10.0.0.0/8 in
### tuple ### allow udp 53317 0.0.0.0/0 any 10.0.0.0/8 in
### tuple ### allow tcp 53317 0.0.0.0/0 any 172.16.0.0/12 in
### tuple ### allow udp 53317 0.0.0.0/0 any 172.16.0.0/12 in
### tuple ### allow tcp 22 0.0.0.0/0 any 0.0.0.0/0 in comment=7373682d
### tuple ### deny tcp 23 0.0.0.0/0 any 0.0.0.0/0 in
### tuple ### allow tcp 443 0.0.0.0/0 any 0.0.0.0/0 out
### END RULES ###
`;
const USER6 = "### tuple ### allow tcp 22 ::/0 any ::/0 in\n";

test("enabled / parseRules: incoming rules, 0.0.0.0/0 and ::/0 as any, apps, comments; others skipped", () => {
    assert.ok(F.enabled("# x\nENABLED=yes\nLOGLEVEL=low\n"));
    assert.ok(!F.enabled("ENABLED=no\n"));
    assert.ok(!F.enabled("#ENABLED=yes\n"));
    const r = F.parseRules(USER + USER6);
    assert.strictEqual(r.length, 11);
    assert.deepStrictEqual(r[0], { action: "allow", proto: "tcp", port: "", app: "Steam", src: "192.168.0.0/16" });
    assert.deepStrictEqual(r[8], { action: "allow", proto: "tcp", port: "22", app: "", src: "any" });
    assert.ok(!r.some(x => x.port === "443"), "outgoing left out");
    assert.deepStrictEqual(F.parseRules("junk\n### tuple ### allow tcp\n"), []);
});

test("groups: one row per port / app, the LAN recognised, a v4 + v6 pair one rule; deny left out", () => {
    const g = F.groups(F.parseRules(USER + USER6));
    assert.deepStrictEqual(g.map(x => x.key), ["22", "53317", "app:Steam"]);
    assert.deepStrictEqual(g[0].specs, ["22/tcp/any"]);
    assert.ok(g[1].lan);
    assert.deepStrictEqual(g[1].protos, ["tcp", "udp"]);
    assert.strictEqual(g[1].specs.length, 6);
    assert.deepStrictEqual(g[2].specs, ["app:Steam/192.168.0.0/16"]);
    assert.ok(!g[2].lan);
});

test("presets: LocalSend on from the installer's rules; SSH on when open to anywhere; KDE Connect off", () => {
    const r = F.parseRules(USER + USER6), on = id => F.presetOn(r, F.PRESETS.find(p => p.id === id));
    assert.ok(on("localsend"));
    assert.ok(on("ssh"));
    assert.ok(!on("kdeconnect"));
    assert.ok(!on("vnc"));
    for (const p of F.PRESETS) assert.ok(p.specs.every(F.specOk), p.id);
});

test("specsFor / specOk / helperArgv: only checked forms reach pkexec", () => {
    assert.deepStrictEqual(F.specsFor("8080", "tcp", "any"), ["8080/tcp/any"]);
    assert.deepStrictEqual(F.specsFor(" 6000-6010 ", "both", "lan").length, 6);
    assert.strictEqual(F.specsFor("6000-6010", "udp", "lan")[0], "6000:6010/udp/192.168.0.0/16");
    for (const bad of [["0", "tcp", "any"], ["65536", "tcp", "any"], ["10:5", "tcp", "any"], ["22;id", "tcp", "any"], ["22", "icmp", "any"], ["22", "tcp", "world"], ["", "tcp", "any"]])
        assert.strictEqual(F.specsFor(...bad), null, JSON.stringify(bad));
    for (const ok of ["22/tcp/any", "22/any/any", "1714:1764/udp/10.0.0.0/8", "app:Steam/192.168.0.0/16", "80/tcp/fe80::/10", "80/tcp/203.0.113.7"])
        assert.ok(F.specOk(ok), ok);
    for (const bad of ["1714:1764/any/any", "22/tcp/evil host", "app:x y/any", "app:$(id)/any", "22/tcp", "22/tcp/any\n", "abc/tcp/any"])
        assert.ok(!F.specOk(bad), bad);
    assert.deepStrictEqual(F.helperArgv("enable"), ["pkexec", F.HELPER, "enable"]);
    assert.deepStrictEqual(F.helperArgv("add", ["22/tcp/any"]), ["pkexec", F.HELPER, "add", "22/tcp/any"]);
    assert.strictEqual(F.helperArgv("add", []), null);
    assert.strictEqual(F.helperArgv("add", ["22/tcp/any", "bad"]), null);
    assert.strictEqual(F.helperArgv("reset", ["22/tcp/any"]), null);
    assert.strictEqual(F.helperArgv("add", Array(25).fill("22/tcp/any")), null);
});

function run(args) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-fw-")), log = path.join(d, "ufw.log"), ufw = path.join(d, "ufw");
    fs.writeFileSync(ufw, `#!/bin/sh\nprintf '%s|' "$@" >> "${log}"; echo >> "${log}"\n`, { mode: 0o755 });
    const r = spawnSync("bash", [path.join(__dirname, "../scripts/firewall.sh"), ...args], { encoding: "utf8", env: { ...process.env, FW_UFW: ufw } });
    const calls = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : [];
    fs.rmSync(d, { recursive: true, force: true });
    return { status: r.status, calls };
}

test("firewall.sh: enable / disable / add / del run ufw with checked words; a bad spec changes nothing", () => {
    assert.deepStrictEqual(run(["enable"]).calls, ["--force|enable|"]);
    assert.deepStrictEqual(run(["disable"]).calls, ["disable|"]);
    const a = run(["add", "53317/tcp/192.168.0.0/16", "22/any/any", "app:Steam/10.0.0.0/8", "80/tcp/fe80::/10"]);
    assert.strictEqual(a.status, 0);
    assert.deepStrictEqual(a.calls, ["allow|from|192.168.0.0/16|to|any|port|53317|proto|tcp|", "allow|from|any|to|any|port|22|", "allow|from|10.0.0.0/8|to|any|app|Steam|", "allow|from|fe80::/10|to|any|port|80|proto|tcp|"]);
    assert.deepStrictEqual(run(["del", "1714:1764/udp/any"]).calls, ["delete|allow|from|any|to|any|port|1714:1764|proto|udp|"]);
    for (const s of ["1714:1764/any/any", "22/tcp/evil host", "app:$(id)/any", "0/tcp/any", "70000/tcp/any", "10:5/tcp/any", "22/tcp"]) {
        const r = run(["add", "22/tcp/any", s]);
        assert.notStrictEqual(r.status, 0, s);
        assert.deepStrictEqual(r.calls, [], s + ": nothing run");
        assert.strictEqual(F.specOk(s), false, s);
    }
    for (const bad of [["add"], ["reset"], ["add", ...Array(25).fill("22/tcp/any")], []]) assert.notStrictEqual(run(bad).status, 0, JSON.stringify(bad));
});

test("firewall: installed as a root helper with its own polkit action, removed on uninstall", () => {
    const inst = fs.readFileSync(path.join(__dirname, "../scripts/install.sh"), "utf8");
    assert.match(inst, /"scripts\/firewall\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/firewall:755"/);
    assert.match(inst, /"\$sys\/usr\/lib\/hoangducdt\/firewall"/);
    const pol = fs.readFileSync(path.join(__dirname, "../packages/polkit/org.hoangducdt.sell.policy"), "utf8");
    assert.match(pol, /org\.freedesktop\.policykit\.exec\.path">\/usr\/lib\/hoangducdt\/firewall</);
});

test("firewall.sh: undoing puts ufw's rules back exactly — one already there stays, one never there is not opened (audit 12 R1#4, R2#5)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-fw-")), ufw = path.join(d, "ufw"), log = path.join(d, "log");
    fs.writeFileSync(ufw, `#!/bin/bash
printf '%s\\n' "$*" >> "${log}"
r="${d}/user.rules"
case "$*" in
  reload) exit 0 ;;
  *"port 80 "*) exit 1 ;;
  "delete allow"*) p=\${*##*port }; p=\${p%% *}; sed -i "/^$p\\$/d" "$r" ;;
  allow*) p=\${*##*port }; p=\${p%% *}; grep -qx "$p" "$r" || echo "$p" >> "$r" ;;
esac
`, { mode: 0o755 });
    const go = (op, before) => {
        fs.writeFileSync(path.join(d, "user.rules"), before); fs.writeFileSync(path.join(d, "user6.rules"), "v6\n"); fs.rmSync(log, { force: true });
        const r = spawnSync("bash", [path.join(__dirname, "../scripts/firewall.sh"), op, "22/tcp/any", "443/tcp/any", "80/tcp/any"], { encoding: "utf8", env: { ...process.env, FW_UFW: ufw, FW_RULES: d } });
        assert.notStrictEqual(r.status, 0);
        assert.match(fs.readFileSync(log, "utf8"), /^reload$/m, "the running firewall follows");
        return [fs.readFileSync(path.join(d, "user.rules"), "utf8"), fs.readFileSync(path.join(d, "user6.rules"), "utf8")];
    };
    try {
        assert.deepStrictEqual(go("add", "22\n"), ["22\n", "v6\n"]);
        assert.deepStrictEqual(go("del", "22\n"), ["22\n", "v6\n"]);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("a list that QML hands over, which is not a true array, still closes and opens ports", () => {
    const fromQml = l => Object.assign(Object.create({ every: l.every.bind(l) }), l, { length: l.length });
    assert.deepStrictEqual(F.helperArgv("del", fromQml(["8080/tcp/any", "8080/udp/any"])), ["pkexec", F.HELPER, "del", "8080/tcp/any", "8080/udp/any"]);
    assert.strictEqual(F.helperArgv("del", fromQml(["bad"])), null);
    assert.strictEqual(F.helperArgv("del", "22/tcp/any"), null);
    assert.strictEqual(F.helperArgv("del", null), null);
});

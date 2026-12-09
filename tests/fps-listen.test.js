// scripts/fps-listen.py: the Game HUD's end of the FPS layer's socket (5.72.4) — whole lines from any
// number of games on stdout, a game closing is no error, only this user can connect.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const script = path.join(__dirname, "..", "scripts", "fps-listen.py");
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(f, ms) { for (let t = 0; t < ms; t += 20) { if (f()) return true; await wait(20); } return f(); }

test("lines from two games arrive whole, a line split across writes too; a game closing ends nothing", async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-fpsl-"));
    fs.mkdirSync(path.join(d, "st"));
    fs.writeFileSync(path.join(d, "st", "fps.sock"), "stale");        // left by a crashed shell
    const p = spawn("python3", ["-I", script, "st/fps.sock"], { cwd: d });
    let out = "", err = "";
    p.stdout.on("data", x => out += x);
    p.stderr.on("data", x => err += x);
    const sock = path.join(d, "st", "fps.sock");
    assert.ok(await until(() => { try { return fs.statSync(sock).isSocket(); } catch (e) { return false; } }, 3000), err);
    assert.equal(fs.statSync(sock).mode & 0o077, 0, "only this user");
    const a = net.connect(sock), b = net.connect(sock);
    await Promise.all([a, b].map(c => new Promise(r => c.on("connect", r))));
    a.write("v1 1 0 1 100,10");
    b.write("v1 2 0 1 200 b\n");
    await wait(50);
    a.write("0 a\nv1 1 0 1 300 a\n");
    a.end();
    assert.ok(await until(() => out.split("\n").length >= 4, 3000), out);
    assert.deepEqual(out.trim().split("\n").sort(), ["v1 1 0 1 100,100 a", "v1 1 0 1 300 a", "v1 2 0 1 200 b"]);
    await wait(100);
    b.write("v1 2 0 1 400 b\n");
    assert.ok(await until(() => out.includes("400 b"), 3000), "still listening after a game left");
    assert.equal(err, "");
    b.end();
    p.kill();
    fs.rmSync(d, { recursive: true });
});

// 5.73 M7: a second shell (it has happened: two left running) must not take the first one's socket
test("a second listener leaves the socket to the first: exit 3, the first still hears the games", async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-fpsl-"));
    fs.mkdirSync(path.join(d, "st"));
    const a = spawn("python3", ["-I", script, "st/fps.sock"], { cwd: d });
    let out = "";
    a.stdout.on("data", x => out += x);
    const sock = path.join(d, "st", "fps.sock");
    assert.ok(await until(() => { try { return fs.statSync(sock).isSocket(); } catch (e) { return false; } }, 3000));
    const b = spawn("python3", ["-I", script, "st/fps.sock"], { cwd: d });
    let errB = "";
    b.stderr.on("data", x => errB += x);
    const code = await Promise.race([new Promise(r => b.on("exit", r)), wait(5000).then(() => "still running")]);
    if (code === "still running") { b.kill(); a.kill(); }
    assert.equal(code, 3, errB);
    assert.match(errB, /in use/);
    const c = net.connect(sock);
    await new Promise(r => c.on("connect", r));
    c.write("v1 1 0 1 100 a\n");
    assert.ok(await until(() => out.includes("100 a"), 3000), "the first listener still hears");
    c.end();
    a.kill();
    fs.rmSync(d, { recursive: true });
});

#!/usr/bin/env node
"use strict";
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"), http = require("node:http"), net = require("node:net"), os = require("node:os"), path = require("node:path");

const [program = "firefox", shot] = process.argv.slice(2);
const repo = path.join(__dirname, ".."), root = fs.mkdtempSync(path.join(os.tmpdir(), "sell-ext-"));
const profile = path.join(root, "profile"), home = path.join(root, "home"), run = path.join(root, "run");
const name = "io.github.hoangducdt.sell_get";
const hosts = [path.join(home, ".mozilla/native-messaging-hosts"), path.join(home, ".config/mozilla/native-messaging-hosts")];
for (const d of [profile, path.join(home, "Downloads"), ...hosts]) fs.mkdirSync(d, { recursive: true });
fs.mkdirSync(run, { mode: 0o700 });

const big = Buffer.alloc(3 << 20, "sell"), asked = [];
const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const site = http.createServer((q, a) => {
    asked.push(`${q.method} ${q.url} ${q.headers.cookie || ""}`);
    if (q.url === "/") {
        a.setHeader("Set-Cookie", "session=secret; HttpOnly");
        a.setHeader("Content-Type", "text/html");
        a.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'none'; style-src 'self'");
        return a.end("<body><img src=/photo.png width=400 height=300><a id=f href=/big.zip>f</a>");
    }
    if (!/session=secret/.test(q.headers.cookie || "")) { a.statusCode = 403; return a.end(); }
    if (q.url === "/photo.png") { a.setHeader("Content-Type", "image/png"); return a.end(picture); }
    a.setHeader("Content-Type", "application/zip");
    a.setHeader("Content-Disposition", "attachment");
    a.setHeader("Content-Length", big.length);
    a.write(big.subarray(0, 1 << 20));
    setTimeout(() => a.end(big.subarray(1 << 20)), 1500);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, ok, ms = 10000) {
    for (const end = Date.now() + ms; Date.now() < end; await wait(60)) { const v = await ok(); if (v) return v; }
    throw new Error(`never: ${what}`);
}

(async () => {
    let browser, code = 0;
    try {
        execFileSync("go", ["build", "-o", path.join(root, "sell-get"), "."], { cwd: path.join(repo, "get") });
        fs.writeFileSync(path.join(root, "host"), `#!/bin/sh\nHOME='${home}' XDG_RUNTIME_DIR='${run}' XDG_STATE_HOME='${home}/state' exec '${root}/sell-get' browser\n`, { mode: 0o755 });
        const id = JSON.parse(fs.readFileSync(path.join(repo, "browser/manifest.json"))).browser_specific_settings.gecko.id;
        execFileSync(path.join(root, "sell-get"), ["pack", path.join(repo, "browser"), root]);
        fs.mkdirSync(path.join(profile, "extensions"));
        fs.copyFileSync(path.join(root, "extension.xpi"), path.join(profile, "extensions", `${id}.xpi`));
        for (const d of hosts) fs.writeFileSync(path.join(d, `${name}.json`), JSON.stringify({ name, description: "Sell", path: path.join(root, "host"), type: "stdio", allowed_extensions: [id] }));
        await new Promise((r) => site.listen(0, "127.0.0.1", r));
        const probe = net.createServer().listen(0, "127.0.0.1");
        await new Promise((r) => probe.once("listening", r));
        const port = probe.address().port;
        await new Promise((r) => probe.close(r));
        fs.writeFileSync(path.join(profile, "user.js"), `user_pref("marionette.port", ${port});\nuser_pref("extensions.autoDisableScopes", 0);\nuser_pref("extensions.startupScanScopes", 15);\nuser_pref("intl.locale.requested", "vi");\nuser_pref("browser.shell.checkDefaultBrowser", false);\nuser_pref("datareporting.policy.dataSubmissionEnabled", false);\n`);
        browser = spawn(program, ["--headless", "--marionette", "--no-remote", "--profile", profile], { stdio: "ignore", detached: true, env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1", HOME: home, XDG_CONFIG_HOME: path.join(home, ".config") } });
        const line = await until("the control port", () => new Promise((y) => { const c = net.connect(port, "127.0.0.1", () => y(c)); c.on("error", () => y(null)); }), 20000);
        let buffer = Buffer.alloc(0), n = 0;
        const open = new Map();
        line.on("data", (d) => {
            buffer = Buffer.concat([buffer, d]);
            for (;;) {
                const at = buffer.indexOf(":"), size = Number(buffer.subarray(0, at));
                if (at < 0 || buffer.length < at + 1 + size) return;
                const m = JSON.parse(buffer.subarray(at + 1, at + 1 + size));
                buffer = buffer.subarray(at + 1 + size);
                if (Array.isArray(m) && open.has(m[1])) { const [y, no] = open.get(m[1]); if (m[2]) no(new Error(m[2].message)); else y(m[3]); }
            }
        });
        const say = (method, params = {}) => new Promise((y, no) => { open.set(++n, [y, no]); const raw = JSON.stringify([0, n, method, params]); line.write(`${Buffer.byteLength(raw)}:${raw}`); });
        await say("WebDriver:NewSession", { capabilities: { alwaysMatch: {} } });
        await say("Marionette:SetContext", { value: "chrome" });
        const granted = (await say("WebDriver:ExecuteScript", { script: `return WebExtensionPolicy.getByID(${JSON.stringify(id)}).allowedOrigins.patterns.length`, args: [] })).value;
        if (!granted) throw new Error("placed in Firefox, the extension may read no site: the button cannot show");
        console.log("ok  placed in Firefox, it may read every site without a question");
        await say("Marionette:SetContext", { value: "content" });
        await say("WebDriver:Navigate", { url: `http://127.0.0.1:${site.address().port}/` });
        const act = (...actions) => say("WebDriver:PerformActions", { actions: [{ type: "pointer", id: "m", parameters: { pointerType: "mouse" }, actions }] });
        const move = (x, y) => ({ type: "pointerMove", duration: 0, x: Math.round(x), y: Math.round(y) });
        const press = [{ type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }];
        const down = (f) => { try { return fs.readFileSync(path.join(home, "Downloads", f)); } catch { return null; } };
        const look = (script) => say("WebDriver:ExecuteScript", { script, args: [] }).then((r) => r.value);
        await until("the button on the picture", async () => { await act(move(100 + Math.random() * 40, 100)); return look("return [...document.documentElement.children].some((e) => e.tagName === 'DIV')"); });
        if (shot) fs.writeFileSync(shot, Buffer.from((await say("WebDriver:TakeScreenshot", { full: false })).value, "base64"));
        await act(move(330, 32), ...press);
        await until("the picture in Sell", () => down("photo.png")?.equals(picture));
        console.log("ok  the button hands the picture over, with the login");
        const [x, y] = await look("const b = document.querySelector('#f').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]");
        await act(move(x, y), ...press);
        await until("the file in Sell", () => down("big.zip")?.equals(big));
        await wait(500);
        const copies = fs.readdirSync(path.join(home, "Downloads")).filter((f) => f.startsWith("big"));
        if (copies.length !== 1) throw new Error(`more than one copy: ${copies}`);
        console.log("ok  a download of the browser goes to Sell, once");
    } catch (e) {
        code = 1;
        console.error("not ok  " + String(e.message).replace(/[\r\n]+/g, " "));
        for (const line of asked) console.error(String(line).replace(/\n|\r/g, ""));
    } finally {
        if (browser) { try { process.kill(-browser.pid, "SIGKILL"); } catch { code = 1; } }
        site.close();
        site.closeAllConnections();
        await wait(300);
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        process.exit(code);
    }
})();

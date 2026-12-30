#!/usr/bin/env node
"use strict";
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"), http = require("node:http"), os = require("node:os"), path = require("node:path");

const [program, shot] = process.argv.slice(2);
if (!program) { console.error("usage: browser-extension-try.js <chromium browser> [screenshot.png]"); process.exit(64); }

const repo = path.join(__dirname, "..");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "sell-ext-"));
const profile = path.join(root, "profile"), home = path.join(root, "home"), run = path.join(root, "run");
const config = path.join(home, ".config");
const hosts = [profile, path.join(config, "BraveSoftware/Brave-Browser")].map((d) => path.join(d, "NativeMessagingHosts"));
for (const d of [...hosts, path.join(home, "Downloads")]) fs.mkdirSync(d, { recursive: true });
fs.mkdirSync(run, { mode: 0o700 });

const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const big = Buffer.alloc(3 << 20, "sell"), asked = [];
const site = http.createServer((q, a) => {
    asked.push({ url: q.url, method: q.method, cookie: q.headers.cookie || "", page: q.headers.referer || "", agent: q.headers["user-agent"] });
    if (q.url === "/") {
        a.setHeader("Set-Cookie", "session=secret; HttpOnly");
        a.setHeader("Content-Type", "text/html");
        a.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'none'; style-src 'self'");
        return a.end("<body><img src=/photo.png width=400 height=300><a id=f href=/big.zip>f</a><form method=post action=/made.zip><button id=p>p</button></form>");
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
async function until(what, ok, ms = 8000) {
    for (const end = Date.now() + ms; Date.now() < end; await wait(50)) { const v = await ok(); if (v) return v; }
    throw new Error(`never: ${what}`);
}

(async () => {
    let browser, code = 0;
    try {
        execFileSync("go", ["build", "-o", path.join(root, "sell-get"), "."], { cwd: path.join(repo, "get") });
        fs.writeFileSync(path.join(root, "host"), `#!/bin/sh\nHOME='${home}' XDG_RUNTIME_DIR='${run}' XDG_STATE_HOME='${home}/state' exec '${root}/sell-get' browser\n`, { mode: 0o755 });
        const id = [...require("node:crypto").createHash("sha256").update(Buffer.from(JSON.parse(fs.readFileSync(path.join(repo, "browser/manifest.json"))).key, "base64")).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
        const name = "io.github.hoangducdt.sell_get";
        for (const d of hosts) fs.writeFileSync(path.join(d, `${name}.json`),
            JSON.stringify({ name, description: "Sell", path: path.join(root, "host"), type: "stdio", allowed_origins: [`chrome-extension://${id}/`] }));
        await new Promise((r) => site.listen(0, "127.0.0.1", r));
        const at = `http://127.0.0.1:${site.address().port}`;
        browser = spawn(program, ["--headless=new", `--user-data-dir=${profile}`, "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", "--no-first-run", "--disable-sync", "--lang=vi", "--window-size=900,600", "about:blank"],
            { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], detached: true, env: { ...process.env, HOME: home, XDG_CONFIG_HOME: config } });
        let n = 0, rest = "";
        const open = new Map();
        browser.stdio[4].on("data", (d) => {
            const all = (rest + d).split("\0");
            rest = all.pop();
            for (const m of all.map((x) => JSON.parse(x))) if (open.has(m.id)) { const [y, no] = open.get(m.id); open.delete(m.id); if (m.error) no(new Error(m.error.message)); else y(m.result); }
        });
        const say = (method, params = {}, sessionId) => new Promise((y, no) => { open.set(++n, [y, no]); browser.stdio[3].write(`${JSON.stringify({ id: n, method, params, sessionId })}\0`); });
        const loaded = await say("Extensions.loadUnpacked", { path: path.join(repo, "browser") });
        if (loaded.id !== id) throw new Error(`extension id ${loaded.id}, expected ${id}`);
        await say("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: path.join(root, "browser-downloads") });
        const { targetId } = await say("Target.createTarget", { url: at });
        const { sessionId } = await say("Target.attachToTarget", { targetId, flatten: true });
        const mouse = (type, x, y) => say("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 }, sessionId);
        const click = async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); };
        const middle = async (sel) => (await say("Runtime.evaluate", { expression: `(()=>{const b=document.querySelector("${sel}").getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`, returnByValue: true }, sessionId)).result.value;
        await until("the page", () => asked.some((a) => a.url === "/photo.png"));
        const down = (f) => { try { return fs.readFileSync(path.join(home, "Downloads", f)); } catch { return null; } };
        const button = () => say("Runtime.evaluate", { expression: "[...document.documentElement.children].some(e=>e.tagName==='DIV')", returnByValue: true }, sessionId).then((r) => r.result.value);
        await until("the button on the picture", async () => { await mouse("mouseMoved", 100 + Math.random() * 40, 100); return button(); });
        if (shot) fs.writeFileSync(shot, Buffer.from((await say("Page.captureScreenshot", {}, sessionId)).data, "base64"));
        await mouse("mouseMoved", 330, 32);
        await click(330, 32);
        await until("the picture in Sell", () => down("photo.png")?.equals(picture));
        console.log("ok  the button hands the picture over, with the login");
        await click(...await middle("#f"));
        await until("the file in Sell", () => down("big.zip")?.equals(big));
        await wait(500);
        const copies = fs.readdirSync(path.join(home, "Downloads")).filter((f) => f.startsWith("big"));
        if (copies.length !== 1) throw new Error(`more than one copy: ${copies}`);
        console.log("ok  a download of the browser goes to Sell, once");
        await click(...await middle("#p"));
        await until("the form's file in the browser", () => fs.existsSync(path.join(root, "browser-downloads")) && fs.readdirSync(path.join(root, "browser-downloads")).some((f) => !f.endsWith(".crdownload") && fs.statSync(path.join(root, "browser-downloads", f)).size === big.length));
        if (down("made.zip")) throw new Error("a form's answer was asked for twice");
        console.log("ok  the answer to a form stays in the browser");
    } catch (e) {
        code = 1;
        console.error(`not ok  ${e.message}`);
        console.error(asked.map((a) => JSON.stringify(a)).join("\n"));
    } finally {
        if (browser) { try { process.kill(-browser.pid, "SIGKILL"); } catch { code = 1; } }
        site.close();
        site.closeAllConnections();
        await wait(300);
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        process.exit(code);
    }
})();

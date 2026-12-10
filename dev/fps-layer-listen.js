#!/usr/bin/env node
// Listen where sell's Game HUD listens (~/.local/state/hoangducdt/fps.sock) and print what the
// Vulkan FPS layer sends, with the numbers lib/gamehud.js makes of it — to check the layer without
// the shell (docs/5.72-game-hud.md). Stop sell's listener first, or pass another path:
//   node dev/fps-layer-listen.js [socket path] [seconds] [raw file: every line received, with ms since start]
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const H = require("../lib/gamehud.js");

const sock = process.argv[2] || path.join(process.env.HOME, ".local", "state", "hoangducdt", "fps.sock");
const secs = Number(process.argv[3] || 0);
const raw = process.argv[4] ? fs.createWriteStream(process.argv[4]) : null;
fs.mkdirSync(path.dirname(sock), { recursive: true });
try { fs.unlinkSync(sock); } catch (e) { /* none */ }
// what a game sent, printable: no line breaks / control characters forged into the log
// (line breaks removed first, in the form CodeQL knows as a log sanitiser — js/log-injection)
const clean = v => String(v).replace(/\n|\r/g, "").replace(/[\x00-\x1f\x7f]/g, "?");
let src = {};
const t0 = Date.now();
net.createServer(c => {
    let buf = "";
    c.on("data", d => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            if (raw) raw.write((Date.now() - t0) + " " + line + "\n");
            const r = H.parseLine(line);
            if (!r) { console.log("BAD", clean(line.slice(0, 80))); continue; }
            const now = Date.now() - t0;
            src = H.feed(src, r, now);
            const s = H.stats(src[r.pid + ":" + r.sc].frames, now);
            console.log(`${clean(r.exe)} pid=${r.pid} sc=${r.sc} n=${r.ft.length} fps=${s.fps.toFixed(1)} avg=${s.avg.toFixed(1)} 1%=${s.low1.toFixed(1)} 0.1%=${s.low01.toFixed(1)}`);
        }
    });
}).listen(sock, () => console.log("listening", sock));
if (secs > 0) setTimeout(() => process.exit(0), secs * 1000);

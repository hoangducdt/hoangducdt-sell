#!/usr/bin/env node
// C.6 on any machine (4.35.1): the machine running the tests reads its own identity and looks for it in the
// repo — nobody has to list anything, and a contributor's machine is covered the same as the owner's.
// A hand-made list (tests/c6-hashes.txt, the private pattern file) only ever covered the one machine of the
// one person who made it; both stay, for what a machine cannot read about itself.
//   node scripts/c6-local.js            prints what was found (kind and file — never the value)
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const read = f => { try { return fs.readFileSync(f); } catch (e) { return null; } };
const ls = d => { try { return fs.readdirSync(d); } catch (e) { return []; } };

// [kind, value] of this machine: host and login names, machine-id, IP / MAC addresses, disk and partition
// UUIDs, private mount paths (/mnt, /media, /run/media), monitor serials (EDID, niri), saved Wi-Fi names,
// the weather place's coordinates
function collect() {
    const t = [], add = (k, v) => { v = String(v || "").trim(); if (v) t.push([k, v]); };
    add("host", os.hostname()); add("host", os.hostname().split(".")[0]);
    try { add("user", os.userInfo().username); } catch (e) { /* no passwd entry (a container) */ }
    add("machine-id", read("/etc/machine-id"));
    for (const a of Object.values(os.networkInterfaces())) for (const x of a || []) {
        if (x.internal) continue;
        add("ip", x.address.split("%")[0]);
        if (x.mac && x.mac !== "00:00:00:00:00:00") add("mac", x.mac);
    }
    for (const d of ["/dev/disk/by-uuid", "/dev/disk/by-partuuid"]) for (const n of ls(d)) add("uuid", n);
    for (const l of String(read("/proc/mounts") || "").split("\n")) {
        const m = (l.split(" ")[1] || "").replace(/\\040/g, " ");
        if (/^\/(mnt|media|run\/media)\/./.test(m)) add("mount", m.replace(/\/?$/, "/"));
    }
    for (const c of ls("/sys/class/drm")) for (const v of edidSerials(read(`/sys/class/drm/${c}/edid`))) add("monitor-serial", v);
    // (niri's names: the shell keys a screen's settings by "make model serial" — audit 10 R2#10)
    const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 5000 }); return r.status === 0 ? r.stdout : ""; };
    try { for (const [k, v] of niriTokens(JSON.parse(run("niri", ["msg", "--json", "outputs"]) || "{}"))) add(k, v); } catch (e) { /* no niri */ }
    for (const [k, v] of ssidTokens(run("nmcli", ["-t", "-f", "NAME,TYPE", "connection", "show"]))) add(k, v);
    const home = os.homedir(), cfgDir = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
    try { for (const [k, v] of configTokens(JSON.parse(read(path.join(cfgDir, "hoangducdt", "config.json")) || "{}"))) add(k, v); } catch (e) { /* none */ }
    return t;
}
// a monitor's serial numbers in its EDID: the text one (descriptor tag 0xff) and the number in bytes
// 12–15, as niri prints it (0x%08X; 0 = none)
function edidSerials(e) {
    const out = [];
    if (!e || e.length < 128) return out;
    const n = e.readUInt32LE(12);
    if (!genericSerial(n)) out.push("0x" + n.toString(16).toUpperCase().padStart(8, "0"));
    for (let i = 54; i < 126; i += 18) if (e[i] === 0 && e[i + 1] === 0 && e[i + 3] === 0xff) {
        const v = e.slice(i + 5, i + 18).toString("latin1").replace(/[\n\r].*$/s, "").trim();
        if (v) out.push(v);
    }
    return out;
}
// a number many monitors share (0, 1, 0x01010101…): nobody's identity, and named in the docs
function genericSerial(n) { return n < 0x100 || [1, 2, 3].every(i => ((n >>> (8 * i)) & 0xff) === (n & 0xff)); }
// `niri msg --json outputs`: each serial, and "make model serial" (the shell's key for that screen)
function niriTokens(outputs) {
    const out = [];
    for (const o of Object.values(outputs || {})) {
        const sn = String((o && o.serial) || "").trim();
        if (!sn || sn === "Unknown" || (/^0x[0-9a-f]{1,8}$/i.test(sn) && genericSerial(parseInt(sn, 16)))) continue;
        out.push(["monitor-serial", sn], ["monitor", [o.make, o.model, sn].map(x => String(x || "").trim()).join(" ")]);
    }
    return out;
}
// saved Wi-Fi networks (nmcli -t -f NAME,TYPE connection show)
function ssidTokens(text) {
    return String(text || "").split("\n").map(l => /^(.*):802-11-wireless$/.exec(l)).filter(Boolean)
        .map(m => ["ssid", m[1].replace(/\\:/g, ":")]);
}
// the weather place's coordinates (both spellings: "lat,lon", "lat, lon"). (Its name is a city's — the
// examples in the code name big cities — not a token of its own.)
function configTokens(cfg) {
    const c = ((cfg && cfg.weather) || {}).coords;
    return c && typeof c.lat === "number" && typeof c.lon === "number" ? [["coords", c.lat + "," + c.lon], ["coords", c.lat + ", " + c.lon]] : [];
}

// names every machine may have, or a build machine's: not anybody's identity, and common in the docs
const GENERIC = new Set(["localhost", "root", "runner", "user", "admin", "nobody", "builder", "ubuntu", "debian", "fedora",
    "arch", "archlinux", "cachyos", "manjaro", "endeavouros", "nixos", "linux", "desktop", "laptop", "computer", "github"]);
// what is already public: the remotes' owner and repo names (a login that is also the GitHub account), the
// author name every commit carries
function publicWords(dir) {
    const out = [];
    const g = a => (spawnSync("git", ["-C", dir, ...a], { encoding: "utf8" }).stdout || "");
    for (const u of g(["remote", "-v"]).split("\n")) for (const w of u.split(/[\s/:@]+/)) if (w) out.push(w.replace(/\.git$/, ""));
    for (const w of g(["config", "user.name"]).split(/\s+/)) if (w) out.push(w);
    return out;
}
// the tokens worth looking for: ≥ 4 characters, not generic, not public, each once
function pick(tokens, pub) {
    const p = new Set((pub || []).map(w => String(w).toLowerCase())), seen = new Set(), out = [];
    for (const [k, v0] of tokens) {
        const v = String(v0).trim(), l = v.toLowerCase();
        if (v.length < 4 || GENERIC.has(l) || p.has(l) || seen.has(l)) continue;
        seen.add(l); out.push([k, v]);
    }
    return out;
}

// a token as a whole word: no letter or digit right before / after it (kestrel-box is not in kestrel-boxes,
// 10.1.2.3 not in 10.1.2.30); a side that starts / ends with a separator (/mnt/x/) needs no boundary
function _re(v) {
    const w = /[\p{L}\p{N}_]/u, e = v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp((w.test(v[0]) ? "(?<![\\p{L}\\p{N}_])" : "") + e + (w.test(v[v.length - 1]) ? "(?![\\p{L}\\p{N}_])" : ""), "iu");
}
// [{ file, kind }] for every tracked file (a binary: its printable runs, like strings(1)) and every commit
// message of HEAD holding a token
function scan(dir, tokens) {
    const res = tokens.map(([k, v]) => [k, _re(v)]), hits = [];
    const look = (text, file) => { for (const [k, r] of res) if (r.test(text)) hits.push({ file, kind: k }); };
    const files = (spawnSync("git", ["-C", dir, "ls-files", "-z"], { encoding: "utf8" }).stdout || "").split("\0").filter(Boolean);
    for (const f of files) {
        const b = read(path.join(dir, f));
        if (!b || b.length > 4 << 20) continue;
        const l = b.toString("latin1");
        look(l.includes("\0") ? (l.match(/[\x20-\x7e]{6,}/g) || []).join("\n") : b.toString("utf8"), f);
    }
    look(spawnSync("git", ["-C", dir, "log", "HEAD", "--format=%B"], { encoding: "utf8", maxBuffer: 1 << 28 }).stdout || "", "(commit metadata)");
    return hits;
}

if (require.main === module) {
    const dir = process.cwd(), toks = pick(collect(), publicWords(dir)), hits = scan(dir, toks);
    console.log(`${toks.length} identity tokens of this machine checked: ${hits.length ? hits.map(h => h.file + " (" + h.kind + ")").join(", ") : "none found"}`);
    process.exitCode = hits.length ? 1 : 0;
}
module.exports = { collect, edidSerials, niriTokens, ssidTokens, configTokens, publicWords, pick, scan, GENERIC };

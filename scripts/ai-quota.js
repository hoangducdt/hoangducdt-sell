#!/usr/bin/env node
"use strict";
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const U = require("../lib/aiusage.js");

const here = __dirname;
const cwd = process.env.XDG_RUNTIME_DIR || "/tmp";

function run(argv, timeoutS) {
    const r = spawnSync(argv[0], argv.slice(1), { cwd, encoding: "utf8", timeout: timeoutS * 1000, stdio: ["ignore", "pipe", "ignore"] });
    return r.error ? "" : r.stdout || "";
}
function json(text) { try { return JSON.parse(text); } catch (e) { return null; } }
function have(cmd) {
    for (const d of (process.env.PATH || "").split(":")) {
        try { if (d) { fs.accessSync(path.join(d, cmd), fs.constants.X_OK); return true; } } catch (e) { }
    }
    return false;
}
function newest(dir, keep, n) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch (e) { return []; }
    return names.map(x => path.join(dir, x)).filter(keep)
        .map(f => { try { return [f, fs.statSync(f).mtimeMs]; } catch (e) { return null; } }).filter(Boolean)
        .sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}
const isDir = f => { try { return fs.statSync(f).isDirectory(); } catch (e) { return false; } };

const READ = {
    claude(now) {
        const u = U.parseClaudeUsage(json(run([path.join(here, "ai-usage-probe.sh"), "claude"], 70)), now);
        if (u) return u;
        const f = path.join(process.env.XDG_CACHE_HOME || path.join(process.env.HOME || "", ".cache"), "hoangducdt/ai-usage/claude.json");
        try { return U.parseClaude(json(fs.readFileSync(f, "utf8")), now); } catch (e) { return null; }
    },
    codex(now) {
        const u = U.parseCodexServer(json(run([path.join(here, "ai-usage-probe.sh"), "codex"], 40)), now);
        if (u) return u;
        const root = path.join(process.env.CODEX_HOME || path.join(process.env.HOME || "", ".codex"), "sessions");
        const days = [];
        for (const y of newest(root, isDir, 3)) for (const m of newest(y, isDir, 3)) days.push(...newest(m, isDir, 3));
        days.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
        for (const day of days.slice(0, 3)) for (const f of newest(day, x => x.endsWith(".jsonl"), 5)) {
            let lines = [];
            try { lines = fs.readFileSync(f, "utf8").split("\n").filter(l => l.includes('"rate_limits":{')); } catch (e) { continue; }
            if (lines.length) return U.parseCodex(lines[lines.length - 1], now);
        }
        return null;
    },
    agy(now) { return U.parseAgy(json(run(["timeout", "30", "agy", "usage", "--json"], 35)), now); },
};

function when(ms, now) {
    const l = U.left(ms, now);
    return l ? (l.d ? l.d + "d " : "") + l.h + "h" + String(l.m).padStart(2, "0") : "?";
}

function main(argv) {
    const tool = argv[0], asJson = argv.includes("--json");
    if (!READ[tool]) {
        process.stderr.write("dùng: ai-quota.js claude|codex|agy [--json]\n");
        return 1;
    }
    const now = Date.now();
    const u = have(tool) ? READ[tool](now) : null;
    const d = U.delegate(u, now);
    if (asJson) process.stdout.write(JSON.stringify({ tool, known: !!d, ok: d ? d.ok : null, usable: d ? d.usable : [], blocked: d ? d.blocked : [],
        windows: u ? U.fresh(u, now).windows : [] }) + "\n");
    if (!d) {
        if (!asJson) process.stdout.write(tool + ": không rõ hạn mức (" + (have(tool) ? "chưa đăng nhập hoặc chưa có số" : "chưa cài") + ")\n");
        return 2;
    }
    if (!asJson) {
        const ws = U.fresh(u, now).windows.map(w => (w.group ? w.group + " " : "") + w.kind + " " + Math.round(w.used) + "%").join(", ");
        process.stdout.write(tool + ": " + (d.ok ? "gọi được" : "hết hạn mức") + " — " + ws + "\n");
        for (const b of d.blocked) process.stdout.write("  chạm ngưỡng: " + (b.group ? b.group + " " : "") + b.kind + " " + b.used + "%, đặt lại sau " + when(b.resetsAt, now) + "\n");
        if (d.ok && d.usable.length) process.stdout.write("  nhóm model còn dùng được: " + d.usable.join(", ") + "\n");
    }
    return d.ok ? 0 : 3;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

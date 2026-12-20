#!/usr/bin/env node
// AGENTS.md A.5 / A.6: before one agent (Claude Code, Codex, Antigravity) hands work to another, check the
// other's usage limits — the same sources as the AI usage chip (services/AiUsage.qml, lib/aiusage.js); reads
// no key or token, calls no model.
//   node scripts/ai-quota.js claude|codex|agy [--json]
// Exit 0: may call (prints the model groups still free / to avoid) · 3: at the limit (5h ≥ 90 %, week ≥ 95 %;
// prints when it resets) · 2: unknown (not installed, signed out, no numbers yet) — call only if the work is
// small, and stop on a limit error.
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
        try { if (d) { fs.accessSync(path.join(d, cmd), fs.constants.X_OK); return true; } } catch (e) { /* not here */ }
    }
    return false;
}
// newest first: the entries of a folder (full paths) that pass `keep`
function newest(dir, keep, n) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch (e) { return []; }
    return names.map(x => path.join(dir, x)).filter(keep)
        .map(f => { try { return [f, fs.statSync(f).mtimeMs]; } catch (e) { return null; } }).filter(Boolean)
        .sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}
const isDir = f => { try { return fs.statSync(f).isDirectory(); } catch (e) { return false; } };

// tool → usage in lib/aiusage.js's shape, or null; each source as the chip asks it, newest first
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
        // (older Codex: the last rate_limits line of its newest session logs — sessions/<y>/<m>/<d>, as
        // services/AiUsage.qml: the newest three day folders, five logs each)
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

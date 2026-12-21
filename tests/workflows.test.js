const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const DIR = path.join(__dirname, "..", ".github", "workflows");

test("a container job never passes ${{ runner.temp }} to a step ($RUNNER_TEMP is the container's)", () => {
    const bad = [];
    for (const f of fs.readdirSync(DIR).filter(f => /\.ya?ml$/.test(f))) {
        const y = fs.readFileSync(path.join(DIR, f), "utf8").replace(/^\s*#.*$/gm, "");
        for (const job of y.split(/\n(?= {2}[\w-]+:\n)/)) {
            if (!/\n {4}container:/.test(job)) continue;
            if (/\$\{\{\s*runner\.temp\s*\}\}/.test(job)) bad.push(f + ": " + job.split("\n")[0].trim());
        }
    }
    assert.deepEqual(bad, []);
});

test("a job that runs npm has persist-credentials: false and --ignore-scripts", () => {
    const bad = [];
    for (const f of fs.readdirSync(DIR).filter(f => /\.ya?ml$/.test(f))) {
        const y = fs.readFileSync(path.join(DIR, f), "utf8").replace(/^\s*#.*$/gm, "");
        for (const job of y.split(/\n(?= {2}[\w-]+:\n)/)) {
            const name = f + ": " + job.split("\n")[0].trim();
            const installs = job.match(/\bnpm (install|i|ci)\b[^\n]*/g) || [];
            if (!installs.length && !/\bnpx\b/.test(job)) continue;
            if (/actions\/checkout@/.test(job) && !/persist-credentials:\s*false/.test(job)) bad.push(name + ": checkout keeps the token");
            for (const i of installs) if (!/--ignore-scripts\b/.test(i)) bad.push(name + ": " + i);
        }
    }
    assert.deepEqual(bad, []);
});

test("ci.yml go job: FUSE in its container, its mount tests not skipped", () => {
    const y = fs.readFileSync(path.join(DIR, "ci.yml"), "utf8");
    const job = y.split(/\n(?= {2}[\w-]+:\n)/).find(j => /^\s*go:\n/.test(j));
    assert.ok(job, "go job");
    assert.match(job, /--device \/dev\/fuse/);
    assert.match(job, /--cap-add SYS_ADMIN/);
    assert.match(job, /pacman -Syu[^\n]*\bfuse3\b/);
    assert.match(job, /TestGoogleDriveMount[^\n]*\n?[^\n]*--- SKIP/);
});

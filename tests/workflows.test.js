// GitHub workflows: what a step sees (audit 10 R3#4). In a `container:` job `${{ runner.temp }}` is the host's
// path (/home/runner/work/_temp), not the container's (/__w/_temp): the weekly "Quickshell next" run wrote its
// log there, failed before starting the shell, and stayed red for weeks unseen.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const DIR = path.join(__dirname, "..", ".github", "workflows");

test("a container job never passes ${{ runner.temp }} to a step ($RUNNER_TEMP is the container's)", () => {
    const bad = [];
    for (const f of fs.readdirSync(DIR).filter(f => /\.ya?ml$/.test(f))) {
        const y = fs.readFileSync(path.join(DIR, f), "utf8").replace(/^\s*#.*$/gm, "");   // (comments may name it)
        // each job: from "  <name>:" to the next job
        for (const job of y.split(/\n(?=  [\w-]+:\n)/)) {
            if (!/\n    container:/.test(job)) continue;
            if (/\$\{\{\s*runner\.temp\s*\}\}/.test(job)) bad.push(f + ": " + job.split("\n")[0].trim());
        }
    }
    assert.deepEqual(bad, []);
});

test("quickshell-next: the clone is tried again when the server fails (it answered 502 for days)", () => {
    const sh = fs.readFileSync(path.join(__dirname, "..", "scripts", "quickshell-next.sh"), "utf8");
    assert.match(sh, /for (try|i) in 1 2 3/);
});

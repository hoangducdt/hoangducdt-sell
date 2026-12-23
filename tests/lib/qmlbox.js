const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "../..");
const qml = ["qml6", "qml"].find(b => spawnSync("sh", ["-c", "command -v " + b]).status === 0);

function runQml({ copy = [], files = {}, singletons = {}, main }) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-qml-"));
    try {
        const put = (f, text) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
        for (const f of copy) put(path.basename(f), fs.readFileSync(path.join(root, f), "utf8"));
        for (const [f, text] of Object.entries(files)) put(f, text);
        const mods = {};
        for (const [name, body] of Object.entries(singletons)) {
            const [mod, type] = name.split("/");
            (mods[mod] ??= []).push(type);
            put(`mods/qs/${mod}/${type}.qml`, `pragma Singleton\nimport QtQuick\nQtObject {\n${body}\n}\n`);
        }
        for (const [mod, types] of Object.entries(mods)) put(`mods/qs/${mod}/qmldir`, `module qs.${mod}\n` + types.map(t => `singleton ${t} 1.0 ${t}.qml\n`).join(""));
        put("Main.qml", main);
        const r = spawnSync(qml, ["-I", path.join(d, "mods"), path.join(d, "Main.qml")], {
            encoding: "utf8", timeout: 20000, env: { ...process.env, QT_QPA_PLATFORM: "offscreen", QT_FORCE_STDERR_LOGGING: "1", QT_QUICK_BACKEND: "software" } });
        const out = r.stdout + r.stderr, m = /LOG (.*)/.exec(out);
        return { out, log: m ? JSON.parse(m[1]) : undefined };
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

module.exports = { qml, runQml };

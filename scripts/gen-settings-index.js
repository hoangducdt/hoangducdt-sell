#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const { brand } = require("../lib/onedrivesell.js");
const root = path.join(__dirname, "..");

function build() {
    const win = fs.readFileSync(path.join(root, "modules/settings/SettingsWindow.qml"), "utf8");
    const comps = {};
    for (const m of win.matchAll(/Component \{ id: (\w+); (\w+) \{\} \}/g)) comps[m[1]] = m[2];
    const out = [];
    for (const m of win.matchAll(/\{ label: "([^"]+)", icon: "([^"]+)", comp: (\w+) \}/g)) {
        const [, label, icon, comp] = m;
        const file = path.join(root, "modules/settings/pages", comps[comp] + ".qml");
        if (!fs.existsSync(file)) continue;
        const expand = body => body.replace(/^\s*(\w+(?:Page|Section)) \{[^}\n]*\}\s*$/gm, (all, sub) => {
            if (sub === "NiriOptsPage") return all;
            const f = path.join(root, sub.endsWith("Page") ? "modules/settings/pages" : "modules/settings", sub + ".qml");
            const text = fs.existsSync(f) ? expand(fs.readFileSync(f, "utf8")) : all;
            return all.includes("GoogleDriveSell") ? text.replace(/(drive\.tr\(")([^"]*)/g, (m, a, t) => a + brand(t, "gdrive")) : text;
        });
        const src = expand(fs.readFileSync(file, "utf8"));
        out.push({ page: label, icon, title: label, desc: "", section: "" });
        let section = "";
        let condRep = false;
        const lines = src.split("\n");
        for (let i = 0; i < lines.length; i++) {
            const l = lines[i];
            if (/model: [^;]*\? \[\s*$/.test(l)) condRep = true;
            else if (condRep && /^\s*\] : \[\]/.test(l)) condRep = false;
            const op = /NiriOptsPage \{.*fileKey: "(\w+)"; title: I18n\.tr\("([^"]+)"\)/.exec(l);
            if (op) {
                section = op[2];
                out.push({ page: label, icon, title: op[2], desc: "", section: "" });
                const O = require("../lib/niriopts.js");
                const schema = ({ layout: O.LAYOUT, input: O.INPUT })[op[1]] ?? O.MISC;
                const twice = l2 => schema.filter(x => x.label === l2).length > 1;
                for (const it of schema) out.push(Object.assign({ page: label, icon, title: it.label, desc: it.desc, section, anchor: section }, twice(it.label) ? { group: it.group } : {}));
                continue;
            }
            if (/model: .*A\.EFFECT_SIDES/.test(l)) {
                for (const it of require("../lib/nirianim.js").EFFECT_SIDES) out.push({ page: label, icon, title: it.label, desc: it.desc, section });
                continue;
            }
            if (/model: Features\.FEATURES/.test(l)) {
                for (const f of require("../lib/features.js").FEATURES) out.push({ page: label, icon, title: f.label, desc: f.desc, section });
                continue;
            }
            const st = /SectionTitle \{ text: (?:(?:I18n|drive)\.tr\()?"([^"]+)"/.exec(l);
            if (st) {
                section = st[1];
                if (st[1] !== label) out.push({ page: label, icon, title: st[1], desc: "", section: "" });
                continue;
            }
            const sub = /StyledText \{ text: (?:I18n\.tr\()?"([^"]+)"\)?; font\.weight: Font\.DemiBold/.exec(l);
            if (sub) { out.push({ page: label, icon, title: sub[1], desc: "", section }); continue; }
            const t = /(?<!\(\{ )title: (?:(?:I18n|drive)\.tr\()?"([^"]+)"/.exec(l);
            const near = lines.slice(Math.max(0, i - 2), i + 1).join(" ");
            if (t && /(SettingRow|icon:)/.test(near)) {
                const D = /description: (?:(?:I18n|drive)\.tr\()?"((?:[^"\\]|\\.)*)"/;
                const d = D.exec(l) || D.exec(lines[i + 1] || "");
                const e = { page: label, icon, title: t[1], desc: d ? d[1].replace(/\\"/g, '"') : "", section };
                if (section && (condRep || /\bvisible: /.test(near))) e.anchor = section;
                out.push(e);
            }
        }
    }
    return out.filter(e => !/%\d/.test(e.title)).map(e => /%\d/.test(e.desc) ? Object.assign(e, { desc: "" }) : e);
}

function write() {
    const entries = build();
    const body = "const ENTRIES = " + JSON.stringify(entries, null, 1) + ";\n\n"
        + fs.readFileSync(path.join(__dirname, "settingsindex.tail.js"), "utf8");
    fs.writeFileSync(path.join(root, "lib/settingsindex.js"), body);
    console.log(entries.length + " mục");
}

if (require.main === module) write();
module.exports = { build };

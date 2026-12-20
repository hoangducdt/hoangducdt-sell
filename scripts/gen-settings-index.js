#!/usr/bin/env node
// Builds lib/settingsindex.js (the Settings search index) from the settings pages:
// every SettingRow title/description, section titles and bold sub-headings, per page.
//   node scripts/gen-settings-index.js        (rewrites the file)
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
        // a page can embed other page files (WindowsPage → WindowRulesPage, AnimationsPage): inline them
        // sub pages (pages/*Page.qml) and sections kept in their own file (modules/settings/*Section.qml,
        // e.g. SoftwareSection, FirmwareSection) are indexed as part of the page that holds them
        const src = fs.readFileSync(file, "utf8").replace(/^\s*(\w+(?:Page|Section)) \{[^}\n]*\}\s*$/gm, (all, sub) => {
            if (sub === "NiriOptsPage") return all;     // indexed from its schema below
            const f = path.join(root, sub.endsWith("Page") ? "modules/settings/pages" : "modules/settings", sub + ".qml");
            const text = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : all;
            // (one section for both cloud drives, its texts written for OneDrive: CloudDrive.tr)
            return all.includes("GoogleDriveSell") ? text.replace(/(drive\.tr\(")([^"]*)/g, (m, a, t) => a + brand(t, "gdrive")) : text;
        });
        out.push({ page: label, icon, title: label, desc: "", section: "" });
        let section = "";
        // inside a Repeater whose model is `cond ? [ … ] : []`: its rows exist only when cond holds
        let condRep = false;
        const lines = src.split("\n");
        for (let i = 0; i < lines.length; i++) {
            const l = lines[i];
            if (/model: [^;]*\? \[\s*$/.test(l)) condRep = true;
            else if (condRep && /^\s*\] : \[\]/.test(l)) condRep = false;
            // a schema-drawn niri options page: its title, then every option of its schema
            const op = /NiriOptsPage \{.*fileKey: "(\w+)"; title: I18n\.tr\("([^"]+)"\)/.exec(l);
            if (op) {
                section = op[2];
                out.push({ page: label, icon, title: op[2], desc: "", section: "" });
                const O = require("../lib/niriopts.js");
                const schema = ({ layout: O.LAYOUT, input: O.INPUT })[op[1]] ?? O.MISC;
                // a label used in two groups (touchpad / mouse): the group tells them apart, and the
                // jump looks for the row under that group's heading
                const twice = l2 => schema.filter(x => x.label === l2).length > 1;
                // (its rows exist only once the file is read: the jump falls back to the page's heading)
                for (const it of schema) out.push(Object.assign({ page: label, icon, title: it.label, desc: it.desc, section, anchor: section }, twice(it.label) ? { group: it.group } : {}));
                continue;
            }
            // the window open/close style pickers (AnimationsPage): drawn from lib/nirianim.js
            if (/model: .*A\.EFFECT_SIDES/.test(l)) {
                for (const it of require("../lib/nirianim.js").EFFECT_SIDES) out.push({ page: label, icon, title: it.label, desc: it.desc, section });
                continue;
            }
            // the feature switches (GeneralPage, Chung → Tính năng): drawn from lib/features.js
            if (/model: Features\.FEATURES/.test(l)) {
                for (const f of require("../lib/features.js").FEATURES) out.push({ page: label, icon, title: f.label, desc: f.desc, section });
                continue;
            }
            const st = /SectionTitle \{ text: (?:(?:I18n|drive)\.tr\()?"([^"]+)"/.exec(l);
            if (st) {
                section = st[1];
                if (st[1] !== label) out.push({ page: label, icon, title: st[1], desc: "", section: "" });  // else: the page entry itself
                continue;
            }
            const sub = /StyledText \{ text: (?:I18n\.tr\()?"([^"]+)"\)?; font\.weight: Font\.DemiBold/.exec(l);
            if (sub) { out.push({ page: label, icon, title: sub[1], desc: "", section }); continue; }
            // (not a `title:` passed in a call, e.g. FilePicker.pick({ title: … }))
            const t = /(?<!\(\{ )title: (?:(?:I18n|drive)\.tr\()?"([^"]+)"/.exec(l);
            const near = lines.slice(Math.max(0, i - 2), i + 1).join(" ");
            if (t && /(SettingRow|icon:)/.test(near)) {
                const D = /description: (?:(?:I18n|drive)\.tr\()?"((?:[^"\\]|\\.)*)"/;
                const d = D.exec(l) || D.exec(lines[i + 1] || "");
                const e = { page: label, icon, title: t[1], desc: d ? d[1].replace(/\\"/g, '"') : "", section };
                // a row that may not be there (in a conditional Repeater, or `visible:` on a condition):
                // the jump falls back to its section heading, which always is
                if (section && (condRep || /\bvisible: /.test(near))) e.anchor = section;
                out.push(e);
            }
        }
    }
    return out;
}

function write() {
    const entries = build();
    const body = "// Generated by scripts/gen-settings-index.js — do not edit by hand.\n"
        + "// Settings search: every setting row, section and sub-heading, per page.\n\n"
        + "const ENTRIES = " + JSON.stringify(entries, null, 1) + ";\n\n"
        + fs.readFileSync(path.join(__dirname, "settingsindex.tail.js"), "utf8");
    fs.writeFileSync(path.join(root, "lib/settingsindex.js"), body);
    console.log(entries.length + " mục");
}

if (require.main === module) write();
module.exports = { build };

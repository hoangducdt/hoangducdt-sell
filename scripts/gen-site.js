#!/usr/bin/env node
// gen-site.js — the public web site (GitHub Pages, .github/workflows/pages.yml): home, guide, Sell Drive,
// privacy policy, one page per language (English at the root, vi/, zh/). Nothing generated is committed.
//   node scripts/gen-site.js <output folder>      preview: python3 -m http.server -d <output folder>
// Sources: site/ (words: content.js, drive.*.html, privacy.*.html; looks: style.css, app.js), the guide from
// the README of each language, the palettes from lib/palette.js, the pictures from docs/screenshots.
const fs = require("fs"), path = require("path");
const P = require("../lib/palette.js");
const C = require("../site/content.js");
const root = path.join(__dirname, "..");
const URL_BASE = "https://hoangducdt.github.io/hoangducdt-sell/";
const REPO = "https://github.com/hoangducdt/hoangducdt-sell";
const LANGS = { en: { dir: "", tag: "en", name: "English", readme: "README.En.md" },
    vi: { dir: "vi/", tag: "vi", name: "Tiếng Việt", readme: "README.md" },
    zh: { dir: "zh/", tag: "zh-Hans", name: "中文", readme: "README.Zh.md" } };
const PAGES = ["index", "guide", "drive", "privacy"];

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---- Markdown, as much of it as the README uses ----
// GitHub's anchor of a heading: the links inside the README point at these
const slug = t => t.toLowerCase().replace(/[`*]/g, "").replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "").replace(/\s/g, "-");

function href(u) {
    if (/^(https?:|#)/.test(u)) return u;
    if (/^[a-z]+:/i.test(u)) throw new Error("link: " + u);
    return REPO + "/blob/main/" + u.replace(/^\.\//, "");
}

function inline(t) {
    const code = [];
    const s = t.replace(/(`+)(.+?)\1/g, (m, q, c) => "\u0000" + (code.push(c) - 1) + "\u0000");
    return esc(s)
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, x, u) => `<a href="${href(u)}">${x}</a>`)
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\u0000(\d+)\u0000/g, (m, i) => `<code>${esc(code[i].trim())}</code>`);
}

// wrapped lines: a space between them, none between two Chinese characters
const join = ls => ls.map(l => l.trim()).reduce((a, b) =>
    /[\u3000-\u9fff\uff00-\uffef]$/.test(a) && /^[\u3000-\u9fff\uff00-\uffef]/.test(b) ? a + b : a + " " + b);

const cells = l => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|"));

function markdown(lines) {
    const out = [], special = /^(#{2,4} |```|\||- |\d+\. )/;
    for (let i = 0; i < lines.length;) {
        const l = lines[i];
        let m;
        if (!l.trim()) { i++; continue; }
        if ((m = /^(#{2,4}) (.+)$/.exec(l))) {
            out.push(`<h${m[1].length} id="${slug(m[2])}">${inline(m[2])}</h${m[1].length}>`);
            i++;
        } else if (l.startsWith("```")) {
            const body = [];
            for (i++; i < lines.length && !lines[i].startsWith("```"); i++) body.push(lines[i]);
            i++;
            out.push(pre(body.join("\n")));
        } else if (l.startsWith("|")) {
            const rows = [];
            for (; i < lines.length && lines[i].startsWith("|"); i++) rows.push(cells(lines[i]));
            const tr = (r, t) => "<tr>" + r.map(c => `<${t}>${inline(c)}</${t}>`).join("") + "</tr>";
            out.push(`<div class="scroll" tabindex="0"><table><thead>${tr(rows[0], "th")}</thead><tbody>${rows.slice(2).map(r => tr(r, "td")).join("\n")}</tbody></table></div>`);
        } else if ((m = /^(- |\d+\. )/.exec(l))) {
            const tag = m[1] === "- " ? "ul" : "ol", items = [];
            while (i < lines.length && (m = /^(- |\d+\. )/.exec(lines[i])) && (m[1] === "- ") === (tag === "ul")) {
                const w = m[1].length, item = [lines[i++].slice(w)];
                // the rest of the item: indented lines, blank ones between them
                while (i < lines.length && (/^ {2,}\S/.test(lines[i]) || (!lines[i].trim() && /^ {2,}\S/.test(lines[i + 1] || ""))))
                    item.push(lines[i++].replace(new RegExp("^ {0," + w + "}"), ""));
                while (i < lines.length && !lines[i].trim() && /^(- |\d+\. )/.test(lines[i + 1] || "")) i++;
                items.push("<li>" + markdown(item).replace(/^<p>(.*?)<\/p>/s, "$1") + "</li>");
            }
            out.push(`<${tag}>\n${items.join("\n")}\n</${tag}>`);
        } else {
            const p = [];
            do p.push(lines[i++]); while (i < lines.length && lines[i].trim() && !special.test(lines[i]));
            out.push("<p>" + inline(join(p)) + "</p>");
        }
    }
    return out.join("\n");
}

const pre = code => `<pre tabindex="0"><code>${esc(code)}</code></pre>`;

// the README from "Requirements" to the section before "Development": the same 8 sections in every language
function guide(lang) {
    const lines = fs.readFileSync(path.join(root, LANGS[lang].readme), "utf8").split("\n");
    const at = [];
    let fence = false;
    lines.forEach((l, i) => { if (/^\s*```/.test(l)) fence = !fence; else if (!fence && l.startsWith("## ")) at.push(i); });
    if (at.length !== 11) throw new Error(LANGS[lang].readme + ": " + at.length + " sections, 11 expected — check guide() in gen-site.js");
    return { body: markdown(lines.slice(at[1], at[9])), toc: at.slice(1, 9).map(i => lines[i].slice(3)) };
}

// ---- Colours ----
// Sell's own sunset wallpaper first, then presets that have a light and a dark side
const SUNSET = { label: null,
    dark: { bg: "#140d20", fg: "#ece4f6", accent: "#d8b9fa", accent2: "#f08cc4" },
    light: { bg: "#fbf6fe", fg: "#251836", accent: "#6d3ba8", accent2: "#d9589c" } };
const PALETTES = { sunset: SUNSET };
for (const n of ["catppuccin", "gruvbox", "nord", "rosepine", "everforest"]) PALETTES[n] = P.PRESETS[n];

function vars(b) {
    let accent = b.accent, fg = b.fg;
    // links and buttons are text: pull the colour towards black or white until it reads on the page
    const to = P.luminance(b.bg) < 0.3 ? "#ffffff" : "#000000";
    for (let t = 0; P.contrast(accent, b.bg) < 4.8 && t < 1; t += 0.05) accent = P.mix(b.accent, to, t);
    for (let t = 0; P.contrast(fg, b.bg) < 9 && t < 1; t += 0.05) fg = P.mix(b.fg, to, t);
    return { bg: b.bg, fg, accent, glow: b.accent2, hue: b.accent,
        on: P.contrast("#ffffff", accent) > P.contrast("#000000", accent) ? "#ffffff" : "#000000" };
}
const block = (sel, b) => sel + " { " + Object.entries(vars(b)).map(([k, v]) => `--${k}: ${v};`).join(" ") + " }";
function palettesCss() {
    const sel = n => n === "sunset" ? ":root" : `:root[data-palette="${n}"]`, e = Object.entries(PALETTES);
    return e.map(([n, p]) => block(sel(n), p.light || p.dark)).join("\n")
        + "\n@media (prefers-color-scheme: dark) {\n" + e.map(([n, p]) => "  " + block(sel(n), p.dark)).join("\n") + "\n}\n";
}

// ---- The hills of the wallpaper (the same ones on every build) ----
function ridge(seed, base, rough) {
    let s = seed;
    const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647 - 0.5;
    let pts = [rnd(), rnd(), rnd(), rnd(), rnd()].map(v => v * rough);
    for (let amp = rough * 0.5; pts.length < 120; amp *= 0.48)
        pts = pts.flatMap((v, i) => i + 1 < pts.length ? [v, (v + pts[i + 1]) / 2 + rnd() * amp] : [v]);
    return "M0 600" + pts.map((v, i) => `L${Math.round(i * 1600 / (pts.length - 1))} ${(base + v).toFixed(1)}`).join("") + "L1600 600Z";
}
const HILLS = `<svg class="hills" viewBox="0 0 1600 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
<defs><radialGradient id="sun"><stop class="s0" offset="0"/><stop class="s1" offset=".22"/><stop class="s2" offset="1"/></radialGradient></defs>
<circle cx="1090" cy="330" r="470" fill="url(#sun)"/>
${[[4211, 330, 190], [977, 400, 170], [31337, 470, 150], [7919, 545, 90]].map(([s, b, r], i) => `<path class="h${i}" d="${ridge(s, b, r)}"/>`).join("\n")}
</svg>`;

// ---- Pages ----
function shell(lang, page, title, desc, body) {
    const t = C[lang], L = LANGS[lang], up = L.dir ? "../" : "", file = p => p === "index" ? "./" : p + ".html";
    const url = l => URL_BASE + LANGS[l].dir + (page === "index" ? "" : page + ".html");
    const cur = p => p === page ? ' aria-current="page"' : "";
    return `<!DOCTYPE html>
<html lang="${L.tag}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="color-scheme" content="light dark">
<link rel="canonical" href="${url(lang)}">
${Object.keys(LANGS).map(l => `<link rel="alternate" hreflang="${LANGS[l].tag}" href="${url(l)}">`).join("\n")}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url(lang)}">
<meta property="og:image" content="${URL_BASE}img/desktop.jpg">
<link rel="icon" href="${up}icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}palettes.css">
<link rel="stylesheet" href="${up}style.css">
<script src="${up}app.js"></script>
</head>
<body class="${page}">
<a class="skip" href="#main">${esc(t.skip)}</a>
<header class="bar">
<nav aria-label="${esc(t.menu)}">
<a class="brand" href="./"${cur("index")}>Hoàng Đức Sell</a>
<a href="guide.html"${cur("guide")}>${esc(t.nav.guide)}</a>
<a href="drive.html"${cur("drive")}>Sell Drive</a>
<a href="${REPO}">GitHub</a>
</nav>
<nav class="langs" aria-label="${esc(t.language)}">
${Object.keys(LANGS).map(l => `<a lang="${LANGS[l].tag}" hreflang="${LANGS[l].tag}" href="${up}${LANGS[l].dir}${file(page)}"${l === lang ? ' aria-current="true"' : ""}>${LANGS[l].name}</a>`).join("\n").replace(/href="(\.\.\/|vi\/|zh\/|\.\.\/vi\/|\.\.\/zh\/)\.\/"/g, 'href="$1"')}
</nav>
</header>
<main id="main">
${body}
</main>
<footer>
<nav aria-label="${esc(t.footerMenu)}">
<a href="guide.html">${esc(t.nav.guide)}</a>
<a href="${REPO}/discussions">${esc(t.ask)}</a>
<a href="${REPO}/issues">${esc(t.report)}</a>
<a href="privacy.html">${esc(t.privacyTitle)}</a>
</nav>
<p>${t.licence}</p>${page === "drive" || page === "privacy" ? `\n<p>${esc(t.trademark)}</p>` : ""}
</footer>
</body>
</html>
`;
}

// two blocks: copied as one, the preview would run straight into the install
const PREVIEW = `git clone ${REPO} ~/.local/share/hoangducdt-sell
~/.local/share/hoangducdt-sell/scripts/install.sh --dry-run`;
const INSTALL = "~/.local/share/hoangducdt-sell/scripts/install.sh";

function home(lang) {
    const t = C[lang].home, up = LANGS[lang].dir ? "../" : "";
    const img = (f, alt, w = 1600, h = 675, lazy = true) => `<img src="${up}img/${f}" alt="${esc(alt)}" width="${w}" height="${h}"${lazy ? ' loading="lazy"' : ""}>`;
    const code = c => `<div class="code" data-copy="${esc(t.copy)}" data-copied="${esc(t.copied)}">${pre(c)}</div>`;
    const shot = s => `<div class="crop ${s.crop}">${img(s.file, s.alt)}</div>`;
    return `<section class="hero">
${HILLS}
<div class="wrap">
<h1>${esc(t.title)}</h1>
<p class="lead">${esc(t.lead)}</p>
<p class="actions"><a class="button" href="#install">${esc(t.install)}</a> <a class="button quiet" href="${REPO}">${esc(t.source)}</a></p>
<fieldset class="palettes" hidden>
<legend>${esc(t.palette)}</legend>
${Object.entries(PALETTES).map(([n, p]) => `<label><input type="radio" name="palette" value="${n}"${n === "sunset" ? " checked" : ""}><span class="dot ${n}"></span>${esc(p.label || t.sunset)}</label>`).join("\n")}
</fieldset>
</div>
</section>
<figure class="wide wrap">
${img("desktop.jpg", t.shotAlt, 1600, 675, false)}
<figcaption>${esc(t.shotCaption)}</figcaption>
<details><summary>${esc(t.demo)}</summary>${img("demo.gif", t.demoAlt, 960, 405)}</details>
</figure>
<div class="wrap features">
<h2 id="features">${esc(t.featuresTitle)}</h2>
${t.features.map(f => `<section class="feature">
<div><h3>${esc(f.title)}</h3>
<p>${esc(f.text)}</p>
<ul>${f.points.map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>
<div class="shots">${f.shots.map(shot).join("")}</div>
</section>`).join("\n")}
</div>
<section class="wrap more">
<h2>${esc(t.moreTitle)}</h2>
<dl>${t.more.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`).join("\n")}</dl>
</section>
<section class="wrap care">
<h2>${esc(t.careTitle)}</h2>
<p>${esc(t.careText)}</p>
<ul>${t.care.map(x => `<li>${x}</li>`).join("\n")}</ul>
</section>
<section class="wrap install">
<h2 id="install">${esc(t.installTitle)}</h2>
<p>${t.needs}</p>
<p>${esc(t.step1)}</p>
${code(PREVIEW)}
<p>${esc(t.step2)}</p>
${code(INSTALL)}
<p>${t.installNote}</p>
<p>${t.dot}</p>
</section>
<section class="wrap faq">
<h2>${esc(t.faqTitle)}</h2>
${t.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join("\n")}
</section>`;
}

function page(lang, name) {
    const t = C[lang];
    if (name === "index") return shell(lang, name, t.home.metaTitle, t.home.lead, home(lang));
    if (name === "guide") {
        const g = guide(lang);
        return shell(lang, name, t.guideTitle + " — Hoàng Đức Sell", t.guideLead, `<div class="doc wrap">
<header><h1>${esc(t.guideTitle)}</h1>
<p class="lead">${esc(t.guideLead)}</p></header>
<nav class="toc" aria-label="${esc(t.onPage)}"><ul>${g.toc.map(h => `<li><a href="#${slug(h)}">${inline(h)}</a></li>`).join("")}</ul></nav>
<article>${g.body}</article>
</div>`);
    }
    const body = fs.readFileSync(path.join(root, "site", `${name}.${lang}.html`), "utf8");
    return shell(lang, name, name === "drive" ? t.driveTitle : t.privacyTitle + " — Sell Drive", t[name + "Desc"], `<article class="text wrap">\n${body}</article>`);
}

function build(out) {
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), s); };
    for (const lang of Object.keys(LANGS)) for (const p of PAGES) put(LANGS[lang].dir + p + ".html", page(lang, p));
    put("palettes.css", palettesCss() + Object.entries(PALETTES).map(([n, p]) => `.dot.${n} { background: linear-gradient(135deg, ${p.dark.accent} 50%, ${p.dark.accent2} 50%); }`).join("\n") + "\n");
    for (const f of ["style.css", "app.js", "icon.svg"]) put(f, fs.readFileSync(path.join(root, "site", f)));
    // Google Search Console's verification file (the OAuth app's site, docs/6.160.0): at the root, unchanged
    for (const f of fs.readdirSync(path.join(root, "site")).filter(n => /^google[0-9a-f]+\.html$/.test(n)))
        put(f, fs.readFileSync(path.join(root, "site", f)));
    for (const f of ["desktop.jpg", "demo.gif", "dashboard.jpg", "control-centre.jpg", "settings-bar.jpg", "settings-look.jpg"])
        put("img/" + f, fs.readFileSync(path.join(root, "docs/screenshots", f)));
}

if (require.main === module) {
    if (process.argv.length !== 3) { console.error("usage: node scripts/gen-site.js <output folder>"); process.exit(1); }
    build(process.argv[2]);
} else module.exports = { build, markdown, slug, vars, PALETTES, LANGS, PAGES };

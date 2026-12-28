#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), out = path.join(root, "packaging/aur");

const names = t => t.split("\n").map(l => l.replace(/#.*/, "").trim().split(/\s+/)[0]).filter(Boolean);
const NOT_ARCH = { mpvpaper: "video wallpapers (CachyOS repo, or the AUR on Arch)" };
const BUILD_ONLY = ["go"];
const req = names(fs.readFileSync(path.join(root, "packages/required.txt"), "utf8")).filter(p => !NOT_ARCH[p] && !BUILD_ONLY.includes(p));
const opt = Object.entries(NOT_ARCH);
let desc = "";
for (const l of fs.readFileSync(path.join(root, "packages/optional.txt"), "utf8").split("\n")) {
    const g = /^## [^|]*\|\s*(.*)$/.exec(l);
    if (g) { desc = g[1].trim(); continue; }
    const p = l.replace(/#.*/, "").trim().split(/\s+/)[0];
    const known = opt.find(([q]) => q === p);
    if (known) known[1] += "; " + desc;
    else if (p && !req.includes(p)) opt.push([p, desc]);
}
const q = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
const NAME = "hoangducdt-sell-git", URL = "https://github.com/hoangducdt/hoangducdt-sell";
const SKIP = [".git", ".github", ".githooks", ".claude", ".gitignore", ".markdownlint-cli2.yaml", "docs", "tests", "dev", "temp",
    "packaging", "node_modules", "package.json", "AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "ROADMAP.md", "ROADMAP.En.md", "ROADMAP.Zh.md"];

const pkgbuild = `pkgname=${NAME}
pkgver=r0
pkgrel=1
pkgdesc='Hoàng Đức Sell — a desktop shell for niri (Quickshell, pure QML)'
arch=('x86_64' 'aarch64')
url='${URL}'
license=('MIT')
depends=(
${req.map(p => "    " + q(p)).join("\n")}
)
optdepends=(
${opt.map(([p, d]) => "    " + q(p + ": " + d)).join("\n")}
)
makedepends=('git' ${BUILD_ONLY.map(q).join(" ")})
provides=('hoangducdt-sell')
conflicts=('hoangducdt-sell')
source=("\${pkgname}::git+\${url}.git")
sha256sums=('SKIP')

pkgver() {
    cd "\${pkgname}"
    printf 'r%s.%s' "$(git rev-list --count HEAD)" "$(git rev-parse --short HEAD)"
}

build() {
    cd "\${pkgname}"
    bash scripts/prebuild.sh bin
}

package() {
    cd "\${pkgname}"
    local dest="\${pkgdir}/usr/share/hoangducdt-sell" f
    install -d "\${dest}"
    for f in * .[!.]*; do
        case "\${f}" in ${SKIP.join("|")}) continue ;; esac
        cp -a --no-preserve=ownership "\${f}" "\${dest}/"
    done
    install -Dm644 LICENSE "\${pkgdir}/usr/share/licenses/\${pkgname}/LICENSE"
    install -d "\${pkgdir}/usr/bin"
    printf '#!/bin/sh\\nexec /usr/share/hoangducdt-sell/scripts/install.sh "$@"\\n' > "\${pkgdir}/usr/bin/hoangducdt-sell-setup"
    chmod 755 "\${pkgdir}/usr/bin/hoangducdt-sell-setup"
}
`;

const srcinfo = [
    `pkgbase = ${NAME}`,
    "\tpkgdesc = Hoàng Đức Sell — a desktop shell for niri (Quickshell, pure QML)",
    "\tpkgver = r0", "\tpkgrel = 1", `\turl = ${URL}`, "\tarch = x86_64", "\tarch = aarch64", "\tlicense = MIT",
    "\tmakedepends = git", ...BUILD_ONLY.map(p => `\tmakedepends = ${p}`),
    ...req.map(p => `\tdepends = ${p}`),
    ...opt.map(([p, d]) => `\toptdepends = ${p}: ${d}`),
    "\tprovides = hoangducdt-sell", "\tconflicts = hoangducdt-sell",
    `\tsource = ${NAME}::git+${URL}.git`, "\tsha256sums = SKIP", "", `pkgname = ${NAME}`, "",
].join("\n");

const files = { PKGBUILD: pkgbuild, ".SRCINFO": srcinfo };
function main() {
    if (process.argv.includes("--check")) {
        const stale = Object.keys(files).filter(f => { try { return fs.readFileSync(path.join(out, f), "utf8") !== files[f]; } catch { return true; } });
        if (stale.length) { console.error("gen-aur: out of date: " + stale.join(", ") + " — run node scripts/gen-aur.js"); process.exit(1); }
    } else {
        fs.mkdirSync(out, { recursive: true });
        for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(out, f), t);
        console.log(`gen-aur: ${req.length} depends, ${opt.length} optdepends`);
    }
}
if (require.main === module) main();
module.exports = { files, req, opt };

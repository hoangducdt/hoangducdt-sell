#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), out = path.join(root, "packaging/aur");

const names = t => t.split("\n").map(l => l.replace(/#.*/, "").trim().split(/\s+/)[0]).filter(Boolean);
const NOT_ARCH = { mpvpaper: "video wallpapers (CachyOS repo, or the AUR on Arch)" };
const BUILD_ONLY = ["go"];
const req = names(fs.readFileSync(path.join(root, "packages/required.txt"), "utf8")).filter(p => !NOT_ARCH[p] && !BUILD_ONLY.includes(p));
const opt = Object.entries(NOT_ARCH);
const GROUP_EN = {
    record: "screen recording and screenshot editing",
    mirror: "mirror one screen onto another (wl-mirror)",
    disks: "format drives as NTFS, btrfs, XFS and F2FS",
    codes: "QR / barcodes: make (zint), scan QR and read text in screenshots (zbar, tesseract)",
    login: "SDDM login screen and Plymouth boot splash in the theme of the shell",
    loginmanager: "the Sell login manager (experimental): built on the machine",
    voice: "speech to text: the AI tab and dictation into apps (whisper.cpp on the machine, wtype to type)",
    input: "Vietnamese input: fcitx5 + Lotus (AUR, needs paru)",
    look: "GTK / cursor themes shared with the shell",
    files: "file search in the launcher (@): plocate (index, fast) or fd",
    photos: "file manager: photo dates and lossless JPEG rotation (exiv2, jpegtran)",
    archives: "file manager: pack, unpack in a sandbox (bubblewrap), open password-protected 7z / rar (7zip)",
    pdf: "the Sell PDF viewer (poppler-glib), reading files in a sandbox (bubblewrap)",
    torrent: "torrents and magnet links in the Sell download manager (libtorrent)",
    fingerprint: "unlock the screen with a fingerprint, enrol / remove fingers in Settings (fprintd; python-gobject to remove one)",
    onedrive: "OneDrive: files download on open, keep on this device, free up space, file manager menu",
    gdrive: "Google Drive: files download on open, keep on this device, free up space, file manager menu; Docs / Sheets / Slides open in the browser",
    ed2k: "eD2k file links in the Sell download window (aMule in the background)",
    cliphist: "the old clipboard history (cliphist): only to keep an old history not yet moved to the Sell store",
};
let desc = "", group = "";
const groupDesc = {};
for (const l of fs.readFileSync(path.join(root, "packages/optional.txt"), "utf8").split("\n")) {
    const g = /^## ([^|]*)\|\s*(.*)$/.exec(l);
    if (g) { group = g[1].trim(); desc = GROUP_EN[group] ?? g[2].trim(); groupDesc[group] = desc; continue; }
    const p = l.replace(/#.*/, "").trim().split(/\s+/)[0];
    const known = opt.find(([q]) => q === p);
    if (known) known[1] += "; " + desc;
    else if (p && !req.includes(p)) opt.push([p, desc]);
}
for (const o of opt) if (o[0] === "go") o[1] = groupDesc.loginmanager;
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
const BIN = "hoangducdt-sell-bin", BIN_ARCHES = ["x86_64", "aarch64"];
function binFiles(version, sums) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("version must be X.Y.Z: " + version);
    for (const k of ["source"].concat(BIN_ARCHES)) if (!/^[0-9a-f]{64}$/.test(String(sums[k]))) throw new Error("bad sha256 for " + k);
    const tar = a => `${BIN}-\${pkgver}-${a}.tar.gz::\${url}/releases/download/v\${pkgver}/${BIN}-\${pkgver}-${a}.tar.gz`;
    const tarInfo = a => `${BIN}-${version}-${a}.tar.gz::${URL}/releases/download/v${version}/${BIN}-${version}-${a}.tar.gz`;
    const pkgbuild = `pkgname=${BIN}
pkgver=${version}
pkgrel=1
pkgdesc='Hoàng Đức Sell — a desktop shell for niri (Quickshell, pure QML), with its helpers prebuilt'
arch=(${BIN_ARCHES.map(q).join(" ")})
url='${URL}'
license=('MIT')
depends=(
${req.map(p => "    " + q(p)).join("\n")}
)
optdepends=(
${opt.map(([p, d]) => "    " + q(p + ": " + d)).join("\n")}
)
provides=('hoangducdt-sell')
conflicts=('hoangducdt-sell')
source=("hoangducdt-sell-\${pkgver}.tar.gz::\${url}/archive/refs/tags/v\${pkgver}.tar.gz")
${BIN_ARCHES.map(a => `source_${a}=("${tar(a)}")`).join("\n")}
sha256sums=('${sums.source}')
${BIN_ARCHES.map(a => `sha256sums_${a}=('${sums[a]}')`).join("\n")}

package() {
    cd "hoangducdt-sell-\${pkgver}"
    local dest="\${pkgdir}/usr/share/hoangducdt-sell" f
    install -d "\${dest}"
    for f in * .[!.]*; do
        case "\${f}" in ${SKIP.join("|")}|bin) continue ;; esac
        cp -a --no-preserve=ownership "\${f}" "\${dest}/"
    done
    cp -a --no-preserve=ownership "\${srcdir}/bin" "\${dest}/"
    install -Dm644 LICENSE "\${pkgdir}/usr/share/licenses/\${pkgname}/LICENSE"
    install -d "\${pkgdir}/usr/bin"
    printf '#!/bin/sh\\nexec /usr/share/hoangducdt-sell/scripts/install.sh "$@"\\n' > "\${pkgdir}/usr/bin/hoangducdt-sell-setup"
    chmod 755 "\${pkgdir}/usr/bin/hoangducdt-sell-setup"
}
`;
    const srcinfo = [
        `pkgbase = ${BIN}`,
        "\tpkgdesc = Hoàng Đức Sell — a desktop shell for niri (Quickshell, pure QML), with its helpers prebuilt",
        `\tpkgver = ${version}`, "\tpkgrel = 1", `\turl = ${URL}`, ...BIN_ARCHES.map(a => `\tarch = ${a}`), "\tlicense = MIT",
        ...req.map(p => `\tdepends = ${p}`),
        ...opt.map(([p, d]) => `\toptdepends = ${p}: ${d}`),
        "\tprovides = hoangducdt-sell", "\tconflicts = hoangducdt-sell",
        `\tsource = hoangducdt-sell-${version}.tar.gz::${URL}/archive/refs/tags/v${version}.tar.gz`,
        ...BIN_ARCHES.map(a => `\tsource_${a} = ${tarInfo(a)}`),
        `\tsha256sums = ${sums.source}`,
        ...BIN_ARCHES.map(a => `\tsha256sums_${a} = ${sums[a]}`),
        "", `pkgname = ${BIN}`, "",
    ].join("\n");
    return { PKGBUILD: pkgbuild, ".SRCINFO": srcinfo };
}

function main() {
    const bin = process.argv.indexOf("--bin");
    if (bin >= 0) {
        const [version, source, x86_64, aarch64, dir] = process.argv.slice(bin + 1);
        if (!dir) { console.error("usage: gen-aur.js --bin <X.Y.Z> <sha256 source> <sha256 x86_64> <sha256 aarch64> <folder>"); process.exit(64); }
        fs.mkdirSync(dir, { recursive: true });
        for (const [f, t] of Object.entries(binFiles(version, { source, x86_64, aarch64 }))) fs.writeFileSync(path.join(dir, f), t);
        return;
    }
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
module.exports = { files, binFiles, req, opt, GROUP_EN };

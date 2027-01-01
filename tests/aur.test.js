const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const root = path.join(__dirname, "..");

test("aur: packaging/aur/PKGBUILD and .SRCINFO match packages/*.txt (node scripts/gen-aur.js)", () => {
    const r = spawnSync("node", [path.join(root, "scripts/gen-aur.js"), "--check"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
});

test("aur: depends = required.txt, optdepends from optional.txt with their group, nothing twice", () => {
    const { req, opt } = require("../scripts/gen-aur.js");
    assert.ok(req.includes("quickshell") && req.includes("niri"));
    const o = new Map(opt);
    assert.match(o.get("go"), /login screen/);
    assert.ok(!o.has("sddm"));
    assert.ok(!opt.some(([p]) => req.includes(p)), "a required package is not optional too");
    assert.equal(new Set(opt.map(([p]) => p)).size, opt.length);
});

test("aur: the package leaves the repo's tooling out and ships what the shell runs from", () => {
    const { files } = require("../scripts/gen-aur.js");
    const skip = /case "\$\{f\}" in ([^)]*)\)/.exec(files.PKGBUILD)[1].split("|");
    for (const d of ["docs", "tests", "dev", ".git", ".github"]) assert.ok(skip.includes(d), d);
    for (const d of ["shell.qml", "modules", "lib", "services", "scripts", "assets", "login", "config", "LICENSE"]) assert.ok(!skip.includes(d), d);
});

test("PKGBUILD: a package outside Arch's repos is an optdepends, not a depends (audit 5 R3#8)", () => {
    const p = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "packaging/aur/PKGBUILD"), "utf8");
    const dep = /depends=\(\n([\s\S]*?)\n\)/.exec(p)[1], opt = /optdepends=\(\n([\s\S]*?)\n\)/.exec(p)[1];
    assert.doesNotMatch(dep, /'mpvpaper'/);
    assert.match(opt, /'mpvpaper: /);
});

test("packages: the file search's and the fingerprints' programs are optional groups (audit 7 R4#F3)", () => {
    const { opt } = require("../scripts/gen-aur.js");
    const o = new Map(opt);
    for (const p of ["plocate", "fd", "fprintd", "python-gobject"]) assert.ok(o.has(p), p);
});

test("aur: sell-files and sell-clip are built when packaging (bin/ is shipped), so go is a makedepends and not something the user installs", () => {
    const { files } = require("../scripts/gen-aur.js");
    const p = files.PKGBUILD, s = files[".SRCINFO"];
    const dep = /\ndepends=\(\n([\s\S]*?)\n\)/.exec(p)[1];
    assert.doesNotMatch(dep, /'go'/);
    assert.match(p, /^makedepends=\('git' 'go'\)$/m);
    assert.match(p, /^arch=\('x86_64' 'aarch64'\)$/m);
    assert.match(p, /^build\(\) \{\n {4}cd "\$\{pkgname\}"\n {4}bash scripts\/prebuild\.sh bin\n\}$/m);
    const skip = /case "\$\{f\}" in ([^)]*)\)/.exec(p)[1].split("|");
    assert.ok(!skip.includes("bin"));
    assert.match(s, /^\tmakedepends = go$/m);
    assert.doesNotMatch(s, /^\tdepends = go$/m);
    assert.match(s, /^\tarch = x86_64\n\tarch = aarch64$/m);
    assert.match(require("node:fs").readFileSync(require("node:path").join(__dirname, "..", ".gitignore"), "utf8"), /^\/bin\/$/m, "a local prebuild is never committed");
});

test("aur -bin: the release's PKGBUILD takes the source of the version tag and the binaries built for the machine's arch, needs no go, checks every download", () => {
    const { binFiles } = require("../scripts/gen-aur.js");
    const sums = { source: "a".repeat(64), x86_64: "b".repeat(64), aarch64: "c".repeat(64) };
    const f = binFiles("1.2.3", sums), p = f.PKGBUILD, s = f[".SRCINFO"];
    assert.match(p, /^pkgname=hoangducdt-sell-bin$/m);
    assert.match(p, /^pkgver=1\.2\.3$/m);
    assert.match(p, /^arch=\('x86_64' 'aarch64'\)$/m);
    assert.doesNotMatch(p, /'go'/);
    assert.doesNotMatch(p, /^makedepends=/m);
    assert.match(p, /^provides=\('hoangducdt-sell'\)$/m);
    assert.match(p, /^conflicts=\('hoangducdt-sell'\)$/m);
    assert.match(p, /^source=\("hoangducdt-sell-\$\{pkgver\}\.tar\.gz::\$\{url\}\/archive\/refs\/tags\/v\$\{pkgver\}\.tar\.gz"\)$/m);
    assert.match(p, /^source_x86_64=\("hoangducdt-sell-bin-\$\{pkgver\}-x86_64\.tar\.gz::\$\{url\}\/releases\/download\/v\$\{pkgver\}\/hoangducdt-sell-bin-\$\{pkgver\}-x86_64\.tar\.gz"\)$/m);
    assert.match(p, new RegExp("^sha256sums=\\('" + sums.source + "'\\)$", "m"));
    assert.match(p, new RegExp("^sha256sums_x86_64=\\('" + sums.x86_64 + "'\\)$", "m"));
    assert.match(p, new RegExp("^sha256sums_aarch64=\\('" + sums.aarch64 + "'\\)$", "m"));
    assert.match(p, /cd "hoangducdt-sell-\$\{pkgver\}"/);
    assert.match(p, /cp -a --no-preserve=ownership "\$\{srcdir\}\/bin" "\$\{dest\}\/"/);
    assert.doesNotMatch(p, /^pkgver\(\)/m);
    assert.match(s, /^\tpkgver = 1\.2\.3$/m);
    assert.match(s, /^\tsource_aarch64 = hoangducdt-sell-bin-1\.2\.3-aarch64\.tar\.gz::https:\/\/github\.com\/hoangducdt\/hoangducdt-sell\/releases\/download\/v1\.2\.3\/hoangducdt-sell-bin-1\.2\.3-aarch64\.tar\.gz$/m);
    assert.match(s, new RegExp("^\\tsha256sums_aarch64 = " + sums.aarch64 + "$", "m"));
    assert.doesNotMatch(s, /depends = go$/m);
    assert.throws(() => binFiles("1.2", sums));
    assert.throws(() => binFiles("1.2.3", { ...sums, x86_64: "zz" }));
});

test("release workflow: a published release gets the binaries for both arches and the -bin PKGBUILD; the AUR is pushed to only with the owner's key and the host key they checked", () => {
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", ".github/workflows/release.yml"), "utf8");
    assert.match(w, /^on:\n {2}release:\n {4}types: \[published\]$/m);
    assert.match(w, /goarch: amd64\n\s+arch: x86_64/);
    assert.match(w, /goarch: arm64\n\s+arch: aarch64/);
    assert.match(w, /GOARCH: \$\{\{ matrix\.goarch \}\}/);
    assert.match(w, /bash scripts\/prebuild\.sh out\/bin/);
    assert.match(w, /node scripts\/gen-aur\.js --bin /);
    assert.match(w, /gh release upload /);
    assert.match(w, /^ {6}contents: write$/m);
    const step = w.slice(w.indexOf("- name: Push to the AUR"));
    assert.match(step, /^ {10}AUR_SSH_KEY: \$\{\{ secrets\.AUR_SSH_KEY \}\}$/m);
    assert.match(step, /^ {10}AUR_KNOWN_HOSTS: \$\{\{ secrets\.AUR_KNOWN_HOSTS \}\}$/m);
    assert.equal((w.match(/secrets\.AUR_/g) || []).length, 2, "the AUR secrets reach only the push step");
    assert.doesNotMatch(step, /GH_TOKEN/, "the push step does not see the GitHub token");
    assert.equal((w.match(/^ {10}GH_TOKEN: \$\{\{ github\.token \}\}$/mg) || []).length, 2, "the token only on the two steps that call gh");
    assert.match(step, /\[ -n "\$AUR_SSH_KEY" \] && \[ -n "\$AUR_KNOWN_HOSTS" \] \|\| \{ echo [^}]*; exit 0; \}/);
    assert.match(w, /-o UserKnownHostsFile=\$HOME\/\.ssh\/known_hosts/);
    assert.equal((w.match(/persist-credentials: false/g) || []).length, (w.match(/uses: actions\/checkout@/g) || []).length, "no checkout keeps the token in .git");
    assert.match(w, /\[\[ "\$TAG" =~ \^v\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$ \]\]/, "the tag is checked as gen-aur.js checks it, before anything is built");
    assert.match(w, /^defaults:\n {2}run:\n {4}shell: bash$/m);
    assert.match(w, /StrictHostKeyChecking=yes/, "the AUR's host key is the one the owner checked, never taken on first sight");
    assert.doesNotMatch(w, /ssh-keyscan/);
    assert.match(w, /TAG: \$\{\{ github\.event\.release\.tag_name \}\}/);
    assert.doesNotMatch(w, /run:[^\n]*\$\{\{ github\.event\.release/, "the tag reaches scripts through env, never pasted into them");
    assert.match(w, /git config user\.name "\$\{\{ github\.actor \}\}"/);
    assert.doesNotMatch(w, /user\.(name|email) "[^"$]/, "the AUR commit is signed by whoever runs the release, no name or address written in");
});

test("aur: both packages ship sell-drive, so go is optional only for the login screen, which is built on the machine", () => {
    const { files, binFiles } = require("../scripts/gen-aur.js");
    const sums = { source: "a".repeat(64), x86_64: "b".repeat(64), aarch64: "c".repeat(64) };
    for (const p of [files.PKGBUILD, binFiles("1.2.3", sums).PKGBUILD]) {
        const go = /^ {4}'go: (.*)'$/m.exec(p);
        assert.ok(go, "go is an optdepends");
        assert.match(go[1], /^the Sell login screen/);
        assert.doesNotMatch(go[1], /OneDrive/);
    }
});

test("aur: optdepends are told in English, one line for every optional group (F10a)", () => {
    const { opt, GROUP_EN } = require("../scripts/gen-aur.js");
    const groups = [...require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "packages/optional.txt"), "utf8").matchAll(/^## (\w+)/gm)].map(m => m[1]);
    assert.deepEqual(Object.keys(GROUP_EN).sort(), groups.sort());
    for (const [p, d] of opt) assert.doesNotMatch(d, /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i, p + ": " + d);
    const p = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "packaging/aur/PKGBUILD"), "utf8");
    assert.doesNotMatch(/optdepends=\(\n([\s\S]*?)\n\)/.exec(p)[1], /[ạảãầấậẩẫăằắặẳẵẹẻẽềếệểễịỉĩọỏõồốộổỗơờớợởỡụủũưừứựửữỳỵỷỹđ]/i);
});

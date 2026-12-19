const test = require("node:test");
const assert = require("node:assert");
const P = require("../lib/pkgsearch.js");
const L = require("../lib/launcher.js");

const PACMAN = [
    "extra/firefox 133.0-1 [installed]",
    "    Fast, Private & Safe Web Browser",
    "core/linux 6.12.1-1 (base) [installed: 6.11-1]",
    "    The Linux kernel and modules",
    "extra/firefox-i18n-vi 133.0-1",
    "    Vietnamese language pack for Firefox",
].join("\n");
const FLATPAK = [
    "org.mozilla.firefox\tFirefox\tFast, Private & Safe Web Browser\t133.0\tflathub",
    "io.gitlab.librewolf-community\tLibreWolf\tA custom version of Firefox\t133.0\tflathub,other",
    "bad id\tX\tY\t1\tflathub",
].join("\n");
const AUR = JSON.stringify({ resultcount: 3, type: "search", results: [
    { Name: "firefox-nightly", Version: "135.0a1-1", Description: "Nightly", NumVotes: 10, Popularity: 0.5 },
    { Name: "firefox", Version: "1-1", Description: "dup of the repo one", NumVotes: 1, Popularity: 9 },
    { Name: "firefox-pwa", Version: "2.0-1", Description: "PWAs", NumVotes: 300, Popularity: 3.2 },
] });

function out(o) {
    return ["@pacman", o.pacman ?? "", "@foreign", o.foreign ?? "", "@flatpak", o.flatpak ?? "", "@flocal", o.flocal ?? "",
            "@aur", o.aur ?? "", "@end"].join("\n");
}

test("parse: pacman -Ss pairs, the installed mark and the repo", () => {
    const r = P.parse(out({ pacman: PACMAN }));
    assert.deepStrictEqual(r.pacman.map(x => [x.repo, x.name, x.version, x.installed]),
        [["extra", "firefox", "133.0-1", true], ["core", "linux", "6.12.1-1", true], ["extra", "firefox-i18n-vi", "133.0-1", false]]);
    assert.strictEqual(r.pacman[0].desc, "Fast, Private & Safe Web Browser");
});

test("parse: a package in several repos (CachyOS' optimised ones) once, the first repo (pacman's order)", () => {
    const r = P.parse(out({ pacman: "cachyos-extra-v3/firefox 133.0-2 [installed]\n    A\nextra/firefox 133.0-1\n    B" }));
    assert.deepStrictEqual(r.pacman.map(x => x.repo + "/" + x.name), ["cachyos-extra-v3/firefox"]);
});

test("parse: flatpak columns (first remote), installed from flatpak list; bad ids dropped", () => {
    const r = P.parse(out({ flatpak: FLATPAK, flocal: "org.mozilla.firefox" }));
    assert.deepStrictEqual(r.flatpak.map(x => [x.id, x.name, x.remote, x.installed]),
        [["org.mozilla.firefox", "Firefox", "flathub", true], ["io.gitlab.librewolf-community", "LibreWolf", "flathub", false]]);
    assert.strictEqual(r.flatpakAvailable, true);
});

test("parse: AUR by popularity, installed from pacman -Qm; an RPC error or junk → none", () => {
    const r = P.parse(out({ aur: AUR, foreign: "firefox-pwa" }));
    assert.deepStrictEqual(r.aur.map(x => [x.name, x.installed]), [["firefox", false], ["firefox-pwa", true], ["firefox-nightly", false]]);
    assert.deepStrictEqual(P.parse(out({ aur: '{"type":"error","error":"Too many package results."}' })).aur, []);
    assert.deepStrictEqual(P.parse(out({ aur: "<html>" })).aur, []);
    assert.strictEqual(P.parse("@pacman\n@end").flatpakAvailable, false);
});

test("merge: exact name first, then pacman, flatpak, AUR; an AUR name the repos have is dropped", () => {
    const rows = P.merge(P.parse(out({ pacman: PACMAN, flatpak: FLATPAK, aur: AUR })), "firefox", 50);
    assert.deepStrictEqual(rows.map(x => x.src + ":" + (x.id || x.name)), [
        "pacman:firefox", "flatpak:org.mozilla.firefox", "pacman:linux", "pacman:firefox-i18n-vi",
        "flatpak:io.gitlab.librewolf-community", "aur:firefox-pwa", "aur:firefox-nightly"]);
    assert.strictEqual(P.merge(P.parse(out({ pacman: PACMAN })), "x", 2).length, 2);
});

test("term: 2–64 characters, one line", () => {
    assert.strictEqual(P.validTerm("fi"), true);
    assert.strictEqual(P.validTerm("f"), false);
    assert.strictEqual(P.validTerm("a\nb"), false);
    assert.strictEqual(P.validTerm("x".repeat(65)), false);
    assert.deepStrictEqual(P.argv("fire fox", true).slice(-2), ["fire fox", "1"]);
    assert.deepStrictEqual(P.argv("fire", false).slice(-2), ["fire", "0"]);
});

test("install: pacman through pkexec in the shell, flatpak in the shell, AUR in a terminal (PKGBUILD review)", () => {
    assert.deepStrictEqual(P.install({ src: "pacman", name: "firefox" }, "paru"),
        { inShell: ["pkexec", "pacman", "-S", "--needed", "--noconfirm", "--", "firefox"] });
    assert.deepStrictEqual(P.install({ src: "flatpak", id: "org.mozilla.firefox", remote: "flathub" }, ""),
        { inShell: ["flatpak", "install", "-y", "--noninteractive", "flathub", "org.mozilla.firefox"] });
    assert.deepStrictEqual(P.install({ src: "aur", name: "firefox-pwa" }, "yay"), { terminal: ["yay", "-S", "--", "firefox-pwa"] });
    assert.strictEqual(P.install({ src: "aur", name: "firefox-pwa" }, ""), null, "no AUR helper");
    assert.strictEqual(P.install({ src: "aur", name: "x" }, "rm"), null, "an unknown helper");
    assert.strictEqual(P.install({ src: "pacman", name: "-rf" }, ""), null);
    assert.strictEqual(P.install({ src: "flatpak", id: "org.a.b", remote: "--user" }, ""), null);
});

test("launcher: + is the package search", () => {
    assert.deepStrictEqual(L.parsePrefix("+firefox"), { mode: "packages", term: "firefox" });
    assert.ok(L.PROVIDERS.some(p => p.prefix === "+" && p.mode === "packages"));
});

test("repoInstall: valid repo names only, all or nothing (5.96.1)", () => {
    assert.deepStrictEqual(P.repoInstall(["plocate", "fd"]), ["pkexec", "pacman", "-S", "--needed", "--noconfirm", "--", "plocate", "fd"]);
    assert.equal(P.repoInstall([]), null);
    assert.equal(P.repoInstall(["fd", "-Syu"]), null);
    assert.equal(P.repoInstall(["fd; rm -rf ~"]), null);
    assert.equal(P.repoInstall("fd"), null);
});

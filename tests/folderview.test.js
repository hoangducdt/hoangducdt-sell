"use strict";
// Folder View (6.129.1): a desktop widget showing a folder's items (the Desktop folder by default).
const test = require("node:test");
const assert = require("node:assert");
const F = require("../lib/folderview.js");

test("kindOf: by extension, folders first, case ignored", () => {
    assert.equal(F.kindOf("Ảnh", true), "folder");
    assert.equal(F.kindOf("a.PNG", false), "image");
    assert.equal(F.kindOf("clip.mkv", false), "video");
    assert.equal(F.kindOf("song.flac", false), "audio");
    assert.equal(F.kindOf("notes.md", false), "text");
    assert.equal(F.kindOf("main.rs", false), "code");
    assert.equal(F.kindOf("x.tar.zst", false), "archive");
    assert.equal(F.kindOf("doc.pdf", false), "pdf");
    assert.equal(F.kindOf("firefox.desktop", false), "app");
    assert.equal(F.kindOf("Makefile", false), "file");
    assert.equal(F.kindOf(".bashrc", false), "file");
});

test("iconFor: a Material symbol per kind", () => {
    assert.equal(F.iconFor("folder"), "folder");
    assert.equal(F.iconFor("image"), "image");
    assert.equal(F.iconFor("pdf"), "picture_as_pdf");
    assert.equal(F.iconFor("nope"), "draft");
});

test("desktopFolder: the option, else xdg-user-dir's answer, else ~/Desktop; ~ expanded", () => {
    assert.equal(F.desktopFolder("~/Bàn làm việc", "/home/u/Desktop", "/home/u"), "/home/u/Bàn làm việc");
    assert.equal(F.desktopFolder("", "/home/u/Màn hình\n", "/home/u"), "/home/u/Màn hình");
    assert.equal(F.desktopFolder("", "", "/home/u"), "/home/u/Desktop");
    assert.equal(F.desktopFolder("  ", "/home/u", "/home/u"), "/home/u/Desktop", "xdg-user-dir gives HOME when unset");
    assert.equal(F.desktopFolder("/srv/share/", "", "/home/u"), "/srv/share");
});

test("SORTS / sortField: what FolderListModel sorts by", () => {
    assert.deepEqual(F.SORTS, ["name", "time", "type"]);
    assert.equal(F.sortField("time"), "Time");
    assert.equal(F.sortField("type"), "Type");
    assert.equal(F.sortField("x"), "Name");
});

test("appTarget: a .desktop file's id for the app list", () => {
    assert.equal(F.appTarget("/home/u/Desktop/firefox.desktop"), "firefox.desktop");
    assert.equal(F.appTarget("/home/u/Desktop/a.txt"), "");
});

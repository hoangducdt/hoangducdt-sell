"use strict";
// Switch user (6.124.1): the display manager's greeter (SDDM / LightDM seat, GDM transient display),
// and other users' graphical sessions on this seat (loginctl). Read when the power menu opens.
const test = require("node:test");
const assert = require("node:assert");
const U = require("../lib/switchuser.js");

const sessions = JSON.stringify([
    { session: "2", uid: 1000, user: "me", seat: "seat0", class: "user", tty: "tty2" },
    { session: "3", uid: 1000, user: "me", seat: null, class: "manager" },
    { session: "5", uid: 1001, user: "lan", seat: "seat0", class: "user", tty: "tty3" },
    { session: "6", uid: 1002, user: "sddm", seat: "seat0", class: "greeter" },
    { session: "7", uid: 1003, user: "binh", seat: "seat1", class: "user" },
    { session: "c1", uid: 1004, user: "ssh", seat: null, class: "user" },
    { session: "8; rm", uid: 1005, user: "bad", seat: "seat0", class: "user" }
]);

test("parse: a display manager seat with SwitchToGreeter, other users' sessions on this seat", () => {
    const r = U.parse("seat /org/freedesktop/DisplayManager/Seat0\n--sessions\n" + sessions, 1000, "seat0");
    assert.equal(r.method, "seat");
    assert.equal(r.seatPath, "/org/freedesktop/DisplayManager/Seat0");
    assert.deepEqual(r.sessions, [{ id: "5", user: "lan" }]);
    assert.equal(U.available(r), true);
});

test("parse: GDM, none, a strange seat path, broken JSON", () => {
    assert.equal(U.parse("gdm\n--sessions\n[]", 1000, "seat0").method, "gdm");
    const none = U.parse("none\n--sessions\n[]", 1000, "seat0");
    assert.equal(none.method, "none");
    assert.equal(U.available(none), false);
    assert.equal(U.parse("seat /org/x;rm -rf\n--sessions\n[]", 1000, "seat0").method, "none");
    assert.deepEqual(U.parse("none\n--sessions\n{oops", 1000, "seat0").sessions, []);
    assert.deepEqual(U.parse("", 1000, "seat0"), { method: "none", seatPath: "", sessions: [] });
    assert.equal(U.available({ method: "none", sessions: [{ id: "5", user: "lan" }] }), true, "another session is enough");
});

test("greeterArgv: the right D-Bus call for each display manager, nothing without one", () => {
    assert.deepEqual(U.greeterArgv({ method: "seat", seatPath: "/org/freedesktop/DisplayManager/Seat0" }),
        ["busctl", "--system", "call", "org.freedesktop.DisplayManager", "/org/freedesktop/DisplayManager/Seat0", "org.freedesktop.DisplayManager.Seat", "SwitchToGreeter"]);
    assert.deepEqual(U.greeterArgv({ method: "gdm" }),
        ["busctl", "--system", "call", "org.gnome.DisplayManager", "/org/gnome/DisplayManager/LocalDisplayFactory", "org.gnome.DisplayManager.LocalDisplayFactory", "CreateTransientDisplay"]);
    assert.deepEqual(U.greeterArgv({ method: "none" }), []);
    assert.deepEqual(U.greeterArgv({ method: "seat", seatPath: "/evil" }), []);
});

test("activateArgv: loginctl activate, only a plain session id", () => {
    assert.deepEqual(U.activateArgv("5"), ["loginctl", "activate", "5"]);
    assert.deepEqual(U.activateArgv("c12"), ["loginctl", "activate", "c12"]);
    assert.deepEqual(U.activateArgv("5; rm"), []);
    assert.deepEqual(U.activateArgv(""), []);
});

test("DETECT_SH is a script reading the seat path from the environment", () => {
    assert.match(U.DETECT_SH, /XDG_SEAT_PATH/);
    assert.match(U.DETECT_SH, /--sessions/);
    assert.match(U.DETECT_SH, /list-sessions --json=short/);
});

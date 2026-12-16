"use strict";
// 6.90: a phone's notifications (KDE Connect mirrors them, the hint x-kde-origin-name = the phone)
// shown with a phone icon and grouped by phone in the history
const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/notifs.js");

test("phoneDevice: KDE Connect's notifications → the phone's name; anything else → \"\"", () => {
    assert.equal(N.phoneDevice("KDE Connect", "org.kde.kdeconnect.daemon", { "x-kde-origin-name": "Pixel 8" }), "Pixel 8");
    assert.equal(N.phoneDevice("kdeconnect", "", { "x-kde-origin-name": " Galaxy " }), "Galaxy");
    assert.equal(N.phoneDevice("KDE Connect", "", {}), "", "no phone named: an ordinary KDE Connect notice");
    assert.equal(N.phoneDevice("Firefox", "firefox", { "x-kde-origin-name": "Pixel 8" }), "", "only KDE Connect speaks for a phone");
    assert.equal(N.phoneDevice("KDE Connect", "org.kde.kdeconnect.daemon", { "x-kde-origin-name": 5 }), "");
    assert.equal(N.phoneDevice("KDE Connect", "org.kde.kdeconnect.daemon", null), "");
    assert.equal(N.phoneDevice("KDE Connect", "", { "x-kde-origin-name": "x".repeat(200) }).length, 60, "a name is cut");
});

test("groupByApp: a phone's notifications are one group under the phone (any app on it), muted as KDE Connect", () => {
    const h = [
        { id: 1, appName: "KDE Connect", device: "Pixel 8", summary: "WhatsApp", time: 30 },
        { id: 2, appName: "Firefox", time: 20 },
        { id: 3, appName: "KDE Connect", device: "pixel 8", summary: "Gmail", time: 10 },
        { id: 4, appName: "KDE Connect", device: "Galaxy", summary: "SMS", time: 5 },
        { id: 5, appName: "KDE Connect", time: 1 }
    ];
    const g = N.groupByApp(h);
    assert.deepEqual(g.map(x => [x.app, x.items.map(i => i.id), !!x.phone]),
        [["Pixel 8", [1, 3], true], ["Firefox", [2], false], ["Galaxy", [4], true], ["KDE Connect", [5], false]]);
    assert.notEqual(g[0].key, N.groupByApp([{ appName: "Pixel 8", time: 1 }])[0].key, "an app called like the phone is another group");
    assert.equal(g[0].muteApp, "KDE Connect");
    assert.equal(g[1].muteApp, "Firefox");
});

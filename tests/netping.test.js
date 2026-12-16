const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/netping.js");

test("parseLine: replies, no answer (ping -O), other lines", () => {
    assert.deepEqual(N.parseLine("64 bytes from 1.1.1.1: icmp_seq=3 ttl=53 time=44.3 ms"), { seq: 3, ms: 44.3 });
    assert.deepEqual(N.parseLine("64 bytes from 8.8.8.8: icmp_seq=12 ttl=117 time=1.05 ms"), { seq: 12, ms: 1.05 });
    assert.deepEqual(N.parseLine("no answer yet for icmp_seq=4"), { seq: 4, lost: true });
    assert.equal(N.parseLine("PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data."), null);
    assert.equal(N.parseLine("From 192.168.1.1 icmp_seq=5 Destination Host Unreachable").lost, true);
    assert.equal(N.parseLine(""), null);
});

test("add / stats: average, jitter, loss over the window", () => {
    let w = [];
    for (const l of [{ seq: 1, ms: 10 }, { seq: 2, ms: 20 }, { seq: 3, lost: true }, { seq: 4, ms: 10 }]) w = N.add(w, l);
    const s = N.stats(w);
    assert.equal(s.ping, 13.3);
    assert.equal(s.jitter, 10);           // |20-10|, |10-20|
    assert.equal(s.loss, 25);
    assert.equal(s.last, 10);
    assert.deepEqual(N.stats([]), { ping: -1, jitter: -1, loss: -1, last: -1 });
    assert.deepEqual(N.stats([{ seq: 1, lost: true }]), { ping: -1, jitter: -1, loss: 100, last: -1 });
    // a late reply after its "no answer" replaces it; the window keeps the last N
    w = N.add(w, { seq: 3, ms: 30 });
    assert.equal(N.stats(w).loss, 0);
    let big = [];
    for (let i = 1; i <= N.WINDOW + 5; i++) big = N.add(big, { seq: i, ms: i });
    assert.equal(big.length, N.WINDOW);
});

test("targets: cloudflare / google / router (default gateway), argv validated", () => {
    assert.equal(N.hostFor("cloudflare", ""), "1.1.1.1");
    assert.equal(N.hostFor("google", ""), "8.8.8.8");
    assert.equal(N.hostFor("router", "192.168.1.1"), "192.168.1.1");
    assert.equal(N.hostFor("router", ""), "");
    assert.equal(N.hostFor("x", ""), "1.1.1.1");
    assert.equal(N.gateway("default via 192.168.1.1 dev wlan0 proto dhcp metric 600\n"), "192.168.1.1");
    assert.equal(N.gateway("default via fe80::1 dev wlan0\n"), "fe80::1");
    assert.equal(N.gateway(""), "");
    assert.equal(N.gateway("default via -oops dev x"), "");
    assert.deepEqual(N.argv("1.1.1.1"), ["ping", "-n", "-O", "-i", "1", "-W", "1", "--", "1.1.1.1"]);
    assert.equal(N.argv("-f"), null);
    assert.equal(N.argv("1.1.1.1; rm"), null);
});

test("level: good / fair / bad", () => {
    assert.equal(N.level({ ping: 20, jitter: 2, loss: 0 }), "good");
    assert.equal(N.level({ ping: 90, jitter: 2, loss: 0 }), "fair");
    assert.equal(N.level({ ping: 20, jitter: 40, loss: 0 }), "fair");
    assert.equal(N.level({ ping: 20, jitter: 2, loss: 5 }), "bad");
    assert.equal(N.level({ ping: 200, jitter: 2, loss: 0 }), "bad");
    assert.equal(N.level({ ping: -1, jitter: -1, loss: -1 }), "");
});

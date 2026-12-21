const PIN_MS = 4000;

function scrollFor(hitY, contentH, viewH) {
    return Math.max(0, Math.min(contentH - viewH, hitY - 40));
}

function pin(now) { return { at: now, until: now + PIN_MS }; }

function pinStep(p, now, user, curY, hitY, contentH, viewH) {
    if (!p || now > p.until || user) return { y: null, keep: false };
    const want = scrollFor(hitY, contentH, viewH);
    return { y: Math.abs(want - curY) <= 1 ? null : want, keep: true };
}

function searchDesc(s) {
    return String(s || "").replace(/%\d+/g, "…");
}

if (typeof module !== "undefined") module.exports = { PIN_MS, scrollFor, pin, pinStep, searchDesc };

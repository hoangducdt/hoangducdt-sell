// 6.141: where Settings scrolls for a search hit, and keeping that hit in view while the rows above it
// are still filling in (a Wi-Fi list, an embedded page reading its file) — until the user scrolls
// (drag, flick, wheel: not contentY moving, the view moves itself when the page shrinks) or PIN_MS passed.

const PIN_MS = 4000;

// contentY that shows a row at hitY (page coordinates) 40 px below the top, within the page
function scrollFor(hitY, contentH, viewH) {
    return Math.max(0, Math.min(contentH - viewH, hitY - 40));
}

// a pin made at `now`
function pin(now) { return { at: now, until: now + PIN_MS }; }

// the page changed (user: the user scrolled since p.at; curY: contentY now; hitY: the row now)
// → { y: contentY to set or null, keep }
function pinStep(p, now, user, curY, hitY, contentH, viewH) {
    if (!p || now > p.until || user) return { y: null, keep: false };
    const want = scrollFor(hitY, contentH, viewH);
    return { y: Math.abs(want - curY) <= 1 ? null : want, keep: true };
}

// a description as a search result shows it: its values (%1, %2…) are the page's own — "…" there, never a
// raw %1 (roadmap 5.96). Applied after I18n.tr: the index keeps the source string, the key of its translation.
function searchDesc(s) {
    return String(s || "").replace(/%\d+/g, "…");
}

if (typeof module !== "undefined") module.exports = { PIN_MS, scrollFor, pin, pinStep, searchDesc };

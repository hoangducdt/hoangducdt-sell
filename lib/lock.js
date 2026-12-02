// Lock screen: the wait after repeated wrong passwords (layout: sddm/hoangducdt/layout.js).
function failDelay(fails) {
    return fails < 3 ? 0 : Math.min(60, (fails - 2) * 5);
}

if (typeof module !== "undefined") module.exports = { failDelay };

function order(c) { return JSON.stringify({ temp: c.temperature, always: c.mode === "always", sunset: String(c.sunset), sunrise: String(c.sunrise) }); }
function parse(line) {
    try {
        const o = JSON.parse(line);
        return o && typeof o.lit === "number" && typeof o.refused === "number" ? { lit: o.lit, refused: o.refused, temp: o.temp } : null;
    } catch (e) { return null; }
}
function blocked(s) { return !!s && s.refused > 0; }

if (typeof module !== "undefined") module.exports = { order, parse, blocked };

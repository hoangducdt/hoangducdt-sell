function clock(text, usual) {
    const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(text ?? ""));
    return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? m[1].padStart(2, "0") + ":" + m[2] : usual ?? "";
}

if (typeof module !== "undefined") module.exports = { clock };

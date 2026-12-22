// eslint-disable-next-line no-misleading-character-class
const HIDDEN_RE = /\uDB40[\uDC00-\uDDEF]|[\uD802\uD803\uD83A\uD83B][\uDC00-\uDFFF]|[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u0590-\u08ff\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u206f\u3164\ufb1d-\ufdff\ufe00-\ufe0f\ufe70-\ufeff\uffa0]/g;
function reveal(cmd) {
    let hidden = false;
    const text = String(cmd ?? "").replace(HIDDEN_RE, c => { hidden = true; return "⟨U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") + "⟩"; });
    return { text, hidden };
}

if (typeof module !== "undefined") module.exports = { reveal, HIDDEN_RE };

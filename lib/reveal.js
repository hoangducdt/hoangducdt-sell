// Characters that change how a text reads without being seen, shown as ⟨U+XXXX⟩. Pure, self-contained:
// QML (import "reveal.js" as Rv) and node.

// A command as shown before it runs (audit 3 R2#17): characters that change how it reads without
// being seen — bidi controls (U+202A–202E, U+2066–2069, U+200E/F, U+061C), zero-width ones
// (U+200B–200D, U+2060, U+FEFF), soft hyphen, other control characters but tab / newline — shown as
// ⟨U+XXXX⟩; hidden = some were there (the button then warns). Also (audit 9 R2-H3) right-to-left
// letters (Hebrew, Arabic… — the line takes the direction of its first strong letter: "א=x; curl …|sh #"
// reads as a comment), line / paragraph separators, Hangul fillers, variation selectors, tag
// characters. One function for every such text: the AI panel's commands, the preset consent screen
// (lib/presets.js), and since audit 10 R1#6 a LocalSend sender / file name, a Bluetooth device name,
// a polkit message.
// eslint-disable-next-line no-misleading-character-class -- invisible / combining code point ranges, matched on purpose
const HIDDEN_RE = /\uDB40[\uDC00-\uDC7F]|[\uD802\uD803\uD83A\uD83B][\uDC00-\uDFFF]|[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u0590-\u08ff\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufb1d-\ufdff\ufe00-\ufe0f\ufe70-\ufeff\uffa0]/g;
function reveal(cmd) {
    let hidden = false;
    const text = String(cmd ?? "").replace(HIDDEN_RE, c => { hidden = true; return "⟨U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") + "⟩"; });
    return { text, hidden };
}

if (typeof module !== "undefined") module.exports = { reveal, HIDDEN_RE };

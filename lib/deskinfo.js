// 6.73.2: the quote widget (a quote of the day / hour) and the uptime widget.
// Plain functions (no .pragma): also loaded by node for the tests.

// Built-in quotes (well known, short; the words as usually quoted in English)
var QUOTES = [
    { text: "The journey of a thousand miles begins with a single step.", by: "Lao Tzu" },
    { text: "Nature does not hurry, yet everything is accomplished.", by: "Lao Tzu" },
    { text: "Knowing others is intelligence; knowing yourself is true wisdom.", by: "Lao Tzu" },
    { text: "It does not matter how slowly you go as long as you do not stop.", by: "Confucius" },
    { text: "Real knowledge is to know the extent of one's ignorance.", by: "Confucius" },
    { text: "We suffer more often in imagination than in reality.", by: "Seneca" },
    { text: "Difficulties strengthen the mind, as labor does the body.", by: "Seneca" },
    { text: "Begin at once to live, and count each separate day as a separate life.", by: "Seneca" },
    { text: "The happiness of your life depends upon the quality of your thoughts.", by: "Marcus Aurelius" },
    { text: "Waste no more time arguing about what a good man should be. Be one.", by: "Marcus Aurelius" },
    { text: "Very little is needed to make a happy life.", by: "Marcus Aurelius" },
    { text: "First say to yourself what you would be; and then do what you have to do.", by: "Epictetus" },
    { text: "No man ever steps in the same river twice.", by: "Heraclitus" },
    { text: "Well begun is half done.", by: "Aristotle" },
    { text: "He who has a why to live can bear almost any how.", by: "Friedrich Nietzsche" },
    { text: "Do what you can, with what you have, where you are.", by: "Theodore Roosevelt" },
    { text: "Act as if what you do makes a difference. It does.", by: "William James" },
    { text: "The best time to plant a tree was 20 years ago. The second best time is now.", by: "Proverb" },
    { text: "Fall seven times, stand up eight.", by: "Japanese proverb" },
    { text: "Talk is cheap. Show me the code.", by: "Linus Torvalds" },
    { text: "Premature optimization is the root of all evil.", by: "Donald Knuth" },
    { text: "Make it work, make it right, make it fast.", by: "Kent Beck" },
    { text: "There are only two hard things in Computer Science: cache invalidation and naming things.", by: "Phil Karlton" },
    { text: "Simplicity is prerequisite for reliability.", by: "Edsger W. Dijkstra" }
];

// The user's own list: one quote per line or between "|"; " — author" (or " ~ author") at the end
function parseQuotes(text) {
    var out = [];
    String(text == null ? "" : text).split(/[|\n]/).forEach(function (raw) {
        var s = raw.trim();
        if (!s) return;
        var m = s.match(/^(.*?)\s+[—~]\s+([^—~]+)$/);
        out.push(m ? { text: m[1].trim(), by: m[2].trim() } : { text: s, by: "" });
    });
    return out;
}

// The quote shown at `date`: the same for the whole local day (or hour), the next one after it
function pickQuote(list, date, every) {
    if (!list || !list.length) return null;
    var d = date || new Date();
    var local = d.getTime() - d.getTimezoneOffset() * 60000;
    var n = Math.floor(local / (every === "hour" ? 3600000 : 86400000));
    return list[((n % list.length) + list.length) % list.length];
}

// /proc/uptime → seconds since boot (-1 when unreadable)
function parseUptime(text) {
    var v = parseFloat(String(text || "").split(/\s+/)[0]);
    return isFinite(v) && v >= 0 ? v : -1;
}
// "3 ngày 4 giờ" · "4 giờ 12 phút" · "12 phút" (Vietnamese units through `tr`)
function uptimeText(sec, tr) {
    if (!(sec >= 0)) return "";
    var t = tr || function (s) { return s; };
    var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    var parts = [];
    if (d) parts.push(d + " " + t("ngày"));
    if (h) parts.push(h + " " + t("giờ"));
    if (m && !d) parts.push(m + " " + t("phút"));
    return parts.length ? parts.join(" ") : "< 1 " + t("phút");
}

if (typeof module !== "undefined") module.exports = { QUOTES, parseQuotes, pickQuote, parseUptime, uptimeText };

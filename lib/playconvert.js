const KINDS = [
    { id: "copy", label: "Giữ nguyên chất lượng (MKV)", ext: "mkv", args: ["-map", "0", "-c", "copy"] },
    { id: "h264", label: "Video H.264 (MP4)", ext: "mp4", args: ["-map", "0:v:0", "-map", "0:a?", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"] },
    { id: "hevc", label: "Video HEVC (MP4)", ext: "mp4", args: ["-map", "0:v:0", "-map", "0:a?", "-c:v", "libx265", "-preset", "medium", "-crf", "23", "-tag:v", "hvc1", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"] },
    { id: "av1", label: "Video AV1 (WebM)", ext: "webm", args: ["-map", "0:v:0", "-map", "0:a?", "-c:v", "libsvtav1", "-preset", "7", "-crf", "32", "-c:a", "libopus", "-b:a", "128k"] },
    { id: "mp3", label: "Tiếng MP3", ext: "mp3", args: ["-map", "0:a:0", "-vn", "-c:a", "libmp3lame", "-q:a", "2"] },
    { id: "opus", label: "Tiếng Opus", ext: "opus", args: ["-map", "0:a:0", "-vn", "-c:a", "libopus", "-b:a", "160k"] },
    { id: "flac", label: "Tiếng FLAC", ext: "flac", args: ["-map", "0:a:0", "-vn", "-c:a", "flac"] },
    { id: "wav", label: "Tiếng WAV", ext: "wav", args: ["-map", "0:a:0", "-vn", "-c:a", "pcm_s16le"] }
];
const SIZES = [0, 2160, 1440, 1080, 720, 480];

function _two(n) { return (n < 10 ? "0" : "") + n; }
function stamped(word, d) { return word + " " + d.getFullYear() + "-" + _two(d.getMonth() + 1) + "-" + _two(d.getDate()) + " " + _two(d.getHours()) + "." + _two(d.getMinutes()) + "." + _two(d.getSeconds()); }
function kind(id) { return KINDS.find(k => k.id === id) || null; }
function takesSize(id) { return ["h264", "hevc", "av1"].indexOf(id) >= 0; }

const RUN_SH = 'src=$1; stem=$2; ext=$3; shift 3; out="$stem.$ext"; n=2; while [ -e "$out" ] || [ -L "$out" ]; do out="$stem ($n).$ext"; n=$((n + 1)); done; '
    + 'tmp="${stem%/*}/.sell-convert-$$.$ext"; trap \'rm -f -- "$tmp"\' EXIT; trap \'kill "$pid" 2>/dev/null; wait "$pid"; exit 143\' TERM INT; '
    + 'ffmpeg -hide_banner -v error -nostdin -n -progress pipe:1 -stats_period 0.5 -i "$src" "$@" "$tmp" & pid=$!; wait "$pid"; r=$?; [ "$r" -eq 0 ] || exit "$r"; '
    + 'mv -n -- "$tmp" "$out" && [ ! -e "$tmp" ] || exit 5; printf "out=%s\\n" "$out"';
function argv(o) {
    const k = kind(o.kind), src = String(o.file || "");
    if (!k || src.charAt(0) !== "/" || String(o.dir || "").charAt(0) !== "/") return null;
    const name = src.split("/").pop(), dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, args = [];
    if (o.from >= 0 && o.to > o.from) args.push("-ss", String(o.from), "-t", String(Math.round((o.to - o.from) * 1000) / 1000));
    args.push.apply(args, k.args);
    if (takesSize(k.id) && SIZES.indexOf(o.size) > 0) args.push("-vf", "scale=-2:'min(" + o.size + ",ih)'");
    return ["bash", "-c", RUN_SH, "sh", "file:" + src, o.dir.replace(/\/+$/, "") + "/" + stem, k.ext].concat(args);
}
function progress(line, seconds) {
    const at = /^out_time_us=(\d+)$/.exec(line), out = /^out=(.+)$/.exec(line);
    if (out) return { out: out[1] };
    return at && seconds > 0 ? { part: Math.max(0, Math.min(1, Number(at[1]) / 1e6 / seconds)) } : null;
}

if (typeof module !== "undefined") module.exports = { KINDS, SIZES, stamped, kind, takesSize, argv, progress };

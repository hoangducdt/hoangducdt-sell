function emit() {
    if (name != "" && !skipped) printf "%s\t%d\t%d\t%s\n", name, first, last, arg
    name = ""; arg = ""; hasarg = 0; skipped = 0
}
function take(tok, quoted) {
    if (depth) { prop = 0; return }
    if (name == "") { prop = 0; name = tok; first = line; last = line; skipped = slash; slash = 0; return }
    last = line
    if (quoted && !hasarg && !prop) { arg = tok; gsub(/[\n\t\r]/, " ", arg); hasarg = 1 }
    prop = 0
}
{ text = text $0 "\n" }
END {
    n = length(text); i = 1; line = 1; depth = 0; slash = 0; prop = 0
    while (i <= n) {
        c = substr(text, i, 1); two = substr(text, i, 2)
        if (c == "\n") { if (!depth) emit(); line++; i++; continue }
        if (two == "//") { while (i <= n && substr(text, i, 1) != "\n") i++; continue }
        if (two == "/*") {
            d = 1; i += 2
            while (i <= n && d) {
                two = substr(text, i, 2)
                if (two == "/*") { d++; i += 2 } else if (two == "*/") { d--; i += 2 }
                else { if (substr(text, i, 1) == "\n") line++; i++ }
            }
            continue
        }
        if (two == "/-") { if (!depth && name == "") slash = 1; i += 2; continue }
        if (c == "\\") { i++; while (i <= n && substr(text, i, 1) ~ /[ \t\r]/) i++; if (substr(text, i, 1) == "\n") { line++; i++ } continue }
        if (c == "{") { if (!depth && name != "") last = line; depth++; i++; continue }
        if (c == "}") { if (depth) depth--; if (!depth) { last = line; emit() } i++; continue }
        if (c == ";") { if (!depth) emit(); i++; continue }
        rest = substr(text, i, 64)
        if (match(rest, /^r?#+"/) || match(rest, /^r"/)) {
            h = rest; sub(/^r/, "", h); match(h, /^#*/); close_ = "\"" substr(h, 1, RLENGTH)
            i += index(rest, "\""); e = index(substr(text, i), close_); if (!e) e = n - i + 2
            tok = substr(text, i, e - 1); take(tok, 1); line += gsub(/\n/, "", tok); i += e - 1 + length(close_); continue
        }
        if (c == "\"") {
            i++; tok = ""
            while (i <= n && (c = substr(text, i, 1)) != "\"") {
                if (c == "\\") { i++; c = substr(text, i, 1) }
                if (c == "\n") line++
                tok = tok c; i++
            }
            i++; take(tok, 1); continue
        }
        if (c ~ /[ \t\r=]/) { if (c == "=") prop = 1; i++; continue }
        tok = ""
        while (i <= n && (c = substr(text, i, 1)) !~ /[ \t\r\n{};="]/) { if (substr(text, i, 2) == "//" || substr(text, i, 2) == "/*") break; tok = tok c; i++ }
        if (tok == "") { i++; continue }
        take(tok, 0)
    }
    emit()
}

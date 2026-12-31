const FILE_MANAGERS = ["nautilus", "thunar", "dolphin", "nemo", "caja", "pcmanfm-qt", "pcmanfm"];
const DIR_SCRIPT =
    'd=$(xdg-mime query default inode/directory 2>/dev/null)\n' +
    'case "$d" in ""|kitty-open.desktop|*[Tt]erminal*)\n' +
    '  [ -f "${XDG_DATA_HOME:-${HOME:-}/.local/share}/applications/dev.hoangducdt.sell.files.desktop" ] && command -v gtk-launch >/dev/null 2>&1 && exec gtk-launch dev.hoangducdt.sell.files "$1"\n' +
    '  for fm in ' + FILE_MANAGERS.join(" ") + '; do command -v "$fm" >/dev/null 2>&1 && exec "$fm" "$1"; done;;\n' +
    'esac\n' +
    'exec xdg-open "$1"';

function dirArgv(dir) {
    const d = String(dir || "");
    return d.charAt(0) === "/" ? ["sh", "-c", DIR_SCRIPT, "sh", d] : null;
}

if (typeof module !== "undefined")
    module.exports = { dirArgv, FILE_MANAGERS };

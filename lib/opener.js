// Opening a folder from the shell ("Open folder", drives, recordings). xdg-open follows the
// inode/directory default; when none is set kitty's kitty-open.desktop often wins and a terminal
// opens instead of the folder — then the first installed file manager is used.
const FILE_MANAGERS = ["nautilus", "thunar", "dolphin", "nemo", "caja", "pcmanfm-qt", "pcmanfm"];
const DIR_SCRIPT =
    'd=$(xdg-mime query default inode/directory 2>/dev/null)\n' +
    'case "$d" in ""|kitty-open.desktop|*[Tt]erminal*)\n' +
    '  for fm in ' + FILE_MANAGERS.join(" ") + '; do command -v "$fm" >/dev/null 2>&1 && exec "$fm" "$1"; done;;\n' +
    'esac\n' +
    'exec xdg-open "$1"';

// argv that opens the folder `dir` (absolute path only: never read as an option); null otherwise
function dirArgv(dir) {
    const d = String(dir || "");
    return d.charAt(0) === "/" ? ["sh", "-c", DIR_SCRIPT, "sh", d] : null;
}

if (typeof module !== "undefined")
    module.exports = { dirArgv, FILE_MANAGERS };

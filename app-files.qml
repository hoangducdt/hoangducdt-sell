//@ pragma UseQApplication
//@ pragma AppId dev.hoangducdt.sell.files
//@ pragma Env QS_NO_RELOAD_POPUP=1
import Quickshell
import "modules/apps/files"

ShellRoot {
    FilesWindow {
        id: win
        onClosed: { win.save(); Qt.quit(); }
    }
}

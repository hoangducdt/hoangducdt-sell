//@ pragma UseQApplication
//@ pragma AppId dev.hoangducdt.sell.view
//@ pragma Env QS_NO_RELOAD_POPUP=1
//@ pragma Env QT_IMAGEIO_MAXALLOC=1024
import Quickshell
import "modules/apps/view"

ShellRoot {
    ViewerWindow { onClosed: Qt.quit() }
}

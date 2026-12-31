//@ pragma UseQApplication
//@ pragma AppId dev.hoangducdt.sell.disks
//@ pragma Env QS_NO_RELOAD_POPUP=1
import Quickshell
import "modules/apps/disks"

ShellRoot {
    DisksWindow { onDone: Qt.quit() }
}

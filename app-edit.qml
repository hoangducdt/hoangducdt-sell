//@ pragma UseQApplication
//@ pragma AppId dev.hoangducdt.sell.edit
//@ pragma Env QS_NO_RELOAD_POPUP=1
import Quickshell
import "modules/apps/edit"

ShellRoot {
    EditorWindow { onDone: Qt.quit() }
}
